using System.Diagnostics;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>Everything a save of the run on hand needs, read under one lock.</summary>
public sealed record MonitorRunRecord(
    MonitorRequest Request,
    IReadOnlyList<MonitorPoint> Points,
    double GeneratorAmpDbv,
    double? InputRangeDbv,
    int RangeSteps,
    int DiscardedReadings,
    string? Warning);

/// <summary>
/// Watches a DUT over time: one tone held on (or none), and a reading every interval of the FFT
/// screen's own figures — level, frequency, THD, THD+N, SNR, H2, H3, noise density — on both inputs,
/// for as long as the run is set to last or until it is stopped. A valve amplifier warming up, a
/// bias drifting, a thermal effect: each is a curve against time.
///
/// <para><b>The stimulus is held, never re-solved.</b> The point is to keep the input constant and
/// watch the output move, so there is no level mode: a level probe chasing the DUT's output would
/// take out exactly the drift being measured. The generator stays on between readings, the DUT
/// warming up under signal as it will be used.</para>
///
/// <para><b>The input range is probed once and held</b> (step-down suppressed, step-up left as the
/// clip backstop), because the noise floor and with it every noise figure moves with the range: a
/// range walking down as a DUT settles would put a step into the curve that is the analyzer's. A
/// step-up mid-run is kept, marked on that reading and counted, and the reading retaken.</para>
///
/// <para><b>Readings are on a clock, not back to back</b>: each starts at the next multiple of the
/// interval from the start, so the time axis is the wall clock a reader set the interval in, and a
/// reading that ran long simply makes the next one start on the following tick. A reading is the
/// same checked capture every stepped runner takes — retaken once across a stream break, kept and
/// marked when the retake breaks too — which is possible here and not on pot tracking, the DUT
/// staying where it is for the second it takes.</para>
///
/// <para>Like pot tracking it long-polls rather than streaming a frame, and the poll sends only the
/// readings the client has not seen.</para>
/// </summary>
public sealed class MonitorRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    ILogger<MonitorRunner> logger) : IMeasurementRun
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    private CancellationTokenSource? _cts;
    private Task? _runTask;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private string? _error;
    private string? _warning;
    private MonitorRequest? _lastRequest;
    private List<MonitorPoint> _points = [];
    private double _generatorAmpDbv;
    private double? _inputRangeDbv;
    private double _elapsedS;
    private int _rangeSteps;
    private int _discarded;
    private long _generation;

    private long _changeStamp;
    private TaskCompletionSource _changed = NewChangeSignal();

    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    private static TaskCompletionSource NewChangeSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>Every phase in which the device is busy on this measurement's behalf.</summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Sweeping;

    public MonitorRequest? LastRequest
    {
        get { lock (_stateLock) return _lastRequest; }
    }

    public MonitorStatus Status
    {
        get { lock (_stateLock) return StatusLocked(0); }
    }

    private MonitorStatus StatusLocked(int since)
    {
        var request = _lastRequest;
        int first = Math.Clamp(since, 0, _points.Count);
        return new MonitorStatus(
            Running, _phase, _error, _warning,
            request?.Stimulus ?? MonitorStimulus.Tone,
            request?.PlaysTone == true ? request.Tone.FrequencyHz : 0.0,
            request?.EffectiveSampleRateHz ?? 0.0,
            request?.FftSize ?? 0,
            request?.IntervalS ?? 0.0,
            request?.DurationS ?? 0.0,
            _generatorAmpDbv,
            _inputRangeDbv,
            _elapsedS,
            _points.Count,
            first,
            _generation,
            first == 0 ? [.. _points] : _points.GetRange(first, _points.Count - first),
            _rangeSteps,
            _discarded);
    }

    /// <summary>The run on hand, for a save; null when there is nothing measured.</summary>
    public MonitorRunRecord? RunRecord
    {
        get
        {
            lock (_stateLock)
            {
                if (_lastRequest is not { } request || _points.Count == 0)
                    return null;
                return new MonitorRunRecord(request, [.. _points], _generatorAmpDbv, _inputRangeDbv, _rangeSteps, _discarded, _warning);
            }
        }
    }

    /// <summary>The change stamp and the status as of it, with only the readings from <paramref name="since"/> on.</summary>
    public MonitorPollResponse Read(int since)
    {
        lock (_stateLock)
            return new MonitorPollResponse(_changeStamp, StatusLocked(since));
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
    public async Task<MonitorStarted> StartAsync(MonitorRequest request, CancellationToken ct)
    {
        request = (request with { AvailableSampleRatesHz = session.SweepSampleRatesHz, MaxGeneratorDbv = session.MaxGeneratorDbv }).ResolveFixedAnalysis();
        request.Validate();

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        session.RequireSupportedSampleRate(request.EffectiveSampleRateHz);
        if (request.PlaysTone)
            session.RequirePlayableStimulusRate(request.EffectiveSampleRateHz);

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A monitor run is already going.");

            lock (_stateLock)
            {
                _phase = FrequencyResponsePhase.DeterminingRange;
                _error = null;
                _warning = null;
                _lastRequest = request;
                _points = [];
                _generatorAmpDbv = request.PlaysTone ? request.LevelDbv : 0.0;
                _inputRangeDbv = null;
                _elapsedS = 0.0;
                _rangeSteps = 0;
                _discarded = 0;
                _generation++;
                NoteChangeLocked();
            }

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, cts.Token), CancellationToken.None);

            return new MonitorStarted(request.EffectiveSampleRateHz, request.FftSize, request.IntervalS, request.DurationS, request.ReadingSeconds);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Stops the run and waits for it to unwind. What was read is kept: a stop is how an open-ended run ends.</summary>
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
    public MonitorStatus Clear()
    {
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Stop the monitor before clearing it.");
            ResetLiveStateLocked(keepRequest: true);
            NoteChangeLocked();
            return StatusLocked(0);
        }
    }

    /// <summary>Points the runner at the measurement now on screen — <see cref="ThdSweepRunner.SwitchOwner"/>'s rules unchanged.</summary>
    public MonitorStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return StatusLocked(0);

            var current = _points.Count == 0
                ? null
                : new ParkedRun(_phase, _error, _warning, _lastRequest, _points, _generatorAmpDbv, _inputRangeDbv, _elapsedS, _rangeSteps, _discarded);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return StatusLocked(0);

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _error = parked.Error;
                _warning = parked.Warning;
                _lastRequest = parked.LastRequest;
                _points = parked.Points;
                _generatorAmpDbv = parked.GeneratorAmpDbv;
                _inputRangeDbv = parked.InputRangeDbv;
                _elapsedS = parked.ElapsedS;
                _rangeSteps = parked.RangeSteps;
                _discarded = parked.Discarded;
                _generation++;
            }
            else if (outcome.Cleared)
            {
                ResetLiveStateLocked(keepRequest: false);
            }

            NoteChangeLocked();
            return StatusLocked(0);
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
        _points = [];
        _generatorAmpDbv = 0.0;
        _inputRangeDbv = null;
        _elapsedS = 0.0;
        _rangeSteps = 0;
        _discarded = 0;
        _generation++;
        if (!keepRequest)
            _lastRequest = null;
    }

    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, string? Error, string? Warning, MonitorRequest? LastRequest, List<MonitorPoint> Points,
        double GeneratorAmpDbv, double? InputRangeDbv, double ElapsedS, int RangeSteps, int Discarded);

    private async Task RunAsync(MonitorRequest request, CancellationToken ct)
    {
        var engine = new SteppedPointEngine(
            session, pipeline, logger, "monitor", request.EffectiveSampleRateHz, request.AverageCount,
            SetPhase, static (_, _, _) => { }, static _ => { });

        double toneHz = request.PlaysTone ? request.Tone.FrequencyHz : 1000.0;
        var stimulus = request.PlaysTone
            ? SteppedCaptureSupport.ToneConfig(toneHz, request.LevelDbv, request.GenerateLeft, request.GenerateRight)
            : GeneratorConfig.Off;
        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;
        using var awake = SleepInhibitor.Hold("a monitor run", logger);

        try
        {
            logger.LogInformation(
                "Monitor starting: {Stimulus}, every {IntervalS:0.#} s for {Duration}, {SampleRateHz:0} Hz, {FftSize} points x {Averages}",
                request.PlaysTone ? $"{toneHz:0.##} Hz at {request.LevelDbv:0.##} dBV" : "generator off",
                request.IntervalS, request.DurationS > 0 ? $"{request.DurationS:0} s" : "until stopped",
                request.EffectiveSampleRateHz, request.FftSize, request.AverageCount);

            await engine.BeginAsync(
                SteppedCaptureSupport.BuildSteppedOptions(
                    pipeline.Options, request.FftSize, WindowType.Hann, request.AverageCount, toneHz, request.EffectiveSampleRateHz),
                ct);

            var timeout = engine.CaptureTimeout(request.FftSize);

            // The range, probed at what the run will play, then held.
            if (engine.OwnsInputRange)
            {
                await SteppedCaptureSupport.ProbeInputRangeAsync(
                    session, pipeline, stimulus, toneHz, request.PlaysTone ? request.LevelDbv : -60.0, request.FftSize, timeout, logger, ct);
            }

            engine.SuppressStepDown();
            double heldRangeDbv = session.InputRangeDbv;
            lock (_stateLock)
            {
                _inputRangeDbv = heldRangeDbv;
                NoteChangeLocked();
            }

            // The stimulus on for the whole run, and the first record behind its own settle discard.
            await session.ConfigureGeneratorAsync(stimulus, ct).ConfigureAwait(false);

            SetPhase(FrequencyResponsePhase.Sweeping);
            var clock = Stopwatch.StartNew();
            bool first = true;
            long tick = 0;

            while (true)
            {
                ct.ThrowIfCancellationRequested();
                double dueS = tick * request.IntervalS;
                if (request.DurationS > 0.0 && dueS > request.DurationS + 1e-9)
                    break;

                double waitS = dueS - clock.Elapsed.TotalSeconds;
                if (waitS > 0)
                    await Task.Delay(TimeSpan.FromSeconds(waitS), ct).ConfigureAwait(false);

                double atS = clock.Elapsed.TotalSeconds;
                var (point, newRange) = await ReadAsync(request, toneHz, heldRangeDbv, first, timeout, atS, ct);
                first = false;

                if (Math.Abs(newRange - heldRangeDbv) > SteppedCaptureSupport.RangeEpsilonDb)
                {
                    heldRangeDbv = newRange;
                    lock (_stateLock)
                    {
                        _rangeSteps++;
                        _inputRangeDbv = newRange;
                    }
                    AddWarning(
                        $"The input range stepped up to {newRange:0.#} dBV during the run; the noise figures after that reading are on the wider range and read higher for it.");
                }

                bool full;
                lock (_stateLock)
                {
                    _points.Add(point);
                    _elapsedS = atS;
                    full = _points.Count >= MonitorRequest.MaxPoints;
                    NoteChangeLocked();
                }

                if (full)
                {
                    AddWarning($"The run ended itself at {MonitorRequest.MaxPoints} readings, the most one measurement keeps.");
                    break;
                }

                // The next tick after now: a reading that ran long skips the ticks it overran rather
                // than taking them back to back.
                tick = Math.Max(tick + 1, (long)Math.Ceiling(clock.Elapsed.TotalSeconds / request.IntervalS));
            }

            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            lock (_stateLock)
                terminalPhase = _points.Count > 0 ? FrequencyResponsePhase.Finished : FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Monitor failed");
            terminalError = ex.Message;
        }
        finally
        {
            await engine.EndAsync();

            if (request.PlaysTone && session.OutputClippedDuringAcquisition)
                AddWarning(SteppedCaptureSupport.GeneratorClippedNote);

            lock (_stateLock)
            {
                logger.LogInformation(
                    "Monitor ended {Phase}: {Readings} readings over {ElapsedS:0} s, {RangeSteps} range steps, {Discarded} retaken",
                    terminalPhase, _points.Count, _elapsedS, _rangeSteps, _discarded);
            }

            SetPhase(terminalPhase, terminalError);
        }
    }

    /// <summary>
    /// One reading: a fresh averaged record, retaken once across a stream break or a range step and
    /// marked when the retake breaks as well. Answers the range it was taken on.
    /// </summary>
    private async Task<(MonitorPoint Point, double RangeDbv)> ReadAsync(
        MonitorRequest request, double toneHz, double heldRangeDbv, bool first, TimeSpan timeout, double atS, CancellationToken ct)
    {
        bool suspect = false;
        for (int attempt = 0; attempt < 2; attempt++)
        {
            double before = session.InputRangeDbv;
            bool broke;
            if (first && attempt == 0)
            {
                // The generator was just configured: its own settle discard is pending, and a flush
                // here would cancel it.
                await SteppedCaptureSupport.WaitForCaptureAsync(pipeline, timeout, ct);
                broke = false;
            }
            else
            {
                broke = await ResponseCaptureSupport.FlushAndCaptureAsync(
                    session, pipeline, () => SteppedCaptureSupport.WaitForCaptureAsync(pipeline, timeout, ct));
            }

            double after = session.InputRangeDbv;
            bool stepped = Math.Abs(after - before) > SteppedCaptureSupport.RangeEpsilonDb
                || Math.Abs(after - heldRangeDbv) > SteppedCaptureSupport.RangeEpsilonDb;

            if (!broke && !stepped)
                return (PointOf(pipeline.LatestSnapshots(), request, toneHz, atS, after, suspect: false), after);

            lock (_stateLock)
            {
                _discarded++;
                NoteChangeLocked();
            }

            suspect = true;
            heldRangeDbv = after;
        }

        return (PointOf(pipeline.LatestSnapshots(), request, toneHz, atS, session.InputRangeDbv, suspect), session.InputRangeDbv);
    }

    /// <summary>One reading from a capture's snapshots: both inputs, the FFT screen's own figures.</summary>
    internal static MonitorPoint PointOf(SpectrumSnapshot[] snapshots, MonitorRequest request, double toneHz, double atS, double rangeDbv, bool suspect) =>
        new(atS,
            ChannelOf(snapshots.FirstOrDefault(s => s.Channel == StreamChannel.Left), request),
            ChannelOf(snapshots.FirstOrDefault(s => s.Channel == StreamChannel.Right), request),
            rangeDbv,
            suspect);

    internal static MonitorChannelReading? ChannelOf(SpectrumSnapshot? snapshot, MonitorRequest request)
    {
        if (snapshot is null)
            return null;

        static double? Finite(double value) => double.IsFinite(value) ? value : null;
        double? noise = snapshot.Noise is { } n ? Finite(n.NoiseDensityDbvPerRootHz) : null;

        if (!request.PlaysTone)
        {
            // No tone: the level is the band's RMS, which is what a hum or a noise floor settling is.
            return new MonitorChannelReading(
                snapshot.Noise is { } band ? Finite(band.BandRmsDbv) : null, null, null, null, null, null, null, noise);
        }

        if (snapshot.Meters is not { } meters)
            return new MonitorChannelReading(null, null, null, null, null, null, null, noise);

        double? Dbc(int order) => meters.Harmonics.FirstOrDefault(h => h.Order == order) is { Order: var o } h && o == order ? Finite(h.Dbc) : null;

        return new MonitorChannelReading(
            Finite(meters.FundamentalDbv),
            Finite(meters.FundamentalFreqHz),
            Finite(meters.ThdPercent),
            Finite(meters.ThdNPercent),
            Finite(meters.SnrDb),
            Dbc(2),
            Dbc(3),
            noise);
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
