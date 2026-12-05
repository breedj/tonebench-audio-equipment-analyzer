using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The impedance details the 2026-12-05 review found: a continuous noise run's pass count, what a
/// saved result records, a calibration standard saved as a result, and a stepped run that reached
/// full scale saying so.
/// </summary>
public class ImpedanceRunDetailsTests
{
    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync(
        SpectrumBroadcastHub? hub = null)
    {
        hub ??= new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with { HarmonicsEnabled = false, NoiseEnabled = false, HumEnabled = false };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

    private static ImpedanceRequest Request(
        ImpedanceStimulus stimulus, int averages = 1, bool continuous = false,
        ImpedanceCalTarget calTarget = ImpedanceCalTarget.None, double levelDbv = -20.0) =>
        new(ImpedanceMethod.ReferenceResistor, stimulus, 100.0,
            RightChannelIsReference: false, 24_000.0, ResolutionMultiplier: 1,
            LevelValue: levelDbv, LevelUnit: ThdSweepLevelUnit.Dbv, SmoothingDenominator: 0, AverageCount: averages,
            Continuous: continuous, ChirpStartHz: 20.0, CalTarget: calTarget,
            CalibrationStimulus: stimulus, CalibrationLevelValue: levelDbv,
            StartFreqHz: 100.0, EndFreqHz: 1000.0, StepsPerOctave: 1);

    private static async Task AwaitAsync(Func<bool> running, int timeoutSeconds = 90)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The measurement did not finish.");
            await Task.Delay(25);
        }
    }

    [Fact]
    public async Task AContinuousNoiseRun_CountsPassesRatherThanTheCurvesPublishedWithinThem()
    {
        // A noise run publishes a curve after every record, and the client counted curves: a
        // three-average run read "pass 3" at the end of its first. The curve's frame carries the
        // passes completed instead, and a mid-pass curve the passes already done.
        var hub = new SpectrumBroadcastHub(capacityPerClient: 100_000);
        var (session, pipeline, _) = await SessionAsync(hub);
        var (_, reader) = hub.Subscribe();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        await runner.StartAsync(Request(ImpedanceStimulus.PinkNoise, averages: 3, continuous: true), CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(90);
        while (runner.Status.PassesCompleted < 2)
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("Two passes did not complete.");
            await Task.Delay(25);
        }
        await runner.CancelAsync();
        await AwaitAsync(() => runner.Running);

        var seqs = new List<uint>();
        while (reader.TryRead(out var frame))
        {
            var header = StreamFrame.DecodeHeader(frame);
            if (header.MsgType == StreamMsgType.Impedance && (byte)header.Channel == (byte)ImpedanceTraceKind.Impedance)
                seqs.Add(header.Seq);
        }

        // Curves within the passes, so more curves than passes -- which is what the old count took
        // for passes.
        Assert.True(seqs.Count > 2, $"expected mid-pass curves, saw {seqs.Count} curves");
        Assert.Equal(seqs.OrderBy(s => s), seqs);
        Assert.InRange((int)seqs[^1], 2, runner.Status.PassesCompleted);
        Assert.Equal(0u, seqs[0]);
    }

    private static async Task<(MeasurementSaveService Save, Tonebench.Data.MeasurementRepository Measurements, long TypeId, string Path)> SaveServiceAsync(
        DeviceSessionService session, SpectrumPipeline pipeline, SpectrumBroadcastHub hub, ImpedanceRunner impedance)
    {
        string path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        var factory = new Tonebench.Data.SqliteConnectionFactory(new Tonebench.Data.TonebenchDatabaseOptions { Path = path });
        await using (var connection = await factory.OpenAsync(CancellationToken.None))
            await new Tonebench.Data.MigrationRunner().RunAsync(connection, CancellationToken.None);

        var projects = new Tonebench.Data.ProjectRepository(factory);
        var measurements = new Tonebench.Data.MeasurementRepository(factory);
        var jsonOptions = new Microsoft.AspNetCore.Http.Json.JsonOptions();
        jsonOptions.SerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter());
        var save = new MeasurementSaveService(
            session, pipeline,
            new ThdSweepRunner(session, pipeline, hub, NullLogger<ThdSweepRunner>.Instance),
            new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance),
            new FrequencyResponseRunner(session, pipeline, hub, NullLogger<FrequencyResponseRunner>.Instance),
            new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance),
            new CrosstalkRunner(session, pipeline, hub, NullLogger<CrosstalkRunner>.Instance),
            new OutputImpedanceRunner(session, pipeline, hub, NullLogger<OutputImpedanceRunner>.Instance),
            new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance),
            impedance,
            projects, measurements, Microsoft.Extensions.Options.Options.Create(jsonOptions));

        long projectId = await projects.CreateProjectAsync("impedance", null, CancellationToken.None);
        long typeId = await projects.CreateTypeAsync(projectId, MeasurementSaveService.ImpedanceKind, "z", null, "{}", CancellationToken.None);
        return (save, measurements, typeId, path);
    }

    private static void Delete(string path)
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        foreach (string candidate in new[] { path, path + "-wal", path + "-shm" })
        {
            if (File.Exists(candidate))
                File.Delete(candidate);
        }
    }

    [Fact]
    public async Task ACalibrationStandard_IsNotSavedAsAResult()
    {
        // A standard is a ratio kept with the measurement; saved as a result it sat in History as
        // a curve in dB that the chart, the readings and the report all read as ohms.
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);
        await runner.StartAsync(Request(ImpedanceStimulus.Chirp, calTarget: ImpedanceCalTarget.Open), CancellationToken.None);
        await AwaitAsync(() => runner.Running);
        Assert.NotNull(runner.Status.CapturedCalibration);

        var (save, _, typeId, path) = await SaveServiceAsync(session, pipeline, hub, runner);
        try
        {
            var refused = await Assert.ThrowsAsync<InvalidOperationException>(
                () => save.SaveImpedanceAsync(typeId, "open", null, null, CancellationToken.None));
            Assert.Contains("calibration standard", refused.Message, StringComparison.Ordinal);
        }
        finally
        {
            Delete(path);
        }
    }

    [Fact]
    public async Task ASavedNoiseResult_RecordsTheCutOffItPlayed()
    {
        // The save mapped every setting of the run but the noise's cut-off, below which a noise
        // curve is the stimulus's own roll-off.
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);
        await runner.StartAsync(Request(ImpedanceStimulus.PinkNoise) with { NoiseCutoffHz = 7.5 }, CancellationToken.None);
        await AwaitAsync(() => runner.Running);

        var (save, measurements, typeId, path) = await SaveServiceAsync(session, pipeline, hub, runner);
        try
        {
            long id = await save.SaveImpedanceAsync(typeId, "noise", null, null, CancellationToken.None);
            var detail = await measurements.GetResultAsync(id, CancellationToken.None);
            Assert.NotNull(detail);
            using var stored = JsonDocument.Parse(detail.ParamsJson);
            Assert.Equal(7.5, stored.RootElement.GetProperty("noiseCutoffHz").GetDouble());

            // One clock on this bench, so no generator rate: a figure there would claim a split.
            Assert.Equal(JsonValueKind.Null, stored.RootElement.GetProperty("generatorSampleRateHz").ValueKind);
        }
        finally
        {
            Delete(path);
        }
    }

    [Fact]
    public void TheOverRangeWarning_NamesThePointsAndTheRange()
    {
        Assert.Null(ImpedanceRunner.OverRangeWarning([], 0.0));
        Assert.Equal(
            "The input reached the 6 dBV range's full scale at 100 Hz, 1.6 kHz; the impedance there may be read from a clipped record.",
            ImpedanceRunner.OverRangeWarning([100.0, 1600.0], 6.0));
        Assert.Contains("5 points from 100 Hz to 1.6 kHz", ImpedanceRunner.OverRangeWarning([100.0, 200.0, 400.0, 800.0, 1600.0], 6.0));
    }

    [Fact]
    public async Task ASteppedRunThatReachesFullScale_SaysSoOnItsWarningLine()
    {
        // The range is probed once and held, so a stepped run that clipped was only logged. A bench
        // with one input range, 0 dBV, under a +6 dBV drive is the plainest way to get there: the
        // runner has no range to choose, as under Manual ranging on a QA403.
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var inner = new SimulatedDevice(randomSeed: 1);
        inner.SignalProfile = inner.SignalProfile with { HarmonicsEnabled = false, NoiseEnabled = false, HumEnabled = false };
        var device = new SweepFaultDevice(inner) { CapabilitiesOverride = inner.Capabilities with { InputRangesDbv = [0.0] } };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        await session.SetInputRangeAsync(0.0, CancellationToken.None);
        Assert.False(session.RunnerOwnsInputRange);
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        await runner.StartAsync(Request(ImpedanceStimulus.SteppedSine, levelDbv: 6.0), CancellationToken.None);
        await AwaitAsync(() => runner.Running);

        Assert.Contains("full scale", runner.Status.Warning, StringComparison.Ordinal);
    }
}
