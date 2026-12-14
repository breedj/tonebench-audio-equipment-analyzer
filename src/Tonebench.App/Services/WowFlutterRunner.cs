using System.Diagnostics;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>Everything a save of the run on hand needs, read under one lock.</summary>
public sealed record WowFlutterRunRecord(
    WowFlutterRequest Request,
    float[]? Left,
    float[]? Right,
    double DeviationRateHz,
    double? LeftCarrierLevelDbv,
    double? RightCarrierLevelDbv,
    double? InputRangeDbv,
    double GeneratorAmpDbv,
    string? Warning);

/// <summary>
/// Wow and flutter: a test tone from a record or a tape (or played by the analyzer, for a deck that
/// records and plays at once), frequency-demodulated block by block on the stream
/// (<see cref="FlutterEngine"/>), and analysed as it arrives (<see cref="WowFlutter"/>) -- speed
/// error, drift, the AES6 2σ and JIS RMS weighted readings, the unweighted ones, wow and flutter
/// apart, and the spectrum of the deviation that names the rotating part at fault.
///
/// <para><b>The input range is probed once and held</b>, step-down suppressed: a range step is a
/// stream break, and a stream break is a dropout in the deviation (the demodulators empty and
/// refill). Step-up stays as the clip backstop; a step is counted and said.</para>
///
/// <para><b>The analysis is of the whole run so far</b>, repeated about twice a second -- slower as
/// the run grows, never more than a third of the time on it -- and once more at the end, which is
/// what is saved. A save stores the deviation signal itself in <c>capture.pcm</c>, so a stored
/// result is re-analysed by the same code and reads the same figures.</para>
/// </summary>
public sealed class WowFlutterRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    FlutterEngine flutter,
    ILogger<WowFlutterRunner> logger) : IMeasurementRun
{
    /// <summary>The shortest gap between two analyses of a running capture.</summary>
    public static readonly TimeSpan MinUpdateInterval = TimeSpan.FromMilliseconds(500);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    private CancellationTokenSource? _cts;
    private Task? _runTask;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private string? _error;
    // Two halves of the warning line: what happened during the run (a range step, a clipped
    // generator), kept; and what the analysis says (no tone, dropouts), rewritten on every pass.
    private string? _warning;
    private string? _notes;
    private WowFlutterRequest? _lastRequest;
    private FlutterCapture? _capture;
    private WowFlutterChannelResult? _left;
    private WowFlutterChannelResult? _right;
    private double? _inputRangeDbv;
    private double _generatorAmpDbv;
    private double _elapsedS;
    private long _generation;

    private long _changeStamp;
    private TaskCompletionSource _changed = NewChangeSignal();

    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    private static TaskCompletionSource NewChangeSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>Every phase in which the device is busy on this measurement's behalf.</summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Sweeping;

    public WowFlutterRequest? LastRequest
    {
        get { lock (_stateLock) return _lastRequest; }
    }

    public WowFlutterStatus Status
    {
        get { lock (_stateLock) return StatusLocked(); }
    }

    private WowFlutterStatus StatusLocked()
    {
        var request = _lastRequest;
        return new WowFlutterStatus(
            Running, _phase, _error, Warning,
            request?.Source ?? WowFlutterSource.Record,
            request?.CarrierHz ?? WowFlutterRequest.DefaultCarrierHz,
            request?.SampleRateHz ?? 0.0,
            request?.DurationS ?? 0.0,
            _elapsedS,
            _inputRangeDbv,
            _generatorAmpDbv,
            _generation,
            _left,
            _right);
    }

    private string? Warning => ResponseCaptureSupport.JoinWarnings(_warning, _notes);

    /// <summary>The run on hand, for a save; null when nothing was captured.</summary>
    public WowFlutterRunRecord? RunRecord
    {
        get
        {
            lock (_stateLock)
            {
                if (_lastRequest is not { } request || _capture is not { } capture || (capture.Left is null && capture.Right is null))
                    return null;
                return new WowFlutterRunRecord(
                    request, capture.Left, capture.Right, capture.RateHz,
                    _left?.CarrierLevelDbv, _right?.CarrierLevelDbv,
                    _inputRangeDbv, _generatorAmpDbv, Warning);
            }
        }
    }

    /// <summary>The change stamp and the status as of it.</summary>
    public WowFlutterPollResponse Read()
    {
        lock (_stateLock)
            return new WowFlutterPollResponse(_changeStamp, StatusLocked());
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
        done?.TrySetResult();
    }

    /// <exception cref="InvalidOperationException">A run is already going, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not something that can be measured.</exception>
    public async Task<WowFlutterStarted> StartAsync(WowFlutterRequest request, CancellationToken ct)
    {
        request = request with { AvailableSampleRatesHz = session.SweepSampleRatesHz, MaxGeneratorDbv = session.MaxGeneratorDbv };
        request.Validate();

        // A played tone is snapped onto the probe record's bin grid by the session (3150 Hz plays
        // as 3149.41 at 48 kHz), and the speed error has to be reckoned from what was played, or a
        // perfect loopback reads -0.019 %. So the carrier becomes the played frequency here, and the
        // status and the saved result name it.
        if (request.PlaysTone)
            request = request with { CarrierHz = CoherentFrequency.Nearest(request.CarrierHz, request.SampleRateHz, WowFlutterRequest.ProbeFftSize).FrequencyHz };

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        session.RequireSupportedSampleRate(request.SampleRateHz);
        if (request.Generates)
            session.RequirePlayableStimulusRate(request.SampleRateHz);

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A wow and flutter run is already going.");

            lock (_stateLock)
            {
                _phase = FrequencyResponsePhase.DeterminingRange;
                _error = null;
                _warning = null;
                _notes = null;
                _lastRequest = request;
                _capture = null;
                _left = null;
                _right = null;
                _inputRangeDbv = null;
                _generatorAmpDbv = request.Generates ? request.LevelDbv : 0.0;
                _elapsedS = 0.0;
                _generation++;
                NoteChangeLocked();
            }

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, cts.Token), CancellationToken.None);

            return new WowFlutterStarted(request.SampleRateHz, request.CarrierHz, request.DurationS);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Stops the run and waits for it to unwind. What was captured is kept and analysed: a stop is how an open-ended run ends.</summary>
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
    public WowFlutterStatus Clear()
    {
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Stop the wow and flutter run before clearing it.");
            ResetLiveStateLocked(keepRequest: true);
            NoteChangeLocked();
            return StatusLocked();
        }
    }

    /// <summary>Points the runner at the measurement now on screen — <see cref="ThdSweepRunner.SwitchOwner"/>'s rules unchanged.</summary>
    public WowFlutterStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return StatusLocked();

            var current = _capture is null
                ? null
                : new ParkedRun(_phase, _error, _warning, _notes, _lastRequest, _capture, _left, _right, _inputRangeDbv, _generatorAmpDbv, _elapsedS);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return StatusLocked();

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _error = parked.Error;
                _warning = parked.Warning;
                _notes = parked.Notes;
                _lastRequest = parked.LastRequest;
                _capture = parked.Capture;
                _left = parked.Left;
                _right = parked.Right;
                _inputRangeDbv = parked.InputRangeDbv;
                _generatorAmpDbv = parked.GeneratorAmpDbv;
                _elapsedS = parked.ElapsedS;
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

    /// <summary>Drops everything held for a measurement that has stopped existing — see <see cref="CrosstalkRunner.ForgetOwner"/>.</summary>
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
        _error = null;
        _warning = null;
        _notes = null;
        _capture = null;
        _left = null;
        _right = null;
        _inputRangeDbv = null;
        _generatorAmpDbv = 0.0;
        _elapsedS = 0.0;
        _generation++;
        if (!keepRequest)
            _lastRequest = null;
    }

    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, string? Error, string? Warning, string? Notes, WowFlutterRequest? LastRequest, FlutterCapture Capture,
        WowFlutterChannelResult? Left, WowFlutterChannelResult? Right, double? InputRangeDbv, double GeneratorAmpDbv, double ElapsedS);

    private async Task RunAsync(WowFlutterRequest request, CancellationToken ct)
    {
        var engine = new SteppedPointEngine(
            session, pipeline, logger, "wow and flutter", request.SampleRateHz, 1,
            SetPhase, static (_, _, _) => { }, static _ => { });

        var stimulus = request.PlaysTone
            ? SteppedCaptureSupport.ToneConfig(request.CarrierHz, request.LevelDbv, true, true)
            : request.PlaysFile
                ? FileConfig(request.FilePath!, request.LevelDbv)
                : GeneratorConfig.Off;
        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;
        bool armed = false;
        int rangeSteps = 0;

        try
        {
            logger.LogInformation(
                "Wow and flutter starting: {CarrierHz:0} Hz {Source}, {Inputs}, {Duration}, {SampleRateHz:0} Hz",
                request.CarrierHz,
                request.PlaysTone ? $"played at {request.LevelDbv:0.##} dBV"
                    : request.PlaysFile ? $"from {Path.GetFileName(request.FilePath)} played at {request.LevelDbv:0.##} dBV rms"
                    : "from the input",
                request.ReadLeft && request.ReadRight ? "both inputs" : request.ReadLeft ? "left input" : "right input",
                request.DurationS > 0 ? $"{request.DurationS:0} s" : "until stopped",
                request.SampleRateHz);

            await engine.BeginAsync(
                SteppedCaptureSupport.BuildSteppedOptions(
                    pipeline.Options, WowFlutterRequest.ProbeFftSize, WindowType.Hann, 1, request.CarrierHz, request.SampleRateHz),
                ct);

            var timeout = engine.CaptureTimeout(WowFlutterRequest.ProbeFftSize);

            if (engine.OwnsInputRange)
            {
                await SteppedCaptureSupport.ProbeInputRangeAsync(
                    session, pipeline, stimulus, request.CarrierHz, request.Generates ? request.LevelDbv : -60.0,
                    WowFlutterRequest.ProbeFftSize, timeout, logger, ct);
            }

            engine.SuppressStepDown();
            double heldRangeDbv = session.InputRangeDbv;
            lock (_stateLock)
            {
                _inputRangeDbv = heldRangeDbv;
                NoteChangeLocked();
            }

            // The tone on (or the generator off), and one whole record behind its settle before the
            // demodulators start: the pipeline's flush never reaches them, so they are armed after it.
            await session.ConfigureGeneratorAsync(stimulus, ct).ConfigureAwait(false);
            await SteppedCaptureSupport.WaitForCaptureAsync(pipeline, timeout, ct);

            flutter.Arm(request.SampleRateHz, request.CarrierHz, request.ReadLeft, request.ReadRight, request.CaptureSeconds);
            armed = true;
            SetPhase(FrequencyResponsePhase.Sweeping);

            var clock = Stopwatch.StartNew();
            var interval = MinUpdateInterval;
            while (true)
            {
                await Task.Delay(interval, ct).ConfigureAwait(false);

                double rangeNow = session.InputRangeDbv;
                if (Math.Abs(rangeNow - heldRangeDbv) > SteppedCaptureSupport.RangeEpsilonDb)
                {
                    heldRangeDbv = rangeNow;
                    rangeSteps++;
                    lock (_stateLock)
                        _inputRangeDbv = rangeNow;
                    AddWarning($"The input range stepped up to {rangeNow:0.#} dBV during the run; the stream broke there and that stretch is counted as a dropout.");
                }

                var started = Stopwatch.GetTimestamp();
                bool done = !flutter.Armed;
                Publish(request, flutter.Snapshot(), clock.Elapsed.TotalSeconds);

                // Never more than a third of the time on analysis: a ten-minute run's is a few
                // hundred milliseconds.
                var spent = Stopwatch.GetElapsedTime(started);
                interval = TimeSpan.FromTicks(Math.Max(MinUpdateInterval.Ticks, spent.Ticks * 3));

                if (done)
                    break;
            }

            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            terminalPhase = armed && flutter.SampleCount > 0 ? FrequencyResponsePhase.Finished : FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Wow and flutter failed");
            terminalError = ex.Message;
        }
        finally
        {
            flutter.Disarm();
            await engine.EndAsync();

            if (armed)
            {
                try
                {
                    Publish(request, flutter.Snapshot(), null);
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "Wow and flutter: the final analysis failed");
                    terminalError ??= ex.Message;
                    terminalPhase = FrequencyResponsePhase.Failed;
                }
            }

            if (request.Generates && session.OutputClippedDuringAcquisition)
                AddWarning(SteppedCaptureSupport.GeneratorClippedNote);

            lock (_stateLock)
            {
                logger.LogInformation(
                    "Wow and flutter ended {Phase} after {ElapsedS:0.#} s: {Summary}, {RangeSteps} range steps",
                    terminalPhase, _elapsedS, Summary(_left) ?? Summary(_right) ?? "nothing read", rangeSteps);
            }

            SetPhase(terminalPhase, terminalError);
        }
    }

    /// <summary>
    /// The file on both outputs, its first channel, as the FFT screen's Arbitrary stimulus plays it:
    /// the session reads and resamples it when the generator is configured, so a file that cannot be
    /// read fails the run with a message naming it.
    /// </summary>
    internal static GeneratorConfig FileConfig(string path, double levelDbv)
    {
        var channel = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.Arbitrary,
            Arbitrary = new ArbitrarySettings { Path = path, Channel = ArbitraryChannel.Left, LevelDbv = levelDbv },
        };
        return new GeneratorConfig(channel, channel);
    }

    private static string? Summary(WowFlutterChannelResult? channel) =>
        channel?.Readings is { MeanFrequencyHz: { } f } r
            ? $"{f:0.##} Hz, speed {r.SpeedErrorPercent:+0.###;-0.###} %, weighted 2σ {r.Weighted2SigmaPercent:0.####} %, {r.Dropouts} dropouts"
            : null;

    /// <summary>Analyses what has been captured and puts it on the status.</summary>
    private void Publish(WowFlutterRequest request, FlutterCapture capture, double? elapsedS)
    {
        var left = Analyse(capture.Left, capture.RateHz, request.CarrierHz, capture.LeftCarrierPeak);
        var right = Analyse(capture.Right, capture.RateHz, request.CarrierHz, capture.RightCarrierPeak);
        string? notes = Notes(request, left, right);

        lock (_stateLock)
        {
            _capture = capture;
            _left = left;
            _right = right;
            _elapsedS = elapsedS ?? (capture.RateHz > 0.0 ? (capture.Left ?? capture.Right ?? []).Length / capture.RateHz : _elapsedS);
            _notes = notes;
            NoteChangeLocked();
        }
    }

    internal static WowFlutterChannelResult? Analyse(float[]? deviation, double rateHz, double carrierHz, double? carrierPeakV)
    {
        if (deviation is null || rateHz <= 0.0)
            return null;
        var analysis = WowFlutter.Analyse(deviation, rateHz, carrierHz);
        return WowFlutterChannelResult.From(analysis, rateHz, carrierPeakV);
    }

    /// <summary>What the analysis itself has to say: no tone, a tone at another standard's frequency, dropouts.</summary>
    internal static string? Notes(WowFlutterRequest request, WowFlutterChannelResult? left, WowFlutterChannelResult? right)
    {
        var notes = new List<string>();
        foreach (var (name, channel) in new[] { ("left", left), ("right", right) })
        {
            if (channel is null)
                continue;

            var r = channel.Readings;
            if (r.MeanFrequencyHz is not { } meanHz)
            {
                if (r.InvalidSeconds > 1.0)
                    notes.Add($"No steady tone near {request.CarrierHz:0} Hz arrived on the {name} input.");
                continue;
            }

            double other = request.CarrierHz == 3150.0 ? 3000.0 : request.CarrierHz == 3000.0 ? 3150.0 : 0.0;
            if (other > 0.0 && Math.Abs(meanHz / other - 1.0) < 0.005)
                notes.Add($"The {name} input's tone reads {meanHz:0.#} Hz: is this a {other:0} Hz test record? Set the test tone to {other:0} Hz, or the speed error is the gap between the two.");
            else if (Math.Abs(r.SpeedErrorPercent ?? 0.0) > 5.0)
                notes.Add($"The {name} input's tone reads {meanHz:0.#} Hz, {r.SpeedErrorPercent:+0.#;-0.#} % from {request.CarrierHz:0} Hz.");

            if (r.Dropouts > 0)
                notes.Add($"{r.Dropouts} dropout{(r.Dropouts == 1 ? "" : "s")} on the {name} input, {r.InvalidSeconds:0.##} s in all, left out of the figures.");
        }

        return notes.Count == 0 ? null : string.Join(" ", notes);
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

    private void AddWarning(string note)
    {
        lock (_stateLock)
        {
            _warning = ResponseCaptureSupport.JoinWarnings(_warning, note);
            NoteChangeLocked();
        }
    }
}
