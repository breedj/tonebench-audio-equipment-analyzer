using System.Diagnostics;
using System.Numerics;
using Tonebench.Dsp.Fft;
using Xunit.Abstractions;

namespace Tonebench.Dsp.Tests;

public class PeakFinderTests(ITestOutputHelper output)
{
    private static PsdSpectrum MakePsd(double[] values, double sampleRateHz = 48000.0)
    {
        double binSizeHz = sampleRateHz / (2 * (values.Length - 1));
        return PsdSpectrum.FromValues(values, sampleRateHz, binSizeHz, new WindowSums(S1: values.Length, S2: values.Length, Length: values.Length));
    }

    [Fact]
    public void FindPeaks_ReturnsStrongestFirst()
    {
        var values = new double[1000];
        Array.Fill(values, 1e-12); // quiet floor
        values[100] = 1e-6; // -60ish dBV
        values[500] = 1e-4; // strongest
        values[900] = 1e-8; // weakest of the three

        var psd = MakePsd(values);
        var destination = new SpectralPeak[3];
        int written = PeakFinder.FindPeaks(psd, [], maxCount: 3, destination);

        Assert.Equal(3, written);
        Assert.Equal(500, destination[0].Bin);
        Assert.Equal(100, destination[1].Bin);
        Assert.Equal(900, destination[2].Bin);
        Assert.True(destination[0].AmplitudeDbv > destination[1].AmplitudeDbv);
        Assert.True(destination[1].AmplitudeDbv > destination[2].AmplitudeDbv);
    }

    [Fact]
    public void FindPeaks_ExcludesGivenBinRanges()
    {
        var values = new double[1000];
        Array.Fill(values, 1e-12);
        values[500] = 1e-3; // would be the strongest peak, but excluded (e.g. the fundamental)
        values[200] = 1e-6; // the real target once the fundamental is excluded

        var psd = MakePsd(values);
        var destination = new SpectralPeak[1];
        int written = PeakFinder.FindPeaks(psd, [new BinRange(495, 505)], maxCount: 1, destination);

        Assert.Equal(1, written);
        Assert.Equal(200, destination[0].Bin);
    }

    [Fact]
    public void FindPeaks_DoesNotReportTheSameSpurTwice()
    {
        // A single physical spur's window mainlobe spreads across a few adjacent bins — without
        // suppression this would be reported as multiple separate "peaks" at the same spur.
        var values = new double[1000];
        Array.Fill(values, 1e-12);
        values[300] = 1e-4;
        values[301] = 9e-5; // mainlobe neighbor, must not count as a second peak
        values[299] = 8e-5;
        values[700] = 1e-6; // a genuinely separate, weaker spur

        var psd = MakePsd(values);
        var destination = new SpectralPeak[2];
        int written = PeakFinder.FindPeaks(psd, [], maxCount: 2, destination, skirtHalfWidthBins: 3);

        Assert.Equal(2, written);
        Assert.Equal(300, destination[0].Bin);
        Assert.Equal(700, destination[1].Bin);
    }

    [Fact]
    public void FindPeaks_RespectsMinBin()
    {
        var values = new double[1000];
        Array.Fill(values, 1e-12);
        values[5] = 1e-3; // below minBin, must be ignored (e.g. DC/near-DC leakage)
        values[300] = 1e-6;

        var psd = MakePsd(values);
        var destination = new SpectralPeak[1];
        int written = PeakFinder.FindPeaks(psd, [], maxCount: 1, destination, minBin: 10);

        Assert.Equal(1, written);
        Assert.Equal(300, destination[0].Bin);
    }

    [Fact]
    public void FindPeaks_ReturnsFewerThanRequestedWhenBinsRunOut()
    {
        // Every bin excluded except a 3-bin notch (49..51) — exactly the suppression window
        // around the one real peak at bin 50, so after that single pick nothing remains.
        var values = new double[100];
        Array.Fill(values, 1e-12);
        values[50] = 1e-3;

        var psd = MakePsd(values);
        var destination = new SpectralPeak[5];
        int written = PeakFinder.FindPeaks(psd, [new BinRange(1, 48), new BinRange(52, 99)], maxCount: 5, destination, skirtHalfWidthBins: 1);

        Assert.Equal(1, written);
        Assert.Equal(50, destination[0].Bin);
    }

    [Fact]
    public void FindPeaks_ZeroMaxCountWritesNothing()
    {
        var values = new double[100];
        Array.Fill(values, 1e-12);
        var psd = MakePsd(values);

        int written = PeakFinder.FindPeaks(psd, [], maxCount: 0, []);

        Assert.Equal(0, written);
    }

    private static PsdSpectrum WindowedPsd(WindowType windowType, int fftSize, double[] buffer, params (double AmplitudeV, int Bin)[] tones)
    {
        var w = Window.Get(windowType, fftSize);
        var samples = TestSignals.CoherentTone(fftSize, tones);
        var noise = TestSignals.GaussianWhiteNoise(fftSize, 1e-7, seed: 3);
        for (int i = 0; i < fftSize; i++)
            samples[i] += noise[i];
        var windowed = new double[fftSize];
        Window.Apply(samples, w, windowed);
        var spectrum = new Complex[fftSize / 2 + 1];
        new FftFlatBackend().Forward(windowed, spectrum);
        return PsdSpectrum.Compute(spectrum, 48000.0, w.Sums, buffer);
    }

    /// <summary>
    /// The fault this was rewritten for: a Flat Top lobe is about ±5 bins wide and the claim was a
    /// fixed ±3, so the largest bins left after the first pick were that same lobe's shoulders, and
    /// one spur listed as three. A peak must be a local maximum and the claim covers the lobe.
    /// </summary>
    [Theory]
    [InlineData(WindowType.Hann)]
    [InlineData(WindowType.BlackmanHarris)]
    [InlineData(WindowType.FlatTop)]
    [InlineData(WindowType.Kaiser7)]
    public void ASingleSpur_IsOnePeak_WhateverTheWindow(WindowType windowType)
    {
        const int fftSize = 8192;
        var psd = WindowedPsd(windowType, fftSize, new double[fftSize / 2 + 1], (1e-3, 700));
        var destination = new SpectralPeak[5];

        int written = PeakFinder.FindPeaks(psd, [], maxCount: 5, destination);

        Assert.True(written >= 1);
        Assert.Equal(700, destination[0].Bin);
        for (int i = 1; i < written; i++)
            Assert.True(Math.Abs(destination[i].Bin - 700) > 8, $"{windowType}: a second peak at bin {destination[i].Bin} is the same spur's lobe");
    }

    /// <summary>
    /// The bin just past an excluded harmonic's skirt is still on that harmonic's lobe -- a slope,
    /// the largest bin left, and listed as a peak until a peak had to be a local maximum.
    /// </summary>
    [Fact]
    public void TheSlopePastAnExcludedSkirt_IsNotAPeak()
    {
        var values = new double[1000];
        Array.Fill(values, 1e-12);
        for (int d = -8; d <= 8; d++)
            values[500 + d] = 1e-3 * Math.Pow(10, -Math.Abs(d));
        values[200] = 1e-9;

        var psd = MakePsd(values);
        var destination = new SpectralPeak[1];
        int written = PeakFinder.FindPeaks(psd, [new BinRange(497, 503)], maxCount: 1, destination);

        Assert.Equal(1, written);
        Assert.Equal(200, destination[0].Bin);
    }

    /// <summary>
    /// Where every spur is an isolated local maximum and they are well apart, the one-pass search
    /// picks exactly what a full rescan per pick would -- including when the candidates asked for
    /// outnumber the heap's first size, which forces the regrow.
    /// </summary>
    [Theory]
    [InlineData(1, 5)]
    [InlineData(2, 20)]
    [InlineData(3, 60)]
    public void SeparatedSpurs_ArePickedInTheSameOrderAsARescanWould(int seed, int maxCount)
    {
        var random = new Random(seed);
        var values = new double[20000];
        for (int i = 0; i < values.Length; i++)
            values[i] = 1e-14 * (1 + 0.01 * random.NextDouble());
        var expected = new List<int>();
        for (int k = 0; k < 150; k++)
        {
            int bin = 50 + k * 130 + random.Next(20);
            values[bin] = Math.Pow(10, -4 - 6 * random.NextDouble());
            expected.Add(bin);
        }

        expected.Sort((a, b) => values[b].CompareTo(values[a]));
        var destination = new SpectralPeak[maxCount];
        int written = PeakFinder.FindPeaks(MakePsd(values), [], maxCount, destination);

        Assert.Equal(maxCount, written);
        Assert.Equal(expected.Take(maxCount), destination.Take(written).Select(p => p.Bin));
    }

    [Fact]
    public void TheClaim_CoversTheWindowsMainLobe()
    {
        Assert.Equal(3, PeakFinder.ClaimHalfWidthBins(Window.Get(WindowType.Hann, 4096).Sums, 3));
        Assert.Equal(8, PeakFinder.ClaimHalfWidthBins(Window.Get(WindowType.FlatTop, 4096).Sums, 3));
        Assert.Equal(6, PeakFinder.ClaimHalfWidthBins(Window.Get(WindowType.Kaiser7, 4096).Sums, 3));
    }

    /// <summary>
    /// What the rewrite costs at the FFT screen's largest record: twenty picks over 524 289 bins.
    /// Logged rather than asserted, a time being a property of the machine.
    /// </summary>
    [Fact]
    [Trait("Category", "Timing")]
    public void TwentyPeaksOverAMillionPointSpectrum_Timing()
    {
        const int fftSize = 1 << 20;
        var psd = WindowedPsd(WindowType.Hann, fftSize, new double[fftSize / 2 + 1], (1e-1, 21000), (1e-5, 100000), (1e-6, 300000));
        var destination = new SpectralPeak[20];
        PeakFinder.FindPeaks(psd, [], 20, destination);

        var stopwatch = Stopwatch.StartNew();
        for (int i = 0; i < 20; i++)
            PeakFinder.FindPeaks(psd, [new BinRange(20997, 21003)], 20, destination);
        output.WriteLine($"FindPeaks, 20 peaks over {fftSize / 2 + 1} bins: {stopwatch.Elapsed.TotalMilliseconds / 20:F2} ms");
    }
}
