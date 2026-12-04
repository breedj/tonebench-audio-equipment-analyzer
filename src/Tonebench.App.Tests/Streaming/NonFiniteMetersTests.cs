using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Dsp;
using Xunit;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// A measurement band with no noise bins in it -- wholly inside the tone's notch, or above
/// Nyquist -- has nothing to divide the signal by: SNR is 20·log10(signal / 0), measured as +∞ dB
/// on both bands below. That is the analysis' honest answer and the binary meters frame carries it
/// (the client reads it as "the band holds no noise" and says so on the tiles); what must not happen
/// is a saved result storing it, an infinity being something System.Text.Json refuses part way
/// through writing the result's detail.
/// </summary>
public sealed class NonFiniteMetersTests
{
    private const double SampleRateHz = 48000.0;
    private const int FftSize = 4096;
    private const int ToneBin = 85; // ~996 Hz

    private static double[] ToneValues()
    {
        int bins = FftSize / 2 + 1;
        var values = new double[bins];
        for (int i = 0; i < bins; i++)
            values[i] = 1e-18;
        values[ToneBin - 1] = 0.25e-2;
        values[ToneBin] = 1e-2;
        values[ToneBin + 1] = 0.25e-2;
        return values;
    }

    [Theory]
    [InlineData(990.0, 1000.0)]      // inside the tone's notch
    [InlineData(30000.0, 40000.0)]   // above Nyquist
    public void ABandWithNoNoiseInIt_IsNeverSavedAsAnInfinity(double loHz, double hiHz)
    {
        var sums = new WindowSums(S1: FftSize / 2.0, S2: FftSize * 3.0 / 8.0, Length: FftSize);
        var psd = PsdSpectrum.FromValues(ToneValues(), SampleRateHz, SampleRateHz / FftSize, sums);
        var options = new SpectrumPipelineOptions { FftSize = FftSize, MeasurementLoFreqHz = loHz, MeasurementHiFreqHz = hiHz };

        var meters = SpectrumRecordAnalyzer.ComputeMeters(psd, psd, -20f, -20f, options, 1);

        Assert.NotNull(meters);
        // The premise: still the fault this guards against. If the analysis ever answers this
        // finitely, the guard below is untested.
        Assert.False(float.IsFinite(meters!.SnrDb));

        var rows = new List<MeasurementMetric>();
        MeasurementSaveService.AppendChannelMetrics(rows, 0, meters, null, SampleRateHz / FftSize);

        Assert.All(rows, r => Assert.True(double.IsFinite(r.Value), $"{r.Name} = {r.Value}"));
        Assert.DoesNotContain(rows, r => r.Name == "snr_db");
        Assert.DoesNotContain(rows, r => r.Name == "noise_floor_dbv");
        Assert.Contains(rows, r => r.Name == "thd_percent");
    }
}
