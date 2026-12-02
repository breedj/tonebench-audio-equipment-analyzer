using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Streaming;

/// <summary>Where the engine is in the arm / trigger / fill / hold cycle.</summary>
public enum ScopeEngineState
{
    /// <summary>Not armed, and nothing coming. A Single that has delivered sits here.</summary>
    Idle,

    /// <summary>Armed and scanning for a qualifying event.</summary>
    Waiting,

    /// <summary>Triggered; waiting for the post-trigger samples to arrive before the record is whole.</summary>
    Filling,

    /// <summary>A record is ready to be taken. <see cref="ScopeRunMode.Single"/> stays here until re-armed.</summary>
    Held,

    /// <summary>
    /// <see cref="ScopeRunMode.Roll"/>: no trigger at all, and the newest window is the record.
    ///
    /// <para>Its own state rather than <see cref="Idle"/>, which is what it used to be: idle means
    /// nothing is coming, and a Roll run that sat there committed no record ever — the mode was
    /// offered in the picker, accepted by the runner and then produced a screen that stayed blank
    /// for ever. Nothing scans and nothing fills here; see <c>NewestWindow</c>.</para>
    /// </summary>
    Rolling,
}

/// <summary>
/// Drives the oscilloscope's capture: feeds the stream into <see cref="ScopeCaptureBuffer"/>,
/// walks the trigger over it, and commits a record once the post-trigger samples have arrived.
///
/// <para>The whole reason this is a state machine fed block by block, rather than a search over a
/// record someone already captured, is that the two things a scope must have both need it.
/// <b>Pre-trigger</b> is samples from before the event, so the event has to be found as it passes.
/// And <b>holdoff</b>, pulse width, dropout and runt are state machines over the contiguous stream;
/// a search inside a finished window cannot express any of them.</para>
///
/// <para>Not thread-safe by design: it is driven from one thread, the consumer side of
/// <c>DeviceSessionService.PumpAsync</c>, which is where the blocks arrive. Only
/// <see cref="TakeRecord"/> and the state are read from elsewhere, and both are cheap snapshots.</para>
/// </summary>
public sealed class ScopeTriggerEngine(ScopeCaptureBuffer buffer)
{
    private readonly ScopeCaptureBuffer _buffer = buffer;
    private readonly object _handoff = new();

    private ScopeCaptureSpec _spec;
    private IScanTrigger? _scanner;

    /// <summary>
    /// A retune waiting to be taken up, built on the caller's thread and applied on the stream's.
    /// See <see cref="Retune"/>.
    /// </summary>
    private (ScopeCaptureSpec Spec, IScanTrigger Scanner, long Generation)? _pending;

    /// <summary>
    /// Counts arms and retunes as they are <i>asked for</i> (under <see cref="_handoff"/>), and
    /// <see cref="_generation"/> is the one in service on the stream's thread. Every committed
    /// record is stamped with the latter — see <see cref="ScopeRecord.SettingsGeneration"/>.
    /// </summary>
    private long _generationIssued;
    private long _generation;

    /// <summary>
    /// A record has been asked for by hand — see <see cref="ForceTrigger"/>. Under
    /// <see cref="_handoff"/>: it is set from a request thread and taken up on the stream's.
    /// </summary>
    private bool _forceRequested;
    private ScopeEngineState _state = ScopeEngineState.Idle;
    private ScopeRecord? _record;

    private long _armedAt;
    private long _recordStart;
    private long _recordEnd;
    private double _triggerPosition;
    private bool _forced;

    private long _droppedAtArm;
    private long _droppedSeen;

    /// <summary>
    /// Records committed this acquisition, whether or not anything ever took them.
    ///
    /// <para>The point of counting it at all is that <see cref="_record"/> is <b>one</b> slot and
    /// <see cref="FillIfReady"/> overwrites it: a consumer slower than the commit rate loses the
    /// ones in between, and nothing downstream can see that it happened. Against
    /// <c>OscilloscopeRunner</c>'s own collected count, the difference <i>is</i> that loss.</para>
    /// </summary>
    private long _commits;

    /// <summary>Scratch for the trigger scan, grown to the largest block seen.</summary>
    private double[] _scan = new double[4096];

    /// <summary>
    /// The trigger coupling in force, and the block just written seen through it.
    ///
    /// <para><b>Filtered in <see cref="Write"/> rather than in <see cref="ScanForTrigger"/>, and
    /// that is forced rather than preferred.</b> A one-pole filter is state over a sample sequence,
    /// so it has to see every sample exactly once and in order — while the scan runs in chunks and
    /// <i>rewinds</i> (a hit whose pre-trigger history is not there yet sends it back to
    /// <c>hit.Index + 2</c>), so filtering there would run some samples twice and others not at
    /// all.</para>
    ///
    /// <para><b>One block's worth is enough, which is the thing worth noticing.</b> Every scan
    /// covers only the samples this Write added — <c>Advance</c> is called with the write head
    /// before and after, and a rewind stays inside that range — so there is no second ring to keep
    /// in step with the capture buffer, and no way for the two to come to disagree about which
    /// sample is which. <see cref="_rejectedFrom"/> is the absolute index of
    /// <c>_rejected[0]</c>.</para>
    ///
    /// <para>The filter runs on <b>every</b> block whatever the state, so its own state stays
    /// continuous across a fill, a hold and a discard — a filter restarted per scan would put its
    /// settling transient in front of every record.</para>
    /// </summary>
    private BiquadCascade? _reject;
    private ScopeTriggerReject _rejectSpec;
    private double _rejectRateHz;
    private double[] _rejected = [];
    private long _rejectedFrom;
    private int _rejectedCount;

    /// <summary>
    /// The deepest block this engine has been handed, which is what the capture buffer's depth has
    /// to be sized against — see <see cref="RequiredCapacity"/> for what it costs to leave it out.
    ///
    /// <para>Learned from the stream rather than taken as a constant: the block length belongs to
    /// the device, and a sound card's is not a QA403's.</para>
    /// </summary>
    private int _largestBlockFrames;

    public ScopeEngineState State
    {
        get
        {
            lock (_handoff)
                return _state;
        }
    }

    /// <summary>
    /// Whether a trigger found now would have its pre-trigger history behind it — which is the
    /// whole difference between a scope that is <i>armed</i> and one that is <i>ready</i>.
    ///
    /// <para>The same test <see cref="AcceptTrigger"/> makes, asked at the write head rather than
    /// at a hit: an armed scope with an empty buffer refuses every crossing until it has
    /// collected <see cref="ScopeCaptureSpec.PreTriggerFrames"/> contiguous frames, and until
    /// then a bench instrument says Armed rather than Ready. False in every other state, where
    /// nothing is scanning and the question does not arise.</para>
    /// </summary>
    public bool PreTriggerReady
    {
        get
        {
            lock (_handoff)
            {
                if (_state != ScopeEngineState.Waiting) return false;
                long usable = _buffer.Newest - Math.Max(_buffer.ContiguousFrom, _buffer.Oldest);
                return usable >= _spec.PreTriggerFrames;
            }
        }
    }

    /// <summary>The spec the engine is currently running, as last armed.</summary>
    public ScopeCaptureSpec Spec => _spec;

    /// <summary>
    /// Arms for the next capture. Sizes the buffer to hold the record plus room to spare, so a
    /// trigger found near the write head still has its pre-trigger history behind it.
    /// </summary>
    public void Arm(ScopeCaptureSpec spec, long droppedTotal)
    {
        Validate(spec);
        var scanner = BuildScanner(spec);

        _droppedAtArm = droppedTotal;
        _droppedSeen = droppedTotal;

        long generation;
        lock (_handoff)
        {
            _record = null;
            generation = ++_generationIssued;
            _forceRequested = false;

            // Zeroed HERE and deliberately not in Take, which an arm and every Retune both end in.
            // Reset there, the count would restart on each turn of a knob -- and a trigger level is
            // SET by dragging it, so the figure would be wrong precisely while somebody watches it.
            // Per acquisition, for the reason the drop counters are: a stale count reads exactly
            // like one that just happened.
            //
            // Not in Disarm either (the end-of-run log line reads it afterwards), nor in ReArm /
            // ReArmScanner, which run after every committed record in Auto and Normal -- a reset
            // there would pin this at 1 for ever. And not in TakeRecord: this counts commits, not
            // handovers, which is the whole of what it is for.
            _commits = 0;
        }

        Take(spec, scanner, generation);

        // The stimulus settle, booked here and deliberately NOT in Take -- so it applies to an arm
        // and not to a retune. An arm follows a generator configuration, where the audio in flight
        // is still the old stimulus and the DUT has not settled on the new one; a retune changes no
        // stimulus at all (the endpoint refuses a generator on one), so booking it there would make
        // every knob turn cost a few hundred milliseconds of stream for nothing.
        //
        // Booked on the buffer rather than kept as a deadline here, which is the point: it raises
        // ContiguousFrom, so those samples are excluded from the trigger scan AND from any record's
        // pre-trigger history. A deadline on the scan alone would still let the first record reach
        // back into the old stimulus for its pre-trigger window.
        if (spec.SettleFrames > 0)
            _buffer.BookDiscard(spec.SettleFrames);

        // A retune queued before this arm is deliberately NOT dropped, and that is not an
        // oversight. OscilloscopeRunner.StartAsync sets its phase and spawns the run task, so the
        // runner is Running -- and therefore retunable -- a moment before the task gets here: a
        // control turned in that moment reaches Retune first and would be lost silently, which the
        // user meets as a knob that did nothing. A retune can only ever arrive after its own run's
        // start, so a pending one is always the newer intent; one left over from a run that has
        // ended is cleared by Disarm, which every run's finally calls.
    }

    /// <summary>
    /// Changes the settings of a capture already running, without stopping it.
    ///
    /// <para><b>Why this exists.</b> A trigger level is set by dragging it, so a level that only
    /// took effect on a restart would be a level nobody could find -- and the same is true of every
    /// other control on a bench instrument, where nothing needs a stop and a start to take effect.
    /// The one setting that genuinely cannot be applied to a capture already running is the sample
    /// rate, which re-clocks the hardware; <see cref="Services.OscilloscopeRunner.Retune"/> refuses
    /// that by name rather than appearing to honour it.</para>
    ///
    /// <para>The spec is validated and its scanner built <b>here</b>, on the caller's thread, so a
    /// setting this engine cannot honour is an error on the request that asked for it rather than
    /// an exception thrown on the stream. It is <b>applied</b> on the stream's own thread, at the
    /// top of the next <see cref="Write"/>, because that is the only thread allowed to touch the
    /// scan state -- so a retune lands within one block, a few tens of milliseconds at any
    /// supported rate.</para>
    ///
    /// <para>What it abandons is deliberate. A fill in progress goes back to waiting: the record it
    /// was filling was triggered on settings the user has just replaced. A record already committed
    /// and not yet taken is <i>kept</i> -- it is the last thing the screen saw, and blanking the
    /// trace because a knob moved is the opposite of what the knob is for.</para>
    ///
    /// <para>A retune that lands just before <see cref="Arm"/> survives it rather than being
    /// dropped; see the note there for why that window is reachable at all.</para>
    /// </summary>
    /// <returns>
    /// The <see cref="ScopeRecord.SettingsGeneration"/> records triggered under these settings will
    /// carry. Anything committed with a lower one was caught by the settings this call replaces,
    /// which the engine goes on using until the next block arrives.
    /// </returns>
    public long Retune(ScopeCaptureSpec spec)
    {
        Validate(spec);
        var scanner = BuildScanner(spec);

        lock (_handoff)
        {
            long generation = ++_generationIssued;
            _pending = (spec, scanner, generation);
            return generation;
        }
    }

    /// <summary>
    /// Asks for a record now, without waiting for a trigger — a bench scope's Force Trig.
    ///
    /// <para><b>What it is for.</b> A Normal or Single run on a level nothing crosses waits for
    /// ever, by design, and shows nothing while it does: no trace to read the level off, nothing
    /// for the 50 % button or Autoset to measure. Auto answers that with a timeout, and this is the
    /// same answer given once, on request — the record is placed to end at the newest sample and
    /// flagged <see cref="ScopeRecord.Forced"/>, so everything that already knows an untriggered
    /// record from a triggered one (the chart's badge, the accumulation, the timebase's
    /// autoscale) treats it as one.</para>
    ///
    /// <para><b>Asked for here, taken up on the stream's thread</b>, like a retune and for its
    /// reason: only that thread may touch the scan state. It stays asked-for until it can be
    /// honoured — a record needs its own length of contiguous samples behind it, which just after
    /// an arm or a break in the stream it does not have — and a real trigger that commits in the
    /// meantime satisfies it, since a record is what was asked for.</para>
    ///
    /// <para>Nothing happens unless the engine is waiting for a trigger: in Roll there is none to
    /// force, a fill in progress <i>is</i> a trigger, and a held Single is finished.</para>
    /// </summary>
    /// <returns>Whether the request was taken — false when the engine was not waiting.</returns>
    public bool ForceTrigger()
    {
        lock (_handoff)
        {
            if (_state != ScopeEngineState.Waiting)
                return false;

            _forceRequested = true;
            return true;
        }
    }

    /// <summary>Stops capturing. A record already committed stays takeable.</summary>
    public void Disarm()
    {
        _scanner = null;
        lock (_handoff)
        {
            // Or a retune that arrived as the run was ending would re-arm a disarmed engine.
            _pending = null;

            // And a force nobody is waiting on any more: the next run did not ask for one.
            _forceRequested = false;

            if (_state is ScopeEngineState.Waiting or ScopeEngineState.Filling or ScopeEngineState.Rolling)
                _state = ScopeEngineState.Idle;
        }
    }

    private static void Validate(ScopeCaptureSpec spec)
    {
        if (spec.RecordFrames < 2)
            throw new ArgumentOutOfRangeException(nameof(spec), spec.RecordFrames, "A record needs at least two frames.");
        if (spec.PreTriggerFrames < 0 || spec.PreTriggerFrames > spec.RecordFrames)
            throw new ArgumentOutOfRangeException(nameof(spec), spec.PreTriggerFrames, "The pre-trigger cannot be negative or longer than the record.");
        if (!(spec.SampleRateHz > 0.0))
            throw new ArgumentOutOfRangeException(nameof(spec), spec.SampleRateHz, "The sample rate must be positive.");
    }

    /// <summary>
    /// The scanner for a kind.
    ///
    /// <para>The width-based kinds are handed <c>spec.SampleRateHz</c>, which is the one place that
    /// conversion happens: a width is set in seconds -- the only unit that means the same thing at
    /// every sample rate -- and compared against sample indices, so something has to convert it, and
    /// doing it here means no scanner carries a rate it could get out of step with.</para>
    /// </summary>
    private static IScanTrigger BuildScanner(ScopeCaptureSpec spec)
    {
        // The source is resolved here and not by a scanner, which is what the enum's own remarks
        // say: a trigger on the generator's repeat reads no samples at all, so it replaces the kind
        // rather than qualifying it. The request refuses the two together by name.
        if (spec.Trigger.Source == TriggerSource.Stimulus)
            return new StimulusTrigger(spec.StimulusPeriodFrames, spec.Trigger.HoldoffFrames);

        return ScannerForKind(spec);
    }

    private static IScanTrigger ScannerForKind(ScopeCaptureSpec spec) => spec.Trigger.Kind switch
    {
        TriggerKind.Edge => new EdgeTrigger(spec.Trigger),
        TriggerKind.PulseWidth => new PulseWidthTrigger(spec.Trigger, spec.SampleRateHz),
        TriggerKind.Window => new WindowTrigger(spec.Trigger),
        TriggerKind.Dropout => new DropoutTrigger(spec.Trigger, spec.SampleRateHz),
        TriggerKind.Runt => new RuntTrigger(spec.Trigger),
        _ => throw new NotSupportedException($"The {spec.Trigger.Kind} trigger is not implemented yet."),
    };

    /// <summary>
    /// How deep the buffer has to be for a record of <paramref name="recordFrames"/>.
    ///
    /// <para><b>Twice the record <i>plus a whole block</i>, and the block is the part that was
    /// missing.</b> Twice the record covers a hit at the very start of the newest samples with the
    /// whole of its record still to fill; what it does not cover is that those samples arrive a
    /// <b>block at a time</b>, and a block here is 4096 frames against a 4 ms record's 768. The
    /// buffer was then shorter than one block, so by the time a block had been written the oldest
    /// of its own samples were already gone — <c>Oldest</c> sat part way into the block just
    /// delivered, and a hit before that point was refused for want of pre-trigger history it could
    /// never have had.</para>
    ///
    /// <para>What that cost was invisible on an ordinary waveform and fatal on a rare event: with a
    /// 768-frame record only the newest ~1664 samples of each 4096-frame block could be triggered
    /// on, so <b>three fifths of the stream was not triggerable at all</b>. A periodic signal has a
    /// crossing in the scannable part every time and nothing looks wrong; a one-shot transient
    /// landing in the rest is simply never caught, which is the one thing Single exists for. The
    /// dropout trigger is what exposed it — its event is a <i>deadline</i> rather than a feature of
    /// the signal, so it lands wherever the arithmetic puts it, and a timeout past about 6 ms could
    /// never commit a record.</para>
    /// </summary>
    private int RequiredCapacity(int recordFrames) => checked((recordFrames * 2) + _largestBlockFrames);

    /// <summary>Puts a validated spec and its scanner into service: armed, and scanning from here on.</summary>
    private void Take(ScopeCaptureSpec spec, IScanTrigger scanner, long generation)
    {
        TakeReject(spec);

        _spec = spec;
        _generation = generation;
        _buffer.EnsureCapacity(RequiredCapacity(spec.RecordFrames));

        _scanner = scanner;
        _armedAt = _buffer.Newest;
        _forced = false;

        lock (_handoff)
            _state = spec.Mode == ScopeRunMode.Roll ? ScopeEngineState.Rolling : ScopeEngineState.Waiting;
    }

    /// <summary>
    /// Puts the trigger coupling into service, <b>keeping the filter's state where nothing about it
    /// changed</b>.
    ///
    /// <para>That condition is the whole of this method. A retune is a knob being turned, and every
    /// turn of every knob comes through here — so rebuilding unconditionally would restart the
    /// filter on each one, and a one-pole restarted from zero reads its own settling step as
    /// signal. Dragging the trigger level, which is how a level is set, would then false-fire for
    /// as long as the drag lasted.</para>
    ///
    /// <para>A <see cref="TriggerSource.Stimulus"/> trigger reads no samples at all, so nothing is
    /// built for one however the reject is set: the setting is kept, and comes back when the source
    /// does.</para>
    /// </summary>
    private void TakeReject(ScopeCaptureSpec spec)
    {
        var wanted = spec.Trigger.Source == TriggerSource.Stimulus
            ? ScopeTriggerReject.None
            : spec.Reject;

        if (_reject is not null && wanted == _rejectSpec && spec.SampleRateHz == _rejectRateHz)
            return;

        _rejectSpec = wanted;
        _rejectRateHz = spec.SampleRateHz;

        var sections = wanted.Sections(spec.SampleRateHz);
        _reject = sections.Length == 0 ? null : new BiquadCascade(sections);
        _rejectedCount = 0;
    }

    /// <summary>Takes up a queued retune. Called at the top of <see cref="Write"/> and nowhere else.</summary>
    private void ApplyPending()
    {
        (ScopeCaptureSpec Spec, IScanTrigger Scanner, long Generation) pending;
        lock (_handoff)
        {
            if (_pending is not { } next)
                return;

            _pending = null;
            pending = next;
        }

        _droppedAtArm = _droppedSeen;
        Take(pending.Spec, pending.Scanner, pending.Generation);
    }

    /// <summary>
    /// How many roll steps have gone by since the run was armed — 0 in every other mode.
    ///
    /// <para><b>Arithmetic on the buffer's own clock, so it costs nothing and allocates nothing.</b>
    /// It is what a client watches to know there is a newer window to fetch, in place of the record
    /// counter a triggered run advances. The step is a <i>time</i> converted once by the runner, so
    /// the counter ticks at the same rate whatever the sample rate and whatever the record
    /// length.</para>
    /// </summary>
    public long RollWindowsElapsed
    {
        get
        {
            lock (_handoff)
            {
                if (_state != ScopeEngineState.Rolling || _spec.RollStepFrames <= 0)
                    return 0;
                return Math.Max(0, (_buffer.Newest - _armedAt) / _spec.RollStepFrames);
            }
        }
    }

    /// <summary>
    /// How many records this acquisition has committed, whatever a consumer managed to collect.
    ///
    /// <para><b>This is the capture rate the hardware is actually managing</b>, and it is bounded
    /// by the stream rather than by the trigger: <see cref="Advance"/> can reach a commit at most
    /// once per <see cref="Write"/>, so it is one record per device block — about 47 a second on a
    /// QA403 at 192 kS/s, against four times that on a sound card, whose block is a quarter the
    /// size. A measured rate sitting <i>at</i> that ceiling is itself the finding.</para>
    ///
    /// <para>Zero under <see cref="ScopeRunMode.Roll"/>, which commits nothing at all — see
    /// <see cref="NewestWindow"/>.</para>
    /// </summary>
    public long RecordsCommitted
    {
        get
        {
            lock (_handoff)
                return _commits;
        }
    }

    /// <summary>
    /// Whether a whole record's worth of unbroken history is on hand to roll — asked without
    /// copying any of it, so the status poll can answer it several times a second.
    /// </summary>
    public bool RollWindowReady
    {
        get
        {
            lock (_handoff)
            {
                if (_state != ScopeEngineState.Rolling)
                    return false;
            }

            return _buffer.AvailableFrames >= _spec.RecordFrames;
        }
    }

    /// <summary>
    /// The newest window, built here and now — Roll's record.
    ///
    /// <para><b>Built on demand rather than committed on a schedule, and that is the whole design
    /// of Roll.</b> A rolling scope has no event to anchor a record to, so <i>any</i> window is as
    /// good as the one before it and the only question is when somebody looks. Committing one every
    /// n milliseconds would put a fresh <c>double[RecordFrames]</c> per channel on the acquisition
    /// thread at that rate whether or not anything was reading it — 3 MB a go at the one-second
    /// extreme, which is a large-object allocation and the documented cause of the sound card's
    /// dropped chunks. Building it when it is asked for moves that cost onto the request thread and
    /// makes it proportional to how often somebody is looking, which for a scrolling display is the
    /// client's own status poll.</para>
    ///
    /// <para>Null until a whole record of unbroken history exists. <b>Never spliced</b>, by
    /// construction rather than by a check: a window that would cross a break is refused by the
    /// buffer, so a drop shortens the history available instead of putting two non-adjacent pieces
    /// of the stream side by side.</para>
    /// </summary>
    public ScopeRecord? NewestWindow()
    {
        lock (_handoff)
        {
            if (_state != ScopeEngineState.Rolling)
                return null;
        }

        int frames = _spec.RecordFrames;
        if (frames < 2)
            return null;

        long newest = _buffer.Newest;
        long start = newest - frames;
        if (start < 0 || _buffer.AvailableFrames < frames)
            return null;

        var channels = new double[_buffer.ChannelCount][];
        for (int c = 0; c < channels.Length; c++)
        {
            var samples = new double[frames];
            if (!_buffer.CopyRange(c, start, samples))
                return null;

            // What is stored is what is measured -- the committed path's own rule, and it has to
            // hold here too or a rolling reading and the same capture saved would differ.
            PcmCodec.QuantizeInPlace(samples);
            channels[c] = samples;
        }

        return new ScopeRecord(
            channels,
            _spec.SampleRateHz,
            start,
            // The right-hand edge: t = 0 is "now" and the record runs backwards from it.
            newest,
            _buffer.Epoch,
            Spliced: false,
            Forced: false,
            Rolled: true,
            // Before only: a rolling window ends at "now", so there is nothing after it yet.
            ContextBefore: CopyContext(start - ScopeRecord.ContextFrames, start));
    }

    /// <summary>
    /// The committed record, handed over once. Null until one is ready — and null again afterwards,
    /// so a consumer polling this cannot draw the same capture twice and call it a new one.
    /// </summary>
    public ScopeRecord? TakeRecord()
    {
        lock (_handoff)
        {
            var record = _record;
            _record = null;
            return record;
        }
    }

    /// <summary>
    /// Writes one block and advances the capture over it. The single call
    /// <c>DeviceSessionService.PumpAsync</c> makes, placed beside the stream recorder's and before
    /// the pipeline takes ownership of the block.
    /// </summary>
    /// <param name="droppedTotal">
    /// The device's dropped-chunk and dropped-block counters added together. Their <i>movement</i>
    /// across a record is what marks it spliced; the absolute value is never read.
    /// </param>
    public void Write(ReadOnlySpan<float> interleaved, ReadOnlySpan<double> scale, bool startsAfterDiscontinuity, long droppedTotal)
    {
        ApplyPending();

        // The deepest block seen so far, which is what the capacity has to be sized against. Read
        // from the stream rather than assumed: the block length is the device's and a sound card's
        // is not a QA403's. A block bigger than anything before it grows the buffer BEFORE it is
        // written, so the samples about to arrive are the ones that survive -- EnsureCapacity
        // starts the history again, which on a growth is one block's worth and nothing more.
        int channels = Math.Max(1, _buffer.ChannelCount);
        int frames = interleaved.Length / channels;
        if (frames > _largestBlockFrames)
        {
            _largestBlockFrames = frames;
            if (_spec.RecordFrames > 0)
                _buffer.EnsureCapacity(RequiredCapacity(_spec.RecordFrames));
        }

        long from = _buffer.Newest;
        _buffer.Write(interleaved, scale, startsAfterDiscontinuity);
        long to = _buffer.Newest;

        // Before Advance, and before the discontinuity reset below so the filter sees this block
        // from zero state rather than carrying the far side of the splice into it.
        RejectThisBlock(interleaved, scale, from, frames, channels, startsAfterDiscontinuity);

        if (startsAfterDiscontinuity)
        {
            // The flag marks the splice. It does not bound the wrong levels that follow one: after
            // a 24 dB attenuator release ~10 blocks read 24 dB low and only the first is flagged.
            _buffer.BookDiscard(_spec.DiscontinuityHoldoffFrames);
            _scanner?.Reset();
        }

        if (droppedTotal != _droppedSeen)
            _droppedSeen = droppedTotal;

        Advance(from, to);
    }

    /// <summary>
    /// This block's trigger channel through the coupling filter, into <see cref="_rejected"/>.
    ///
    /// <para><b>The scaling is applied here too</b>, because the trigger level is in volts and the
    /// buffer scales on its own way in: a scanner fed raw counts would compare them against a
    /// voltage. Taking the same <paramref name="scale"/> the buffer took is what keeps the filtered
    /// copy and the samples it stands for the same signal.</para>
    ///
    /// <para>A splice resets the filter, for the reason the scanner is reset on one: the samples
    /// either side are not adjacent, so running state across the join is a transient the filter
    /// invented. The block after it is then filtered from zero state, and the discontinuity holdoff
    /// — which is a whole record — is what keeps that settling out of a trigger decision.</para>
    /// </summary>
    private void RejectThisBlock(
        ReadOnlySpan<float> interleaved, ReadOnlySpan<double> scale,
        long from, int frames, int channels, bool startsAfterDiscontinuity)
    {
        _rejectedCount = 0;
        var reject = _reject;
        if (reject is null || frames <= 0)
            return;

        if (startsAfterDiscontinuity)
            reject.Reset();

        int channel = _spec.TriggerChannel;
        if (channel < 0 || channel >= channels)
            return;

        if (_rejected.Length < frames)
            _rejected = new double[frames];

        double gain = scale.IsEmpty ? 1.0 : scale[channel];
        for (int f = 0; f < frames; f++)
            _rejected[f] = interleaved[(f * channels) + channel] * gain;

        reject.Process(_rejected.AsSpan(0, frames));
        _rejectedFrom = from;
        _rejectedCount = frames;
    }

    private void Advance(long from, long to)
    {
        if (_state == ScopeEngineState.Waiting)
            ScanForTrigger(from, to);

        // After the scan, so a real trigger in this block wins: the request was for a record, and
        // one that a trigger caught is the better answer to it. A commit clears the request (see
        // FillIfReady), so this is a no-op when the scan above produced one.
        if (_state == ScopeEngineState.Waiting)
            ForceIfRequested(to);

        if (_state == ScopeEngineState.Filling)
            FillIfReady();
    }

    private void ForceIfRequested(long now)
    {
        lock (_handoff)
        {
            if (!_forceRequested)
                return;
        }

        // Left asked-for when it cannot be placed yet; see ForceAt.
        ForceAt(now);
    }

    private void ScanForTrigger(long from, long to)
    {
        var scanner = _scanner;
        if (scanner is null)
            return;

        // Never scan samples the buffer would refuse to serve: they are either overwritten or on
        // the far side of a break, and a trigger found in them could not be drawn anyway.
        long floor = Math.Max(_buffer.ContiguousFrom, _buffer.Oldest);
        long start = Math.Max(from, floor);

        while (start < to)
        {
            int count = (int)Math.Min(to - start, _scan.Length);
            if (count > _scan.Length)
                _scan = new double[count];

            // The filtered copy where the coupling is on, the buffer where it is not. Both are
            // the same samples at the same absolute indices -- see RejectThisBlock, which is why
            // this can be an offset into one array rather than a second ring to index.
            if (_rejectedCount > 0)
            {
                long offset = start - _rejectedFrom;
                if (offset < 0 || offset + count > _rejectedCount)
                    return;

                _rejected.AsSpan((int)offset, count).CopyTo(_scan.AsSpan(0, count));
            }
            else if (!_buffer.CopyRange(_spec.TriggerChannel, start, _scan.AsSpan(0, count)))
            {
                return;
            }

            if (scanner.Scan(_scan.AsSpan(0, count), start, out var hit))
            {
                if (AcceptTrigger(hit.Position))
                    return;

                // The hit was real but its pre-trigger history is not there yet -- too close to the
                // start of the stream, or to a break. Keep scanning rather than disarming: the next
                // crossing will have the history behind it.
                start = hit.Index + 2;
                continue;
            }

            start += count;
        }

        ForceIfTimedOut(to);
    }

    private bool AcceptTrigger(double position)
    {
        // Rounded, not floored-plus-one: a crossing that lands exactly on a sample would otherwise
        // anchor the record one frame late. Which sample anchors it only decides which samples are
        // in the record -- t = 0 is drawn from the fractional position, which is carried whole.
        long triggerSample = (long)Math.Round(position, MidpointRounding.AwayFromZero);
        long recordStart = triggerSample - _spec.PreTriggerFrames;
        if (recordStart < Math.Max(_buffer.ContiguousFrom, _buffer.Oldest))
            return false;

        _recordStart = recordStart;
        _recordEnd = recordStart + _spec.RecordFrames;
        _triggerPosition = position;
        _forced = false;
        _droppedAtArm = _droppedSeen;

        lock (_handoff)
            _state = ScopeEngineState.Filling;

        FillIfReady();
        return true;
    }

    private void ForceIfTimedOut(long now)
    {
        if (_spec.Mode != ScopeRunMode.Auto || _spec.AutoTimeoutFrames <= 0)
            return;
        if (now - _armedAt < _spec.AutoTimeoutFrames)
            return;

        ForceAt(now);
    }

    /// <summary>
    /// Commits an untriggered record ending at <paramref name="now"/>, if there is one to commit.
    /// Shared by Auto's timeout and by <see cref="ForceTrigger"/>, which are the same act for two
    /// different reasons.
    /// </summary>
    /// <returns>False when the buffer does not yet hold a whole contiguous record to place.</returns>
    private bool ForceAt(long now)
    {
        // Place the record so it ends at the newest sample: everything is already there, so this
        // commits immediately rather than waiting for a post-trigger window that nothing is
        // counting down to.
        //
        // Less the context, where the history allows: ending exactly at the newest sample leaves
        // nothing after the record for ScopeRecord.ContextAfter, and every Auto record on an
        // untriggered input would wobble at its right-hand end. Where is arithmetic anyway, so
        // sixteen samples earlier is as good a place as any.
        long floor = Math.Max(_buffer.ContiguousFrom, _buffer.Oldest);
        long recordStart = now - _spec.RecordFrames - ScopeRecord.ContextFrames;
        if (recordStart < floor)
            recordStart = now - _spec.RecordFrames;
        if (recordStart < floor)
            return false;

        _recordStart = recordStart;
        _recordEnd = recordStart + _spec.RecordFrames;
        _triggerPosition = recordStart + _spec.PreTriggerFrames;
        _forced = true;
        _droppedAtArm = _droppedSeen;

        lock (_handoff)
            _state = ScopeEngineState.Filling;

        FillIfReady();
        return true;
    }

    private void FillIfReady()
    {
        if (_buffer.Newest < _recordEnd)
            return;

        // A break that landed inside the record while it was filling takes the record with it:
        // its two halves were never adjacent.
        if (_buffer.ContiguousFrom > _recordStart)
        {
            ReArm();
            return;
        }

        var channels = new double[_buffer.ChannelCount][];
        for (int c = 0; c < channels.Length; c++)
        {
            var samples = new double[_spec.RecordFrames];
            if (!_buffer.CopyRange(c, _recordStart, samples))
            {
                ReArm();
                return;
            }

            // What is stored is what is measured. Quantising here rather than at save time is what
            // keeps a reading on screen equal to the same reading after a reload.
            PcmCodec.QuantizeInPlace(samples);
            channels[c] = samples;
        }

        var record = new ScopeRecord(
            channels,
            _spec.SampleRateHz,
            _recordStart,
            _triggerPosition,
            _buffer.Epoch,
            Spliced: _droppedSeen != _droppedAtArm,
            Forced: _forced,
            SettingsGeneration: _generation,
            ContextBefore: CopyContext(_recordStart - ScopeRecord.ContextFrames, _recordStart),
            ContextAfter: CopyContext(_recordEnd, Math.Min(_buffer.Newest, _recordEnd + ScopeRecord.ContextFrames)));

        lock (_handoff)
        {
            _record = record;

            // In the lock that already holds the assignment, and on the one line that assigns it on
            // the committed path, so the count cannot drift from the commits it counts.
            _commits++;

            // A record is what a force asks for, so any commit answers it -- the forced one, and
            // equally a real trigger that got there first.
            _forceRequested = false;
            _state = _spec.Mode == ScopeRunMode.Single ? ScopeEngineState.Held : ScopeEngineState.Waiting;
        }

        if (_spec.Mode != ScopeRunMode.Single)
            ReArmScanner();
    }

    /// <summary>
    /// The samples <paramref name="from"/>..<paramref name="to"/> on every channel, clipped to what
    /// the buffer can serve unbroken — the context either side of a record, see
    /// <see cref="ScopeRecord.ContextBefore"/>. Null where none of it can be served, which is the
    /// ordinary answer at the start of a run.
    ///
    /// <para>Clipped rather than refused: a record with fewer than sixteen samples of context is
    /// still better reconstructed than one with none, and the record itself was already accepted on
    /// its own terms. Never a reason to refuse a record — that would make an ordinary trigger near
    /// the start of the stream wait for samples a drawing nicety wants.</para>
    /// </summary>
    private double[][]? CopyContext(long from, long to)
    {
        from = Math.Max(from, Math.Max(_buffer.ContiguousFrom, _buffer.Oldest));
        to = Math.Min(to, _buffer.Newest);
        if (to <= from)
            return null;

        var context = new double[_buffer.ChannelCount][];
        for (int c = 0; c < context.Length; c++)
        {
            var samples = new double[to - from];
            if (!_buffer.CopyRange(c, from, samples))
                return null;

            // Quantised like the record it sits beside, so the kernel sees one consistent stream.
            PcmCodec.QuantizeInPlace(samples);
            context[c] = samples;
        }

        return context;
    }

    private void ReArm()
    {
        ReArmScanner();
        lock (_handoff)
            _state = ScopeEngineState.Waiting;
    }

    /// <summary>
    /// Back to scanning after a record: the stream state is forgotten and <b>the holdoff is
    /// not</b>.
    ///
    /// <para>That second half is the whole of what makes a holdoff a holdoff here. It is a dead
    /// time measured from the trigger <i>event</i>, and this runs the moment the record that event
    /// triggered has filled — so a plain <c>Reset()</c> cleared the countdown before it had ever
    /// had anything to suppress, and the only thing that ever delayed the next trigger was the
    /// fill. The setting was accepted, stored, logged and reported on screen and did nothing at
    /// all, on every mode: Auto and Normal re-arm here after every record, and Single takes one
    /// record and never re-arms. <see cref="StimulusTrigger"/> was the exception, its own
    /// <c>Reset</c> having kept the holdoff since it was written.</para>
    ///
    /// <para>A holdoff shorter than the post-trigger fill still buys nothing, which is correct
    /// rather than a limitation: a scope cannot re-trigger before it has finished acquiring, and
    /// that bound is the acquisition's, not the trigger's.</para>
    /// </summary>
    private void ReArmScanner()
    {
        _scanner?.Reset(keepHoldoff: true);
        _armedAt = _buffer.Newest;
        _droppedAtArm = _droppedSeen;
        _forced = false;
    }
}
