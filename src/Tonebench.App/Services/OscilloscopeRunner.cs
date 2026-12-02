using System.Diagnostics;
using System.Globalization;
using Microsoft.Extensions.Logging;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// Runs the oscilloscope: takes the session, points the capture engine at the stream, and keeps
/// whatever it catches.
///
/// <para><b>It is a runner, and not a live screen like the FFT.</b> The FFT screen has none because
/// its result <i>is</i> the live display and its configuration is snapshotted off the device. A
/// scope's result is a record — with a trigger, bounds and readings — so a run has a beginning and
/// an end. It owns the session, the pipeline options and the input range while armed, so
/// <see cref="Endpoints.MeasurementRunGuard"/> must refuse other starts over it; and <b>Save reads
/// the server</b>, so the record has to be parked per measurement here rather than in the browser,
/// or two scope measurements sharing this one runner would save each other's waveform.</para>
///
/// <para>The polling loop is deliberately cheap and deliberately not an event: the engine commits
/// records on the device's own consumer thread, which must not be made to run a broadcast or a
/// save. <see cref="ScopeTriggerEngine.TakeRecord"/> hands each one over exactly once, so a poll
/// that misses a tick cannot draw the same capture twice and count it as two.</para>
/// </summary>
public sealed class OscilloscopeRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    ScopeTriggerEngine engine,
    ILogger<OscilloscopeRunner> logger) : IMeasurementRun
{
    /// <summary>How often the run looks for a committed record. Fast enough to feel live, idle enough to cost nothing.</summary>
    private const int PollMs = 10;

    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    /// <summary>
    /// The records of the measurements switched away from — see <see cref="SwitchOwner"/>. Four,
    /// the bound every other parking runner uses, and here it is also a memory budget: a one-second
    /// stereo record at 192 kS/s is about 4 MB as doubles.
    /// </summary>
    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    private CancellationTokenSource? _cts;
    private Task? _task;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private string? _error;
    private double _sampleRateHz;
    private int _recordFrames;
    private int _preTriggerFrames;
    private int _recordsTaken;

    /// <summary>
    /// The engine's commit count, mirrored here so <see cref="Status"/> never reads the engine —
    /// see the comment at that call site for why that is correctness rather than style. Zeroed
    /// wherever <see cref="_recordsTaken"/> is, and parked beside it.
    /// </summary>
    private long _recordsCommitted;
    private ScopeRecord? _record;
    private OscilloscopeRequest? _lastRequest;

    /// <summary>
    /// Counts every change a waiting client should hear about, and <b>never restarts</b>.
    ///
    /// <para>What a client hands back to say "tell me when there is something newer than this".
    /// <see cref="_recordsTaken"/> cannot be that key: it goes back to zero on a start, a clear and
    /// an owner switch, so "newer than 12" would be false for the first twelve records of the next
    /// run. Bumped by <see cref="NoteChangeLocked"/>, under <see cref="_stateLock"/>.</para>
    /// </summary>
    private long _changeStamp;

    /// <summary>
    /// Which record <see cref="_record"/> is, on the same never-restarting count: the value
    /// <see cref="_changeStamp"/> had when it was last replaced. A client that already holds this
    /// one is not sent it again when only the status moved.
    /// </summary>
    private long _recordStamp;

    /// <summary>
    /// Completed, and replaced, on every change — what <see cref="WaitForChangeAsync"/> parks on.
    ///
    /// <para><see cref="TaskCreationOptions.RunContinuationsAsynchronously"/>, so completing it
    /// under <see cref="_stateLock"/> runs nothing there: a waiter resumes on the pool, never on
    /// the thread that published the record.</para>
    /// </summary>
    private TaskCompletionSource _changed = NewChangeSignal();

    /// <summary>
    /// When the run last took a record a trigger actually caught, as a <see cref="Stopwatch"/>
    /// timestamp — 0 for "not in this run". See <see cref="OscilloscopeStatus.MsSinceTrigger"/>.
    /// </summary>
    private long _lastTriggerTicks;

    /// <summary>The display path of <see cref="_displayOf"/>, kept so a second fetch of one record does not redo it.</summary>
    private ScopeRecord? _display;
    private ScopeRecord? _displayOf;
    private readonly object _displayLock = new();

    private static TaskCompletionSource NewChangeSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>
    /// Says that something a waiting client would want to hear about has changed. Call it under
    /// <see cref="_stateLock"/>, after the change.
    /// </summary>
    /// <param name="recordReplaced">Whether <see cref="_record"/> is now a different record (or none).</param>
    private void NoteChangeLocked(bool recordReplaced)
    {
        _changeStamp++;
        if (recordReplaced)
            _recordStamp = _changeStamp;

        // Null on an instance built without its initializers, which is how the phase-coverage test
        // builds one; nothing can be waiting on a signal that was never created.
        var done = _changed;
        _changed = NewChangeSignal();
        done?.TrySetResult();
    }

    /// <summary>
    /// The state a fetch answers from, read together: the stamps, the status and the record are of
    /// one moment, so a client is never handed record N beside the counters of record N+1.
    /// </summary>
    /// <param name="Stamp">What to hand back as "newer than this".</param>
    /// <param name="RecordStamp">Which record <paramref name="Record"/> is, or null while a Roll run is going — every window is a new one there.</param>
    public readonly record struct Snapshot(long Stamp, long? RecordStamp, OscilloscopeStatus Status, ScopeRecord? Record);

    /// <param name="withRecord">
    /// False to leave the record out — which in Roll is the difference between arithmetic and
    /// building a window, and is what the "nothing changed" answer must ask for.
    /// </param>
    public Snapshot Read(bool withRecord)
    {
        bool rolling;
        Snapshot snapshot;
        lock (_stateLock)
        {
            rolling = _mode == ScopeRunMode.Roll && Running;
            snapshot = new Snapshot(_changeStamp, rolling ? null : _recordStamp, Status, withRecord && !rolling ? _record : null);
        }

        // Outside the lock, for the reason the Record getter gives: in Roll this is a copy of the
        // whole window.
        return withRecord && rolling ? snapshot with { Record = Record } : snapshot;
    }

    /// <summary>
    /// Completes when there is something newer than what the caller holds, or after
    /// <paramref name="wait"/>. True for the first, false for a timeout.
    ///
    /// <para><b>This is what the screen's update rate rests on.</b> The browser used to ask for the
    /// status every 120 ms and fetch a record whenever its counter had moved — two round trips, at
    /// most eight times a second, for an engine that commits forty-seven. One request that is held
    /// until a record is published answers in the same millisecond the record exists, and a client
    /// that sends the next one when the last has been drawn is paced by its own drawing rather
    /// than by a timer.</para>
    ///
    /// <para><b>Roll has no event and must not be given one</b>: its window is built when it is
    /// asked for and never on a schedule. What moves there is a counter that is pure arithmetic on
    /// the buffer's clock, so the wait looks at it every few milliseconds instead — which costs a
    /// comparison, where a signal per roll step would be a timer on the acquisition's behalf.</para>
    /// </summary>
    /// <param name="afterStamp">The <see cref="Snapshot.Stamp"/> the caller last saw.</param>
    /// <param name="afterTaken">And the <see cref="OscilloscopeStatus.RecordsTaken"/> beside it, which is the only thing that moves in Roll.</param>
    public async Task<bool> WaitForChangeAsync(long afterStamp, int afterTaken, TimeSpan wait, CancellationToken ct)
    {
        long deadline = Stopwatch.GetTimestamp() + (long)(wait.TotalSeconds * Stopwatch.Frequency);

        while (true)
        {
            Task signal;
            bool rolling;
            lock (_stateLock)
            {
                if (_changeStamp != afterStamp)
                    return true;

                signal = _changed.Task;
                rolling = _mode == ScopeRunMode.Roll && Running;
            }

            if (rolling && engine.RollWindowsElapsed != afterTaken)
                return true;

            double remainingMs = (deadline - Stopwatch.GetTimestamp()) * 1000.0 / Stopwatch.Frequency;
            if (remainingMs <= 0.0)
                return false;

            // Task.WhenAny rather than WaitAsync(timeout): a timeout is the ordinary outcome here,
            // several times a second on an idle scope, and it must not be an exception.
            var pause = Task.Delay(TimeSpan.FromMilliseconds(rolling ? Math.Min(remainingMs, RollWaitStepMs) : remainingMs), ct);
            await Task.WhenAny(signal, pause).ConfigureAwait(false);
            ct.ThrowIfCancellationRequested();
        }
    }

    /// <summary>How often a parked wait looks at the Roll counter. Well under the 50 ms roll step, so a new window is noticed promptly.</summary>
    private const double RollWaitStepMs = 10.0;

    /// <summary>
    /// The record as the screen sees it — <see cref="ScopeSignalPath.Apply"/> — computed once per
    /// record rather than once per fetch.
    ///
    /// <para>The display path allocates a copy of the whole record per channel, which at a
    /// one-second record at 192 kS/s is 1.5 MB each, on the large-object heap, and it used to be
    /// paid by every request: the window, the overview behind a zoom, and every cursor drag and
    /// zoom gesture on a record that had not changed. One entry, keyed on the record itself, is
    /// all the cache this needs — a fetch is always of the record on hand.</para>
    ///
    /// <para>Not kept for a Roll window, which is a new object on every read: caching it would
    /// only hold the previous window's megabytes alive for one fetch longer.</para>
    /// </summary>
    public ScopeRecord DisplayOf(ScopeRecord raw)
    {
        if (raw.Rolled)
            return ScopeSignalPath.Apply(raw);

        lock (_displayLock)
        {
            if (!ReferenceEquals(_displayOf, raw) || _display is null)
            {
                _display = ScopeSignalPath.Apply(raw);
                _displayOf = raw;
            }

            return _display;
        }
    }

    /// <summary>
    /// The mode the run loop reads, rather than the one the start request carried.
    ///
    /// <para><see cref="Retune"/> can change it under a running loop -- Normal to Single is an
    /// ordinary thing to do mid-capture -- and a loop reading its own captured argument would go on
    /// obeying the mode the user has just moved away from.</para>
    /// </summary>
    private ScopeRunMode _mode;

    /// <summary>
    /// What is done with each record after the first — null under
    /// <see cref="RecordAccumulation.Normal"/>, which is the ordinary case and costs nothing.
    ///
    /// <para><b>In the runner rather than in the engine</b>, and that is where it belongs: the
    /// engine's job is to decide <i>which samples</i> are a record, and this one's is what to do
    /// with the records once they exist. Keeping them apart is what lets the trigger stay a state
    /// machine over the stream while this stays arithmetic over equal-length arrays.</para>
    /// </summary>
    private RecordAccumulator? _accumulator;

    /// <summary>
    /// Puts every record of an accumulation on one fractional sample grid — see
    /// <see cref="RecordAligner"/> for why an average needs that and what it costs without it.
    ///
    /// <para>Always present rather than null under <see cref="RecordAccumulation.Normal"/>, because
    /// it is a no-op there: nothing asks it to align anything, and the first record of any
    /// accumulation is handed back untouched either way.</para>
    /// </summary>
    private readonly RecordAligner _aligner = new();

    /// <summary>
    /// The lowest <see cref="ScopeRecord.SettingsGeneration"/> the accumulator takes. Raised by a
    /// retune that starts the accumulation again, so a record the engine caught under the settings
    /// just replaced — it keeps using them until the next block — is shown but not folded into the
    /// new average. Under <see cref="_stateLock"/>.
    /// </summary>
    private long _foldFromGeneration;

    /// <summary>
    /// Everything that decides which point on the waveform a record's position i is, as last sent
    /// to the engine — what <see cref="Retune"/> compares to know the accumulation must start again.
    /// </summary>
    private TriggerPlacement _triggerPlacement;

    /// <remarks>
    /// The stimulus period is deliberately not in it: a retune carries no generator, so its spec
    /// always says 0 where the arm's said the real figure, and comparing the two would restart the
    /// accumulation on the first retune of every run. A stimulus trigger cannot be retuned onto in
    /// any case -- the request is refused without a generator to take the period from.
    /// </remarks>
    private readonly record struct TriggerPlacement(TriggerSpec Trigger, int TriggerChannel, ScopeTriggerReject Reject);

    /// <summary>
    /// Armed or capturing. A pure function of the phase field and nothing else — the mechanical
    /// coverage test builds an uninitialized runner and sets that field by reflection, so anything
    /// here that touched another field (or took a lock) would throw rather than answer.
    /// </summary>
    public bool Running =>
        _phase is FrequencyResponsePhase.WaitingForTrigger or FrequencyResponsePhase.Measuring;

    /// <summary>The request this run was started with, for the save path to record what produced the waveform.</summary>
    public OscilloscopeRequest? LastRequest
    {
        get { lock (_stateLock) return _lastRequest; }
    }

    /// <summary>
    /// The record on hand, or null. Kept after the run so it can still be saved.
    ///
    /// <para><b>In Roll it is built here and now</b>, from the newest window the buffer holds — see
    /// <c>ScopeTriggerEngine.NewestWindow</c> for why a rolling display is served on demand rather
    /// than committed on a schedule. The cost is a copy of the record per read, so this is read
    /// once per fetch and <see cref="Status"/> deliberately does not read it at all. A run that has
    /// <i>stopped</i> rolling keeps whatever was last built, so the trace on screen does not vanish
    /// when the run ends.</para>
    /// </summary>
    public ScopeRecord? Record
    {
        get
        {
            lock (_stateLock)
            {
                if (_mode != ScopeRunMode.Roll || !Running)
                    return _record;
            }

            // Outside the lock: the copy is megabytes at a long record, and nothing else here may
            // wait on it. A null answer means the window is not whole yet, which keeps the last
            // one on hand rather than blanking the screen between the two.
            var window = engine.NewestWindow();
            if (window is null)
                return _record;

            lock (_stateLock)
            {
                _record = window;
                return window;
            }
        }
    }

    public OscilloscopeStatus Status
    {
        get
        {
            lock (_stateLock)
            {
                var record = _record;
                var span = record?.Span;

                // Roll answers from arithmetic rather than from a record, because building one
                // costs a copy of the whole window and the status is polled several times a
                // second. The counter is what a client watches to know there is a newer window;
                // the span is the record's by construction -- it ends at "now".
                if (_mode == ScopeRunMode.Roll && Running)
                {
                    bool ready = engine.RollWindowReady;
                    double recordSeconds = _sampleRateHz > 0.0 ? _recordFrames / _sampleRateHz : 0.0;

                    return new OscilloscopeStatus(
                        _phase,
                        _error,
                        _sampleRateHz,
                        _recordFrames,
                        _preTriggerFrames,
                        (int)Math.Min(int.MaxValue, engine.RollWindowsElapsed),
                        HasRecord: ready || record is not null,
                        Spliced: false,
                        Forced: false,
                        TriggerOffsetS: ready ? recordSeconds : null,
                        RecordFromS: ready ? -recordSeconds : null,
                        RecordToS: ready ? 0.0 : null,
                        Rolled: true,
                        // Refused with Roll by Validate, so there is nothing to report.
                        Accumulation: nameof(RecordAccumulation.Normal),
                        AveragesTaken: ready ? 1 : 0,
                        AverageCount: 1,
                        // Named rather than defaulted: Roll never reaches FillIfReady, so it
                        // commits nothing -- and the counter beside this one is roll steps rather
                        // than records, so the pair would not be two readings of one quantity.
                        RecordsCommitted: 0,
                        EngineState: engine.State.ToString(),
                        PreTriggerReady: false);
                }

                return new OscilloscopeStatus(
                    _phase,
                    _error,
                    _sampleRateHz,
                    _recordFrames,
                    _preTriggerFrames,
                    _recordsTaken,
                    HasRecord: record is not null,
                    Spliced: record?.Spliced ?? false,
                    Forced: record?.Forced ?? false,
                    TriggerOffsetS: record?.TriggerOffsetS,
                    RecordFromS: span?.FromS,
                    RecordToS: span?.ToS,
                    Rolled: record?.Rolled ?? false,
                    Accumulation: (_accumulator?.Mode ?? RecordAccumulation.Normal).ToString(),
                    AveragesTaken: record?.AveragesTaken ?? 0,
                    AverageCount: _accumulator?.Count ?? 1,
                    // The mirrored field, never engine.RecordsCommitted. The engine goes on holding
                    // the last run's figure after that run ends, so reading it here would report it
                    // beside a collected count of 0 the moment SwitchOwner moves to a measurement
                    // that has never run -- a fabricated gap, on the one readout whose whole
                    // subject is being honest about gaps. Mirroring makes it park, clear and reset
                    // with everything it has to agree with.
                    RecordsCommitted: (int)Math.Min(int.MaxValue, _recordsCommitted),
                    // What the engine is doing, as a bench instrument's trigger-status corner
                    // reads it. Facts rather than a word: which state the machine is in and
                    // whether the pre-trigger is filled. Which of the six names that comes to is
                    // the client's to decide -- see scope/triggerState.ts -- because it also
                    // needs the run mode and whether the last record was forced, and both of
                    // those are already on this record.
                    EngineState: engine.State.ToString(),
                    PreTriggerReady: engine.PreTriggerReady,
                    // Only while running: a stopped scope is not "triggered 4 minutes ago", it is
                    // stopped, and the badge says Stop from the phase alone.
                    MsSinceTrigger: Running && _lastTriggerTicks != 0
                        ? Stopwatch.GetElapsedTime(_lastTriggerTicks).TotalMilliseconds
                        : null);
            }
        }
    }

    public async Task<OscilloscopeStarted> StartAsync(OscilloscopeRequest request, CancellationToken ct)
    {
        request.Validate(session.ProjectFilePath);

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        // Synchronously with the caller, so a rate this analyzer does not have is a 409 on this
        // request rather than an exception on the task about to be spawned. After the Connected
        // check, because Capabilities is only valid once the device has connected.
        session.RequireSupportedSampleRate(request.SampleRateHz);

        int recordFrames = request.RecordFramesAt(request.SampleRateHz);
        int preTriggerFrames = request.PreTriggerFramesAt(request.SampleRateHz);

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("An oscilloscope measurement is already running.");

            lock (_stateLock)
            {
                _phase = request.Mode == ScopeRunMode.Roll
                    ? FrequencyResponsePhase.Measuring
                    : FrequencyResponsePhase.WaitingForTrigger;
                _error = null;
                _sampleRateHz = request.SampleRateHz;
                _recordFrames = recordFrames;
                _preTriggerFrames = preTriggerFrames;
                _recordsTaken = 0;
                _recordsCommitted = 0;
                _record = null;
                _lastRequest = request;
                _mode = request.Mode;
                _lastTriggerTicks = 0;
                NoteChangeLocked(recordReplaced: true);
            }

            _cts = new CancellationTokenSource();
            _task = Task.Run(() => RunAsync(request, recordFrames, preTriggerFrames, _cts.Token), CancellationToken.None);
        }
        finally
        {
            _gate.Release();
        }

        return new OscilloscopeStarted(request.SampleRateHz, recordFrames, preTriggerFrames);
    }

    /// <summary>
    /// Applies new settings to the capture already running, without stopping it.
    ///
    /// <para><b>A scope's controls take effect as they are turned.</b> Dragging the trigger line
    /// <i>is</i> how a level is set, so a level that needed a stop and a start would be a level
    /// nobody could find -- and once one control works that way, every control has to. That is the
    /// whole of why this exists beside <see cref="StartAsync"/>: a <c>/start</c> is refused by
    /// <see cref="Endpoints.MeasurementRunGuard"/> while this runner holds the session, which is
    /// right, and a retune is not a start.</para>
    ///
    /// <para><b>The sample rate is refused by name</b>, and it is the only one. Changing it
    /// re-clocks the analyzer -- on a QA403 that is 15 to 30 seconds of settling, and on a sound
    /// card a re-opened stream -- so it cannot be done to a capture in flight at all. Refusing it
    /// here, rather than silently keeping the old rate, is what lets the screen answer the refusal
    /// by restarting the run instead of showing the user an error they did not cause.</para>
    ///
    /// <para><b>The generator is deliberately not part of this.</b> It is not on the request that
    /// reaches here -- the endpoint refuses one -- because reconfiguring it books a stimulus-latency
    /// and capture-delay discard at <c>ConfigureGeneratorCoreAsync</c>, and a drag of the trigger
    /// line that threw away a record per pointer move would be worse than no live retune at all.
    /// The generator keeps its own apply path when the scope screen grows one.</para>
    /// </summary>
    public OscilloscopeStatus Retune(OscilloscopeRequest request)
    {
        request.Validate(session.ProjectFilePath);

        lock (_stateLock)
        {
            if (!Running)
                throw new InvalidOperationException("The oscilloscope is not running, so there is nothing to retune.");

            // Compared rather than taken, because the rate decides the frame counts below and a
            // record sized at one rate and captured at another is a record of neither.
            if (Math.Abs(request.SampleRateHz - _sampleRateHz) > 0.5)
            {
                throw new InvalidOperationException(
                    "The sample rate cannot be changed while a capture is running: it re-clocks the analyzer. "
                        + "Stop the run and start it again.");
            }

            int recordFrames = request.RecordFramesAt(request.SampleRateHz);
            int preTriggerFrames = request.PreTriggerFramesAt(request.SampleRateHz);

            // The engine validates and builds the scanner on this thread and applies both on the
            // stream's, so a trigger it cannot honour is this request's error -- see Retune there.
            var spec = BuildSpec(request, recordFrames, preTriggerFrames, session.ProjectFilePath);
            long generation = engine.Retune(spec);

            // Which channels the pipeline analyses is the ranger's business rather than the
            // capture's: the buffer is fed whole blocks either way. It still has to follow, or
            // MaybeStepInputRangeAsync goes on ranging on a channel the user has stopped reading.
            pipeline.Options = pipeline.Options with
            {
                ProcessLeft = request.ProcessLeft,
                ProcessRight = request.ProcessRight,
            };

            // Anything that changes what is being combined starts the accumulation again rather
            // than mixing two measurements into one trace. The record length is in the list for
            // the same reason the accumulator checks the shape itself: position i of a 20 ms
            // record is not position i of a 50 ms one.
            //
            // **And so is the trigger, all of it.** Position i of a record is measured from the
            // trigger, so a level, a slope, a source or a coupling that moves is a different point
            // on the waveform at every position -- and it was not in this list. An Average smeared
            // the two together until the old records aged out of its ring; an Envelope never
            // forgets, so a trigger line dragged across the waveform left the band permanently as
            // wide as the drag. The browser already throws its persistence away on exactly this
            // change (scopeCaptureSignature), and for exactly this reason.
            var triggerKey = new TriggerPlacement(spec.Trigger, spec.TriggerChannel, spec.Reject);
            bool accumulationMoved =
                (_accumulator?.Mode ?? RecordAccumulation.Normal) != request.Accumulation
                || (_accumulator is { } current && request.Accumulation != RecordAccumulation.Normal && current.Count != Math.Clamp(request.AverageCount, RecordAccumulator.MinCount, RecordAccumulator.MaxCount))
                || _recordFrames != recordFrames
                || _preTriggerFrames != preTriggerFrames
                || triggerKey != _triggerPlacement;

            if (accumulationMoved)
            {
                _accumulator = request.Accumulation == RecordAccumulation.Normal
                    ? null
                    : new RecordAccumulator(request.Accumulation, request.AverageCount);
                _aligner.Reset();

                // The engine goes on committing under the old settings until the next block, so a
                // record or two caught by them is still on its way here. Those are shown and not
                // folded -- see the loop, and ScopeRecord.SettingsGeneration.
                _foldFromGeneration = generation;
            }

            _triggerPlacement = triggerKey;

            _recordFrames = recordFrames;
            _preTriggerFrames = preTriggerFrames;
            _mode = request.Mode;

            // The running generator is kept: it is what is actually playing, and the save path
            // reads this request to say what produced the waveform.
            _lastRequest = request with { Generator = _lastRequest?.Generator };

            // The status has moved (the accumulation, the frame counts), so a waiting client hears
            // of it now rather than at its next timeout. The record on hand is the same record.
            NoteChangeLocked(recordReplaced: false);

            logger.LogDebug(
                "Oscilloscope retuned: {Mode}, {RecordMs:0.###} ms ({RecordFrames} frames, {PreTriggerFrames} pre-trigger), "
                    + "{Slope} edge at {LevelV:0.######} V, hysteresis {HysteresisV:0.######} V, holdoff {HoldoffMs:0.##} ms, "
                    + "channels L={Left} R={Right}",
                request.Mode, request.RecordSeconds * 1e3, recordFrames, preTriggerFrames,
                request.TriggerSlope, request.TriggerLevelV, request.TriggerHysteresisV,
                request.HoldoffSeconds * 1e3, request.ProcessLeft, request.ProcessRight);

            return Status;
        }
    }

    /// <summary>
    /// Asks the engine for a record now — see <see cref="ScopeTriggerEngine.ForceTrigger"/> for what
    /// that means and when nothing happens.
    ///
    /// <para>Refused only where there is no run to ask: a stopped scope has nothing to force, and
    /// saying so beats a button that silently did nothing. A run that is not <i>waiting</i> — Roll,
    /// or a record already filling — is not an error; the answer simply says the request was not
    /// taken.</para>
    /// </summary>
    public bool ForceTrigger()
    {
        if (!Running)
            throw new InvalidOperationException("The oscilloscope is not running, so there is no trigger to force.");

        return engine.ForceTrigger();
    }

    public async Task CancelAsync()
    {
        var cts = _cts;
        var task = _task;
        if (cts is null || task is null)
            return;

        await cts.CancelAsync().ConfigureAwait(false);
        try
        {
            await task.ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            // Expected.
        }
    }

    /// <summary>
    /// Throws away the record on hand. A deliberate "forget this", so a switch away and back must
    /// not bring it back — which is what <see cref="RunParking{TState}.Switch"/> does with a null
    /// current.
    /// </summary>
    public void Clear()
    {
        if (Running)
            throw new InvalidOperationException("Stop the oscilloscope before clearing it.");

        lock (_stateLock)
        {
            _record = null;
            _recordsTaken = 0;
            _recordsCommitted = 0;
            _phase = FrequencyResponsePhase.Idle;
            _error = null;
            // So the next run starts its average or its envelope from nothing, rather than from a
            // band swept before the user said to forget what was on screen.
            _accumulator = null;
            _aligner.Reset();
            _lastTriggerTicks = 0;
            NoteChangeLocked(recordReplaced: true);
        }
    }

    /// <summary>
    /// Points the runner at the measurement now on screen, following the same six rules as every
    /// other parking runner. The request is parked with the record because the save path reads it
    /// beside the samples: a restored capture that cannot say what produced it is half a result.
    /// </summary>
    public OscilloscopeStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return Status;

            var current = _record is null
                ? null
                : new ParkedRun(_phase, _error, _sampleRateHz, _recordFrames, _preTriggerFrames, _recordsTaken, _recordsCommitted, _record, _lastRequest);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return Status;

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _error = parked.Error;
                _sampleRateHz = parked.SampleRateHz;
                _recordFrames = parked.RecordFrames;
                _preTriggerFrames = parked.PreTriggerFrames;
                _recordsTaken = parked.RecordsTaken;
                _recordsCommitted = parked.RecordsCommitted;
                _record = parked.Record;
                _lastRequest = parked.LastRequest;
            }
            else if (outcome.Cleared)
            {
                ResetLiveState();
            }

            _lastTriggerTicks = 0;
            NoteChangeLocked(recordReplaced: true);
            return Status;
        }
    }

    /// <summary>The measurement the record on hand belongs to, or null.</summary>
    public string? Owner
    {
        get { lock (_stateLock) return _parking.Owner; }
    }

    /// <summary>
    /// Drops everything held for <paramref name="owner"/>, because that measurement has stopped
    /// existing. A run still going is left alone, owner and all — nothing is parked under the live
    /// owner, so there is nothing to drop.
    /// </summary>
    public void ForgetOwner(string owner)
    {
        lock (_stateLock)
        {
            if (Running && _parking.Owner == owner)
                return;

            if (_parking.Forget(owner))
            {
                ResetLiveState();
                NoteChangeLocked(recordReplaced: true);
            }
        }
    }

    /// <summary>Empties the live slot. A little more than <see cref="Clear"/>, so a measurement that has never run reads back nothing.</summary>
    private void ResetLiveState()
    {
        _record = null;
        _lastRequest = null;
        _phase = FrequencyResponsePhase.Idle;
        _error = null;
        _sampleRateHz = 0.0;
        _recordFrames = 0;
        _preTriggerFrames = 0;
        _recordsTaken = 0;
        _recordsCommitted = 0;
        _mode = ScopeRunMode.Single;
        _accumulator = null;
        _aligner.Reset();
    }


    private async Task RunAsync(OscilloscopeRequest request, int recordFrames, int preTriggerFrames, CancellationToken ct)
    {
        var savedOptions = pipeline.Options;
        bool startedAcquisition = false;
        long startedAtTicks = Stopwatch.GetTimestamp();

        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;

        try
        {
            logger.LogInformation(
                "Oscilloscope starting: {Mode}, {RecordMs:0.###} ms ({RecordFrames} frames, {PreTriggerFrames} pre-trigger) "
                    + "at {SampleRateHz:0} Hz, {Kind} trigger, {Slope} at {LevelV:0.####} V{Extra}, "
                    + "hysteresis {HysteresisV:0.####} V, holdoff {HoldoffMs:0.##} ms, channels L={Left} R={Right}",
                request.Mode, request.RecordSeconds * 1e3, recordFrames, preTriggerFrames, request.SampleRateHz,
                request.TriggerKind, request.TriggerSlope, request.TriggerLevelV, DescribeTriggerExtra(request),
                request.TriggerHysteresisV,
                request.HoldoffSeconds * 1e3, request.ProcessLeft, request.ProcessRight);

            // SingleShot for the documented split: DisplayHopFloor stays off a measuring run, and
            // SessionInputRanger suppresses step-down while step-up stays live as the clip backstop.
            // The FFT size is the scope's own small one -- see OscilloscopeRequest.OscilloscopeFftSize
            // for why the pipeline is kept fed rather than switched off -- and it is handed back in
            // the finally, including on a cancelled or refused run.
            pipeline.Options = savedOptions with
            {
                FftSize = OscilloscopeRequest.OscilloscopeFftSize,
                SingleShot = true,
                Averaging = AveragingMode.Off,
                AverageCount = 1,
                ProcessLeft = request.ProcessLeft,
                ProcessRight = request.ProcessRight,
            };

            // One configuration for both calls, read once: the generator write opens the stream
            // and the acquisition start must then find it the one it asks for, or it reopens what
            // the line above has just brought up. The block length is a time here rather than the
            // default count -- see OscilloscopeRequest.BlockFramesFor.
            var streamConfig = OscilloscopeRequest.StreamConfigFor(request.SampleRateHz, session.StreamConfig);

            if (request.Generator is { } generator)
                await session.ConfigureGeneratorAsync(generator, ct, streamConfig, request.GeneratorFilter);

            if (!session.Acquiring)
            {
                await session.StartAcquisitionAsync(streamConfig, ct);
                startedAcquisition = true;
            }

            // The two counters summed, because only their movement across a record is read. They
            // stay two numbers everywhere they are reported, since one combined figure cannot say
            // which half of the chain fell behind — here the question is only "did anything".
            // Only where a stimulus was actually configured: with no generator in the request
            // nothing about what is being measured has changed, and a settle would cost a few
            // hundred milliseconds before the first trace for nothing. See
            // DeviceSessionService.StimulusSettleFrames for what this is and why the scope has to
            // book it for itself.
            long settleFrames = request.Generator is not null ? session.StimulusSettleFrames : 0;

            var armSpec = BuildSpec(request, recordFrames, preTriggerFrames, session.ProjectFilePath, settleFrames);

            lock (_stateLock)
            {
                _accumulator = request.Accumulation == RecordAccumulation.Normal
                    ? null
                    : new RecordAccumulator(request.Accumulation, request.AverageCount);
                _aligner.Reset();
                _foldFromGeneration = 0;
                _triggerPlacement = new TriggerPlacement(armSpec.Trigger, armSpec.TriggerChannel, armSpec.Reject);
            }

            engine.Arm(armSpec, session.DroppedRxChunks + session.DroppedBlocks);

            while (!ct.IsCancellationRequested)
            {
                if (engine.TakeRecord() is { } record)
                {
                    // Read AFTER the take, and mirrored here as well as at the foot of the loop.
                    // Both halves are load-bearing. Here, because a Single run returns from inside
                    // this block and would otherwise never reach the mirror below -- its status
                    // would report nothing committed beside a record it is holding. After the take
                    // rather than before, because the engine runs on the acquisition thread and a
                    // commit landing between the two reads would leave committed below collected,
                    // which is the one ordering this pair must never show.
                    long committedNow = engine.RecordsCommitted;

                    bool single;
                    lock (_stateLock)
                    {
                        _recordsCommitted = committedNow;

                        // Folded before it is published, so what the screen holds is what the mode
                        // asked for -- and a spliced record is left out rather than averaged in:
                        // two non-adjacent pieces of the stream are not the same point on the
                        // waveform as everything already in the accumulator, which is the one
                        // assumption the whole accumulation rests on.
                        //
                        // **A forced record is left out for the same reason, and it was not.** Auto
                        // forces one when nothing crossed the level, placed wherever the timeout
                        // happened to end: its "trigger position" is arithmetic, not an event, so
                        // position i of it is no particular point on the waveform at all. Folded
                        // in, an Auto run on a level the signal does not reach averaged unrelated
                        // phases toward a flat line and widened an envelope to the whole signal --
                        // and went on calling the result Averaged. It is published as it is, flagged
                        // Forced, which is what puts "Untriggered" on the chart.
                        //
                        // And one caught by settings a retune has since replaced: see Retune.
                        if (_accumulator is { } accumulator
                            && !record.Spliced
                            && !record.Forced
                            && record.SettingsGeneration >= _foldFromGeneration)
                        {
                            var (channels, lower) = accumulator.Fold(_aligner.Align(record.Channels, record.TriggerPosition - record.FirstIndex));
                            // The context goes: it is one record's samples beside an average of
                            // many, aligned by a fractional shift the context never had, and the
                            // step between the two would ring exactly as a missing context does.
                            record = record with
                            {
                                Channels = channels,
                                Lower = lower,
                                AveragesTaken = accumulator.Taken,
                                ContextBefore = null,
                                ContextAfter = null,
                            };
                        }

                        _record = record;
                        _recordsTaken++;

                        // A forced record is not a trigger: it is what Auto draws when there was
                        // none, and the badge says so from the record's own flag.
                        if (!record.Forced)
                            _lastTriggerTicks = Stopwatch.GetTimestamp();

                        // Last, with everything a waiting fetch reads already in place.
                        NoteChangeLocked(recordReplaced: true);

                        // The field, not the request: a retune may have moved the mode since.
                        single = _mode == ScopeRunMode.Single;

                        if (record.Spliced)
                        {
                            logger.LogWarning(
                                "Oscilloscope record {Index} spans a dropped chunk or block and is flagged spliced",
                                _recordsTaken);
                        }
                    }

                    if (single)
                    {
                        terminalPhase = FrequencyResponsePhase.Finished;
                        terminalError = null;
                        return;
                    }
                }

                // Mirror the engine's own state so the screen can tell "waiting for a trigger" from
                // "capturing" -- a level nothing reaches is a setting to fix, and a fill that never
                // completes is a fault.
                var engineState = engine.State;

                // Mirrored every iteration rather than only when a record arrives, which is the
                // whole point: a run whose commits are being dropped collects nothing, so a mirror
                // hung off the arrival of a record would never show the gap moving. Read outside
                // _stateLock, beside the state, so Status stays a plain field read.
                long committed = engine.RecordsCommitted;

                lock (_stateLock)
                {
                    _recordsCommitted = committed;
                    _phase = engineState switch
                    {
                        ScopeEngineState.Waiting => FrequencyResponsePhase.WaitingForTrigger,
                        ScopeEngineState.Filling => FrequencyResponsePhase.Measuring,
                        _ => _phase,
                    };
                }

                await Task.Delay(PollMs, ct).ConfigureAwait(false);
            }

            terminalPhase = FrequencyResponsePhase.Cancelled;
            terminalError = null;
        }
        catch (OperationCanceledException)
        {
            terminalPhase = FrequencyResponsePhase.Cancelled;
            terminalError = null;
        }
        catch (Exception ex)
        {
            terminalPhase = FrequencyResponsePhase.Failed;
            terminalError = ex.Message;
            logger.LogError(ex, "Oscilloscope run failed");
        }
        finally
        {
            // Silence the generator before anything else, which is what the other four runners do
            // and for the reason ThdSweepRunner states: a run that ended — cancelled, finished or
            // thrown — must not leave a tone playing into someone's amplifier. This one did not,
            // and it is the one screen where the omission is most visible: reported from a bench
            // 2026-11-27, "when I play a sine wave and the scope is running it keeps playing after
            // I stop the scope capture". The Stop button's own tooltip has promised it all along.
            //
            // CancellationToken.None because this must run even — especially — when the run was
            // cancelled, and unconditionally rather than only where the request carried a stimulus:
            // the scope's generator can also be turned on by hand mid-run through /api/generator,
            // exactly as the FFT screen's can, and Stop there silences whatever is playing. Safe
            // ahead of StopAcquisitionAsync, unlike the client's stopRun: that order exists to
            // protect the pipeline's retained SPECTRUM from the flush a generator write books while
            // acquiring, and a scope result is saved from this runner's own record.
            try
            {
                await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None)
                    .ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Could not silence the generator after the oscilloscope run");
            }

            engine.Disarm();

            if (startedAcquisition)
            {
                try
                {
                    await session.StopAcquisitionAsync().ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Stopping the acquisition after the oscilloscope run failed");
                }
            }

            // Handed back whatever happened, the SoundCardCalibrationRunner lesson: a refused or
            // cancelled run that left the screen's record length behind is a setting the user never
            // chose and cannot see.
            pipeline.Options = savedOptions;

            lock (_stateLock)
            {
                _phase = terminalPhase;
                _error = terminalError;

                // So a parked fetch is released with the final status the moment the run ends,
                // rather than a timeout later: Stop is seen sooner than it was.
                //
                // A Roll run counts as a new record here. While it ran, every read built a fresh
                // window and none of them was given a stamp; the one it stopped on is the first
                // record of that run a client can hold, so it must not read as the one from before.
                NoteChangeLocked(recordReplaced: _mode == ScopeRunMode.Roll);
            }

            LogCaptureRates(startedAtTicks);
        }
    }

    /// <summary>
    /// What the run managed, written once when it ends.
    ///
    /// <para><b>Information rather than Debug, and it exists because the badge cannot be read from
    /// a log file sent in</b> — the same division of labour the drop counters have: the screen is
    /// live, the log is what survives being posted to somebody else.</para>
    ///
    /// <para>It states the two figures this process owns and <b>does not invent the third</b>. How
    /// many records reached the chart is the browser's own count, and guessing it from the poll
    /// interval would be a fabricated number in a line whose whole subject is honesty about
    /// numbers; it rides in an issue report's client state instead, and the line says so.</para>
    /// </summary>
    private void LogCaptureRates(long startedAtTicks)
    {
        int taken;
        long committed;
        lock (_stateLock)
        {
            taken = _recordsTaken;
            committed = _recordsCommitted;
        }

        // A refused run logs nothing: zeros here would read as an instrument that triggered on
        // nothing, which is a different fault from one that never started.
        if (committed <= 0 && taken <= 0)
            return;

        double seconds = Stopwatch.GetElapsedTime(startedAtTicks).TotalSeconds;
        double perSecond = seconds > 0.0 ? 1.0 / seconds : 0.0;

        logger.LogInformation(
            "Oscilloscope run ended after {Seconds:0.0} s: {Committed} records committed on the acquisition "
                + "thread ({CommitRate:0.0}/s), {Taken} collected by the {PollMs} ms poll ({TakenRate:0.0}/s), "
                + "{Lost} replaced before anything took them. What reached the chart is the browser's own "
                + "count and is not visible from here — it rides in an issue report's client state.",
            seconds, committed, committed * perSecond, taken, PollMs, taken * perSecond,
            Math.Max(0, committed - taken));
    }

    /// <summary>
    /// What the chosen kind adds to the log line beyond a level, or an empty string.
    ///
    /// <para>The line said "Rising edge at 5 V" whatever the kind was, which on a dropout or a runt
    /// names the one thing the capture was <i>not</i> triggered by — and a log file sent in is the
    /// only durable record of what produced a measurement, the same reason the device lines name
    /// their model.</para>
    /// </summary>
    private static string DescribeTriggerExtra(OscilloscopeRequest request) => request.TriggerKind switch
    {
        TriggerKind.Window or TriggerKind.Runt =>
            $" and {request.TriggerLevelLowV.ToString("0.####", CultureInfo.InvariantCulture)} V",
        TriggerKind.Dropout =>
            $", no edge within {(request.DropoutSeconds * 1e3).ToString("0.##", CultureInfo.InvariantCulture)} ms",
        TriggerKind.PulseWidth =>
            $", width {(request.PulseWidthLoSeconds * 1e6).ToString("0.#", CultureInfo.InvariantCulture)} us to "
                + (request.PulseWidthHiSeconds is { } hi
                    ? $"{(hi * 1e6).ToString("0.#", CultureInfo.InvariantCulture)} us"
                    : "unbounded"),
        _ => string.Empty,
    };

    /// <param name="projectFilePath">
    /// The open project, for an arbitrary stimulus's stored path — see <see cref="ArbitraryPath"/>.
    /// </param>
    private static ScopeCaptureSpec BuildSpec(
        OscilloscopeRequest request, int recordFrames, int preTriggerFrames, string? projectFilePath,
        long settleFrames = 0)
    {
        var trigger = new TriggerSpec(
            request.TriggerKind,
            request.TriggerSource,
            request.TriggerSlope,
            request.TriggerLevelV,
            request.TriggerHysteresisV,
            request.TriggerLevelLowV,

            // The dropout timeout and the pulse-width trigger's shorter bound are the same field on
            // the spec -- one record for every kind, with the fields of the kind not selected
            // simply not read -- and two separate controls on the request, because they are two
            // different settings with two different labels and a stored measurement has to say
            // which one it was set by.
            request.TriggerKind == TriggerKind.Dropout ? request.DropoutSeconds : request.PulseWidthLoSeconds,

            // Null on the request means unbounded above -- an infinity cannot ride on JSON -- and
            // the scanner's own unbounded case is a non-finite upper bound, so this is where the
            // one becomes the other.
            request.PulseWidthHiSeconds ?? double.PositiveInfinity,
            HoldoffFrames: (int)Math.Round(request.HoldoffSeconds * request.SampleRateHz));

        return new ScopeCaptureSpec(
            trigger,
            request.TriggerChannelIndex,
            recordFrames,
            preTriggerFrames,
            request.Mode,
            request.SampleRateHz,
            AutoTimeoutFrames: (long)Math.Round(request.AutoTimeoutSeconds * request.SampleRateHz),

            // A whole record after a break, because the 24 dB attenuator release leaves about a
            // second of samples reading exactly 24 dB low with only the first block flagged. On a
            // device that does not range itself there is nothing to wait out.
            DiscontinuityHoldoffFrames: recordFrames,

            // Zero on a retune, which is what the default is for: a retune changes no stimulus.
            SettleFrames: settleFrames,

            // How often Roll offers a newer window. A time converted once, here, against the rate
            // the run is streaming at.
            RollStepFrames: request.RollStepFramesAt(request.SampleRateHz),

            // Read off the staged generator's settings rather than measured, because every periodic
            // stimulus here is built to an exact frame count. Zero where the source is not the
            // stimulus, which is where the engine does not look at it.
            StimulusPeriodFrames: request.StimulusPeriodFrames(projectFilePath) ?? 0,

            // Straight through: the coupling is a property of the capture, and the engine is where
            // it is converted into coefficients -- at the rate in force, which is the one thing a
            // corner in hertz needs and the request does not carry twice.
            Reject: request.Reject);
    }

    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, string? Error, double SampleRateHz, int RecordFrames,
        int PreTriggerFrames, int RecordsTaken, long RecordsCommitted, ScopeRecord Record,
        OscilloscopeRequest? LastRequest);
}
