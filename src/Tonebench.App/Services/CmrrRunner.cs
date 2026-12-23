using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Measures the common-mode rejection of a DUT's balanced input against frequency: its
/// differential gain wired as it is used, then -- after a pause in which its hot and cold are tied
/// together and driven from OUT+ -- its common-mode gain on the same grid. CMRR is the first less
/// the second.
///
/// <para><b>One run is the best case, not IEC 60268-3's test.</b> Since its third edition (2000)
/// that standard asks for a 10 ohm source imbalance, in one line and then the other, and the lower
/// CMRR. That is two runs with a resistor the user fits; nothing here knows about it.</para>
///
/// <para><b>Two stepped passes and one pause.</b> Each pass runs through
/// <see cref="SteppedPointEngine"/>, as the stepped response does; the pause is the output
/// impedance's (<see cref="FrequencyResponsePhase.WaitingForLoadChange"/>, ended by
/// <see cref="Continue"/>), the generator silent through it.</para>
///
/// <para><b>Each pass probes its own input range, from the widest rung.</b> Output impedance holds
/// one range for both its passes because its answer is the difference of two nearly equal gains,
/// where a range step would be the reading. Here the two gains are 40–100 dB apart and each is read
/// on its own; a common-mode pass left on the differential pass's range would read its output deep in
/// the floor of a range sized for a signal a thousand times louder.</para>
///
/// <para><b>What drives the tied pair</b> is OUT+ alone, which carries the level asked for when the
/// output is unbalanced and half of it when balanced (<see cref="CmrrRequest.CommonModeDriveDbv"/>).
/// The connection is read once at the start; it cannot change during the run, the balanced switch
/// being refused while any run is active.</para>
///
/// <para><b>The common-mode pass judges no tone.</b> On a good input there is nothing to find, and
/// that is the measurement; a reading within <see cref="CrosstalkRunner.FloorMarginDb"/> of its own
/// floor instead marks the point a lower bound, crosstalk's rule. The differential pass judges its
/// tone and stops a run with none (<see cref="ToneWatch"/>).</para>
/// </summary>
public sealed class CmrrRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    ILogger<CmrrRunner> logger) : IMeasurementRun
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    private CancellationTokenSource? _cts;
    private Task? _runTask;
    private TaskCompletionSource? _continue;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private CmrrStage _stage = CmrrStage.Differential;
    private string? _error;
    private string? _warning;
    private string? _runNotes;
    private List<(CmrrStage Stage, double FreqHz, int Suspect)> _flagged = [];
    private StreamChannel _toneChannel = StreamChannel.Left;
    private CmrrRequest? _lastRequest;
    private int _pointsMeasured;
    private int _pointCount;
    private double _differentialGeneratorDbv;
    private double _commonModeGeneratorDbv;
    private double _commonModeDriveDbv;
    private bool _outputBalanced;
    private double? _differentialInputRangeDbv;
    private double? _commonModeInputRangeDbv;
    private CmrrCurves? _curves;
    private long _generation;

    private long _changeStamp;
    private TaskCompletionSource _changed = NewChangeSignal();

    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    private static TaskCompletionSource NewChangeSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>
    /// Every phase in which the device is busy on this measurement's behalf -- the pause included,
    /// during which the run still owns the session and the options.
    /// </summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Sweeping
        or FrequencyResponsePhase.WaitingForLoadChange;

    public CmrrRequest? LastRequest
    {
        get { lock (_stateLock) return _lastRequest; }
    }

    public CmrrStatus Status
    {
        get { lock (_stateLock) return StatusLocked(); }
    }

    private CmrrStatus StatusLocked() => new(
        Running, _phase, _stage, _error, _warning, _pointsMeasured, _pointCount,
        _lastRequest?.EffectiveSampleRateHz ?? 0.0,
        _differentialGeneratorDbv, _commonModeGeneratorDbv, _commonModeDriveDbv, _outputBalanced,
        _differentialInputRangeDbv, _commonModeInputRangeDbv, _generation, _curves);

    /// <summary>The run on hand, for a save; null until both passes have measured something.</summary>
    public CmrrRunRecord? RunRecord
    {
        get
        {
            lock (_stateLock)
            {
                if (_lastRequest is not { } request || _curves is not { } curves || !HasCommonMode(curves))
                    return null;

                return new CmrrRunRecord(
                    request, curves, _differentialGeneratorDbv, _commonModeGeneratorDbv, _commonModeDriveDbv, _outputBalanced,
                    _differentialInputRangeDbv, _commonModeInputRangeDbv, _warning);
            }
        }
    }

    private static bool HasCommonMode(CmrrCurves curves) =>
        (curves.Left?.CommonModeGainDb.Any(g => g is not null) ?? false)
        || (curves.Right?.CommonModeGainDb.Any(g => g is not null) ?? false);

    public CmrrPollResponse Read()
    {
        lock (_stateLock)
            return new CmrrPollResponse(_changeStamp, StatusLocked());
    }

    /// <summary>Returns once the state has moved past <paramref name="afterStamp"/>, or after <paramref name="wait"/> with false.</summary>
    public async Task<bool> WaitForChangeAsync(long afterStamp, TimeSpan wait, CancellationToken ct)
    {
        Task signal;
        lock (_stateLock)
        {
            if (_changeStamp != afterStamp)
                return true;
            signal = _changed.Task;
        }

        var first = await Task.WhenAny(signal, Task.Delay(wait, ct)).ConfigureAwait(false);
        ct.ThrowIfCancellationRequested();
        return first == signal;
    }

    private void NoteChangeLocked()
    {
        _changeStamp++;
        var done = _changed;
        _changed = NewChangeSignal();
        done.TrySetResult();
    }

    /// <exception cref="InvalidOperationException">A run is already going, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not something that can be measured.</exception>
    public async Task<CmrrStarted> StartAsync(CmrrRequest request, CancellationToken ct)
    {
        // Stamped before Validate, which reads the rate ladder and the ceiling -- see
        // OutputImpedanceRunner.StartAsync.
        request = (request with { AvailableSampleRatesHz = session.SweepSampleRatesHz, MaxGeneratorDbv = session.MaxGeneratorDbv }).ResolveFixedAnalysis();
        request.Validate();

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        session.RequireSupportedSampleRate(request.EffectiveSampleRateHz);
        session.RequirePlayableStimulusRate(request.EffectiveSampleRateHz);

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A CMRR measurement is already running.");

            var steps = BuildSteps(request);
            bool balanced = session.OutputBalanced;

            lock (_stateLock)
            {
                _phase = FrequencyResponsePhase.DeterminingRange;
                _stage = CmrrStage.Differential;
                _error = null;
                _warning = null;
                _runNotes = null;
                _flagged = [];
                _toneChannel = request.MeasureLeft ? StreamChannel.Left : StreamChannel.Right;
                _lastRequest = request;
                _pointsMeasured = 0;
                _pointCount = 2 * steps.Length;
                _differentialGeneratorDbv = request.DifferentialLevelDbv;
                _commonModeGeneratorDbv = request.CommonModeLevelDbv;
                _commonModeDriveDbv = request.CommonModeDriveDbv(balanced);
                _outputBalanced = balanced;
                _differentialInputRangeDbv = null;
                _commonModeInputRangeDbv = null;
                _curves = EmptyCurves(request, steps);
                _continue = null;
                _generation++;
                NoteChangeLocked();
            }

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, steps, balanced, cts.Token), CancellationToken.None);

            double passSeconds = steps.Sum(s => SteppedCaptureSupport.PointSeconds(
                s.FftSize, request.EffectiveSampleRateHz, request.AverageCount, session.CaptureDelayMs / 1000.0));
            return new CmrrStarted(steps.Length, [.. steps.Select(s => s.FrequencyHz)], request.EffectiveSampleRateHz, passSeconds);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Resumes a run that is waiting for the DUT to be re-cabled -- the CONTINUE button.</summary>
    /// <exception cref="InvalidOperationException">The measurement is not waiting.</exception>
    public void Continue()
    {
        TaskCompletionSource? waiter;
        lock (_stateLock)
        {
            if (_phase != FrequencyResponsePhase.WaitingForLoadChange || _continue is null)
                throw new InvalidOperationException("The measurement is not waiting for the DUT to be re-cabled.");
            waiter = _continue;
        }

        waiter.TrySetResult();
    }

    /// <summary>Stops the run and waits for it to unwind. What was measured is kept.</summary>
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

    /// <exception cref="InvalidOperationException">A run is going.</exception>
    public CmrrStatus Clear()
    {
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Stop the measurement before clearing it.");
            ResetLiveStateLocked(keepRequest: true);
            NoteChangeLocked();
            return StatusLocked();
        }
    }

    /// <summary>
    /// Points the runner at the measurement now on screen -- <see cref="ThdSweepRunner.SwitchOwner"/>'s
    /// rules unchanged. Ignored while <see cref="Running"/>, which takes in the pause.
    /// </summary>
    public CmrrStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return StatusLocked();

            var current = _curves is null || _pointsMeasured == 0
                ? null
                : new ParkedRun(
                    _phase, _stage, _error, _warning, _lastRequest, _pointsMeasured, _pointCount,
                    _differentialGeneratorDbv, _commonModeGeneratorDbv, _commonModeDriveDbv, _outputBalanced,
                    _differentialInputRangeDbv, _commonModeInputRangeDbv, _curves);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return StatusLocked();

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _stage = parked.Stage;
                _error = parked.Error;
                _warning = parked.Warning;
                _lastRequest = parked.LastRequest;
                _pointsMeasured = parked.PointsMeasured;
                _pointCount = parked.PointCount;
                _differentialGeneratorDbv = parked.DifferentialGeneratorDbv;
                _commonModeGeneratorDbv = parked.CommonModeGeneratorDbv;
                _commonModeDriveDbv = parked.CommonModeDriveDbv;
                _outputBalanced = parked.OutputBalanced;
                _differentialInputRangeDbv = parked.DifferentialInputRangeDbv;
                _commonModeInputRangeDbv = parked.CommonModeInputRangeDbv;
                _curves = parked.Curves;
                _generation++;
            }
            else if (outcome.Cleared)
            {
                ResetLiveStateLocked(keepRequest: false);
            }

            NoteChangeLocked();
            return StatusLocked();
        }
    }

    public string? Owner
    {
        get { lock (_stateLock) return _parking.Owner; }
    }

    /// <summary>Drops everything held for a measurement that has stopped existing -- see <see cref="CrosstalkRunner.ForgetOwner"/>.</summary>
    public void ForgetOwner(string owner)
    {
        lock (_stateLock)
        {
            if (Running && _parking.Owner == owner)
                return;
            if (_parking.Forget(owner))
            {
                ResetLiveStateLocked(keepRequest: false);
                NoteChangeLocked();
            }
        }
    }

    private void ResetLiveStateLocked(bool keepRequest)
    {
        _phase = FrequencyResponsePhase.Idle;
        _stage = CmrrStage.Differential;
        _error = null;
        _warning = null;
        _runNotes = null;
        _flagged = [];
        _pointsMeasured = 0;
        _pointCount = 0;
        _differentialGeneratorDbv = 0.0;
        _commonModeGeneratorDbv = 0.0;
        _commonModeDriveDbv = 0.0;
        _outputBalanced = false;
        _differentialInputRangeDbv = null;
        _commonModeInputRangeDbv = null;
        _curves = null;
        _generation++;
        if (!keepRequest)
            _lastRequest = null;
    }

    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, CmrrStage Stage, string? Error, string? Warning, CmrrRequest? LastRequest,
        int PointsMeasured, int PointCount, double DifferentialGeneratorDbv, double CommonModeGeneratorDbv,
        double CommonModeDriveDbv, bool OutputBalanced, double? DifferentialInputRangeDbv, double? CommonModeInputRangeDbv,
        CmrrCurves Curves);

    internal static SteppedStepPlan[] BuildSteps(CmrrRequest request) =>
        SteppedCaptureSupport.BuildSteps(
            request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, request.EffectiveSampleRateHz,
            request.MaxFrequencyHz, request.AdaptiveResolution, request.FftSize, request.FftSizeAt);

    private static CmrrCurves EmptyCurves(CmrrRequest request, SteppedStepPlan[] steps)
    {
        CmrrChannel? Channel(bool measured) => measured
            ? new CmrrChannel(new double?[steps.Length], new double?[steps.Length], new bool[steps.Length])
            : null;
        return new CmrrCurves([.. steps.Select(s => s.FrequencyHz)], Channel(request.MeasureLeft), Channel(request.MeasureRight));
    }

    private async Task RunAsync(CmrrRequest request, SteppedStepPlan[] steps, bool balanced, CancellationToken ct)
    {
        var engine = new SteppedPointEngine(
            session, pipeline, logger, "CMRR", request.EffectiveSampleRateHz, request.AverageCount,
            SetPhase, static (_, _, _) => { }, static _ => { });

        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;

        var left = request.MeasureLeft ? new Gains(steps.Length) : null;
        var right = request.MeasureRight ? new Gains(steps.Length) : null;

        try
        {
            logger.LogInformation(
                "CMRR starting: {StartHz:0.##}-{EndHz:0.##} Hz, {StepsPerOctave}/octave, {Points} points a pass, {SampleRateHz:0} Hz; "
                    + "differential {DiffDbv:0.##} dBV, common mode {CmDbv:0.##} dBV played ({DriveDbv:0.##} dBV on the tied pair, output {Connection}), "
                    + "inputs {Left}/{Right}",
                request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, steps.Length, request.EffectiveSampleRateHz,
                request.DifferentialLevelDbv, request.CommonModeLevelDbv, request.CommonModeDriveDbv(balanced),
                balanced ? "balanced" : "unbalanced", request.MeasureLeft, request.MeasureRight);

            await engine.BeginAsync(
                SteppedCaptureSupport.BuildSteppedOptions(
                    pipeline.Options, request.FftSize, WindowType.Hann, request.AverageCount, request.StartFreqHz, request.EffectiveSampleRateHz),
                ct);

            // 1. The differential pass.
            await MeasurePassAsync(engine, request, steps, CmrrStage.Differential, request.DifferentialLevelDbv, request.DifferentialLevelDbv, left, right, ct);

            // 2. The pause, then the common-mode pass at its own level, read against the tied pair's drive.
            await WaitForUserAsync(ct);
            await MeasurePassAsync(
                engine, request, steps, CmrrStage.CommonMode, request.CommonModeLevelDbv, request.CommonModeDriveDbv(balanced), left, right, ct);

            if (session.OutputClippedDuringAcquisition)
                AddRunNote(SteppedCaptureSupport.GeneratorClippedNote);

            NoteNotRecabled(request, left, right);
            LogSummary(steps, left, right);
            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            terminalPhase = FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "CMRR measurement failed");
            terminalPhase = FrequencyResponsePhase.Failed;
            terminalError = ex.Message;
        }
        finally
        {
            lock (_stateLock)
                _continue = null;

            await engine.EndAsync();
            SetPhase(terminalPhase, terminalError);
        }
    }

    /// <summary>One input's gains as they are measured, both passes.</summary>
    private sealed class Gains(int count)
    {
        public double?[] Differential { get; } = new double?[count];

        public double?[] CommonMode { get; } = new double?[count];

        public bool[] Floored { get; } = new bool[count];

        public CmrrChannel Snapshot() => new([.. Differential], [.. CommonMode], [.. Floored]);
    }

    /// <summary>
    /// One stepped pass: the range probed from the widest rung at this pass's level, then every point
    /// at that level, each input's gain read against <paramref name="driveDbv"/> -- the voltage the
    /// DUT's input actually saw.
    /// </summary>
    private async Task MeasurePassAsync(
        SteppedPointEngine engine, CmrrRequest request, SteppedStepPlan[] steps, CmrrStage stage,
        double generatorDbv, double driveDbv, Gains? left, Gains? right, CancellationToken ct)
    {
        bool commonMode = stage == CmrrStage.CommonMode;

        // Judged on the first input measured. The differential pass stops a run with no tone; the
        // common-mode pass has none to judge -- see the class remarks.
        var toneWatch = new ToneWatch(_toneChannel, stopsTheRun: true);

        var plan = new SteppedProbePlan(
            request.StartFreqHz, request.EndFreqHz, request.MaxFrequencyHz, request.FftSizeAt,
            SolvesGeneratorLevel: false, generatorDbv, ThdSweepLevelUnit.Dbv, LoadOhms: 8.0);

        // Probed afresh for each pass, from the widest rung -- see the class remarks.
        double predictorPeakDbv = double.NegativeInfinity;
        if (engine.OwnsInputRange)
            predictorPeakDbv = await engine.ProbeRangeAsync(plan, generatorDbv, request.MeasureLeft, request.MeasureRight, ct);
        engine.StartPass(predictorPeakDbv, generatorDbv);

        int pointBase = commonMode ? steps.Length : 0;
        SetPhase(FrequencyResponsePhase.Sweeping);
        for (int i = 0; i < steps.Length; i++)
        {
            ct.ThrowIfCancellationRequested();
            var step = steps[i];

            await engine.ProgramPredictedRangeAsync(generatorDbv, ct);
            var judge = commonMode ? new ToneJudge(_toneChannel, step.Bin, Retake: false) : toneWatch.At(step.Bin);
            var captured = await engine.MeasurePointAsync(
                SteppedCaptureSupport.ToneConfig(step.FrequencyHz, generatorDbv, request.MeasureLeft, request.MeasureRight),
                step, judge, ct);

            // A missing tone is the good case in the common-mode pass, so it is no fault there.
            int suspect = commonMode ? captured.Suspect & ~SweepSuspect.NoTone : captured.Suspect;
            if (!commonMode)
                toneWatch.Record(step.FrequencyHz, captured.Suspect);

            bool toneless = !commonMode && (captured.Suspect & SweepSuspect.NoTone) != 0;
            foreach (var (gains, channel) in new[] { (left, StreamChannel.Left), (right, StreamChannel.Right) })
            {
                if (gains is null)
                    continue;

                double level = ResponseCaptureSupport.LevelAt(captured.Snapshots, channel, step.Bin);
                double? gain = double.IsFinite(level) && !(toneless && channel == _toneChannel) ? level - driveDbv : null;
                if (commonMode)
                {
                    gains.CommonMode[i] = gain;
                    gains.Floored[i] = CrosstalkRunner.IsAtTheFloor(captured.Snapshots, channel, step.Bin);
                }
                else
                {
                    gains.Differential[i] = gain;
                }
            }

            engine.LearnFrom(captured.Snapshots, generatorDbv);

            lock (_stateLock)
            {
                if (suspect != SweepSuspect.None)
                    _flagged.Add((stage, step.FrequencyHz, suspect));
                if (commonMode)
                    _commonModeInputRangeDbv = Math.Max(_commonModeInputRangeDbv ?? double.NegativeInfinity, captured.RangeAfterDbv);
                else
                    _differentialInputRangeDbv = Math.Max(_differentialInputRangeDbv ?? double.NegativeInfinity, captured.RangeAfterDbv);
                _pointsMeasured = pointBase + i + 1;
                _curves = new CmrrCurves(_curves!.FreqHz, left?.Snapshot(), right?.Snapshot());
                _warning = ComposeWarningLocked();
                NoteChangeLocked();
            }
        }

        logger.LogInformation(
            "CMRR {Stage} pass measured: {Points} points at {GenDbv:0.##} dBV played, {DriveDbv:0.##} dBV at the DUT's input",
            commonMode ? "common-mode" : "differential", steps.Length, generatorDbv, driveDbv);
    }

    /// <summary>Silence, the pause, and the wait for CONTINUE or a cancel.</summary>
    private async Task WaitForUserAsync(CancellationToken ct)
    {
        await session.ConfigureGeneratorAsync(GeneratorConfig.Off, ct);

        var waiter = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_stateLock)
        {
            _continue = waiter;
            _stage = CmrrStage.CommonMode;
            _phase = FrequencyResponsePhase.WaitingForLoadChange;
            NoteChangeLocked();
        }

        logger.LogInformation("CMRR: waiting for the DUT's hot and cold to be tied together");

        await waiter.Task.WaitAsync(ct);

        lock (_stateLock)
            _continue = null;
    }

    /// <summary>
    /// A channel whose CMRR sits at about 0 dB was driven the same way twice -- the cable was not
    /// moved. Said once, by channel, rather than left for a reader to wonder at.
    /// </summary>
    private void NoteNotRecabled(CmrrRequest request, Gains? left, Gains? right)
    {
        foreach (var (gains, name) in new[] { (left, "left"), (right, "right") })
        {
            if (gains is null)
                continue;

            double? median = MedianCmrrDb(gains);
            if (median is { } m && m < CmrrRequest.NotRecabledDb)
            {
                AddRunNote(
                    $"The {name} input's CMRR is about {m:0.#} dB across the sweep, which is what the same wiring driven twice reads: "
                        + "were the DUT's hot and cold tied together before Continue?");
            }
        }
    }

    internal static double? MedianCmrrDb(IReadOnlyList<double?> differential, IReadOnlyList<double?> commonMode)
    {
        var values = new List<double>();
        for (int i = 0; i < Math.Min(differential.Count, commonMode.Count); i++)
        {
            if (differential[i] is { } d && commonMode[i] is { } c)
                values.Add(d - c);
        }

        if (values.Count == 0)
            return null;

        values.Sort();
        int mid = values.Count / 2;
        return values.Count % 2 == 1 ? values[mid] : (values[mid - 1] + values[mid]) / 2.0;
    }

    private static double? MedianCmrrDb(Gains gains) => MedianCmrrDb(gains.Differential, gains.CommonMode);

    private void LogSummary(SteppedStepPlan[] steps, Gains? left, Gains? right)
    {
        foreach (var (gains, name) in new[] { (left, "left"), (right, "right") })
        {
            if (gains is null)
                continue;

            double? worst = null;
            double? worstHz = null;
            for (int i = 0; i < steps.Length; i++)
            {
                if (gains.Differential[i] is { } d && gains.CommonMode[i] is { } c && !gains.Floored[i] && (worst is null || d - c < worst))
                {
                    worst = d - c;
                    worstHz = steps[i].FrequencyHz;
                }
            }

            logger.LogInformation(
                "CMRR {Channel}: median {Median} dB, worst measured {Worst} dB at {WorstHz} Hz, {Floored} points a lower bound",
                name, MedianCmrrDb(gains)?.ToString("0.0") ?? "-", worst?.ToString("0.0") ?? "-", worstHz?.ToString("0.#") ?? "-",
                gains.Floored.Count(f => f));
        }
    }

    /// <summary>The run's warning line: its own notes, then the points kept flagged, by pass. Call under <c>_stateLock</c>.</summary>
    private string? ComposeWarningLocked()
    {
        string? warning = _runNotes;
        foreach (var stage in new[] { CmrrStage.Differential, CmrrStage.CommonMode })
        {
            var mine = _flagged.Where(f => f.Stage == stage).Select(f => (f.FreqHz, f.Suspect)).ToList();
            warning = ResponseCaptureSupport.JoinWarnings(
                warning,
                SteppedCaptureSupport.FlaggedPointsWarning(
                    mine, stage == CmrrStage.Differential ? "differential" : "common-mode", toneChannel: _toneChannel));
        }

        return ResponseCaptureSupport.JoinWarnings(warning, FloorWarningLocked());
    }

    /// <summary>The lower-bound points in words, a sentence per input that has any. Call under <c>_stateLock</c>.</summary>
    private string? FloorWarningLocked()
    {
        if (_curves is not { } curves)
            return null;

        string? warning = null;
        foreach (var (channel, name) in new[] { (curves.Left, "left"), (curves.Right, "right") })
        {
            if (channel is null)
                continue;

            var freqsHz = curves.FreqHz.Where((_, i) => i < channel.Floored.Count && channel.Floored[i]).ToList();
            if (freqsHz.Count == 0)
                continue;

            string where = string.Join(", ", freqsHz.Take(6).Select(f => f >= 1000.0 ? $"{f / 1000.0:0.##} kHz" : $"{f:0.#} Hz"));
            if (freqsHz.Count > 6)
                where += $" and {freqsHz.Count - 6} more";

            string points = freqsHz.Count == 1 ? "point at" : "points at";
            warning = ResponseCaptureSupport.JoinWarnings(
                warning,
                $"On the {name} input, the common-mode {points} {where} read within {CrosstalkRunner.FloorMarginDb:0} dB of the input's own floor, "
                    + "so the CMRR there is at least what is shown.");
        }

        return warning;
    }

    private void AddRunNote(string note)
    {
        lock (_stateLock)
        {
            _runNotes = ResponseCaptureSupport.JoinWarnings(_runNotes, note);
            _warning = ComposeWarningLocked();
            NoteChangeLocked();
        }
    }

    private void SetPhase(FrequencyResponsePhase phase) => SetPhase(phase, null);

    private void SetPhase(FrequencyResponsePhase phase, string? error)
    {
        lock (_stateLock)
        {
            _phase = phase;
            _error = error;
            NoteChangeLocked();
        }
    }
}
