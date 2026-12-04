using System.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The two small controls on the level sweeps: a level below which the stop threshold is not tested,
/// and a rest in silence before every point after the first. Both run against a DUT with a dead zone
/// -- crossover distortion, in effect -- whose THD is very high at the bottom of a sweep and falls as
/// the level rises, which is the case the floor exists for: without it the threshold ends the sweep
/// on its first point, before it ever reaches the DUT's working range.
/// </summary>
public class StopFloorAndRestTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 48_000.0;

    /// <summary>A 2 mV dead zone: tens of percent THD at 20 mV, well under 1 % from a few hundred mV up.</summary>
    private static float DeadZone(float volts) => MathF.Sign(volts) * MathF.Max(0f, MathF.Abs(volts) - 0.002f);

    private static async Task<(ThdSweepRunner Thd, ImdSweepRunner Imd, SweepFaultDevice Device)> RunnersAsync()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { Dut = DeadZone };
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = FftSize, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (
            new ThdSweepRunner(session, pipeline, hub, NullLogger<ThdSweepRunner>.Instance),
            new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance),
            device);
    }

    private static ThdSweepRequest LevelSweep(double? stopThdPercent = 2.0, double? stopFromLevel = null, double restSeconds = 0.0) =>
        new(StartFreqHz: 1000.0, EndFreqHz: 1000.0, StepsPerOctave: 1,
            LevelMode: ThdSweepLevelMode.GeneratorVoltage, LevelValue: 0.0, LevelUnit: ThdSweepLevelUnit.Volt, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize: FftSize, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: SampleRateHz,
            MeasureNoiseFloor: false, AdaptiveResolution: false,
            Axis: SweepAxis.Amplitude, FixedFreqHz: 1000.0, StartAmplitudeVolt: 0.02, EndAmplitudeVolt: 1.0,
            StopThdPercent: stopThdPercent, StopFromLevel: stopFromLevel, RestSeconds: restSeconds);

    private static int LadderLength => SweepPoints.LevelLadder(0.02, 1.0, 1).Length;

    /// <summary>Without a floor the noisy bottom of the sweep trips the threshold on the first point.</summary>
    [Fact]
    public async Task WithoutAFloor_TheBottomOfTheSweepTripsTheThreshold()
    {
        var (thd, _, _) = await RunnersAsync();

        await thd.StartAsync(LevelSweep(), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.NotNull(status.StopReason);
        Assert.Single(status.Points);
        Assert.True(status.Points[0].ThdPercent > 2.0, $"bottom point reads {status.Points[0].ThdPercent:0.###} %: the DUT does not test the floor");
    }

    /// <summary>
    /// With the floor above the noisy points the sweep measures them, keeps them, and goes on into the
    /// range the threshold was set for -- where this DUT never crosses it, so the sweep runs to the end.
    /// </summary>
    [Fact]
    public async Task WithAFloor_ThePointsBelowItAreKeptAndNotTested()
    {
        var (thd, _, _) = await RunnersAsync();

        await thd.StartAsync(LevelSweep(stopFromLevel: 0.3), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Null(status.StopReason);
        Assert.Equal(LadderLength, status.Points.Count);

        var below = status.Points.Where(p => p.GeneratorDbv < SweepCaptureSupport.VoltToDbv(0.3)).ToArray();
        Assert.NotEmpty(below);
        Assert.Contains(below, p => p.ThdPercent > 2.0);
        Assert.All(status.Points.Except(below), p => Assert.True(p.ThdPercent < 2.0, $"{p.ThdPercent:0.###} % above the floor"));
    }

    /// <summary>A floor below the first point is the same as no floor: the first point is tested and stops the sweep.</summary>
    [Fact]
    public async Task AFloorBelowTheFirstPoint_ChangesNothing()
    {
        var (thd, _, _) = await RunnersAsync();

        await thd.StartAsync(LevelSweep(stopFromLevel: 0.01), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);

        Assert.NotNull(status.StopReason);
        Assert.Single(status.Points);
    }

    /// <summary>
    /// A rest silences the generator before every point after the first -- not before the first, and
    /// not after the last -- and the run takes at least that much longer.
    /// </summary>
    [Fact]
    public async Task ARest_SilencesTheGeneratorBetweenPoints_AndAddsItsTime()
    {
        var (thd, _, device) = await RunnersAsync();
        const double restSeconds = 0.25;

        var clock = Stopwatch.StartNew();
        await thd.StartAsync(LevelSweep(stopThdPercent: null, restSeconds: restSeconds), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);
        clock.Stop();

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Equal(LadderLength, status.Points.Count);

        // From the first voiced configure to the last: one silence between each pair of points.
        var shape = device.ConfigureSequence.Select(s => s.StartsWith("voiced", StringComparison.Ordinal) ? 'v' : 's').ToArray();
        int first = Array.IndexOf(shape, 'v');
        int last = Array.LastIndexOf(shape, 'v');
        string between = new(shape[first..(last + 1)]);
        Assert.Equal(string.Join("s", Enumerable.Repeat("v", LadderLength)), between);

        Assert.True(
            clock.Elapsed.TotalSeconds >= restSeconds * (LadderLength - 1),
            $"{clock.Elapsed.TotalSeconds:0.00} s for {LadderLength - 1} rests of {restSeconds} s");
    }

    /// <summary>No rest: no silence between points, which is the configure sequence every sweep had before.</summary>
    [Fact]
    public async Task NoRest_NothingBetweenThePoints()
    {
        var (thd, _, device) = await RunnersAsync();

        await thd.StartAsync(LevelSweep(stopThdPercent: null), CancellationToken.None);
        await AwaitAsync(() => thd.Running, () => thd.Status);

        var shape = device.ConfigureSequence.Select(s => s.StartsWith("voiced", StringComparison.Ordinal) ? 'v' : 's').ToArray();
        string between = new(shape[Array.IndexOf(shape, 'v')..(Array.LastIndexOf(shape, 'v') + 1)]);
        Assert.DoesNotContain('s', between);
    }

    /// <summary>The IMD sweep takes the same rest and the same floor.</summary>
    [Fact]
    public async Task TheImdSweep_TakesTheSameFloorAndRest()
    {
        var (_, imd, device) = await RunnersAsync();

        var request = new ImdSweepRequest(
            IntermodulationPreset.Custom, 11 * SampleRateHz / FftSize, 601 * SampleRateHz / FftSize, 4.0,
            IntermodulationMethod.Smpte, 5, StartLevelVolt: 0.02, EndLevelVolt: 1.0, StepsPerOctave: 1, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: false,
            FftSize: FftSize, SampleRateHz: SampleRateHz,
            StopImdPercent: 2.0, StopFromLevel: 0.3, RestSeconds: 0.05);

        await imd.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => imd.Running, () => imd.Status);

        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);
        Assert.Null(status.StopReason);
        Assert.Equal(LadderLength, status.Points.Count);
        Assert.Contains(status.Points, p => p.ImdPercent > 2.0);

        var shape = device.ConfigureSequence.Select(s => s.StartsWith("voiced", StringComparison.Ordinal) ? 'v' : 's').ToArray();
        string between = new(shape[Array.IndexOf(shape, 'v')..(Array.LastIndexOf(shape, 'v') + 1)]);
        Assert.Equal(string.Join("s", Enumerable.Repeat("v", LadderLength)), between);
    }

    [Theory]
    [InlineData(ThdSweepLevelMode.GeneratorVoltage, ThdSweepLevelUnit.Volt, 0.0, 0.0)]
    [InlineData(ThdSweepLevelMode.OutputPower, ThdSweepLevelUnit.Watt, -1.0, 0.0)]
    [InlineData(ThdSweepLevelMode.GeneratorVoltage, ThdSweepLevelUnit.Volt, null, -1.0)]
    [InlineData(ThdSweepLevelMode.GeneratorVoltage, ThdSweepLevelUnit.Volt, null, 601.0)]
    public void AFloorOrARestItCannotUse_IsRefused(ThdSweepLevelMode mode, ThdSweepLevelUnit unit, double? floor, double rest) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => OutputLevelRange.ValidateStopFromAndRest(mode, unit, floor, rest));

    /// <summary>A floor in dBV at the output may be negative; at the generator it is in volts and may not.</summary>
    [Fact]
    public void ADbvFloorAtTheOutput_MayBeNegative()
    {
        OutputLevelRange.ValidateStopFromAndRest(ThdSweepLevelMode.OutputVoltage, ThdSweepLevelUnit.Dbv, -20.0, 0.0);
        Assert.Throws<ArgumentOutOfRangeException>(
            () => OutputLevelRange.ValidateStopFromAndRest(ThdSweepLevelMode.GeneratorVoltage, ThdSweepLevelUnit.Dbv, -20.0, 0.0));
    }

    /// <summary>The frequency axis runs at one level, so neither control means anything there and both are refused.</summary>
    [Fact]
    public void TheFrequencySweep_RefusesBoth()
    {
        var frequency = LevelSweep(stopThdPercent: null) with { Axis = SweepAxis.Frequency, EndFreqHz = 10_000.0, LevelValue = -10.0, LevelUnit = ThdSweepLevelUnit.Dbv };
        frequency.Validate();
        Assert.Throws<ArgumentOutOfRangeException>(() => (frequency with { StopFromLevel = 0.5 }).Validate());
        Assert.Throws<ArgumentOutOfRangeException>(() => (frequency with { RestSeconds = 1.0 }).Validate());
    }

    /// <summary>A floor typed as one of the ladder's own rungs arms on that rung, not the one after it.</summary>
    [Fact]
    public void AFloorOnARung_ArmsOnThatRung()
    {
        double floorDbv = OutputLevelRange.StopFromLevelDbv(ThdSweepLevelMode.OutputPower, ThdSweepLevelUnit.Watt, 1.0, 8.0)!.Value;
        double rungDbv = OutputLevelRange.LadderDbv(ThdSweepLevelUnit.Watt, 0.5, 2.0, 1, 8.0)[1];
        Assert.True(OutputLevelRange.StopArmedAt(rungDbv, floorDbv));
        Assert.False(OutputLevelRange.StopArmedAt(rungDbv - 0.01, floorDbv));
        Assert.True(OutputLevelRange.StopArmedAt(-200.0, null));
    }

    private static async Task<T> AwaitAsync<T>(Func<bool> running, Func<T> status)
    {
        var deadline = DateTime.UtcNow.AddSeconds(120);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The sweep did not finish within 120 s.");
            await Task.Delay(25);
        }

        return status();
    }
}
