namespace Tonebench.App.Streaming;

/// <summary>
/// Fixed-capacity circular buffer of the most recent samples for one channel, in volts. The
/// spectrum pipeline's FFT worker always analyzes the latest full window via
/// <see cref="SnapshotLatest"/> — a sliding window, not a strict one-shot-per-N-samples capture —
/// so the display can tick at a steady rate independent of how <c>Capacity</c> compares to the
/// rate new samples arrive.
/// </summary>
internal sealed class SampleRingBuffer(int capacity)
{
    private readonly double[] _buffer = new double[capacity];
    private readonly object _lock = new();
    private long _writeIndex;
    private int _discardRemaining;

    // Set by Reset(holdWhenFull: true): the buffer keeps the FIRST Capacity samples after the
    // discard and drops everything after them, instead of always holding the newest. See Reset.
    private bool _holdWhenFull;

    public int Capacity { get; } = capacity;

    /// <summary>True once at least <see cref="Capacity"/> samples have ever been appended.</summary>
    public bool IsFull => Interlocked.Read(ref _writeIndex) >= Capacity;

    /// <summary>
    /// Samples appended since the last <see cref="Reset"/>, counting only those that actually
    /// landed (the ones dropped to drain the stimulus latency do not advance this).
    ///
    /// <para>Monotonic within a reset epoch, which is what makes it usable as the clock for
    /// overlap-controlled averaging: two analyses whose <c>SamplesWritten</c> differ by at least
    /// <see cref="Capacity"/> share no samples at all, and by <c>Capacity/2</c> share exactly half.
    /// See <c>SpectrumPipelineOptions.AverageHopFraction</c> — without a counter like this the
    /// pipeline can only average on its display tick, whose relationship to the record length is
    /// accidental.</para>
    /// </summary>
    public long SamplesWritten => Interlocked.Read(ref _writeIndex);

    /// <summary>
    /// Stimulus-latency samples still to be dropped before anything lands in the buffer — see
    /// <see cref="Reset"/>'s <c>discardSamples</c>.
    ///
    /// <para>Exposed so a ring-buffer <i>resize</i> can carry the pending discard onto the
    /// replacement buffer. An FFT-size change allocates fresh buffers on the acquisition thread
    /// (<c>SpectrumPipeline.EnsureRingBuffers</c>), and a fresh buffer's discard counter is zero —
    /// so a sweep that changes FFT size and stimulus together would otherwise lose the discard
    /// booked by the flush and refill its first record with pre-change audio, which is the exact
    /// failure the discard exists to prevent.</para>
    /// </summary>
    public int DiscardRemaining
    {
        get
        {
            lock (_lock)
                return _discardRemaining;
        }
    }

    /// <summary>
    /// Discards everything buffered, so <see cref="IsFull"/> goes false until a whole new window
    /// of samples has arrived.
    ///
    /// Called whenever the signal reaching this buffer changes discontinuously — acquisition
    /// restart, a new sample rate, a generator or input-range change. Without it the next FFT
    /// analyzes a record spliced from before and after the change, and a step part-way through a
    /// record smears the tone's energy into a broad skirt either side of it: the spectrum shows a
    /// noise floor tens of dB too high, decaying over exactly one buffer-fill as the stale samples
    /// slide out. The fill time is Capacity/sampleRate — 0.68 s for a 128k FFT at 192 kHz, but
    /// 21.8 s for a 1M FFT at 48 kHz.
    ///
    /// <para><paramref name="discardSamples"/> is what makes this actually work on real hardware.
    /// Emptying the buffer is only half the job: the change has not reached the wire yet when the
    /// caller returns, so the samples arriving immediately afterwards still carry the *old* stimulus
    /// and refill this buffer with exactly the discontinuity the reset was meant to exclude. Pass
    /// <see cref="Tonebench.Device.IAnalyzerDevice.StimulusLatencyFrames"/> so those are dropped too.
    /// Measured on a QA403, 1 kHz at -18 -> -17 dBV with no range change of any kind, first record
    /// after the reset versus steady state:</para>
    /// <code>
    ///   FFT      reset only     reset + discard
    ///   4096     +16.4 dB           +0.3 dB
    ///   16384    +25.4 dB           -0.1 dB
    ///   32768    +41.3 dB           +0.1 dB
    ///   65536     +1.9 dB           +0.0 dB
    /// </code>
    /// <para>A 1 dB step is enough to do that because the damage scales with where the step lands
    /// under the window, not with its size. It is also why the artifact never appears if acquisition
    /// is stopped, the generator changed, and acquisition restarted: by then the stale audio is long
    /// gone and the buffer fills entirely from post-change samples.</para>
    /// </summary>
    /// <param name="keepPendingDiscard">
    /// Keeps whatever discard is already booked when it is larger than <paramref name="discardSamples"/>,
    /// instead of overwriting it. For a reset whose <i>cause</i> is in the past but whose <i>news</i>
    /// arrived late: the device's own in-band autorange report, which reaches
    /// <c>DeviceSessionService.PumpAsync</c> a block after the step, by which time a sweep runner
    /// has already moved to the next point and booked a stimulus discard of its own. Overwriting it
    /// there deletes a discard nothing will re-book — see <c>SpectrumPipeline.FlushAfterRangeStep</c>
    /// for what that measured.
    /// </param>
    /// <param name="holdWhenFull">
    /// Stops appending once <see cref="Capacity"/> samples are written, so the record is the first
    /// <see cref="Capacity"/> samples after the discard rather than the newest ones a tick happens
    /// to find. That makes where a record starts a property of the reset rather than of the analysis
    /// tick's timing -- which is what a record placed on purpose needs, see
    /// <c>SpectrumPipeline.FlushForRecordAt</c>. Cleared by the next reset.
    /// </param>
    public void Reset(int discardSamples = 0, bool keepPendingDiscard = false, bool holdWhenFull = false)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(discardSamples);

        lock (_lock)
        {
            // **The storage is deliberately not cleared.** Rewinding the write index is the whole
            // reset: IsFull goes false, and it cannot come true again until Capacity new samples
            // have landed -- which, starting from index 0, is every slot overwritten. Nothing reads
            // a slot in between; SnapshotLatest is only meaningful once IsFull is true, and its one
            // caller checks that first.
            //
            // It used to be an Array.Clear, and what that cost was time inside two locks at once:
            // this one, and SpectrumPipeline's _sampleSetLock, which a flush holds across both
            // channels' resets and which the acquisition drain loop blocks on for every block.
            // Measured at 1,048,576 points, two channels: 1.04 ms median and 2.7 ms worst per
            // flush with the clear, 0.3 microseconds without -- and a sweep flushes once a point.
            Interlocked.Exchange(ref _writeIndex, 0);
            _holdWhenFull = holdWhenFull;
            _discardRemaining = keepPendingDiscard
                ? Math.Max(discardSamples, _discardRemaining)
                : discardSamples;
        }
    }

    /// <summary>
    /// Appends every <paramref name="channelIndex"/>-th sample (stride <paramref name="channelCount"/>)
    /// from an interleaved block — i.e. one channel's worth of samples out of a multi-channel
    /// <c>PcmBlock</c>. Each sample is multiplied by <paramref name="scale"/> on the way in: the
    /// external input gain undone, so the buffer holds the DUT's volts rather than the analyzer's.
    /// Done here, where the float becomes a double, because it is the one place every sample passes.
    /// </summary>
    public void AppendInterleaved(ReadOnlySpan<float> interleaved, int channelIndex, int channelCount, double scale = 1.0)
    {
        lock (_lock)
        {
            int cap = _buffer.Length;
            for (int i = channelIndex; i < interleaved.Length; i += channelCount)
            {
                // Still draining the stimulus latency booked by Reset — these samples predate the
                // change that caused it, so they must not land here at all.
                if (_discardRemaining > 0)
                {
                    _discardRemaining--;
                    continue;
                }

                // Past the discard, so nothing is owed any more: every later sample is dropped.
                if (_holdWhenFull && _writeIndex >= cap)
                    break;

                _buffer[_writeIndex % cap] = interleaved[i] * scale;
                _writeIndex++;
            }
        }
    }

    /// <summary>
    /// Appends one channel's samples, already de-interleaved, scaled and filtered.
    ///
    /// <para>The analysis filter's path. <see cref="AppendInterleaved"/> is left exactly as it was
    /// and stays the unfiltered one, so <b>a session with no analysis filter is byte-identical to
    /// one built before any of this existed</b>: same loop, same arithmetic, no scratch buffer and
    /// no second copy.</para>
    ///
    /// <para>The discard is honoured here the same way, and that matters more than it looks: those
    /// samples predate the change that booked it, so they must not land in the window — but the
    /// <i>filter</i> has already seen them by the time they arrive here, which is what settles its
    /// state on the signal that is really playing. See <c>SpectrumPipeline.Enqueue</c>.</para>
    /// </summary>
    public void Append(ReadOnlySpan<double> samples)
    {
        lock (_lock)
        {
            int cap = _buffer.Length;
            for (int i = 0; i < samples.Length; i++)
            {
                if (_discardRemaining > 0)
                {
                    _discardRemaining--;
                    continue;
                }

                // Past the discard, so nothing is owed any more: every later sample is dropped.
                if (_holdWhenFull && _writeIndex >= cap)
                    break;

                _buffer[_writeIndex % cap] = samples[i];
                _writeIndex++;
            }
        }
    }

    /// <summary>
    /// Copies the most recent <see cref="Capacity"/> samples into <paramref name="destination"/>
    /// (must be exactly <see cref="Capacity"/> long), oldest first. Only meaningful once
    /// <see cref="IsFull"/> is true — before that the slots not yet written hold whatever the
    /// previous epoch left there, <see cref="Reset"/> rewinding the index without clearing them.
    /// </summary>
    public void SnapshotLatest(Span<double> destination)
    {
        if (destination.Length != Capacity)
            throw new ArgumentException("Destination must match Capacity.", nameof(destination));

        lock (_lock)
        {
            // Two block copies rather than a modulo per element: the window is contiguous in at most
            // two runs (oldest sample to the end of the storage, then wrap to the write head). This
            // is not just tidier -- SpectrumPipeline holds one lock across *every* channel's snapshot
            // so the channels describe the same instant, and that lock blocks the acquisition drain
            // loop, so the per-element version's cost at a 1M-point FFT was a real risk of dropped
            // RX chunks (which invalidate a noise measurement outright).
            int cap = _buffer.Length;
            long start = Math.Max(0, _writeIndex - cap);
            int head = (int)(start % cap);

            int firstRun = cap - head;
            _buffer.AsSpan(head, firstRun).CopyTo(destination);
            if (firstRun < cap)
                _buffer.AsSpan(0, cap - firstRun).CopyTo(destination[firstRun..]);
        }
    }
}
