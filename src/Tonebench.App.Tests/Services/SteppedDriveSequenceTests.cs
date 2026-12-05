using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The four stepped runners, each pinned to the exact sequence of device writes it makes -- every
/// tone and level asked for, every input-range write, every change to autorange step-down. Recorded
/// from the runners as they were before <c>SteppedPointEngine</c> took their shared loop
/// over (2026-12-05) and committed as the expectation: a refactor that moves behaviour into one
/// place is right only if the device cannot tell it happened. A line that changes here is a change
/// of behaviour, and has to be argued for as one rather than accepted as a new expectation.
/// </summary>
public class SteppedDriveSequenceTests
{
    private static SweepFaultDevice Device()
    {
        // Noise off, so every probe reads the same level on every run and the solved generator
        // levels are the same to the tenth of a decibel the log prints.
        var inner = new SimulatedDevice(randomSeed: 1);
        inner.SignalProfile = inner.SignalProfile with
        {
            HarmonicsEnabled = false, NoiseEnabled = false, HumEnabled = false, CrosstalkEnabled = true,
        };
        return new SweepFaultDevice(inner);
    }

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub(capacityPerClient: 100_000);
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

    private static async Task AwaitAsync(Func<bool> running)
    {
        var deadline = DateTime.UtcNow.AddSeconds(180);
        while (running())
        {
            Assert.True(DateTime.UtcNow < deadline, "the run did not finish");
            await Task.Delay(10);
        }
    }

    private static void AssertDrive(string[] expected, SweepFaultDevice device)
    {
        // The connect's own writes come before the run and are not the runner's.
        var log = device.DriveLog.ToArray();
        Assert.True(
            expected.SequenceEqual(log),
            "The device was driven differently:\n" + string.Join("\n", log.Select(l => $"            \"{l}\",")));
    }

    private static SteppedResponseRequest Stepped(ThdSweepLevelMode mode, double level) =>
        new(1000.0, 4000.0, 1, mode, level, ThdSweepLevelUnit.Dbv, 8.0,
            GenerateLeft: true, GenerateRight: true, 16384, WindowType.Hann, 1, 48_000.0,
            AdaptiveResolution: true, RightChannelIsReference: true);

    private static async Task<SweepFaultDevice> RunSteppedAsync(SteppedResponseRequest request)
    {
        var device = Device();
        var (session, pipeline, hub) = await SessionAsync(device);
        device.DriveLog.Clear();
        var runner = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);
        await runner.StartAsync(request, CancellationToken.None);
        await AwaitAsync(() => runner.Running);
        Assert.True(runner.Status.Phase == FrequencyResponsePhase.Finished, runner.Status.Error);
        return device;
    }

    [Fact]
    public async Task TheSteppedResponse_AtAGeneratorLevel()
    {
        var device = await RunSteppedAsync(Stepped(ThdSweepLevelMode.GeneratorVoltage, -20.0));
        AssertDrive(SteppedAtGeneratorLevel, device);
    }

    [Fact]
    public async Task TheSteppedResponse_AtAnOutputLevel()
    {
        var device = await RunSteppedAsync(Stepped(ThdSweepLevelMode.OutputVoltage, -6.0));
        AssertDrive(SteppedAtOutputLevel, device);
    }

    private static async Task<SweepFaultDevice> RunCrosstalkAsync(ThdSweepLevelMode mode, double level)
    {
        var device = Device();
        var (session, pipeline, hub) = await SessionAsync(device);
        device.DriveLog.Clear();
        var runner = new CrosstalkRunner(session, pipeline, hub, NullLogger<CrosstalkRunner>.Instance);
        await runner.StartAsync(
            new CrosstalkRequest(1000.0, 4000.0, 1, CrosstalkDirection.Both, mode, level, ThdSweepLevelUnit.Dbv, 8.0,
                16384, WindowType.Hann, 1, 48_000.0, AdaptiveResolution: true),
            CancellationToken.None);
        await AwaitAsync(() => runner.Running);
        Assert.True(runner.Status.Phase == FrequencyResponsePhase.Finished, runner.Status.Error);
        return device;
    }

    [Fact]
    public async Task Crosstalk_InBothDirections_AtAGeneratorLevel()
    {
        var device = await RunCrosstalkAsync(ThdSweepLevelMode.GeneratorVoltage, -10.0);
        AssertDrive(CrosstalkAtGeneratorLevel, device);
    }

    [Fact]
    public async Task Crosstalk_InBothDirections_AtAnOutputLevel()
    {
        var device = await RunCrosstalkAsync(ThdSweepLevelMode.OutputVoltage, -6.0);
        AssertDrive(CrosstalkAtOutputLevel, device);
    }

    [Fact]
    public async Task OutputImpedance_BothPasses()
    {
        var device = Device();
        var (session, pipeline, hub) = await SessionAsync(device);
        device.DriveLog.Clear();
        var runner = new OutputImpedanceRunner(session, pipeline, hub, NullLogger<OutputImpedanceRunner>.Instance);
        await runner.StartAsync(
            new OutputImpedanceRequest(1000.0, 4000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv,
                8.0, 4.0, 8.0, true, 16384, WindowType.Hann, 1, 48_000.0, true),
            CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(180);
        while (runner.Status.Phase != FrequencyResponsePhase.WaitingForLoadChange)
        {
            Assert.True(DateTime.UtcNow < deadline, "the first pass did not finish");
            await Task.Delay(10);
        }
        device.DriveLog.Add("-- continue --");
        runner.Continue();
        await AwaitAsync(() => runner.Running);
        Assert.True(runner.Status.Phase == FrequencyResponsePhase.Finished, runner.Status.Error);
        AssertDrive(OutputImpedanceBothPasses, device);
    }

    [Fact]
    public async Task TheSteppedImpedance()
    {
        var device = Device();
        var (session, pipeline, hub) = await SessionAsync(device);
        device.DriveLog.Clear();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);
        await runner.StartAsync(
            new ImpedanceRequest(ImpedanceMethod.ReferenceResistor, ImpedanceStimulus.SteppedSine, 100.0,
                RightChannelIsReference: false, 24_000.0, ResolutionMultiplier: 1,
                LevelValue: -20.0, LevelUnit: ThdSweepLevelUnit.Dbv, SmoothingDenominator: 0, AverageCount: 2,
                Continuous: false, ChirpStartHz: 20.0, CalTarget: ImpedanceCalTarget.None,
                CalibrationStimulus: ImpedanceStimulus.SteppedSine, CalibrationLevelValue: -20.0,
                StartFreqHz: 1000.0, EndFreqHz: 4000.0, StepsPerOctave: 1),
            CancellationToken.None);
        await AwaitAsync(() => runner.Running);
        Assert.True(runner.Status.Phase == FrequencyResponsePhase.Finished, runner.Status.Error);
        AssertDrive(SteppedImpedance, device);
    }

    // ---------------------------------------------------------------- the recorded expectations

    private static readonly string[] SteppedAtGeneratorLevel =
    [
            "range 42",
            "play L 996.09Hz@-20.0 R 996.09Hz@-20.0",
            "range 0",
            "step-down off",
            "play L 996.09Hz@-20.0 R 996.09Hz@-20.0",
            "play L 1992.19Hz@-20.0 R 1992.19Hz@-20.0",
            "play L 3984.38Hz@-20.0 R 3984.38Hz@-20.0",
            "silence",
            "step-down on",
    ];
    private static readonly string[] SteppedAtOutputLevel =
    [
            "play L 996.09Hz@-40.0 R 996.09Hz@-40.0",
            "play L 996.09Hz@-6.0 R 996.09Hz@-6.0",
            "step-down off",
            "play L 996.09Hz@-6.0 R 996.09Hz@-6.0",
            "play L 1992.19Hz@-6.0 R 1992.19Hz@-6.0",
            "play L 3984.38Hz@-6.0 R 3984.38Hz@-6.0",
            "silence",
            "step-down on",
    ];
    private static readonly string[] CrosstalkAtGeneratorLevel =
    [
            "range 42",
            "play L 996.09Hz@-10.0 R off",
            "range 0",
            "step-down off",
            "play L 996.09Hz@-10.0 R off",
            "play L 1992.19Hz@-10.0 R off",
            "play L 3984.38Hz@-10.0 R off",
            "play L off R 996.09Hz@-10.0",
            "play L off R 1992.19Hz@-10.0",
            "play L off R 3984.38Hz@-10.0",
            "silence",
            "step-down on",
    ];
    private static readonly string[] CrosstalkAtOutputLevel =
    [
            "play L 996.09Hz@-40.0 R off",
            "play L 996.09Hz@-6.0 R off",
            "step-down off",
            "play L 996.09Hz@-6.0 R off",
            "play L 1992.19Hz@-6.0 R off",
            "play L 3984.38Hz@-6.0 R off",
            "play L off R 996.09Hz@-40.0",
            "play L off R 996.09Hz@-6.0",
            "play L off R 996.09Hz@-6.0",
            "play L off R 1992.19Hz@-6.0",
            "play L off R 3984.38Hz@-6.0",
            "silence",
            "step-down on",
    ];
    private static readonly string[] OutputImpedanceBothPasses =
    [
            "range 42",
            "play L 996.09Hz@-20.0 R 996.09Hz@-20.0",
            "range 0",
            "step-down off",
            "play L 996.09Hz@-20.0 R 996.09Hz@-20.0",
            "play L 1992.19Hz@-20.0 R 1992.19Hz@-20.0",
            "play L 3984.38Hz@-20.0 R 3984.38Hz@-20.0",
            "silence",
            "-- continue --",
            "play L 996.09Hz@-20.0 R 996.09Hz@-20.0",
            "play L 1992.19Hz@-20.0 R 1992.19Hz@-20.0",
            "play L 3984.38Hz@-20.0 R 3984.38Hz@-20.0",
            "silence",
            "step-down on",
    ];
    private static readonly string[] SteppedImpedance =
    [
            "step-down off",
            "range 42",
            "play L 996.09Hz@-20.0 R 996.09Hz@-20.0",
            "range 0",
            "play L 996.09Hz@-20.0 R 996.09Hz@-20.0",
            "play L 1992.19Hz@-20.0 R 1992.19Hz@-20.0",
            "play L 3984.38Hz@-20.0 R 3984.38Hz@-20.0",
            "silence",
            "step-down on",
    ];
}
