using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// The analyzer's own input, filtered, on its way back out of its DAC: the implementation of
/// <see cref="IStimulusSource"/> that makes <see cref="GeneratorKind.Passthrough"/> work, and the
/// reason the pass-through filter position exists.
///
/// <para><b>Why it lives in the App layer.</b> <c>Tonebench.Device</c> deliberately references
/// nothing, so it cannot see <c>Tonebench.Dsp</c> and a filter cannot run inside a device. This
/// assembly is the only one that sees both, which is also where <c>SpectrumPipeline.Enqueue</c>
/// already filters the analysis path — so the two filter positions are applied on the same thread,
/// at the same point in the stream, and the one in the signal path is no more expensive than the
/// one that is only measured through.</para>
///
/// <para><b>Single producer, single consumer, and the two are different threads.</b>
/// <see cref="Write"/> runs on the session's analysis drain thread, where every block arrives;
/// <see cref="Fill"/> runs on the device's transfer thread, inside the loop CLAUDE.md otherwise
/// reserves for transfer management. So the filtering happens on the producer side and the ring
/// holds samples that are already filtered: what the transfer loop pays is a copy.</para>
///
/// <para><b>The latency is the TX queue and is not a fault.</b> The DAC is primed with a whole
/// queue before any input exists — 128 ms on a QA403, by design, because that budget is what keeps
/// a pump stall from being an audible gap — so the ring is primed with that much silence rather
/// than reporting it as an underrun. On top of it sits one block of the analysis stream (21 ms at
/// the default 4096-frame block) and one transfer chunk. There is no way to have both this margin
/// and a short latency, and the margin is the one that keeps the music intact.</para>
///
/// <para><b>Clocks.</b> On every device with one clock — a QA403, a duplex sound card, the
/// simulator — the DAC consumes at exactly the rate the ADC produces, so the ring's fill is
/// constant and nothing drifts. A <c>SplitAnalyzerDevice</c> with two cards has two clocks, and
/// then the fill walks: at 10 ppm a 256 ms ring runs out after about seven hours, at 100 ppm after
/// forty minutes. There is no resampler in this path, which is a stated limitation rather than an
/// oversight — see <c>docs/live-stimulus-source-plan.md</c>, where it is the one real piece of DSP
/// the deferred phase needs.</para>
/// </summary>
public sealed class PassthroughSource : IStimulusSource
{
    /// <summary>
    /// How much audio the ring holds beyond what is primed into it, in seconds.
    ///
    /// <para>Sized on the measured worst case rather than guessed: the pump stalls recorded in this
    /// project reach 125 ms, and a stall is exactly when the producer stops writing while the
    /// consumer goes on reading. 256 ms of slack covers two of them. It is a <i>time</i> and not a
    /// frame count for the reason the TX queue's own budget is one — a fixed count shrinks in time
    /// as the rate rises, which is how the DAC queue came to halve when 384 kHz was enabled.</para>
    /// </summary>
    public const double SlackSeconds = 0.256;

    /// <summary>Channels this carries. Two, like the stimulus tap, whatever the stream's own channel count is.</summary>
    private const int Channels = 2;

    private readonly double _sampleRateHz;
    private readonly float[] _ring;
    private readonly int _capacityFrames;

    /// <summary>Frames written, only ever by the producer, published with <see cref="Volatile"/>.</summary>
    private long _written;

    /// <summary>Frames read, only ever by the consumer. Same discipline, the other way round.</summary>
    private long _read;

    private long _underrunFrames;
    private long _overrunFrames;
    private long _clippedSamples;

    /// <summary>
    /// The chain and the gain, as one immutable object so a change is one reference swap rather
    /// than three fields the consumer could read half of. Replaced, never mutated.
    /// </summary>
    private volatile Processing _processing = Processing.Unity;

    /// <summary>Peak volts the DAC can carry, for the clip count. Through <see cref="Volatile"/> because C# forbids the keyword on a double.</summary>
    private double _clipPeakVolts = double.PositiveInfinity;

    /// <summary>Scratch for one channel of one block, grown on demand and held: the producer is one thread.</summary>
    private double[] _scratch = [];

    /// <param name="sampleRateHz">The stream's rate, which sizes the ring.</param>
    /// <param name="primeFrames">
    /// Silence put into the ring before anything else, which <b>is</b> the latency: the DAC's
    /// committed-but-unplayed queue, i.e. <see cref="IAnalyzerDevice.StimulusLatencyFrames"/>.
    /// Priming rather than letting the first reads underrun is what makes
    /// <see cref="UnderrunFrames"/> mean "something went wrong" instead of "the stream started".
    /// </param>
    public PassthroughSource(double sampleRateHz, int primeFrames)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sampleRateHz);
        ArgumentOutOfRangeException.ThrowIfNegative(primeFrames);

        _sampleRateHz = sampleRateHz;
        _capacityFrames = primeFrames + (int)Math.Ceiling(sampleRateHz * SlackSeconds);
        _ring = new float[_capacityFrames * Channels];

        // The ring is already silence, so priming is only the index — and the first primeFrames the
        // DAC plays are deliberately quiet rather than counted as an underrun.
        _written = primeFrames;
    }

    /// <summary>
    /// Throws away everything queued and re-primes, for a stream being reopened under a pass-through
    /// that is staying attached.
    ///
    /// <para><b>Reset rather than detached-and-rebuilt</b>, which is what this replaced: a stream is
    /// reopened by <c>EnsureStreamRunningAsync</c> on the ordinary configure path, so dropping the
    /// source there detached it a moment after it was attached and the pass-through never played at
    /// all. What the reset is for is the audio: the ring holds up to a quarter of a second captured
    /// before the stream stopped, and handing that to the DAC on the next start would play the
    /// past.</para>
    ///
    /// <para>Safe without locking because the caller has already stopped and joined the old stream,
    /// so no transfer is inside <see cref="Fill"/>; the counters are left alone, being
    /// per-pass-through rather than per-stream.</para>
    /// </summary>
    public void Reset(int primeFrames)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(primeFrames);

        Array.Clear(_ring);
        Volatile.Write(ref _read, 0);
        Volatile.Write(ref _written, Math.Min(primeFrames, _capacityFrames));

        foreach (var processor in new[] { _processing.Left, _processing.Right })
            processor?.Reset();
    }

    /// <summary>Frames the consumer asked for and the producer had not supplied. Zero on a healthy stream of any length.</summary>
    public long UnderrunFrames => Volatile.Read(ref _underrunFrames);

    /// <summary>Frames the producer had to throw away because the ring was full. See the type's remarks on clocks.</summary>
    public long OverrunFrames => Volatile.Read(ref _overrunFrames);

    /// <summary>Samples that would clip the DAC's full scale. A diagnostic: the device clamps them either way.</summary>
    public long ClippedSamples => Volatile.Read(ref _clippedSamples);

    /// <summary>
    /// What the DAC's full scale is, in peak volts, so a clipping pass-through can be reported
    /// rather than merely heard. Written by the session whenever the output range changes;
    /// infinity — the default — counts nothing.
    /// </summary>
    public double ClipPeakVolts
    {
        get => Volatile.Read(ref _clipPeakVolts);
        set => Volatile.Write(ref _clipPeakVolts, value);
    }

    /// <summary>
    /// Replaces the gain and the filter chain, per channel.
    ///
    /// <para><b>A channel whose chain has not changed keeps its processor, state and all.</b> This
    /// is called on <i>every</i> generator write — a gain change, the low-latency tick, any edit on
    /// the FFT screen — and until 2026-12-02 it rebuilt both processors each time, so a live insert
    /// thumped on every one of those with its filter exactly as it was. "Not changed" is
    /// <see cref="FilterChainSpec.Equals(FilterChainSpec)"/>, which leaves out where the nodes sit
    /// and what the chain is called: dragging a card or saving the patch under a name is not a
    /// different filter. The gains are a multiply ahead of the chain and always take the new
    /// value.</para>
    ///
    /// <para><b>A chain that has changed starts from zero state, and that costs an audible transient
    /// rather than a discard.</b> The analysis path answers a chain change by throwing away
    /// <c>SettlingFrames</c>, which is right there and wrong here: a discard in a signal path is a
    /// hole in the music. So the transient is simply paid — a filter changed on a live insert thumps
    /// once, which is what it does on any real device — and the alternative, keeping the old state
    /// under new coefficients, is worse: it can be transiently unstable for a large coefficient
    /// change rather than merely audible.</para>
    ///
    /// <para>Keeping a processor across the swap is safe because only <see cref="Write"/> ever runs
    /// one, on the one producer thread: the new <see cref="Processing"/> simply hands that thread the
    /// same object it was already using.</para>
    /// </summary>
    public void SetProcessing(ChannelFilterSpec? chain, double leftGainDb, double rightGainDb)
    {
        var current = _processing;
        var left = chain?.Left;
        var right = chain?.Right;

        _processing = new Processing(
            Equals(current.LeftSpec, left) ? current.Left : FilterGraphProcessor.For(left, _sampleRateHz),
            Equals(current.RightSpec, right) ? current.Right : FilterGraphProcessor.For(right, _sampleRateHz),
            Math.Pow(10.0, leftGainDb / 20.0),
            Math.Pow(10.0, rightGainDb / 20.0),
            left,
            right);
    }

    /// <summary>
    /// Takes one captured block, filters it and queues it. Called from the session's drain thread,
    /// before the pipeline takes ownership of the block — so this copies what it needs and keeps
    /// nothing, exactly as the stream recorder and the oscilloscope engine do.
    ///
    /// <para><b>In analyzer volts, deliberately not DUT volts.</b> Everything downstream of the
    /// pipeline's door divides the external input gain out, because a reading should be the DUT's
    /// level. This is not a reading: it is a signal path, and that gain figure is a claim about a
    /// divider sitting in front of the input rather than something in the audio. Multiplying it in
    /// here would make the level leaving the DAC depend on a number the user typed to correct their
    /// measurements — and a 10:1 probe would ask the DAC for ten times the signal.
    /// <see cref="PassthroughSettings.GainDb"/> is the control for that.</para>
    /// </summary>
    public void Write(PcmBlock block)
    {
        ArgumentNullException.ThrowIfNull(block);

        int blockChannels = block.ChannelCount;
        if (blockChannels <= 0)
            return;

        int frames = block.SampleCount / blockChannels;
        if (frames <= 0)
            return;

        // Room first, because a partial write would split one block across a gap: the ring is sized
        // so this only happens after a stall, and dropping the incoming frames keeps what is already
        // queued contiguous.
        long written = Volatile.Read(ref _written);
        if (written - Volatile.Read(ref _read) + frames > _capacityFrames)
        {
            Volatile.Write(ref _overrunFrames, Volatile.Read(ref _overrunFrames) + frames);
            return;
        }

        var processing = _processing;
        if (_scratch.Length < frames)
            _scratch = new double[frames];

        double clipPeak = ClipPeakVolts;
        long clipped = 0;
        int writeFrame = (int)(written % _capacityFrames);
        var samples = block.Samples;

        for (int ch = 0; ch < Channels; ch++)
        {
            var scratch = _scratch.AsSpan(0, frames);

            // A mono stream has no right channel to pass through; silence rather than a copy of the
            // left, which would turn one input into two outputs nobody asked for.
            if (ch >= blockChannels)
            {
                scratch.Clear();
            }
            else
            {
                double gain = ch == 0 ? processing.LeftGain : processing.RightGain;
                for (int f = 0; f < frames; f++)
                    scratch[f] = samples[(f * blockChannels) + ch] * gain;

                (ch == 0 ? processing.Left : processing.Right)?.Process(scratch);
            }

            for (int f = 0; f < frames; f++)
            {
                double v = scratch[f];
                if (Math.Abs(v) > clipPeak)
                    clipped++;

                int slot = writeFrame + f;
                if (slot >= _capacityFrames)
                    slot -= _capacityFrames;
                _ring[(slot * Channels) + ch] = (float)v;
            }
        }

        if (clipped > 0)
            Volatile.Write(ref _clippedSamples, Volatile.Read(ref _clippedSamples) + clipped);

        // Published last: the consumer reads this to decide what exists, so every sample above has
        // to be in the ring before the count that claims it is.
        Volatile.Write(ref _written, written + frames);
    }

    /// <inheritdoc />
    public void Fill(Span<float> interleavedVolts, int channelCount, double sampleRateHz, long startFrameIndex)
    {
        if (channelCount <= 0)
            return;

        int frames = interleavedVolts.Length / channelCount;
        long read = Volatile.Read(ref _read);
        long available = Volatile.Read(ref _written) - read;
        int supplied = (int)Math.Min(frames, Math.Max(available, 0L));

        for (int f = 0; f < frames; f++)
        {
            int slot = (int)((read + f) % _capacityFrames);
            for (int ch = 0; ch < channelCount; ch++)
            {
                // Silence past what the producer has supplied, never a repeat of the last frame: a
                // held buffer is a buzz at the chunk rate, which sounds like a fault the DUT is
                // producing. See IStimulusSource.
                interleavedVolts[(f * channelCount) + ch] =
                    f < supplied && ch < Channels ? _ring[(slot * Channels) + ch] : 0f;
            }
        }

        if (supplied < frames)
            Volatile.Write(ref _underrunFrames, Volatile.Read(ref _underrunFrames) + (frames - supplied));

        // Only what was really taken, so an underrun does not skip past audio that is on its way.
        Volatile.Write(ref _read, read + supplied);
    }

    /// <summary>
    /// The gain and the two cascades, swapped as one — see <see cref="_processing"/> — with the
    /// chains each processor was built from, so the next <see cref="SetProcessing"/> can tell a
    /// re-sent chain from a changed one.
    /// </summary>
    private sealed record Processing(
        FilterGraphProcessor? Left,
        FilterGraphProcessor? Right,
        double LeftGain,
        double RightGain,
        FilterChainSpec? LeftSpec = null,
        FilterChainSpec? RightSpec = null)
    {
        public static Processing Unity { get; } = new(null, null, 1.0, 1.0);
    }
}
