using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The input-noise runner end to end against the simulator, whose noise is the oracle: it is white
/// at a known density and added <i>after</i> the DUT, shared by both inputs. So the right input -- a
/// straight wire -- reads that density as its input-referred noise, and the left, behind the RIAA
/// stage, reads it divided by the stage's own gain, measured in the same run.
/// </summary>
public class InputNoiseRunnerTests
{
    private const double DensityDbv = -130.0;

    private static InputNoiseRequest Request(bool floor = false, double bandLowHz = 200.0) =>
        new(StartFreqHz: 200.0, EndFreqHz: 20_000.0, StepsPerOctave: 1, LevelValue: -26.0, LevelUnit: ThdSweepLevelUnit.Dbv,
            MeasureLeft: true, MeasureRight: true, FftSize: 4096, AverageCount: 1, SampleRateHz: 48_000.0, AdaptiveResolution: false,
            NoiseFftSize: 8192, NoiseAverageCount: 8, BandLowHz: bandLowHz, BandHighHz: 20_000.0, ExcludeMains: false,
            NominalInputMv: 5.0, MeasureAnalyzerFloor: floor);

    private sealed record Harness(InputNoiseRunner Runner, DeviceSessionService Session, SpectrumPipeline Pipeline);

    private static async Task<Harness> CreateAsync(SimulatedDutModel dut = SimulatedDutModel.PhonoRiaa)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            Dut = dut,
            HarmonicsEnabled = false,
            NoiseEnabled = true,
            NoiseDensityDbvPerRootHz = DensityDbv,
            PinkNoiseEnabled = false,
            HumEnabled = false,
        };

        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        return new Harness(
            new InputNoiseRunner(session, pipeline, new MainsFrequencySetting(), NullLogger<InputNoiseRunner>.Instance), session, pipeline);
    }

    private static async Task<InputNoiseStatus> WaitUntilAsync(InputNoiseRunner runner, Func<InputNoiseStatus, bool> done, int timeoutSeconds = 60)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (true)
        {
            var status = runner.Status;
            if (done(status))
                return status;
            if (status.Phase is FrequencyResponsePhase.Failed)
                throw new InvalidOperationException($"The run failed: {status.Error ?? "(no message)"}");
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"Not there within {timeoutSeconds} s; phase {status.Phase}, stage {status.Stage}.");

            await Task.Delay(25);
        }
    }

    private static Task<InputNoiseStatus> WaitingForAsync(InputNoiseRunner runner, InputNoiseStage stage) =>
        WaitUntilAsync(runner, s => s.Phase == FrequencyResponsePhase.WaitingForLoadChange && s.Stage == stage);

    private static Task<InputNoiseStatus> EndAsync(InputNoiseRunner runner) =>
        WaitUntilAsync(runner, s => !s.Running && s.Phase != FrequencyResponsePhase.Idle);

    [Fact]
    public async Task AgainstTheSimulatorsRiaaStage_TheNoiseIsReferredThroughTheGainMeasuredInTheSameRun()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(), CancellationToken.None);

        var waiting = await WaitingForAsync(harness.Runner, InputNoiseStage.Noise);
        Assert.True(waiting.Running);
        Assert.Equal(waiting.PointCount, waiting.PointsMeasured);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Left.Enabled);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Right.Enabled);

        // The right input is a wire: every gain point is 0 dB. The left is the RIAA stage, 0 dB at 1 kHz.
        Assert.All(waiting.Curves!.Right!.GainDb, g => Assert.InRange(g!.Value, -0.1, 0.1));
        double leftAt1k = InputReferredNoise.GainDbAt(
            waiting.Curves.Left!.GainFreqHz, [.. waiting.Curves.Left.GainDb.Select(g => g!.Value)], 1000.0)!.Value;
        Assert.InRange(leftAt1k, -0.3, 0.3);

        harness.Runner.Continue();
        var status = await EndAsync(harness.Runner);

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        var right = status.Curves!.Right!;
        var left = status.Curves.Left!;

        // The output density is the knob's wherever there are enough bins to average -- the noise is
        // added after the DUT -- on both inputs.
        var columns = status.Curves.ColumnHz;
        for (int c = 0; c < columns.Count; c++)
        {
            if (columns[c] < 2000.0)
                continue;
            Assert.InRange(right.OutputDbv[c]!.Value, DensityDbv - 1.0, DensityDbv + 1.0);
            Assert.InRange(left.OutputDbv[c]!.Value, DensityDbv - 1.0, DensityDbv + 1.0);

            // And the left referred to its input is that over the stage's gain at the column.
            double gain = InputReferredNoise.GainDbAt(left.GainFreqHz, [.. left.GainDb.Select(g => g!.Value)], columns[c])!.Value;
            Assert.Equal(left.OutputDbv[c]!.Value - gain, left.InputDbv[c]!.Value, 6);
        }

        // Integrated, flat over the band: the right input's EIN is the knob's density over 19.8 kHz.
        double expectedFlat = DensityDbv + (10.0 * Math.Log10(20_000.0 - 200.0));
        Assert.InRange(right.Readings!.EinDbv!.Value, expectedFlat - 0.3, expectedFlat + 0.3);
        Assert.Equal(right.Readings.OutputNoiseDbv!.Value, right.Readings.EinDbv.Value, 0.05);

        // The RIAA stage cuts the top of the band 20 dB, so referred to its input the left's noise
        // is louder than the right's -- where through the 1 kHz gain alone it is the same.
        Assert.True(left.Readings!.EinDbv > right.Readings.EinDbv + 5.0, $"{left.Readings.EinDbv} vs {right.Readings.EinDbv}");
        Assert.InRange(left.Readings.ReferredThrough1kDbv!.Value - right.Readings.ReferredThrough1kDbv!.Value, -0.5, 0.5);

        // S/N re 5 mV, and the equivalent noise resistance of the density at 1 kHz.
        Assert.Equal((20.0 * Math.Log10(0.005)) - right.Readings.ReferredThrough1kDbv.Value, right.Readings.SnrDb!.Value, 9);
        double rOhms = Math.Pow(10.0, DensityDbv / 10.0) / (4.0 * InputReferredNoise.BoltzmannJPerK * InputReferredNoise.ReferenceTemperatureK);
        Assert.InRange(right.Readings.NoiseResistanceOhms!.Value / rOhms, 0.7, 1.4);

        Assert.Null(right.Readings.ColumnsNearFloor);
        Assert.False(status.FloorMeasured);
        Assert.NotNull(status.NoiseInputRangeDbv);
    }

    [Fact]
    public async Task WithTheFloorPass_ItWaitsTwice_AndCountsTheColumnsTheFloorReaches()
    {
        var harness = await CreateAsync(SimulatedDutModel.StraightWire);
        await harness.Runner.StartAsync(Request(floor: true), CancellationToken.None);

        await WaitingForAsync(harness.Runner, InputNoiseStage.Noise);
        harness.Runner.Continue();
        await WaitingForAsync(harness.Runner, InputNoiseStage.Floor);

        // The simulator cannot take the DUT away: the "floor" is the same noise again, so every column
        // sits on it and the run says the figures are upper bounds.
        harness.Runner.Continue();
        var status = await EndAsync(harness.Runner);

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.True(status.FloorMeasured);
        Assert.Equal(status.Curves!.ColumnHz.Count, status.Curves.Right!.FloorDbv.Count);
        Assert.Equal(status.Curves.ColumnHz.Count, status.Curves.Right.Readings!.ColumnsNearFloor);
        Assert.Contains("analyzer's own floor", status.Warning);
    }

    [Fact]
    public async Task ACancelWhileWaiting_EndsTheRun_KeepsTheGainPoints_AndLeavesStepDownOn()
    {
        var harness = await CreateAsync();
        bool? stepDownBefore = harness.Session.AutoRangeStepDownEnabled;
        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await WaitingForAsync(harness.Runner, InputNoiseStage.Noise);

        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(FrequencyResponsePhase.Cancelled, status.Phase);
        Assert.False(status.Running);
        Assert.Equal(status.PointCount, status.Curves!.Left!.GainDb.Count);
        Assert.Null(harness.Runner.RunRecord);
        Assert.Equal(stepDownBefore, harness.Session.AutoRangeStepDownEnabled);
        Assert.Throws<InvalidOperationException>(harness.Runner.Continue);
    }

    [Fact]
    public async Task Continue_WithNothingWaiting_IsRefused()
    {
        var harness = await CreateAsync();
        Assert.Throws<InvalidOperationException>(harness.Runner.Continue);
    }

    [Fact]
    public async Task TheStatus_SerializesWithNothingMeasured_AndAfterARun()
    {
        var harness = await CreateAsync();
        string idle = JsonSerializer.Serialize(harness.Runner.Read(), Tonebench.App.Json.AppJsonContext.Default.InputNoisePollResponse);
        Assert.Contains("\"Curves\":null", idle, StringComparison.OrdinalIgnoreCase);

        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await WaitingForAsync(harness.Runner, InputNoiseStage.Noise);
        harness.Runner.Continue();
        await EndAsync(harness.Runner);

        // Through the app's own context, which is what the endpoint answers with: a NaN would end the
        // body part way through the curves.
        string done = JsonSerializer.Serialize(harness.Runner.Read(), Tonebench.App.Json.AppJsonContext.Default.InputNoisePollResponse);
        Assert.DoesNotContain("NaN", done);
        Assert.Contains("\"EinDbv\"", done, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void TheStartRequest_MapsEveryField()
    {
        var wire = new InputNoiseStartRequest(
            30.0, 18_000.0, 6, 5.0, "MilliVolt", false, true, 8192, 2, 96_000.0, false, 131_072, 16, 40.0, 16_000.0, true, 0.5, true);
        Assert.True(wire.TryToMeasurement(out var request, out _));
        Assert.Equal(
            new InputNoiseRequest(
                30.0, 18_000.0, 6, 5.0, ThdSweepLevelUnit.MilliVolt, false, true, 8192, 2, 96_000.0, false, 131_072, 16, 40.0, 16_000.0, true, 0.5, true),
            request);

        // A parameter added to either record and not the other fails here rather than defaulting.
        Assert.Equal(
            typeof(InputNoiseRequest).GetConstructors().Single().GetParameters().Length,
            typeof(InputNoiseStartRequest).GetConstructors().Single().GetParameters().Length);
    }

    [Fact]
    public void ABandOutsideTheGainPass_IsRefused()
    {
        var request = Request(bandLowHz: 100.0) with { AvailableSampleRatesHz = [48_000.0] };
        var ex = Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
        Assert.Contains("inside the gain pass", ex.Message);
    }

    [Fact]
    public async Task ARun_IsParkedWithItsMeasurement_AndForgottenWithIt()
    {
        var harness = await CreateAsync(SimulatedDutModel.StraightWire);
        harness.Runner.SwitchOwner("p@1:1");
        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await WaitingForAsync(harness.Runner, InputNoiseStage.Noise);

        // Refused while waiting: the run cannot be parked out from under its own Continue.
        harness.Runner.SwitchOwner("p@1:2");
        Assert.Equal("p@1:1", harness.Runner.Owner);

        harness.Runner.Continue();
        var done = await EndAsync(harness.Runner);

        Assert.Null(harness.Runner.SwitchOwner("p@1:2").Curves);
        var back = harness.Runner.SwitchOwner("p@1:1");
        Assert.Equal(done.Curves!.Right!.Readings!.EinDbv, back.Curves!.Right!.Readings!.EinDbv);

        harness.Runner.SwitchOwner("p@1:2");
        harness.Runner.ForgetOwner("p@1:1");
        Assert.Null(harness.Runner.SwitchOwner("p@1:1").Curves);
    }

    [Fact]
    public async Task ASavedRun_ReadsBackItsCurvesAndReadings_AndExportsOneRowPerColumn()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await WaitingForAsync(harness.Runner, InputNoiseStage.Noise);
        harness.Runner.Continue();
        var live = await EndAsync(harness.Runner);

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
                inputNoiseRunner: harness.Runner);

            long projectId = await projects.CreateProjectAsync("noise", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(
                projectId, MeasurementSaveService.InputNoiseKind, "phono", null,
                saveService.DefaultInputNoiseParametersJson(), CancellationToken.None);

            long resultId = await saveService.SaveInputNoiseAsync(typeId, "riaa", null, null, CancellationToken.None);
            var stored = await InputNoiseEndpoints.ReadStoredAsync(resultId, measurements, jsonOptions.SerializerOptions, CancellationToken.None);

            Assert.NotNull(stored);
            Assert.Equal(live.Curves!.ColumnHz.Count, stored.Curves.ColumnHz.Count);
            Assert.Equal(live.Curves.Left!.Readings, stored.Curves.Left!.Readings);
            Assert.Equal(live.Curves.Right!.Readings, stored.Curves.Right!.Readings);

            // Stored as f32: the same curve to a few millionths of a dB.
            foreach (var (a, b) in live.Curves.Left.InputDbv.Zip(stored.Curves.Left.InputDbv))
                Assert.Equal(a!.Value, b!.Value, 1e-4);
            Assert.Equal(live.Curves.Left.GainDb.Count, stored.Curves.Left.GainDb.Count);

            var detail = await measurements.GetResultAsync(resultId, CancellationToken.None);
            string csv = CsvExporter.ExportInputNoise(detail!, stored.Curves);
            var rows = csv.Split('\n').Where(l => l.Length > 0 && !l.StartsWith('#')).ToList();
            Assert.Equal(
                "freq_hz,left_gain_db,left_output_dbv_per_root_hz,left_input_dbv_per_root_hz,"
                    + "right_gain_db,right_output_dbv_per_root_hz,right_input_dbv_per_root_hz",
                rows[0]);
            Assert.Equal(stored.Curves.ColumnHz.Count, rows.Count - 1);
            Assert.Equal(MeasurementsEndpoints.CsvExportShape.InputNoise, MeasurementsEndpoints.ExportShapeFor(MeasurementSaveService.InputNoiseKind));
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
