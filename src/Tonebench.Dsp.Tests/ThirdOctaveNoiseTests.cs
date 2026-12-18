using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp.Tests;

public class ThirdOctaveNoiseTests
{
    // 65536 points at 65 536 Hz: 1 Hz bins, so the tones below sit on bins.
    private const int FftSize = 65_536;
    private const double SampleRateHz = 65_536.0;
    private const double BinHz = SampleRateHz / FftSize;

    /// <summary>A coherent-tone-normalised spectrum in dBV per bin, as the pipeline's retained trace holds it.</summary>
    private static (double[] Dbv, WindowSums Sums) Spectrum(double[] samples)
    {
        var w = Window.Get(WindowType.Hann, FftSize);
        var windowed = new double[FftSize];
        Window.Apply(samples, w, windowed);
        var spectrum = new Complex[(FftSize / 2) + 1];
        new FftSharpBackend().Forward(windowed, spectrum);

        var dbv = new double[spectrum.Length];
        for (int k = 0; k < spectrum.Length; k++)
        {
            double vrms = 2.0 * spectrum[k].Magnitude / w.Sums.S1 / Math.Sqrt(2.0);
            dbv[k] = 20.0 * Math.Log10(Math.Max(vrms, 1e-15));
        }
        return (dbv, w.Sums);
    }

    /// <summary>White noise of RMS s is a one-sided density 2 s² / fs; over a band of width B, 2 s² B / fs.</summary>
    private static double WhiteBandDbv(double noiseRms, double centreHz) =>
        10.0 * Math.Log10(2.0 * noiseRms * noiseRms / SampleRateHz
            * (ThirdOctaveNoise.UpperEdgeHz(centreHz) - ThirdOctaveNoise.LowerEdgeHz(centreHz)));

    [Fact]
    public void HasTheIecCentresFrom20HzTo20kHz()
    {
        Assert.Equal(31, ThirdOctaveNoise.CentresHz.Count);
        Assert.Equal(19.953, ThirdOctaveNoise.CentresHz[0], 3);
        Assert.Equal(1000.0, ThirdOctaveNoise.CentresHz[17], 9);
        Assert.Equal(19952.6, ThirdOctaveNoise.CentresHz[30], 1);
        // Adjacent bands meet: one's upper edge is the next one's lower edge.
        Assert.Equal(ThirdOctaveNoise.UpperEdgeHz(ThirdOctaveNoise.CentresHz[10]), ThirdOctaveNoise.LowerEdgeHz(ThirdOctaveNoise.CentresHz[11]), 9);
    }

    [Fact]
    public void WhiteNoise_ReadsItsOwnBandPower()
    {
        const double noiseRms = 1e-3;
        var (dbv, sums) = Spectrum(TestSignals.GaussianWhiteNoise(FftSize, noiseRms, seed: 5));

        var bands = ThirdOctaveNoise.Measure(dbv, BinHz, sums, toneHz: 0.0);

        // Wide bands hold hundreds of bins and land within a fraction of a decibel; the narrow ones
        // at the bottom scatter, so they are judged on the mean.
        double errorSum = 0.0;
        for (int b = 0; b < bands.Dbv.Count; b++)
        {
            double expected = WhiteBandDbv(noiseRms, ThirdOctaveNoise.CentresHz[b]);
            double read = bands.Dbv[b]!.Value;
            errorSum += read - expected;
            if (ThirdOctaveNoise.CentresHz[b] >= 1000.0)
                Assert.InRange(read - expected, -0.6, 0.6);
        }
        Assert.InRange(errorSum / bands.Dbv.Count, -0.5, 0.5);
    }

    [Fact]
    public void ATonesLinesAreCutOut_AndTheBandReadsTheNoiseAroundThem()
    {
        const double noiseRms = 1e-3;
        double[] noise = TestSignals.GaussianWhiteNoise(FftSize, noiseRms, seed: 7);
        // A loud 41 Hz tone with harmonics far above the noise.
        double[] tone = TestSignals.CoherentTone(FftSize, (1.0, 41), (0.1, 82), (0.05, 123), (0.01, 205));
        var withTone = new double[FftSize];
        for (int i = 0; i < FftSize; i++)
            withTone[i] = noise[i] + tone[i];

        var (dbvNoise, sums) = Spectrum(noise);
        var (dbvTone, _) = Spectrum(withTone);

        var quiet = ThirdOctaveNoise.Measure(dbvNoise, BinHz, sums, toneHz: 41.0);
        var loud = ThirdOctaveNoise.Measure(dbvTone, BinHz, sums, toneHz: 41.0);

        // The same bins are kept in both, so every band the tone touches reads the noise alone.
        for (int b = 0; b < quiet.Dbv.Count; b++)
        {
            if (quiet.Dbv[b] is not { } q)
            {
                Assert.Null(loud.Dbv[b]);
                continue;
            }
            Assert.Equal(q, loud.Dbv[b]!.Value, 1);
        }

        // Without the cut, the 40 Hz band is the tone.
        var uncut = ThirdOctaveNoise.Measure(dbvTone, BinHz, sums, toneHz: 0.0);
        Assert.True(uncut.Dbv[3]!.Value > -10.0, $"uncut 40 Hz band read {uncut.Dbv[3]:0.#} dBV");
        Assert.True(loud.Bins[3] < uncut.Bins[3]);
    }

    [Fact]
    public void ABandNarrowerThanABin_OrInsideTheDcGuard_HasNoLevel()
    {
        // 100 Hz bins: the 20 Hz band is inside the DC guard and holds no bin of its own.
        var dbv = Enumerable.Repeat(-100.0, 1025).ToArray();
        var sums = Window.Get(WindowType.Hann, 2048).Sums;

        var bands = ThirdOctaveNoise.Measure(dbv, 100.0, sums, toneHz: 0.0);

        Assert.Null(bands.Dbv[0]);
        Assert.Equal(0, bands.Bins[0]);
        Assert.NotNull(bands.Dbv[30]);
    }
}
