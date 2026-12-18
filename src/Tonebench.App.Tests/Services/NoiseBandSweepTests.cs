using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The noise-modulation reading's server half: an amplitude sweep's points carry their
/// one-third-octave noise and the input range, a frequency sweep's do not, and both reach the
/// stored rows the client reads back (<c>nb*</c>, <c>input_range_dbv</c>).
/// </summary>
public class NoiseBandSweepTests
{
    private const int FftSize = 16384;
    private const double SampleRateHz = 48_000.0;

    private static ThdSweepRequest Request(SweepAxis axis) => new(
        StartFreqHz: 41.0, EndFreqHz: axis == SweepAxis.Amplitude ? 41.0 : 164.0, StepsPerOctave: 1,
        LevelMode: ThdSweepLevelMode.GeneratorVoltage, LevelValue: -20.0, LevelUnit: ThdSweepLevelUnit.Dbv, LoadOhms: 8.0,
        ProcessLeft: true, ProcessRight: false,
        FftSize: FftSize, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: SampleRateHz,
        MeasureNoiseFloor: false, AdaptiveResolution: false,
        Axis: axis, FixedFreqHz: 41.0, StartAmplitudeVolt: 0.01, EndAmplitudeVolt: 0.04);

    [Fact]
    public async Task AnAmplitudeSweep_CarriesItsNoiseBands_AndSavesThem()
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);

        await bench.ThdRunner.StartAsync(Request(SweepAxis.Amplitude), CancellationToken.None);
        await SweepSaveBench.AwaitAsync(() => bench.ThdRunner.Running);
        var status = bench.ThdRunner.Status;
        Assert.True(status.Phase == ThdSweepPhase.Finished, $"sweep ended in {status.Phase}: {status.Error}");

        foreach (var point in status.Points)
        {
            var bands = Assert.IsType<NoiseBands>(point.NoiseBands);
            Assert.Equal(ThirdOctaveNoise.CentresHz.Count, bands.Dbv.Count);
            // The 40 Hz band is the tone's own and is cut out whole; the 1 kHz band reads a level.
            Assert.Null(bands.Dbv[3]);
            Assert.NotNull(bands.Dbv[17]);
            Assert.NotNull(point.InputRangeDbv);
        }

        long typeId = await bench.CreateTypeAsync(MeasurementSaveService.ThdVsAmplitudeKind, bench.Save.DefaultAmplitudeSweepParametersJson());
        long resultId = await bench.Save.SaveSweepAsync(typeId, "noise bands", null, null, CancellationToken.None);
        var stored = await bench.Measurements.GetSweepPointsAsync(resultId, CancellationToken.None);

        var left = stored[0].MetricsByChannel[0];
        Assert.Equal(status.Points[0].NoiseBands!.EnbwBins, left["nb_enbw_bins"], 6);
        Assert.Equal(status.Points[0].NoiseBands!.Dbv[17]!.Value, left["nb17_dbv"], 3);
        Assert.False(left.ContainsKey("nb3_dbv"), "a band with no level writes no row, rather than 0 dBV");
        Assert.True(left.ContainsKey("input_range_dbv"));
    }

    [Fact]
    public async Task AFrequencySweep_ReadsNoNoiseBands()
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);

        await bench.ThdRunner.StartAsync(Request(SweepAxis.Frequency), CancellationToken.None);
        await SweepSaveBench.AwaitAsync(() => bench.ThdRunner.Running);
        var status = bench.ThdRunner.Status;
        Assert.True(status.Phase == ThdSweepPhase.Finished, $"sweep ended in {status.Phase}: {status.Error}");

        Assert.All(status.Points, p => Assert.Null(p.NoiseBands));
    }
}
