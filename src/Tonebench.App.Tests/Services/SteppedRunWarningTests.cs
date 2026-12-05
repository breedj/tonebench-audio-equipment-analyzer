using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The stepped kinds' warning line, shown as it happens and kept with the result. Until 2026-12-05
/// the stepped response, crosstalk and output impedance set their warning on the status and said
/// nothing about it until the run ended -- a twenty-minute sweep with its first point flagged said
/// so at the end -- and a saved result dropped it, so its CSV and its report read as a clean run.
/// </summary>
public class SteppedRunWarningTests
{
    private static SweepFaultDevice NoisyDevice()
    {
        var inner = new SimulatedDevice(randomSeed: 1);
        inner.SignalProfile = inner.SignalProfile with { HarmonicsEnabled = false, NoiseEnabled = true, HumEnabled = true };
        return new SweepFaultDevice(inner) { AutoRangeEnabled = false };
    }

    private static SimulatedDevice CleanDevice()
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with { HarmonicsEnabled = false, NoiseEnabled = false, HumEnabled = false };
        return device;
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

    private static async Task AwaitAsync(Func<bool> running, int timeoutSeconds = 180)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"The run did not finish within {timeoutSeconds} s.");
            await Task.Delay(25);
        }
    }

    private static SteppedResponseRequest SteppedRequest() =>
        new(1000.0, 8000.0, 2, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 8.0,
            GenerateLeft: true, GenerateRight: false, 16384, WindowType.Hann, 1, 48_000.0,
            AdaptiveResolution: true, RightChannelIsReference: false);

    [Fact]
    public async Task ASteppedRunsWarning_IsAnnouncedOnTheProgressFrameOfThePointThatRaisedIt()
    {
        var device = NoisyDevice();
        device.SilenceLeftOnAll = true;
        var (session, pipeline, hub) = await SessionAsync(device);
        var (_, reader) = hub.Subscribe();
        var runner = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);

        await runner.StartAsync(SteppedRequest(), CancellationToken.None);
        await AwaitAsync(() => runner.Running);
        Assert.NotNull(runner.Status.Warning);

        var progress = ProgressFrames(reader, StreamMsgType.FrequencyResponseProgress);
        // Raised at the first point and grown at every point after it, so the bit rides on frames
        // well before the end -- which is the whole of what this changes.
        var announced = progress.Where(p => p.WarningChanged).ToList();
        Assert.NotEmpty(announced);
        Assert.Contains(announced, p => p.Taken < p.Total);
        // Never on a frame whose line had not moved since the one before it.
        Assert.True(announced.Count <= progress.Count(p => p.Taken >= 0), "every frame claimed a change");
    }

    [Fact]
    public async Task AnOutputImpedanceRunsWarning_IsAnnouncedBeforeTheRunEnds()
    {
        // An ideal source: every point of the second pass solves below the resolution, which the
        // warning line says as the curve grows.
        var device = new OutputStageDevice(CleanDevice(), outputOhms: 0.0) { LoadOhms = 8.0 };
        var (session, pipeline, hub) = await SessionAsync(device);
        var (_, reader) = hub.Subscribe();
        var runner = new OutputImpedanceRunner(session, pipeline, hub, NullLogger<OutputImpedanceRunner>.Instance);

        await runner.StartAsync(
            new OutputImpedanceRequest(1000.0, 4000.0, 2, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv,
                8.0, 4.0, 8.0, false, 16384, WindowType.Hann, 1, 48_000.0, true),
            CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(120);
        while (runner.Status.Phase != FrequencyResponsePhase.WaitingForLoadChange)
        {
            Assert.True(DateTime.UtcNow < deadline, "the first pass did not finish");
            await Task.Delay(25);
        }
        device.LoadOhms = 4.0;
        runner.Continue();
        await AwaitAsync(() => runner.Running);

        var announced = ProgressFrames(reader, StreamMsgType.ImpedanceProgress).Where(p => p.WarningChanged).ToList();
        Assert.Contains(announced, p => p.Taken >= 0 && p.Taken < p.Total);
        Assert.StartsWith("At every point the two passes' gains differed", runner.Status.Warning);
    }

    /// <summary>The frames of one progress type: points taken (-1 outside the sweep phase), the total and the bit.</summary>
    private static List<(int Taken, int Total, bool WarningChanged)> ProgressFrames(
        System.Threading.Channels.ChannelReader<byte[]> reader, StreamMsgType type)
    {
        var frames = new List<(int, int, bool)>();
        while (reader.TryRead(out var frame))
        {
            var header = StreamFrame.DecodeHeader(frame);
            if (header.MsgType != type)
                continue;

            bool sweeping = header.Seq == (uint)FrequencyResponsePhase.Sweeping;
            frames.Add((sweeping ? (int)header.NPoints : -1, (int)header.Dx, (header.Flags & StreamFlags.WarningChanged) != 0));
        }

        return frames;
    }

    // ---------------------------------------------------------------- the probe's own shortfall

    [Fact]
    public void AProbeThatVerifiedTheTarget_SaysNothing()
    {
        var probed = new SteppedCaptureSupport.ProbedLevel(-6.0, 0.0, -6.0, MeasuredDbv: 0.3);
        Assert.Null(SteppedCaptureSupport.ProbeShortfall(probed, 0.0, 18.0));
    }

    [Fact]
    public void AProbeThatSettledShortAtTheCeiling_SaysSo_WithTheFigures()
    {
        var probed = new SteppedCaptureSupport.ProbedLevel(18.0, 12.0, 18.0, MeasuredDbv: -1.5);
        Assert.Equal(
            "The level probe settled with the generator at its ceiling with the DUT at -1.5 dBV against the 0 dBV asked for (-1.5 dB), "
                + "and the run measured at that level.",
            SteppedCaptureSupport.ProbeShortfall(probed, 0.0, 18.0));
    }

    [Fact]
    public void AProbeThatRanOutOfPasses_SaysTheLevelWasNeverVerified()
    {
        var probed = new SteppedCaptureSupport.ProbedLevel(-4.2, 0.0, -4.0, MeasuredDbv: null);
        Assert.StartsWith(
            "The level probe ran out of passes before it measured the DUT at the generator level it settled on (-4.2 dBV)",
            SteppedCaptureSupport.ProbeShortfall(probed, 0.0, 18.0));
    }

    // ---------------------------------------------------------------- kept with the result

    [Fact]
    public async Task ASavedSteppedResult_KeepsItsWarningLine()
    {
        var device = NoisyDevice();
        device.SilenceLeftOnAll = true;
        var (session, pipeline, hub) = await SessionAsync(device);
        var stepped = new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance);
        await stepped.StartAsync(SteppedRequest(), CancellationToken.None);
        await AwaitAsync(() => stepped.Running);

        string path = Path.Combine(Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        try
        {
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
                stepped,
                new CrosstalkRunner(session, pipeline, hub, NullLogger<CrosstalkRunner>.Instance),
                new OutputImpedanceRunner(session, pipeline, hub, NullLogger<OutputImpedanceRunner>.Instance),
                new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance),
                new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance),
                projects, measurements, Microsoft.Extensions.Options.Options.Create(jsonOptions));

            long projectId = await projects.CreateProjectAsync("warning", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(projectId, MeasurementSaveService.SteppedResponseKind, "s", null, "{}", CancellationToken.None);
            long resultId = await save.SaveSteppedResponseAsync(typeId, "unplugged", null, null, CancellationToken.None);
            var detail = await measurements.GetResultAsync(resultId, CancellationToken.None);

            Assert.NotNull(detail);
            var parameters = System.Text.Json.JsonSerializer.Deserialize<Tonebench.Data.SteppedResponseParameters>(detail.ParamsJson, jsonOptions.SerializerOptions);
            // Under the key the CSV's "# warning:" line and the report's callout both read.
            Assert.Equal(stepped.Status.Warning, parameters!.Warning);
            Assert.Contains("\"warning\":", detail.ParamsJson);
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            foreach (string candidate in new[] { path, path + "-wal", path + "-shm" })
            {
                if (File.Exists(candidate))
                    File.Delete(candidate);
            }
        }
    }
}
