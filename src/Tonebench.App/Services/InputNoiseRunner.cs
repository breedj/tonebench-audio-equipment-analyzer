using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Measures a DUT's noise referred to its input: its gain against frequency, then its output noise
/// with the input shorted, divided point by point (<see cref="InputReferredNoise"/>). What the FFT
/// screen's typed, flat <i>DUT gain</i> cannot do for a stage whose gain is a curve -- a phono stage's
/// noise is quoted at its input, and its gain moves 40 dB across the band.
///
/// <para><b>Three passes, two pauses the user ends.</b> The gain pass is a stepped sine through
/// <see cref="SteppedPointEngine"/>, as the stepped response measures one. Then the generator goes
/// silent and the run waits (<see cref="FrequencyResponsePhase.WaitingForLoadChange"/>, the output
/// impedance's pause) for the DUT's input to be shorted and <see cref="Continue"/> pressed. The noise
/// is one long averaged capture. With <see cref="InputNoiseRequest.MeasureAnalyzerFloor"/> it waits
/// again, for the analyzer's own inputs to be shorted, and captures that at the same range -- the
/// floor every column is judged against. Nothing else in the app pauses twice.</para>
///
/// <para><b>One rate, and the noise range held.</b> The stream is never reopened between the passes:
/// the noise capture shares the gain pass's rate, a QA403 re-locking its clock for 15–30 s after a
/// rate change. The noise pass's range is probed with the generator off -- from the widest rung, the
/// peak being whatever hum rides on the noise -- and held with step-down suppressed, so the floor
/// pass reads the analyzer at the very range the DUT was read at; step-up stays as the clip backstop.</para>
///
/// <para><b>A missing tone stops the gain pass</b> (<see cref="ToneWatch"/>): with nothing on the
/// DUT's output the gain is the floor, and noise divided by it is a figure about nothing.</para>
/// </summary>
public sealed class InputNoiseRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    MainsFrequencySetting mainsFrequency,
    ILogger<InputNoiseRunner> logger) : IMeasurementRun
{
    /// <summary>The noise-pass range probe's record: a peak needs no resolution.</summary>
    public const int RangeProbeFftSize = 16384;

    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    private CancellationTokenSource? _cts;
    private Task? _runTask;
    private TaskCompletionSource? _continue;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private InputNoiseStage _stage = InputNoiseStage.Gain;
    private string? _error;
    private string? _warning;
    private string? _runNotes;
    private List<(double FreqHz, int Suspect)> _flagged = [];
    private StreamChannel _toneChannel = StreamChannel.Left;
    private InputNoiseRequest? _lastRequest;
    private int _pointsMeasured;
    private int _pointCount;
    private double _generatorAmpDbv;
    private double? _inputRangeDbv;
    private double? _noiseInputRangeDbv;
    private double? _mainsHz;
    private bool _floorMeasured;
    private InputNoiseCurves? _curves;
    private long _generation;

    private long _changeStamp;
    private TaskCompletionSource _changed = NewChangeSignal();

    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    private static TaskCompletionSource NewChangeSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>
    /// Every phase in which the device is busy on this measurement's behalf -- the waits included,
    /// during which the run still owns the session, the options and the held range.
    /// </summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Sweeping
        or FrequencyResponsePhase.WaitingForLoadChange
        or FrequencyResponsePhase.Measuring;

    public InputNoiseRequest? LastRequest
    {
        get { lock (_stateLock) return _lastRequest; }
    }

    public InputNoiseStatus Status
    {
        get { lock (_stateLock) return StatusLocked(); }
    }

    private InputNoiseStatus StatusLocked()
    {
        var request = _lastRequest;
        return new InputNoiseStatus(
            Running, _phase, _stage, _error, _warning, _pointsMeasured, _pointCount,
            request?.EffectiveSampleRateHz ?? 0.0,
            _generatorAmpDbv, _inputRangeDbv, _noiseInputRangeDbv,
            request?.BandLowHz ?? 0.0,
            request?.BandHighHz ?? 0.0,
            request?.NominalInputMv ?? 0.0,
            _mainsHz, _floorMeasured, _generation, _curves);
    }

    /// <summary>The run on hand, for a save; null until the noise has been solved.</summary>
    public InputNoiseRunRecord? RunRecord
    {
        get
        {
            lock (_stateLock)
            {
                if (_lastRequest is not { } request || _curves is not { } curves
                    || (curves.Left?.Readings is null && curves.Right?.Readings is null))
                {
                    return null;
                }

                return new InputNoiseRunRecord(
                    request, curves, _generatorAmpDbv, _inputRangeDbv, _noiseInputRangeDbv, _mainsHz, _floorMeasured, _warning);
            }
        }
    }

    /// <summary>The change stamp and the status as of it.</summary>
    public InputNoisePollResponse Read()
    {
        lock (_stateLock)
            return new InputNoisePollResponse(_changeStamp, StatusLocked());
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
    public async Task<InputNoiseStarted> StartAsync(InputNoiseRequest request, CancellationToken ct)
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
                throw new InvalidOperationException("An input-noise measurement is already running.");

            var steps = BuildSteps(request);

            lock (_stateLock)
            {
                _phase = FrequencyResponsePhase.DeterminingRange;
                _stage = InputNoiseStage.Gain;
                _error = null;
                _warning = null;
                _runNotes = null;
                _flagged = [];
                _toneChannel = request.MeasureLeft ? StreamChannel.Left : StreamChannel.Right;
                _lastRequest = request;
                _pointsMeasured = 0;
                _pointCount = steps.Length;
                _generatorAmpDbv = request.LevelDbv;
                _inputRangeDbv = null;
                _noiseInputRangeDbv = null;
                _mainsHz = null;
                _floorMeasured = false;
                _curves = null;
                _continue = null;
                _generation++;
                NoteChangeLocked();
            }

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, steps, cts.Token), CancellationToken.None);

            double gainSeconds = steps.Sum(s => SteppedCaptureSupport.PointSeconds(
                s.FftSize, request.EffectiveSampleRateHz, request.AverageCount, session.CaptureDelayMs / 1000.0));
            return new InputNoiseStarted(
                steps.Length, [.. steps.Select(s => s.FrequencyHz)], request.EffectiveSampleRateHz, gainSeconds, request.NoiseSeconds);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Resumes a run that is waiting for an input to be shorted -- the CONTINUE button.</summary>
    /// <exception cref="InvalidOperationException">The measurement is not waiting.</exception>
    public void Continue()
    {
        TaskCompletionSource? waiter;
        lock (_stateLock)
        {
            if (_phase != FrequencyResponsePhase.WaitingForLoadChange || _continue is null)
                throw new InvalidOperationException("The measurement is not waiting for an input to be shorted.");
            waiter = _continue;
        }

        waiter.TrySetResult();
    }

    /// <summary>Stops the run and waits for it to unwind. A run stopped before the noise is solved keeps its gain points.</summary>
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
    public InputNoiseStatus Clear()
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
    /// rules unchanged. Ignored while <see cref="Running"/>, which takes in the two waits: a run
    /// paused for the user to short an input cannot be parked out from under its own CONTINUE.
    /// </summary>
    public InputNoiseStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return StatusLocked();

            var current = _curves is null
                ? null
                : new ParkedRun(
                    _phase, _stage, _error, _warning, _lastRequest, _pointsMeasured, _pointCount, _generatorAmpDbv,
                    _inputRangeDbv, _noiseInputRangeDbv, _mainsHz, _floorMeasured, _curves);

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
                _generatorAmpDbv = parked.GeneratorAmpDbv;
                _inputRangeDbv = parked.InputRangeDbv;
                _noiseInputRangeDbv = parked.NoiseInputRangeDbv;
                _mainsHz = parked.MainsHz;
                _floorMeasured = parked.FloorMeasured;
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
        _stage = InputNoiseStage.Gain;
        _error = null;
        _warning = null;
        _runNotes = null;
        _flagged = [];
        _pointsMeasured = 0;
        _pointCount = 0;
        _generatorAmpDbv = 0.0;
        _inputRangeDbv = null;
        _noiseInputRangeDbv = null;
        _mainsHz = null;
        _floorMeasured = false;
        _curves = null;
        _generation++;
        if (!keepRequest)
            _lastRequest = null;
    }

    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, InputNoiseStage Stage, string? Error, string? Warning, InputNoiseRequest? LastRequest,
        int PointsMeasured, int PointCount, double GeneratorAmpDbv, double? InputRangeDbv, double? NoiseInputRangeDbv,
        double? MainsHz, bool FloorMeasured, InputNoiseCurves Curves);

    internal static SteppedStepPlan[] BuildSteps(InputNoiseRequest request) =>
        SteppedCaptureSupport.BuildSteps(
            request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, request.EffectiveSampleRateHz,
            request.MaxFrequencyHz, request.AdaptiveResolution, request.FftSize, request.FftSizeAt);

    private async Task RunAsync(InputNoiseRequest request, SteppedStepPlan[] steps, CancellationToken ct)
    {
        var engine = new SteppedPointEngine(
            session, pipeline, logger, "input noise", request.EffectiveSampleRateHz, request.AverageCount,
            SetPhase, static (_, _, _) => { }, static _ => { });

        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;

        try
        {
            logger.LogInformation(
                "Input noise starting: gain {StartHz:0.##}-{EndHz:0.##} Hz, {StepsPerOctave}/octave, {Points} points at "
                    + "{LevelDbv:0.##} dBV, {SampleRateHz:0} Hz; noise {NoiseFft} points x {NoiseAverages} averages, band "
                    + "{BandLowHz:0.##}-{BandHighHz:0.##} Hz, mains excluded {ExcludeMains}, analyzer floor {Floor}, inputs {Left}/{Right}",
                request.StartFreqHz, request.EndFreqHz, request.StepsPerOctave, steps.Length, request.LevelDbv,
                request.EffectiveSampleRateHz, request.NoiseFftSize, request.NoiseAverageCount,
                request.BandLowHz, request.BandHighHz, request.ExcludeMains, request.MeasureAnalyzerFloor,
                request.MeasureLeft, request.MeasureRight);

            await engine.BeginAsync(
                SteppedCaptureSupport.BuildSteppedOptions(
                    pipeline.Options, request.FftSize, WindowType.Hann, request.AverageCount, request.StartFreqHz, request.EffectiveSampleRateHz),
                ct);

            // 1. The gain pass.
            var gains = await MeasureGainAsync(engine, request, steps, ct);

            // 2. The noise, after the first pause.
            await WaitForUserAsync(InputNoiseStage.Noise, ct);
            var noise = await CaptureNoiseAsync(engine, request, probeRange: true, ct);

            // 3. The analyzer's floor at the same range, after the second.
            SpectrumSnapshot[]? floor = null;
            if (request.MeasureAnalyzerFloor)
            {
                await WaitForUserAsync(InputNoiseStage.Floor, ct);
                floor = await CaptureNoiseAsync(engine, request, probeRange: false, ct);
            }

            Solve(request, steps, gains, noise, floor);
            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            terminalPhase = FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Input-noise measurement failed");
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

    /// <summary>The stepped gain pass: per point and input, the tone's level less the generator's. Null where the tone was missing.</summary>
    private async Task<(double?[] Left, double?[] Right)> MeasureGainAsync(
        SteppedPointEngine engine, InputNoiseRequest request, SteppedStepPlan[] steps, CancellationToken ct)
    {
        var left = new double?[steps.Length];
        var right = new double?[steps.Length];
        double generatorDbv = request.LevelDbv;

        // Judged on the first input measured, the DUT's output. A run with no tone there stops: the
        // gain would be the floor, and the noise divided by it a figure about nothing.
        var toneChannel = request.MeasureLeft ? StreamChannel.Left : StreamChannel.Right;
        var toneWatch = new ToneWatch(toneChannel, stopsTheRun: true);

        var plan = new SteppedProbePlan(
            request.StartFreqHz, request.EndFreqHz, request.MaxFrequencyHz, request.FftSizeAt,
            SolvesGeneratorLevel: false, request.LevelDbv, ThdSweepLevelUnit.Dbv, LoadOhms: 8.0);

        double predictorPeakDbv = double.NegativeInfinity;
        if (engine.OwnsInputRange)
            predictorPeakDbv = await engine.ProbeRangeAsync(plan, generatorDbv, request.MeasureLeft, request.MeasureRight, ct);
        engine.StartPass(predictorPeakDbv, generatorDbv);

        SetPhase(FrequencyResponsePhase.Sweeping);
        for (int i = 0; i < steps.Length; i++)
        {
            ct.ThrowIfCancellationRequested();
            var step = steps[i];

            await engine.ProgramPredictedRangeAsync(generatorDbv, ct);
            var captured = await engine.MeasurePointAsync(
                SteppedCaptureSupport.ToneConfig(step.FrequencyHz, generatorDbv, request.MeasureLeft, request.MeasureRight),
                step, toneWatch.At(step.Bin), ct);

            if (captured.Suspect != SweepSuspect.None)
            {
                lock (_stateLock)
                {
                    _flagged.Add((step.FrequencyHz, captured.Suspect));
                    _warning = ComposeWarningLocked();
                }
            }

            toneWatch.Record(step.FrequencyHz, captured.Suspect);

            bool toneless = (captured.Suspect & SweepSuspect.NoTone) != 0;
            if (request.MeasureLeft)
                left[i] = GainAt(captured.Snapshots, StreamChannel.Left, step.Bin, generatorDbv, toneless && toneChannel == StreamChannel.Left);
            if (request.MeasureRight)
                right[i] = GainAt(captured.Snapshots, StreamChannel.Right, step.Bin, generatorDbv, toneless && toneChannel == StreamChannel.Right);

            engine.LearnFrom(captured.Snapshots, generatorDbv);

            lock (_stateLock)
            {
                _inputRangeDbv = Math.Max(_inputRangeDbv ?? double.NegativeInfinity, captured.RangeAfterDbv);
                _pointsMeasured = i + 1;
                _curves = GainCurves(request, steps, i + 1, left, right);
                NoteChangeLocked();
            }
        }

        if (session.OutputClippedDuringAcquisition)
            AddRunNote(SteppedCaptureSupport.GeneratorClippedNote);

        logger.LogInformation(
            "Input noise gain pass measured: {Points} points at {GenDbv:0.##} dBV; 1 kHz gain {Left} / {Right} dB",
            steps.Length, generatorDbv,
            InputReferredNoise.GainDbAt([.. steps.Select(s => s.FrequencyHz)], [.. left.Select(g => g ?? double.NaN)], InputNoiseRequest.ReferenceHz)?.ToString("0.00") ?? "-",
            InputReferredNoise.GainDbAt([.. steps.Select(s => s.FrequencyHz)], [.. right.Select(g => g ?? double.NaN)], InputNoiseRequest.ReferenceHz)?.ToString("0.00") ?? "-");

        return (left, right);
    }

    private static double? GainAt(SpectrumSnapshot[] snapshots, StreamChannel channel, int bin, double generatorDbv, bool toneless)
    {
        if (toneless)
            return null;
        double level = ResponseCaptureSupport.LevelAt(snapshots, channel, bin);
        return double.IsFinite(level) ? level - generatorDbv : null;
    }

    /// <summary>The gain points measured so far, the densities not yet there.</summary>
    private static InputNoiseCurves GainCurves(InputNoiseRequest request, SteppedStepPlan[] steps, int count, double?[] left, double?[] right)
    {
        double[] freqs = [.. steps.Take(count).Select(s => s.FrequencyHz)];
        InputNoiseChannel? Channel(bool measured, double?[] gains) =>
            measured ? new InputNoiseChannel(freqs, [.. gains.Take(count)], [], [], [], null) : null;
        return new InputNoiseCurves([], Channel(request.MeasureLeft, left), Channel(request.MeasureRight, right));
    }

    /// <summary>Silence, the pause, and the wait for CONTINUE or a cancel.</summary>
    private async Task WaitForUserAsync(InputNoiseStage next, CancellationToken ct)
    {
        await session.ConfigureGeneratorAsync(GeneratorConfig.Off, ct);

        var waiter = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_stateLock)
        {
            _continue = waiter;
            _stage = next;
            _phase = FrequencyResponsePhase.WaitingForLoadChange;
            NoteChangeLocked();
        }

        logger.LogInformation(
            "Input noise: waiting for the {What} to be shorted",
            next == InputNoiseStage.Noise ? "DUT's input" : "analyzer's inputs");

        await waiter.Task.WaitAsync(ct);

        lock (_stateLock)
            _continue = null;
    }

    /// <summary>
    /// One averaged capture with the generator off. The first ranges first: from the widest rung, on
    /// the peak of whatever came back, then held with step-down off. The second reuses that range.
    /// </summary>
    private async Task<SpectrumSnapshot[]> CaptureNoiseAsync(SteppedPointEngine engine, InputNoiseRequest request, bool probeRange, CancellationToken ct)
    {
        double rateHz = request.EffectiveSampleRateHz;
        double settleS = session.CaptureDelayMs / 1000.0;

        if (probeRange && engine.OwnsInputRange)
        {
            SetPhase(FrequencyResponsePhase.DeterminingRange);
            pipeline.Options = pipeline.Options with { Averaging = AveragingMode.Off, AverageCount = 1 };
            await SteppedCaptureSupport.ProbeInputRangeAsync(
                session, pipeline, GeneratorConfig.Off, 0.0, double.NegativeInfinity, RangeProbeFftSize,
                SteppedCaptureSupport.CaptureTimeout(RangeProbeFftSize, rateHz, 1, settleS, session.StreamSettleMs), logger, ct);
            engine.SuppressStepDown();
        }

        double rangeBefore = session.InputRangeDbv;
        lock (_stateLock)
        {
            _noiseInputRangeDbv ??= rangeBefore;
            NoteChangeLocked();
        }

        SetPhase(FrequencyResponsePhase.Measuring);
        pipeline.Options = pipeline.Options with
        {
            Averaging = request.NoiseAverageCount > 1 ? AveragingMode.Linear : AveragingMode.Off,
            AverageCount = request.NoiseAverageCount,
            RetainComplexSpectrum = false,
        };

        var captured = await SteppedCaptureSupport.CaptureWithStimulusCheckedAsync(
            session, pipeline, GeneratorConfig.Off, request.NoiseFftSize,
            SteppedCaptureSupport.CaptureTimeout(request.NoiseFftSize, rateHz, request.NoiseAverageCount, settleS, session.StreamSettleMs),
            ct, logger);

        double rangeAfter = session.InputRangeDbv;
        if (Math.Abs(rangeAfter - rangeBefore) > SteppedCaptureSupport.RangeEpsilonDb)
        {
            // Only the step-up backstop can do this: the noise had a peak the probe did not see.
            AddRunNote($"The input range stepped up from {rangeBefore:0.#} to {rangeAfter:0.#} dBV during the noise capture, "
                + "which was retaken at the new range; the analyzer's own floor there is higher.");
            lock (_stateLock)
                _noiseInputRangeDbv = rangeAfter;
        }

        if (captured.Suspect != SweepSuspect.None)
            AddRunNote("The noise capture broke on its retake as well (a dropped block or a short record); its densities are of a spliced record.");

        logger.LogInformation(
            "Input noise: {What} captured at the {RangeDbv:0.#} dBV input range, {Fft} points x {Averages} averages",
            probeRange ? "DUT noise" : "analyzer floor", rangeAfter, request.NoiseFftSize, request.NoiseAverageCount);

        return captured.Snapshots;
    }

    private void Solve(InputNoiseRequest request, SteppedStepPlan[] steps, (double?[] Left, double?[] Right) gains, SpectrumSnapshot[] noise, SpectrumSnapshot[]? floor)
    {
        double[] freqs = [.. steps.Select(s => s.FrequencyHz)];
        double topHz = Math.Min(freqs[^1], request.GainTopHz);
        var edges = InputReferredNoise.ColumnEdges(freqs[0], topHz, InputNoiseRequest.ColumnsPerOctave);
        double? mainsHz = request.ExcludeMains ? mainsFrequency.Hz : null;

        InputNoiseChannel? Channel(bool measured, StreamChannel channel, double?[] gain)
        {
            if (!measured)
                return null;

            var snapshot = noise.FirstOrDefault(s => s.Channel == channel)
                ?? throw new InvalidOperationException($"The noise capture returned no {channel.ToString().ToLowerInvariant()} spectrum.");
            var floorSnapshot = floor?.FirstOrDefault(s => s.Channel == channel);

            return InputNoiseSolver.Solve(
                freqs, gain, InputNoiseSolver.PsdOf(snapshot), snapshot.BinSizeHz,
                floorSnapshot is null ? null : InputNoiseSolver.PsdOf(floorSnapshot),
                edges, request.BandLowHz, request.BandHighHz, request.NominalInputDbv,
                InputNoiseSolver.NotchFor(snapshot, mainsHz),
                InputNoiseSolver.NotchFor(snapshot, mainsFrequency.Hz));
        }

        var curves = new InputNoiseCurves(
            InputReferredNoise.ColumnCentres(edges),
            Channel(request.MeasureLeft, StreamChannel.Left, gains.Left),
            Channel(request.MeasureRight, StreamChannel.Right, gains.Right));

        int nearFloor = (curves.Left?.Readings?.ColumnsNearFloor ?? 0) + (curves.Right?.Readings?.ColumnsNearFloor ?? 0);
        if (floor is not null && nearFloor > 0)
        {
            AddRunNote($"{nearFloor} density column{(nearFloor == 1 ? "" : "s")} lie within {InputNoiseRequest.NearFloorDb:0} dB of the analyzer's own floor: "
                + "there the DUT's noise is no more than what is drawn, and the integrated figures are upper bounds.");
        }

        foreach (var (name, channel) in new[] { ("left", curves.Left), ("right", curves.Right) })
        {
            if (channel?.Readings is not { } r)
                continue;
            logger.LogInformation(
                "Input noise {Channel}: gain at 1 kHz {Gain} dB, output noise {Out} dBV ({OutA} dBV A), EIN {Ein} dBV ({EinA} dBV A), "
                    + "density at 1 kHz {Density} dBV/sqrt(Hz), S/N re {NominalMv:0.###} mV {Snr} dB ({SnrA} dB A)",
                name, F(r.GainAt1kDb), F(r.OutputNoiseDbv), F(r.OutputNoiseADbv), F(r.EinDbv), F(r.EinADbv),
                F(r.EinDensityAt1kDbv), request.NominalInputMv, F(r.SnrDb), F(r.SnrADb));
        }

        lock (_stateLock)
        {
            _curves = curves;
            _mainsHz = mainsHz;
            _floorMeasured = floor is not null;
            NoteChangeLocked();
        }

        static string F(double? value) => value is { } v ? v.ToString("0.00") : "-";
    }

    /// <summary>The run's warning line: its own notes, then the gain points kept flagged. Call under <c>_stateLock</c>.</summary>
    private string? ComposeWarningLocked() =>
        ResponseCaptureSupport.JoinWarnings(_runNotes, SteppedCaptureSupport.FlaggedPointsWarning(_flagged, toneChannel: _toneChannel));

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
