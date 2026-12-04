using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The THD and IMD level sweeps run one point loop, <see cref="SweepPointEngine"/>. Until 2026-12-04
/// the IMD runner was a copy of the THD one and every change had to be made twice; these pin that the
/// two now drive the device through the same run, so an edit that splits them again fails here rather
/// than on a bench.
/// </summary>
public class SweepPointEngineTests
{
    private const int FftSize = 4096;
    private const double SampleRateHz = 48_000.0;
    private const double StartVolt = 0.01;
    private const double EndVolt = 2.0;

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

    private static ThdSweepRequest ThdLevelSweep(double? stopThdPercent = null) =>
        new(StartFreqHz: 1000.0, EndFreqHz: 1000.0, StepsPerOctave: 1,
            LevelMode: ThdSweepLevelMode.GeneratorVoltage, LevelValue: 0.0, LevelUnit: ThdSweepLevelUnit.Dbv, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false,
            FftSize: FftSize, Window: WindowType.Hann, AverageCount: 1, SampleRateHz: SampleRateHz,
            MeasureNoiseFloor: true, AdaptiveResolution: false,
            Axis: SweepAxis.Amplitude, FixedFreqHz: 1000.0, StartAmplitudeVolt: StartVolt, EndAmplitudeVolt: EndVolt,
            StopThdPercent: stopThdPercent);

    /// <summary>The same ladder as a pair, at the same sine-equivalent levels -- so the same peaks, and the same ranges.</summary>
    private static ImdSweepRequest ImdLevelSweep(double? stopImdPercent = null) =>
        new(IntermodulationPreset.Custom, 11 * SampleRateHz / FftSize, 601 * SampleRateHz / FftSize, 4.0,
            IntermodulationMethod.Smpte, 5, StartLevelVolt: StartVolt, EndLevelVolt: EndVolt, StepsPerOctave: 1, LoadOhms: 8.0,
            ProcessLeft: true, ProcessRight: false, AverageCount: 1, MeasureNoiseFloor: true,
            StopImdPercent: stopImdPercent, FftSize: FftSize, SampleRateHz: SampleRateHz);

    /// <summary>
    /// The whole shape of a run -- every stimulus and every silence, with the input range in force at
    /// each: the range predicted per point and its ratchet, step-down handed over, a noise floor taken
    /// after the first point on each range, and the teardown's silence last. The two kinds differ in
    /// what they play and what they read, and in nothing on this list.
    /// </summary>
    [Fact]
    public async Task TheThdAndImdLevelSweeps_DriveTheDeviceThroughTheSameRun()
    {
        var thdDevice = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1));
        var (thd, _) = await RunnersAsync(thdDevice);
        await thd.StartAsync(ThdLevelSweep(), CancellationToken.None);
        var thdStatus = await AwaitAsync(() => thd.Running, () => thd.Status);
        Assert.True(thdStatus.Phase == ThdSweepPhase.Finished, thdStatus.Error);

        var imdDevice = new SweepFaultDevice(new SimulatedDevice(randomSeed: 1));
        var (_, imd) = await RunnersAsync(imdDevice);
        await imd.StartAsync(ImdLevelSweep(), CancellationToken.None);
        var imdStatus = await AwaitAsync(() => imd.Running, () => imd.Status);
        Assert.True(imdStatus.Phase == ThdSweepPhase.Finished, imdStatus.Error);

        Assert.True(
            thdDevice.ConfigureSequence.Count(c => c.StartsWith("silent", StringComparison.Ordinal)) > 2,
            "the run took no noise floor between points, so it cannot test the shared floor rule");
        Assert.Equal(thdDevice.ConfigureSequence, imdDevice.ConfigureSequence);
        Assert.Equal(thdDevice.StepDownAtSilentConfigures, imdDevice.StepDownAtSilentConfigures);
        Assert.Equal(thd.NoiseFloorRangesLastRun, imd.NoiseFloorRangesLastRun);
        Assert.Equal(thdStatus.Total, imdStatus.Total);
    }

    /// <summary>
    /// The stop threshold is the engine's too: a threshold every point exceeds ends both sweeps on
    /// their first point, as Finished, with a reason naming their own figure.
    /// </summary>
    [Fact]
    public async Task AStopThresholdEndsBothSweepsTheSameWay()
    {
        var (thd, imd) = await RunnersAsync(new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)));

        await thd.StartAsync(ThdLevelSweep(stopThdPercent: 1e-9), CancellationToken.None);
        var thdStatus = await AwaitAsync(() => thd.Running, () => thd.Status);

        await imd.StartAsync(ImdLevelSweep(stopImdPercent: 1e-9), CancellationToken.None);
        var imdStatus = await AwaitAsync(() => imd.Running, () => imd.Status);

        Assert.Equal(ThdSweepPhase.Finished, thdStatus.Phase);
        Assert.Equal(ThdSweepPhase.Finished, imdStatus.Phase);
        Assert.Single(thdStatus.Points);
        Assert.Single(imdStatus.Points);
        Assert.StartsWith("Stopped at 0.01 Vrms: THD", thdStatus.StopReason);
        Assert.StartsWith("Stopped at 0.01 Vrms: IMD", imdStatus.StopReason);
    }

    /// <summary>
    /// Clear and a measurement switch empty the same fields on both kinds, and each keeps what it
    /// always kept: the THD sweep its axis, the IMD sweep its method and order.
    /// </summary>
    [Fact]
    public async Task ClearAndAnOwnerSwitch_EmptyBothKindsAlike()
    {
        var (thd, imd) = await RunnersAsync(new SweepFaultDevice(new SimulatedDevice(randomSeed: 1)) { AutoRangeEnabled = false });

        thd.SwitchOwner("a");
        imd.SwitchOwner("a");
        await thd.StartAsync(ThdLevelSweep() with { EndAmplitudeVolt = 0.02 }, CancellationToken.None);
        await AwaitAsync(() => thd.Running, () => thd.Status);
        await imd.StartAsync(ImdLevelSweep() with { EndLevelVolt = 0.02, Method = IntermodulationMethod.Ccif, MaxOrder = 3 }, CancellationToken.None);
        await AwaitAsync(() => imd.Running, () => imd.Status);

        // Away to a measurement with nothing parked: an empty slot and no as-run request.
        var thdAway = thd.SwitchOwner("b");
        var imdAway = imd.SwitchOwner("b");
        Assert.Empty(thdAway.Points);
        Assert.Empty(imdAway.Points);
        Assert.Null(thd.LastRequest);
        Assert.Null(imd.LastRequest);
        Assert.Equal(SweepAxis.Amplitude, thdAway.Axis);
        Assert.Equal((IntermodulationMethod.Ccif, 3), (imdAway.Method, imdAway.MaxOrder));

        // And back: the run is handed back whole.
        var thdBack = thd.SwitchOwner("a");
        var imdBack = imd.SwitchOwner("a");
        Assert.NotEmpty(thdBack.Points);
        Assert.NotEmpty(imdBack.Points);
        Assert.Equal(ThdSweepPhase.Finished, thdBack.Phase);
        Assert.NotNull(imd.LastRequest);

        // Clear keeps the as-run request -- the save is gated on the points, not on it.
        var thdCleared = thd.Clear();
        var imdCleared = imd.Clear();
        Assert.Empty(thdCleared.Points);
        Assert.Equal((ThdSweepPhase.Idle, 0, 0), (thdCleared.Phase, thdCleared.Index, thdCleared.Total));
        Assert.Equal((ThdSweepPhase.Idle, 0, 0), (imdCleared.Phase, imdCleared.Index, imdCleared.Total));
        Assert.NotNull(thd.LastRequest);
        Assert.NotNull(imd.LastRequest);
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
