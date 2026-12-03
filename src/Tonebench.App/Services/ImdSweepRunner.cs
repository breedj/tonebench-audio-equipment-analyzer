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
/// a THD point with different numbers — it has two tones, no fundamental, no THD+N. The capture
/// mechanics the two share sit in <see cref="SweepCaptureSupport"/>; the control flow here is the
/// THD amplitude sweep's, step for step, and deliberately reads like it.</para>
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
    private readonly object _stateLock = new();

    private CancellationTokenSource? _cts;
    private Task? _sweepTask;

    private ThdSweepPhase _phase = ThdSweepPhase.Idle;
    private int _index;
    private int _total;
    private double _currentLevelVolt;
    private string? _error;
    private List<ImdSweepPoint> _points = [];
    private IntermodulationMethod _method = IntermodulationMethod.Smpte;
    private int _maxOrder = IntermodulationPresets.SmpteDefaultMaxOrder;
    private string? _stopReason;
    private int _pointsWithoutReading;
    private ImdSweepRequest? _lastRequest;

    /// <summary>The sweeps of the measurements switched away from — see <see cref="ThdSweepRunner.SwitchOwner"/> for the whole reasoning.</summary>
    private readonly RunParking<ParkedSweep> _parking = new(capacity: 4);

    /// <summary>The request the most recent sweep ran with — a save's as-run parameters, not whatever the panel shows by then.</summary>
    public ImdSweepRequest? LastRequest => _lastRequest;

    /// <summary>Points the last run retook -- see <see cref="SweepPointTrust"/>. For tests and nothing else.</summary>
    internal int RetakesLastRun { get; private set; }

    /// <summary>How many input ranges the last run measured a noise floor for -- see <see cref="RangeNoiseFloors"/>. For tests and nothing else.</summary>
    internal int NoiseFloorRangesLastRun { get; private set; }

    public bool Running => _phase is ThdSweepPhase.DeterminingLevel or ThdSweepPhase.NoiseFloor or ThdSweepPhase.Sweeping;

    public ImdSweepStatus Status
    {
        get
        {
            lock (_stateLock)
                return new ImdSweepStatus(
                    Running, _phase, _index, _total, _currentLevelVolt, _error, [.. _points], _method, _maxOrder, _stopReason,
                    _pointsWithoutReading);
        }
    }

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

            lock (_stateLock)
            {
                _phase = ThdSweepPhase.DeterminingLevel;
                _index = 0;
                _total = steps.Length;
                _currentLevelVolt = 0.0;
                _error = null;
                _stopReason = null;
                _pointsWithoutReading = 0;
                _points = [];
                _method = request.Method;
                _maxOrder = request.MaxOrder;
            }

            _lastRequest = request;

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _sweepTask = Task.Run(() => RunAsync(request, steps, cts.Token), CancellationToken.None);

            return new ImdSweepStarted(steps.Length, [.. steps.Select(s => s.LevelVolt)]);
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
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Wait for the sweep to finish (or cancel it) before clearing.");

            _points = [];
            _phase = ThdSweepPhase.Idle;
            _index = 0;
            _total = 0;
            _currentLevelVolt = 0.0;
            _error = null;
            _stopReason = null;
            _pointsWithoutReading = 0;

            return Status;
        }
    }

    /// <summary>
    /// Points the runner at the measurement now on screen, parking the sweep it holds under the one
    /// it belongs to — <see cref="ThdSweepRunner.SwitchOwner"/>'s counterpart, and switched by the
    /// same call, since the two sweep screens are one screen to the user.
    /// </summary>
    public ImdSweepStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return Status;

            var current = _points.Count == 0
                ? null
                : new ParkedSweep(
                    _phase, _index, _total, _currentLevelVolt, _error, _stopReason, _points, _method, _maxOrder, _lastRequest,
                    _pointsWithoutReading);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return Status;

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _index = parked.Index;
                _total = parked.Total;
                _currentLevelVolt = parked.CurrentLevelVolt;
                _error = parked.Error;
                _stopReason = parked.StopReason;
                _points = parked.Points;
                _method = parked.Method;
                _maxOrder = parked.MaxOrder;
                _lastRequest = parked.LastRequest;
                _pointsWithoutReading = parked.PointsWithoutReading;
            }
            else if (outcome.Cleared)
            {
                ResetLiveState();
            }

            return Status;
        }
    }

    /// <summary>The measurement the sweep on hand belongs to, or null — see <see cref="SwitchOwner"/>.</summary>
    public string? Owner
    {
        get { lock (_stateLock) return _parking.Owner; }
    }

    /// <summary>
    /// Drops everything this runner holds for <paramref name="owner"/>, because that measurement
    /// has stopped existing — the trash's permanent delete and Empty trash. See
    /// <see cref="RunParking{TState}.Forget"/> for why the live slot is released too and not just
    /// the parked entry.
    ///
    /// <para>A run still going is left alone, owner and all. Nothing is parked under the live
    /// owner — <see cref="RunParking{TState}.Switch"/> takes the arriving entry out as it installs
    /// it — so there is nothing to drop, and pulling the state out from under the pass still
    /// writing it would be worse than an owner the next switch replaces anyway.</para>
    /// </summary>
    public void ForgetOwner(string owner)
    {
        lock (_stateLock)
        {
            if (Running && _parking.Owner == owner)
                return;

            if (_parking.Forget(owner))
                ResetLiveState();
        }
    }

    /// <summary>
    /// Empties the live slot: what <see cref="SwitchOwner"/> leaves behind for a measurement that
    /// has nothing parked, and what <see cref="ForgetOwner"/> leaves behind for one that has been
    /// destroyed. Everything the park carries is reset, which is a little more than
    /// <see cref="Clear"/> empties — a measurement that has never run must not read back the
    /// previous one's record length on its status line. Call under <c>_stateLock</c>.
    /// </summary>
    private void ResetLiveState()
    {
        _points = [];
        _phase = ThdSweepPhase.Idle;
        _index = 0;
        _total = 0;
        _currentLevelVolt = 0.0;
        _error = null;
        _stopReason = null;
        _pointsWithoutReading = 0;
        _lastRequest = null;
    }

    /// <summary>Everything a measurement switch has to carry — <see cref="Status"/>'s own fields plus the as-run request.</summary>
    private sealed record ParkedSweep(
        ThdSweepPhase Phase, int Index, int Total, double CurrentLevelVolt, string? Error, string? StopReason,
        List<ImdSweepPoint> Points, IntermodulationMethod Method, int MaxOrder, ImdSweepRequest? LastRequest,
        int PointsWithoutReading);

    private async Task RunAsync(ImdSweepRequest request, Step[] steps, CancellationToken ct)
    {
        var savedOptions = pipeline.Options;
        bool startedAcquisition = false;
        bool stepDownSuppressed = false;

        // The THD runner's point checks, shared -- see SweepPointTrust and StopThresholdTracker.
        var trust = new SweepPointTrust(session, pipeline, logger);
        var stopTracker = new StopThresholdTracker();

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

            pipeline.Options = BuildOptions(savedOptions, request, steps[0]);

            if (!session.Acquiring)
            {
                await session.StartAcquisitionAsync(new AcquisitionConfig(request.SampleRateHz, 2), ct);
                startedAcquisition = true;
            }

            // No level probe: the level is the swept variable. The first point seeds the range
            // predictor itself, exactly as the THD amplitude sweep does.
            double predictorPeakDbv = double.NegativeInfinity;
            double predictorGenDbv = steps[0].SineEquivalentDbv;

            bool predictionOwnsRange = session.RunnerOwnsInputRange;

            // Monotone on an ascending ladder — never a more sensitive range than one already used
            // (see ThdSweepRunner.ApplyPredictedInputRangeAsync's remarks).
            double rangeRatchetDbv = double.NegativeInfinity;

            void TakeOverRangingFromStepDown()
            {
                if (stepDownSuppressed || !predictionOwnsRange || session.AutoRangeStepDownEnabled is not true)
                    return;

                session.SetAutoRangeStepDownEnabled(false);
                stepDownSuppressed = true;
                logger.LogInformation(
                    "Input range is now predicted per point from the measured level; autorange step-down "
                        + "suppressed for the rest of the sweep (step-up stays live as the clip backstop)");
            }

            // The noise floor is the input range's, so it is kept per range -- see RangeNoiseFloors.
            // Taken here only where the device can no longer walk the range down: a ranger with
            // step-down live answers silence by stepping to its most sensitive rung, which is a floor
            // no point then runs at. Otherwise each range's floor is taken after the first point that
            // lands on it, below.
            var floors = new RangeNoiseFloors();
            if (request.MeasureNoiseFloor && !RangeNoiseFloors.RangeCanWalkDown(session))
                floors.Set(session.InputRangeDbv, await MeasureNoiseFloorAsync(request, trust, 0, steps.Length, ct));

            SetPhase(ThdSweepPhase.Sweeping);

            for (int i = 0; i < steps.Length; i++)
            {
                ct.ThrowIfCancellationRequested();

                var step = steps[i];
                SetProgress(i, step.LevelVolt);
                BroadcastProgress(i, steps.Length, step.LevelVolt, ThdSweepPhase.Sweeping);

                // Feed-forward ranging from the previous point's measured peak — see the THD runner.
                // The pair's peak moves with the sine-equivalent level exactly as a single tone's
                // would, which is the whole point of stepping in that unit.
                if (predictionOwnsRange && !double.IsNegativeInfinity(predictorPeakDbv))
                {
                    var ranges = session.Capabilities.InputRangesDbv;
                    if (ranges.Count > 0)
                    {
                        double selected = Math.Max(
                            InputRangeSelector.For(ranges, predictorPeakDbv + (step.SineEquivalentDbv - predictorGenDbv)),
                            rangeRatchetDbv);
                        rangeRatchetDbv = selected;
                        if (Math.Abs(selected - session.InputRangeDbv) > 0.01)
                            await session.SetInputRangeAsync(selected, ct);
                    }
                }

                double inputRangeBefore = session.InputRangeDbv;

                // A point is judged on the loudest thing the analysis found being one of the two
                // tones: the IMD analyzer measures the tones at the bins it expects them in, so their
                // own frequencies say nothing, while a fundamental that is neither tone is a stale
                // record or something louder than the DUT on that channel.
                var captured = await trust.CaptureAsync(
                    token => CaptureWithStimulusAsync(TwoToneConfig(step, request), request, token),
                    request.FftSize, request.AverageCount, AverageHopFraction,
                    [request.ProcessLeft, request.ProcessRight],
                    snapshot => snapshot.Meters is not { Intermodulation: not null } meters
                        ? ChannelReading.NoReading
                        : SweepCaptureSupport.ToneIsWherePlayed(meters.FundamentalFreqHz, step.LowHz, snapshot.BinSizeHz)
                            || SweepCaptureSupport.ToneIsWherePlayed(meters.FundamentalFreqHz, step.HighHz, snapshot.BinSizeHz)
                            ? ChannelReading.Ok
                            : ChannelReading.ToneMismatch,
                    $"point {i + 1}/{steps.Length} at {step.LevelVolt:0.####} V",
                    ct);
                var snapshots = captured.Snapshots;
                CountPointsWithoutReading(captured, i + 1, steps.Length);

                double pointPeakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
                if (!double.IsNegativeInfinity(pointPeakDbv))
                {
                    predictorPeakDbv = pointPeakDbv;
                    predictorGenDbv = step.SineEquivalentDbv;
                    TakeOverRangingFromStepDown();
                }

                double inputRangeAfter = session.InputRangeDbv;
                if (Math.Abs(inputRangeAfter - inputRangeBefore) > 0.01)
                {
                    logger.LogInformation(
                        "IMD sweep point {Index}/{Total} at {LevelVolt:0.####} V: autoranging stepped the input range "
                            + "{FromDbv:0.#} -> {ToDbv:0.#} dBV during the capture, so the point was re-measured at the new range",
                        i + 1, steps.Length, step.LevelVolt, inputRangeBefore, inputRangeAfter);
                    rangeRatchetDbv = Math.Max(rangeRatchetDbv, inputRangeAfter);
                }

                // The floor of the range this point was captured on, measured now if this is the first
                // point on it -- after the capture rather than before, because only then is the range
                // known (the clip backstop included) and already in force, so the generator-off
                // capture needs no range write and no relay release. Absent (a gap in the noise trace)
                // where it cannot be measured yet, never another range's floor.
                double pointRangeDbv = session.InputRangeDbv;
                if (request.MeasureNoiseFloor && !floors.Has(pointRangeDbv) && !RangeNoiseFloors.RangeCanWalkDown(session)
                    && snapshots.Any(s => s.Meters is not null))
                {
                    logger.LogInformation(
                        "Measuring the noise floor of the {RangeDbv:0.#} dBV input range, first used by point {Index}/{Total}",
                        pointRangeDbv, i + 1, steps.Length);
                    floors.Set(pointRangeDbv, await MeasureNoiseFloorAsync(request, trust, i, steps.Length, ct));
                    SetPhase(ThdSweepPhase.Sweeping);
                }

                var noiseVrms = floors.For(pointRangeDbv);

                ImdSweepPoint? overThreshold = null;
                ImdSweepPoint? flaggedOverThreshold = null;
                foreach (var built in BuildPoints(step, request, snapshots, noiseVrms))
                {
                    var point = built with { Suspect = captured.SuspectByChannel[built.Channel] };
                    AddPoint(point);
                    hub.Broadcast(StreamFrame.EncodeImdSweepPoint(point, (uint)i));
                    if (request.StopImdPercent is { } stopImd && double.IsFinite(point.ImdPercent) && point.ImdPercent > stopImd)
                    {
                        if (point.Suspect != SweepSuspect.None)
                            flaggedOverThreshold ??= point;
                        else if (overThreshold is null || point.ImdPercent > overThreshold.ImdPercent)
                            overThreshold = point;
                    }
                }

                // The point that crossed the threshold stays -- it is the one that says where the
                // DUT gave up -- and the sweep ends here as Finished, not as a phase of its own.
                // ThdSweepRunner's own stop, on the figure this sweep measures.
                var decision = stopTracker.Observe(overThreshold is not null, flaggedOverThreshold is not null);
                if (decision != StopDecision.Continue)
                {
                    var stopPoint = overThreshold ?? flaggedOverThreshold!;
                    string channelName = stopPoint.Channel == 0 ? "L" : "R";
                    lock (_stateLock)
                    {
                        _stopReason =
                            $"Stopped at {step.LevelVolt:0.###} Vrms: IMD {stopPoint.ImdPercent:0.###} % on {channelName} exceeded {request.StopImdPercent:0.###} %."
                            + (decision == StopDecision.StopOnFlagged
                                ? " That point and the one before it were both flagged as not fully trustworthy."
                                : "");
                    }
                    break;
                }
            }

            NoiseFloorRangesLastRun = floors.Count;
            SetProgress(steps.Length, 0.0);
            terminalPhase = ThdSweepPhase.Finished;

            int flagged;
            int withoutReading;
            lock (_stateLock)
            {
                flagged = _points.Count(p => p.Suspect != SweepSuspect.None);
                withoutReading = _pointsWithoutReading;
            }
            logger.LogInformation(
                "IMD sweep finished: {Retakes} points retaken, {Flagged} readings flagged, {WithoutReading} levels without a reading",
                trust.Retakes, flagged, withoutReading);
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
            RetakesLastRun = trust.Retakes;

            // The THD runner's teardown, in its order: silence first (CancellationToken.None — this
            // must run when cancelled), restore the ranger, stop what this run started, hand the
            // pipeline options back, and only then announce the terminal phase.
            try
            {
                await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Could not silence the generator after the IMD sweep");
            }

            if (stepDownSuppressed)
            {
                try
                {
                    session.SetAutoRangeStepDownEnabled(true);
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not restore autorange step-down after the IMD sweep");
                }
            }

            if (startedAcquisition)
            {
                try
                {
                    await session.StopAcquisitionAsync();
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not stop the acquisition the IMD sweep started");
                }
            }

            pipeline.Options = savedOptions;

            SetPhase(terminalPhase, terminalError);
            BroadcastProgress(_index, _total, 0.0, terminalPhase);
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
            Intermodulation = new IntermodulationSpec(first.LowHz, first.HighHz, request.Method, request.MaxOrder, request.MaxProductFreqHz),
        };

    private async Task<double[]> MeasureNoiseFloorAsync(ImdSweepRequest request, SweepPointTrust trust, int index, int total, CancellationToken ct)
    {
        var noiseVrms = new double[2];
        if (!request.MeasureNoiseFloor)
            return noiseVrms;

        SetPhase(ThdSweepPhase.NoiseFloor);
        BroadcastProgress(index, total, 0.0, ThdSweepPhase.NoiseFloor);

        // Checked for the stream and the record only; there is no tone to judge.
        var captured = await trust.CaptureAsync(
            token => CaptureWithStimulusAsync(GeneratorConfig.Off, request, token),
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
    private async Task<SpectrumSnapshot[]> CaptureWithStimulusAsync(GeneratorConfig generator, ImdSweepRequest request, CancellationToken ct)
    {
        // The FFT size is set once in BuildOptions and never changes across the run, so unlike the
        // THD runner there is nothing to re-apply before the flush here.
        await session.ConfigureGeneratorAsync(generator, ct);
        await SweepCaptureSupport.WaitForSingleShotAsync(
            pipeline,
            SweepCaptureSupport.CaptureTimeout(request.FftSize, request.SampleRateHz, request.AverageCount, AverageHopFraction, session.CaptureDelayMs, session.StreamSettleMs),
            ct);
        return pipeline.LatestSnapshots();
    }

    private static GeneratorConfig TwoToneConfig(Step step, ImdSweepRequest request)
    {
        var pair = new ChannelGeneratorConfig(true, [new GeneratorTone(step.LowHz, step.LowDbv), new GeneratorTone(step.HighHz, step.HighDbv)])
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

        lock (_stateLock)
            _pointsWithoutReading += missing;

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

            double sineEqVrms = imd.SineEquivalentVrms;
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
                imd.SineEquivalentDbv,
                imd.CombinedRmsDbv,
                imd.SineEquivalentDbv - step.SineEquivalentDbv,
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

    private void AddPoint(ImdSweepPoint point)
    {
        lock (_stateLock)
            _points.Add(point);
    }

    private void SetPhase(ThdSweepPhase phase, string? error = null)
    {
        lock (_stateLock)
        {
            _phase = phase;
            _error = error;
        }
    }

    private void SetProgress(int index, double currentLevelVolt)
    {
        lock (_stateLock)
        {
            _index = index;
            _currentLevelVolt = currentLevelVolt;
        }
    }

    /// <summary>Progress frames carry the <see cref="StreamFlags.IntermodulationSweep"/> flag so the client routes them to this sweep's store, not the THD one's.</summary>
    private void BroadcastProgress(int index, int total, double currentLevelVolt, ThdSweepPhase phase) =>
        hub.Broadcast(StreamFrame.EncodeSweepProgress(index, total, currentLevelVolt, phase, StreamFlags.IntermodulationSweep));

    /// <summary>One planned point: the snapped pair and the levels to play it at.</summary>
    private readonly record struct Step(double LowHz, double HighHz, double LevelVolt, double SineEquivalentDbv, double LowDbv, double HighDbv);
}
