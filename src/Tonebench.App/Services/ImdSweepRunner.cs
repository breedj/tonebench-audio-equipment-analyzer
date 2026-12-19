using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Drives an IMD-vs-amplitude sweep: a two-tone pair (SMPTE, DIN, CCIF or a typed one) played at
/// each of a log-spaced ladder of generator levels, with the intermodulation recorded per step.
///
/// <para>Its own runner rather than a third axis on <see cref="ThdSweepRunner"/>: every consumer
/// of that runner's request, point and status records is pinned (the wire-mapping test, the frame
/// layout tests, the CSV columns, the client store keyed on its two axes), and an IMD point is not
/// a THD point with different numbers — it has two tones, no fundamental, no THD+N. What the two
/// share is not copied: the point loop is <see cref="SweepPointEngine"/> and the status and park are
/// <see cref="SweepRunState{TPoint, TRequest, TExtra}"/>, so this class is the stimulus, the reading
/// and the point, and nothing else.</para>
///
/// <para>The measurement itself is the pipeline's: <see cref="SpectrumPipelineOptions.Intermodulation"/>
/// is set for the run, and each point reads <see cref="SpectrumMeters.Intermodulation"/> off the
/// single-shot snapshot — the same object the FFT screen's IMD tiles show, so a sweep point and a
/// spot reading at the same level are the same computation.</para>
/// </summary>
public sealed class ImdSweepRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    SpectrumBroadcastHub hub,
    ILogger<ImdSweepRunner> logger) : IMeasurementRun
{
    /// <summary>Welch's 50 % — see <see cref="SpectrumPipelineOptions.AverageHopFraction"/> and the THD sweep's own remarks.</summary>
    private const double AverageHopFraction = 0.5;

    private readonly SemaphoreSlim _gate = new(1, 1);

    private CancellationTokenSource? _cts;
    private Task? _sweepTask;

    /// <summary>The status, the points and the park -- shared in shape with the THD sweep's.</summary>
    private readonly SweepRunState<ImdSweepPoint, ImdSweepRequest, ImdExtra> _state = new(
        new ImdExtra(0.0, IntermodulationMethod.Smpte, IntermodulationPresets.SmpteDefaultMaxOrder),
        emptied: extra => extra with { CurrentLevelVolt = 0.0 });

    /// <summary>The request the most recent sweep ran with — a save's as-run parameters, not whatever the panel shows by then.</summary>
    public ImdSweepRequest? LastRequest => _state.LastRequest;

    /// <summary>Points the last run retook -- see <see cref="SweepPointTrust"/>. For tests and nothing else.</summary>
    internal int RetakesLastRun { get; private set; }

    /// <summary>How many input ranges the last run measured a noise floor for -- see <see cref="RangeNoiseFloors"/>. For tests and nothing else.</summary>
    internal int NoiseFloorRangesLastRun { get; private set; }

    public bool Running => _state.Running;

    public ImdSweepStatus Status => _state.Read(v => new ImdSweepStatus(
        v.Running, v.Phase, v.Index, v.Total, v.Extra.CurrentLevelVolt, v.Error, v.Points, v.Extra.Method, v.Extra.MaxOrder,
        v.StopReason, v.PointsWithoutReading));

    /// <exception cref="InvalidOperationException">A sweep is already running, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not something that can be swept.</exception>
    public async Task<ImdSweepStarted> StartAsync(ImdSweepRequest request, CancellationToken ct)
    {
        // The bench's ladder and output ceiling, then the analysis put on that ladder -- the THD
        // runner's StartAsync says why each is here and before Validate.
        request = (request with { AvailableSampleRatesHz = session.SweepSampleRatesHz, MaxGeneratorDbv = session.MaxGeneratorDbv })
            .ResolveFixedAnalysis();

        request.Validate();

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        // Synchronously with the caller, so a rate this analyzer does not have is a 409 on this
        // request rather than an exception on the task RunAsync is about to be spawned on. After the
        // Connected check, because Capabilities is only valid once the device has connected. See
        // DeviceSessionService.RequireSupportedSampleRate for why the call there is not enough.
        session.RequireSupportedSampleRate(request.SampleRateHz);

        // And whether its *stimulus* can be played at that rate, which is a different question:
        // a QA403 with the 384 kHz opt-in captures there and cannot drive its generator there at
        // all. Asked at the same moment and for the same reason as the line above -- a refusal
        // the caller can still see, rather than one that arrives on the task RunAsync is about
        // to be spawned on. See DeviceSessionService.RequirePlayableStimulusRate.
        session.RequirePlayableStimulusRate(request.SampleRateHz);

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A sweep is already running.");

            var steps = BuildSteps(request);

            _state.Begin(
                ThdSweepPhase.DeterminingLevel, steps.Length,
                new ImdExtra(0.0, request.Method, request.MaxOrder), request);

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _sweepTask = Task.Run(() => RunAsync(request, steps, cts.Token), CancellationToken.None);

            // The ladder in volts: the generator's, or an output-referred ladder's targets at the DUT's output.
            return new ImdSweepStarted(steps.Length, [.. steps.Select(s => request.OutputReferredLadder ? SweepCaptureSupport.DbvToVolt(s.OutputTargetDbv) : s.LevelVolt)]);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Asks a running sweep to stop and waits for it to unwind; the points already measured are kept.</summary>
    public async Task CancelAsync()
    {
        var cts = _cts;
        var task = _sweepTask;
        if (cts is null)
            return;

        await cts.CancelAsync().ConfigureAwait(false);
        if (task is not null)
        {
            try
            {
                await task.ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                // Expected.
            }
        }
    }

    /// <summary>Discards the sweep on screen and returns the emptied status — server-side, since the runner is the source of truth (see <see cref="ThdSweepRunner.Clear"/>).</summary>
    /// <exception cref="InvalidOperationException">A sweep is running.</exception>
    public ImdSweepStatus Clear()
    {
        _state.Clear();
        return Status;
    }

    /// <summary>
    /// Points the runner at the measurement now on screen, parking the sweep it holds under the one
    /// it belongs to — <see cref="ThdSweepRunner.SwitchOwner"/>'s counterpart, and switched by the
    /// same call, since the two sweep screens are one screen to the user.
    /// </summary>
    public ImdSweepStatus SwitchOwner(string? owner)
    {
        _state.SwitchOwner(owner);
        return Status;
    }

    /// <summary>The measurement the sweep on hand belongs to, or null — see <see cref="SwitchOwner"/>.</summary>
    public string? Owner => _state.Owner;

    /// <summary>
    /// Drops everything this runner holds for <paramref name="owner"/>, because that measurement
    /// has stopped existing — the trash's permanent delete and Empty trash. See
    /// <see cref="RunParking{TState}.Forget"/> and <see cref="SweepRunState{TPoint, TRequest, TExtra}.ForgetOwner"/>.
    /// </summary>
    public void ForgetOwner(string owner) => _state.ForgetOwner(owner);

    private async Task RunAsync(ImdSweepRequest request, Step[] steps, CancellationToken ct)
    {
        // The point loop the THD sweep shares -- see SweepPointEngine. An ascending level ladder, so
        // the predicted range only ever moves up.
        var engine = new SweepPointEngine(
            session, pipeline, logger, "IMD sweep", ratchetRange: true, request.MeasureNoiseFloor,
            (trust, index, outputRangeDbv, token) => MeasureNoiseFloorAsync(request, trust, index, steps.Length, outputRangeDbv, token),
            () => _state.SetPhase(ThdSweepPhase.Sweeping))
        {
            // The DIM comb's output range is chosen from its summed amplitudes, 4.81 dB above its
            // peak, so an output-referred probe stops that far under the top range.
            GeneratorHeadroomDb = request.GeneratorHeadroomDb,
        };
        Func<SpectrumSnapshot[], double> measuredLevelDbv = snapshots => MeasuredSineEquivalentDbv(snapshots, request);

        var terminalPhase = ThdSweepPhase.Failed;
        string? terminalError = null;

        try
        {
            logger.LogInformation(
                "IMD-vs-amplitude sweep starting: {Preset} {Method} {LowHz:0.##} + {HighHz:0.##} Hz ({Ratio:0.##}:1), orders to {MaxOrder}, "
                    + "{StartVolt:0.####}-{EndVolt:0.####} V sine-equivalent, {StepsPerOctave}/octave, {Points} points, "
                    + "{SampleRateHz:0} Hz, {FftSize} points, {Averages} averages, load {LoadOhms:0.##} Ohm",
                request.Preset, request.Method, steps[0].LowHz, steps[0].HighHz, request.LowToHighRatio, request.MaxOrder,
                request.StartLevelVolt, request.EndLevelVolt, request.StepsPerOctave, steps.Length,
                request.SampleRateHz, request.FftSize, request.AverageCount, request.LoadOhms);

            await engine.BeginAsync(
                BuildOptions(pipeline.Options, request, steps[0]), new AcquisitionConfig(request.SampleRateHz, 2), ct);

            // A generator-referred ladder needs no probe: the level is the swept variable, and the
            // first point seeds the range predictor itself, exactly as the THD level sweep's does. An
            // output-referred one is solved at its first target by the engine's probe, on the pair
            // itself and read as the pair's sine-equivalent level -- the quantity the target is in.
            if (request.OutputReferredLadder)
            {
                await engine.ResolveOutputLevelAsync(
                    new OutputLevelTarget(steps[0].OutputTargetDbv, request.LevelUnit, request.LoadOhms),
                    (genDbv, token) => CaptureWithStimulusAsync(TwoToneConfig(steps[0].At(genDbv, request), request), request, token),
                    measuredLevelDbv,
                    phase =>
                    {
                        _state.SetPhase(phase);
                        BroadcastProgress(0, steps.Length, 0.0, phase);
                    },
                    _ => { },
                    ct);
            }

            await engine.MeasureFloorBeforeTheSweepAsync(ct);

            _state.SetPhase(ThdSweepPhase.Sweeping);

            for (int i = 0; i < steps.Length; i++)
            {
                ct.ThrowIfCancellationRequested();

                var step = steps[i];

                if (i > 0)
                {
                    await engine.RestAsync(request.RestSeconds, () =>
                    {
                        _state.SetPhase(ThdSweepPhase.Resting);
                        BroadcastProgress(i, steps.Length, 0.0, ThdSweepPhase.Resting);
                    }, ct);
                }

                // The ladder's own rung, before an output-referred search rebuilds the step at the
                // generator level it found -- what the stop threshold's floor is compared with.
                double ladderDbv = request.OutputReferredLadder ? step.OutputTargetDbv : step.SineEquivalentDbv;
                double progressVolt = request.OutputReferredLadder ? SweepCaptureSupport.DbvToVolt(step.OutputTargetDbv) : step.LevelVolt;
                _state.SetProgress(i, extra => extra with { CurrentLevelVolt = progressVolt });
                BroadcastProgress(i, steps.Length, progressVolt, ThdSweepPhase.Sweeping);

                // A point is judged on the loudest thing the analysis found being one of the two
                // tones: the IMD analyzer measures the tones at the bins it expects them in, so their
                // own frequencies say nothing, while a fundamental that is neither tone is a stale
                // record or something louder than the DUT on that channel.
                Func<SpectrumSnapshot, ChannelReading> judge = snapshot => snapshot.Meters is not { Intermodulation: not null } meters
                    ? ChannelReading.NoReading
                    : SweepCaptureSupport.ToneIsWherePlayed(meters.FundamentalFreqHz, step.LowHz, snapshot.BinSizeHz)
                        || SweepCaptureSupport.ToneIsWherePlayed(meters.FundamentalFreqHz, step.HighHz, snapshot.BinSizeHz)
                        ? ChannelReading.Ok
                        : ChannelReading.ToneMismatch;

                PointCapture point;
                string? levelStopReason = null;
                if (request.OutputReferredLadder)
                {
                    // The level the pair is played at is found on the measured output -- see
                    // SweepPointEngine.MeasureAtOutputLevelAsync -- so the step is rebuilt at it.
                    var levelled = await engine.MeasureAtOutputLevelAsync(
                        i, steps.Length, new OutputLevelTarget(step.OutputTargetDbv, request.LevelUnit, request.LoadOhms),
                        (genDbv, token) => CaptureWithStimulusAsync(TwoToneConfig(step.At(genDbv, request), request), request, token),
                        measuredLevelDbv,
                        request.FftSize, request.AverageCount, AverageHopFraction,
                        [request.ProcessLeft, request.ProcessRight], judge, _ => { }, ct);

                    // Not the level asked for -- short of 80 % of the target at the ceiling, or a
                    // repeat of the previous point there -- so not a point: the sweep ends here.
                    if (!levelled.Kept)
                    {
                        _state.SetStopReason(levelled.StopReason!);
                        logger.LogWarning("IMD sweep stopped at point {Index}/{Total}: {Reason}", i + 1, steps.Length, levelled.StopReason);
                        break;
                    }

                    point = levelled.Point;
                    step = step.At(levelled.GeneratorDbv, request);
                    levelStopReason = levelled.StopReason;
                }
                else
                {
                    // The pair's peak moves with the sine-equivalent level exactly as a single tone's
                    // would, which is the whole point of stepping in that unit -- so it is the level the
                    // range predictor steps from.
                    var played = step;
                    point = await engine.MeasurePointAsync(
                        i, steps.Length, played.SineEquivalentDbv,
                        token => CaptureWithStimulusAsync(TwoToneConfig(played, request), request, token),
                        request.FftSize, request.AverageCount, AverageHopFraction,
                        [request.ProcessLeft, request.ProcessRight], judge,
                        $"{played.LevelVolt:0.####} V",
                        ct);
                }

                CountPointsWithoutReading(point.Captured, i + 1, steps.Length);

                var points = new List<ImdSweepPoint>();
                foreach (var built in BuildPoints(step, request, point.Snapshots, point.NoiseVrms))
                {
                    var made = built with { Suspect = point.Captured.SuspectByChannel[built.Channel] };
                    points.Add(made);
                    _state.AddPoint(made);
                    hub.Broadcast(StreamFrame.EncodeImdSweepPoint(made, (uint)i));
                }

                // The point that crossed the threshold stays -- it is the one that says where the
                // DUT gave up -- and the sweep ends here as Finished, not as a phase of its own.
                // ThdSweepRunner's own stop, on the figure this sweep measures.
                var (decision, stopPoint) = engine.ObserveStop(
                    points, p => p.ImdPercent, p => p.Suspect, request.StopImdPercent,
                    armed: OutputLevelRange.StopArmedAt(ladderDbv, request.StopFromLevelDbv));
                if (decision != StopDecision.Continue)
                {
                    string channelName = stopPoint!.Channel == 0 ? "L" : "R";
                    string at = request.OutputReferredLadder
                        ? OutputLevelRange.Describe(step.OutputTargetDbv, request.LevelUnit, request.LoadOhms)
                        : $"{step.LevelVolt:0.###} Vrms";
                    _state.SetStopReason(
                        $"Stopped at {at}: IMD {stopPoint.ImdPercent:0.###} % on {channelName} exceeded {request.StopImdPercent:0.###} %."
                        + (decision == StopDecision.StopOnFlagged
                            ? " That point and the one before it were both flagged as not fully trustworthy."
                            : ""));
                    break;
                }

                // The generator ran out at this point's target with the DUT within reach of it: the
                // point stays, and every higher target would be measured at the same ceiling.
                if (levelStopReason is not null)
                {
                    _state.SetStopReason(levelStopReason);
                    logger.LogInformation("IMD sweep stopped after point {Index}/{Total}: {Reason}", i + 1, steps.Length, levelStopReason);
                    break;
                }
            }

            NoiseFloorRangesLastRun = engine.Floors.Count;
            _state.SetProgress(steps.Length, extra => extra with { CurrentLevelVolt = 0.0 });
            terminalPhase = ThdSweepPhase.Finished;

            var (flagged, withoutReading) = _state.Tally(p => p.Suspect != SweepSuspect.None);
            logger.LogInformation(
                "IMD sweep finished: {Retakes} points retaken, {Flagged} readings flagged, {WithoutReading} levels without a reading",
                engine.Trust.Retakes, flagged, withoutReading);
        }
        catch (OperationCanceledException)
        {
            terminalPhase = ThdSweepPhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "IMD sweep failed");
            terminalPhase = ThdSweepPhase.Failed;
            terminalError = ex.Message;
        }
        finally
        {
            RetakesLastRun = engine.Trust.Retakes;

            await engine.TearDownAsync();

            // Last, after the teardown -- see SweepPointEngine.TearDownAsync.
            _state.SetPhase(terminalPhase, terminalError);
            var (index, total) = _state.Progress;
            BroadcastProgress(index, total, 0.0, terminalPhase);
        }
    }

    /// <summary>
    /// The ladder: both tones snapped once to coherent bins, played at each of a log-spaced set of
    /// sine-equivalent levels. No snap pass — the frequencies never move, so coherence is settled
    /// before the sweep starts — but a de-duplicated ladder, see <see cref="SweepPoints.LevelLadder"/>.
    /// </summary>
    private static Step[] BuildSteps(ImdSweepRequest request)
    {
        double lowHz = CoherentFrequency.Nearest(request.ToneLowHz, request.SampleRateHz, request.FftSize).FrequencyHz;
        double highHz = CoherentFrequency.Nearest(request.ToneHighHz, request.SampleRateHz, request.FftSize).FrequencyHz;

        // An output-referred ladder is spaced in the target's own quantity; each step is played at
        // the level its point finds (Step.At).
        if (request.OutputReferredLadder)
        {
            return [.. OutputLevelRange.LadderDbv(request.LevelUnit, request.StartLevelValue, request.EndLevelValue, request.StepsPerOctave, request.LoadOhms)
                .Select(target => new Step(lowHz, highHz, double.NaN, double.NaN, double.NaN, double.NaN, target))];
        }

        var volts = SweepPoints.LevelLadder(request.StartLevelVolt, request.EndLevelVolt, request.StepsPerOctave);

        return [.. volts.Select(v =>
        {
            double sineEqDbv = SweepCaptureSupport.VoltToDbv(v);
            var (lowDbv, highDbv) = request.ToneLevelsDbv(sineEqDbv);
            return new Step(lowHz, highHz, v, sineEqDbv, lowDbv, highDbv);
        })];
    }

    /// <summary>
    /// The sweep's analysis settings — the THD amplitude sweep's, plus the intermodulation spec on
    /// the snapped tones. <c>FundamentalMinSearchHz</c> is lowered under the low tone so the meters
    /// still find *a* fundamental (the pipeline returns no meters at all otherwise, and the IMD
    /// result rides on the meters record); which tone it picks is irrelevant here.
    /// </summary>
    private static SpectrumPipelineOptions BuildOptions(SpectrumPipelineOptions current, ImdSweepRequest request, Step first) =>
        current with
        {
            FftSize = request.FftSize,
            Window = ImdSweepRequest.Window,
            Averaging = request.AverageCount > 1 ? AveragingMode.Linear : AveragingMode.Off,
            AverageCount = request.AverageCount,
            ProcessLeft = request.ProcessLeft,
            ProcessRight = request.ProcessRight,
            SingleShot = true,
            CapturePreview = true,
            // The band this sweep's own noise figures are read over, rather than whatever the
            // live FFT screen left behind -- see ThdSweepRequest.MeasurementLoFreqHz.
            MeasurementLoFreqHz = request.MeasurementLoFreqHz,
            MeasurementHiFreqHz = request.MeasurementHiFreqHz,
            // A runner measures unweighted whatever the FFT screen has selected: a sweep's noise
            // and THD+N figures are defined over the plain band, and the weighting is restored
            // with the rest of the saved options afterwards.
            Weighting = WeightingSpec.None,
            // And unfiltered, on the same terms: the analysis chain is a live-screen setting,
            // and a sweep measured through a low-pass would report the filter's own roll-off as
            // the DUT's. Here rather than by construction because every runner inherits the live
            // options with a `with`-expression -- RunnerAnalysisFilterTests is the audit.
            InputFilter = null,
            // And with the hum left in, for the third time on the same terms: excluding the mains
            // lines is a live-screen setting, and a sweep whose per-point THD+N had been quietly
            // hum-notched would report a figure nobody asked for and nothing on screen would say so.
            MainsExclusion = null,
            HarmonicMaxFreqHz = request.SampleRateHz / 2.0,
            AverageHopFraction = AverageHopFraction,
            FundamentalMinSearchHz = Math.Min(current.FundamentalMinSearchHz, first.LowHz / 2.0),
            Intermodulation = new IntermodulationSpec(first.LowHz, first.HighHz, request.Method, request.MaxOrder, request.EffectiveMaxProductFreqHz),
        };

    private async Task<double[]> MeasureNoiseFloorAsync(
        ImdSweepRequest request, SweepPointTrust trust, int index, int total, double? outputRangeDbv, CancellationToken ct)
    {
        var noiseVrms = new double[2];
        if (!request.MeasureNoiseFloor)
            return noiseVrms;

        _state.SetPhase(ThdSweepPhase.NoiseFloor);
        BroadcastProgress(index, total, 0.0, ThdSweepPhase.NoiseFloor);

        // Checked for the stream and the record only; there is no tone to judge.
        var captured = await trust.CaptureAsync(
            token => CaptureWithStimulusAsync(GeneratorConfig.Off, request, token, outputRangeDbv),
            request.FftSize, request.AverageCount, AverageHopFraction,
            [request.ProcessLeft, request.ProcessRight], judge: null, "noise floor", ct);
        foreach (var snapshot in captured.Snapshots)
        {
            int ch = snapshot.Channel == StreamChannel.Left ? 0 : 1;
            noiseVrms[ch] = SweepCaptureSupport.MeanBandBinVrms(snapshot, pipeline.Options.MeasurementLoFreqHz, pipeline.Options.MeasurementHiFreqHz);
        }

        return noiseVrms;
    }

    /// <summary>
    /// Applies a stimulus and returns the analysis of the first fully-averaged record after it.
    /// <see cref="DeviceSessionService.ConfigureGeneratorAsync"/> flushes and discards the in-flight
    /// audio, and with <c>SingleShot</c> on that is the arming of this capture — do NOT add a
    /// <c>pipeline.Flush(0)</c> after it (see <see cref="ThdSweepRunner"/>'s own copy of this remark).
    /// </summary>
    /// <param name="silentAtOutputRangeDbv">For the generator-off noise capture: the output range to hold -- see <see cref="RangeNoiseFloors"/>.</param>
    private async Task<SpectrumSnapshot[]> CaptureWithStimulusAsync(
        GeneratorConfig generator, ImdSweepRequest request, CancellationToken ct, double? silentAtOutputRangeDbv = null)
    {
        // The FFT size is set once in BuildOptions and never changes across the run, so unlike the
        // THD runner there is nothing to re-apply before the flush here.
        await session.ConfigureGeneratorAsync(generator, ct, silentAtOutputRangeDbv: silentAtOutputRangeDbv);
        await SweepCaptureSupport.WaitForSingleShotAsync(
            pipeline,
            SweepCaptureSupport.CaptureTimeout(request.FftSize, request.SampleRateHz, request.AverageCount, AverageHopFraction, session.CaptureDelayMs, session.StreamSettleMs),
            ct);
        return pipeline.LatestSnapshots();
    }

    /// <summary>
    /// The stimulus for one step: the pair, or under DIM the comb -- the square's odd harmonics of the
    /// snapped low tone at -90 degrees, then the sine -- built by <see cref="DimStimulus"/>, the one
    /// definition the FFT screen's copy is pinned to.
    /// </summary>
    private static GeneratorConfig TwoToneConfig(Step step, ImdSweepRequest request)
    {
        GeneratorTone[] tones = request.IsDim
            ? [.. DimStimulus.Tones(step.LowHz, step.HighHz, request.LowToHighRatio, DimStimulus.SquareCornerHz, step.SineEquivalentDbv)
                .Select(t => new GeneratorTone(t.FrequencyHz, t.AmplitudeDbv, t.PhaseRad))]
            : [new GeneratorTone(step.LowHz, step.LowDbv), new GeneratorTone(step.HighHz, step.HighDbv)];
        var pair = new ChannelGeneratorConfig(true, tones)
        {
            Kind = GeneratorKind.Tones,
        };
        return new GeneratorConfig(
            request.ProcessLeft ? pair : ChannelGeneratorConfig.Off,
            request.ProcessRight ? pair : ChannelGeneratorConfig.Off)
        {
            // Already coherent; snapping again is idempotent and keeps the device's reported tones
            // identical to the ones the spec was built on.
            SnapToBin = true,
        };
    }

    /// <summary>
    /// Counts a measured channel with no IMD reading -- tones unresolved or no meters -- which makes
    /// no point. It used to be dropped with no log at all, leaving a gap nobody could explain.
    /// </summary>
    private void CountPointsWithoutReading(TrustedCapture captured, int pointNumber, int total)
    {
        int missing = captured.NoReadingByChannel.Count(n => n);
        if (missing == 0)
            return;

        _state.CountPointsWithoutReading(missing);

        logger.LogWarning(
            "IMD sweep point {Index}/{Total}: no IMD reading on {Channels} -- no point made",
            pointNumber, total, captured.NoReadingByChannel[0] && captured.NoReadingByChannel[1] ? "either channel" : captured.NoReadingByChannel[0] ? "L" : "R");
    }

    private static IEnumerable<ImdSweepPoint> BuildPoints(Step step, ImdSweepRequest request, SpectrumSnapshot[] snapshots, double[] noiseVrms)
    {
        foreach (var snapshot in snapshots)
        {
            // No meters, or tones the analyzer could not resolve: no point, rather than a NaN one.
            if (snapshot.Meters?.Intermodulation is not { } imd)
                continue;

            int channel = snapshot.Channel == StreamChannel.Left ? 0 : 1;

            // The stimulus's own sine-equivalent level -- the comb's under DIM, not the pair formula's.
            double measuredSineEqDbv = request.MeasuredSineEquivalentDbv(imd);
            double sineEqVrms = SweepCaptureSupport.DbvToVolt(measuredSineEqDbv);
            double noisePercent = sineEqVrms > 0.0 ? 100.0 * noiseVrms[channel] / sineEqVrms : 0.0;
            double powerWatt = request.LoadOhms > 0.0 ? sineEqVrms * sineEqVrms / request.LoadOhms : 0.0;

            // Contiguous from order 2: the chart's per-order traces are positional, and a gap would
            // shift every later order onto the wrong trace.
            var orderPercent = new List<double>();
            for (int order = 2; ; order++)
            {
                var match = imd.PerOrder.FirstOrDefault(o => o.Order == order);
                if (match.Order != order)
                    break;
                orderPercent.Add(match.Ratio * 100.0);
            }

            yield return new ImdSweepPoint(
                channel,
                step.SineEquivalentDbv,
                imd.ToneLowDbv,
                imd.ToneHighDbv,
                measuredSineEqDbv,
                imd.CombinedRmsDbv,
                measuredSineEqDbv - step.SineEquivalentDbv,
                powerWatt,
                imd.ImdPercent,
                orderPercent,
                noisePercent,
                imd.ToneLowFreqHz,
                imd.ToneHighFreqHz,
                snapshot.PreviewFft,
                snapshot.PreviewScope);
        }
    }

    /// <summary>
    /// The loudest stimulus any measured channel reported, as its sine-equivalent level -- the
    /// quantity this sweep's ladder is in, read through the request so a DIM comb is read as a comb --
    /// or negative infinity when no channel resolved the pair.
    /// </summary>
    private static double MeasuredSineEquivalentDbv(SpectrumSnapshot[] snapshots, ImdSweepRequest request)
    {
        double best = double.NegativeInfinity;
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Meters?.Intermodulation is { } imd)
                best = Math.Max(best, request.MeasuredSineEquivalentDbv(imd));
        }

        return best;
    }

    /// <summary>Progress frames carry the <see cref="StreamFlags.IntermodulationSweep"/> flag so the client routes them to this sweep's store, not the THD one's.</summary>
    private void BroadcastProgress(int index, int total, double currentLevelVolt, ThdSweepPhase phase) =>
        hub.Broadcast(StreamFrame.EncodeSweepProgress(index, total, currentLevelVolt, phase, StreamFlags.IntermodulationSweep));

    /// <summary>
    /// One planned point: the snapped pair and the levels to play it at -- or, on an output-referred
    /// ladder, its target at the DUT's output, the levels being NaN until <see cref="At"/> fills them in.
    /// </summary>
    private readonly record struct Step(
        double LowHz, double HighHz, double LevelVolt, double SineEquivalentDbv, double LowDbv, double HighDbv,
        double OutputTargetDbv = double.NaN)
    {
        /// <summary>This step played at the sine-equivalent generator level <paramref name="sineEquivalentDbv"/>.</summary>
        public Step At(double sineEquivalentDbv, ImdSweepRequest request)
        {
            var (lowDbv, highDbv) = request.ToneLevelsDbv(sineEquivalentDbv);
            return this with
            {
                LevelVolt = SweepCaptureSupport.DbvToVolt(sineEquivalentDbv),
                SineEquivalentDbv = sineEquivalentDbv,
                LowDbv = lowDbv,
                HighDbv = highDbv,
            };
        }
    }

    /// <summary>The IMD sweep's own status fields -- see <see cref="SweepRunState{TPoint, TRequest, TExtra}"/>.</summary>
    private sealed record ImdExtra(double CurrentLevelVolt, IntermodulationMethod Method, int MaxOrder);
}
