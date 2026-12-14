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
/// The CMRR runner end to end against the simulator, whose common-mode model is the oracle: the
/// differential pass runs through a straight wire, the DUT is switched to
/// <see cref="SimulatedDutModel.BalancedInputCommonMode"/> in the pause -- as the cables would be
/// moved -- and the CMRR read is then <c>-20 log10</c> of that model's own section.
/// </summary>
public class CmrrRunnerTests
{
    private const double SampleRateHz = 48_000.0;

    private static CmrrRequest Request(bool measureRight = false) =>
        new(StartFreqHz: 200.0, EndFreqHz: 20_000.0, StepsPerOctave: 1,
            DifferentialLevelValue: -20.0, DifferentialLevelUnit: ThdSweepLevelUnit.Dbv,
            CommonModeLevelValue: 0.0, CommonModeLevelUnit: ThdSweepLevelUnit.Dbv,
            MeasureLeft: true, MeasureRight: measureRight, FftSize: 4096, AverageCount: 1, SampleRateHz: SampleRateHz,
            AdaptiveResolution: false);

    private sealed record Harness(CmrrRunner Runner, DeviceSessionService Session, SimulatedDevice Device, SpectrumPipeline Pipeline);

    private static async Task<Harness> CreateAsync(double? noiseDensityDbv = null)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            Dut = SimulatedDutModel.StraightWire,
            HarmonicsEnabled = false,
            NoiseEnabled = noiseDensityDbv is not null,
            NoiseDensityDbvPerRootHz = noiseDensityDbv ?? -150.0,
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

        return new Harness(new CmrrRunner(session, pipeline, NullLogger<CmrrRunner>.Instance), session, device, pipeline);
    }

    private static async Task<CmrrStatus> WaitUntilAsync(CmrrRunner runner, Func<CmrrStatus, bool> done, int timeoutSeconds = 60)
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

    private static Task<CmrrStatus> WaitingAsync(CmrrRunner runner) =>
        WaitUntilAsync(runner, s => s.Phase == FrequencyResponsePhase.WaitingForLoadChange);

    private static Task<CmrrStatus> EndAsync(CmrrRunner runner) =>
        WaitUntilAsync(runner, s => !s.Running && s.Phase != FrequencyResponsePhase.Idle);

    /// <summary>The run, with the DUT "re-cabled" in the pause unless told not to.</summary>
    private static async Task<CmrrStatus> RunAsync(Harness harness, CmrrRequest request, bool recable = true)
    {
        await harness.Runner.StartAsync(request, CancellationToken.None);
        await WaitingAsync(harness.Runner);
        if (recable)
            harness.Device.SignalProfile = harness.Device.SignalProfile with { Dut = SimulatedDutModel.BalancedInputCommonMode };
        harness.Runner.Continue();
        return await EndAsync(harness.Runner);
    }

    private static double Cmrr(CmrrChannel channel, int i) => channel.DifferentialGainDb[i]!.Value - channel.CommonModeGainDb[i]!.Value;

    [Fact]
    public async Task AgainstTheSimulatorsCommonModeModel_EveryPointReadsItsRejection()
    {
        var harness = await CreateAsync();
        await harness.Runner.StartAsync(Request(), CancellationToken.None);

        var waiting = await WaitingAsync(harness.Runner);
        Assert.True(waiting.Running);
        Assert.Equal(CmrrStage.CommonMode, waiting.Stage);
        Assert.Equal(waiting.PointCount / 2, waiting.PointsMeasured);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Left.Enabled);

        // The differential pass through a wire: 0 dB at every point, and no common mode yet.
        Assert.All(waiting.Curves!.Left!.DifferentialGainDb, g => Assert.InRange(g!.Value, -0.05, 0.05));
        Assert.All(waiting.Curves.Left.CommonModeGainDb, g => Assert.Null(g));
        Assert.Null(harness.Runner.RunRecord);

        harness.Device.SignalProfile = harness.Device.SignalProfile with { Dut = SimulatedDutModel.BalancedInputCommonMode };
        harness.Runner.Continue();
        var status = await EndAsync(harness.Runner);

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.Equal(status.PointCount, status.PointsMeasured);
        Assert.False(status.OutputBalanced);
        Assert.Equal(0.0, status.CommonModeDriveDbv, 9);

        var left = status.Curves!.Left!;
        for (int i = 0; i < status.Curves.FreqHz.Count; i++)
        {
            double expected = -20.0 * Math.Log10(SimulatedDutModelExtensions.CommonModeGain(status.Curves.FreqHz[i], SampleRateHz));
            Assert.InRange(Cmrr(left, i), expected - 0.1, expected + 0.1);
            Assert.False(left.Floored[i]);
        }

        // Each pass records the range it was read at. The simulator has one, so the two agree here; on
        // a QA403 the common-mode pass probes its own from the widest rung.
        Assert.NotNull(status.DifferentialInputRangeDbv);
        Assert.NotNull(status.CommonModeInputRangeDbv);
        Assert.Null(status.Warning);
        Assert.NotNull(harness.Runner.RunRecord);
    }

    [Fact]
    public async Task AReadingAtItsOwnFloor_IsALowerBound_AndTheRunSaysSo()
    {
        // At -80 dBV/sqrt(Hz) a bin holds about -68 dBV of noise: the common-mode tone at 200 Hz
        // (-70 dBV) is under it, the one at 12.8 kHz (about -48 dBV) is well above it.
        var harness = await CreateAsync(noiseDensityDbv: -80.0);
        var status = await RunAsync(harness, Request());

        var left = status.Curves!.Left!;
        int low = 0;
        int high = status.Curves.FreqHz.Count - 1;
        Assert.True(left.Floored[low]);
        Assert.False(left.Floored[high]);
        Assert.Contains("at least what is shown", status.Warning);
    }

    [Fact]
    public async Task ARunNotRecabled_ReadsAboutZero_AndAsksWhetherTheCableWasMoved()
    {
        var harness = await CreateAsync();
        var status = await RunAsync(harness, Request(), recable: false);

        var left = status.Curves!.Left!;
        for (int i = 0; i < status.Curves.FreqHz.Count; i++)
            Assert.InRange(Cmrr(left, i), -0.1, 0.1);
        Assert.Contains("tied together before Continue", status.Warning);
    }

    /// <summary>
    /// A balanced output puts half the level on OUT+, so the tied pair is driven 6.02 dB lower and the
    /// common-mode gain is read against that. The simulator delivers the same signal to the input
    /// either way -- it models the differential cabling -- so the gain it reads moves by exactly that.
    /// </summary>
    [Fact]
    public async Task ABalancedOutput_DrivesTheTiedPair602DbLower_AndTheGainIsReadAgainstThat()
    {
        var unbalanced = await RunAsync(await CreateAsync(), Request());

        var harness = await CreateAsync();
        Assert.True(await harness.Session.SetOutputBalancedAsync(true, CancellationToken.None));
        var balanced = await RunAsync(harness, Request());

        Assert.True(balanced.OutputBalanced);
        Assert.Equal(-OutputConnection.BalancedGainDb, balanced.CommonModeDriveDbv, 9);
        for (int i = 0; i < balanced.Curves!.FreqHz.Count; i++)
        {
            double shift = balanced.Curves.Left!.CommonModeGainDb[i]!.Value - unbalanced.Curves!.Left!.CommonModeGainDb[i]!.Value;
            Assert.InRange(shift, OutputConnection.BalancedGainDb - 0.05, OutputConnection.BalancedGainDb + 0.05);
        }
    }

    [Fact]
    public async Task ACancelWhileWaiting_EndsTheRun_KeepsTheDifferentialPass_AndLeavesStepDownOn()
    {
        var harness = await CreateAsync();
        bool? stepDownBefore = harness.Session.AutoRangeStepDownEnabled;
        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await WaitingAsync(harness.Runner);

        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(FrequencyResponsePhase.Cancelled, status.Phase);
        Assert.False(status.Running);
        Assert.All(status.Curves!.Left!.DifferentialGainDb, g => Assert.NotNull(g));
        Assert.Null(harness.Runner.RunRecord);
        Assert.Equal(stepDownBefore, harness.Session.AutoRangeStepDownEnabled);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Left.Enabled);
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
        string idle = JsonSerializer.Serialize(harness.Runner.Read(), Tonebench.App.Json.AppJsonContext.Default.CmrrPollResponse);
        Assert.Contains("\"Curves\":null", idle, StringComparison.OrdinalIgnoreCase);

        await RunAsync(harness, Request(measureRight: true));

        // Through the app's own context: a NaN would end the body part way through the curves.
        string done = JsonSerializer.Serialize(harness.Runner.Read(), Tonebench.App.Json.AppJsonContext.Default.CmrrPollResponse);
        Assert.DoesNotContain("NaN", done);
        Assert.Contains("\"CommonModeGainDb\"", done, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void TheStartRequest_MapsEveryField()
    {
        var wire = new CmrrStartRequest(30.0, 18_000.0, 6, 5.0, "MilliVolt", 0.5, "Volt", false, true, 8192, 2, 96_000.0, false);
        Assert.True(wire.TryToMeasurement(out var request, out _));
        Assert.Equal(
            new CmrrRequest(30.0, 18_000.0, 6, 5.0, ThdSweepLevelUnit.MilliVolt, 0.5, ThdSweepLevelUnit.Volt, false, true, 8192, 2, 96_000.0, false),
            request);

        // A parameter added to either record and not the other fails here rather than defaulting.
        Assert.Equal(
            typeof(CmrrRequest).GetConstructors().Single().GetParameters().Length,
            typeof(CmrrStartRequest).GetConstructors().Single().GetParameters().Length);
    }

    [Theory]
    [InlineData(ThdSweepLevelUnit.Watt)]
    [InlineData(ThdSweepLevelUnit.MilliWatt)]
    public void ALevelInWatts_IsRefused(ThdSweepLevelUnit unit)
    {
        var request = Request() with { CommonModeLevelValue = 1.0, CommonModeLevelUnit = unit, AvailableSampleRatesHz = [SampleRateHz] };
        var ex = Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
        Assert.Contains("common-mode level", ex.Message);
    }

    [Fact]
    public void TheMedian_IsOfThePointsWithBothGains()
    {
        Assert.Equal(60.0, CmrrRunner.MedianCmrrDb([0.0, 0.0, 0.0, null], [-50.0, -60.0, -70.0, -80.0]));
        Assert.Null(CmrrRunner.MedianCmrrDb([0.0], [null]));
    }

    [Fact]
    public async Task ARun_IsParkedWithItsMeasurement_AndForgottenWithIt()
    {
        var harness = await CreateAsync();
        harness.Runner.SwitchOwner("p@1:1");
        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await WaitingAsync(harness.Runner);

        // Refused while waiting: the run cannot be parked out from under its own Continue.
        harness.Runner.SwitchOwner("p@1:2");
        Assert.Equal("p@1:1", harness.Runner.Owner);

        harness.Device.SignalProfile = harness.Device.SignalProfile with { Dut = SimulatedDutModel.BalancedInputCommonMode };
        harness.Runner.Continue();
        var done = await EndAsync(harness.Runner);

        Assert.Null(harness.Runner.SwitchOwner("p@1:2").Curves);
        var back = harness.Runner.SwitchOwner("p@1:1");
        Assert.Equal(done.Curves!.Left!.CommonModeGainDb, back.Curves!.Left!.CommonModeGainDb);

        harness.Runner.SwitchOwner("p@1:2");
        harness.Runner.ForgetOwner("p@1:1");
        Assert.Null(harness.Runner.SwitchOwner("p@1:1").Curves);
    }

    [Fact]
    public async Task ASavedRun_ReadsBackItsCurves_AndExportsOneRowPerPoint()
    {
        var harness = await CreateAsync(noiseDensityDbv: -80.0);
        var live = await RunAsync(harness, Request());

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
                cmrrRunner: harness.Runner);

            long projectId = await projects.CreateProjectAsync("cmrr", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(
                projectId, MeasurementSaveService.CmrrKind, "line input", null,
                saveService.DefaultCmrrParametersJson(), CancellationToken.None);

            long resultId = await saveService.SaveCmrrAsync(typeId, "pre", null, null, CancellationToken.None);
            var stored = await CmrrEndpoints.ReadStoredAsync(resultId, measurements, jsonOptions.SerializerOptions, CancellationToken.None);

            Assert.NotNull(stored);
            Assert.Equal(live.CommonModeDriveDbv, stored.CommonModeDriveDbv, 9);
            Assert.Null(stored.Curves.Right);
            Assert.Equal(live.Curves!.Left!.Floored, stored.Curves.Left!.Floored);
            Assert.Equal(live.Warning, stored.Warning);

            // Stored as f32: the same gains to a few millionths of a dB.
            foreach (var (a, b) in live.Curves.Left.CommonModeGainDb.Zip(stored.Curves.Left.CommonModeGainDb))
                Assert.Equal(a!.Value, b!.Value, 1e-4);

            var detail = await measurements.GetResultAsync(resultId, CancellationToken.None);
            string csv = CsvExporter.ExportCmrr(detail!, stored.Curves);
            var rows = csv.Split('\n').Where(l => l.Length > 0 && !l.StartsWith('#')).ToList();
            Assert.Equal("freq_hz,left_differential_gain_db,left_common_mode_gain_db,left_cmrr_db,left_cmrr_lower_bound", rows[0]);
            Assert.Equal(stored.Curves.FreqHz.Count, rows.Count - 1);
            Assert.EndsWith(",1", rows[1]);
            Assert.Equal(MeasurementsEndpoints.CsvExportShape.Cmrr, MeasurementsEndpoints.ExportShapeFor(MeasurementSaveService.CmrrKind));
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
