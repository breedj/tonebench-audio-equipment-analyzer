using System.Buffers;
using System.Numerics;
using Tonebench.App.Diagnostics;
using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Streaming;

/// <summary>
/// PcmBlock -&gt; window -&gt; FFT -&gt; PSD/amplitude -&gt; harmonics -&gt; log decimation -&gt; frame -&gt; broadcast.
///
/// Two independent rates are deliberately decoupled:
/// <list type="bullet">
/// <item><see cref="Enqueue"/> runs on the acquisition drain loop and only appends samples into
/// per-channel ring buffers — an O(block size) memcpy-like loop, always faster than real-time,
/// so it can never fall behind or stall acquisition.</item>
/// <item>A separate worker, paced by a <see cref="PeriodicTimer"/> at <see cref="SpectrumPipelineOptions.TargetFrameRateHz"/>,
/// snapshots the latest FFT-sized window and does the actual DSP + broadcast work. If that work
/// takes longer than one tick period, the timer does not queue the missed tick — the next
/// <c>WaitForNextTickAsync</c> simply returns at its own scheduled time. This is what keeps the
/// display rate roughly constant "regardless of FFT size": a huge FFT just means the same-ish
/// window gets re-analyzed across a couple of ticks until enough new samples slide in.</item>
/// </list>
/// </summary>
/// <remarks>
/// <paramref name="diagnostics"/> is optional so the many tests that construct a pipeline directly
/// keep doing so unchanged; DI always supplies the singleton, and every call below is null-guarded.
/// </remarks>
public sealed class SpectrumPipeline(
    SpectrumBroadcastHub hub, ILogger<SpectrumPipeline> logger, DiagnosticRecorder? diagnostics = null,
    UserWeightingSetting? userWeighting = null, ExternalGainSetting? externalGain = null,
    CurrentProjectFile? projectFile = null, MicrophoneSetting? microphones = null)
{
    private const int MaxChannels = 2;

    // The per-bin power gain of the weighting in effect, built once per (spec, user tables, FFT
    // size, bin size) and reused every tick -- evaluating six rational functions per bin at 20
    // ticks a second on a 524288-point spectrum would be the most expensive thing in the tick.
    // Touched only on the worker thread.
    private (WeightingSpec Spec, int UserVersion, int SpecLen, double BinSizeHz)? _weightingKey;
    private double[]? _weightingPowerGain;

    // Each input's microphone correction, per bin, built once per (assignment version, FFT size,
    // bin size) -- the same reasoning as the weighting table above, one slot per channel because
    // each input carries its own microphone. The complex table corrects the retained DFT the
    // response runners read; the power table, its magnitude squared, corrects everything else.
    // Touched only on the worker thread.
    private readonly (int Version, int SpecLen, double BinSizeHz)?[] _microphoneKey = new (int, int, double)?[MaxChannels];
    private readonly Complex[]?[] _microphoneCorrection = new Complex[]?[MaxChannels];
    private readonly double[]?[] _microphonePowerGain = new double[]?[MaxChannels];

    private readonly IFftBackend _fft = new FftFlatBackend();
    private readonly SpectrumAverager[] _ampAveragers = [new(), new()];
    private readonly SpectrumAverager[] _psdAveragers = [new(), new()];
    private readonly object _ringBufferLock = new();

    // Held across a whole *set* of channels -- every append in one Enqueue, every snapshot in one
    // ProcessTick, every Reset in one Flush. Each SampleRingBuffer already has its own lock, which
    // keeps that one buffer internally consistent; this one is what keeps the buffers consistent
    // *with each other*. Enqueue appends a block to L's buffer and then to R's, so without it a
    // snapshot landing between those two appends captures an L window one whole block (512 frames,
    // ~10.7 ms at 48 kHz) ahead of the R window. For a periodic signal that aliases to an arbitrary
    // phase offset, which is why the oscilloscope's two traces could still sit at a fixed, plausible-
    // looking phase difference even once both channels were snapshotted back-to-back: back-to-back
    // shrank the race window to microseconds but did not close it.
    //
    // **It also guards which set that is.** _ringBuffers is replaced by a resize, and every one of
    // the three passes above used to pick the array up *before* taking this lock -- so a flush
    // could reset the outgoing buffers after the resize had already read their pending discard off
    // them, and the discard it had just booked was gone with the buffers it was booked on. The
    // field is therefore read, and replaced, only inside this lock: a flush and a resize are then
    // one after the other in some order, and both orders keep the discard. See EnsureRingBuffers.
    private readonly object _sampleSetLock = new();

    // Which spec the "could not read an impulse response" warning has already been written for, by
    // reference: this is asked per block of audio, and a log line per block would be the whole file.
    private ChannelFilterSpec? _kernelFailureSpec;

    // Retained across StopAsync (so a stopped acquisition can still be saved) and cleared only by
    // Flush() (so restarting acquisition drops the stale trace). Holds ampPower -- peak-volts
    // squared, the same pre-dBV quantity ProcessChannel already computes -- rather than the
    // converted dBV trace: a Math.Log10 pass over every bin only needs to happen when someone
    // actually calls LatestSnapshots() (a user-initiated save), not on every one of this tick's
    // ~20/sec iterations regardless of whether a save ever happens. See LatestSnapshots.
    private readonly RetainedSpectrum[] _retained = [new(), new()];
    private readonly object _retainedLock = new();

    // **Where a tick writes, and why it is not _retained.** Each channel of a tick is analysed in
    // turn, so writing straight into _retained published the left channel's record a whole channel's
    // analysis before the right one's -- hundreds of milliseconds at a million points -- and a reader
    // in that gap got the left of this tick beside the right of the previous one. The FFT save is
    // such a reader: StopAcquisitionCoreAsync clears the acquiring flag *before* it awaits the
    // pipeline's stop, so a save arriving then passes its "stopped" check while the last tick is
    // still being retained. So a tick writes here, and CommitTick swaps every channel it staged into
    // _retained under one lock: LatestSnapshots now returns one tick's pair or the previous one's,
    // never one of each. Swapped rather than copied, so each slot's arrays are reused as before.
    // Touched only by the worker thread (UpdateRetainedSnapshot, CommitTick).
    private readonly RetainedSpectrum[] _staging = [new(), new()];

    // Which channels this tick staged, and which of those completed a single shot -- set by
    // ProcessChannel, read and cleared by CommitTick. Worker thread only.
    private readonly bool[] _stagedThisTick = new bool[MaxChannels];
    private readonly bool[] _completedThisTick = new bool[MaxChannels];

    /// <summary>
    /// Supplies the session's state to stamp on each retained trace -- see <see cref="CaptureContext"/>
    /// for why a save cannot read it afterwards. Called on the DSP thread, inside the retention lock,
    /// once per channel per tick: it must only read fields.
    /// </summary>
    public Func<CaptureContext?>? CaptureContextProvider { get; set; }

    // Which measurement the slot above belongs to, and the slots of the measurements switched away
    // from -- see SwitchRetentionOwner. Both under _retainedLock, which already serialises every
    // read and write of _retained. The key is the client's own "projectId:typeId" string and this
    // code never parses it: whatever the client calls a measurement is what it gets back.
    private string? _retentionOwner;
    private readonly Dictionary<string, RetainedSpectrum[]> _parkedRetention = [];
    private readonly List<string> _parkedOrder = [];

    /// <summary>
    /// How many measurements' retained captures are held aside at once (see
    /// <see cref="SwitchRetentionOwner"/>), least recently parked evicted first.
    ///
    /// <para>Four rather than "all of them", because a retained snapshot is the whole
    /// full-resolution record and the top FFT size is not cheap: at 1,048,576 points one channel's
    /// <c>AmpPower</c> is a <c>double[524289]</c> (4.2 MB) and its <c>Complex</c> copy another
    /// 8.4 MB, so one measurement of two channels is ~25 MB and a project with thirty of them would
    /// be three quarters of a gigabyte of captures nobody has asked to see. Four covers switching
    /// between a handful of measurements on a bench, which is what this is for; the fifth
    /// measurement back simply shows an empty chart on return, which is what <i>every</i>
    /// measurement did before this existed.</para>
    /// </summary>
    private const int MaxParkedRetention = 4;

    // Set once a channel's SpectrumPipelineOptions.SingleShot capture completes; ProcessTick then
    // skips that channel entirely, which is what "holds" the last broadcast frame on screen. Only
    // Flush() clears it, so toggling SingleShot off and back on without a Flush would otherwise
    // resume immediately held from a previous capture rather than starting a fresh window.
    private readonly bool[] _singleShotHeld = new bool[MaxChannels];

    // SampleRingBuffer.SamplesWritten as it stood when each channel last committed an average, or 0
    // for "no average yet in this epoch". Drives SpectrumPipelineOptions.AverageHopFraction; see
    // HasFreshSignal. Reset by Flush and by a ring-buffer resize, both of which restart
    // the counter it is compared against.
    private readonly long[] _lastAverageWritten = new long[MaxChannels];

    /// <summary>
    /// Bumped by every <see cref="Flush"/>. A tick reads it before it starts and again before it
    /// commits anything, and throws its work away if the two differ — see <see cref="ProcessChannel"/>.
    /// </summary>
    private long _flushGeneration;

    // Frames handed to Enqueue since the last flush, discarded ones included -- see FramesSinceFlush.
    private long _framesSinceFlush;

    // Frames handed to Enqueue over the pipeline's life, never reset: the one clock a record's
    // position can be stated on across flushes. Written and read under _sampleSetLock only.
    private long _framesEnqueuedTotal;

    // Where, on that clock, the current epoch's first written sample is: the frame count at the last
    // flush (or resize) plus the discard it left owed. Under _sampleSetLock.
    private long _epochWriteStartFrame;

    // Each channel's record start for the tick in progress, read into the staging slot at commit.
    // Worker thread only.
    private readonly long[] _stagedRecordStart = new long[MaxChannels];

    // The worst tone-break reading of the records averaged since the last flush, per channel, with
    // the flush generation it belongs to -- a reading from before a flush is of the old stimulus and
    // is never carried into the new capture. Touched only on the DSP thread. See TrackToneBreak.
    private readonly (long Generation, ToneBreakReading Reading)?[] _toneBreak = new (long, ToneBreakReading)?[MaxChannels];

    /// <summary>
    /// Frames delivered to <see cref="Enqueue"/> since the last flush, counting the ones a booked
    /// discard then threw away — so it answers "how much audio has physically arrived since the
    /// stimulus changed", which is what a capture's honesty rests on.
    ///
    /// <para><b>Frames and not wall-clock time</b>, deliberately. A caller wanting to know whether
    /// the record it was just handed was built from post-change audio can compare this against
    /// <c>discard + FftSize</c> and get an exact answer; the same question asked of a
    /// <c>Stopwatch</c> is only as good as the device's pacing, which the simulator and every test
    /// double do not honour. See <c>SteppedCaptureSupport.CaptureWithStimulusAsync</c>.</para>
    ///
    /// <para>Counted per pipeline rather than per channel because delivery is: one
    /// <c>PcmBlock</c> carries every channel's frames, and a resize replaces the buffers without
    /// interrupting the stream.</para>
    /// </summary>
    internal long FramesSinceFlush => Interlocked.Read(ref _framesSinceFlush);

    // The discard the most recent flush left standing; written under _sampleSetLock. See CaptureProgress.
    private long _discardOwedAtLastFlush;

    /// <summary>
    /// <see cref="FramesSinceFlush"/> and the discard the most recent flush left owed, read
    /// together under the lock both are written under: the two numbers a caller needs to ask
    /// whether a record can have held only the stimulus it was taken for.
    ///
    /// <para><b>The discard is what the flush left in the buffers, not what it was asked
    /// for</b>, and that difference is why this exists beside <see cref="LastFlushDiscardFrames"/>.
    /// <see cref="FlushAfterRangeStep"/> zeroes the frame count and keeps a discard an earlier
    /// flush booked, of which part has already been consumed: judged against the full stimulus
    /// discard, every point the hardware's clip backstop re-captured read as short and was taken
    /// again for nothing. Judged against what is still owed, it reads as what it is -- a fresh
    /// epoch with that much left to throw away.</para>
    /// </summary>
    internal (long Delivered, long DiscardOwed) CaptureProgress
    {
        get
        {
            lock (_sampleSetLock)
                return (Interlocked.Read(ref _framesSinceFlush), _discardOwedAtLastFlush);
        }
    }

    /// <summary>The acquisition's rate, for callers converting a frame count into a record length.</summary>
    internal double SampleRateHz => _sampleRateHz;

    private SampleRingBuffer?[] _ringBuffers = new SampleRingBuffer?[MaxChannels];
    private int _ringBufferFftSize;
    private double _sampleRateHz;

    /// <summary>
    /// One analysis cascade per channel, or null where no filter is in force.
    ///
    /// <para>Rebuilt by <see cref="EnsureInputProcessors"/> whenever the patch or the sample rate
    /// changes -- a filter is only a filter at a stated rate -- and held under its own lock rather
    /// than <see cref="_sampleSetLock"/>, which the acquisition drain loop blocks on: designing a
    /// cascade inside that one would hold it for the length of a design, and the 75-dropped-chunk
    /// measurement is what that lock's own remarks are about.</para>
    ///
    /// <para>Stateful, so these are the one thing here a flush has to <i>reset</i> as well
    /// as empty: a cascade carrying the previous stimulus's ringing puts it at the front of the new
    /// record, which is the fault the capture delay exists for arriving from inside the filter.</para>
    /// </summary>
    private readonly FilterGraphProcessor?[] _inputProcessors =
        new FilterGraphProcessor?[MaxChannels];

    private readonly object _inputFilterLock = new();
    private ChannelFilterSpec? _inputFilterSpec;
    private double _inputFilterRateHz;
    private long _inputFilterSettlingFrames;
    private double[]? _inputScratch;
    private int _channelCount;

    // The FFT screen's level meters. Fed by Enqueue, i.e. by the stream thread alone, and only while
    // a client has the Meters tab on screen.
    private readonly LevelMeterTap _levelMeters = new();
    private bool _levelMetersRunning;
    private uint _levelMeterSeq;
    private int _levelMetersRestart;

    // The goniometer, on the same terms and for a client with that tab on screen.
    private readonly GoniometerTap _goniometer = new();
    private bool _goniometerRunning;
    private uint _goniometerSeq;
    private int _goniometerRestart;
    private uint _seq;
    private CancellationTokenSource? _cts;
    private Task? _worker;

    private volatile SpectrumPipelineOptions _options = new();

    public SpectrumPipelineOptions Options
    {
        get => _options;
        set
        {
            var previous = _options;
            _options = value ?? throw new ArgumentNullException(nameof(value));

            // Resize now, on the caller's thread, rather than leaving it to the next Enqueue on the
            // acquisition thread. A caller that changes FftSize and then flushes -- the sweep does
            // exactly that, per point -- otherwise races the two: Flush captures _ringBuffers and
            // books the stimulus-latency discard on it while EnsureRingBuffers concurrently swaps in
            // replacements that read DiscardRemaining before the discard was set. The discard is
            // then lost and the first record after the change refills with pre-change audio, which
            // reads as a fundamental several dB low on the first point at each new FFT size.
            //
            // Guarded on the pipeline having started: before Start() there are no buffers to keep in
            // step, and Start() does its own EnsureRingBuffers.
            if (_ringBufferFftSize != 0)
                EnsureRingBuffers(_options.FftSize);

            // The FFT size sets both the per-tick CPU cost and the record length, so it is the first
            // thing anyone reading a log wants to know when attributing a dropped chunk or a
            // contaminated point — and nothing was recording it. Only on an actual change: the sweep
            // reassigns Options per point, and most of those reassignments change nothing.
            if (previous.FftSize != _options.FftSize || previous.AverageCount != _options.AverageCount)
            {
                logger.LogInformation(
                    "Spectrum analysis now {FftSize} points, {Window} window, {Averaging} x{AverageCount} at hop {Hop:0.##}, "
                        + "weighting {Weighting} (was {PreviousFftSize} points x{PreviousAverageCount})",
                    _options.FftSize, _options.Window, _options.Averaging, _options.AverageCount,
                    _options.AverageHopFraction, DescribeWeighting(_options.Weighting), previous.FftSize, previous.AverageCount);
            }
            else if (previous.Weighting != _options.Weighting)
            {
                logger.LogInformation(
                    "Spectrum weighting now {Weighting} (was {PreviousWeighting})",
                    DescribeWeighting(_options.Weighting), DescribeWeighting(previous.Weighting));
            }
        }
    }

    public void Start(double sampleRateHz, int channelCount)
    {
        _sampleRateHz = sampleRateHz;
        _channelCount = Math.Clamp(channelCount, 1, MaxChannels);
        _seq = 0;
        EnsureRingBuffers(_options.FftSize);

        Interlocked.Exchange(ref _levelMetersRestart, 1);
        Interlocked.Exchange(ref _goniometerRestart, 1);

        // Per acquisition, like the device's own two drop counters and for the same reason: the
        // number is only ever asked whether the measurement on screen can be trusted, which a
        // running total cannot answer. Every runner starts its own acquisition, so each measurement
        // gets a clean count for free.
        hub.ResetDroppedFrames();

        logger.LogInformation(
            "Spectrum pipeline starting at {SampleRateHz:0} Hz, {ChannelCount} ch, {FftSize} points "
                + "({BinHz:0.###} Hz/bin, {RecordMs:0.#} ms record), {Window} window, {Averaging} x{AverageCount} "
                + "at hop {Hop:0.##}, single-shot {SingleShot}, {FrameRateHz} Hz display",
            sampleRateHz, _channelCount, _options.FftSize,
            sampleRateHz / _options.FftSize, _options.FftSize * 1000.0 / sampleRateHz,
            _options.Window, _options.Averaging, _options.AverageCount, _options.AverageHopFraction,
            _options.SingleShot, _options.TargetFrameRateHz);

        // Unconditionally, because EnsureRingBuffers only allocates fresh buffers when the FFT size
        // changed. Restarting at a new sample rate keeps the same size, so without this the first
        // FFTs after the restart analyze samples captured at the *old* rate — see Flush.
        Flush();

        var cts = new CancellationTokenSource();
        _cts = cts;

        // Capture the token by value into a local, not the field, before handing it to Task.Run: the
        // lambda doesn't actually run until the thread pool gets to it, and if StopAsync races in first
        // and nulls _cts (see below), reading the field lazily inside the lambda throws a
        // NullReferenceException instead of observing an already-cancelled token like it should.
        var runCt = cts.Token;
        _worker = Task.Run(() => RunAsync(runCt));
    }

    /// <summary>
    /// What the most recent <see cref="Flush"/> was asked to discard. Test observability only: the
    /// session's stimulus path composes that number from two sources (device latency and the
    /// configured settle time), and this is how a test checks the composition without streaming.
    /// </summary>
    internal int LastFlushDiscardFrames { get; private set; }

    /// <summary>
    /// Discard frames still owed on the first processed channel. Test observability only, for the
    /// one rule that cannot be read off <see cref="LastFlushDiscardFrames"/>: that
    /// <see cref="FlushAfterRangeStep"/> leaves a stimulus discard booked by an *earlier* flush
    /// standing rather than zeroing it.
    /// </summary>
    internal int PendingDiscardFrames => _ringBuffers[0]?.DiscardRemaining ?? 0;

    /// <summary>
    /// Drops every buffered sample and all averaging state, so the next broadcast frame is built
    /// only from samples captured after the change that prompted this call actually reached the wire.
    ///
    /// Call this whenever the signal being analyzed changes discontinuously: a new sample rate, a
    /// generator change, an input-range change. An FFT record that straddles such a change carries
    /// a step, and a step smears the tone across a broad skirt — the "noise floor jumps up and then
    /// settles" artifact, which lasts exactly one buffer-fill. Flushing trades that for a brief
    /// pause in updates (the UI keeps showing the last good frame) while a clean record fills.
    ///
    /// <para><paramref name="discardFrames"/> must be
    /// <see cref="Tonebench.Device.IAnalyzerDevice.StimulusLatencyFrames"/> for any caller flushing
    /// because of a stimulus change, and 0 only when nothing changed on the wire (an acquisition
    /// restart, where there is no stale audio to outrun). Passing 0 for a stimulus change is the
    /// bug this parameter exists for: the flush lands before the change does, so the buffer refills
    /// with pre-change audio and the step ends up inside the first record anyway — measured at up to
    /// +41 dB of broadband floor on a 1 dB amplitude change. Worse, the contaminated record then
    /// becomes average #1, so with 8 averages it stays on screen for eight frames rather than one.
    /// See <see cref="SampleRingBuffer.Reset"/> for the measurements.</para>
    ///
    /// <para>This overwrites the booked discard, which is right for every caller that knows what the
    /// change was and when it happened. The device's own in-band autorange report is neither — use
    /// <see cref="FlushAfterRangeStep"/> there.</para>
    /// </summary>
    public void Flush(int discardFrames = 0)
    {
        LastFlushDiscardFrames = discardFrames;
        FlushCore(discardFrames, keepPendingDiscard: false);
    }

    /// <summary>
    /// The flush for a discontinuity the *device* reports in band — an autorange step, announced on
    /// the first block captured after it (<c>PcmBlock.StartsAfterDiscontinuity</c>). Empties the
    /// window and resets the averagers like any flush, but never <i>reduces</i> a discard already
    /// booked.
    ///
    /// <para>That distinction is the whole method. The news is late by construction: the step's
    /// settle frames have to be consumed and a whole block assembled before the flag can ride out,
    /// so it reaches <c>DeviceSessionService.PumpAsync</c> tens of milliseconds after the register
    /// write returned — measured 47 ms on a QA403 at 192 kHz. A sweep runner has moved on by then:
    /// <c>ThdSweepRunner</c> programs the next point's range and then immediately configures its
    /// tone, and that configure books <c>StimulusLatencyFrames + CaptureDelayFrames</c>. A bare
    /// <see cref="Flush"/> arriving afterwards ran <c>SampleRingBuffer.Reset(0)</c>, which
    /// <i>overwrites</i> the counter, so the discard was deleted and nothing re-booked it: the
    /// point's averages began at the tone step instead of a capture delay later.</para>
    ///
    /// <para>Measured on an EL84 amplifier, 2026-09-29, a 122-point THD-vs-frequency sweep at 0 dBV
    /// (a 6 dBV input range leaves 1 dB of margin, so the hardware step-up backstop trips on
    /// ordinary transients). Both points that followed a range change were wrecked and no others
    /// were: 404.3 Hz read THD 0.0374 % and SNR 34.1 dB against 0.00007 % and 109 dB either side of
    /// it, 1160.2 Hz read 0.0617 % and 31.4 dB, and both showed the fundamental a few tenths of a
    /// dB low — the amplifier's settling transient sitting at the front of the first averaged
    /// record, which the configured 300 ms capture delay existed to exclude.</para>
    /// </summary>
    public void FlushAfterRangeStep() => FlushCore(0, keepPendingDiscard: true);

    /// <summary>
    /// Empties the window and arms a record that starts at a chosen place in the stream: at the
    /// next frame congruent to <paramref name="startFrame"/> modulo <paramref name="periodFrames"/>,
    /// or straight away when <paramref name="startFrame"/> is null. The record is the first
    /// <see cref="SpectrumPipelineOptions.FftSize"/> frames from there, held rather than replaced
    /// by newer audio. Returns the record's start on <see cref="RetainedRecordStartFrame"/>'s clock.
    ///
    /// <para><b>For a periodic stimulus on two clocks.</b> A chirp record is analysed on the premise
    /// that it holds exactly one period, and on a split bench it does not: at -83 ppm a 131 072-frame
    /// record at 192 kHz holds 11 frames less than the 131 083 the played period comes back as, so
    /// every record has a seam where it starts, and a seam in the middle of the sweep reads as a dip
    /// of up to 21 dB at whatever frequency the chirp had there. Started at the chirp's wrap, the
    /// seam falls inside the 5 ms fade where the stimulus is nearly zero. See
    /// <c>ChirpRecordAligner</c>.</para>
    ///
    /// <para>No discard is owed for a stimulus change -- this is for records after the throwaway, on
    /// an unchanged stimulus -- so the only discard is the wait for the chosen frame, at most one
    /// period.</para>
    /// </summary>
    internal long FlushForRecordAt(long? startFrame, int periodFrames)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(periodFrames);
        LastFlushDiscardFrames = 0;
        return FlushCore(0, keepPendingDiscard: false, startFrame, periodFrames, holdWhenFull: true);
    }

    /// <summary>
    /// Where the retained record starts, on the pipeline's own count of frames delivered -- the clock
    /// <see cref="FlushForRecordAt"/> takes. Null with nothing retained. Exact while no frames were
    /// lost before <see cref="Enqueue"/>; a dropped chunk is a frame this count never saw.
    /// </summary>
    internal long? RetainedRecordStartFrame
    {
        get
        {
            lock (_retainedLock)
            {
                for (int ch = 0; ch < MaxChannels; ch++)
                {
                    if (_retained[ch].AmpPower is not null && _retained[ch].RecordStartFrame >= 0)
                        return _retained[ch].RecordStartFrame;
                }

                return null;
            }
        }
    }

    private long FlushCore(
        int discardFrames, bool keepPendingDiscard,
        long? alignStartFrame = null, int alignPeriodFrames = 0, bool holdWhenFull = false)
    {
        // Before anything else, so a tick already running is guaranteed to see the new value by the
        // time it reaches its commit check.
        Interlocked.Increment(ref _flushGeneration);

        // A flush is where an impulse-response file is looked at again -- see _resolvedKernels.
        Volatile.Write(ref _resolvedKernels, null);

        // The analysis filters are reset here and their settling is added to the discard, which is
        // two halves of one rule: a filter that kept its state would put the OLD stimulus's ringing
        // at the front of the new record, and one reset without the extra discard would put its own
        // start-up transient there instead. Both are the fault the capture delay exists for,
        // arriving from inside the filter. Added rather than max'd -- the DUT settles and the
        // filter settles, one after the other, on the same signal.
        discardFrames += InputFilterSettleFrames();

        long epochStart;

        // Reset the buffers as one set, for the same reason Enqueue appends as one and ProcessTick
        // snapshots as one (see _sampleSetLock): a snapshot that caught this loop half-done would
        // pair a freshly-emptied channel against one still holding the previous epoch's audio.
        lock (_sampleSetLock)
        {
            // Inside the lock, not above it: a resize swaps this array under the same lock, so the
            // set reset here is the one a block will next be appended to and not one a concurrent
            // resize has already finished copying the discard out of.
            var ringBuffers = _ringBuffers;

            // Computed here, against the frame count as it stands under the lock, so no block can
            // arrive between reading the count and booking the discard that depends on it.
            if (alignStartFrame is { } target)
            {
                long earliest = _framesEnqueuedTotal + discardFrames;
                long wait = ((target - earliest) % alignPeriodFrames + alignPeriodFrames) % alignPeriodFrames;
                discardFrames += (int)wait;
            }

            for (int ch = 0; ch < MaxChannels; ch++)
                ringBuffers[ch]?.Reset(discardFrames, keepPendingDiscard, holdWhenFull);

            // Inside the same lock as the resets, so a block cannot be counted against the epoch it
            // was not appended to: Enqueue takes this lock for its own append loop.
            Interlocked.Exchange(ref _framesSinceFlush, 0);

            // What this epoch still owes, read off the buffers rather than off the argument: a
            // range-step flush keeps a discard an earlier flush booked, so its own argument (0) is
            // not what the next record waits behind. See CaptureProgress.
            _discardOwedAtLastFlush = discardFrames;
            foreach (var rb in ringBuffers)
            {
                if (rb is not null)
                {
                    _discardOwedAtLastFlush = rb.DiscardRemaining;
                    break;
                }
            }

            _epochWriteStartFrame = _framesEnqueuedTotal + _discardOwedAtLastFlush;
            epochStart = _epochWriteStartFrame;
        }

        for (int ch = 0; ch < MaxChannels; ch++)
        {
            _ampAveragers[ch].Reset();
            _psdAveragers[ch].Reset();
            Volatile.Write(ref _singleShotHeld[ch], false);
            // Reset() restarts SamplesWritten at 0, so a value carried over from the previous epoch
            // would sit above it and stall the hop gate permanently.
            Volatile.Write(ref _lastAverageWritten[ch], 0);
        }

        lock (_retainedLock)
        {
            for (int ch = 0; ch < MaxChannels; ch++)
                _retained[ch] = new RetainedSpectrum();
        }

        // The records either side of a flush are not comparable -- a new stimulus, range or rate is
        // exactly the "the floor moved" the trigger looks for. Without this every generator change
        // would write a capture.
        diagnostics?.ResetBaseline();
        return epochStart;
    }

    /// <summary>
    /// True once every channel this pipeline is processing has finished its
    /// <see cref="SpectrumPipelineOptions.SingleShot"/> capture and held — the server-side
    /// equivalent of a client watching for <see cref="StreamFlags.Held"/> on the meters frame.
    ///
    /// This is what <c>ThdSweepRunner</c> awaits between sweep points: it needs "the averages for
    /// this frequency are complete" without being a WebSocket client of its own. Always false while
    /// <c>SingleShot</c> is off (a free-running pipeline never completes), and cleared by
    /// <see cref="Flush"/> — so the arming sequence is "set SingleShot, then Flush", and this stays
    /// false until the capture that flush armed is done.
    ///
    /// A channel that is not processed cannot hold and is skipped, matching
    /// <see cref="ProcessTick"/>; if neither channel is processed there is nothing to wait for and
    /// this is false rather than vacuously true, so a misconfigured sweep times out loudly instead
    /// of silently recording empty points.
    /// </summary>
    public bool SingleShotComplete
    {
        get
        {
            var options = _options;
            if (!options.SingleShot)
                return false;

            bool any = false;
            for (int ch = 0; ch < _channelCount; ch++)
            {
                bool enabled = ch == 0 ? options.ProcessLeft : options.ProcessRight;
                if (!enabled)
                    continue;

                any = true;
                if (!Volatile.Read(ref _singleShotHeld[ch]))
                    return false;
            }

            return any;
        }
    }

    /// <summary>
    /// How close to an input range's full scale a record's peak may come before the capture is
    /// called over range. The range is a sine's RMS at full scale and the peak is RMS-referenced
    /// (<see cref="SpectrumMeters.AnalyzerPeakDbv"/>), so the two compare directly; half a decibel
    /// is inside the 3 dB the rangers trip at, so on an auto-ranged bench a record only gets here
    /// when the ranger had no wider rung to go to, or was not allowed to step.
    /// </summary>
    public const double InputOverRangeMarginDb = 0.5;

    /// <summary>
    /// Whether this retained record's peak, as the analyzer's own input saw it (external gain put
    /// back), reached the input range's full scale. Of the <b>record</b>: on a QA403 the ranger's
    /// step-up flushes the record that tripped it, so a flag kept for the run would be lit on every
    /// auto-ranged one. The peak is taken after the analysis filter, which a chain that cuts what
    /// clipped could hide -- the one case this can miss.
    /// </summary>
    private static bool IsInputOverRange(RetainedSpectrum retained) =>
        retained.Capture is { } capture
        && retained.AmpPower is not null
        && retained.PeakDbv + retained.ExternalGainDb >= capture.InputRangeDbv - InputOverRangeMarginDb;

    /// <summary>
    /// Whether any retained record is over range -- see <see cref="IsInputOverRange"/>. Read by the
    /// device status on every poll, so a field read under the lock and nothing else.
    /// </summary>
    public bool RetainedInputOverRange
    {
        get
        {
            lock (_retainedLock)
            {
                for (int ch = 0; ch < MaxChannels; ch++)
                {
                    if (IsInputOverRange(_retained[ch]))
                        return true;
                }

                return false;
            }
        }
    }

    /// <summary>
    /// The last full-resolution spectrum retained per channel, for a "save current capture"
    /// action -- deliberately unrelated to the ~1600-column decimated display frames this
    /// pipeline broadcasts. Empty before the first tick or right after <see cref="Flush"/>; a
    /// channel with <see cref="SpectrumPipelineOptions.ProcessLeft"/>/<c>ProcessRight</c> off is
    /// simply absent, same as it is from the live broadcast.
    ///
    /// Gated only on the trace itself (<c>AmpPower</c>), not on <c>Meters</c> -- a tick that found
    /// no fundamental in band still produced a perfectly good spectrum (see
    /// <see cref="SpectrumSnapshot.Meters"/>), and requiring Meters here used to make "Save" fail
    /// with "No spectrum has been captured yet." even while a trace was clearly on screen.
    ///
    /// Deliberately not called on every tick's hot path: it converts the retained peak-volts^2
    /// trace to dBV here, on the caller's thread, rather than in <see cref="ProcessChannel"/> --
    /// see <see cref="_retained"/>.
    /// </summary>
    public SpectrumSnapshot[] LatestSnapshots()
    {
        lock (_retainedLock)
        {
            List<SpectrumSnapshot>? result = null;

            for (int ch = 0; ch < MaxChannels; ch++)
            {
                var retained = _retained[ch];
                if (retained.AmpPower is null)
                    continue;

                var dbv = new double[retained.AmpPower.Length];
                for (int i = 0; i < dbv.Length; i++)
                    dbv[i] = SpectrumRecordAnalyzer.PowerToDbv(retained.AmpPower[i]);

                (result ??= []).Add(new SpectrumSnapshot(
                    ch == 0 ? StreamChannel.Left : StreamChannel.Right, retained.Seq, retained.CapturedUtc,
                    retained.SampleRateHz, retained.BinSizeHz, retained.FftSize,
                    retained.Window, retained.Sums, dbv, retained.Meters, retained.PreviewFft, retained.PreviewScope,
                    retained.Complex, retained.Noise, retained.Weighting,
                    retained.Averaging, retained.AverageCount, retained.AveragesTaken, retained.Capture,
                    IsInputOverRange(retained), retained.Microphone, retained.ToneBreak));
            }

            return result?.ToArray() ?? [];
        }
    }

    /// <summary>
    /// Points the retained snapshot at the measurement now on screen: the slot in use is parked
    /// under the owner it belonged to, and whatever <paramref name="owner"/> had parked becomes the
    /// live slot. Returns false when nothing moved.
    ///
    /// <para><b>Why the server has to know this at all.</b> There is one pipeline and one retained
    /// snapshot, and every run writes it — a sweep, an impedance calibration, anything (see
    /// measurements/liveOwner.ts). So the client used to answer "two FFT measurements must not show
    /// each other's capture" by <i>clearing</i> it on every switch between them, which is also what
    /// lost the first one's trace: switch to the second and the first was gone for good (reported
    /// 2026-10-16). Keeping each measurement's display client-side is most of the fix, but
    /// <b>Save measurement result</b> writes this snapshot, so a restored display over somebody
    /// else's snapshot is the 2026-09-27 bug again — Save storing another measurement's capture.
    /// Parking the snapshot with it is what makes the restored display real.</para>
    ///
    /// <para>Switching <b>from</b> a null owner adopts the current slot rather than parking it:
    /// that is the state a fresh process is in, and a capture made before any measurement was open
    /// belongs to the first one that claims it — the same rule the client applies to an unowned
    /// display. Switching <b>to</b> null parks and leaves the slot empty.</para>
    ///
    /// <para>Called on every measurement switch whatever the kinds involved, and that breadth is
    /// the point: a sweep selected between two FFT measurements writes this snapshot too, and
    /// leaving the owner behind while it ran would hand the first measurement the sweep's last
    /// point. Capped at <see cref="MaxParkedRetention"/>.</para>
    /// </summary>
    public bool SwitchRetentionOwner(string? owner)
    {
        lock (_retainedLock)
        {
            if (_retentionOwner == owner)
                return false;

            if (_retentionOwner is { } previous)
            {
                // Only a slot with something in it: parking empties, so parking an empty one would
                // evict a real capture to store nothing.
                if (_retained.Any(r => r.AmpPower is not null))
                {
                    if (!_parkedRetention.ContainsKey(previous))
                        _parkedOrder.Add(previous);
                    _parkedRetention[previous] = [.. _retained];

                    while (_parkedOrder.Count > MaxParkedRetention)
                    {
                        _parkedRetention.Remove(_parkedOrder[0]);
                        _parkedOrder.RemoveAt(0);
                    }
                }
                else
                {
                    // Nothing to park, but the previous owner's stale slot must not outlive the
                    // capture it described -- a Clear or a Flush is exactly this case.
                    if (_parkedRetention.Remove(previous))
                        _parkedOrder.Remove(previous);
                }

                // Fresh instances, because UpdateRetainedSnapshot mutates the slot it finds in
                // place and reuses its arrays: handing the same objects to the next capture would
                // rewrite what was just parked.
                for (int ch = 0; ch < MaxChannels; ch++)
                    _retained[ch] = new RetainedSpectrum();
            }

            // Outside the park, so a measurement selected while the owner is null (a fresh process,
            // or a project that was closed and reopened) still gets its own capture back. Its
            // parked slot beats the unowned one in the slot: a capture made with no measurement
            // open belongs to nobody, and this one is demonstrably that measurement's.
            if (owner is not null && _parkedRetention.Remove(owner, out var adopted))
            {
                _parkedOrder.Remove(owner);
                for (int ch = 0; ch < MaxChannels; ch++)
                    _retained[ch] = adopted[ch];
            }

            _retentionOwner = owner;
            return true;
        }
    }

    /// <summary>The measurement the retained snapshot belongs to, or null -- see <see cref="SwitchRetentionOwner"/>.</summary>
    public string? RetentionOwner
    {
        get { lock (_retainedLock) return _retentionOwner; }
    }

    /// <summary>
    /// Drops the retained capture held for <paramref name="owner"/>, because that measurement has
    /// stopped existing — the trash's permanent delete and Empty trash, through
    /// <c>POST /api/runs/forget</c>. The runners' <c>ForgetOwner</c> is the same step for a run;
    /// this is the snapshot, and it is the larger of the two by an order of magnitude (see
    /// <see cref="MaxParkedRetention"/> for the arithmetic).
    ///
    /// <para>The <b>live</b> slot is emptied as well when it is that owner's, and that half is
    /// about correctness rather than memory: an owned slot is nobody's business but its owner's,
    /// while an unowned one is adopted by the next measurement to arrive
    /// (<see cref="SwitchRetentionOwner"/>). Left in place, a destroyed measurement's capture
    /// would be handed to whichever measurement was selected next — and <b>Save measurement
    /// result</b> writes this snapshot, so it would be stored there. That is the 2026-09-27 fault
    /// by a new route.</para>
    /// </summary>
    /// <returns>True when the live slot was emptied, so a caller can tell the client to redraw.</returns>
    public bool ForgetRetentionOwner(string owner)
    {
        lock (_retainedLock)
        {
            if (_parkedRetention.Remove(owner))
                _parkedOrder.Remove(owner);

            if (_retentionOwner != owner)
                return false;

            // Fresh instances rather than emptying these, for SwitchRetentionOwner's own reason:
            // UpdateRetainedSnapshot mutates the slot it finds and reuses its arrays.
            for (int ch = 0; ch < MaxChannels; ch++)
                _retained[ch] = new RetainedSpectrum();

            _retentionOwner = null;
            return true;
        }
    }

    /// <summary>
    /// Rebuilds one client's spectrum frames from the retained snapshot and sends them, so that
    /// zooming a <b>stopped</b> capture resolves more of it instead of showing the same columns
    /// larger.
    ///
    /// <para>While a capture is running the client's window is honoured by the next tick
    /// (<see cref="BroadcastSpectrumFrame"/>), but a stopped pipeline produces no ticks at all, so
    /// the chart kept whatever overview frame happened to arrive last — with the full-resolution
    /// trace sitting unused in <see cref="_retained"/> the whole time. That trace is exactly what
    /// <see cref="BuildSpectrumFrame"/> needs, and this is one encode per user gesture rather than
    /// per tick, so <b>no <see cref="ZoomedFrameMinFactor"/> applies here</b>: any zoom at all earns
    /// its frame. A null <paramref name="viewport"/> rebuilds the overview, or zooming back out
    /// would leave the last zoomed frame on screen.</para>
    ///
    /// <para>A no-op while the worker is running: the tick is about to send a better frame anyway,
    /// and a second frame carrying a <see cref="RetainedSpectrum.Seq"/> the client has already seen
    /// is how a tick comes to look torn. Same for <see cref="SendRetainedSnapshotTo"/>.</para>
    ///
    /// <para><b>Every retained channel, never just one.</b> The client draws R only when R's point
    /// count and zoom flag match L's — the guard that covers the one live tick where L has switched
    /// windows and R has not (SpectrumChart's <c>computeFrame</c>) — so re-sending L alone would
    /// take R off the chart until the next RUN.</para>
    /// </summary>
    public void ResendRetainedTo(Guid clientId, SpectrumViewport? viewport) =>
        SendRetained(clientId, viewport, withFigures: false);

    /// <summary>
    /// Pushes the whole retained snapshot — trace, noise figures and meters — to a client that has
    /// just connected, so that reloading the page while stopped shows the capture that is there
    /// instead of an empty chart until the next RUN.
    ///
    /// <para>Frames only ever left on a tick, so a new client saw nothing at all until one ran: on
    /// a stopped pipeline, never. The snapshot is the same one Save writes, so what comes back is
    /// what the chart had before the reload.</para>
    ///
    /// <para>The figures come too, in the tick's own order — <b>noise before spectrum</b>, because
    /// the client stamps each spectrum frame with the ENBW of the most recent noise frame and that
    /// is what converts it to dBV/√Hz; a trace restored without it would be drawn at the wrong
    /// level in that unit. Meters follow, carrying the harmonics, the other peaks and any IMD or
    /// multitone reading, so the tiles and tables come back with the trace rather than sitting
    /// empty beside it.</para>
    ///
    /// <para>What does not come back is the oscilloscope: the snapshot keeps no time-domain
    /// samples (see <see cref="RetainedSpectrum"/>), so the scope stays empty until the next RUN.
    /// Deliberate — retaining a second copy of the record for a view that is only meaningful live
    /// would cost more than it buys.</para>
    /// </summary>
    public void SendRetainedSnapshotTo(Guid clientId) =>
        SendRetained(clientId, viewport: null, withFigures: true);

    /// <summary>
    /// The same snapshot, to every attached client at once, at the span they would see on a fresh
    /// connection. Used by <see cref="ReanalyseRetained"/>: a re-analysis changes figures that are
    /// already on screen, so there is no one client to send them to.
    ///
    /// <para>It gives up any zoom a client had dragged, which is the one thing it costs -- the
    /// chart asks for its window back on the next viewport message, and the alternative is
    /// remembering a window per client purely so a settings change can honour it.</para>
    /// </summary>
    public void BroadcastRetained() => SendRetained(clientId: null, viewport: null, withFigures: true);

    /// <summary>
    /// Re-runs the analysis on the retained capture under the options now in force, and pushes the
    /// result to every attached client.
    ///
    /// <para>Without it, a stopped capture's figures were whatever its record produced when it was
    /// analysed, so ticking <b>Exclude mains hum</b>, changing the weighting or moving the
    /// measurement bandwidth while stopped changed nothing on screen -- not the tiles, and not even
    /// the qualifier that says which of them applied. The setting had taken effect; the only way to
    /// see it was to run again, which reads as a control that does nothing. Reported from the bench
    /// on 2026-11-25 against the mains notch, and true of the weighting since it was written.</para>
    ///
    /// <para><b>No-op while running</b>, like <see cref="SendRetained"/>, and for two reasons: the
    /// next tick analyses under the new options anyway, and this would race the worker for the very
    /// slots it is writing.</para>
    ///
    /// <para>The retained trace carries the weighting it was captured with -- ProcessChannel weights
    /// <c>ampPower</c> in place -- so that is divided back out before the current one goes on. Exact
    /// except where the old gain was <b>zero</b>, which is reachable: A-weighting really is zero at
    /// DC. Those bins are left at zero rather than turned into infinities, which is honest (what was
    /// multiplied by zero is not coming back) and costs nothing, since they sit below the first
    /// drawn bin and below every measurement band. The old gains are built into a buffer of their
    /// own through <see cref="PowerGainsFor"/> rather than <see cref="ResolvePowerGain"/>, whose
    /// cache holds exactly one table -- resolving the current spec would overwrite the captured
    /// one and leave the earlier span pointing at the wrong numbers.</para>
    ///
    /// <para>One thing it cannot undo: a user weighting table re-imported since the capture means
    /// the division uses today's table rather than the one that was applied. That trace was already
    /// wrong before this ran, and running the measurement again is the answer.</para>
    /// </summary>
    public void ReanalyseRetained()
    {
        if (_worker is not null)
            return;

        var options = Options;
        bool any = false;

        lock (_retainedLock)
        {
            for (int ch = 0; ch < MaxChannels; ch++)
            {
                var retained = _retained[ch];
                if (retained.AmpPower is not { Length: >= 3 } ampPower)
                    continue;
                if (retained.BinSizeHz <= 0.0 || retained.SampleRateHz <= 0.0)
                    continue;

                int specLen = ampPower.Length;
                double sampleRateHz = retained.SampleRateHz;
                double binSizeHz = retained.BinSizeHz;
                var sums = retained.Sums;

                double[]? capturedGain = PowerGainsFor(retained.Weighting, specLen, binSizeHz);
                double[]? currentGain = PowerGainsFor(options.Weighting, specLen, binSizeHz);

                // The microphone the trace was corrected through, and the one in force now. Built
                // from the captured *entry*, so what is divided out is exactly what was applied.
                var capturedMicrophone = MicrophoneTablesFor(retained.Microphone, specLen, binSizeHz);
                var currentEntry = options.IgnoreMicrophone ? null : microphones?.InForce(ch)?.Entry;
                var currentMicrophone = MicrophoneTablesFor(currentEntry, specLen, binSizeHz);

                double[] raw = ArrayPool<double>.Shared.Rent(specLen);
                double[] psdBuf = ArrayPool<double>.Shared.Rent(specLen);
                double[] psdWeightedBuf = ArrayPool<double>.Shared.Rent(specLen);
                try
                {
                    var rawSpan = raw.AsSpan(0, specLen);
                    for (int i = 0; i < specLen; i++)
                        rawSpan[i] = capturedGain is null ? ampPower[i]
                            : capturedGain[i] > 0.0 ? ampPower[i] / capturedGain[i]
                            : 0.0;

                    // Off with the microphone that was applied and on with the current one. Neither
                    // table is ever zero (a correction is a finite number of decibels), so unlike the
                    // weighting nothing is lost dividing out. "raw" is then the corrected but
                    // unweighted trace, which is what the PSD below has to be built from.
                    if (capturedMicrophone is not null || currentMicrophone is not null)
                    {
                        for (int i = 0; i < specLen; i++)
                        {
                            double value = rawSpan[i];
                            if (capturedMicrophone is { } before)
                                value /= before.PowerGain[i];
                            if (currentMicrophone is { } after)
                                value *= after.PowerGain[i];
                            rawSpan[i] = value;
                        }

                        if (retained.Complex is { } dft && dft.Length == specLen)
                        {
                            for (int k = 0; k < specLen; k++)
                            {
                                var value = dft[k];
                                if (capturedMicrophone is { } before)
                                    value /= before.Correction[k];
                                if (currentMicrophone is { } after)
                                    value *= after.Correction[k];
                                dft[k] = value;
                            }
                        }
                    }

                    // The stored trace is the weighted one, as a tick's is -- the display, Save and
                    // the sweep preview all read it expecting that.
                    for (int i = 0; i < specLen; i++)
                        ampPower[i] = currentGain is null ? rawSpan[i] : rawSpan[i] * currentGain[i];

                    var psd = PsdSpectrum.FromAmplitudePower(
                        rawSpan, sampleRateHz, binSizeHz, sums, psdBuf.AsSpan(0, specLen));
                    var psdWeighted = currentGain is null
                        ? psd
                        : PsdSpectrum.FromAmplitudePower(
                            ampPower.AsSpan(0, specLen), sampleRateHz, binSizeHz, sums, psdWeightedBuf.AsSpan(0, specLen));

                    var meters = SpectrumRecordAnalyzer.ComputeMeters(
                        psd, psdWeighted, retained.PeakDbv, retained.TotalRmsDbv, options,
                        retained.AveragesTaken, retained.ExternalGainDb);
                    var noise = SpectrumRecordAnalyzer.WithMainsLines(
                        SpectrumRecordAnalyzer.ComputeNoiseFigures(psdWeighted, meters, sums.EnbwHz(sampleRateHz), options),
                        psd, options);

                    retained.Meters = meters;
                    retained.Noise = noise;
                    retained.Weighting = options.Weighting;
                    retained.Microphone = currentEntry;
                    any = true;
                }
                finally
                {
                    ArrayPool<double>.Shared.Return(psdWeightedBuf);
                    ArrayPool<double>.Shared.Return(psdBuf);
                    ArrayPool<double>.Shared.Return(raw);
                }
            }
        }

        if (any)
            BroadcastRetained();
    }

    /// <summary>
    /// The per-bin power gains of <paramref name="spec"/>, or null when it weighs nothing, in a
    /// buffer of its own.
    ///
    /// <para>Deliberately not <see cref="ResolvePowerGain"/>, which caches one table and returns a
    /// span into it: a caller that needs two specs at once -- the capture's and the current one --
    /// would find the first span rewritten by the second call, with nothing to say so.</para>
    /// </summary>
    private double[]? PowerGainsFor(WeightingSpec spec, int specLen, double binSizeHz)
    {
        var curve = BuildCurve(spec, userWeighting);
        if (curve is null)
            return null;

        var gains = new double[specLen];
        WeightingTable.FillPowerGains(curve, binSizeHz, gains);
        return gains;
    }

    /// <summary>
    /// The correction tables for <paramref name="entry"/> in buffers of their own, or null for no
    /// microphone -- <see cref="PowerGainsFor"/>'s arrangement and for its reason: a re-analysis needs
    /// two microphones' tables at once, and the per-channel cache holds one.
    /// </summary>
    private static AppliedMicrophone? MicrophoneTablesFor(MicrophoneEntry? entry, int specLen, double binSizeHz)
    {
        if (entry is null)
            return null;
        var correction = new Complex[specLen];
        var powerGain = new double[specLen];
        FillMicrophoneTables(new MicrophoneCorrection(entry.Points), binSizeHz, correction, powerGain);
        return new AppliedMicrophone(entry, correction, powerGain);
    }

    private void SendRetained(Guid? clientId, SpectrumViewport? viewport, bool withFigures)
    {
        if (_worker is not null)
            return;

        // One client, or everyone -- see BroadcastRetained.
        void Emit(byte[] frame)
        {
            if (clientId is { } id)
                hub.Send(id, frame);
            else
                hub.Broadcast(frame);
        }

        int maxColumns = Options.DisplayColumns;
        double displayLoFreqHz = Options.DisplayLoFreqHz;

        lock (_retainedLock)
        {
            for (int ch = 0; ch < MaxChannels; ch++)
            {
                var retained = _retained[ch];
                if (retained.AmpPower is null || retained.BinSizeHz <= 0.0)
                    continue;

                int specLen = retained.AmpPower.Length;
                if (specLen < 3)
                    continue;

                var channel = ch == 0 ? StreamChannel.Left : StreamChannel.Right;

                // Ahead of the spectrum frame it describes, exactly as a tick sends them.
                if (withFigures && retained.Noise is { } noise)
                {
                    Emit(StreamFrame.EncodeNoiseFigures(channel, retained.Seq, noise, held: false));
                    if (noise.MainsLines is { } mainsLines)
                        Emit(StreamFrame.EncodeMainsLines(channel, retained.Seq, mainsLines, held: false));
                }

                int overviewLoBin = Math.Clamp((int)Math.Round(displayLoFreqHz / retained.BinSizeHz), 1, specLen - 2);

                // No <see cref="ZoomedFrameMinFactor"/> here — any real zoom earns its frame, as
                // the remarks above say — but a window that resolves to the overview's own bins is
                // not a zoom at all, and must not be flagged as one. The chart's panel window
                // routinely does: its From is a round 10 Hz while the overview's first column
                // centre is the bin below it (9.03 Hz at 65536 points / 192 kHz), so "covers the
                // whole span" reads false by one bin and the chart reports a viewport although
                // nothing is zoomed. Flagged Zoomed, that frame tells the client not to take its
                // axis from it — and a stopped capture's store then holds nothing that describes
                // the full span, which is half of the empty-chart bug in overviewSpan.ts.
                bool zoomed = ResolveWindowBins(
                        viewport, retained.BinSizeHz, specLen, overviewLoBin, out int loBin, out int hiBin)
                    && (loBin > overviewLoBin || hiBin < specLen - 1);
                if (!zoomed)
                {
                    loBin = overviewLoBin;
                    hiBin = specLen - 1;
                }

                Emit(BuildSpectrumFrame(
                    channel, retained.Seq, retained.AmpPower, retained.BinSizeHz, loBin, hiBin, maxColumns, zoomed));

                if (!withFigures || retained.Meters is not { } meters)
                    continue;

                // `held: false` throughout: the snapshot does not record whether the capture that
                // produced it was a single shot, and that flag means "your SINGLE has completed" —
                // a claim this is in no position to make to a client that was not there for it.
                Emit(StreamFrame.EncodeMeters(
                    channel, retained.Seq, meters.FundamentalFreqHz, meters.BinSizeHz,
                    meters.ThdPercent, meters.ThdNPercent, meters.SnrDb, meters.FundamentalDbv,
                    meters.NoiseFloorDbv, meters.PeakDbv, meters.TotalRmsDbv, meters.Harmonics,
                    meters.OtherPeaks, (uint)meters.AveragesTaken, held: false));

                if (meters.Intermodulation is { } intermodulation)
                    Emit(StreamFrame.EncodeIntermodulation(channel, retained.Seq, intermodulation, held: false));
                if (meters.Multitone is { } multitone)
                    Emit(StreamFrame.EncodeMultitone(channel, retained.Seq, multitone, held: false));
            }
        }
    }

    public async Task StopAsync()
    {
        var cts = _cts;
        var worker = _worker;
        _cts = null;
        _worker = null;

        if (cts is null)
            return;

        cts.Cancel();
        try
        {
            if (worker is not null)
                await worker.ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            // Expected.
        }
        finally
        {
            cts.Dispose();
        }

        // The transport's own drop counter, which until now reached the status bar and nothing else
        // -- so a log file sent in could not say that a tick had been torn apart on the way to the
        // browser. That is the other half of the oscilloscope's "flickering, and it says no
        // fundamental to remove": one tick's frames are a set the client pairs by seq, and an
        // eviction loses a member of that set while the measurement itself stays sound. Max and
        // total, because one wedged tab says nothing about the others, and at the end of the
        // acquisition the numbers describe, since they are reset by Start.
        var (droppedMax, droppedTotal) = hub.DroppedFrames();
        if (droppedTotal > 0)
        {
            logger.LogWarning(
                "Display frames evicted this acquisition: {Max} from the worst client, {Total} over all clients. "
                    + "The measurement is unaffected -- this is the WebSocket queue, not the sample stream -- but a "
                    + "torn tick can leave the oscilloscope or a metrics table showing a neighbouring tick's data",
                droppedMax, droppedTotal);
        }
    }

    /// <summary>
    /// Feeds one acquisition block's samples into the per-channel ring buffers. Takes ownership
    /// of <paramref name="block"/> — disposes it before returning, per <c>PcmBlock</c>'s contract.
    /// </summary>
    /// <param name="inputFullScaleDbv">
    /// Each input's digital full scale on the range these samples were taken on, RMS-referenced, for
    /// the level meters' dBFS. Empty where the caller has none, and dBFS then reads against 0 dBV.
    /// </param>
    /// <param name="streamBroke">The first sample does not follow the last one of the block before.</param>
    public void Enqueue(PcmBlock block, ReadOnlySpan<double> inputFullScaleDbv = default, bool streamBroke = false)
    {
        using (block)
        {
            EnsureRingBuffers(_options.FftSize);

            int channelCount = Math.Min(block.ChannelCount, MaxChannels);

            // Before the set lock, because designing a cascade is not something to do while the
            // acquisition drain loop is waiting on it. Answers null when nothing is filtered, which
            // is what keeps the unfiltered append below exactly what it was.
            var processors = EnsureInputProcessors(out bool filterChanged);

            // A chain that changed while running is a discontinuity in what is being measured, the
            // same as a stimulus or a range change, and gets the same answer -- see
            // FlushOnFilterChange.
            if (filterChanged)
                FlushOnFilterChange();

            bool metering = BeginLevelMeters(block, streamBroke);
            bool goniometer = BeginGoniometer(block, streamBroke);

            // One lock around the whole set, so a snapshot never sees this block in some channels'
            // buffers and not others -- see _sampleSetLock. Taken after EnsureRingBuffers, which
            // needs _ringBufferLock and must not nest inside this one.
            lock (_sampleSetLock)
            {
                // Read inside the lock -- see _sampleSetLock -- so a block is never appended to a
                // set a resize has just replaced.
                var ringBuffers = _ringBuffers;

                for (int ch = 0; ch < channelCount; ch++)
                {
                    // The external input gain is undone here and nowhere else: everything past
                    // this line reads the DUT's volts. What input ranging needs -- the analyzer's
                    // own volts -- is put back on SpectrumMeters.AnalyzerPeakDbv, see ComputeMeters.
                    double scale = externalGain?.LinearScale(ch) ?? 1.0;

                    // Null where there is nothing to do, which EnsureInputProcessors answers
                    // for: an unfiltered channel takes AppendInterleaved, the path this class had
                    // before any of this existed, with no scratch and no per-sample call.
                    if (processors?[ch] is { } processor)
                        AppendFiltered(ringBuffers[ch], processor, block, ch, scale);
                    else
                        ringBuffers[ch]?.AppendInterleaved(block.Samples, ch, block.ChannelCount, scale);

                    // The inputs being analysed, like every other reading on that screen, and the
                    // filtered samples where there is a filter: they are in the scratch until the
                    // next channel takes it.
                    bool filtered = processors?[ch] is not null && ringBuffers[ch] is not null;
                    var analysed = filtered ? _inputScratch.AsSpan(0, block.FrameCount) : default;
                    if (metering && (ch == 0 ? _options.ProcessLeft : _options.ProcessRight))
                    {
                        _levelMeters.Write(
                            ch, block.Samples, block.ChannelCount, scale, analysed,
                            ch < inputFullScaleDbv.Length ? inputFullScaleDbv[ch] : 0.0);
                    }

                    // Both inputs whichever are analysed: a direction takes two. See GoniometerTap.
                    if (goniometer)
                        _goniometer.Write(ch, block.Samples, block.ChannelCount, scale, analysed);
                }

                // Counted whether or not a discard swallowed them, and whether or not any channel is
                // being processed: this is delivery, not analysis.
                Interlocked.Add(ref _framesSinceFlush, block.FrameCount);
                _framesEnqueuedTotal += block.FrameCount;
            }

            if (metering)
            {
                _levelMeters.EndBlock(block.FrameCount, (ch, figures) =>
                    hub.SendToMeterClients(StreamFrame.EncodeLevelMeters((StreamChannel)ch, _levelMeterSeq++, figures)));
            }

            if (goniometer)
            {
                _goniometer.EndBlock(block.FrameCount, (reading, intervalS) =>
                    hub.SendToGoniometerClients(StreamFrame.EncodeGoniometer(_goniometerSeq++, reading, intervalS)));
            }
        }
    }

    /// <summary>
    /// Whether this block goes to the level meters, with them put in order for it: from rest at the
    /// start of an acquisition and when the tab comes back on screen, since nobody watched the
    /// stream in between, and told where the stream broke.
    /// </summary>
    private bool BeginLevelMeters(PcmBlock block, bool streamBroke)
    {
        bool shown = hub.AnyClientShowsMeters && block.SampleRateHz >= 8000.0;
        bool restart = Interlocked.Exchange(ref _levelMetersRestart, 0) != 0;
        if (shown && (restart || !_levelMetersRunning))
            _levelMeters.Reset();
        _levelMetersRunning = shown;
        if (!shown)
            return false;

        _levelMeters.BeginBlock(block.SampleRateHz);
        if (streamBroke)
            _levelMeters.Break();
        return true;
    }

    /// <summary><see cref="BeginLevelMeters"/> for the goniometer, which needs two inputs besides.</summary>
    private bool BeginGoniometer(PcmBlock block, bool streamBroke)
    {
        bool shown = hub.AnyClientShowsGoniometer && block.ChannelCount >= 2 && block.SampleRateHz >= 8000.0;
        bool restart = Interlocked.Exchange(ref _goniometerRestart, 0) != 0;
        if (shown && (restart || !_goniometerRunning))
            _goniometer.Reset();
        _goniometerRunning = shown;
        if (!shown)
            return false;

        _goniometer.BeginBlock(block.SampleRateHz);
        if (streamBroke)
            _goniometer.Break();
        return true;
    }

    /// <summary>
    /// De-interleaves, scales and filters one channel of a block, then appends it.
    ///
    /// <para><b>Every sample goes through the cascade, including the ones the ring buffer is about
    /// to discard.</b> Those are real signal -- the stimulus that was playing before the change the
    /// discard was booked for -- so a filter in the input path would have seen them, and running
    /// the state over them is what leaves it settled rather than cold at the first sample that
    /// counts. The <i>filter's</i> own settling is covered by the extra discard
    /// <see cref="FlushCore"/> books from <see cref="Biquad.SettlingFrames"/>.</para>
    ///
    /// <para>Into a scratch this instance owns rather than one rented per block: this runs on the
    /// acquisition drain loop at up to 94 blocks a second, and the buffer is the same size every
    /// time. It is only ever touched under <see cref="_sampleSetLock"/>, which Enqueue holds.</para>
    ///
    /// <para><b>The channel is de-interleaved first and filtered as a block</b>, rather than a
    /// sample at a time through the stage. A convolution cannot answer one sample at a time without
    /// buffering a block first, and that buffering is latency — which on one node of a patch
    /// misaligns it from every branch beside it. The biquads do not care: a whole block through one
    /// node and then the next is the same arithmetic in the same order.</para>
    /// </summary>
    private void AppendFiltered(
        SampleRingBuffer? ring,
        FilterGraphProcessor processor,
        PcmBlock block,
        int channelIndex,
        double scale)
    {
        if (ring is null)
            return;

        int frames = block.FrameCount;
        var scratch = _inputScratch;
        if (scratch is null || scratch.Length < frames)
        {
            scratch = new double[frames];
            _inputScratch = scratch;
        }

        var samples = block.Samples;
        int stride = block.ChannelCount;
        int written = 0;
        for (int i = channelIndex; i < samples.Length && written < frames; i += stride)
            scratch[written++] = samples[i] * scale;

        processor.Process(scratch.AsSpan(0, written));
        ring.Append(scratch.AsSpan(0, written));
    }

    /// <summary>
    /// Throws away what was captured through the previous analysis chain, once the new one is
    /// built — the same flush every other discontinuity in what is measured gets.
    ///
    /// <para><b>Missing until 2026-12-02.</b> The processors were rebuilt cold and the stream
    /// carried on, so the record in flight was part old filter, part new filter with its own start-up
    /// transient at the join — and with averaging the old filter stayed in the average for
    /// <c>AverageCount</c> records. A slider dragged on an analysis block during a run was therefore
    /// read through a blend of every position it passed through.</para>
    ///
    /// <para><b>Here, on the acquisition thread, and not at the endpoint that accepted the
    /// chain</b>: the endpoint runs before the processors exist, so a flush there would reset the
    /// <i>old</i> filter and book the old filter's settling, and the new one would then start cold
    /// with nothing discarded for it. Here the new processors are already built, so
    /// <see cref="InputFilterSettleFrames"/> books <i>their</i> settling. It keeps a discard already
    /// booked rather than overwriting it, as <see cref="FlushAfterRangeStep"/> does and for its
    /// reason: a stimulus change that landed just before this must not lose its own discard.</para>
    /// </summary>
    private void FlushOnFilterChange() => FlushCore(0, keepPendingDiscard: true);

    /// <summary>
    /// The analysis processors for the patch currently in the options, rebuilt when the patch or
    /// the rate changes. Null when nothing is filtered, which is the path this class had before the
    /// filter existed.
    /// </summary>
    /// <param name="changed">
    /// Whether this call built new processors or cleared old ones — i.e. whether what is being
    /// measured through changed. The first build counts: it follows a flush that reset nothing.
    /// </param>
    private FilterGraphProcessor?[]? EnsureInputProcessors(out bool changed)
    {
        changed = false;
        double rateHz = _sampleRateHz;
        var spec = ResolveKernels(_options.InputFilter, rateHz);

        if (spec is null || spec.IsEmpty || rateHz <= 0.0)
        {
            if (_inputFilterSpec is null)
                return null;

            lock (_inputFilterLock)
            {
                Array.Clear(_inputProcessors);
                _inputFilterSpec = null;
                _inputFilterSettlingFrames = 0;
            }

            changed = true;
            return null;
        }

        lock (_inputFilterLock)
        {
            // Value equality on the record, so re-sending the same chain -- which the FFT screen
            // does on every spectrum-config write -- does not throw the settled state away.
            if (_inputFilterSpec != spec || _inputFilterRateHz != rateHz)
            {
                long settling = 0;
                for (int ch = 0; ch < MaxChannels; ch++)
                {
                    // One call for both forms: a cascade goes straight through to a single
                    // BiquadCascade, so a linear chain's arithmetic here is what it was before the
                    // canvas existed, and a wired patch is realised node by node.
                    var processor = FilterGraphProcessor.For(spec.For(ch), rateHz);
                    _inputProcessors[ch] = processor;
                    if (processor is not null)
                        settling = Math.Max(settling, processor.SettlingFrames);
                }

                _inputFilterSpec = spec;
                _inputFilterRateHz = rateHz;
                changed = true;

                // Bounded at a second: a cascade still ringing after that has a residue far below
                // anything this analyzer can see, and an unbounded figure would make every flush
                // wait for it. Two orders past the worst design the editor can compose. An
                // UNBOUNDED settling -- a pole on the unit circle, which no design here produces --
                // takes the cap like every other warm-up does; it answered zero until 2026-12-02,
                // i.e. the one case that never settles was the one that discarded nothing.
                _inputFilterSettlingFrames = Math.Min(settling, (long)rateHz);
            }

            return _inputProcessors;
        }
    }

    /// <summary>
    /// An impulse-response block's taps filled in, at the rate the analysis is running at.
    ///
    /// <para><b>At the point of use rather than where the chain was accepted, because the kernel is
    /// resampled to the rate it runs at</b> -- see <see cref="ImpulseKernelLoader.Resolve"/>. A
    /// chain with no convolution in it comes back as the object that went in, so the equality test
    /// below is unaffected and an unfiltered session pays one kind check per block.</para>
    ///
    /// <para><b>A file that cannot be read is passed through and logged once, where the generator's
    /// equivalent refuses.</b> That asymmetry is deliberate: this runs on the acquisition thread,
    /// and an exception there stops the stream -- so the choice is between a block that quietly does
    /// nothing and an analyzer that stops, and the endpoint has already refused the case this can
    /// reach (a file deleted after the chain was accepted). Once per spec, because this is asked
    /// per block of audio.</para>
    /// </summary>
    private ChannelFilterSpec? ResolveKernels(ChannelFilterSpec? spec, double rateHz)
    {
        if (spec is null || rateHz <= 0.0)
            return spec;

        // The answer for this very spec at this rate and project, if this epoch has one -- see
        // _resolvedKernels. Read once into a local: a flush clears the field from another thread.
        string? project = projectFile?.Path;
        if (Volatile.Read(ref _resolvedKernels) is { } cached
            && ReferenceEquals(cached.Source, spec)
            && cached.RateHz == rateHz
            && cached.ProjectPath == project)
        {
            return cached.Resolved;
        }

        ChannelFilterSpec? resolved;
        try
        {
            resolved = ImpulseKernelLoader.Resolve(spec, rateHz, project);
        }
        catch (Exception ex) when (ex is WaveFileException or IOException or UnauthorizedAccessException)
        {
            if (!ReferenceEquals(_kernelFailureSpec, spec))
            {
                _kernelFailureSpec = spec;
                logger.LogWarning(
                    "Analysis filter: an impulse response could not be read, so that block is "
                    + "passing the signal through. {Message}", ex.Message);
            }

            resolved = spec;
        }

        Volatile.Write(ref _resolvedKernels, new ResolvedKernels(spec, rateHz, project, resolved));
        return resolved;
    }

    /// <summary>
    /// The last <see cref="ResolveKernels"/> answer and what it was the answer to.
    ///
    /// <para><b>Why there is one.</b> That method runs once per acquisition block — about 94 times a
    /// second at the default block — and with an impulse-response block in the chain every call
    /// went to the disk: a <c>FileInfo</c> to build the loader's cache key, a joined string, a fresh
    /// list and records, on the drain thread. A file that had gone threw an exception per block as
    /// well. So the answer is kept for the spec <i>object</i> it was given, which the options
    /// replace on every change, and thrown away on every flush (<see cref="FlushCore"/>): a file
    /// edited in place is then picked up at the next stimulus change or Run, which is when its
    /// own response could sensibly be expected to move. Until 2026-12-02 it was picked up on the
    /// next block, at the cost of all of the above on every one.</para>
    /// </summary>
    private ResolvedKernels? _resolvedKernels;

    private sealed record ResolvedKernels(
        ChannelFilterSpec Source,
        double RateHz,
        string? ProjectPath,
        ChannelFilterSpec? Resolved);

    /// <summary>
    /// How many frames the analysis filter needs to settle -- what every flush adds to its own
    /// discard, and what it resets the filters for.
    ///
    /// <para>The filter's settling is the same kind of thing as the DUT's, which the capture delay
    /// already covers: a transient that belongs <i>outside</i> the first record rather than at the
    /// front of it. From the pole radii rather than guessed, because a gentle corner settles in a
    /// fraction of a millisecond where a high-Q notch at the bottom of the band rings a hundred
    /// times longer.</para>
    /// </summary>
    private int InputFilterSettleFrames()
    {
        lock (_inputFilterLock)
        {
            for (int ch = 0; ch < MaxChannels; ch++)
                _inputProcessors[ch]?.Reset();

            return (int)Math.Min(_inputFilterSettlingFrames, int.MaxValue);
        }
    }

    private void EnsureRingBuffers(int fftSize)
    {
        if (_ringBufferFftSize == fftSize)
            return;

        lock (_ringBufferLock)
        {
            if (_ringBufferFftSize == fftSize)
                return;

            // Allocated out here, where nothing is waiting on it: at a million points this is two
            // 8 MB arrays, and the lock below is the one the acquisition drain loop blocks on.
            var next = new SampleRingBuffer?[MaxChannels];
            for (int ch = 0; ch < MaxChannels; ch++)
                next[ch] = new SampleRingBuffer(fftSize);

            // **The discard is carried across and the set replaced as one step, under the lock a
            // flush resets the set under.** A fresh buffer starts with no discard booked, so a
            // caller that changed FFT size and stimulus together would lose the stimulus-latency
            // discard the flush had just set and refill this buffer with pre-change audio -- the
            // very step the discard exists to keep out of the first record. Carrying it across
            // covers a flush that came first. It did not cover one that came *during*: the flush
            // picked the outgoing array up, this read DiscardRemaining off it and swapped, and the
            // flush then booked its discard on buffers nothing would ever append to again. With
            // both inside _sampleSetLock the flush is wholly before this (and is carried) or wholly
            // after (and lands on the new set). Nested inside _ringBufferLock and never the other
            // way round, which is the order Enqueue already relies on.
            lock (_sampleSetLock)
            {
                var previous = _ringBuffers;
                for (int ch = 0; ch < MaxChannels; ch++)
                {
                    int pendingDiscard = previous[ch]?.DiscardRemaining ?? 0;
                    if (pendingDiscard > 0)
                        next[ch]!.Reset(pendingDiscard);

                    // The new buffers start empty, so the epoch's first write moves to here.
                    if (ch == 0)
                        _epochWriteStartFrame = _framesEnqueuedTotal + pendingDiscard;

                    // SamplesWritten restarts at 0 on the replacement buffer -- see Flush.
                    Volatile.Write(ref _lastAverageWritten[ch], 0);
                }

                _ringBuffers = next;
                _ringBufferFftSize = fftSize;
            }
        }
    }

    private async Task RunAsync(CancellationToken ct)
    {
        try
        {
            // **One timer for the life of the worker, and that is what makes the rate the rate.**
            // This used to build a new PeriodicTimer on every pass and wait for its first tick, so
            // each cycle was a whole period measured from *after* the previous tick's work -- and
            // rounded up to the system timer's own resolution, which on Windows is 15.6 ms. At the
            // default 20 Hz that is 62.5 ms rather than 50: the display ran at **16 updates a
            // second, not 20**, at every FFT size small enough for the hop floor not to bind
            // (measured 15.97 at 4096 and 15.87 at 32768 points, and 8.0 against 10.0 at 65536).
            // A timer that keeps running ticks on its own grid, so the rounding averages out and
            // the work is inside the period instead of added to it.
            //
            // What it costs is the extra ticks: 0.3 ms each at 4096 points, 2.2 ms at 32768, 7 ms at
            // 65536, both channels -- under 1.5 % of a core at any size, and nothing where the hop
            // floor decides (see DisplayHopFloor). A tick that overruns the period is not queued
            // behind: PeriodicTimer coalesces, so the next one starts at once and the grid resumes.
            //
            // The period is still re-read every pass, so a live TargetFrameRateHz change takes
            // effect without restarting the pipeline.
            int rateHz = Math.Max(1, _options.TargetFrameRateHz);
            using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1.0 / rateHz));
            while (await timer.WaitForNextTickAsync(ct).ConfigureAwait(false))
            {
                int wantedHz = Math.Max(1, _options.TargetFrameRateHz);
                if (wantedHz != rateHz)
                {
                    rateHz = wantedHz;
                    timer.Period = TimeSpan.FromSeconds(1.0 / rateHz);
                }

                try
                {
                    ProcessTick();
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "Spectrum pipeline tick failed");
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Expected on stop.
        }
    }

    private void ProcessTick()
    {
        var options = _options;
        int n = options.FftSize;

        // Snapshot every eligible channel's ring-buffer tail in one pass, before any channel's FFT
        // runs -- ProcessChannel used to call SnapshotLatest itself, right before analyzing that
        // channel, and analysis (window + FFT + averaging) is easily slow enough that by the time
        // channel 1's snapshot happened, its buffer had already advanced past where channel 0's
        // snapshot ended -- by an amount that varies tick to tick with however long channel 0 took.
        // Two channels analyzed off windows taken at different instants no longer describe the same
        // moment: a stimulus that is genuinely phase-locked across L and R showed a relative phase in
        // the oscilloscope that drifted from frame to frame, because the chart indexes both channels'
        // buffers by the same offset from L's trigger, and that offset only means the same instant in
        // both when the two snapshots were actually taken together.
        //
        // Under _sampleSetLock, so this pass is atomic against Enqueue's own per-channel append loop
        // as well -- adjacent snapshot calls are not enough on their own, see that field.
        // The flush generation every channel of this tick belongs to, read before any channel's
        // window is copied out. ProcessChannel used to read it at its own start, after the
        // snapshots below -- so a flush landing between channel 0's check and channel 1's start
        // discarded the left record and committed the right one, both copied from the same
        // pre-flush audio: a held right channel one record older than the left it was paired with,
        // seen as an L/R seq mismatch on a frequency-response probe capture.
        long generation = Interlocked.Read(ref _flushGeneration);

        var pending = new (double[] TimeBuf, long WrittenAtSnapshot)?[_channelCount];
        lock (_sampleSetLock)
        {
            // The set as it stands now, for the reason given on _sampleSetLock.
            var ringBuffers = _ringBuffers;

            for (int ch = 0; ch < _channelCount; ch++)
            {
                bool enabled = ch == 0 ? options.ProcessLeft : options.ProcessRight;
                if (!enabled)
                    continue;

                if (options.SingleShot && Volatile.Read(ref _singleShotHeld[ch]))
                    continue;

                var rb = ringBuffers[ch];
                if (rb is null || rb.Capacity != n || !rb.IsFull)
                    continue;

                // Checked here rather than inside ProcessChannel so a tick that has nothing new to
                // add skips the FFT entirely instead of computing one and throwing it away.
                if (!HasFreshSignal(ch, rb, options))
                    continue;

                double[] timeBuf = ArrayPool<double>.Shared.Rent(n);
                long writtenAtSnapshot = rb.SamplesWritten;
                rb.SnapshotLatest(timeBuf.AsSpan(0, n));
                pending[ch] = (timeBuf, writtenAtSnapshot);
                // The newest n of this epoch's writes; under a hold the writes stop at n, so the
                // record is the epoch's first n and this reads the epoch's start.
                _stagedRecordStart[ch] = _epochWriteStartFrame + writtenAtSnapshot - n;
            }
        }

        // One sequence number for the whole tick, shared by every channel analyzed from the snapshot
        // set above -- it identifies the *record*, and after the change above both channels' records
        // genuinely describe one instant. Allocating it per broadcast instead (the old
        // `Interlocked.Increment` inside ProcessChannel) gave L and R of the same tick consecutive
        // but different numbers, which left a client no way to tell a matched L/R pair from a stale
        // one; see useSpectrumStream.ts, where the oscilloscope's two traces are re-paired by it.
        // Sweep point frames already use the header's seq this way (both channels of one frequency
        // share the point index), so this is the same convention rather than a new one.
        //
        // Only advanced when the tick actually has something to analyze, so an idle pipeline does not
        // burn sequence numbers.
        bool anyPending = false;
        for (int ch = 0; ch < _channelCount; ch++)
            anyPending |= pending[ch] is not null;
        if (!anyPending)
            return;

        uint seq = Interlocked.Increment(ref _seq);

        // Analyse and stage every channel, publish them as one set, and only then send their
        // frames -- see _staging and ProcessChannel's return value.
        var clientHalves = new Action?[_channelCount];
        try
        {
            try
            {
                for (int ch = 0; ch < _channelCount; ch++)
                {
                    var p = pending[ch];
                    if (p is not null)
                        clientHalves[ch] = ProcessChannel(ch, options, p.Value.TimeBuf, p.Value.WrittenAtSnapshot, seq, generation);
                }
            }
            finally
            {
                // In a finally: a throw from the second channel must neither leave the first one's
                // staged record unpublished nor leave its flag set for a later tick to publish.
                CommitTick(generation);
            }

            for (int ch = 0; ch < _channelCount; ch++)
                clientHalves[ch]?.Invoke();
        }
        finally
        {
            // After the client halves, which build the scope frames from these.
            for (int ch = 0; ch < _channelCount; ch++)
            {
                if (pending[ch] is { } p)
                    ArrayPool<double>.Shared.Return(p.TimeBuf);
            }
        }
    }

    /// <summary>
    /// Publishes every channel this tick staged, as one set -- see <see cref="_staging"/>.
    ///
    /// <para><b>The flush check is repeated here, inside the lock, and the holds are set here
    /// too.</b> ProcessChannel checked the generation before it staged, but a flush can land after
    /// that check and before this commit; publishing then would put pre-flush audio back into the
    /// slot the flush has just emptied. FlushCore advances the generation before it clears the
    /// holds and before it takes this lock, so testing it here and setting a hold inside the same
    /// lock leaves no order in which a flush is followed by a hold on a record it discarded.</para>
    /// </summary>
    private void CommitTick(long generation)
    {
        lock (_retainedLock)
        {
            bool flushed = Interlocked.Read(ref _flushGeneration) != generation;
            for (int ch = 0; ch < MaxChannels; ch++)
            {
                if (!_stagedThisTick[ch])
                    continue;

                if (!flushed)
                {
                    _staging[ch].RecordStartFrame = _stagedRecordStart[ch];
                    (_retained[ch], _staging[ch]) = (_staging[ch], _retained[ch]);
                    if (_completedThisTick[ch])
                        Volatile.Write(ref _singleShotHeld[ch], true);
                }

                _stagedThisTick[ch] = false;
                _completedThisTick[ch] = false;
            }
        }
    }

    /// <summary>
    /// The least fresh signal, as a fraction of one record, that a <em>free-running</em> channel is
    /// re-analyzed for — a floor under <see cref="SpectrumPipelineOptions.AverageHopFraction"/>, and
    /// the only thing that ties the live display's cost to the record length rather than to the
    /// tick rate.
    ///
    /// <para><b>Why.</b> <see cref="SpectrumPipelineOptions.TargetFrameRateHz"/> paces the worker at
    /// 20 Hz whatever <see cref="SpectrumPipelineOptions.FftSize"/> is, so at a long record almost
    /// every tick re-transformed almost the same samples. Measured against the simulator at
    /// 192 kHz, both channels, on this machine: 1,048,576 points ran <b>10.5 FFTs per record</b>,
    /// each carrying <b>9.6 % new signal</b>, for <b>169 % of one core</b> — and it never reached
    /// 20 Hz anyway (1.92, against 8.0 at 262,144 and 12.8 at 65,536), because past about 65,536
    /// points the worker is simply saturated and the achieved frame rate is a property of the
    /// machine rather than of the setting.</para>
    ///
    /// <para><b>And the fresh samples were not worth transforming for.</b> They arrive at the
    /// <em>end</em> of the record, which is exactly where a taper has thrown them away: under a
    /// Hann window the newest 9.6 % of a record carries <b>0.041 %</b> of the window's power, so
    /// those ten extra transforms per record answered the same question to four decimal places.
    /// The weight climbs very steeply — 0.15 % at a hop of 1/8, 1.4 % at 1/5, <b>3.8 % at 1/4</b>,
    /// 12.7 % at 1/3 — and a quarter is the first of them at which a tick shows the user something
    /// a taper has not already suppressed. It still leaves four updates per record, so a long
    /// record's display moves several times while it fills rather than appearing to stall.</para>
    ///
    /// <para>It cannot bind on a short record, which is the case the 20 Hz tick exists for: at
    /// 4096 points and 192 kHz a tick already brings about three whole records of new signal.
    /// At 192 kHz it starts to bind above roughly 48,000 points, and at 48 kHz above 12,000.
    /// Measured on a QA403 at 192 kHz with both channels, before and after: 4096 points 15.9
    /// updates/s either way, 65,536 12.8 -> 9.9, 262,144 8.0 -> 2.75, 1,048,576 1.92 -> 0.75, with
    /// CPU falling from 169 % of one core to 59 % (85 % over real USB) and no dropped chunks or
    /// blocks. <b>Those rates predate the worker keeping one timer</b> (see <see cref="RunAsync"/>):
    /// the 15.9 was the old loop's 62.5 ms cycle rather than anything about a 4096-point record,
    /// and since 2026-12-01 the same measurement reads 20 at 4096 and 32768 points and 10 at
    /// 65,536, where this floor is what decides.</para>
    ///
    /// <para><b>It slows only the free-running redraw, never the response to anything the user
    /// does.</b> Every stimulus change flushes, and <see cref="Flush"/> zeroes
    /// <c>_lastAverageWritten</c>, so the first full record after any generator, range, FFT-size or
    /// start change is analyzed the moment it exists — the first-analysis rule below. What the
    /// floor removes is the redraw of a window the user has not touched, which is the only case
    /// where the answer was already known. Verified on hardware: a SINGLE capture at 1,048,576
    /// points still holds after 6.14 s, i.e. one 5.46 s record plus the 300 ms capture delay.</para>
    /// </summary>
    private const double DisplayHopFloor = 0.25;

    /// <summary>
    /// Whether enough new signal has arrived since this channel's last committed record to justify
    /// analyzing another, per <see cref="SpectrumPipelineOptions.AverageHopFraction"/> and, for a
    /// free-running channel, <see cref="DisplayHopFloor"/>.
    ///
    /// <para>Always true for the first analysis of an epoch — <c>IsFull</c> has already established
    /// that a complete, post-flush record exists, and there is no previous record for it to overlap
    /// with.</para>
    ///
    /// <para>The floor is applied only when <see cref="SpectrumPipelineOptions.SingleShot"/> is
    /// off, and that is what keeps it off every measurement path: <em>every</em> runner sets
    /// SingleShot, so the only free-running consumer of this pipeline is the live FFT screen's RUN.
    /// Its SINGLE is SingleShot too and paces its own averages, half a record apart
    /// (<c>AcquisitionEndpoints.SingleHopFraction</c>) -- until 2026-12-04 it set no hop at all and
    /// so, being SingleShot, escaped this floor as well, averaging once per tick. The
    /// four runners that pin the hop to 0 (frequency response, impedance twice, impulse response)
    /// also set <c>AverageCount = 1</c>, so they take exactly one record per flush and the
    /// first-analysis rule above already lets it straight through — but gating on SingleShot says
    /// so outright rather than leaving a new runner to discover it.</para>
    ///
    /// <para>Note the floor moves the live screen's <em>averaging</em> as well, and in the
    /// direction <see cref="SpectrumPipelineOptions.AverageHopFraction"/>'s own remarks ask for: at
    /// a long record, tick-paced averages overlapped so heavily that eight of them spanned under
    /// two records of independent signal. Eight now span 2.75 and take proportionally longer on the
    /// clock, which is the honest price of an average that means something.</para>
    /// </summary>
    private bool HasFreshSignal(int channelIndex, SampleRingBuffer rb, SpectrumPipelineOptions options)
    {
        double hop = EffectiveHopFraction(options);
        if (hop <= 0.0)
            return true;

        long last = Volatile.Read(ref _lastAverageWritten[channelIndex]);
        if (last <= 0)
            return true;

        long needed = (long)Math.Ceiling(options.FftSize * Math.Min(hop, 1.0));
        return rb.SamplesWritten - last >= needed;
    }

    /// <summary>
    /// The hop <see cref="HasFreshSignal"/> actually enforces: the caller's
    /// <see cref="SpectrumPipelineOptions.AverageHopFraction"/>, raised to
    /// <see cref="DisplayHopFloor"/> for a free-running channel. Separated out so the rule can be
    /// asserted without timing a pipeline.
    /// </summary>
    internal static double EffectiveHopFraction(SpectrumPipelineOptions options) =>
        options.SingleShot ? options.AverageHopFraction : Math.Max(options.AverageHopFraction, DisplayHopFloor);

    /// <summary>
    /// Analyzes a window already captured by <see cref="ProcessTick"/> -- <paramref name="timeBuf"/>
    /// and <paramref name="writtenAtSnapshot"/> come from that channel's <see cref="SampleRingBuffer.SnapshotLatest"/>,
    /// taken with every other channel's before any channel's FFT ran, so that a multi-channel record
    /// actually describes one instant rather than one per channel. <paramref name="seq"/> identifies
    /// that record and is shared by every channel of the tick. <paramref name="generation"/> is
    /// the flush generation the snapshot was taken under: everything below describes the signal as
    /// it was then, and if a Flush lands before the commit, that description is of the *old*
    /// stimulus and must not be committed. See the check before the commit below.
    /// </summary>
    /// <summary>
    /// Analyses one channel's record and stages it for <see cref="CommitTick"/>. Returns what is left
    /// for a client -- the frames, and the residual fit only they need -- as an action the tick runs
    /// once the pair is committed, or null when there is nothing to send. Deferred so a frame still
    /// means its record is retained: a reader that waits for a frame and then reads
    /// <see cref="LatestSnapshots"/> finds both channels, where frames sent from here would arrive
    /// before the commit. The action owns <paramref name="timeBuf"/>'s contents until it has run and
    /// returns the amplitude buffer to the pool itself.
    /// </summary>
    private Action? ProcessChannel(int channelIndex, SpectrumPipelineOptions options, double[] timeBuf, long writtenAtSnapshot, uint seq, long generation)
    {
        int n = options.FftSize;
        int specLen = (n / 2) + 1;

        double[] windowed = ArrayPool<double>.Shared.Rent(n);
        Complex[] spec = ArrayPool<Complex>.Shared.Rent(specLen);
        double[] ampBuf = ArrayPool<double>.Shared.Rent(specLen);
        double[] psdBuf = ArrayPool<double>.Shared.Rent(specLen);
        double[] psdWeightedBuf = ArrayPool<double>.Shared.Rent(specLen);
        bool ampBufOwnedByAction = false;
        try
        {
            var window = Window.Get(options.Window, n);
            Window.Apply(timeBuf.AsSpan(0, n), window, windowed.AsSpan(0, n));

            var specSpan = spec.AsSpan(0, specLen);
            _fft.Forward(windowed.AsSpan(0, n), specSpan);

            var amp = AmplitudeSpectrum.Compute(specSpan, window.Sums, ampBuf.AsSpan(0, specLen));
            var psdInstant = PsdSpectrum.Compute(specSpan, _sampleRateHz, window.Sums, psdBuf.AsSpan(0, specLen));
            double binSizeHz = psdInstant.BinSizeHz;

            // Average in power domain: square the amplitude-domain trace before averaging (never
            // average dBV directly, and never average across the two different normalisations).
            Span<double> ampPower = ampBuf.AsSpan(0, specLen);
            for (int i = 0; i < specLen; i++)
                ampPower[i] *= ampPower[i];
            _ampAveragers[channelIndex].Update(ampPower, options.Averaging, options.AverageCount);

            Span<double> psdValues = psdBuf.AsSpan(0, specLen);
            _psdAveragers[channelIndex].Update(psdValues, options.Averaging, options.AverageCount);

            // The microphone correction, applied after the averagers for the weighting's reason
            // below -- both are per-bin linear, so they commute, and keeping the averagers' history
            // uncorrected means a change of microphone lands on the next tick without ever blending
            // two corrections in one average. Unlike the weighting it goes onto both arrays IN
            // PLACE, because a calibration changes every reading -- the fundamental's own level
            // included -- where a weighting changes only what "noise" means. Peak and total RMS
            // are taken off the time-domain record and stay uncorrected: a per-bin correction has
            // no time-domain equivalent short of a filter, which this is not.
            var microphone = ResolveMicrophone(options, channelIndex, specLen, binSizeHz);
            if (microphone is { } applied)
            {
                for (int i = 0; i < specLen; i++)
                {
                    double gain = applied.PowerGain[i];
                    ampPower[i] *= gain;
                    psdValues[i] *= gain;
                }
            }

            var psd = PsdSpectrum.FromValues(psdValues, _sampleRateHz, binSizeHz, window.Sums);

            // Weighting, applied *after* the averagers. Both are per-bin linear so they commute,
            // and keeping the averagers' history unweighted means a toggle takes effect on the next
            // tick without ever blending weighted and unweighted records. The display trace
            // (ampPower, which is also what the retained snapshot saves and the sweep preview
            // reads) is weighted in place; the PSD is weighted into a *copy*, because only the
            // noise integrals may read the weighted one -- the fundamental, the harmonics, the
            // other-peaks list and IMD stay on `psd` so a weighting changes what "noise" means and
            // nothing else. See SpectrumPipelineOptions.Weighting.
            var psdWeighted = psd;
            ReadOnlySpan<double> powerGain = ResolvePowerGain(options, specLen, binSizeHz);
            if (!powerGain.IsEmpty)
            {
                for (int i = 0; i < specLen; i++)
                    ampPower[i] *= powerGain[i];
                var weightedValues = psdWeightedBuf.AsSpan(0, specLen);
                for (int i = 0; i < specLen; i++)
                    weightedValues[i] = psdValues[i] * powerGain[i];
                psdWeighted = PsdSpectrum.FromValues(weightedValues, _sampleRateHz, binSizeHz, window.Sums);
            }

            var channel = channelIndex == 0 ? StreamChannel.Left : StreamChannel.Right;

            // Either averager reports the same count (both Updated together, just above, with the
            // same mode/count) — _psdAveragers is the arbitrary pick.
            int averagesTaken = _psdAveragers[channelIndex].Count;

            // Off has no "reached count" signal of its own (SpectrumAverager.Count stays 0 when
            // averaging is off), so a single shot without averaging just holds after this one tick.
            // A count of 1 is "off" by the averager's own definition too (Update treats count <= 1
            // as Off and leaves Count at 0), so it has to be tested here the same way: against
            // `averagesTaken >= AverageCount` it was 0 >= 1 forever, and a Single with one average
            // never held -- the FFT screen kept running until Stop.
            bool notAveraging = options.Averaging == AveragingMode.Off || options.AverageCount <= 1;
            bool singleShotComplete = options.SingleShot && (notAveraging || averagesTaken >= options.AverageCount);

            // A count of 1 still records one spectrum, and the "Linear x1 (1/1)" readout should say
            // so rather than repeat the averager's 0 -- Off has no readout to feed.
            if (notAveraging && options.Averaging != AveragingMode.Off)
                averagesTaken = 1;

            // A Flush while this tick was running means the samples it just analyzed predate a
            // stimulus change (a new generator frequency, a new range, a restart). Committing them
            // would re-arm `held` and overwrite the retained snapshot with pre-change audio — which
            // is exactly what made a THD-vs-frequency sweep report its first point's spectrum at
            // every subsequent frequency, and made the flush's own in-flight-discard pointless.
            // Drop the record instead; the next tick reads a window that is entirely post-change.
            //
            // Ahead of the `held` write below, not after it: a discarded record must leave no trace
            // at all, and holding the channel on one would stop the pipeline from ever producing the
            // fresh record that replaces it.
            if (Interlocked.Read(ref _flushGeneration) != generation)
                return null;

            // Past the discard check, so this record is genuinely part of the average -- advance the
            // hop clock only now, or a dropped record would push the next accepted one a full hop
            // further out for no reason.
            Volatile.Write(ref _lastAverageWritten[channelIndex], writtenAtSnapshot);

            // Past the discard check for the same reason: only a record that is part of the average
            // can spoil it.
            var toneBreak = TrackToneBreak(channelIndex, options, timeBuf.AsSpan(0, n), generation);

            (float peakDbv, float totalRmsDbv) = SpectrumRecordAnalyzer.ComputeTimeDomainLevels(timeBuf.AsSpan(0, n));
            var meters = SpectrumRecordAnalyzer.ComputeMeters(psd, psdWeighted, peakDbv, totalRmsDbv, options, averagesTaken,
                (float)(externalGain?.GainDb(channelIndex) ?? 0.0));
            var noise = SpectrumRecordAnalyzer.ComputeNoiseFigures(psdWeighted, meters, window.Sums.EnbwHz(_sampleRateHz), options);
            noise = SpectrumRecordAnalyzer.WithMainsLines(noise, psd, options);

            // Past the flush-generation check above, so a record that gets discarded is never logged
            // as though it had been displayed -- the log has to describe what the user actually saw.
            // No-ops unless diagnostics have been armed; see DiagnosticRecorder for the cost.
            diagnostics?.Observe(channelIndex, seq, timeBuf.AsSpan(0, n), _sampleRateHz, meters, writtenAtSnapshot);

            // Only computed for a sweep (see SpectrumPipelineOptions.CapturePreview) -- the ~2400x
            // more expensive full-resolution retained trace already exists for the live view, and a
            // second decimation of it on every one of ~20 ticks/sec would be pure waste there.
            SweepPreviewSeries? previewFft = null;
            SweepPreviewSeries? previewScope = null;
            if (options.CapturePreview)
            {
                previewFft = BuildFftPreview(ampPower, binSizeHz, options.DisplayLoFreqHz);
                previewScope = BuildScopePreview(timeBuf.AsSpan(0, n), _sampleRateHz, meters?.FundamentalFreqHz);
            }

            // The frequency-response measurement needs phase, which AmplitudeSpectrum throws away.
            // Off by default so the live path is untouched: on at ~20 ticks/sec this would copy a
            // 65537-element Complex array per channel per tick for nobody. Note the spectrum is of
            // the *windowed* signal, so a caller doing anything with the phase wants
            // WindowType.Rectangular -- which is also the correct window for a stimulus that is
            // exactly periodic in the record. See FrequencyResponseRunner.
            // The same correction onto the DFT the response runners divide, which carries phase where
            // the calibration file does. Here and not straight after the transform: the amplitude
            // and the PSD above were computed from this buffer and have had their correction already.
            if (options.RetainComplexSpectrum && microphone is { } onDft)
            {
                for (int k = 0; k < specLen; k++)
                    specSpan[k] *= onDft.Correction[k];
            }

            var retainedComplex = options.RetainComplexSpectrum
                ? specSpan
                : ReadOnlySpan<Complex>.Empty;

            UpdateRetainedSnapshot(
                channelIndex, ampPower, binSizeHz, n, options.Window, window.Sums, meters, noise, options.Weighting,
                seq, previewFft, previewScope, retainedComplex,
                peakDbv, totalRmsDbv, averagesTaken, (float)(externalGain?.GainDb(channelIndex) ?? 0.0),
                options.Averaging, options.AverageCount, microphone?.Entry, toneBreak);

            // `held` is NOT set here: it is set by CommitTick, once this record is actually in
            // _retained. `held` is the "your capture is ready" flag SingleShotComplete exposes, and
            // ThdSweepRunner reads LatestSnapshots() the moment it sees it -- setting it before the
            // record is published left a window where the capture was complete but the snapshot was
            // still empty (or still the previous point's), which showed up as a sweep point silently
            // going missing.
            _stagedThisTick[channelIndex] = true;
            _completedThisTick[channelIndex] = singleShotComplete;

            // **Everything below is for a client, so with none connected there is nothing to
            // do.** The record is analysed and staged by now, and CommitTick retains and holds it
            // before any of what follows runs -- which is the whole of what a runner or a save
            // reads; what is left is encoding frames and, with the residual view
            // on, a sine fit whose only use is one of those frames. The spectrum frame already
            // worked this way -- it is built per client viewport -- and the rest were encoded and
            // handed to a hub with nobody on it. A client that connects later is sent the retained
            // snapshot if nothing is running (see SendRetainedSnapshotTo), and otherwise the next tick.
            if (hub.ClientCount == 0)
                return null;

            // The amplitude buffer goes with the action, which returns it; the finally below must
            // not, or the pool could hand it to the next tick while the frames are still built from it.
            ampBufOwnedByAction = true;
            return () =>
            {
                try
                {
                    // Ahead of the spectrum frame it describes: the client stamps each spectrum frame with
                    // the ENBW of the most recent noise frame, which is what converts it to dBV/sqrt(Hz).
                    hub.Broadcast(StreamFrame.EncodeNoiseFigures(channel, seq, noise, singleShotComplete));
                    if (noise.MainsLines is { } mainsLines)
                        hub.Broadcast(StreamFrame.EncodeMainsLines(channel, seq, mainsLines, singleShotComplete));
                    BroadcastSpectrumFrame(channel, seq, ampBuf.AsSpan(0, specLen), binSizeHz, options);
                    if (meters is not null)
                    {
                        BroadcastMetersFrame(channel, seq, meters, singleShotComplete);
                        // Its own frame rather than a meters-frame extension, so the meters layout (and
                        // every client that decodes it) is untouched when no IMD is configured.
                        if (meters.Intermodulation is { } intermodulation)
                            hub.Broadcast(StreamFrame.EncodeIntermodulation(channel, seq, intermodulation, singleShotComplete));
                        else if (options.Intermodulation is not null)
                            hub.Broadcast(StreamFrame.EncodeIntermodulationUnresolved(channel, seq));
                        if (meters.Multitone is { } multitone)
                            hub.Broadcast(StreamFrame.EncodeMultitone(channel, seq, multitone, singleShotComplete));
                    }
                    // The sine fit is taken here, *ahead* of the raw scope frame, although its own frame is
                    // sent after it: the client pairs the two by seq and closes the group on a 40 ms idle,
                    // so anything slow standing between the two sends splits them -- and the fit is the
                    // slow half by three orders of magnitude (ResidualFitMaxSamples has the numbers). With
                    // the fit already taken, all that remains between the frames is a 2048-sample subtract.
                    // Measured on a QA403 at 1,048,576 points and 192 kHz, 1 kHz snapped: the residual
                    // arrived 403-700 ms after its raw frame with the fit between the sends, and in the
                    // same millisecond with the fit ahead of them. Wire order is unchanged: raw first, so
                    // the client still has something to trigger on.
                    double fundamentalFreqHz = meters?.FundamentalFreqHz ?? 0.0;
                    SineFitResult? residualFit = null;
                    int residualFitCount = 0;
                    // Only while some client draws the oscilloscope: a fit nobody will see was the costliest
                    // thing a tick did with the box left ticked and the chart hidden (review of 2026-12-05).
                    if (options.ScopeResidual && hub.AnyClientShowsScope
                        && fundamentalFreqHz > 0.0 && fundamentalFreqHz < _sampleRateHz / 2.0)
                    {
                        residualFitCount = ResidualFitCount(n, _sampleRateHz, fundamentalFreqHz);
                        residualFit = SineFit.Fit(timeBuf.AsSpan(n - residualFitCount, residualFitCount), _sampleRateHz, fundamentalFreqHz);
                    }

                    BroadcastScopeFrame(channel, seq, timeBuf.AsSpan(0, n), _sampleRateHz);
                    if (residualFit is { } fit)
                        BroadcastScopeResidualFrame(channel, seq, timeBuf.AsSpan(n - residualFitCount, residualFitCount), _sampleRateHz, fit);
                }
                finally
                {
                    ArrayPool<double>.Shared.Return(ampBuf);
                }
            };
        }
        finally
        {
            ArrayPool<double>.Shared.Return(windowed);
            ArrayPool<Complex>.Shared.Return(spec);
            if (!ampBufOwnedByAction)
                ArrayPool<double>.Shared.Return(ampBuf);
            ArrayPool<double>.Shared.Return(psdBuf);
            ArrayPool<double>.Shared.Return(psdWeightedBuf);
        }
    }

    /// <summary>
    /// The microphone correction in force on <paramref name="channelIndex"/>, or null for none:
    /// the switch off, nothing assigned, or a run that asked for <see cref="SpectrumPipelineOptions.IgnoreMicrophone"/>.
    /// The tables are rebuilt only when the assignment's version, the FFT size or the bin size moves;
    /// the entry is read fresh every tick, so a rename or a new sensitivity reaches the stamp at once.
    /// </summary>
    private AppliedMicrophone? ResolveMicrophone(
        SpectrumPipelineOptions options, int channelIndex, int specLen, double binSizeHz)
    {
        if (options.IgnoreMicrophone || microphones?.InForce(channelIndex) is not { } inForce)
            return null;

        var key = (inForce.Version, specLen, binSizeHz);
        if (_microphoneKey[channelIndex] != key
            || _microphoneCorrection[channelIndex] is not { } correction
            || _microphonePowerGain[channelIndex] is not { } powerGain)
        {
            correction = new Complex[specLen];
            powerGain = new double[specLen];
            FillMicrophoneTables(inForce.Correction, binSizeHz, correction, powerGain);
            _microphoneCorrection[channelIndex] = correction;
            _microphonePowerGain[channelIndex] = powerGain;
            _microphoneKey[channelIndex] = key;
        }

        return new AppliedMicrophone(inForce.Entry, correction, powerGain);
    }

    private static void FillMicrophoneTables(MicrophoneCorrection curve, double binSizeHz, Span<Complex> correction, Span<double> powerGain)
    {
        curve.FillCorrection(binSizeHz, correction);
        for (int k = 0; k < correction.Length; k++)
        {
            var c = correction[k];
            powerGain[k] = (c.Real * c.Real) + (c.Imaginary * c.Imaginary);
        }
    }

    /// <summary>One channel's microphone, and its correction as a complex table and as a power gain.</summary>
    private readonly record struct AppliedMicrophone(MicrophoneEntry Entry, Complex[] Correction, double[] PowerGain);

    /// <summary>
    /// The per-bin power gain for the weighting in effect, or empty when nothing weighs anything
    /// (no standard and no populated user slot) -- so the unweighted path costs nothing at all.
    /// A user slot that is checked but empty resolves to flat, which the panel says out loud.
    /// </summary>
    private ReadOnlySpan<double> ResolvePowerGain(SpectrumPipelineOptions options, int specLen, double binSizeHz)
    {
        var spec = options.Weighting;
        int userVersion = userWeighting?.Version ?? 0;
        var key = (spec, userVersion, specLen, binSizeHz);
        if (_weightingKey == key)
            return _weightingPowerGain is null ? ReadOnlySpan<double>.Empty : _weightingPowerGain.AsSpan(0, specLen);

        var curve = BuildCurve(spec, userWeighting);
        _weightingKey = key;
        if (curve is null)
        {
            _weightingPowerGain = null;
            return ReadOnlySpan<double>.Empty;
        }

        if (_weightingPowerGain is null || _weightingPowerGain.Length != specLen)
            _weightingPowerGain = new double[specLen];
        WeightingTable.FillPowerGains(curve, binSizeHz, _weightingPowerGain);
        return _weightingPowerGain;
    }

    /// <summary>The combined curve for <paramref name="spec"/>, or null when it weighs nothing.</summary>
    internal static IWeightingCurve? BuildCurve(WeightingSpec spec, UserWeightingSetting? userWeighting)
    {
        var parts = new List<IWeightingCurve>(3);
        if (spec.Standard != WeightingStandard.None)
            parts.Add(StandardWeighting.For(spec.Standard));
        if (spec.User1 && userWeighting?.CurveFor(1) is { } user1)
            parts.Add(user1);
        if (spec.User2 && userWeighting?.CurveFor(2) is { } user2)
            parts.Add(user2);

        return parts.Count switch
        {
            0 => null,
            1 => parts[0],
            _ => new CompositeWeighting([.. parts]),
        };
    }

    private static string DescribeWeighting(WeightingSpec spec)
    {
        if (spec.IsNone)
            return "none";
        var parts = new List<string>(3);
        if (spec.Standard != WeightingStandard.None)
            parts.Add(spec.Standard.ToString());
        if (spec.User1)
            parts.Add("User1");
        if (spec.User2)
            parts.Add("User2");
        return string.Join("+", parts);
    }

    /// <summary>
    /// How much narrower than the full span a <b>live</b> client's zoom window has to be before it
    /// is worth encoding a separate, denser frame for it on every tick.
    ///
    /// Measured on the log axis, because that is what the column budget is spread over: a window
    /// covering 1/4 of the span's decades receives 1/4 of the overview's columns, so a dedicated
    /// frame gives it 4x the resolution.
    ///
    /// <para>It was 4.0, and that made a modest zoom look broken: drag a 2x box and the chart
    /// re-scaled while the bytes on the wire did not change at all, so the min/max band stayed
    /// exactly as coarse as it had been (Joost, 2026-10-08, asking why zooming into the band did
    /// not expand it). 1.5 is the smallest zoom still worth a second encode — below that the
    /// resolution gained is under half a column per column.</para>
    ///
    /// <para>What it protects is the per-tick cost, and only that: one extra decimation and encode
    /// per distinct window, twenty times a second. The overwhelmingly common case (nobody zoomed)
    /// is unaffected at any value, since a client with no viewport never takes this path — and
    /// <see cref="ResendRetainedTo"/>, which encodes once per gesture rather than per tick,
    /// deliberately ignores this constant.</para>
    /// </summary>
    private const double ZoomedFrameMinFactor = 1.5;

    private void BroadcastSpectrumFrame(StreamChannel channel, uint seq, ReadOnlySpan<double> ampPower, double binSizeHz, SpectrumPipelineOptions options)
    {
        var clients = hub.ClientViewports();
        if (clients.Length == 0)
            return;

        int specLen = ampPower.Length;
        int overviewLoBin = Math.Clamp((int)Math.Round(options.DisplayLoFreqHz / binSizeHz), 1, specLen - 2);
        int overviewHiBin = specLen - 1;
        double fullDecades = LogSpan(overviewLoBin, overviewHiBin);

        // Group the zoomed clients by window so N clients looking at the same range cost one
        // encode, not N. Everyone else shares the single overview frame.
        Dictionary<SpectrumViewport, List<Guid>>? zoomed = null;
        List<Guid>? overview = null;

        foreach (var (id, viewport) in clients)
        {
            if (TryResolveZoom(viewport, binSizeHz, specLen, overviewLoBin, fullDecades, out _, out _))
            {
                zoomed ??= [];
                if (!zoomed.TryGetValue(viewport!, out var ids))
                    zoomed[viewport!] = ids = [];
                ids.Add(id);
            }
            else
            {
                (overview ??= []).Add(id);
            }
        }

        if (overview is not null)
        {
            byte[] frame = BuildSpectrumFrame(
                channel, seq, ampPower, binSizeHz, overviewLoBin, overviewHiBin, options.DisplayColumns, zoomed: false);
            foreach (var id in overview)
                hub.Send(id, frame);
        }

        if (zoomed is null)
            return;

        foreach (var (viewport, ids) in zoomed)
        {
            TryResolveZoom(viewport, binSizeHz, specLen, overviewLoBin, fullDecades, out int loBin, out int hiBin);
            byte[] frame = BuildSpectrumFrame(
                channel, seq, ampPower, binSizeHz, loBin, hiBin, options.DisplayColumns, zoomed: true);
            foreach (var id in ids)
                hub.Send(id, frame);
        }
    }

    private static double LogSpan(int loBin, int hiBin) =>
        loBin >= 1 && hiBin > loBin ? Math.Log((double)hiBin / loBin) : 0.0;

    /// <summary>
    /// Turns a client's requested window into a bin range, clamped inside the displayed span.
    /// Returns false (bins unset) when there is no window to resolve — no viewport, or a
    /// degenerate one.
    ///
    /// <para>Separate from the threshold below because the two callers disagree about the
    /// threshold and must not disagree about the arithmetic: the live path pays per tick and
    /// applies <see cref="ZoomedFrameMinFactor"/>, while <see cref="ResendRetainedTo"/> pays once
    /// per gesture and honours any window at all.</para>
    /// </summary>
    private static bool ResolveWindowBins(
        SpectrumViewport? viewport, double binSizeHz, int specLen, int overviewLoBin,
        out int loBin, out int hiBin)
    {
        loBin = 0;
        hiBin = 0;

        if (viewport is null)
            return false;

        loBin = Math.Clamp((int)Math.Floor(viewport.LoFreqHz / binSizeHz), overviewLoBin, specLen - 2);
        hiBin = Math.Clamp((int)Math.Ceiling(viewport.HiFreqHz / binSizeHz), loBin + 1, specLen - 1);
        return true;
    }

    /// <summary>
    /// <see cref="ResolveWindowBins"/>, plus the live path's question: is this zoomed in far enough
    /// to be worth a second decimation and encode on every tick? Returns false for no viewport, a
    /// degenerate one, or anything under <see cref="ZoomedFrameMinFactor"/>.
    /// </summary>
    private static bool TryResolveZoom(
        SpectrumViewport? viewport, double binSizeHz, int specLen, int overviewLoBin, double fullDecades,
        out int loBin, out int hiBin)
    {
        if (fullDecades <= 0.0 || !ResolveWindowBins(viewport, binSizeHz, specLen, overviewLoBin, out loBin, out hiBin))
        {
            loBin = 0;
            hiBin = 0;
            return false;
        }

        return LogSpan(loBin, hiBin) * ZoomedFrameMinFactor <= fullDecades;
    }

    internal static byte[] BuildSpectrumFrame(
        StreamChannel channel, uint seq, ReadOnlySpan<double> ampPower, double binSizeHz,
        int loBin, int hiBin, int maxColumns, bool zoomed)
    {
        // Never more columns than there are bins to put in them: past that point extra columns just
        // repeat single bins and cost bandwidth for nothing.
        int columnCount = Math.Clamp(hiBin - loBin + 1, 1, maxColumns);

        // Pooled, all five, because they are scratch: the only thing that leaves this method is the
        // encoded frame, which is copied out of them. Allocated fresh they were 62 kB per channel
        // per tick -- with a browser attached, about 60 % of everything this process allocated
        // (4.05 MB/s at 4096 points, measured 2026-12-05; see docs/rules/performance-and-
        // diagnostics.md). Every element in range is written before it is read: the decimator
        // fills every column, and the loop below every frequency and mean.
        MinMax[] columnsBuf = ArrayPool<MinMax>.Shared.Rent(columnCount);
        double[] centerBinsBuf = ArrayPool<double>.Shared.Rent(columnCount);
        double[] columnMeansBuf = ArrayPool<double>.Shared.Rent(columnCount);
        float[] columnFreqsBuf = ArrayPool<float>.Shared.Rent(columnCount);
        float[] columnMeansDbvBuf = ArrayPool<float>.Shared.Rent(columnCount);
        try
        {
            var columns = columnsBuf.AsSpan(0, columnCount);
            var centerBins = centerBinsBuf.AsSpan(0, columnCount);
            // The per-column mean, taken in the same linear power as the min/max and converted to dBV
            // with them below. THIS is the one place it can be computed correctly: a mean does not
            // commute with a logarithm the way min and max do, so the stored path -- which decimates
            // dBV -- has to undo its own first. See SpectrumDecimator's remarks.
            var columnMeans = columnMeansBuf.AsSpan(0, columnCount);
            // DecimateLogWithCenters (not the plain DecimateLog + a client-side reconstruction
            // formula) because the column-to-bin mapping is only a smooth log curve when there are
            // many more source bins than columns; for a small FFT decimated to ~1600 columns, most
            // low-frequency columns collapse to single adjacent bins and a formula-based frequency
            // would be wrong by orders of magnitude. The actual center bin this call used is the only
            // thing safe to send as "this column's frequency".
            //
            // Slicing at hiBin is what makes a zoomed frame work: the decimator spreads its columns
            // across [loBin, end-of-span], so a shorter span is a denser one for the same budget.
            SpectrumDecimator.DecimateLogWithCenters(ampPower[..(hiBin + 1)], columns, centerBins, loBin, columnMeans);

            var columnFreqsHz = columnFreqsBuf.AsSpan(0, columnCount);
            var columnMeansDbv = columnMeansDbvBuf.AsSpan(0, columnCount);

            // ampPower is the square of AmplitudeSpectrum.PeakVoltsPerBin, i.e. volts *peak* squared —
            // so dBV = 10*log10(power / 2), the /2 being (Vpk/sqrt2)^2. Dropping it put every value on
            // this chart, trace and noise floor alike, exactly 3.01 dB high, and disagreeing by that
            // much with the meters frame (which reaches dBV through PsdSpectrum/HarmonicAnalyzer and
            // was the only path the tests checked). See AmplitudeSpectrum.VrmsAt/DbvAt, and the
            // golden-test convention in CLAUDE.md: 1 kHz at 1.0 V peak, Hann, reads -3.01 dBV.
            //
            // Converting only the ~2*columnCount decimated values, not all specLen bins, is why
            // decimation runs before this conversion rather than after.
            for (int i = 0; i < columns.Length; i++)
            {
                columns[i] = new MinMax(
                    SpectrumRecordAnalyzer.PowerToDbv(columns[i].Min),
                    SpectrumRecordAnalyzer.PowerToDbv(columns[i].Max));
                columnFreqsHz[i] = (float)(centerBins[i] * binSizeHz);
                columnMeansDbv[i] = (float)SpectrumRecordAnalyzer.PowerToDbv(columnMeans[i]);
            }

            return StreamFrame.EncodeSpectrum(
                channel, seq, (float)(loBin * binSizeHz), (float)(hiBin * binSizeHz),
                columnFreqsHz, columns, StreamMsgType.Spectrum, logSpaced: true, zoomed: zoomed,
                columnMeans: columnMeansDbv);
        }
        finally
        {
            ArrayPool<MinMax>.Shared.Return(columnsBuf);
            ArrayPool<double>.Shared.Return(centerBinsBuf);
            ArrayPool<double>.Shared.Return(columnMeansBuf);
            ArrayPool<float>.Shared.Return(columnFreqsBuf);
            ArrayPool<float>.Shared.Return(columnMeansDbvBuf);
        }
    }

    /// <summary>
    /// How many of the most recent time-domain samples the oscilloscope view gets per tick,
    /// independent of FFT size — a 1,048,576-point FFT's whole window would be both far more data
    /// than a chart can usefully show and a multi-second-long "instant" that isn't a waveform
    /// snapshot anymore. Fixed rather than a fraction of FftSize so the on-screen time span only
    /// depends on sample rate (e.g. ~43 ms at 48 kHz, ~11 ms at 192 kHz), not on unrelated
    /// spectrum-analysis settings.
    /// </summary>
    private const int ScopeSampleCount = 2048;

    /// <summary>
    /// How many whole periods of the fundamental <see cref="ResidualFitCount"/> asks for. Measured
    /// on a deliberately dirty 20 Hz record (tone + 2 % DC offset + a wandering LF component + the
    /// simulator's harmonic stack), against the stack's own RMS over the subtracted tail: 0.4
    /// periods reads −14.4 dB (the fit has eaten the harmonics), 0.9 periods −2.7 dB, 2.2 periods
    /// −0.8 dB, and from 3.4 periods up it is within 0.2 dB at every window out to the whole
    /// record. Four is the first setting comfortably inside that.
    /// </summary>
    private const int ResidualFitPeriods = 4;

    /// <summary>
    /// The shortest residual fit window. Well above <see cref="ScopeSampleCount"/> (the tail has to
    /// lie *inside* the window) and already 42 periods of 1 kHz at 192 kHz, so the periods term
    /// above only binds below about 94 Hz there.
    /// </summary>
    private const int ResidualFitMinSamples = 8192;

    /// <summary>
    /// The longest residual fit window, and the reason this bound exists at all: the fit is O(n) per
    /// Gauss–Newton iteration with two <see cref="Math.SinCos(double)"/> calls and twenty
    /// multiply-accumulates per sample, and it runs inline on the pipeline's tick worker. Over a
    /// whole 1,048,576-point record that measured <b>2.65 s per channel</b> — against a 50 ms tick —
    /// so the worker never came up for air, the scope updated once every few seconds, and the
    /// residual frame reached the browser seconds after the raw frame of its own tick, past the
    /// client's 40 ms scope-group deadline: the oscilloscope alternated between a residual it could
    /// not pair with a raw frame and a raw frame with no residual, which is the "flickering, and it
    /// says no fundamental to remove" report of 2026-09-28. At this cap one fit is ~32 ms, and the
    /// cap only binds below about 47 Hz at 192 kHz, where it still buys 3.4 periods at 20 Hz.
    /// <para><b>That was one cause of those symptoms and not the only one</b> — this comment claimed
    /// the report outright until 2026-10-02, when the second was measured. The transport splits a
    /// tick the same way: <see cref="SpectrumBroadcastHub"/> evicted a client's oldest queued frame
    /// silently, and with the residual on there are 12 frames per tick against what was then a
    /// capacity of 8, so under ordinary CPU contention a real browser client lost ~3 % of them —
    /// every loss a group this client cannot pair. Nothing distinguished the two, which is why both
    /// were fixed blind. The hub counts its evictions now and
    /// <see cref="Endpoints.DeviceStatusResponse.DroppedStreamFramesMax"/> carries the count to the
    /// status bar, so the next report of this says which half it is.</para>
    /// <para>Bounding is not a compromise against the whole-record fit, it is better at the tail:
    /// on the dirty record above, the whole-record fit read <b>+0.44 to +0.75 dB</b> over the
    /// harmonic stack it should have left behind, because it averages a wandering LF component over
    /// the entire record instead of tracking it where the subtraction actually happens, while every
    /// bounded window from 3.4 periods up stayed within 0.2 dB.</para>
    /// </summary>
    private const int ResidualFitMaxSamples = 32768;

    /// <summary>
    /// Broadcasts the tail of this tick's already-captured time-domain window as a scope frame —
    /// reuses <paramref name="timeDomainSamples"/> (the same raw, unwindowed snapshot
    /// <see cref="ComputeTimeDomainLevels"/> reads) rather than touching the ring buffer again, so
    /// this costs one more encode+broadcast per tick, not another snapshot.
    /// </summary>
    private void BroadcastScopeFrame(StreamChannel channel, uint seq, ReadOnlySpan<double> timeDomainSamples, double sampleRateHz)
    {
        int count = Math.Min(ScopeSampleCount, timeDomainSamples.Length);
        var tail = timeDomainSamples[^count..];

        float[] samples = ArrayPool<float>.Shared.Rent(count);
        try
        {
            for (int i = 0; i < count; i++)
                samples[i] = (float)tail[i];

            byte[] frame = StreamFrame.EncodeScope(channel, seq, (float)(1.0 / sampleRateHz), samples.AsSpan(0, count));
            hub.Broadcast(frame);
        }
        finally
        {
            ArrayPool<float>.Shared.Return(samples);
        }
    }

    /// <summary>
    /// The window the residual's fundamental is fitted over: a slice at the <em>end</em> of the
    /// record, long enough to hold <see cref="ResidualFitPeriods"/> whole periods of the
    /// fundamental and never shorter than <see cref="ResidualFitMinSamples"/> or longer than
    /// <see cref="ResidualFitMaxSamples"/>.
    ///
    /// <para>It is a slice of the end rather than of the beginning because the tail this fit is
    /// subtracted from is at the end: evaluating the fit inside the window it was made on keeps a
    /// frequency error from integrating into a phase error across a gap. It is longer than that
    /// tail because the tail alone cannot carry the fit — a 20 Hz tone is under one period in 2048
    /// samples at 48 kHz, where amplitude, phase and the DC term are barely separable. And it is
    /// bounded because the whole record can be 1,048,576 samples; see
    /// <see cref="ResidualFitMaxSamples"/> for what that cost and what it broke.</para>
    /// </summary>
    internal static int ResidualFitCount(int recordLength, double sampleRateHz, double fundamentalFreqHz)
    {
        long forPeriods = (long)Math.Ceiling(ResidualFitPeriods * sampleRateHz / fundamentalFreqHz);
        int count = (int)Math.Clamp(forPeriods, ResidualFitMinSamples, ResidualFitMaxSamples);

        // A record shorter than the window is the whole window there is. It can never fall below
        // the tail this way: the tail is itself clamped to the record length below, and the floor
        // above is four times ScopeSampleCount.
        return Math.Min(count, recordLength);
    }

    /// <summary>
    /// The raw scope tail with the fundamental removed. <paramref name="fitWindow"/> is the slice
    /// <see cref="ResidualFitCount"/> chose -- the end of the record -- and the subtraction is
    /// evaluated on that window's own tail. <paramref name="fit"/> was taken by the caller, before
    /// the raw scope frame went out, so that the expensive half of this does not sit between the
    /// two frames of one tick; see the call site.
    /// </summary>
    private void BroadcastScopeResidualFrame(
        StreamChannel channel, uint seq, ReadOnlySpan<double> fitWindow, double sampleRateHz, in SineFitResult fit)
    {
        int count = Math.Min(ScopeSampleCount, fitWindow.Length);
        float[] samples = ArrayPool<float>.Shared.Rent(count);
        try
        {
            SineFit.Subtract(fitWindow, fit, sampleRateHz, fitWindow.Length - count, samples.AsSpan(0, count));
            hub.Broadcast(StreamFrame.EncodeScope(channel, seq, (float)(1.0 / sampleRateHz), samples.AsSpan(0, count), StreamFlags.ScopeResidual));
        }
        finally
        {
            ArrayPool<float>.Shared.Return(samples);
        }
    }

    private void BroadcastMetersFrame(StreamChannel channel, uint seq, SpectrumMeters meters, bool held)
    {
        byte[] frame = StreamFrame.EncodeMeters(
            channel, seq, meters.FundamentalFreqHz, meters.BinSizeHz,
            meters.ThdPercent, meters.ThdNPercent, meters.SnrDb, meters.FundamentalDbv, meters.NoiseFloorDbv,
            meters.PeakDbv, meters.TotalRmsDbv, meters.Harmonics, meters.OtherPeaks, (uint)meters.AveragesTaken, held);
        hub.Broadcast(frame);
    }

    /// <summary>
    /// Judges one record for a break in the steady tone being played, and returns the worst
    /// reading over the records averaged into this channel's trace since the last flush.
    ///
    /// <para>Only on a single-shot capture -- what every runner takes and the free-running display
    /// never does, so the live screen pays nothing -- and only while
    /// <see cref="SpectrumPipelineOptions.StimulusSingleToneHz"/> names a tone. O(N) on the raw
    /// record, so a point costs well under a millisecond more at 131 072 points.</para>
    /// </summary>
    private ToneBreakReading? TrackToneBreak(int channelIndex, SpectrumPipelineOptions options, ReadOnlySpan<double> record, long generation)
    {
        if (!options.SingleShot || options.StimulusSingleToneHz is not { } toneHz)
        {
            _toneBreak[channelIndex] = null;
            return null;
        }

        ToneBreakReading? reading = ToneBreakDetector.Find(record, _sampleRateHz, toneHz);
        ToneBreakReading? earlier = _toneBreak[channelIndex] is { } kept && kept.Generation == generation ? kept.Reading : null;

        ToneBreakReading? worst = (earlier, reading) switch
        {
            ({ } a, { } b) => b.Severity > a.Severity ? b : a,
            ({ } a, null) => a,
            (null, { } b) => b,
            _ => null,
        };

        _toneBreak[channelIndex] = worst is { } w ? (generation, w) : null;
        return worst;
    }

    private void UpdateRetainedSnapshot(
        int channelIndex, ReadOnlySpan<double> ampPower, double binSizeHz, int fftSize,
        WindowType windowType, WindowSums sums, SpectrumMeters? meters, NoiseFigures noise, WeightingSpec weighting, uint seq,
        SweepPreviewSeries? previewFft, SweepPreviewSeries? previewScope,
        ReadOnlySpan<Complex> complexSpectrum,
        float peakDbv, float totalRmsDbv, int averagesTaken, float externalGainDb,
        AveragingMode averaging, int averageCount, MicrophoneEntry? microphone, ToneBreakReading? toneBreak)
    {
        lock (_retainedLock)
        {
            // The staging slot, not _retained: CommitTick publishes the tick's channels together.
            var retained = _staging[channelIndex];
            retained.Microphone = microphone;
            retained.ToneBreak = toneBreak;
            retained.Averaging = averaging;
            retained.AverageCount = averageCount;
            retained.Capture = CaptureContextProvider?.Invoke();
            if (retained.AmpPower is null || retained.AmpPower.Length != ampPower.Length)
                retained.AmpPower = new double[ampPower.Length];

            ampPower.CopyTo(retained.AmpPower);
            retained.CapturedUtc = DateTimeOffset.UtcNow;
            retained.SampleRateHz = _sampleRateHz;
            retained.BinSizeHz = binSizeHz;
            retained.FftSize = fftSize;
            retained.Window = windowType;
            retained.Sums = sums;
            retained.Meters = meters;
            retained.Noise = noise;
            retained.Weighting = weighting;
            retained.PeakDbv = peakDbv;
            retained.TotalRmsDbv = totalRmsDbv;
            retained.AveragesTaken = averagesTaken;
            retained.ExternalGainDb = externalGainDb;
            retained.Seq = seq;
            retained.PreviewFft = previewFft;
            retained.PreviewScope = previewScope;

            // Copied rather than aliased: `spec` is a pooled buffer that ProcessChannel returns the
            // moment it finishes, and the retained snapshot outlives the tick that produced it.
            if (complexSpectrum.IsEmpty)
            {
                retained.Complex = null;
            }
            else
            {
                if (retained.Complex is null || retained.Complex.Length != complexSpectrum.Length)
                    retained.Complex = new Complex[complexSpectrum.Length];
                complexSpectrum.CopyTo(retained.Complex);
            }
        }
    }

    /// <summary>
    /// At most this many (x, min, max) columns in a decimated sweep-point preview — small enough
    /// that a whole stereo sweep's worth of previews is negligible next to the full-resolution
    /// spectra a saved FFT result stores, generous enough that a waveform or a spectrum's harmonic
    /// structure still reads clearly on a small chart.
    /// </summary>
    public const int PreviewMaxColumns = 200;

    /// <summary>
    /// Decimates the current tick's (already-averaged) power spectrum into a small FFT preview,
    /// the same log-spaced min/max convention <see cref="BuildSpectrumFrame"/> uses for the live
    /// chart, just capped at far fewer columns. <paramref name="ampPower"/> is peak-volts squared,
    /// same as everywhere else in this class -- converted to dBV only for the handful of columns
    /// actually kept, not the full spectrum.
    /// </summary>
    private static SweepPreviewSeries BuildFftPreview(ReadOnlySpan<double> ampPower, double binSizeHz, double displayLoFreqHz)
    {
        int specLen = ampPower.Length;
        int loBin = Math.Clamp((int)Math.Round(displayLoFreqHz / binSizeHz), 1, specLen - 2);
        int hiBin = specLen - 1;
        int columnCount = Math.Clamp(hiBin - loBin + 1, 1, PreviewMaxColumns);

        var columns = new MinMax[columnCount];
        var centerBins = new double[columnCount];
        SpectrumDecimator.DecimateLogWithCenters(ampPower[..(hiBin + 1)], columns, centerBins, loBin);

        var freqHz = new float[columnCount];
        var dbvMin = new float[columnCount];
        var dbvMax = new float[columnCount];
        for (int i = 0; i < columnCount; i++)
        {
            freqHz[i] = (float)(centerBins[i] * binSizeHz);
            dbvMin[i] = (float)(SpectrumRecordAnalyzer.PowerToDbv(columns[i].Min));
            dbvMax[i] = (float)(SpectrumRecordAnalyzer.PowerToDbv(columns[i].Max));
        }

        return new SweepPreviewSeries(freqHz, dbvMin, dbvMax);
    }

    /// <summary>
    /// Decimates a window of this tick's raw (unwindowed) time-domain samples into a small
    /// oscilloscope preview, spanning <see cref="ScopeDisplayWindow.SecondsFor"/> of the located
    /// fundamental so a high-frequency sweep point isn't drawn as a barely-visible sliver. Falls
    /// back to the same span the live oscilloscope's own frame covers
    /// (<see cref="ScopeSampleCount"/>) when no fundamental was found -- the noise-floor pass has no
    /// tone to size a period-based window around.
    ///
    /// The window starts at the first rising zero-crossing rather than at a fixed tail offset --
    /// the same trigger search <c>OscilloscopeChart.vue</c>'s <c>findTriggerWindow</c> does for the
    /// live FFT screen's oscilloscope, ported here because this preview is decimated server-side
    /// (min/max, ≤ <see cref="PreviewMaxColumns"/> points): the raw per-sample resolution a crossing
    /// search needs does not survive that decimation, so unlike the live view this has to trigger
    /// before it shrinks the data, not after. Each channel triggers off its own crossing rather than
    /// sharing one the way the live view's two channels do (see that component's remarks on why it
    /// picks one trigger source for both) -- SpectrumPipeline processes channels independently and
    /// has no per-tick view of the other one's samples to share a trigger point with, and for a
    /// diagnostic preview (not a phase measurement) each trace reading as a clean waveform matters
    /// more than the two staying phase-locked to each other.
    ///
    /// Values are decimated linearly (not log, unlike the FFT preview): a waveform's x-axis is
    /// time, which has no meaningful log spacing.
    /// </summary>
    private SweepPreviewSeries BuildScopePreview(ReadOnlySpan<double> timeDomainSamples, double sampleRateHz, float? fundamentalFreqHz)
    {
        int n = timeDomainSamples.Length;
        double displaySeconds = fundamentalFreqHz is { } f && f > 0.0
            ? ScopeDisplayWindow.SecondsFor(f)
            : ScopeSampleCount / sampleRateHz;

        int sampleCount = Math.Clamp((int)Math.Round(displaySeconds * sampleRateHz), 1, n);
        ReadOnlySpan<double> window;

        if (fundamentalFreqHz is { } freqHz && freqHz > 0.0)
        {
            // Widened by one period so a crossing found near the end of the search buffer still
            // leaves room for the full display window after it -- matching a display window
            // narrower than what was searched (see findTriggerWindow's own "available" clamp) is
            // the exception, not the rule.
            double periodSamples = sampleRateHz / freqHz;
            int searchBufferCount = Math.Clamp(sampleCount + (int)Math.Ceiling(periodSamples), 1, n);
            var searchBuffer = timeDomainSamples[^searchBufferCount..];

            // Bounded to one period, same as the live view: a periodic signal cannot need more than
            // that to find its own rising edge, and an unbounded search risks eating the very buffer
            // the window is measured against on a tone riding a large low-frequency component.
            int searchLimit = Math.Min(searchBuffer.Length, (int)Math.Ceiling(periodSamples) + 1);
            int crossingIndex = 0;
            for (int i = 1; i < searchLimit; i++)
            {
                if (searchBuffer[i - 1] < 0.0 && searchBuffer[i] >= 0.0)
                {
                    crossingIndex = i;
                    break;
                }
            }

            // No crossing found means there is no clean one to find (the live view's own fallback);
            // starting at the raw beginning of the search buffer is no worse.
            int available = searchBuffer.Length - crossingIndex;
            window = searchBuffer.Slice(crossingIndex, Math.Min(sampleCount, available));
        }
        else
        {
            window = timeDomainSamples[^sampleCount..];
        }

        int columnCount = Math.Clamp(window.Length, 1, PreviewMaxColumns);
        var columns = new MinMax[columnCount];
        SpectrumDecimator.DecimateLinear(window, columns);

        // The decimator's own column boundaries are evenly spaced up to integer rounding, so a
        // column's center time is recovered from its index rather than threaded out of Decimate as
        // a second array (as DecimateLogWithCenters does for the log case, where the boundaries are
        // NOT evenly spaced and reconstructing them would be wrong) -- see that method's remarks.
        double actualSeconds = window.Length / sampleRateHz;
        var timeS = new float[columnCount];
        var vMin = new float[columnCount];
        var vMax = new float[columnCount];
        for (int i = 0; i < columnCount; i++)
        {
            timeS[i] = (float)((i + 0.5) / columnCount * actualSeconds);
            vMin[i] = (float)columns[i].Min;
            vMax[i] = (float)columns[i].Max;
        }

        return new SweepPreviewSeries(timeS, vMin, vMax);
    }

    /// <summary>Mutable per-channel retention slot backing <see cref="_retained"/> -- see its own remarks.</summary>
    private sealed class RetainedSpectrum
    {
        public double[]? AmpPower;
        public DateTimeOffset CapturedUtc;
        public double SampleRateHz;
        public double BinSizeHz;
        public int FftSize;
        public WindowType Window;
        public WindowSums Sums;
        public SpectrumMeters? Meters;
        public NoiseFigures? Noise;
        public WeightingSpec Weighting = WeightingSpec.None;

        // What ComputeMeters needs that the spectrum cannot give back, kept so the capture can be
        // analysed again under different options -- see ReanalyseRetained. Held here rather than
        // read off Meters because a re-analysis may legitimately produce no meters at all, and
        // taking them from a record that can be null would lose them the first time it did.
        public float PeakDbv;
        public float TotalRmsDbv;
        public int AveragesTaken;
        public float ExternalGainDb;
        public AveragingMode Averaging;
        public int AverageCount = 1;
        public CaptureContext? Capture;
        public uint Seq;
        public SweepPreviewSeries? PreviewFft;
        public SweepPreviewSeries? PreviewScope;
        public Complex[]? Complex;

        /// <summary>
        /// The microphone whose correction is in this trace, null for none. The entry itself rather
        /// than its name, so a re-analysis divides out exactly what was applied even if the library
        /// has been re-imported since -- the compromise the weighting has to make, avoided.
        /// </summary>
        public MicrophoneEntry? Microphone;

        /// <summary>
        /// Where this record's first sample is on the pipeline's frame count, -1 where unknown --
        /// see <see cref="RetainedRecordStartFrame"/>.
        /// </summary>
        public long RecordStartFrame = -1;

        /// <summary>The worst tone-break reading over this trace's records -- see <see cref="SpectrumSnapshot.ToneBreak"/>.</summary>
        public ToneBreakReading? ToneBreak;
    }

}
