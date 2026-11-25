using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// The one place the amplitude-power and PSD normalisations are related in code, pinned against
/// <see cref="PsdSpectrum.Compute"/>, which is the definition.
///
/// <para>This exists because the relationship has a second caller now: a stopped capture is
/// re-analysed from the amplitude-power trace the pipeline retained, and a drift between the two
/// normalisations would rescale every noise figure that re-analysis produces -- quietly, since
/// a constant factor on a noise floor looks exactly like a noise floor.</para>
/// </summary>
public class PsdFromAmplitudePowerTests
{
    private const int FftSize = 1024;
    private const double SampleRateHz = 40960.0;

    private static Complex[] SpectrumOf(double[] samples, WindowType windowType, out WindowSums sums)
    {
        var window = Window.Get(windowType, samples.Length);
        sums = window.Sums;

        var windowed = new double[samples.Length];
        Window.Apply(samples, window, windowed);

        var spectrum = new Complex[(samples.Length / 2) + 1];
        new FftFlatBackend().Forward(windowed, spectrum);
        return spectrum;
    }

    /// <summary>A signal with content at DC, at Nyquist and in between -- the three cases.</summary>
    private static double[] MixedSignal()
    {
        var samples = new double[FftSize];
        var rng = new Random(20261125);
        for (int n = 0; n < FftSize; n++)
        {
            double t = n / SampleRateHz;
            samples[n] =
                0.45                                            // DC
                + 0.8 * Math.Sin(2.0 * Math.PI * 1000.0 * t)    // an interior tone
                + 0.3 * (n % 2 == 0 ? 1.0 : -1.0)               // Nyquist
                + 0.02 * (rng.NextDouble() - 0.5);              // a floor to compare across
        }

        return samples;
    }

    [Theory]
    [InlineData(WindowType.Hann)]
    [InlineData(WindowType.Rectangular)]
    [InlineData(WindowType.BlackmanHarris)]
    [InlineData(WindowType.Kaiser7)]
    public void FromAmplitudePower_MatchesComputeBinForBin(WindowType windowType)
    {
        var spectrum = SpectrumOf(MixedSignal(), windowType, out var sums);
        int specLen = spectrum.Length;

        var direct = PsdSpectrum.Compute(spectrum, SampleRateHz, sums, new double[specLen]);

        // The route the pipeline's retained trace takes: amplitude spectrum, squared, averaged
        // (a single record here), and only then converted.
        var amplitudePower = new double[specLen];
        AmplitudeSpectrum.Compute(spectrum, sums, amplitudePower);
        for (int k = 0; k < specLen; k++)
            amplitudePower[k] *= amplitudePower[k];

        var viaAmplitude = PsdSpectrum.FromAmplitudePower(
            amplitudePower, SampleRateHz, direct.BinSizeHz, sums, new double[specLen]);

        for (int k = 0; k < specLen; k++)
        {
            double expected = direct.ValuesV2PerHz[k];
            double actual = viaAmplitude.ValuesV2PerHz[k];
            Assert.True(
                Math.Abs(actual - expected) <= 1e-12 * Math.Max(expected, 1e-30),
                $"bin {k} ({windowType}): expected {expected:E6}, got {actual:E6}");
        }
    }

    /// <summary>
    /// The asymmetry stated on its own, because it is the half that cannot be seen on screen: DC
    /// and Nyquist take half the interior scale, and a version that used one constant everywhere
    /// would be wrong only at those two bins -- both outside every measurement band.
    /// </summary>
    [Fact]
    public void DcAndNyquist_TakeHalfTheScaleTheInteriorBinsTake()
    {
        var sums = Window.Get(WindowType.Hann, FftSize).Sums;
        int specLen = (FftSize / 2) + 1;

        // One watt per bin everywhere, so what comes back is the scale itself.
        var flat = new double[specLen];
        Array.Fill(flat, 1.0);

        var psd = PsdSpectrum.FromAmplitudePower(
            flat, SampleRateHz, SampleRateHz / FftSize, sums, new double[specLen]);

        double interior = psd.ValuesV2PerHz[1];
        Assert.Equal(0.5 * interior, psd.ValuesV2PerHz[0], 15);
        Assert.Equal(0.5 * interior, psd.ValuesV2PerHz[specLen - 1], 15);
        for (int k = 1; k < specLen - 1; k++)
            Assert.Equal(interior, psd.ValuesV2PerHz[k], 15);
    }

    [Fact]
    public void ADestinationOfTheWrongLength_IsRefused()
    {
        var sums = Window.Get(WindowType.Hann, FftSize).Sums;
        Assert.Throws<ArgumentException>(() =>
            PsdSpectrum.FromAmplitudePower(new double[8], SampleRateHz, 40.0, sums, new double[9]));
    }
}
