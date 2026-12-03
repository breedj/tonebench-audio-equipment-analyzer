using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A saved THD-vs-frequency sweep records the rate and FFT size it was <i>analysed</i> at. With
/// adaptive resolution -- the panel's default -- the rate is chosen from the bench's ladder and
/// every point has its own size, so the request's nominal 192 kHz / 131072 is a figure nobody ran;
/// it was stored anyway, and the CSV header quoted it.
/// </summary>
public class SweepSaveResolutionTests
{
    [Fact]
    public async Task AnAdaptiveSweep_StoresTheRateItRanAt_AndTheLargestSizeItCouldUse()
    {
        await using var bench = await SweepSaveBench.CreateAsync(fftSize: 4096);

        var request = new ThdSweepRequest(
            1000.0, 4000.0, 2, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize: 131072, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: 192_000.0,
            MeasureNoiseFloor: false, AdaptiveResolution: true);

        await bench.ThdRunner.StartAsync(request, CancellationToken.None);
        await SweepSaveBench.AwaitAsync(() => bench.ThdRunner.Running);
        var status = bench.ThdRunner.Status;
        Assert.True(status.Phase == ThdSweepPhase.Finished, $"sweep ended in {status.Phase}: {status.Error}");

        // The runner stamps the bench's ladder on the request it keeps, which is what fixes the rate.
        var ran = bench.ThdRunner.LastRequest!;
        double rateHz = ran.EffectiveSampleRateHz;
        Assert.NotEqual(192_000.0, rateHz); // a 4 kHz end needs 20 kHz of harmonics, i.e. 48 kHz

        long typeId = await bench.CreateTypeAsync(MeasurementSaveService.ThdVsFrequencyKind, bench.Save.DefaultSweepParametersJson());
        long resultId = await bench.Save.SaveSweepAsync(typeId, "adaptive", null, null, CancellationToken.None);

        var detail = await bench.Measurements.GetResultAsync(resultId, CancellationToken.None);
        Assert.NotNull(detail);
        Assert.Equal(rateHz, detail!.SampleRateHz);
        Assert.Equal(SweepResolution.BoundsFor(rateHz).Ceiling, detail.FftSize);
    }
}
