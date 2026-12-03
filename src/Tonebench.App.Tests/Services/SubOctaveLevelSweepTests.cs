using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A level sweep over less than one octave, run and saved. <see cref="SweepPoints.LogPerOctave"/>
/// lays out a whole octave and clamps the overshoot onto the end, so 1 V to 1.5 V at 5 per octave
/// asked for 1.5 V three times; the level runners had no de-duplication pass, measured it three
/// times, and the save -- one capture per level -- refused the second preview on the same channel
/// with a message telling the user to restart the app. The save is what these tests assert,
/// because that is where it failed: a sweep that ran fine and could not be kept.
/// </summary>
public class SubOctaveLevelSweepTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 48_000.0;

    [Fact]
    public async Task ThdVsAmplitude_OverLessThanAnOctave_MeasuresEachLevelOnce_AndSaves()
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);

        var request = new ThdSweepRequest(
            StartFreqHz: 1000.0, EndFreqHz: 1000.0, StepsPerOctave: 5,
            LevelMode: ThdSweepLevelMode.GeneratorVoltage, LevelValue: 0.0, LevelUnit: ThdSweepLevelUnit.Dbv, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize: FftSize, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: SampleRateHz,
            MeasureNoiseFloor: false, AdaptiveResolution: false,
            Axis: SweepAxis.Amplitude, FixedFreqHz: 1000.0, StartAmplitudeVolt: 1.0, EndAmplitudeVolt: 1.5);

        var started = await bench.ThdRunner.StartAsync(request, CancellationToken.None);
        await SweepSaveBench.AwaitAsync(() => bench.ThdRunner.Running);

        var status = bench.ThdRunner.Status;
        Assert.True(status.Phase == ThdSweepPhase.Finished, $"sweep ended in {status.Phase}: {status.Error}");
        AssertDistinctAscending(started.AmplitudesVolt!);
        Assert.Equal(1.5, started.AmplitudesVolt![^1], 9);
        Assert.Equal(status.Points.Count, status.Points.Select(p => p.GeneratorDbv).Distinct().Count());

        long typeId = await bench.CreateTypeAsync(MeasurementSaveService.ThdVsAmplitudeKind, bench.Save.DefaultAmplitudeSweepParametersJson());
        long resultId = await bench.Save.SaveSweepAsync(typeId, "sub-octave", null, null, CancellationToken.None);

        var stored = await bench.Measurements.GetSweepPointsAsync(resultId, CancellationToken.None);
        Assert.Equal(status.Points.Count, stored.Count);
    }

    [Fact]
    public async Task ImdVsAmplitude_OverLessThanAnOctave_MeasuresEachLevelOnce_AndSaves()
    {
        await using var bench = await SweepSaveBench.CreateAsync(FftSize);

        var request = new ImdSweepRequest(
            IntermodulationPreset.Custom, 11 * SampleRateHz / FftSize, 601 * SampleRateHz / FftSize, 4.0,
            IntermodulationMethod.Smpte, 5, StartLevelVolt: 1.0, EndLevelVolt: 1.5, StepsPerOctave: 5, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: false,
            FftSize: FftSize, SampleRateHz: SampleRateHz);

        var started = await bench.ImdRunner.StartAsync(request, CancellationToken.None);
        await SweepSaveBench.AwaitAsync(() => bench.ImdRunner.Running);

        var status = bench.ImdRunner.Status;
        Assert.True(status.Phase == ThdSweepPhase.Finished, $"sweep ended in {status.Phase}: {status.Error}");
        AssertDistinctAscending(started.LevelsVolt);
        Assert.Equal(1.5, started.LevelsVolt[^1], 9);
        Assert.Equal(status.Points.Count, status.Points.Select(p => p.GeneratorSineEquivalentDbv).Distinct().Count());

        long typeId = await bench.CreateTypeAsync(MeasurementSaveService.ImdVsAmplitudeKind, bench.Save.DefaultImdSweepParametersJson());
        long resultId = await bench.Save.SaveImdSweepAsync(typeId, "sub-octave", null, null, CancellationToken.None);

        var stored = await bench.Measurements.GetSweepPointsAsync(resultId, CancellationToken.None);
        Assert.Equal(status.Points.Count, stored.Count);
    }

    private static void AssertDistinctAscending(IReadOnlyList<double> volts)
    {
        Assert.True(volts.Count >= 3, $"expected a ladder, got [{string.Join(", ", volts)}]");
        for (int i = 1; i < volts.Count; i++)
            Assert.True(volts[i] > volts[i - 1], $"level {i} ({volts[i]} V) is not above level {i - 1} ({volts[i - 1]} V)");
    }
}
