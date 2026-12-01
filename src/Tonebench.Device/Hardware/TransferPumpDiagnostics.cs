using System.Diagnostics;

namespace Tonebench.Device.Hardware;

/// <summary>
/// What the pump was doing when a TX-starvation event was recorded — enough to tell the causes apart
/// without a profiler attached.
/// </summary>
internal enum PumpStallCause
{
    /// <summary>No register write was involved: the loop itself ran long. The GC and thread-pool columns say why.</summary>
    LoopLate,

    /// <summary>The iteration contained a quiesce (drain EP2 → write a register → re-prime), which empties the TX queue by design.</summary>
    RegisterWrite,

    /// <summary>A bulk TX transfer moved fewer bytes than it was given. Those frames never reached the DAC at all.</summary>
    ShortWrite,

    /// <summary>A bulk RX transfer returned fewer bytes than it asked for. Those frames are a hole in the sample stream, not a DAC problem.</summary>
    ShortRead,

    /// <summary>
    /// The loop itself is slower than the device: it opened an iteration with every read it had
    /// queued already filled, and then took longer than a chunk lasts to come back for the next one.
    /// Not a stall — every iteration is like this — and the one cause here that is about throughput
    /// rather than lateness. See <see cref="TransferPumpDiagnostics.OverrunIterations"/>.
    /// </summary>
    CannotKeepUp,
}

/// <summary>
/// Whether a recorded event is known to have cost anything — which is the whole of what a reader of
/// the log needs from it, and what the line used to leave them to work out.
///
/// <para>Every one of these events was named <c>DAC starvation</c> at Warning level, when the great
/// majority are a late USB completion that the TX queue absorbed with over 90% of it still to spare:
/// nothing reached the DAC late, nothing was lost, and there is nothing for the reader to do. Reported
/// from the field 2026-11-28 — users reading a log find the word and take it for an error. The
/// threshold is 4 ms of lateness against a queue that holds 128 ms, so a benign event is not the
/// exception here, it is the ordinary case.</para>
///
/// <para><b>The one thing a single event can be judged on is its own length.</b> The queue is never
/// more than full, so an iteration that runs longer than the whole queue depth emptied it whatever it
/// started at — that is arithmetic, local to the event, and immune to the drift that makes
/// <see cref="MinSlackMs"/> unreadable as a level. Anything shorter <i>may</i> have landed on a queue
/// already drawn down by earlier events, which is what <see cref="MinSlackMs"/> and the end-of-stream
/// summary are for; a per-event line must not claim to know it.</para>
/// </summary>
internal enum PumpStallOutcome
{
    /// <summary>The queue covered the lateness. Nothing reached the DAC late and nothing was lost.</summary>
    Absorbed,

    /// <summary>A quiesce: the drain is how a mid-stream register write is made safe, so the queue emptying is the design rather than a fault.</summary>
    ByDesign,

    /// <summary>Audio really did fail to reach the DAC, or captured samples really were lost.</summary>
    Lost,
}

/// <summary>One recorded starvation event. A struct in a preallocated array — see <see cref="TransferPumpDiagnostics"/>.</summary>
internal readonly record struct PumpStall(
    long Iteration,
    PumpStallCause Cause,
    double IterationMs,
    double ReadWaitMs,
    double WriteWaitMs,
    double SubmitMs,
    double RegisterMs,
    double SlackMs,
    double GcPauseMs,
    int Gen0,
    int Gen1,
    int Gen2,
    int ThreadPoolThreads,
    long ThreadPoolPending,

    /// <summary>Bytes this event lost, if it lost any — TX bytes never sent for <see cref="PumpStallCause.ShortWrite"/>, RX bytes never delivered for <see cref="PumpStallCause.ShortRead"/>, zero otherwise. The cause says which.</summary>
    int MissingBytes,

    /// <summary>
    /// For <see cref="PumpStallCause.CannotKeepUp"/> only: milliseconds of audio the device had no
    /// transfer to carry, in each direction, over the <see cref="SpanIterations"/> this event
    /// reports. The other columns of such an event are <i>means</i> over that span rather than one
    /// iteration's figures, because no single iteration of a loop that is merely too slow is the
    /// interesting one.
    /// </summary>
    double LostMs = 0.0,

    /// <summary>How many iterations a <see cref="PumpStallCause.CannotKeepUp"/> event summarises. Zero for every other cause.</summary>
    int SpanIterations = 0);

/// <summary>
/// Measures whether the QA403's DAC is actually being kept fed, and attributes every shortfall.
///
/// <para><b>The metric.</b> The DAC clock never stops: every 1/fs seconds it emits a sample, and if
/// the host has not delivered one it emits silence — which is exactly the flat span a scope shows on
/// the generator output. So the only quantity that matters is
/// <c>slack = framesSubmitted/fs − elapsedSeconds</c>: seconds of audio handed to libusb minus
/// seconds of DAC time. It starts at one queue depth, and because samples that were never played are
/// still queued and play late, <b>every gap leaves a permanent downward step in it equal to the gap's
/// own length</b>. Reading a step off this number is reading the width of the flat span off the
/// scope. (Host-vs-device clock drift is tens of ppm, so it appears as a slow ramp, never a step.)</para>
///
/// <para>Per iteration the same thing is a lateness: the loop is paced by one chunk of RX, so
/// <c>iterationMs − chunkMs</c> is how much slack that iteration burned. A single long stall shows up
/// there; slow accumulation shows up in <see cref="MinSlackMs"/>. Both are kept, because the suspects
/// look different: a GC pause or a scheduling stall is one late iteration, whereas a quiesce is a
/// deliberate drain that spends its slack across many.</para>
///
/// <para><b>Cost.</b> Everything on the pump thread is a <see cref="Stopwatch.GetTimestamp"/>, an
/// arithmetic compare and — only on a recorded event — a few counter reads into a preallocated array.
/// No allocation, no logging, no lock: the detector must not become the stall. Formatting and logging
/// happen on the consumer side, which is off the pump thread by construction.</para>
/// </summary>
internal sealed class TransferPumpDiagnostics(double sampleRateHz, int queueDepth, int chunkFrames)
{
    /// <summary>Events held between drains. The consumer drains every assembled block, so this bounds a burst, not the run — see <see cref="Record"/>, which wraps rather than stopping.</summary>
    private const int Capacity = 128;

    /// <summary>An iteration is recorded once it burns this much slack beyond its own chunk period. Below a few ms it is transfer-completion jitter, not a threat to a 64 ms queue.</summary>
    private const double LateIterationMs = 4.0;

    private readonly PumpStall[] _stalls = new PumpStall[Capacity];

    /// <summary>Consumer-owned copy target, so <see cref="TryDrain"/> can hand out a stable span while the pump keeps writing.</summary>
    private readonly PumpStall[] _drainBuffer = new PumpStall[Capacity];
    private readonly double _chunkMs = chunkFrames * 1000.0 / sampleRateHz;
    private readonly Stopwatch _clock = new();

    /// <summary>Total events ever recorded. Pump-thread writes only, published with a release write.</summary>
    private long _written;

    /// <summary>Total events ever handed to the consumer. Consumer-thread only.</summary>
    private long _drained;

    private long _iteration;
    private long _suppressed;

    private double _minSlackMs = double.MaxValue;
    private double _worstIterationMs;

    private TimeSpan _gcPauseAtStart;
    private int _gen0AtStart;
    private int _gen1AtStart;
    private int _gen2AtStart;

    /// <summary>Milliseconds of audio the queue is primed with — the whole budget any stall is spending.</summary>
    public double PrimedSlackMs { get; } = queueDepth * chunkFrames * 1000.0 / sampleRateHz;

    public long Iterations => _iteration;

    public long ShortWrites { get; private set; }

    public long ShortWriteBytes { get; private set; }

    /// <summary>RX transfers that came back short — see <see cref="RecordShortRead"/>.</summary>
    public long ShortReads { get; private set; }

    /// <summary>Bytes of captured audio never delivered because a read came back short.</summary>
    public long ShortReadBytes { get; private set; }

    /// <summary>
    /// Lowest slack seen over the run — the queue's low-water mark.
    ///
    /// <para><b>This is not the DAC time lost, and it used to be reported as if it were.</b>
    /// <c>PrimedSlackMs</c> minus this was printed as "≈N ms of DAC time lost", which overstates it
    /// by whatever the host-against-device clock drift has accumulated: slack is frames submitted
    /// (paced by the <i>device</i>) less elapsed time (the <i>host</i> Stopwatch), so a constant
    /// offset between the two is a linear ramp downward that has nothing to do with starvation.
    /// This file's own remarks have said so for a year — the level is meaningless, only the steps
    /// are meaningful — and the summary line asserted the level anyway.</para>
    ///
    /// <para>Measured in the field 2026-11-28: five runs claimed 16 to 62 ms lost while every loss
    /// counter read zero — 0 short writes, 0 short reads, 0 dropped chunks, 0 dropped blocks — and
    /// the held-constant detector did not fire in 7 974 analysed records. Nothing was lost in any
    /// of them. On a <b>split</b> bench it is worse still: the stimulus comes from the other half,
    /// so the QA40x's own DAC is playing silence and the line was reporting lost DAC time for a
    /// DAC that was not generating anything.</para>
    ///
    /// <para>What the floor is still good for is the headroom question — how close the queue came
    /// to empty — so it is reported as that. Whether anything was actually lost is
    /// <see cref="PumpStallOutcome"/>'s job, which judges each event on its own length and so
    /// carries no drift.</para>
    /// </summary>
    public double MinSlackMs => _minSlackMs == double.MaxValue ? PrimedSlackMs : _minSlackMs;

    /// <summary>
    /// Whether the worst single iteration of the run was long enough to empty the queue by itself.
    ///
    /// <para>The same drift-free test <see cref="Outcome"/> applies per event, asked of the worst
    /// one: an iteration longer than the whole depth emptied it whatever it started at. This is what
    /// the summary's log level keys on, in place of the slack floor, so a long clean run stops
    /// reporting itself as a fault.</para>
    /// </summary>
    public bool WorstIterationEmptiedTheQueue => _worstIterationMs - _chunkMs >= PrimedSlackMs;

    public double WorstIterationMs => _worstIterationMs;

    /// <summary>
    /// How much the analyzer's own FIFO is assumed to hold once the host has nothing queued, in
    /// chunks. One, which is what <c>Qa40xUsbDevice.StimulusLatencySlackFrames</c> allows for the
    /// same buffer and was sized against a measurement there (the latency ran 128–256 frames past
    /// the host queue at 48, 96 and 192 kHz). It is the only slack an overrun has, so it is the only
    /// tolerance in <see cref="OverrunIterations"/>.
    /// </summary>
    private const double DeviceFifoChunks = 1.0;

    /// <summary>
    /// How much lossy time passes between two <see cref="PumpStallCause.CannotKeepUp"/> lines once
    /// the first has been logged. A loop that stays too slow would otherwise write a line per
    /// transfer, several hundred a second.
    /// </summary>
    private const double OverrunReportIntervalMs = 5000.0;

    /// <summary>
    /// When the <i>first</i> such line is due: after half a second of it, or as soon as 5 ms has
    /// gone, whichever comes first. Prompt, because when it started is the thing a sweep needs to be
    /// able to attribute; not instant, because a loop 1 % too slow loses 30 µs on its first lossy
    /// iteration and a line saying "about 0.0 ms" is not a report.
    /// </summary>
    private const double FirstOverrunReportMs = 500.0;

    private const double FirstOverrunReportLostMs = 5.0;

    /// <summary>Audio the device is holding because the host had no read queued, as a time — see <see cref="OverrunIterations"/>.</summary>
    private double _deviceBacklogMs;

    private long _overrunIterations;
    private double _overrunLostMs;
    private bool _overrunReported;

    // Sums since the last CannotKeepUp event, turned into means when the next one is recorded.
    private int _overrunSpanIterations;
    private double _overrunSpanLostMs;
    private double _overrunSpanMs;
    private double _overrunSpanReadWaitMs;
    private double _overrunSpanWriteWaitMs;
    private double _overrunSpanSubmitMs;

    /// <summary>
    /// Iterations in which audio was lost <i>at the analyzer</i> because this loop was slower than
    /// the analyzer is — the one loss that no queue on the host overflows for, and that every other
    /// counter here therefore read zero through.
    ///
    /// <para><b>What it was missing.</b> Measured 2026-12-01 on a QA403 at 192 kHz with a 144-tone
    /// multitone, whose synthesis took 2.70 ms per chunk against the 2.67 ms a chunk lasts: over 33 s
    /// 1388 of 1408 blocks arrived and the DAC ended 335 ms behind, while the run reported 0 dropped
    /// RX chunks, 0 dropped blocks, 0 short reads, 0 short writes and <i>"nothing was lost on this
    /// run"</i>. The drop counters count queues overflowing on the host, and none did: the loop was
    /// simply slow, so the <i>device</i> ran out of somewhere to put its input and of output to
    /// play. And the summary's verdict judges single iterations against the whole queue depth, which
    /// a loop that is 1 % too slow on every iteration never trips. See
    /// <c>docs/usb-streaming-review.md</c>, finding 2.</para>
    ///
    /// <para><b>How it is seen, and why not from the clock.</b> The obvious measure — frames moved
    /// against elapsed time — is the slack metric, and it cannot be read as a level: host and device
    /// clocks differ by ~165 ppm here, which is a ramp of 10 ms a minute with nothing wrong. So this
    /// uses two things the loop can observe directly and that carry no drift. First, whether the
    /// newest read it had queued was <i>already complete</i> when an iteration began: reads are
    /// filled in order, so that means the analyzer had no request left to deliver into. Second, how
    /// long that iteration then took against the chunk it removed: with nothing queued, whatever the
    /// device produced beyond one chunk had nowhere to go but its own FIFO. That excess is
    /// accumulated — and drained again by iterations shorter than a chunk, which is the loop
    /// catching up — and anything past <see cref="DeviceFifoChunks"/> is counted as lost.</para>
    ///
    /// <para><b>What does not trip it</b>, which matters as much: an ordinary late completion, since
    /// the queue is not empty when that iteration starts; a stall longer than the whole queue, since
    /// the iterations after it are the loop catching up at many times real time, each far shorter
    /// than a chunk (that case is <see cref="WorstIterationEmptiedTheQueue"/>'s); and a quiesce,
    /// which empties the queue by design and re-primes it. A delayed observation of a completion
    /// can only make a read look outstanding, so the error is toward under-counting.</para>
    ///
    /// <para><b>Both directions at once.</b> The loop submits one chunk of TX per chunk of RX it
    /// collects, so an iteration that took away less input than the device produced also handed over
    /// less output than the DAC consumed, by the same amount. There is no separate TX observation
    /// because none is needed, and because "the newest write is complete" would be true all the time
    /// on a device that buffers its output deeply — an unknown for a model nobody here has
    /// attached.</para>
    ///
    /// <para>Written by the pump thread, read by whoever reports status, hence the interlocked
    /// access: <c>Qa40xUsbDevice.DroppedRxChunks</c> adds this in, which is what puts an overrun in
    /// the status bar and in every sweep runner's per-point drop check.</para>
    /// </summary>
    public long OverrunIterations => Interlocked.Read(ref _overrunIterations);

    /// <summary>Milliseconds of audio lost to <see cref="OverrunIterations"/>, in each direction. An estimate from iteration lengths, so quoted as "about".</summary>
    public double OverrunLostMs => _overrunLostMs;

    public long SuppressedStalls => _suppressed;

    public TimeSpan GcPauseDuringStream => GC.GetTotalPauseDuration() - _gcPauseAtStart;

    public int Gen0Collections => GC.CollectionCount(0) - _gen0AtStart;

    public int Gen1Collections => GC.CollectionCount(1) - _gen1AtStart;

    public int Gen2Collections => GC.CollectionCount(2) - _gen2AtStart;

    /// <summary>Starts the wall clock. Called immediately after the first prime, i.e. at the moment the queue is as full as it will ever be.</summary>
    public void Start()
    {
        _gcPauseAtStart = GC.GetTotalPauseDuration();
        _gen0AtStart = GC.CollectionCount(0);
        _gen1AtStart = GC.CollectionCount(1);
        _gen2AtStart = GC.CollectionCount(2);
        _clock.Start();
    }

    /// <summary>
    /// What this event is known to have cost — see <see cref="PumpStallOutcome"/>, which carries the
    /// reasoning. Lives here because the two figures it needs, the chunk period and the primed depth,
    /// are this type's own.
    /// </summary>
    public PumpStallOutcome Outcome(in PumpStall stall) => stall.Cause switch
    {
        // Bytes a transfer was handed and did not move are certainly gone, whatever the queue held.
        PumpStallCause.ShortWrite or PumpStallCause.ShortRead => PumpStallOutcome.Lost,

        // Only ever recorded once the excess has passed what the device's own FIFO can hold, so
        // there is no absorbed form of it -- see OverrunIterations.
        PumpStallCause.CannotKeepUp => PumpStallOutcome.Lost,

        PumpStallCause.RegisterWrite => PumpStallOutcome.ByDesign,

        // One iteration is paced by one chunk of RX, so this is the slack it burned. Past the whole
        // depth the queue is empty by arithmetic; below it, nothing local says the DAC went dry.
        _ => stall.IterationMs - _chunkMs >= PrimedSlackMs ? PumpStallOutcome.Lost : PumpStallOutcome.Absorbed,
    };

    /// <summary>How long the DAC was left with nothing, for an event past the whole queue depth. Zero for any other outcome.</summary>
    public double DryMs(in PumpStall stall) =>
        Outcome(stall) == PumpStallOutcome.Lost && stall.Cause is PumpStallCause.LoopLate
            ? stall.IterationMs - _chunkMs - PrimedSlackMs
            : 0.0;

    /// <summary>
    /// What to call the event in the log. Named for what happened rather than for what the detector is
    /// watching for, which is the whole of the 2026-11-28 report: a reader meets this word first and
    /// reads every column after it in that light, so "starvation" on an event that starved nothing is
    /// the one wording that cannot stay.
    ///
    /// <para><see cref="PumpStallCause.ShortRead"/> is the sharpest case — its own entry says "a hole
    /// in the sample stream, not a DAC problem" and it was logged as a DAC fault regardless, which
    /// sends a reader to look at the generator for something that happened on the input side.</para>
    ///
    /// <para>Here rather than at the log call because it is this type's classification being named,
    /// and because nothing in <c>Qa40xUsbDevice</c> is reachable from a test.</para>
    /// </summary>
    public string EventName(in PumpStall stall) => stall.Cause switch
    {
        PumpStallCause.ShortWrite => "generator output gap",
        PumpStallCause.ShortRead => "captured samples lost",
        PumpStallCause.RegisterWrite => "transfer queue drained by a range change",
        PumpStallCause.CannotKeepUp => "transfer loop cannot keep up",
        _ => Outcome(stall) is PumpStallOutcome.Lost ? "generator output gap" : "transfer ran late",
    };

    /// <summary>
    /// The plain-English half of the line: whether this event cost anything. Written for somebody
    /// reading their own log rather than for whoever wrote the pump, because that is who reads it and
    /// the figures either side of it are no use to them on their own.
    /// </summary>
    public string Verdict(in PumpStall stall) => Outcome(stall) switch
    {
        PumpStallOutcome.Absorbed =>
            "the queue covered it, so the generator output was not interrupted and nothing was lost",
        PumpStallOutcome.ByDesign =>
            "a mid-stream register write drains the queue deliberately, and the record spanning it is discarded",
        _ when stall.Cause is PumpStallCause.LoopLate =>
            $"longer than the whole queue, so the generator output held still for about {DryMs(stall):0.0} ms",

        // The figures are in the sentence because this is the one event whose columns are means
        // and whose cause is usually a setting: the reader has to be told that the loop needs more
        // than a chunk's time per chunk, and which part of the loop is taking it. "Building the
        // generator output" is the submit span, which is where a stimulus too expensive to
        // synthesize in real time shows up -- a multitone with hundreds of tones being the case
        // this was written for.
        _ when stall.Cause is PumpStallCause.CannotKeepUp =>
            $"over the last {stall.SpanIterations} transfers the loop needed {stall.IterationMs:0.00} ms for every "
                + $"{_chunkMs:0.00} ms of audio, {stall.SubmitMs:0.00} ms of that building the generator output, and "
                + "nothing was left queued to cover the difference — so about "
                + $"{stall.LostMs:0.0} ms of captured input never arrived and the generator output was "
                + "interrupted for as long. Records over this stretch are spliced. If it is the generator "
                + "that is slow, a stimulus with fewer tones or a lower sample rate will play",
        _ => "audio that was handed to the device did not arrive",
    };

    /// <summary>Audio submitted minus DAC time, in ms — see the type remarks. <paramref name="framesSubmitted"/> is the pump's running frame index.</summary>
    public double SlackMs(long framesSubmitted) =>
        ((framesSubmitted / sampleRateHz) - _clock.Elapsed.TotalSeconds) * 1000.0;

    /// <summary>
    /// Closes out one pump iteration. Every duration is a delta the loop already measured, so this
    /// does no timing of its own beyond reading the clock once for slack.
    /// </summary>
    public void EndIteration(
        long framesSubmitted,
        double iterationMs,
        double readWaitMs,
        double writeWaitMs,
        double submitMs,
        double registerMs,
        bool quiesced,
        bool readQueueWasEmpty = false)
    {
        _iteration++;

        double slackMs = SlackMs(framesSubmitted);
        if (slackMs < _minSlackMs)
            _minSlackMs = slackMs;
        if (iterationMs > _worstIterationMs)
            _worstIterationMs = iterationMs;

        // An iteration that began with nothing queued is judged on throughput, not on lateness,
        // and by nothing else: "the queue covered it" is the one thing that cannot be said of it,
        // so it must not fall through to the late-iteration test below and be recorded as absorbed.
        // A quiesce is excluded because it re-primes the queue before the iteration ends.
        if (readQueueWasEmpty && !quiesced)
        {
            NoteIterationWithNothingQueued(iterationMs, readWaitMs, writeWaitMs, submitMs, slackMs);
            return;
        }

        // The queue held something again (or was just rebuilt), so the device is no longer backed
        // up behind this loop.
        _deviceBacklogMs = 0.0;

        // The loop is paced by one chunk of RX, so anything beyond that is slack this iteration
        // burned. Sub-threshold overshoot is completion jitter and self-corrects on the next
        // iteration; if it ever stops self-correcting it still shows up in MinSlackMs.
        if (iterationMs - _chunkMs < LateIterationMs)
            return;

        Record(new PumpStall(
            _iteration,
            quiesced ? PumpStallCause.RegisterWrite : PumpStallCause.LoopLate,
            iterationMs,
            readWaitMs,
            writeWaitMs,
            submitMs,
            registerMs,
            slackMs,
            (GC.GetTotalPauseDuration() - _gcPauseAtStart).TotalMilliseconds,
            GC.CollectionCount(0) - _gen0AtStart,
            GC.CollectionCount(1) - _gen1AtStart,
            GC.CollectionCount(2) - _gen2AtStart,
            ThreadPool.ThreadCount,
            ThreadPool.PendingWorkItemCount,
            MissingBytes: 0));
    }

    /// <summary>
    /// One iteration that began with every queued read already filled — see
    /// <see cref="OverrunIterations"/> for what that means and why it is judged this way.
    ///
    /// <para>The device's backlog is a level, not a counter: an iteration longer than a chunk adds
    /// the difference, one shorter than a chunk takes it away again, and it cannot go below empty.
    /// So a loop working through a backlog after a stall, at many times real time, never
    /// accumulates anything, while one that is a steady 1 % slow does so on every iteration and
    /// starts losing audio once the device's own FIFO is full.</para>
    /// </summary>
    private void NoteIterationWithNothingQueued(
        double iterationMs, double readWaitMs, double writeWaitMs, double submitMs, double slackMs)
    {
        _deviceBacklogMs = Math.Max(0.0, _deviceBacklogMs + iterationMs - _chunkMs);

        double fifoMs = DeviceFifoChunks * _chunkMs;
        if (_deviceBacklogMs <= fifoMs)
            return;

        double lostMs = _deviceBacklogMs - fifoMs;
        _deviceBacklogMs = fifoMs;

        Interlocked.Increment(ref _overrunIterations);
        _overrunLostMs += lostMs;

        _overrunSpanIterations++;
        _overrunSpanLostMs += lostMs;
        _overrunSpanMs += iterationMs;
        _overrunSpanReadWaitMs += readWaitMs;
        _overrunSpanWriteWaitMs += writeWaitMs;
        _overrunSpanSubmitMs += submitMs;

        // The first one as soon as there is a figure worth printing, then one per interval of lossy
        // time -- measured in the iterations' own lengths rather than off the wall clock, so it
        // needs no second timestamp per iteration and behaves the same in a test that never starts
        // the clock.
        bool due = _overrunReported
            ? _overrunSpanMs >= OverrunReportIntervalMs
            : _overrunSpanMs >= FirstOverrunReportMs || _overrunSpanLostMs >= FirstOverrunReportLostMs;
        if (!due)
            return;

        _overrunReported = true;
        int span = _overrunSpanIterations;
        Record(new PumpStall(
            _iteration,
            PumpStallCause.CannotKeepUp,
            _overrunSpanMs / span,
            _overrunSpanReadWaitMs / span,
            _overrunSpanWriteWaitMs / span,
            _overrunSpanSubmitMs / span,
            RegisterMs: 0,
            slackMs,
            (GC.GetTotalPauseDuration() - _gcPauseAtStart).TotalMilliseconds,
            GC.CollectionCount(0) - _gen0AtStart,
            GC.CollectionCount(1) - _gen1AtStart,
            GC.CollectionCount(2) - _gen2AtStart,
            ThreadPool.ThreadCount,
            ThreadPool.PendingWorkItemCount,
            MissingBytes: 0,
            LostMs: _overrunSpanLostMs,
            SpanIterations: span));

        _overrunSpanIterations = 0;
        _overrunSpanLostMs = 0.0;
        _overrunSpanMs = 0.0;
        _overrunSpanReadWaitMs = 0.0;
        _overrunSpanWriteWaitMs = 0.0;
        _overrunSpanSubmitMs = 0.0;
    }

    /// <summary>
    /// A bulk TX transfer that moved fewer bytes than it was handed. LibUsbDotNet reports a partial
    /// transfer as a length, not an error (a timeout is explicitly not fatal — see
    /// <see cref="Qa40xTransport.PendingTransfer.Wait"/>), so discarding that value hides frames that never
    /// reached the DAC behind a completely healthy-looking loop.
    /// </summary>
    public void RecordShortWrite(long framesSubmitted, int expectedBytes, int actualBytes)
    {
        ShortWrites++;
        ShortWriteBytes += expectedBytes - actualBytes;

        Record(new PumpStall(
            _iteration,
            PumpStallCause.ShortWrite,
            IterationMs: 0,
            ReadWaitMs: 0,
            WriteWaitMs: 0,
            SubmitMs: 0,
            RegisterMs: 0,
            SlackMs(framesSubmitted),
            (GC.GetTotalPauseDuration() - _gcPauseAtStart).TotalMilliseconds,
            GC.CollectionCount(0) - _gen0AtStart,
            GC.CollectionCount(1) - _gen1AtStart,
            GC.CollectionCount(2) - _gen2AtStart,
            ThreadPool.ThreadCount,
            ThreadPool.PendingWorkItemCount,
            expectedBytes - actualBytes));
    }

    /// <summary>
    /// A bulk RX transfer that came back with fewer bytes than were asked for.
    ///
    /// <para>The mirror of <see cref="RecordShortWrite"/>, and it was the asymmetry that hid it: the
    /// TX side has always checked its returned length, while the RX side passed
    /// <c>transferLength</c> straight through to the assembler, which appends exactly what it is
    /// given. So a short read is a hole in the sample stream that nothing counts —
    /// <see cref="Qa40xUsbDevice.DroppedRxChunks"/> counts only chunks the consumer was too slow to
    /// take, and the block sequence numbers stay contiguous across it. Per
    /// <c>SampleRingBuffer</c>'s contract that hole splices the next FFT record, lifting the
    /// broadband floor for exactly one record.</para>
    ///
    /// <para>Counted rather than acted on. A short read is not known to occur in normal operation on
    /// this device, so the first thing needed is to find out whether it does at all; treating one as
    /// a discontinuity and flushing on it would, if they turn out to be routine, freeze the display
    /// instead of showing a glitch.</para>
    /// </summary>
    public void RecordShortRead(long framesSubmitted, int expectedBytes, int actualBytes)
    {
        ShortReads++;
        ShortReadBytes += expectedBytes - actualBytes;

        Record(new PumpStall(
            _iteration,
            PumpStallCause.ShortRead,
            IterationMs: 0,
            ReadWaitMs: 0,
            WriteWaitMs: 0,
            SubmitMs: 0,
            RegisterMs: 0,
            SlackMs(framesSubmitted),
            (GC.GetTotalPauseDuration() - _gcPauseAtStart).TotalMilliseconds,
            GC.CollectionCount(0) - _gen0AtStart,
            GC.CollectionCount(1) - _gen1AtStart,
            GC.CollectionCount(2) - _gen2AtStart,
            ThreadPool.ThreadCount,
            ThreadPool.PendingWorkItemCount,
            expectedBytes - actualBytes));
    }

    /// <summary>
    /// Appends one event. A ring, deliberately: this used to stop recording entirely once
    /// <see cref="Capacity"/> events had been seen in a stream, so a long run went blind after its
    /// first 128 — measured on a 12-minute run that logged its last starvation event 2 minutes in
    /// and then reported "237 further events not logged", which is precisely the window an
    /// intermittent artifact lands in. Recent events are the ones worth keeping; old ones are
    /// dropped and counted instead.
    /// </summary>
    private void Record(in PumpStall stall)
    {
        long written = _written;
        _stalls[(int)(written % Capacity)] = stall;

        // Published last, with a release write, so a consumer that sees the new count is guaranteed
        // to see the fully-written struct behind it. Only the pump thread ever writes here.
        Volatile.Write(ref _written, written + 1);
    }

    /// <summary>
    /// Hands the consumer every event recorded since its last call. Called from the chunk loop in
    /// <c>StreamAsync</c>, which is off the pump thread — logging is I/O and must never happen
    /// between one transfer completing and the next being submitted.
    /// </summary>
    public bool TryDrain(out ReadOnlySpan<PumpStall> stalls)
    {
        long written = Volatile.Read(ref _written);
        if (written == _drained)
        {
            stalls = default;
            return false;
        }

        // Whatever the ring has already overwritten since the last drain is gone; count it rather
        // than pretend. The consumer drains once per assembled block (~21 ms at 192 kHz), so losing
        // anything here needs 128 events inside one block — a storm, and the count says so.
        long from = Math.Max(_drained, written - Capacity);
        _suppressed += from - _drained;

        // Copied out rather than handed over as a span into the live ring: the pump keeps writing
        // while the consumer formats these. A very long stall burst can still tear the oldest entry
        // of a drain, which for a diagnostic is a fair trade against the blind spot above.
        int count = (int)(written - from);
        for (int i = 0; i < count; i++)
            _drainBuffer[i] = _stalls[(int)((from + i) % Capacity)];

        _drained = written;
        stalls = _drainBuffer.AsSpan(0, count);
        return true;
    }
}
