using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Measures crosstalk between a stereo DUT's channels: drive one channel (the aggressor) with a
/// stepped sine at a fixed level, read the tone at its bin on <em>both</em> inputs at every point,
/// and report victim − aggressor in dB against frequency. The tutorial's <i>AMP Crosstalk</i>.
///
/// <para><b>A stepped response with one output muted.</b> The acquisition is exactly
/// <see cref="SteppedResponseRunner"/>'s — the same grid, the same level probe, the same feed-forward
/// input ranging and the same capture that outruns the stimulus change — through the helpers both
/// share in <see cref="SteppedCaptureSupport"/>. What differs is the result: one trace per pass,
/// under its own <see cref="FrequencyResponseTraceKind"/>, with no phase (a crosstalk path's phase is
/// not a figure anyone quotes) and no bandwidth corners (there is no passband to find them against).
/// <see cref="CrosstalkDirection.Both"/> runs the two directions as two passes of one run so the two
/// curves land on one chart and one saved result.</para>
///
/// <para>Two things about the level are deliberate. The level probe reads the <b>aggressor</b>
/// input — the victim is 60–90 dB down and would trip the probe's silence guard — and in the
/// output-referred modes it is solved <em>per pass</em>, since the two channels of an amplifier need
/// not have the same gain. And the input range follows the aggressor: one range serves both inputs
/// and the louder one decides, so the victim's reading sits deep in the range — which is why a
/// crosstalk figure below the analyzer's own floor at that range reads as the floor, not as the DUT.</para>
///
/// <para>Its status is a <see cref="FrequencyResponseStatus"/>, because the client's response state
/// already has every field a stepped run needs and the frames are the response frames with their
/// own origin flag (<see cref="StreamFlags.Crosstalk"/>); <c>PassesCompleted</c> counts passes and the
/// point counters run over every pass, so the progress line stays monotone through a two-pass run.</para>
/// </summary>
public sealed class CrosstalkRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    SpectrumBroadcastHub hub,
    ILogger<CrosstalkRunner> logger) : IMeasurementRun
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    private CancellationTokenSource? _cts;
    private Task? _runTask;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private int _passesCompleted;
    private int _pointsMeasured;
    private int _pointCount;
    private int _averageCount;
    private double _generatorAmpDbv;
    private double _binHz;
    private double _sampleRateHz;
    private int _fftSize;
    private string? _error;
    private string? _warning;

    // Sentences about the run as a whole -- a level probe that settled short, a generator that
    // clipped -- kept ahead of the per-point ones the warning line is recomposed from. Not parked:
    // the parked _warning is the composed line.
    private string? _runNotes;

    // What the last progress frame told the client about the warning line -- see
    // ResponseCaptureSupport.WarningBroadcast.
    private readonly ResponseCaptureSupport.WarningBroadcast _warningBroadcast = new();

    /// <summary>
    /// The widest input range a point of the run on hand was read at -- see <see cref="AsRunInputRangeDbv"/>.
    /// </summary>
    private double? _inputRangeDbv;

    /// <summary>The frequencies of each pass whose victim read its own floor -- see <see cref="FloorMarginDb"/>.</summary>
    private Dictionary<FrequencyResponseTraceKind, List<double>> _floored = [];
    private List<FrequencyResponseTrace> _traces = [];
    private Dictionary<FrequencyResponseTraceKind, double> _generatorAmpDbvByKind = [];
    private CrosstalkRequest? _lastRequest;

    /// <summary>
    /// The runs of the measurements switched away from — see <see cref="SwitchOwner"/>, and
    /// <see cref="ThdSweepRunner.SwitchOwner"/> for the whole reasoning. Four, the same bound every
    /// one of these uses.
    /// </summary>
    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    /// <summary>The request the most recent run used — saving needs the as-run configuration.</summary>
    public CrosstalkRequest? LastRequest => _lastRequest;

    /// <summary>
    /// The widest input range any point of the run on hand was read at, in dBV, or null before one
    /// was. The range only ratchets upward within a run, so this is also where it ended; the save
    /// stores it, the session's own figure at save time being whatever the live view has ranged to
    /// since.
    /// </summary>
    public double? AsRunInputRangeDbv
    {
        get { lock (_stateLock) return _inputRangeDbv; }
    }

    /// <summary>
    /// The generator level each pass ran at, by the trace it produced. In the output-referred modes
    /// the two passes solve their own, and a saved result records both.
    /// </summary>
    public IReadOnlyDictionary<FrequencyResponseTraceKind, double> GeneratorAmpDbvByKind
    {
        get
        {
            lock (_stateLock)
                return new Dictionary<FrequencyResponseTraceKind, double>(_generatorAmpDbvByKind);
        }
    }

    /// <summary>Every phase in which the device is busy on this measurement's behalf — see <see cref="SteppedResponseRunner.Running"/>.</summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingLevel
        or FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Sweeping;

    public FrequencyResponseStatus Status
    {
        get
        {
            lock (_stateLock)
            {
                return new FrequencyResponseStatus(
                    Running, _phase, Continuous: false, PassesCompleted: _passesCompleted,
                    AveragesTaken: _averageCount, AverageCount: _averageCount,
                    _generatorAmpDbv, _binHz, _sampleRateHz, _fftSize,
                    LatencySamples: null, _error, [.. _traces],
                    PointsMeasured: _pointsMeasured, PointCount: _pointCount,
                    PhaseKind: ResponsePhaseKind.None, RightChannelIsReference: false, Warning: _warning,
                    Floored: FlooredPoints(_floored));
            }
        }
    }

    /// <summary>The floor marks as the status and a saved result carry them: one entry per direction that has any, null for none.</summary>
    internal static IReadOnlyList<Tonebench.Data.CrosstalkFloorPoints>? FlooredPoints(
        IReadOnlyDictionary<FrequencyResponseTraceKind, List<double>> floored)
    {
        var points = floored
            .Where(p => p.Value.Count > 0)
            .OrderBy(p => p.Key)
            .Select(p => new Tonebench.Data.CrosstalkFloorPoints(p.Key.ToString(), [.. p.Value]))
            .ToList();
        return points.Count == 0 ? null : points;
    }

    /// <exception cref="InvalidOperationException">A run is already going, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not something that can be measured.</exception>
    public async Task<CrosstalkStarted> StartAsync(CrosstalkRequest request, CancellationToken ct)
    {
        // Which rates this sweep may choose among is a property of the bench, not a constant, so it
        // is stamped on here -- before Validate(), which reads MaxFrequencyHz and would otherwise
        // check the run against one ladder and perform it on another. In the runner rather than in
        // the endpoint because every start goes through here, so a new endpoint cannot forget it.
        request = (request with { AvailableSampleRatesHz = session.SweepSampleRatesHz, MaxGeneratorDbv = session.MaxGeneratorDbv }).ResolveFixedAnalysis();

        request.Validate();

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
                throw new InvalidOperationException("A crosstalk measurement is already running.");

            var steps = BuildSteps(request);
            var passes = request.Passes;

            lock (_stateLock)
            {
                // The phase the run will actually start in — see SteppedResponseRunner.StartAsync.
                _phase = request.SolvesGeneratorLevel
                    ? FrequencyResponsePhase.DeterminingLevel
                    : WillOwnInputRange()
                        ? FrequencyResponsePhase.DeterminingRange
                        : FrequencyResponsePhase.Sweeping;
                _passesCompleted = 0;
                _pointsMeasured = 0;
                _pointCount = steps.Length * passes.Count;
                _averageCount = request.AverageCount;
                _generatorAmpDbv = request.SolvesGeneratorLevel ? SteppedCaptureSupport.ProbeStartDbv : request.LevelDbv;
                _sampleRateHz = request.EffectiveSampleRateHz;
                _fftSize = steps[0].FftSize;
                _binHz = request.EffectiveSampleRateHz / steps[0].FftSize;
                _error = null;
                _warning = null;
                _runNotes = null;
                _warningBroadcast.Reset();
                _inputRangeDbv = null;
                _floored = [];
                _traces = [];
                _generatorAmpDbvByKind = [];
            }

            _lastRequest = request;

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, steps, cts.Token), CancellationToken.None);

            return new CrosstalkStarted(
                passes.Count,
                steps.Length,
                [.. steps.Select(s => s.FrequencyHz)],
                request.EffectiveSampleRateHz,
                request.AverageCount,
                passes.Count * EstimateSeconds(request, steps));
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Stops a running measurement and waits for it to unwind. Finished passes and the points of the partial one are kept.</summary>
    public async Task CancelAsync()
    {
        var cts = _cts;
        var task = _runTask;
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

    /// <exception cref="InvalidOperationException">A measurement is running.</exception>
    public FrequencyResponseStatus Clear()
    {
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before clearing.");

            _traces = [];
            _generatorAmpDbvByKind = [];
            _phase = FrequencyResponsePhase.Idle;
            _passesCompleted = 0;
            _pointsMeasured = 0;
            _pointCount = 0;
            _averageCount = 0;
            _generatorAmpDbv = 0.0;
            _error = null;
            _warning = null;
            _runNotes = null;
            _warningBroadcast.Reset();
            _inputRangeDbv = null;
            _floored = [];

            return Status;
        }
    }

    /// <summary>
    /// Points the runner at the measurement now on screen — crosstalk's counterpart of
    /// <see cref="FrequencyResponseRunner.SwitchOwner"/>, following
    /// <see cref="ThdSweepRunner.SwitchOwner"/>'s six rules unchanged. The per-pass generator levels
    /// are parked with the traces: <see cref="MeasurementSaveService.SaveCrosstalkAsync"/> reads
    /// them beside the status, so a restored run without them saves a result that cannot say what
    /// drove it.
    /// </summary>
    public FrequencyResponseStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return Status;

            var current = _traces.Count == 0
                ? null
                : new ParkedRun(
                    _phase, _passesCompleted, _pointsMeasured, _pointCount, _averageCount,
                    _generatorAmpDbv, _binHz, _sampleRateHz, _fftSize, _error, _traces,
                    _generatorAmpDbvByKind, _lastRequest, _warning, _inputRangeDbv, _floored);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return Status;

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _passesCompleted = parked.PassesCompleted;
                _pointsMeasured = parked.PointsMeasured;
                _pointCount = parked.PointCount;
                _averageCount = parked.AverageCount;
                _generatorAmpDbv = parked.GeneratorAmpDbv;
                _binHz = parked.BinHz;
                _sampleRateHz = parked.SampleRateHz;
                _fftSize = parked.FftSize;
                _error = parked.Error;
                _traces = parked.Traces;
                _generatorAmpDbvByKind = parked.GeneratorAmpDbvByKind;
                _lastRequest = parked.LastRequest;
                _warning = parked.Warning;
                _inputRangeDbv = parked.InputRangeDbv;
                _floored = parked.Floored;
            }
            else if (outcome.Cleared)
            {
                ResetLiveState();
            }

            return Status;
        }
    }

    /// <summary>The measurement the run on hand belongs to, or null — see <see cref="SwitchOwner"/>.</summary>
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
        // Fresh collections, never the parked ones emptied: the park holds these very
        // references.
        _traces = [];
        _generatorAmpDbvByKind = [];
        _phase = FrequencyResponsePhase.Idle;
        _passesCompleted = 0;
        _pointsMeasured = 0;
        _pointCount = 0;
        _averageCount = 0;
        _generatorAmpDbv = 0.0;
        _binHz = 0.0;
        _sampleRateHz = 0.0;
        _fftSize = 0;
        _error = null;
        _warning = null;
        _runNotes = null;
        _warningBroadcast.Reset();
        _inputRangeDbv = null;
        _floored = [];
        _lastRequest = null;
    }

    /// <summary>Everything a measurement switch has to carry — <see cref="Status"/>'s own fields plus what the save path reads beside them.</summary>
    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, int PassesCompleted, int PointsMeasured, int PointCount,
        int AverageCount, double GeneratorAmpDbv, double BinHz, double SampleRateHz, int FftSize,
        string? Error, List<FrequencyResponseTrace> Traces,
        Dictionary<FrequencyResponseTraceKind, double> GeneratorAmpDbvByKind,
        CrosstalkRequest? LastRequest,
        string? Warning,
        double? InputRangeDbv,
        Dictionary<FrequencyResponseTraceKind, List<double>> Floored);

    private bool WillOwnInputRange() =>
        session.RunnerOwnsInputRange;

    private async Task RunAsync(CrosstalkRequest request, SteppedStepPlan[] steps, CancellationToken ct)
    {
        var savedOptions = pipeline.Options;
        bool startedAcquisition = false;
        bool stepDownSuppressed = false;

        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;

        var passes = request.Passes;
        var flagged = new List<(CrosstalkPass Pass, double FreqHz, int Suspect)>();
        // Every pass's points, in pass order; finished passes stay when a later one is cancelled.
        var pointsByPass = new List<(CrosstalkPass Pass, List<CrosstalkPoint> Points)>(passes.Count);
        // The first pass's range probe, which the second reuses -- see below.
        (double PeakDbv, double GenDbv)? firstRangeProbe = null;

        try
        {
            logger.LogInformation(
                "Crosstalk starting: {Direction}, {StartHz:0.##}-{EndHz:0.##} Hz, {StepsPerOctave}/octave, {Points} points per pass, "
                    + "{SampleRateHz:0} Hz, adaptive {Adaptive} ({FftDescription}), {Averages} averages, "
                    + "level {LevelValue:0.##} {LevelUnit} ({LevelMode})",
                request.Direction, request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, steps.Length,
                request.EffectiveSampleRateHz, request.AdaptiveResolution,
                request.AdaptiveResolution
                    ? $"{steps.Max(s => s.FftSize)}-{steps.Min(s => s.FftSize)} points"
                    : $"fixed {request.FftSize} points",
                request.AverageCount, request.LevelValue, request.LevelUnit, request.LevelMode);

            pipeline.Options = SteppedCaptureSupport.BuildSteppedOptions(
                savedOptions, request.FftSize, request.Window, request.AverageCount, request.StartFreqHz, request.EffectiveSampleRateHz);

            if (!session.Acquiring)
            {
                await session.StartAcquisitionAsync(new AcquisitionConfig(request.EffectiveSampleRateHz, 2), ct);
                startedAcquisition = true;
            }

            bool predictionOwnsRange = WillOwnInputRange();

            void TakeOverRangingFromStepDown()
            {
                if (stepDownSuppressed || !predictionOwnsRange || session.AutoRangeStepDownEnabled is not true)
                    return;

                session.SetAutoRangeStepDownEnabled(false);
                stepDownSuppressed = true;
                logger.LogInformation(
                    "Input range is now predicted per point from the measured level; autorange step-down "
                        + "suppressed for the rest of the run (step-up stays live as the clip backstop)");
            }

            for (int passIndex = 0; passIndex < passes.Count; passIndex++)
            {
                ct.ThrowIfCancellationRequested();
                var pass = passes[passIndex];
                var points = new List<CrosstalkPoint>(steps.Length);
                pointsByPass.Add((pass, points));
                int pointBase = passIndex * steps.Length;

                // The level is solved per pass: the aggressor is a different amplifier channel each
                // time, and nothing says the two have the same gain. Its last reading seeds the
                // range predictor, as on the stepped response.
                var (generatorAmpDbv, predictorPeakDbv, predictorGenDbv) = await ResolveGeneratorAmplitudeAsync(request, pass, ct);
                SetGeneratorAmpDbv(generatorAmpDbv);
                lock (_stateLock)
                    _generatorAmpDbvByKind[pass.Kind] = generatorAmpDbv;

                if (predictionOwnsRange && double.IsNegativeInfinity(predictorPeakDbv))
                {
                    if (firstRangeProbe is { } first && first.GenDbv.Equals(generatorAmpDbv))
                    {
                        // The second pass at the same generator level starts from the first pass's
                        // probe rather than probing again from the widest rung: two relay steps and
                        // a capture saved. The other channel's gain is its own, so this is a seed and
                        // no more -- the per-point predictor re-ranges from the first point's own
                        // peak, and step-up stays live as the clip backstop.
                        predictorPeakDbv = first.PeakDbv;
                        logger.LogInformation(
                            "Crosstalk {Pass}: input range seeded from the first pass's probe ({PeakDbv:0.##} dBV peak) rather than probed again",
                            pass.Label, first.PeakDbv);
                    }
                    else
                    {
                        predictorPeakDbv = await ProbeInputRangeAsync(request, pass, generatorAmpDbv, ct);
                        if (!double.IsNegativeInfinity(predictorPeakDbv))
                            firstRangeProbe = (predictorPeakDbv, generatorAmpDbv);
                    }

                    predictorGenDbv = generatorAmpDbv;
                }

                if (!double.IsNegativeInfinity(predictorPeakDbv))
                    TakeOverRangingFromStepDown();

                // Never more sensitive than a range already used in this pass. Re-seeded per pass:
                // the second pass drives the other channel, whose level is its own.
                double rangeRatchetDbv = predictionOwnsRange && !double.IsNegativeInfinity(predictorPeakDbv)
                    ? session.InputRangeDbv
                    : double.NegativeInfinity;

                SetPhase(FrequencyResponsePhase.Sweeping);

                // Judged on the driven channel, which carries the DUT's own output of the tone; a
                // victim near the floor is the measurement, not a fault. Per pass: the second drives
                // the other channel, which can be the one that is not connected.
                var toneWatch = new ToneWatch(pass.Aggressor, stopsTheRun: true);

                for (int i = 0; i < steps.Length; i++)
                {
                    ct.ThrowIfCancellationRequested();

                    var step = steps[i];
                    SetProgress(pointBase + i);
                    BroadcastProgress(pointBase + i, _pointCount, FrequencyResponsePhase.Sweeping);

                    // Feed-forward, monotone ranging — see SteppedResponseRunner.RunAsync for why the
                    // range never steps back down within a pass. The predictor is the aggressor's
                    // peak, because one range serves both inputs and the louder one decides.
                    if (predictionOwnsRange && !double.IsNegativeInfinity(predictorPeakDbv))
                    {
                        double predicted = InputRangeSelector.For(
                            session.Capabilities.InputRangesDbv,
                            SteppedCaptureSupport.PredictedPeakDbv(predictorPeakDbv, predictorGenDbv, generatorAmpDbv));
                        rangeRatchetDbv = Math.Max(predicted, rangeRatchetDbv);
                        await SteppedCaptureSupport.ApplyInputRangeAsync(session, rangeRatchetDbv, ct);
                    }

                    double inputRangeBefore = session.InputRangeDbv;

                    // The checked capture -- see SteppedResponseRunner's own note on the same call.
                    var captured = await SteppedCaptureSupport.CaptureWithStimulusCheckedAsync(
                        session, pipeline,
                        SteppedCaptureSupport.ToneConfig(step.FrequencyHz, generatorAmpDbv, pass.GenerateLeft, pass.GenerateRight),
                        step.FftSize, CaptureTimeout(request, step.FftSize), ct, logger, tone: toneWatch.At(step.Bin));
                    var snapshots = captured.Snapshots;
                    if (captured.Suspect != SweepSuspect.None)
                    {
                        flagged.Add((pass, step.FrequencyHz, captured.Suspect));
                        lock (_stateLock)
                            _warning = ComposeWarning(request, flagged);
                    }

                    toneWatch.Record(step.FrequencyHz, captured.Suspect);

                    double inputRangeAfter = session.InputRangeDbv;
                    lock (_stateLock)
                        _inputRangeDbv = Math.Max(_inputRangeDbv ?? double.NegativeInfinity, inputRangeAfter);
                    if (Math.Abs(inputRangeAfter - inputRangeBefore) > SteppedCaptureSupport.RangeEpsilonDb)
                    {
                        logger.LogInformation(
                            "Crosstalk {Pass} point {Index}/{Total} at {FreqHz:0.##} Hz: the input range moved "
                                + "{FromDbv:0.#} -> {ToDbv:0.#} dBV during the capture, so the point was re-measured at the new range",
                            pass.Label, i + 1, steps.Length, step.FrequencyHz, inputRangeBefore, inputRangeAfter);
                        rangeRatchetDbv = Math.Max(rangeRatchetDbv, inputRangeAfter);
                    }

                    var point = ReadPoint(step, snapshots, pass);
                    points.Add(point);
                    if (point.Floored)
                    {
                        lock (_stateLock)
                        {
                            if (!_floored.TryGetValue(pass.Kind, out var list))
                                _floored[pass.Kind] = list = [];
                            list.Add(step.FrequencyHz);
                            _warning = ComposeWarning(request, flagged);
                        }
                    }

                    double pointPeakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
                    if (!double.IsNegativeInfinity(pointPeakDbv))
                    {
                        predictorPeakDbv = pointPeakDbv;
                        predictorGenDbv = generatorAmpDbv;
                        TakeOverRangingFromStepDown();
                    }

                    PublishTraces(pointsByPass);
                    SetProgress(pointBase + i + 1);
                }

                lock (_stateLock)
                    _passesCompleted = passIndex + 1;

                logger.LogInformation(
                    "Crosstalk {Pass} measured: {Points} points at {GenDbv:0.##} dBV generator, predictor last saw "
                        + "{PeakDbv:0.##} dBV at {PredictorGenDbv:0.##} dBV",
                    pass.Label, points.Count, generatorAmpDbv, predictorPeakDbv, predictorGenDbv);
            }

            if (session.OutputClippedDuringAcquisition)
                AddRunNote(SteppedCaptureSupport.GeneratorClippedNote);

            BroadcastProgress(_pointCount, _pointCount, FrequencyResponsePhase.Sweeping);
            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            terminalPhase = FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Crosstalk measurement failed");
            terminalPhase = FrequencyResponsePhase.Failed;
            terminalError = ex.Message;
        }
        finally
        {
            // The same unwind as the stepped response, in the same order and for the same reasons:
            // silence first, restore step-down, stop what this run started, restore the options,
            // and only then declare the run over.
            try
            {
                await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Could not silence the generator after the crosstalk run");
            }

            if (stepDownSuppressed)
            {
                try
                {
                    session.SetAutoRangeStepDownEnabled(true);
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not restore autorange step-down after the crosstalk run");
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
                    logger.LogWarning(ex, "Could not stop the acquisition the crosstalk run started");
                }
            }

            pipeline.Options = savedOptions;

            SetPhase(terminalPhase, terminalError);
            BroadcastProgress(_pointsMeasured, _pointCount, terminalPhase);
        }
    }

    /// <summary>
    /// The flagged points, a sentence per pass. Named by direction whenever the run has two: both
    /// passes walk the same grid, so "the point at 1 kHz" alone names two points.
    /// </summary>
    internal static string? FlaggedPointsWarning(
        CrosstalkRequest request, IReadOnlyList<(CrosstalkPass Pass, double FreqHz, int Suspect)> flagged)
    {
        string? warning = null;
        foreach (var pass in request.Passes)
        {
            var mine = flagged.Where(f => f.Pass == pass).Select(f => (f.FreqHz, f.Suspect)).ToList();
            warning = ResponseCaptureSupport.JoinWarnings(
                warning, SteppedCaptureSupport.FlaggedPointsWarning(
                    mine, request.Passes.Count > 1 ? pass.DisplayLabel : null, toneChannel: pass.Aggressor));
        }

        return warning;
    }

    internal static SteppedStepPlan[] BuildSteps(CrosstalkRequest request) =>
        SteppedCaptureSupport.BuildSteps(
            request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, request.EffectiveSampleRateHz,
            request.MaxFrequencyHz, request.AdaptiveResolution, request.FftSize, request.FftSizeAt);

    /// <summary>
    /// The generator amplitude for one pass: direct, or solved by probing the <b>aggressor</b> input
    /// at 1 kHz — the channel that is driven, whichever it is. See <see cref="SteppedCaptureSupport.ProbeGeneratorLevelAsync"/>.
    /// </summary>
    private async Task<(double GenDbv, double PeakDbv, double PeakAtGenDbv)> ResolveGeneratorAmplitudeAsync(
        CrosstalkRequest request, CrosstalkPass pass, CancellationToken ct)
    {
        if (!request.SolvesGeneratorLevel)
            return (request.LevelDbv, double.NegativeInfinity, request.LevelDbv);

        SetPhase(FrequencyResponsePhase.DeterminingLevel);

        // Capped like the range probe: a level is one tone's bin, which 16384 points resolve at every
        // rate, and the fixed mode's 131072 at 192 kHz made each of the probe's passes two 0.68 s
        // records for nothing.
        int probeFftSize = Math.Min(request.FftSizeAt(SteppedCaptureSupport.ProbeFrequencyHz), SteppedCaptureSupport.MaxProbeFftSize);
        var result = await SteppedCaptureSupport.ProbeGeneratorLevelAsync(
            session, pipeline, pass.Aggressor, request.LevelDbv, request.LevelUnit, request.LoadOhms, request.EffectiveSampleRateHz, probeFftSize,
            pass.GenerateLeft, pass.GenerateRight, CaptureTimeout(request, probeFftSize),
            (phase, done, total, genDbv) =>
            {
                SetGeneratorAmpDbv(genDbv);
                BroadcastProgress(done, total, phase);
            },
            ct,
            settledShort: note => AddRunNote(request.Passes.Count > 1 ? $"In the {pass.DisplayLabel} pass: {note}" : note));

        SetGeneratorAmpDbv(result.GenDbv);
        return result;
    }

    private async Task<double> ProbeInputRangeAsync(CrosstalkRequest request, CrosstalkPass pass, double generatorAmpDbv, CancellationToken ct)
    {
        if (session.Capabilities.InputRangesDbv.Count == 0)
            return double.NegativeInfinity;

        SetPhase(FrequencyResponsePhase.DeterminingRange);
        BroadcastProgress(0, 1, FrequencyResponsePhase.DeterminingRange);

        double probeFreqHz = Math.Clamp(
            SteppedCaptureSupport.ProbeFrequencyHz, request.StartFreqHz, Math.Min(request.EndFreqHz, request.MaxFrequencyHz));
        int probeFftSize = Math.Min(request.FftSizeAt(probeFreqHz), SteppedCaptureSupport.MaxProbeFftSize);
        var probeTone = CoherentFrequency.Nearest(probeFreqHz, request.EffectiveSampleRateHz, probeFftSize);

        return await SteppedCaptureSupport.ProbeInputRangeAsync(
            session, pipeline,
            SteppedCaptureSupport.ToneConfig(probeTone.FrequencyHz, generatorAmpDbv, pass.GenerateLeft, pass.GenerateRight),
            probeTone.FrequencyHz, generatorAmpDbv, probeFftSize, CaptureTimeout(request, probeFftSize), logger, ct);
    }

    private TimeSpan CaptureTimeout(CrosstalkRequest request, int fftSize) =>
        SteppedCaptureSupport.CaptureTimeout(fftSize, request.EffectiveSampleRateHz, request.AverageCount, session.CaptureDelayMs / 1000.0, session.StreamSettleMs);

    private double EstimateSeconds(CrosstalkRequest request, SteppedStepPlan[] steps) =>
        steps.Sum(s => SteppedCaptureSupport.PointSeconds(s.FftSize, request.EffectiveSampleRateHz, request.AverageCount, session.CaptureDelayMs / 1000.0));

    /// <summary>
    /// One measured point: the tone's level on both inputs at the commanded coherent bin (the
    /// averaged amplitude spectrum, in the app's peak/√2 dBV convention), and their difference.
    /// </summary>
    private static CrosstalkPoint ReadPoint(SteppedStepPlan step, SpectrumSnapshot[] snapshots, CrosstalkPass pass)
    {
        double aggressorDbv = ResponseCaptureSupport.LevelAt(snapshots, pass.Aggressor, step.Bin);
        double victimDbv = ResponseCaptureSupport.LevelAt(snapshots, pass.Victim, step.Bin);

        if (double.IsNaN(aggressorDbv) || double.IsNaN(victimDbv))
        {
            throw new InvalidOperationException(
                $"A crosstalk point at {step.FrequencyHz:0.##} Hz needs both channels' spectra, and the pipeline returned "
                    + $"{(double.IsNaN(aggressorDbv) ? "no aggressor" : "aggressor")} and {(double.IsNaN(victimDbv) ? "no victim" : "victim")}.");
        }

        // A victim channel carrying exact digital silence — the simulator with Noise off — reads
        // thousands of dB down, which is not a measurement of anything and would put the chart's
        // autofit and the CSV somewhere absurd. −200 dB is below what any converter could report,
        // so clamping there loses nothing real; a real analyzer's floor is ~100 dB above it.
        double crosstalkDb = Math.Max(FloorDb, victimDbv - aggressorDbv);
        return new CrosstalkPoint(step.FrequencyHz, aggressorDbv, victimDbv, crosstalkDb, IsAtTheFloor(snapshots, pass.Victim, step.Bin));
    }

    /// <summary>The lowest crosstalk a point can report; see <see cref="ReadPoint"/>.</summary>
    public const double FloorDb = -200;

    /// <summary>
    /// How close to its own floor a victim reading has to be to count as the floor rather than as
    /// crosstalk. Ten decibels: within that the floor's own power is at least a tenth of what was
    /// read, so the figure is the floor plus whatever crosstalk there is -- an upper bound, and the
    /// curve's lowest points on a good amplifier are exactly these. It was six, which a single
    /// record's noise bin clears on its own about one point in sixteen (a Rayleigh-distributed bin
    /// exceeds its median by 6 dB with probability e^(-4 ln 2)), so a victim hearing nothing but its
    /// floor left points unmarked at random; at ten that is about one in a thousand. A wider margin
    /// cannot make a mark false, the mark claiming only that the crosstalk is no more than shown.
    /// </summary>
    public const double FloorMarginDb = 10.0;

    /// <summary>
    /// Whether the victim's reading at the tone's bin is within <see cref="FloorMarginDb"/> of the
    /// floor around it (<see cref="SteppedCaptureSupport.LocalFloorDbv"/>). A curve's worst figure
    /// read off such points would be quoting the analyzer, not the DUT. A reading of digital silence
    /// is the floor; a point whose floor cannot be judged is not marked.
    /// </summary>
    internal static bool IsAtTheFloor(SpectrumSnapshot[] snapshots, StreamChannel victim, int bin)
    {
        var snapshot = snapshots.FirstOrDefault(s => s.Channel == victim);
        if (snapshot is null || bin <= 0 || bin >= snapshot.Dbv.Length)
            return false;

        double victimDbv = snapshot.Dbv[bin];
        if (double.IsNegativeInfinity(victimDbv))
            return true;

        return SteppedCaptureSupport.LocalFloorDbv(snapshot, bin) is { } floorDbv && victimDbv < floorDbv + FloorMarginDb;
    }

    /// <summary>
    /// The floor marks in words, a sentence per pass that has any -- named by direction whenever the
    /// run has two, as the flagged points are. Null for none.
    /// </summary>
    internal static string? FloorWarning(
        CrosstalkRequest request, IReadOnlyDictionary<FrequencyResponseTraceKind, List<double>> floored)
    {
        string? warning = null;
        foreach (var pass in request.Passes)
        {
            if (!floored.TryGetValue(pass.Kind, out var freqsHz) || freqsHz.Count == 0)
                continue;

            string where = string.Join(", ", freqsHz.Take(6).Select(f => f >= 1000.0 ? $"{f / 1000.0:0.##} kHz" : $"{f:0.#} Hz"));
            if (freqsHz.Count > 6)
                where += $" and {freqsHz.Count - 6} more";

            string points = freqsHz.Count == 1 ? "point at" : "points at";
            string subject = request.Passes.Count > 1 ? $"In the {pass.DisplayLabel} pass, the {points}" : $"The {points}";
            string victim = pass.Victim == StreamChannel.Right ? "right" : "left";
            warning = ResponseCaptureSupport.JoinWarnings(
                warning,
                $"{subject} {where} read within {FloorMarginDb:0} dB of the {victim} input's own floor, so the crosstalk there "
                    + "is no more than shown.");
        }

        return warning;
    }

    /// <summary>Rebuilds every pass's trace from what has been measured and pushes them out — per point, so a minutes-long run is visibly alive.</summary>
    private void PublishTraces(List<(CrosstalkPass Pass, List<CrosstalkPoint> Points)> pointsByPass)
    {
        var traces = new List<FrequencyResponseTrace>(pointsByPass.Count);
        foreach (var (pass, points) in pointsByPass)
        {
            // BandwidthAnalyzer's peak search needs two samples.
            if (points.Count < 2)
                continue;

            var freqHz = new double[points.Count];
            var crosstalkDb = new double[points.Count];
            for (int i = 0; i < points.Count; i++)
            {
                freqHz[i] = points[i].FreqHz;
                crosstalkDb[i] = points[i].CrosstalkDb;
            }

            traces.Add(SteppedCaptureSupport.BuildPointTrace(pass.Kind, freqHz, crosstalkDb, new double[points.Count], reference: null));
        }

        if (traces.Count == 0)
            return;

        lock (_stateLock)
            _traces = traces;

        foreach (var trace in traces)
            hub.Broadcast(StreamFrame.EncodeFrequencyResponse(trace, StreamFlags.Crosstalk));
    }

    private void SetPhase(FrequencyResponsePhase phase, string? error = null)
    {
        lock (_stateLock)
        {
            _phase = phase;
            _error = error;
        }
    }

    private void SetProgress(int pointsMeasured)
    {
        lock (_stateLock)
            _pointsMeasured = pointsMeasured;
    }

    private void SetGeneratorAmpDbv(double dbv)
    {
        lock (_stateLock)
            _generatorAmpDbv = dbv;
    }

    private void BroadcastProgress(int done, int total, FrequencyResponsePhase phase)
    {
        double generatorAmpDbv;
        bool warningChanged;
        lock (_stateLock)
        {
            generatorAmpDbv = _generatorAmpDbv;
            warningChanged = _warningBroadcast.Changed(_warning);
        }

        hub.Broadcast(StreamFrame.EncodeFrequencyResponseProgress(
            done, total, phase, generatorAmpDbv, StreamFlags.Crosstalk, warningChanged));
    }

    /// <summary>
    /// The run's warning line: the notes about the run as a whole first, then the flagged points
    /// and the floor marks. Call under <c>_stateLock</c>.
    /// </summary>
    private string? ComposeWarning(CrosstalkRequest request, IReadOnlyList<(CrosstalkPass Pass, double FreqHz, int Suspect)> flagged) =>
        ResponseCaptureSupport.JoinWarnings(
            _runNotes, ResponseCaptureSupport.JoinWarnings(FlaggedPointsWarning(request, flagged), FloorWarning(request, _floored)));

    /// <summary>See <c>SteppedResponseRunner.AddRunNote</c>.</summary>
    private void AddRunNote(string note)
    {
        lock (_stateLock)
        {
            _runNotes = ResponseCaptureSupport.JoinWarnings(_runNotes, note);
            _warning = ResponseCaptureSupport.JoinWarnings(_warning, note);
        }
    }

    /// <summary>One measured point of one pass.</summary>
    private readonly record struct CrosstalkPoint(double FreqHz, double AggressorDbv, double VictimDbv, double CrosstalkDb, bool Floored);
}
