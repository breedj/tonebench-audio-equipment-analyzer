using Tonebench.App.Services;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The ring between the ADC and the DAC: what it hands out, what it refuses to hand out, and what it
/// counts.
///
/// <para>The two that matter most are
/// <see cref="ShortOfAudio_ItWritesSilenceRatherThanRepeatingTheLastFrame"/>, because a held buffer
/// is a buzz at the chunk rate and sounds like a fault the DUT is producing, and
/// <see cref="WithNoChain_TheSamplesThatComeOutAreTheSamplesThatWentIn"/>, which is the whole
/// correctness claim for an unfiltered insert.</para>
/// </summary>
public class PassthroughSourceTests
{
    private const double Rate = 48000.0;

    /// <summary>A prime of nothing, so a test reads what it wrote rather than the latency.</summary>
    private static PassthroughSource Source(int primeFrames = 0) => new(Rate, primeFrames);

    private static PcmBlock Block(int frames, Func<int, int, double> sample, int channels = 2)
    {
        // Rented, because PcmBlock.Dispose returns its buffer to the pool -- a plain array throws
        // "not associated with this pool" there, which is the ownership contract working.
        int count = frames * channels;
        var buffer = System.Buffers.ArrayPool<float>.Shared.Rent(count);
        for (int f = 0; f < frames; f++)
        {
            for (int ch = 0; ch < channels; ch++)
                buffer[(f * channels) + ch] = (float)sample(f, ch);
        }

        return new PcmBlock(buffer, count, Rate, channels, 0, 0);
    }

    private static float[] Read(PassthroughSource source, int frames)
    {
        var span = new float[frames * 2];
        source.Fill(span, channelCount: 2, Rate, startFrameIndex: 0);
        return span;
    }

    // ------------------------------------------------------------------ the plain path

    /// <summary>
    /// Unfiltered, the samples come out exactly as they went in — to float32's own precision,
    /// because the ring stores floats and the filter path works in double.
    /// </summary>
    [Fact]
    public void WithNoChain_TheSamplesThatComeOutAreTheSamplesThatWentIn()
    {
        var source = Source();
        using var block = Block(64, (f, ch) => (ch == 0 ? 1 : -1) * Math.Sin(f * 0.1));
        var expected = block.Samples.ToArray();

        source.Write(block);
        var got = Read(source, 64);

        for (int i = 0; i < expected.Length; i++)
            Assert.Equal(expected[i], got[i], 6);

        Assert.Equal(0, source.UnderrunFrames);
        Assert.Equal(0, source.OverrunFrames);
    }

    /// <summary>
    /// A bypassed chain is the same thing as no chain, which is what makes the Bypass all control a
    /// comparison rather than a different measurement.
    /// </summary>
    [Fact]
    public void WithABypassedChain_TheSamplesAreStillUntouched()
    {
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 500.0)], Bypassed: true);
        var source = Source();
        source.SetProcessing(new ChannelFilterSpec(chain, chain), 0.0, 0.0);

        using var block = Block(32, (f, _) => Math.Sin(f * 0.3));
        var expected = block.Samples.ToArray();

        source.Write(block);
        var got = Read(source, 32);

        for (int i = 0; i < expected.Length; i++)
            Assert.Equal(expected[i], got[i], 6);
    }

    /// <summary>The gain is applied, per channel, and in dB — a factor of two is 6.0206 dB.</summary>
    [Fact]
    public void TheGainIsAppliedPerChannel()
    {
        var source = Source();
        source.SetProcessing(null, leftGainDb: 20.0 * Math.Log10(2.0), rightGainDb: -20.0 * Math.Log10(2.0));

        using var block = Block(8, (_, _) => 0.25);
        source.Write(block);
        var got = Read(source, 8);

        for (int f = 0; f < 8; f++)
        {
            Assert.Equal(0.5, got[f * 2], 5);
            Assert.Equal(0.125, got[(f * 2) + 1], 5);
        }
    }

    /// <summary>
    /// The chain really is in the path: a 1 kHz tone through a 1 kHz second-order low-pass comes
    /// back at the prewarped Butterworth's own −3.0103 dB, which is a closed form rather than a
    /// figure read off a previous run.
    /// </summary>
    [Fact]
    public void AToneThroughALowPassAtItsOwnCorner_ComesBackThreeDecibelsDown()
    {
        const double toneHz = 1000.0;
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, toneHz, Order: 2)]);
        var source = Source();
        source.SetProcessing(new ChannelFilterSpec(chain, chain), 0.0, 0.0);

        // Long enough for the cascade to settle and for the tail to hold whole cycles.
        const int frames = 48 * 200;
        using var block = Block(frames, (f, _) => Math.Sin(2.0 * Math.PI * toneHz * f / Rate));
        source.Write(block);
        var got = Read(source, frames);

        // The last 100 cycles, so the start-up transient is behind us.
        double sum = 0.0;
        int from = frames - (48 * 100);
        for (int f = from; f < frames; f++)
            sum += got[f * 2] * got[f * 2];

        double rms = Math.Sqrt(sum / (frames - from));
        double db = 20.0 * Math.Log10(rms / (1.0 / Math.Sqrt(2.0)));

        Assert.Equal(-3.0103, db, 2);
    }

    // ------------------------------------------------------------------ underrun and overrun

    /// <summary>
    /// Short of audio it writes silence and counts the frames, and it never repeats the last frame:
    /// a held buffer is a tone at the chunk rate, which on an analyzer reads as the DUT producing it.
    /// </summary>
    [Fact]
    public void ShortOfAudio_ItWritesSilenceRatherThanRepeatingTheLastFrame()
    {
        var source = Source();
        using var block = Block(4, (_, _) => 0.75);
        source.Write(block);

        var got = Read(source, 10);

        for (int f = 0; f < 4; f++)
        {
            Assert.Equal(0.75, got[f * 2], 5);
            Assert.Equal(0.75, got[(f * 2) + 1], 5);
        }

        for (int f = 4; f < 10; f++)
        {
            Assert.Equal(0f, got[f * 2]);
            Assert.Equal(0f, got[(f * 2) + 1]);
        }

        Assert.Equal(6, source.UnderrunFrames);
    }

    /// <summary>
    /// An underrun does not skip past audio that is on its way: the read index advances by what was
    /// really taken, so the next frames to arrive are played rather than silently discarded.
    /// </summary>
    [Fact]
    public void AnUnderrun_DoesNotConsumeAudioThatHasNotArrivedYet()
    {
        var source = Source();
        using var first = Block(2, (_, _) => 0.5);
        source.Write(first);
        _ = Read(source, 6);

        using var second = Block(2, (_, _) => 0.25);
        source.Write(second);
        var got = Read(source, 2);

        Assert.Equal(0.25, got[0], 5);
        Assert.Equal(0.25, got[2], 5);
    }

    /// <summary>
    /// With nothing written at all the DAC is handed silence rather than whatever the array held —
    /// the span is never cleared by the caller, so this is the one thing standing between a fresh
    /// pass-through and a buffer of pooled garbage.
    /// </summary>
    [Fact]
    public void WithNothingWritten_EveryFrameIsSilence()
    {
        var source = Source();
        var span = new float[16];
        span.AsSpan().Fill(0.9f);

        source.Fill(span, channelCount: 2, Rate, startFrameIndex: 0);

        Assert.All(span, v => Assert.Equal(0f, v));
        Assert.Equal(8, source.UnderrunFrames);
    }

    /// <summary>
    /// The prime is silence and is <b>not</b> an underrun: it is the DAC queue, which is the
    /// latency, and counting it would make the underrun figure say "the stream started" on every
    /// healthy run.
    /// </summary>
    [Fact]
    public void ThePrimeIsSilenceAndIsNotCountedAsAnUnderrun()
    {
        var source = Source(primeFrames: 5);
        using var block = Block(5, (_, _) => 0.5);
        source.Write(block);

        var got = Read(source, 10);

        for (int f = 0; f < 5; f++)
            Assert.Equal(0f, got[f * 2]);
        for (int f = 5; f < 10; f++)
            Assert.Equal(0.5, got[f * 2], 5);

        Assert.Equal(0, source.UnderrunFrames);
    }

    /// <summary>
    /// Past the ring's capacity the producer drops the incoming block whole and says so, rather
    /// than splitting it across a gap — see the type's own remarks on clocks.
    /// </summary>
    [Fact]
    public void PastTheRingsCapacity_TheIncomingBlockIsDroppedWhole()
    {
        var source = Source();
        int capacity = (int)Math.Ceiling(Rate * PassthroughSource.SlackSeconds);

        using var fill = Block(capacity, (_, _) => 0.5);
        source.Write(fill);
        Assert.Equal(0, source.OverrunFrames);

        using var over = Block(16, (_, _) => 0.25);
        source.Write(over);
        Assert.Equal(16, source.OverrunFrames);

        // And what was already queued is intact rather than half overwritten.
        var got = Read(source, 8);
        for (int f = 0; f < 8; f++)
            Assert.Equal(0.5, got[f * 2], 5);
    }

    // ------------------------------------------------------------------ the odd shapes

    /// <summary>
    /// A mono stream has no right channel to pass through, and silence is the honest answer: a copy
    /// of the left would turn one input into two outputs nobody asked for.
    /// </summary>
    [Fact]
    public void AMonoBlock_LeavesTheRightChannelSilent()
    {
        var source = Source();
        using var block = Block(4, (_, _) => 0.6, channels: 1);
        source.Write(block);

        var got = Read(source, 4);

        for (int f = 0; f < 4; f++)
        {
            Assert.Equal(0.6, got[f * 2], 5);
            Assert.Equal(0f, got[(f * 2) + 1]);
        }
    }

    /// <summary>The ring wraps, and the samples either side of the seam are the ones that were written.</summary>
    [Fact]
    public void AcrossTheRingsSeam_TheSamplesAreStillInOrder()
    {
        var source = Source();
        int capacity = (int)Math.Ceiling(Rate * PassthroughSource.SlackSeconds);
        int chunk = capacity / 3;

        int written = 0;
        for (int pass = 0; pass < 6; pass++)
        {
            int baseIndex = written;
            using var block = Block(chunk, (f, _) => (baseIndex + f) % 97 / 100.0);
            source.Write(block);
            written += chunk;

            var got = Read(source, chunk);
            for (int f = 0; f < chunk; f++)
                Assert.Equal((baseIndex + f) % 97 / 100.0, got[f * 2], 5);
        }

        Assert.Equal(0, source.UnderrunFrames);
        Assert.Equal(0, source.OverrunFrames);
    }

    /// <summary>Clipping is counted against the range it was told about, and the device clamps either way.</summary>
    [Fact]
    public void SamplesPastTheDacsFullScale_AreCounted()
    {
        var source = Source();
        source.ClipPeakVolts = 0.5;

        using var block = Block(4, (f, ch) => ch == 0 && f < 3 ? 0.9 : 0.1);
        source.Write(block);

        Assert.Equal(3, source.ClippedSamples);
    }

    [Fact]
    public void WithNoClipPeakSet_NothingIsCounted()
    {
        var source = Source();
        using var block = Block(4, (_, _) => 1e6);
        source.Write(block);

        Assert.Equal(0, source.ClippedSamples);
    }

    [Fact]
    public void ARateOfZero_IsRefused() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => new PassthroughSource(0.0, 0));
}
