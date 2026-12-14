using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The wow and flutter runner end to end against the simulator's tape transport, whose tone is a
/// closed form: +0.3 % fast, 0.10 % of wow at 0.556 Hz and 0.05 % of flutter at 9.6 Hz. A run is
/// real time, so the runs here are the standards' five-second minimum and read the speed error
/// and the flutter line -- the wow line needs the default thirty seconds, which the Dsp and Device
/// tests cover.
/// </summary>
public class WowFlutterRunnerTests
{
    private const double SampleRateHz = 48_000.0;

    private static WowFlutterRequest Request(
        WowFlutterSource source = WowFlutterSource.Record, double durationS = 6.0, bool readRight = false, double carrierHz = 3150.0) =>
        new(carrierHz, source, -10.0, ThdSweepLevelUnit.Dbv, ReadLeft: true, ReadRight: readRight, durationS, SampleRateHz);

    private sealed record Harness(WowFlutterRunner Runner, DeviceSessionService Session, SpectrumPipeline Pipeline, FlutterEngine Engine);

    private static async Task<Harness> CreateAsync(SimulatedExternalSourceModel source = SimulatedExternalSourceModel.TapeTransport)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            ExternalSource = source,
            HarmonicsEnabled = false,
            NoiseEnabled = false,
            HumEnabled = false,
        };

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var engine = new FlutterEngine();
        var session = new DeviceSessionService(
            AnalyzerDeviceFactory.Pinned(device), pipeline, new CaptureDelaySetting(), NullLogger<DeviceSessionService>.Instance,
            flutterEngine: engine);
        await session.ConnectAsync(CancellationToken.None);

        return new Harness(new WowFlutterRunner(session, pipeline, engine, NullLogger<WowFlutterRunner>.Instance), session, pipeline, engine);
    }

    private static async Task<WowFlutterStatus> AwaitEndAsync(WowFlutterRunner runner, int timeoutSeconds = 60)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (runner.Running)
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"The run did not end within {timeoutSeconds} s.");

            await Task.Delay(25);
        }

        return runner.Status;
    }

    private static async Task<WowFlutterStatus> RunAsync(Harness harness, WowFlutterRequest request)
    {
        await harness.Runner.StartAsync(request, CancellationToken.None);
        var status = await AwaitEndAsync(harness.Runner);
        Assert.True(status.Phase == FrequencyResponsePhase.Finished, $"{status.Phase}: {status.Error}");
        return status;
    }

    [Fact]
    public async Task AgainstTheTapeTransport_ReadsItsSpeedErrorAndItsFlutterLine()
    {
        var harness = await CreateAsync();
        var status = await RunAsync(harness, Request());

        var left = status.Left!;
        Assert.Null(status.Right);
        Assert.False(harness.Engine.Armed);

        // Six seconds hold 3.3 periods of the wow, whose part period moves the mean by up to
        // depth / (π · 3.3) = 0.01 %.
        Assert.Equal(0.300, left.Readings.SpeedErrorPercent!.Value, 0.012);
        Assert.Equal(3150.0 * 1.003, left.Readings.MeanFrequencyHz!.Value, 0.4);
        Assert.Equal(0, left.Readings.Dropouts);

        var flutter = left.Peaks.OrderBy(p => Math.Abs(p.FrequencyHz - 9.6)).First();
        Assert.Equal(9.6, flutter.FrequencyHz, 0.05);
        Assert.Equal(0.050, flutter.Percent, 0.003);
        Assert.NotNull(left.Readings.Weighted2SigmaPercent);

        // The carrier's level is the source's -20 dBV.
        Assert.Equal(-20.0, left.CarrierLevelDbv!.Value, 0.1);
        Assert.Equal(WowFlutterChannelResult.TimeColumns, left.TimeS.Length);
        Assert.InRange(status.ElapsedS, 5.9, 6.5);
    }

    [Fact]
    public async Task APlayedToneInLoopback_ReadsTheAnalyzersOwnResidual()
    {
        var harness = await CreateAsync(SimulatedExternalSourceModel.None);
        var status = await RunAsync(harness, Request(WowFlutterSource.PlayTone, readRight: true));

        foreach (var channel in new[] { status.Left!, status.Right! })
        {
            Assert.Equal(0.0, channel.Readings.SpeedErrorPercent!.Value, 0.0005);
            Assert.InRange(channel.Readings.Weighted2SigmaPercent!.Value, 0.0, 0.002);
            Assert.InRange(channel.Readings.UnweightedPeakPercent!.Value, 0.0, 0.005);
        }

        Assert.Equal(-10.0, status.GeneratorAmpDbv, 6);
    }

    [Fact]
    public async Task AStopPartWay_KeepsAndAnalysesWhatWasCaptured()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(durationS: 0.0), CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(30);
        while (harness.Runner.Status.ElapsedS < 4.5 || harness.Runner.Status.Phase != FrequencyResponsePhase.Sweeping)
        {
            Assert.True(DateTime.UtcNow < deadline, "The run never got going.");
            await Task.Delay(50);
        }

        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.False(harness.Engine.Armed);
        Assert.Equal(0.300, status.Left!.Readings.SpeedErrorPercent!.Value, 0.02);
        Assert.NotNull(harness.Runner.RunRecord);
    }

    [Fact]
    public async Task TheStatus_SerializesWithNothingMeasured_AndAfterARun()
    {
        var harness = await CreateAsync();
        string idle = JsonSerializer.Serialize(harness.Runner.Read(), Tonebench.App.Json.AppJsonContext.Default.WowFlutterPollResponse);
        Assert.Contains("\"Left\":null", idle, StringComparison.OrdinalIgnoreCase);

        await RunAsync(harness, Request(readRight: true));

        // Through the app's own context: a NaN would end the body part way through the columns.
        string done = JsonSerializer.Serialize(harness.Runner.Read(), Tonebench.App.Json.AppJsonContext.Default.WowFlutterPollResponse);
        Assert.DoesNotContain("NaN", done);
        Assert.Contains("\"Weighted2SigmaPercent\"", done, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void TheStartRequest_MapsEveryField()
    {
        var wire = new WowFlutterStartRequest(3000.0, "PlayTone", 5.0, "MilliVolt", false, true, 45.0, 96_000.0);
        Assert.True(wire.TryToMeasurement(out var request, out _));
        Assert.Equal(new WowFlutterRequest(3000.0, WowFlutterSource.PlayTone, 5.0, ThdSweepLevelUnit.MilliVolt, false, true, 45.0, 96_000.0), request);

        // A parameter added to either record and not the other fails here rather than defaulting.
        Assert.Equal(
            typeof(WowFlutterRequest).GetConstructors().Single().GetParameters().Length,
            typeof(WowFlutterStartRequest).GetConstructors().Single().GetParameters().Length);
    }

    [Theory]
    [InlineData(3.0)]
    [InlineData(700.0)]
    public void ADurationOutsideTheStandardsOrTheCap_IsRefused(double durationS)
    {
        Assert.Throws<ArgumentOutOfRangeException>(Request(durationS: durationS).Validate);
    }

    [Fact]
    public void ACarrierTooCloseToNyquist_IsRefused()
    {
        var request = Request(carrierHz: 9000.0) with { SampleRateHz = 16_000.0 };
        Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
    }

    [Fact]
    public void AToneAtTheOtherStandardsFrequency_IsNamedInTheWarning()
    {
        // A 3000 Hz record read against 3150: a steady -4.76 % on every sample.
        var deviation = Enumerable.Repeat((float)(3000.0 / 3150.0 - 1.0), 1500 * 8).ToArray();
        var channel = WowFlutterRunner.Analyse(deviation, 1500.0, 3150.0, 0.1);

        string? note = WowFlutterRunner.Notes(Request(), channel, null);

        Assert.NotNull(note);
        Assert.Contains("3000 Hz test record", note);
    }

    [Fact]
    public async Task ARun_IsParkedWithItsMeasurement_AndForgottenWithIt()
    {
        var harness = await CreateAsync();
        harness.Runner.SwitchOwner("p:1");
        var live = await RunAsync(harness, Request());

        var away = harness.Runner.SwitchOwner("p:2");
        Assert.Null(away.Left);

        var back = harness.Runner.SwitchOwner("p:1");
        Assert.Equal(live.Left!.Readings, back.Left!.Readings);

        harness.Runner.ForgetOwner("p:1");
        Assert.Null(harness.Runner.Status.Left);
    }

    [Fact]
    public async Task ASavedRun_ReadsBackTheSameFigures_AndExportsOneRowPerSample()
    {
        var harness = await CreateAsync();
        var live = await RunAsync(harness, Request(readRight: true));

        string path = Path.Combine(Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        try
        {
            var factory = new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = path });
            await using (var connection = await factory.OpenAsync(CancellationToken.None))
                await new MigrationRunner().RunAsync(connection, CancellationToken.None);

            var projects = new ProjectRepository(factory);
            var measurements = new MeasurementRepository(factory);
            var jsonOptions = new JsonOptions();
            jsonOptions.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
            var session = harness.Session;
            var pipeline = harness.Pipeline;
            var saveService = new MeasurementSaveService(
                session, pipeline,
                new ThdSweepRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ThdSweepRunner>.Instance),
                new ImdSweepRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImdSweepRunner>.Instance),
                new FrequencyResponseRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<FrequencyResponseRunner>.Instance),
                new SteppedResponseRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<SteppedResponseRunner>.Instance),
                new CrosstalkRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<CrosstalkRunner>.Instance),
                new OutputImpedanceRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<OutputImpedanceRunner>.Instance),
                new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance),
                new ImpedanceRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImpedanceRunner>.Instance),
                projects, measurements, Microsoft.Extensions.Options.Options.Create(jsonOptions),
                wowFlutterRunner: harness.Runner);

            long projectId = await projects.CreateProjectAsync("deck", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(
                projectId, MeasurementSaveService.WowFlutterKind, "cassette", null,
                saveService.DefaultWowFlutterParametersJson(), CancellationToken.None);

            long resultId = await saveService.SaveWowFlutterAsync(typeId, "side A", null, null, CancellationToken.None);
            var stored = await WowFlutterEndpoints.ReadStoredAsync(resultId, measurements, jsonOptions.SerializerOptions, CancellationToken.None);

            // The deviation was stored as it was captured (float32), so the stored analysis is the
            // live one exactly.
            Assert.NotNull(stored);
            Assert.Equal(live.Left!.Readings, stored.Left!.Readings);
            Assert.Equal(live.Right!.Readings, stored.Right!.Readings);
            Assert.Equal(live.Left.CarrierLevelDbv!.Value, stored.Left.CarrierLevelDbv!.Value, 6);
            Assert.Equal(3150.0, stored.CarrierHz);

            var detail = await measurements.GetResultAsync(resultId, CancellationToken.None);
            var loaded = await WowFlutterEndpoints.LoadAsync(resultId, measurements, jsonOptions.SerializerOptions, CancellationToken.None);
            string csv = CsvExporter.ExportWowFlutter(detail!, loaded!.Value.Pcm, 3150.0, WowFlutterEndpoints.ChannelNames(loaded.Value.Parameters, 2));
            var rows = csv.Split('\n').Where(l => l.Length > 0 && !l.StartsWith('#')).ToList();
            Assert.Equal("time_s,left_deviation_percent,left_weighted_percent,left_valid,right_deviation_percent,right_weighted_percent,right_valid", rows[0]);
            Assert.Equal(loaded.Value.Pcm.Channels[0].Length, rows.Count - 1);
            Assert.Contains("# left_speed_error_percent", csv);
            Assert.Equal(MeasurementsEndpoints.CsvExportShape.WowFlutter, MeasurementsEndpoints.ExportShapeFor(MeasurementSaveService.WowFlutterKind));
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
