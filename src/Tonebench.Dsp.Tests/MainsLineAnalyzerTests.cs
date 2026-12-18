using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp.Tests;

public class MainsLineAnalyzerTests
{
    // 65536 points at 65 536 Hz: 1 Hz bins, so every line of a 50 or 60 Hz grid sits on a bin.
    private const int FftSize = 65_536;
    private const double SampleRateHz = 65_536.0;

    private static PsdSpectrum Psd(double[] samples, int fftSize = FftSize, double sampleRateHz = SampleRateHz)
    {
        var w = Window.Get(WindowType.Hann, fftSize);
        var windowed = new double[fftSize];
        Window.Apply(samples, w, windowed);

        var spectrum = new Complex[(fftSize / 2) + 1];
        new FftSharpBackend().Forward(windowed, spectrum);
        return PsdSpectrum.Compute(spectrum, sampleRateHz, w.Sums, new double[(fftSize / 2) + 1]);
    }

    private static double Dbv(double peakV) => 20.0 * Math.Log10(peakV / Math.Sqrt(2.0));

    [Fact]
    public void EachLine_ReadsItsOwnLevel_AndALineThatIsNotThereReadsFarBelow()
    {
        // A full-wave ripple: 100 and 200 Hz on a 50 Hz grid, nothing at 50 or 150.
        var psd = Psd(TestSignals.CoherentTone(FftSize, (0.1, 100), (0.02, 200)));

        var result = MainsLineAnalyzer.Analyze(psd, 50.0);

        Assert.True(result.Resolved);
        Assert.Equal(MainsLineAnalyzer.LineCount, result.Lines.Count);
        Assert.Equal([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], result.Lines.Select(l => l.Order));
        Assert.Equal(100.0, result.Lines[1].FrequencyHz);
        Assert.Equal(100, result.Lines[1].Bin);

        Assert.Equal(Dbv(0.1), result.Lines[1].AmplitudeDbv, 2);
        Assert.Equal(Dbv(0.02), result.Lines[3].AmplitudeDbv, 2);
        Assert.True(result.Lines[0].AmplitudeDbv < Dbv(0.1) - 150.0, $"50 Hz read {result.Lines[0].AmplitudeDbv:0.#} dBV");
        Assert.True(result.Lines[2].AmplitudeDbv < Dbv(0.1) - 150.0, $"150 Hz read {result.Lines[2].AmplitudeDbv:0.#} dBV");
    }

    [Fact]
    public void ALineInNoise_HasAFloorOfTheNoiseOverItsSkirt()
    {
        const double noiseRms = 1e-3;
        double[] samples = TestSignals.GaussianWhiteNoise(FftSize, noiseRms, seed: 11);
        var line = TestSignals.CoherentTone(FftSize, (0.01, 120));
        for (int i = 0; i < FftSize; i++)
            samples[i] += line[i];

        var result = MainsLineAnalyzer.Analyze(Psd(samples), 60.0);

        // White noise of variance s^2 over fs/2 is a one-sided density 2 s^2 / fs, and the floor is that
        // over the skirt's seven bins.
        double densityV2PerHz = 2.0 * noiseRms * noiseRms / SampleRateHz;
        double expectedFloorDbv = 10.0 * Math.Log10(densityV2PerHz * 7 * 1.0);
        // Each floor is a median of 48 flanking bins, whose Hann-correlated samples scatter it by up to 3 dB in one record; on average over
        // the ten lines it is the density, with no bias.
        Assert.All(result.Lines, l => Assert.InRange(l.FloorDbv - expectedFloorDbv, -4.0, 4.0));
        Assert.InRange(result.Lines.Average(l => l.FloorDbv) - expectedFloorDbv, -1.0, 1.0);

        // The 120 Hz line stands 50 dB above that floor and reads its own level through it.
        Assert.Equal(Dbv(0.01), result.Lines[1].AmplitudeDbv, 1);
    }

    [Fact]
    public void BinsTooWideToSeparateTheLines_AreRefused_AndSayHowNarrowTheyMustBe()
    {
        // 4096 points at 65 536 Hz: 16 Hz bins, three to a 50 Hz spacing.
        var psd = Psd(TestSignals.CoherentTone(4096, (0.1, 6)), fftSize: 4096);

        var result = MainsLineAnalyzer.Analyze(psd, 50.0);

        Assert.False(result.Resolved);
        Assert.Empty(result.Lines);
        Assert.Equal(16.0, result.BinSizeHz);
        Assert.Equal(50.0 / MainsLineAnalyzer.MinSpacingBins, result.RequiredBinHz);
    }

    [Fact]
    public void LinesPastTheTopOfTheSpectrum_AreLeftOut()
    {
        // 1024 points at 1024 Hz: 1 Hz bins to 512 Hz, so a 60 Hz grid has lines to 480 Hz and no further.
        var psd = Psd(TestSignals.CoherentTone(1024, (0.1, 120)), fftSize: 1024, sampleRateHz: 1024.0);

        var result = MainsLineAnalyzer.Analyze(psd, 60.0);

        Assert.True(result.Resolved);
        Assert.Equal(8, result.Lines.Count);
        Assert.Equal(480.0, result.Lines[^1].FrequencyHz);
    }
}
