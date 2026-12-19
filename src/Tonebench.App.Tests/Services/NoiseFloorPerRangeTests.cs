using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A distortion sweep's noise trace is referenced against the floor of the input and output range
/// each point was captured on, measured once per pair -- see <see cref="RangeNoiseFloors"/>. It used
/// to be one generator-off pass before the first point, which on a device whose ranger could still
/// step down walked the range to its most sensitive rung and gave every later range that rung's
/// floor; and until 2026-12-19 every floor was taken on the smallest output range, silence being
/// put there, whatever rung the point had played on.
/// </summary>
public class NoiseFloorPerRangeTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 48_000.0;

    private static async Task<(ThdSweepRunner Thd, ImdSweepRunner Imd)> RunnersAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = FftSize, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (
            new ThdSweepRunner(session, pipeline, hub, NullLogger<ThdSweepRunner>.Instance),
            new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance));
    }

    /// <summary>A level sweep wide enough that the runner's own range prediction steps the range up as it goes.</summary>
    private static ThdSweepRequest WideLevelSweep() =>
        new(StartFreqHz: 1000.0, EndFreqHz: 1000.0, StepsPerOctave: 1,
            LevelMode: ThdSweepLevelMode.GeneratorVoltage, LevelValue: 0.0, LevelUnit: ThdSweepLevelUnit.Dbv, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize: FftSize, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: SampleRateHz,
            MeasureNoiseFloor: true, AdaptiveResolution: false,
            Axis: SweepAxis.Amplitude, FixedFreqHz: 1000.0, StartAmplitudeVolt: 0.01, EndAmplitudeVolt: 2.0);

    [Fact]
    public async Task OnADeviceThatRangesItself_EachRangeUsedGetsItsOwnFloor_TakenWithStepDownSuppressed()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1));
        var (thd, _) = await RunnersAsync(device);

        await thd.StartAsync(WideLevelSweep(), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);
        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);

        int rangesUsed = device.RangesAtVoicedConfigures.Distinct().Count();
        Assert.True(rangesUsed > 1, "the sweep never left its first range, so it cannot test this");
        Assert.Equal(VoicedPairs(device).Count, thd.NoiseFloorRangesLastRun);

        // Every silent configure -- each floor, and the teardown -- with step-down suppressed: a
        // floor taken while the ranger could still walk down is the floor of somewhere else.
        Assert.NotEmpty(device.StepDownAtSilentConfigures);
        Assert.All(device.StepDownAtSilentConfigures, live => Assert.False(live));

        Assert.All(status.Points, p => Assert.True(p.NoisePercent > 0.0, $"the point at {p.GeneratorDbv:0.#} dBV has no noise figure"));
    }

    [Fact]
    public async Task TheImdSweep_TakesAFloorPerRangeToo()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1));
        var (_, imd) = await RunnersAsync(device);

        var request = new ImdSweepRequest(
            IntermodulationPreset.Custom, 11 * SampleRateHz / FftSize, 601 * SampleRateHz / FftSize, 4.0,
            IntermodulationMethod.Smpte, 5, StartLevelVolt: 0.01, EndLevelVolt: 2.0, StepsPerOctave: 1, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: true,
            FftSize: FftSize, SampleRateHz: SampleRateHz);
        await imd.StartAsync(request, CancellationToken.None);
        var status = await AwaitAsync(() => imd.Running, () => imd.Status);
        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);

        int rangesUsed = device.RangesAtVoicedConfigures.Distinct().Count();
        Assert.True(rangesUsed > 1, "the sweep never left its first range, so it cannot test this");
        Assert.Equal(VoicedPairs(device).Count, imd.NoiseFloorRangesLastRun);
        Assert.All(device.StepDownAtSilentConfigures, live => Assert.False(live));
        Assert.Subset(SilentPairs(device), VoicedPairs(device));
    }

    /// <summary>
    /// The DAC's own noise reaches the input and moves with the output range -- 12 dB between the
    /// -12 and 18 dBV rungs in loopback -- so a point's floor has to be taken on the rung that point
    /// played on. Silence alone is put on the smallest rung, which is where every floor used to be
    /// taken: on this sweep, which climbs through several rungs, each pair of ranges a point plays on
    /// must also have been captured in silence, and those are the only floors there are.
    ///
    /// <para>Asserted on the configures rather than on the figures because the simulator's floor does
    /// not depend on either range, which is also why this went unseen: no simulated sweep could have
    /// shown it.</para>
    /// </summary>
    [Fact]
    public async Task EachFloor_IsTakenOnTheOutputRangeItsPointsPlayedOn()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1));
        var (thd, _) = await RunnersAsync(device);

        await thd.StartAsync(WideLevelSweep(), CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);
        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);

        var voiced = VoicedPairs(device);
        Assert.True(
            voiced.Select(p => p.Split('/')[1]).Distinct().Count() > 1,
            "the sweep never left its first output range, so it cannot test this");

        Assert.Subset(SilentPairs(device), voiced);
        Assert.Equal(voiced.Count, thd.NoiseFloorRangesLastRun);
        Assert.All(status.Points, p => Assert.True(p.NoisePercent > 0.0, $"the point at {p.GeneratorDbv:0.#} dBV has no noise figure"));
    }

    /// <summary>
    /// What the floor capture relies on: a silent configure leaves the named output range programmed
    /// rather than the smallest one silence derives, refuses a range the analyzer does not have, and
    /// refuses to hold one under a voiced config, which would play through a range nobody derived
    /// for it.
    /// </summary>
    [Fact]
    public async Task ASilentConfigure_CanHoldAnOutputRange_ButOnlyWhileSilent()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1));
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None, silentAtOutputRangeDbv: 8.0);
        Assert.Equal(8.0, session.OutputRangeDbv);

        // Without it, silence takes the smallest rung, as it always has.
        await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
        Assert.Equal(session.Capabilities.OutputRangesDbv[0], session.OutputRangeDbv);

        var tone = new GeneratorConfig(new ChannelGeneratorConfig(true, [new GeneratorTone(1000.0, -20.0)]), ChannelGeneratorConfig.Off);
        await Assert.ThrowsAsync<ArgumentException>(
            () => session.ConfigureGeneratorAsync(tone, CancellationToken.None, silentAtOutputRangeDbv: 8.0));
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(
            () => session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None, silentAtOutputRangeDbv: 7.0));
    }

    /// <summary>The (input, output) pairs the voiced configures ran on -- points, retakes and probes.</summary>
    private static HashSet<string> VoicedPairs(SweepFaultDevice device) =>
        device.RangePairs.Where(p => p.StartsWith("voiced@")).Select(p => p["voiced@".Length..]).ToHashSet();

    /// <summary>The pairs the silent configures ran on, less the teardown's -- i.e. the noise floors.</summary>
    private static HashSet<string> SilentPairs(SweepFaultDevice device) =>
        device.RangePairs.SkipLast(1).Where(p => p.StartsWith("silent@")).Select(p => p["silent@".Length..]).ToHashSet();

    /// <summary>
    /// A device with no ranger of its own -- the simulator -- cannot walk the range down, so the floor
    /// is taken before the first point as it always was; on a sweep that stays on one range that is
    /// the only floor, and the run makes exactly the captures it made before this existed.
    /// </summary>
    [Fact]
    public async Task OnOneRange_WithNoRangerOfItsOwn_TheOnePassBeforeTheSweepIsTheOnlyOne()
    {
        var device = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { AutoRangeEnabled = false };
        var (thd, _) = await RunnersAsync(device);

        await thd.StartAsync(WideLevelSweep() with { StartAmplitudeVolt = 0.01, EndAmplitudeVolt = 0.02 }, CancellationToken.None);
        var status = await AwaitAsync(() => thd.Running, () => thd.Status);
        Assert.True(status.Phase == ThdSweepPhase.Finished, status.Error);

        Assert.Single(device.RangesAtVoicedConfigures.Distinct());
        Assert.Equal(1, thd.NoiseFloorRangesLastRun);
        Assert.Equal(2, device.StepDownAtSilentConfigures.Count); // the pass and the teardown
        Assert.All(status.Points, p => Assert.True(p.NoisePercent > 0.0));
    }

    [Fact]
    public void AFloorIsKeptPerPairOfRanges_AndAnUnmeasuredPairHasNone()
    {
        var floors = new RangeNoiseFloors();
        floors.Set(6.0, -12.0, [1e-6, 2e-6]);

        Assert.True(floors.Has(6.0, -12.0));
        Assert.True(floors.Has(6.04, -11.96));   // keyed to 0.1 dB
        Assert.False(floors.Has(12.0, -12.0));
        Assert.False(floors.Has(6.0, 18.0));    // the same input range on another output range
        Assert.Equal([1e-6, 2e-6], floors.For(6.0, -12.0));
        Assert.Equal([0.0, 0.0], floors.For(12.0, -12.0)); // absent, never another range's
        Assert.Equal([0.0, 0.0], floors.For(6.0, 18.0));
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
