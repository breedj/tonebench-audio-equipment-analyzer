using Tonebench.App.Streaming;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// <see cref="SpectrumPipeline.BuildSpectrumFrame"/> rents its five scratch arrays from the shared
/// pool rather than allocating them, which took the FFT screen's tick from 194 kB to 69 kB of
/// garbage with a browser attached (review of 2026-12-05, Part 5). Two things can go wrong with
/// that and neither would show on screen: the scratch going back to being allocated, and a rented
/// array that still holds the previous frame's columns leaking into this one.
/// </summary>
public class SpectrumFramePoolingTests
{
    private const double BinSizeHz = 192000.0 / 65536;

    private static double[] Spectrum(int seed)
    {
        var amp = new double[65536 / 2 + 1];
        var rng = new Random(seed);
        for (int i = 0; i < amp.Length; i++)
            amp[i] = 1e-12 * (1 + rng.NextDouble());
        amp[341] = 0.25;
        return amp;
    }

    private static byte[] Build(double[] amp, int loBin, int maxColumns) =>
        SpectrumPipeline.BuildSpectrumFrame(
            StreamChannel.Left, 7, amp, BinSizeHz, loBin, amp.Length - 1, maxColumns, zoomed: false);

    [Fact]
    public void AFrame_AllocatesTheFrameItReturnsAndNothingElse()
    {
        var amp = Spectrum(1);
        for (int i = 0; i < 4; i++)
            Build(amp, 3, 1600);

        long before = GC.GetAllocatedBytesForCurrentThread();
        byte[] frame = Build(amp, 3, 1600);
        long allocated = GC.GetAllocatedBytesForCurrentThread() - before;

        // The frame plus its array header. The scratch it replaced was 62 kB on top.
        Assert.InRange(allocated, frame.Length, frame.Length + 1024);
    }

    [Fact]
    public void AFrame_IsTheSameWhateverTheArraysItRentedLastHeld()
    {
        var first = Spectrum(1);
        byte[] expected = Build(first, 3, 1600);

        // A different spectrum, and a wider and a narrower column count, through the same pool.
        Build(Spectrum(2), 1, 1600);
        Build(Spectrum(3), 40, 900);

        Assert.Equal(expected, Build(first, 3, 1600));
    }
}
