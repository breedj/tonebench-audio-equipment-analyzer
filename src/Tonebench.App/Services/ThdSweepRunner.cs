using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Drives a stepped THD-vs-frequency sweep: for each coherent frequency, set the generator, wait
/// for the analysis to settle, and record the harmonics.
///
/// Server-side rather than client-side on purpose. Every step is a stimulus change, and a stimulus
/// change has two hard rules attached (flush the ring buffers, and discard the audio still queued
/// for the DAC when the flush happened — see <see cref="SpectrumPipeline.Flush"/>). Both already
/// live inside <see cref="DeviceSessionService.ConfigureGeneratorAsync"/>; driving the loop from the
/// browser would mean re-implementing them across the network, once per client. It also means a
/// sweep survives a browser reload — the UI re-attaches through <see cref="Status"/>.
///
/// Kept out of the endpoint file for the same reason as <see cref="MeasurementSaveService"/>: it is
/// testable against <c>SimulatedDevice</c> without spinning up a host.
/// </summary>
public sealed class ThdSweepRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    SpectrumBroadcastHub hub,
    ILogger<ThdSweepRunner> logger) : IMeasurementRun
{
    private const double ProbeFrequencyHz = 1000.0;

    /// <summary>
    /// Fresh signal between two averages, as a fraction of one record — see
    /// <see cref="SpectrumPipelineOptions.AverageHopFraction"/>. Welch's 50 %: eight averages cost
    /// 4.5 records rather than 8, and keep about 90 % of the variance reduction of fully
    /// independent ones. The sweep sets this and the live view does not, because here an average
    /// that adds nothing is time added to every single point.
    /// </summary>
    private const double AverageHopFraction = 0.5;

    private readonly SemaphoreSlim _gate = new(1, 1);

    private CancellationTokenSource? _cts;
    private Task? _sweepTask;

    /// <summary>
    /// The status, the points and the park -- shared in shape with the IMD sweep's; see
    /// <see cref="SweepRunState{TPoint, TRequest, TExtra}"/>. The axis survives an emptied slot, which
    /// is what Clear always did.
    /// </summary>
    private readonly SweepRunState<ThdSweepPoint, ThdSweepRequest, ThdExtra> _state = new(
        new ThdExtra(SweepAxis.Frequency, 0.0, 0.0, 0.0, ThdMethod.Conventional),
        emptied: extra => extra with { CurrentFreqHz = 0.0, CurrentAmplitudeVolt = 0.0, GeneratorAmpDbv = 0.0, ThdMethod = ThdMethod.Conventional });

    /// <summary>
    /// The frequency-normalized method's working state: every point's located harmonics, kept
    /// past <see cref="BuildPoints"/>, and each channel's fundamental response as measured so far.
    /// Only the sweep task touches these — they are not in <see cref="_state"/>, since nothing else
    /// reads them and the state's points are what carry the result out.
    /// </summary>
    private readonly List<RawPoint> _rawPoints = [];
    private readonly FundamentalResponse[] _fundamentalResponse = [new(), new()];

    /// <summary>
    /// The request the most recent sweep ran with, or null if none has run. Saving a result needs
    /// it: the as-run parameters must be the ones the points were actually measured under, not
    /// whatever the config panel happens to show by the time someone presses Save.
    /// </summary>
    public ThdSweepRequest? LastRequest => _state.LastRequest;

    /// <summary>Points the last run retook -- see <see cref="SweepPointTrust"/>. For tests and nothing else.</summary>
    internal int RetakesLastRun { get; private set; }

    /// <summary>How many input ranges the last run measured a noise floor for -- see <see cref="RangeNoiseFloors"/>. For tests and nothing else.</summary>
    internal int NoiseFloorRangesLastRun { get; private set; }

    public bool Running => _state.Running;

    public ThdSweepStatus Status => _state.Read(v => new ThdSweepStatus(
        v.Running, v.Phase, v.Index, v.Total, v.Extra.CurrentFreqHz, v.Extra.GeneratorAmpDbv, v.Error, v.Points,
        v.Extra.Axis, v.Extra.CurrentAmplitudeVolt, v.Extra.ThdMethod, v.StopReason, v.PointsWithoutReading));

    /// <summary>
    /// Validates the request, works out the frequency grid, and starts the sweep on a background
    /// task. Returns as soon as the grid is known — the sweep itself takes minutes, and the level
    /// probe alone is several captures, so neither belongs inside an HTTP request.
    /// </summary>
    /// <exception cref="InvalidOperationException">A sweep is already running, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not something that can be swept.</exception>
    public async Task<ThdSweepStarted> StartAsync(ThdSweepRequest request, CancellationToken ct)
    {
        request = Prepare(request);

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        // Synchronously with the caller, so a rate this analyzer does not have is a 409 on this
        // request rather than an exception on the task RunAsync is about to be spawned on. After the
        // Connected check, because Capabilities is only valid once the device has connected. See
        // DeviceSessionService.RequireSupportedSampleRate for why the call there is not enough.
        session.RequireSupportedSampleRate(request.EffectiveSampleRateHz);

        // And whether its *stimulus* can be played at that rate, which is a different question:
        // a QA403 with the 384 kHz opt-in captures there and cannot drive its generator there at
        // all. Asked at the same moment and for the same reason as the line above -- a refusal
        // the caller can still see, rather than one that arrives on the task RunAsync is about
        // to be spawned on. See DeviceSessionService.RequirePlayableStimulusRate.
        session.RequirePlayableStimulusRate(request.EffectiveSampleRateHz);

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A sweep is already running.");

            var steps = BuildSteps(request);

            _state.Begin(
                ThdSweepPhase.DeterminingLevel, steps.Length,
                new ThdExtra(
                    request.Axis, 0.0, 0.0,
                    request.Axis == SweepAxis.Amplitude && !request.OutputReferredLadder
                        ? steps[0].GeneratorDbv
                        : request.LevelMode == ThdSweepLevelMode.GeneratorVoltage ? request.LevelDbv : SweepPointEngine.ProbeStartDbv,
                    request.ThdMethod),
                request);

            _rawPoints.Clear();
            foreach (var response in _fundamentalResponse)
                response.Clear();

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _sweepTask = Task.Run(() => RunAsync(request, steps, cts.Token), CancellationToken.None);

            return new ThdSweepStarted(
                steps.Length,
                [.. steps.Select(s => s.FrequencyHz)],
                // The ladder in volts: the generator's, or an output-referred ladder's targets at the DUT's output.
                request.Axis == SweepAxis.Amplitude
                    ? [.. steps.Select(s => DbvToVolt(request.OutputReferredLadder ? s.OutputTargetDbv : s.GeneratorDbv))]
                    : []);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// The request as this bench will run it, validated: the rate ladder and the generator ceiling
    /// stamped on, the fixed analysis resolved onto that ladder. Every start goes through here, and
    /// so does <see cref="ThdLevelSequence"/>, which checks every level of a list before its first
    /// pass rather than finding the bad one two passes in.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The request is not something that can be swept.</exception>
    internal ThdSweepRequest Prepare(ThdSweepRequest request)
    {
        // Which rates this sweep may choose among is a property of the bench, not a constant, so it
        // is stamped on here -- before Validate(), which reads MaxFrequencyHz and would otherwise
        // check the run against one ladder and perform it on another. In the runner rather than in
        // the endpoint because every start goes through here, so a new endpoint cannot forget it.
        request = request with { AvailableSampleRatesHz = session.SweepSampleRatesHz, MaxGeneratorDbv = session.MaxGeneratorDbv };

        // And the fixed analysis put on that ladder: 192 kHz / 131072 where the bench has it, the
        // same bin width at a rate it does have otherwise -- a sweep that used to be refused on a
        // 96 kHz card. Before Validate, so what is checked, run and saved is what the bench performs.
        request = request.ResolveFixedAnalysis();

        request.Validate();
        return request;
    }

    /// <summary>
    /// The run in flight, or the last one, as a task that completes once it has fully unwound --
    /// terminal phase set, generator silent, pipeline options back. Never faults: the run's own
    /// failures end up on <see cref="Status"/>. What <see cref="ThdLevelSequence"/> waits on between
    /// one pass and the next.
    /// </summary>
    internal Task Completion => _sweepTask ?? Task.CompletedTask;

    /// <summary>
    /// Asks a running sweep to stop and waits for it to unwind. The points already measured are
    /// kept — a sweep abandoned halfway is still a measurement of the part it covered, and the
    /// previous app kept them too.
    /// </summary>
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

    /// <summary>
    /// Discards the sweep on screen and returns the emptied status.
    /// </summary>
    /// <remarks>
    /// Server-side, because the runner is the source of truth and the browser is a mirror: a
    /// client-only clear comes straight back on the next <c>GET /api/sweep/status</c>, which is
    /// what a reload, a second tab, and every switch back to the sweep screen all perform.
    /// <para>
    /// The whole progress block is reset with the points, not just the list — leaving
    /// <c>Finished · 50 points</c> next to an empty chart states something that is no longer true.
    /// <see cref="LastRequest"/> deliberately survives: it is the as-run configuration of a sweep
    /// that is gone, and <see cref="MeasurementSaveService.SaveSweepAsync"/> is already gated on
    /// the points being non-empty, so it can never be saved against.
    /// </para>
    /// </remarks>
    /// <exception cref="InvalidOperationException">A sweep is running — clearing would race the writer still appending to the list.</exception>
    public ThdSweepStatus Clear()
    {
        _state.Clear();
        return Status;
    }

    /// <summary>
    /// Points the runner at the measurement now on screen: the sweep it holds is parked under the
    /// measurement it belongs to, and whatever that one had parked becomes the live sweep. Returns
    /// the status the caller should now show.
    ///
    /// <para>See <see cref="RunParking{TState}"/> for why the server has to know this at all —
    /// in short, <b>Save sweep result</b> reads <see cref="Status"/>, so the points on screen and
    /// the points that would be saved have to be the same measurement's. Called when a sweep
    /// screen is <i>arrived at</i>, not on every switch: nothing but a sweep writes this runner, so
    /// leaving the owner alone while the user is on an unrelated measurement is what keeps a
    /// reload mid-sweep re-attaching exactly as it did before this existed.</para>
    ///
    /// <para>Ignored while a sweep is running, rather than throwing: a measurement switch is
    /// refused client-side while anything runs, and a park that raced the writer appending to
    /// the point list would be worse than a no-op.</para>
    /// </summary>
    public ThdSweepStatus SwitchOwner(string? owner)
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

    private async Task RunAsync(ThdSweepRequest request, SweepStepPlan[] steps, CancellationToken ct)
    {
        // The point loop the IMD sweep shares -- see SweepPointEngine. The range ratchets only on the
        // amplitude axis: an ascending level ladder needs it, while a frequency sweep's gain is not
        // monotone and a ratchet would hold every later point at the range one peak needed.
        var engine = new SweepPointEngine(
            session, pipeline, logger, "sweep", ratchetRange: request.Axis == SweepAxis.Amplitude, request.MeasureNoiseFloor,
            (trust, index, outputRangeDbv, token) => MeasureNoiseFloorAsync(request, trust, index, steps.Length, outputRangeDbv, token),
            () => _state.SetPhase(ThdSweepPhase.Sweeping));

        // Set only once everything below has been unwound -- see the end of the finally block.
        var terminalPhase = ThdSweepPhase.Failed;
        string? terminalError = null;

        try
        {
            // The as-run configuration, once, before anything else. Nothing recorded it before, so a
            // log showing dropped chunks during a sweep could not answer the first question anyone
            // asks of it — which resolution mode and FFT size were actually in play.
            if (request.Axis == SweepAxis.Amplitude)
            {
                logger.LogInformation(
                    "THD-vs-amplitude sweep starting: {StartVolt:0.####}-{EndVolt:0.####} V at {FreqHz:0.##} Hz, "
                        + "{StepsPerOctave}/octave, {Points} points, {SampleRateHz:0} Hz, fixed {FftSize} points, "
                        + "{Averages} averages, load {LoadOhms:0.##} Ohm",
                    request.StartAmplitudeVolt, request.EndAmplitudeVolt,
                    steps.Length > 0 ? steps[0].FrequencyHz : request.FixedFreqHz,
                    request.StepsPerOctave, steps.Length, request.SampleRateHz, request.FftSize,
                    request.AverageCount, request.LoadOhms);
            }
            else
            {
                logger.LogInformation(
                    "THD sweep starting: {StartHz:0.##}-{EndHz:0.##} Hz, {StepsPerOctave}/octave, {Points} points, "
                        + "{SampleRateHz:0} Hz, adaptive {Adaptive} ({FftDescription}), {Averages} averages, "
                        + "level {LevelValue:0.##} {LevelUnit} ({LevelMode}), noise floor first: {NoiseFloor}",
                    request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, steps.Length,
                    request.EffectiveSampleRateHz, request.AdaptiveResolution,
                    request.AdaptiveResolution
                        ? $"{steps.Max(s => s.FftSize)}-{steps.Min(s => s.FftSize)} points"
                        : $"fixed {request.FftSize} points",
                    request.AverageCount, request.LevelValue, request.LevelUnit, request.LevelMode,
                    request.MeasureNoiseFloor);
            }

            await engine.BeginAsync(
                BuildSweepOptions(pipeline.Options, request), new AcquisitionConfig(request.EffectiveSampleRateHz, 2), ct);

            // The level to sweep at, and the seed for the range prediction. A generator-referred
            // level needs nothing measured -- the first point seeds the predictor itself. An
            // output-referred one is solved by the engine's probe, whose own last reading doubles as
            // the seed: it is a measurement of this DUT's output at a known generator level, which is
            // exactly what the predictor is. On the amplitude axis that probe is at the ladder's
            // first target and the sweep's own tone; on the frequency axis at 1 kHz.
            double generatorAmpDbv;
            if (request.Axis == SweepAxis.Amplitude && !request.OutputReferredLadder)
            {
                generatorAmpDbv = VoltToDbv(request.StartAmplitudeVolt);
            }
            else if (request.LevelMode == ThdSweepLevelMode.GeneratorVoltage)
            {
                generatorAmpDbv = request.LevelDbv;
                engine.SeedPredictor(double.NegativeInfinity, generatorAmpDbv);
            }
            else
            {
                // The probe is its own capture at its own frequency, so under adaptive resolution
                // it gets the size its tone would be swept at -- and must be snapped against that
                // same size, or the tone leaks and the level it solves for is read off a smeared
                // fundamental.
                double probeHz = request.Axis == SweepAxis.Amplitude ? request.FixedFreqHz : ProbeFrequencyHz;
                int probeFftSize = request.FftSizeAt(probeHz);
                double probeToneHz = CoherentFrequency.Nearest(probeHz, request.EffectiveSampleRateHz, probeFftSize).FrequencyHz;
                double targetDbv = request.Axis == SweepAxis.Amplitude ? steps[0].OutputTargetDbv : request.LevelDbv;

                generatorAmpDbv = await engine.ResolveOutputLevelAsync(
                    new OutputLevelTarget(targetDbv, request.LevelUnit, request.LoadOhms),
                    (genDbv, token) => CaptureWithStimulusAsync(ToneConfig(probeToneHz, genDbv, request), request, probeFftSize, token),
                    MeasuredFundamentalDbv,
                    phase =>
                    {
                        _state.SetPhase(phase);
                        BroadcastProgress(0, 0, ProbeFrequencyHz, phase);
                    },
                    SetGeneratorAmpDbv,
                    ct);
            }

            SetGeneratorAmpDbv(generatorAmpDbv);

            await engine.MeasureFloorBeforeTheSweepAsync(ct);

            _state.SetPhase(ThdSweepPhase.Sweeping);

            for (int i = 0; i < steps.Length; i++)
            {
                ct.ThrowIfCancellationRequested();

                var step = steps[i];

                // The rest comes before the point's progress is announced, so the status reads
                // "Resting" with the previous point still the last one measured.
                if (i > 0)
                {
                    await engine.RestAsync(request.RestSeconds, () =>
                    {
                        _state.SetPhase(ThdSweepPhase.Resting);
                        BroadcastProgress(i, steps.Length, 0.0, ThdSweepPhase.Resting);
                    }, ct);
                }

                // The level is the sweep-wide one on the frequency axis and the swept variable on the
                // amplitude axis; the status readout follows whichever it is. An output-referred
                // ladder names a target instead, and the level it is played at is found per point.
                double stepAmpDbv = request.Axis == SweepAxis.Amplitude && !request.OutputReferredLadder
                    ? step.GeneratorDbv
                    : generatorAmpDbv;
                if (request.Axis == SweepAxis.Amplitude)
                    SetGeneratorAmpDbv(stepAmpDbv);

                double progressDbv = request.OutputReferredLadder ? step.OutputTargetDbv : stepAmpDbv;
                _state.SetProgress(i, extra => extra with { CurrentFreqHz = step.FrequencyHz, CurrentAmplitudeVolt = DbvToVolt(progressDbv) });
                BroadcastProgress(i, steps.Length, ProgressX(request, step.FrequencyHz, progressDbv), ThdSweepPhase.Sweeping);

                double playedHz = step.FrequencyHz;
                Func<SpectrumSnapshot, ChannelReading> judge = snapshot => snapshot.Meters is not { } meters
                    ? ChannelReading.NoReading
                    : SweepCaptureSupport.ToneIsWherePlayed(meters.FundamentalFreqHz, playedHz, snapshot.BinSizeHz)
                        ? ChannelReading.Ok
                        : ChannelReading.ToneMismatch;

                PointCapture point;
                string? levelStopReason = null;
                if (request.OutputReferredLadder)
                {
                    var levelled = await engine.MeasureAtOutputLevelAsync(
                        i, steps.Length, new OutputLevelTarget(step.OutputTargetDbv, request.LevelUnit, request.LoadOhms),
                        (genDbv, token) => CaptureWithStimulusAsync(ToneConfig(playedHz, genDbv, request), request, step.FftSize, token),
                        MeasuredFundamentalDbv,
                        step.FftSize, request.AverageCount, AverageHopFraction,
                        [request.ProcessLeft, request.ProcessRight], judge, SetGeneratorAmpDbv, ct);

                    // Not the level asked for -- short of 80 % of the target at the ceiling, or a
                    // repeat of the previous point there -- so not a point: the sweep ends here.
                    if (!levelled.Kept)
                    {
                        _state.SetStopReason(levelled.StopReason!);
                        logger.LogWarning("Sweep stopped at point {Index}/{Total}: {Reason}", i + 1, steps.Length, levelled.StopReason);
                        break;
                    }

                    point = levelled.Point;
                    stepAmpDbv = levelled.GeneratorDbv;
                    levelStopReason = levelled.StopReason;
                }
                else
                {
                    point = await engine.MeasurePointAsync(
                        i, steps.Length, stepAmpDbv,
                        token => CaptureWithStimulusAsync(ToneConfig(playedHz, stepAmpDbv, request), request, step.FftSize, token),
                        step.FftSize, request.AverageCount, AverageHopFraction,
                        [request.ProcessLeft, request.ProcessRight], judge,
                        ProgressDescription(request, step),
                        ct);
                }

                CountPointsWithoutReading(point.Captured, i + 1, steps.Length);

                var points = new List<ThdSweepPoint>();
                foreach (var built in BuildPoints(step.FrequencyHz, stepAmpDbv, request, point.Snapshots, point.NoiseVrms))
                {
                    var made = built with { Suspect = point.Captured.SuspectByChannel[built.Channel] };
                    points.Add(made);
                    _state.AddPoint(made);
                    hub.Broadcast(StreamFrame.EncodeSweepPoint(made, (uint)i));
                }

                if (request.ThdMethod == ThdMethod.FrequencyNormalized)
                    NormalizeNewlyReferencedPoints(step.FrequencyHz, point.Snapshots, i, point.Captured.SuspectByChannel);

                // The point that crossed the threshold stays -- it is the one that says where the
                // DUT gave up -- and the sweep ends here as Finished, not as a phase of its own.
                // Below the floor the threshold is not tested: a noise-limited THD at the bottom of
                // a wide sweep is not the DUT giving up. Judged on the ladder's own rung, i.e. the
                // target in an output mode rather than the level the search landed on.
                double ladderDbv = request.OutputReferredLadder ? step.OutputTargetDbv : step.GeneratorDbv;
                var (decision, stopPoint) = engine.ObserveStop(
                    points, p => p.ThdPercent, p => p.Suspect, request.StopThdPercent,
                    armed: OutputLevelRange.StopArmedAt(ladderDbv, request.StopFromLevelDbv));
                if (decision != StopDecision.Continue)
                {
                    string channelName = stopPoint!.Channel == 0 ? "L" : "R";
                    string at = request.OutputReferredLadder
                        ? OutputLevelRange.Describe(step.OutputTargetDbv, request.LevelUnit, request.LoadOhms)
                        : $"{DbvToVolt(stepAmpDbv):0.###} Vrms";
                    _state.SetStopReason(
                        $"Stopped at {at}: THD {stopPoint.ThdPercent:0.###} % on {channelName} exceeded {request.StopThdPercent:0.###} %."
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
                    logger.LogInformation("Sweep stopped after point {Index}/{Total}: {Reason}", i + 1, steps.Length, levelStopReason);
                    break;
                }
            }

            NoiseFloorRangesLastRun = engine.Floors.Count;
            _state.SetProgress(steps.Length, extra => extra with { CurrentFreqHz = 0.0, CurrentAmplitudeVolt = 0.0 });
            terminalPhase = ThdSweepPhase.Finished;

            var (flagged, withoutReading) = _state.Tally(p => p.Suspect != SweepSuspect.None);
            logger.LogInformation(
                "THD sweep finished: {Retakes} points retaken, {Flagged} readings flagged, {WithoutReading} points without a reading",
                engine.Trust.Retakes, flagged, withoutReading);
        }
        catch (OperationCanceledException)
        {
            terminalPhase = ThdSweepPhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "THD sweep failed");
            terminalPhase = ThdSweepPhase.Failed;
            terminalError = ex.Message;
        }
        finally
        {
            RetakesLastRun = engine.Trust.Retakes;

            await engine.TearDownAsync();

            // The terminal phase lands last, after the generator is silent, the acquisition this
            // sweep started is stopped and the pipeline options are back. `Running` is derived from
            // the phase, so this is what makes "the sweep is no longer running" mean "and it has
            // finished cleaning up" -- announcing Finished first left a window where a caller could
            // save, or read pipeline.Options, and see the sweep's own state instead of its own.
            _state.SetPhase(terminalPhase, terminalError);
            var (index, total) = _state.Progress;
            BroadcastProgress(index, total, 0.0, terminalPhase);
        }
    }

    /// <summary>
    /// The points a sweep will measure, in order — one frequency and one generator level each,
    /// whichever of the two is the axis. Both axes produce the same shape so the loop in
    /// <see cref="RunAsync"/> never has to branch on the mode again.
    /// </summary>
    private static SweepStepPlan[] BuildSteps(ThdSweepRequest request) =>
        request.Axis == SweepAxis.Amplitude ? BuildAmplitudeSteps(request) : BuildFrequencySteps(request);

    private static SweepStepPlan[] BuildFrequencySteps(ThdSweepRequest request)
    {
        double sampleRateHz = request.EffectiveSampleRateHz;
        double maxHz = request.MaxSweepFreqHz;
        double levelDbv = request.LevelDbv;

        // The requested grid, then -- for the frequency-normalized method -- the same per-octave
        // step continued past the end, so that the fundamental exists at 2f..5f of every requested
        // point. Continued, not re-spaced: LogPerOctave over the widened span would move every
        // requested point (see SweepPoints.ExtendPerOctave). The extension points are measured
        // like any other and reported like any other; only their own normalized figures stay null,
        // since nothing above them was measured.
        double[] requested = SweepPoints.LogPerOctave(request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave);
        double[] desired = request.ReferenceEndFreqHz > request.EndFreqHz
            ? [.. requested, .. SweepPoints.ExtendPerOctave(request.EndFreqHz, request.ReferenceEndFreqHz, request.StepsPerOctave)]
            : requested;

        SweepStepPlan[] steps = request.AdaptiveResolution
            ? [.. SweepPoints.SnapAndDedupeAdaptive(desired, sampleRateHz, request.FftSizeAt, maxHz)
                .Select(s => new SweepStepPlan(s.FrequencyHz, s.FftSize, levelDbv))]
            : [.. SweepPoints.SnapAndDedupe(desired, sampleRateHz, request.FftSize, maxHz)
                .Select(t => new SweepStepPlan(t.FrequencyHz, request.FftSize, levelDbv))];

        if (steps.Length == 0)
            throw new ArgumentOutOfRangeException(nameof(request), $"No sweep frequency falls below {maxHz:0} Hz at this sample rate.");

        return steps;
    }

    /// <summary>
    /// One tone, snapped once, played at each of a log-spaced ladder of generator amplitudes.
    ///
    /// There is no snap pass here, and no adaptive sizing: the frequency never moves, so coherence is
    /// settled before the sweep starts. The ladder still has to be de-duplicated, which is what
    /// <see cref="SweepPoints.LevelLadder"/> adds over <see cref="SweepPoints.LogPerOctave"/>: a span
    /// under one octave otherwise repeats its end level, and the save refuses a level measured twice.
    /// Log spacing over any positive quantity — a voltage octave is a doubling — which is what the
    /// previous app's <c>GetLineairSpacedLogarithmicValuesPerOctave</c> did for this screen.
    /// </summary>
    private static SweepStepPlan[] BuildAmplitudeSteps(ThdSweepRequest request)
    {
        var tone = CoherentFrequency.Nearest(request.FixedFreqHz, request.SampleRateHz, request.FftSize);

        // An output-referred ladder is spaced in the target's own quantity, and its generator levels
        // are found per point -- see OutputLevelRange.
        if (request.OutputReferredLadder)
        {
            return [.. OutputLevelRange.LadderDbv(request.LevelUnit, request.StartLevelValue, request.EndLevelValue, request.StepsPerOctave, request.LoadOhms)
                .Select(target => new SweepStepPlan(tone.FrequencyHz, request.FftSize, double.NaN, target))];
        }

        var volts = SweepPoints.LevelLadder(request.StartAmplitudeVolt, request.EndAmplitudeVolt, request.StepsPerOctave);

        return [.. volts.Select(v => new SweepStepPlan(tone.FrequencyHz, request.FftSize, VoltToDbv(v)))];
    }

    /// <summary>
    /// The sweep's analysis settings. Two of these differ from anything the live view would set and
    /// are the difference between a working sweep and a broken one:
    ///
    /// <list type="bullet">
    /// <item><c>HarmonicMaxFreqHz = Nyquist</c> — otherwise every harmonic of a point above ~7 kHz
    /// is outside the 20 kHz measurement band and THD reads 0. See that option's own remarks.</item>
    /// <item><c>FundamentalMinSearchHz</c> lowered below the sweep's start — it defaults to 200 Hz so
    /// mains hum is never mistaken for the fundamental, but a sweep starting at 20 Hz would then
    /// fail to locate its own tone for the whole bottom decade.</item>
    /// </list>
    ///
    /// <c>SingleShot</c> is on for the entire sweep: each point's arming flush is the one
    /// <see cref="DeviceSessionService.ConfigureGeneratorAsync"/> already performs.
    ///
    /// <c>CapturePreview</c> is also always on here — see its own remarks on why the sweep is the
    /// one caller that needs it, and the live FFT screen never does.
    /// </summary>
    private static SpectrumPipelineOptions BuildSweepOptions(SpectrumPipelineOptions current, ThdSweepRequest request) =>
        current with
        {
            FftSize = request.FftSize,
            Window = request.Window,

            // A single average is "no averaging", not "Linear with count 1". SpectrumAverager treats
            // count <= 1 as Off and leaves its Count at 0, so asking for Linear here would leave
            // ProcessChannel's `averagesTaken >= AverageCount` false forever and every point would
            // time out waiting for a capture that can never complete.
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
            HarmonicMaxFreqHz = request.EffectiveSampleRateHz / 2.0,

            // Averaging paced by fresh signal rather than by the display tick. Without this the
            // sweep paid AverageCount/TargetFrameRateHz per point for averages that overlapped by
            // ~93 % at a large FFT size -- see SpectrumPipelineOptions.AverageHopFraction. Welch's
            // 50 % is the standard trade: eight averages cost 4.5 records instead of 8 and keep
            // about 90 % of the variance reduction of fully independent ones.
            AverageHopFraction = AverageHopFraction,
            FundamentalMinSearchHz = Math.Min(current.FundamentalMinSearchHz, request.SweepToneFreqHz / 2.0),
        };

    /// <summary>
    /// The generator-off residual, per channel: the <em>mean level of one bin</em> across the
    /// measurement band. Measured once at the start of a sweep — the previous app did the same, and
    /// the noise floor of an analyzer plus DUT does not depend on which tone is playing.
    ///
    /// Per bin, not band-integrated, and that choice is the whole point of this method. The two
    /// figures differ by √(bins in the band) — about 35 dB at 20 Hz–20 kHz — so the band-integrated
    /// version this used to return plotted the noise trace an order of magnitude *above* the THD
    /// traces it shares an axis with, and nowhere near the previous app's reading for the same
    /// hardware. That app took <c>fft.Skip(fundamentalBin + 1).Average()</c>
    /// (<c>frmThdFrequency.cs</c>), i.e. the arithmetic mean of the per-bin amplitudes, and this
    /// matches it so the two are comparable.
    ///
    /// Two consequences worth knowing, both inherent to a per-bin figure rather than bugs:
    /// it scales with bin width, so the same hardware reads ~3 dB lower at each doubling of FFT
    /// size; and it is not the noise term in THD+N, which does integrate the band. If you want
    /// "how many volts of noise are there", read THD+N, not this.
    ///
    /// <para><b>Always captured at <see cref="SweepResolution.BoundsFor"/>'s ceiling, never at the
    /// size a given point is swept at.</b> That bin-width dependence above is why. Under adaptive
    /// resolution the FFT shrinks as frequency rises, so measuring this per point makes every point
    /// internally consistent and the *trace* meaningless: measured on the simulator, the noise floor
    /// climbed 16.8 dB from 20 Hz to 20 kHz in 3.4 dB steps, one at each FFT-size halving, purely
    /// from the resolution change and with the real noise constant. On a DUT whose THD sits near the
    /// residual that crosses the noise trace above the distortion traces part-way up the sweep.
    /// Since the generator is off, the size is free to choose, and pinning it to the ceiling costs
    /// nothing: the ceiling is a record-*time* bound, so it yields the same 1.465 Hz bin at every
    /// supported sample rate, which makes an adaptive sweep's noise trace identical to a fixed one's
    /// with no scaling factor and no white-noise assumption.</para>
    /// </summary>
    private async Task<double[]> MeasureNoiseFloorAsync(
        ThdSweepRequest request, SweepPointTrust trust, int index, int total, double? outputRangeDbv, CancellationToken ct)
    {
        var noiseVrms = new double[2];
        if (!request.MeasureNoiseFloor)
            return noiseVrms;

        _state.SetPhase(ThdSweepPhase.NoiseFloor);
        BroadcastProgress(index, total, 0.0, ThdSweepPhase.NoiseFloor);

        // Through the trust check for the stream and the record only -- there is no tone to judge.
        // A spliced noise record is one every point of the sweep is then referenced against.
        int fftSize = NoiseFloorFftSize(request);
        var captured = await trust.CaptureAsync(
            token => CaptureWithStimulusAsync(GeneratorConfig.Off, request, fftSize, token, outputRangeDbv),
            fftSize, request.AverageCount, AverageHopFraction,
            [request.ProcessLeft, request.ProcessRight], judge: null, "noise floor", ct);
        foreach (var snapshot in captured.Snapshots)
        {
            int ch = snapshot.Channel == StreamChannel.Left ? 0 : 1;

            // The meters' own noise figure is SNR-derived and needs a fundamental to reference; with
            // the generator off there isn't one, so read the retained trace directly.
            noiseVrms[ch] = MeanBandBinVrms(snapshot, pipeline.Options.MeasurementLoFreqHz, pipeline.Options.MeasurementHiFreqHz);
        }

        return noiseVrms;
    }

    /// <summary>
    /// Applies a stimulus and returns the analysis of the first fully-averaged record after it.
    ///
    /// The ordering here is the whole point of the class. <see cref="DeviceSessionService.ConfigureGeneratorAsync"/>
    /// flushes the ring buffers *and* discards the audio still queued for the DAC, so with
    /// <c>SingleShot</c> already on, that one call is also the arming of this capture. Do NOT add a
    /// <c>pipeline.Flush(0)</c> after it: <c>SampleRingBuffer.Reset(0)</c> would clear the pending
    /// in-flight discard counter, the window would refill with pre-change audio, and the step would
    /// land back inside the very record the flush existed to protect.
    /// </summary>
    /// <param name="silentAtOutputRangeDbv">For the generator-off noise capture: the output range to hold -- see <see cref="RangeNoiseFloors"/>.</param>
    private async Task<SpectrumSnapshot[]> CaptureWithStimulusAsync(
        GeneratorConfig generator, ThdSweepRequest request, int fftSize, CancellationToken ct, double? silentAtOutputRangeDbv = null)
    {
        // Strictly before ConfigureGeneratorAsync, which is what flushes. Changing FftSize makes the
        // acquisition thread allocate replacement ring buffers, and doing that *after* the flush
        // would discard the flush's own state -- the buffers it emptied are not the buffers the next
        // record fills. (The stimulus-latency discard survives either order now, because
        // EnsureRingBuffers carries it across, but the emptying itself still has to come last.)
        if (pipeline.Options.FftSize != fftSize)
            pipeline.Options = pipeline.Options with { FftSize = fftSize };

        await session.ConfigureGeneratorAsync(generator, ct, silentAtOutputRangeDbv: silentAtOutputRangeDbv);
        await WaitForCaptureAsync(request, fftSize, ct);
        return pipeline.LatestSnapshots();
    }

    private Task WaitForCaptureAsync(ThdSweepRequest request, int fftSize, CancellationToken ct) =>
        SweepCaptureSupport.WaitForSingleShotAsync(pipeline, CaptureTimeout(request, fftSize), ct);

    /// <summary>How long one point may take — see <see cref="SweepCaptureSupport.CaptureTimeout"/>; the settle time is the session's.</summary>
    private TimeSpan CaptureTimeout(ThdSweepRequest request, int fftSize) =>
        SweepCaptureSupport.CaptureTimeout(fftSize, request.EffectiveSampleRateHz, request.AverageCount, AverageHopFraction, session.CaptureDelayMs, session.StreamSettleMs);

    /// <summary>
    /// The FFT size the noise floor is captured at — the largest the sweep's sample rate allows, in
    /// both modes. See <see cref="MeasureNoiseFloorAsync"/> for why it is deliberately not the size
    /// any particular point is swept at.
    /// </summary>
    private static int NoiseFloorFftSize(ThdSweepRequest request) =>
        request.AdaptiveResolution
            ? SweepResolution.BoundsFor(request.EffectiveSampleRateHz).Ceiling
            : request.FftSize;

    private static GeneratorConfig ToneConfig(double freqHz, double ampDbv, ThdSweepRequest request)
    {
        var tone = new ChannelGeneratorConfig(true, [new GeneratorTone(freqHz, ampDbv)]) { Kind = GeneratorKind.Tones };
        return new GeneratorConfig(
            request.ProcessLeft ? tone : ChannelGeneratorConfig.Off,
            request.ProcessRight ? tone : ChannelGeneratorConfig.Off)
        {
            // The frequency is already coherent; snapping again is idempotent and keeps the device's
            // reported tone identical to the one this sweep recorded.
            SnapToBin = true,
        };
    }

    private static double MeasuredFundamentalDbv(SpectrumSnapshot[] snapshots) => SweepCaptureSupport.MeasuredFundamentalDbv(snapshots);


    private static IEnumerable<ThdSweepPoint> BuildPoints(
        double freqHz, double generatorAmpDbv, ThdSweepRequest request, SpectrumSnapshot[] snapshots, double[] noiseVrms)
    {
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Meters is not { } meters)
                continue;

            int channel = snapshot.Channel == StreamChannel.Left ? 0 : 1;

            var point = SweepCaptureSupport.PointFromMeters(
                freqHz,
                channel,
                meters,
                generatorAmpDbv,
                request.LoadOhms,
                noiseVrms[channel],
                snapshot.PreviewFft,
                snapshot.PreviewScope);

            // The noise-modulation reading: the amplitude axis alone, where the one tone is played at
            // every level and its bands can be compared from point to point. Cut around the tone the
            // analyzer located, which is the one whose lines are in this spectrum.
            yield return request.Axis == SweepAxis.Amplitude
                ? point with
                {
                    NoiseBands = ThirdOctaveNoise.Measure(snapshot.Dbv, snapshot.BinSizeHz, snapshot.Sums, meters.FundamentalFreqHz),
                    InputRangeDbv = snapshot.Capture?.InputRangeDbv,
                }
                : point;
        }
    }

    private static double MeanBandBinVrms(SpectrumSnapshot snapshot, double loHz, double hiHz) =>
        SweepCaptureSupport.MeanBandBinVrms(snapshot, loHz, hiHz);

    /// <summary>
    /// Counts a measured channel that gave no reading -- no point is made from it, so without this
    /// the only trace of it was a gap in the chart. Logged, since a gap says nothing about why.
    /// </summary>
    private void CountPointsWithoutReading(TrustedCapture captured, int pointNumber, int total)
    {
        int missing = captured.NoReadingByChannel.Count(n => n);
        if (missing == 0)
            return;

        _state.CountPointsWithoutReading(missing);

        logger.LogWarning(
            "Sweep point {Index}/{Total}: no fundamental found on {Channels} -- no point made",
            pointNumber, total, captured.NoReadingByChannel[0] && captured.NoReadingByChannel[1] ? "either channel" : captured.NoReadingByChannel[0] ? "L" : "R");
    }

    /// <summary>How a log line names a step: its frequency, or on the level axis its level.</summary>
    private static string ProgressDescription(ThdSweepRequest request, SweepStepPlan step) =>
        request.Axis == SweepAxis.Amplitude
            ? request.OutputReferredLadder
                ? OutputLevelRange.Describe(step.OutputTargetDbv, request.LevelUnit, request.LoadOhms)
                : $"{DbvToVolt(step.GeneratorDbv):0.####} V"
            : $"{step.FrequencyHz:0.##} Hz";

    /// <summary>
    /// The frequency-normalized method's second half, run after every point. Records the point's
    /// own harmonics and fundamental, then fills in the normalized figures of every point that
    /// <em>this</em> point completed the references for.
    ///
    /// <para>The normalization of a point at f needs the fundamental at 2f..Nf, which the sweep only
    /// reaches later, so the figures cannot be computed when the point is measured. They are
    /// filled in progressively instead: after the point at F is added, every earlier point whose
    /// n·f now lies inside the measured response gets its order-n figure — and never revised again,
    /// because interpolation reads the two neighbours of n·f, which are already there once the
    /// grid has passed it. So each order of each point is broadcast at most once more, with the
    /// point's <em>original</em> index, and the client replaces it in place (useSweep.ingestPoint
    /// keys on channel, frequency and level). A point is left alone until something about it
    /// changed, which bounds the re-broadcasts to a handful per new point rather than the whole
    /// list.</para>
    /// </summary>
    private void NormalizeNewlyReferencedPoints(double freqHz, SpectrumSnapshot[] snapshots, int pointIndex, int[] suspectByChannel)
    {
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Meters is not { } meters)
                continue;

            int channel = snapshot.Channel == StreamChannel.Left ? 0 : 1;

            // A reading of some other tone is not this frequency's fundamental, and the response is
            // what every lower point's normalized figure is divided by: kept out of it, it costs the
            // points that would have referenced it a neighbour, rather than giving them a wrong one.
            if ((suspectByChannel[channel] & SweepSuspect.ToneMismatch) != 0)
                continue;
            _rawPoints.Add(new RawPoint(pointIndex, channel, freqHz, meters.Harmonics));
            _fundamentalResponse[channel].Add(freqHz, Math.Pow(10.0, meters.FundamentalDbv / 20.0));
        }

        foreach (var raw in _rawPoints)
        {
            var normalized = FrequencyNormalizedDistortion.Compute(raw.FreqHz, raw.Harmonics, _fundamentalResponse[raw.Channel]);

            var updated = _state.ReplacePoint(
                p => p.Channel == raw.Channel && p.FreqHz == raw.FreqHz,
                current =>
                {
                    var candidate = current with
                    {
                        NormalizedThdPercent = Percent(normalized.Thd),
                        NormalizedHarmonicPercent = [.. normalized.HarmonicRatio.Select(Percent)],
                        NormalizedD6PlusPercent = Percent(normalized.D6Plus),
                    };
                    return SameNormalizedFigures(current, candidate) ? null : candidate;
                });
            if (updated is null)
                continue;

            hub.Broadcast(StreamFrame.EncodeSweepPoint(updated, (uint)raw.Index));
        }
    }

    private static double? Percent(double? ratio) => ratio is { } r ? 100.0 * r : null;

    private static bool SameNormalizedFigures(ThdSweepPoint a, ThdSweepPoint b)
    {
        if (a.NormalizedThdPercent != b.NormalizedThdPercent || a.NormalizedD6PlusPercent != b.NormalizedD6PlusPercent)
            return false;

        var ha = a.NormalizedHarmonicPercent;
        var hb = b.NormalizedHarmonicPercent;
        if (ha is null || hb is null)
            return ha is null && hb is null;
        if (ha.Count != hb.Count)
            return false;

        for (int i = 0; i < ha.Count; i++)
        {
            if (ha[i] != hb[i])
                return false;
        }

        return true;
    }

    /// <summary>
    /// The x coordinate a progress frame carries: Hz on the frequency axis, generator volts on the
    /// amplitude one. The frame has one x slot (see <see cref="StreamFrame.EncodeSweepProgress"/>)
    /// and the client already knows which axis it started.
    /// </summary>
    private static double ProgressX(ThdSweepRequest request, double freqHz, double ampDbv) =>
        request.Axis == SweepAxis.Amplitude ? DbvToVolt(ampDbv) : freqHz;

    private static double DbvToVolt(double dbv) => SweepCaptureSupport.DbvToVolt(dbv);

    private static double VoltToDbv(double volt) => SweepCaptureSupport.VoltToDbv(volt);

    private void SetGeneratorAmpDbv(double ampDbv) => _state.UpdateExtra(extra => extra with { GeneratorAmpDbv = ampDbv });

    private void BroadcastProgress(int index, int total, double currentX, ThdSweepPhase phase) =>
        hub.Broadcast(StreamFrame.EncodeSweepProgress(index, total, currentX, phase));

    /// <summary>
    /// One planned sweep point: the tone to play, the level to play it at, and the FFT size to
    /// analyze it with. <see cref="Tonebench.Dsp.SweepStep"/> is the frequency-axis half of this and
    /// stays in the DSP layer where the grid math lives; the level is a device concern, so the
    /// combined plan is the runner's own type.
    /// </summary>
    /// <param name="OutputTargetDbv">An output-referred level sweep's target at the DUT's output; NaN on every other sweep, where <paramref name="GeneratorDbv"/> is what is played.</param>
    private readonly record struct SweepStepPlan(double FrequencyHz, int FftSize, double GeneratorDbv, double OutputTargetDbv = double.NaN);

    /// <summary>
    /// One measured point's located harmonics, kept for the frequency-normalized method — the
    /// <see cref="ThdSweepPoint"/> only carries them relative to the fundamental at f, and the
    /// normalization needs their absolute amplitudes against a fundamental measured later.
    /// </summary>
    private readonly record struct RawPoint(int Index, int Channel, double FreqHz, Harmonic[] Harmonics);

    /// <summary>The THD sweep's own status fields -- see <see cref="SweepRunState{TPoint, TRequest, TExtra}"/>.</summary>
    private sealed record ThdExtra(SweepAxis Axis, double CurrentFreqHz, double CurrentAmplitudeVolt, double GeneratorAmpDbv, ThdMethod ThdMethod);
}
