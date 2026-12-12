using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The potentiometer-tracking runner against a pot the test turns (<see cref="PotDevice"/>) and,
/// end to end, against the simulator's own (<see cref="SimulatedPotentiometer"/>), whose law is the
/// oracle.
/// </summary>
public class PotTrackingRunnerTests
{
    private static PotTrackingRequest Request(
        PotTrackingReferenceMode mode = PotTrackingReferenceMode.AtStart,
        PotTrackingStoredReference? stored = null,
        double levelDbv = -20.0,
        int fftSize = 4096,
        double floorMarginDb = 30.0) =>
        new(1000.0, levelDbv, ThdSweepLevelUnit.Dbv, fftSize, 48_000.0, mode, stored, floorMarginDb,
            BinWidthDb: 0.5, ToleranceDb: 1.0, ToleranceDownToDb: -60.0);

    private sealed record Harness(PotTrackingRunner Runner, DeviceSessionService Session, SpectrumPipeline Pipeline);

    private static SimulatedDevice Simulator(bool noise = false)
    {
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            HarmonicsEnabled = false,
            NoiseEnabled = noise,
            HumEnabled = false,
        };

        return device;
    }

    private static async Task<Harness> CreateAsync(IAnalyzerDevice device)
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        return new Harness(new PotTrackingRunner(session, pipeline, NullLogger<PotTrackingRunner>.Instance), session, pipeline);
    }

    private static async Task<PotTrackingStatus> WaitUntilAsync(PotTrackingRunner runner, Func<PotTrackingStatus, bool> condition, int timeoutSeconds = 60)
    {
        var deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
        while (true)
        {
            var status = runner.Status;
            if (condition(status))
                return status;

            if (!status.Running && status.Phase != FrequencyResponsePhase.Idle)
                throw new InvalidOperationException($"The run ended in {status.Phase} before the condition held: {status.Error ?? "(no message)"}");

            if (DateTime.UtcNow > deadline)
                throw new TimeoutException($"The condition did not hold within {timeoutSeconds} s (phase {status.Phase}, {status.PointCount} points).");

            await Task.Delay(25);
        }
    }

    private static async Task<PotTrackingStatus> AwaitEndAsync(PotTrackingRunner runner, int timeoutSeconds = 60)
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

    private static Task<PotTrackingStatus> TrackingAsync(PotTrackingRunner runner, int points = 3) =>
        WaitUntilAsync(runner, s => s.Phase == FrequencyResponsePhase.Sweeping && s.PointCount >= points);

    private static PotTrackingBin BinAt(PotTrackingStatus status, double attenuationDb) =>
        status.Bins.Single(b => Math.Abs(b.AttenuationDb - attenuationDb) < 1e-9);

    private static JsonSerializerOptions SerializerOptions
    {
        get
        {
            var options = new JsonOptions();
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
            return options.SerializerOptions;
        }
    }

    [Fact]
    public async Task AConstantMismatch_IsRemovedByAReferenceTakenAtStart_AndTheErrorBelowIsLeftMinusRight()
    {
        // The right channel reads 0.3 dB hot at full volume -- the amplifier's or the analyzer's
        // doing, not the pot's -- and the reference taken at Run removes it.
        var pot = new PotDevice(Simulator()) { LeftDb = 0.0, RightDb = 0.3 };
        var harness = await CreateAsync(pot);

        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        var top = await TrackingAsync(harness.Runner);

        Assert.NotNull(top.Reference);
        Assert.Equal(0.0, top.Reference!.LeftGainDb, 0.02);
        Assert.Equal(0.3, top.Reference.RightGainDb, 0.02);

        // Turned down 20 dB, with the right gang falling 0.4 dB behind: left louder by 0.4, at an
        // attenuation of -20.2, which is the -20 bin.
        pot.LeftDb = -20.0;
        pot.RightDb = -20.0 + 0.3 - 0.4;
        await WaitUntilAsync(harness.Runner, s => s.Bins.Any(b => Math.Abs(b.AttenuationDb + 20.0) < 1e-9 && b.Count >= 10));

        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.Equal(0.0, BinAt(status, 0.0).MeanErrorDb, 0.02);
        Assert.Equal(0.4, BinAt(status, -20.0).MeanErrorDb, 0.05);
        Assert.Equal(-20.2, status.Live!.AttenuationDb!.Value, 0.05);
    }

    [Fact]
    public async Task WithNoReference_TheMismatchIsPartOfTheError()
    {
        var pot = new PotDevice(Simulator()) { LeftDb = 0.0, RightDb = 0.3 };
        var harness = await CreateAsync(pot);

        await harness.Runner.StartAsync(Request(PotTrackingReferenceMode.None), CancellationToken.None);
        await TrackingAsync(harness.Runner, points: 5);
        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(PotTrackingReferenceMode.None, status.Reference!.Mode);
        Assert.Equal(-20.0, status.Reference.LeftDbv, 9);
        Assert.Equal(-0.3, BinAt(status, 0.0).MeanErrorDb, 0.02);
    }

    [Fact]
    public async Task AStoredReference_IsReadAgainstTheGeneratorLevel_AndRemovesTheMismatchWithoutAMeasurement()
    {
        // The stored gains were captured at another generator level: they are the signal path's
        // gain, so they hold at this one.
        var pot = new PotDevice(Simulator()) { LeftDb = -10.0, RightDb = -10.0 + 0.3 };
        var harness = await CreateAsync(pot);

        await harness.Runner.StartAsync(
            Request(PotTrackingReferenceMode.Stored, new PotTrackingStoredReference(0.0, 0.3)), CancellationToken.None);
        await TrackingAsync(harness.Runner, points: 5);
        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(-19.7, status.Reference!.RightDbv, 9);
        Assert.Equal(0.0, BinAt(status, -10.0).MeanErrorDb, 0.02);
    }

    [Fact]
    public async Task CaptureReference_AnswersEachChannelsGain_AndMeasuresNoPoints()
    {
        var pot = new PotDevice(Simulator()) { LeftDb = -1.0, RightDb = -0.7 };
        var harness = await CreateAsync(pot);

        var stored = await harness.Runner.CaptureReferenceAsync(Request(), CancellationToken.None);

        Assert.Equal(-1.0, stored.LeftGainDb, 0.02);
        Assert.Equal(-0.7, stored.RightGainDb, 0.02);
        Assert.Equal(FrequencyResponsePhase.Finished, harness.Runner.Status.Phase);
        Assert.Equal(0, harness.Runner.Status.PointCount);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Left.Enabled);
    }

    [Fact]
    public async Task ADeadChannelAtRun_IsRefusedByName()
    {
        // Nothing at all on the right input -- a cable not plugged in on a sound card, or a channel
        // whose output stage has died.
        var pot = new PotDevice(Simulator(noise: true)) { LeftDb = 0.0, RightDb = double.NegativeInfinity };
        var harness = await CreateAsync(pot);

        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        var status = await AwaitEndAsync(harness.Runner);

        Assert.Equal(FrequencyResponsePhase.Failed, status.Phase);
        Assert.Contains("right input", status.Error);
        Assert.Equal(0, status.PointCount);
    }

    [Fact]
    public async Task RecordsUnderTheFloorMargin_AreCountedAndNeverOnTheCurve()
    {
        // 110 dB down from -20 dBV is -130 dBV, under 8 dB above the simulator's per-bin noise: what
        // noise reads like when it is taken for tracking error. The simulator's own pot, because it
        // adds its noise after the pot as an amplifier does -- a pot that scaled the noise too would
        // keep the signal-to-noise ratio of full volume however far down it went. Parked at the
        // bottom at once, and no reference to take there, so the run reads against the generator.
        var device = new SimulatedDevice(randomSeed: 1);
        device.SignalProfile = device.SignalProfile with
        {
            Dut = SimulatedDutModel.StereoPotentiometer,
            Potentiometer = new SimulatedPotentiometer
            {
                HoldTopSeconds = 0.0,
                RateDbPerSecond = 10_000.0,
                EndStopDb = -110.0,
                HoldBottomSeconds = 1_000.0,
            },
            HarmonicsEnabled = false,
            HumEnabled = false,
        };
        var harness = await CreateAsync(device);

        await harness.Runner.StartAsync(Request(PotTrackingReferenceMode.None), CancellationToken.None);
        var running = await TrackingAsync(harness.Runner, points: 5);

        Assert.Empty(running.Bins);
        Assert.Null(running.DeepestValidDb);
        Assert.Equal(0, running.ValidCount);
        Assert.True(running.InvalidCount >= 5);
        Assert.False(running.Live!.Valid);

        await harness.Runner.CancelAsync();

        // A stop with nothing valid to show is a cancel, not a finished measurement.
        Assert.Equal(FrequencyResponsePhase.Cancelled, harness.Runner.Status.Phase);
    }

    [Fact]
    public async Task TheRun_HoldsTheRangeWhileTracking_AndGivesItBackWithTheGeneratorOffWhenStopped()
    {
        var pot = new PotDevice(Simulator());
        var harness = await CreateAsync(pot);

        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        var tracking = await TrackingAsync(harness.Runner);

        Assert.False(harness.Session.AutoRangeStepDownEnabled);
        Assert.Equal(harness.Session.InputRangeDbv, tracking.InputRangeDbv);
        Assert.True(harness.Session.EffectiveGeneratorConfig.Left.Enabled);
        Assert.True(harness.Session.EffectiveGeneratorConfig.Right.Enabled);

        await harness.Runner.CancelAsync();

        Assert.True(harness.Session.AutoRangeStepDownEnabled);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Left.Enabled);
        Assert.False(harness.Session.EffectiveGeneratorConfig.Right.Enabled);
        Assert.False(harness.Session.Acquiring);
    }

    /// <summary>
    /// A NaN on a status record truncates the whole HTTP response part way through writing it, with
    /// a 200 already sent -- so absent is null, and a level of digital silence a number.
    /// </summary>
    [Fact]
    public void TheStatus_Serializes_WithNothingMeasured_AndWithAChannelOfDigitalSilence()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(Simulator(), pipeline, NullLogger<DeviceSessionService>.Instance);
        var runner = new PotTrackingRunner(session, pipeline, NullLogger<PotTrackingRunner>.Instance);

        string idle = JsonSerializer.Serialize(runner.Read(), SerializerOptions);
        Assert.Contains("\"bins\":[]", idle);

        var silent = new PotTrackingPoint(double.NegativeInfinity, -40.0, double.NegativeInfinity, -140.0);
        var reading = PotTracking.Read(silent, new PotTrackingReference(-20.0, -20.0));
        var live = PotTrackingRunner.LiveOf(new PotTrackingSample(1.5, silent), reading);

        string json = JsonSerializer.Serialize(live, SerializerOptions);
        Assert.Contains("\"leftAttenuationDb\":null", json);
        Assert.Contains("\"errorDb\":null", json);
        Assert.Equal(PotTrackingRunner.PotTrackingSilenceDbv, live.LeftDbv);
    }

    [Fact]
    public void TheStartRequest_CarriesEveryFieldIntoTheMeasurement()
    {
        var wire = new PotTrackingStartRequest(
            FrequencyHz: 1234.0, LevelValue: 0.25, LevelUnit: "Volt", FftSize: 16384, SampleRateHz: 96_000.0,
            ReferenceMode: "Stored", StoredReferenceLeftGainDb: -0.5, StoredReferenceRightGainDb: 0.25,
            FloorMarginDb: 24.0, BinWidthDb: 1.0, ToleranceDb: 2.0, ToleranceDownToDb: -50.0);

        Assert.True(wire.TryToMeasurement(out var measurement, out var error), error);
        Assert.Equal(
            new PotTrackingRequest(
                1234.0, 0.25, ThdSweepLevelUnit.Volt, 16384, 96_000.0, PotTrackingReferenceMode.Stored,
                new PotTrackingStoredReference(-0.5, 0.25), 24.0, 1.0, 2.0, -50.0),
            measurement);

        // A parameter added to either record without its line in ToMeasurement would be a silent
        // default -- the run measuring something the panel did not ask for.
        Assert.Equal(12, typeof(PotTrackingStartRequest).GetConstructors().Single().GetParameters().Length);
        Assert.Equal(11, typeof(PotTrackingRequest).GetConstructors().Single(c => c.GetParameters().Length > 1).GetParameters().Length);
    }

    [Theory]
    [InlineData("Furlong", null)]
    [InlineData(null, "Sideways")]
    public void AnUnknownReferenceModeOrUnit_IsRefused(string? unit, string? mode)
    {
        var wire = new PotTrackingStartRequest(LevelUnit: unit, ReferenceMode: mode);
        Assert.False(wire.TryToMeasurement(out _, out var error));
        Assert.NotNull(error);
    }

    [Theory]
    [InlineData(10.0, -20.0, 4096, 30.0)]    // a tone below 20 Hz
    [InlineData(1000.0, -80.0, 4096, 30.0)]  // a level below the floor of what can be followed
    [InlineData(1000.0, -20.0, 3000, 30.0)]  // not a power of two
    [InlineData(1000.0, -20.0, 4096, 2.0)]   // a margin that lets noise onto the curve
    public void AnUnmeasurableRequest_IsRefusedBeforeAnythingTouchesTheDevice(double freqHz, double levelDbv, int fftSize, double marginDb)
    {
        var request = Request(levelDbv: levelDbv, fftSize: fftSize, floorMarginDb: marginDb) with { FrequencyHz = freqHz };
        Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
    }

    [Fact]
    public void AStoredReferenceMode_WithNothingStored_IsRefusedByName()
    {
        var error = Assert.Throws<ArgumentOutOfRangeException>(Request(PotTrackingReferenceMode.Stored).Validate);
        Assert.Contains("Capture reference", error.Message);
    }

    [Fact]
    public void APowerUnit_IsRefused_ThereBeingNoLoadToBeOneInto()
    {
        var request = Request() with { LevelUnit = ThdSweepLevelUnit.Watt, LevelValue = 0.1 };
        Assert.Throws<ArgumentOutOfRangeException>(request.Validate);
    }

    [Fact]
    public async Task ARunSwitchedAway_IsParked_AndComesBackWithItsMeasurement()
    {
        var pot = new PotDevice(Simulator()) { LeftDb = 0.0, RightDb = 0.0 };
        var harness = await CreateAsync(pot);
        harness.Runner.SwitchOwner("project|1");

        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await TrackingAsync(harness.Runner, points: 3);
        await harness.Runner.CancelAsync();
        int points = harness.Runner.Status.PointCount;

        var away = harness.Runner.SwitchOwner("project|2");
        Assert.Equal(0, away.PointCount);
        Assert.Null(harness.Runner.RunRecord);

        var back = harness.Runner.SwitchOwner("project|1");
        Assert.Equal(points, back.PointCount);
        Assert.NotNull(harness.Runner.RunRecord);
    }

    [Fact]
    public async Task ASavedRun_ReadsBackAsTheSameCurve_AndExportsEveryRecord()
    {
        var pot = new PotDevice(Simulator()) { LeftDb = 0.0, RightDb = 0.3 };
        var harness = await CreateAsync(pot);

        await harness.Runner.StartAsync(Request(), CancellationToken.None);
        await TrackingAsync(harness.Runner, points: 3);
        pot.LeftDb = -30.0;
        pot.RightDb = -30.0 + 0.3 - 1.0;
        await WaitUntilAsync(harness.Runner, s => s.Bins.Any(b => b.AttenuationDb <= -30.0 && b.Count >= 5));
        await harness.Runner.CancelAsync();
        var live = harness.Runner.Status;

        string path = Path.Combine(Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        try
        {
            var factory = new Tonebench.Data.SqliteConnectionFactory(new Tonebench.Data.TonebenchDatabaseOptions { Path = path });
            await using (var connection = await factory.OpenAsync(CancellationToken.None))
                await new Tonebench.Data.MigrationRunner().RunAsync(connection, CancellationToken.None);

            var projects = new Tonebench.Data.ProjectRepository(factory);
            var measurements = new Tonebench.Data.MeasurementRepository(factory);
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
                potTrackingRunner: harness.Runner);

            long projectId = await projects.CreateProjectAsync("pot", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(
                projectId, MeasurementSaveService.PotTrackingKind, "pot", null,
                saveService.DefaultPotTrackingParametersJson(), CancellationToken.None);

            long resultId = await saveService.SavePotTrackingAsync(typeId, "volume", null, null, CancellationToken.None);

            var stored = await PotTrackingEndpoints.ReadStoredAsync(resultId, measurements, jsonOptions.SerializerOptions, CancellationToken.None);
            Assert.NotNull(stored);
            var (parameters, rows, result) = stored.Value;

            Assert.Equal(live.PointCount, rows.Count);
            Assert.Equal(live.Reference!.LeftDbv, parameters.ReferenceLeftDbv!.Value, 9);
            Assert.Equal(live.Bins.Select(b => b.AttenuationDb), result.Bins.Select(b => b.AttenuationDb));

            // Stored as f32: the same curve to a few millionths of a dB.
            foreach (var (a, b) in live.Bins.Zip(result.Bins))
                Assert.Equal(a.MeanErrorDb, b.MeanErrorDb, 1e-4);

            // Left 30 dB down, right 31: the -30.5 bin, left louder by 1 dB.
            Assert.Equal(1.0, result.Bins.Single(b => b.AttenuationDb == -30.5).MeanErrorDb, 0.05);

            var detail = await measurements.GetResultAsync(resultId, CancellationToken.None);
            string csv = Tonebench.Data.CsvExporter.ExportPotTracking(
                detail!, rows, new PotTrackingReference(result.Reference.LeftDbv, result.Reference.RightDbv),
                result.FloorMarginDb, result.BinWidthDb);
            var dataRows = csv.Split('\n').Where(l => l.Length > 0 && !l.StartsWith('#')).ToList();

            Assert.Equal(
                "time_s,left_dbv,right_dbv,left_floor_dbv,right_floor_dbv,left_attenuation_db,right_attenuation_db,attenuation_db,error_db,valid",
                dataRows[0]);
            Assert.Equal(rows.Count, dataRows.Count - 1);
            Assert.Equal(MeasurementsEndpoints.CsvExportShape.PotTracking, MeasurementsEndpoints.ExportShapeFor(MeasurementSaveService.PotTrackingKind));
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

    /// <summary>
    /// End to end against the simulator's own pot, turned down 80 dB and back up at 10 dB a second:
    /// every bin from the top to -60 dB reads the model's tracking error to a tenth of a dB, and
    /// the trace reaches the end stop. The simulator's noise floor is on, so the deep end is a real
    /// floor rather than digital silence.
    /// </summary>
    [Fact]
    public async Task AgainstTheSimulatorsPot_TheCurveIsTheModelsLaw()
    {
        var pot = new SimulatedPotentiometer
        {
            HoldTopSeconds = 4.0,
            RateDbPerSecond = 10.0,
            EndStopDb = -80.0,
            HoldBottomSeconds = 0.5,
        };

        var device = new SimulatedDevice(randomSeed: 3);
        device.SignalProfile = device.SignalProfile with
        {
            Dut = SimulatedDutModel.StereoPotentiometer,
            Potentiometer = pot,
            HumEnabled = false,
        };

        var harness = await CreateAsync(device);
        var clock = Stopwatch.StartNew();
        await harness.Runner.StartAsync(Request(), CancellationToken.None);

        // The reference has to be taken in the rest at the top, or every point is offset by it.
        var tracking = await TrackingAsync(harness.Runner, points: 1);
        Assert.True(clock.Elapsed.TotalSeconds < pot.HoldTopSeconds, $"setup took {clock.Elapsed.TotalSeconds:0.0} s, past the rest at the top");
        Assert.Equal(0.0, tracking.Reference!.LeftGainDb, 0.05);
        Assert.Equal(pot.MismatchDb, tracking.Reference.RightGainDb, 0.05);

        double strokeDone = pot.HoldTopSeconds + pot.StrokeSeconds + pot.HoldBottomSeconds + pot.StrokeSeconds;
        await WaitUntilAsync(harness.Runner, _ => clock.Elapsed.TotalSeconds > strokeDone, timeoutSeconds: 60);
        await harness.Runner.CancelAsync();
        var status = harness.Runner.Status;

        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.True(status.DeepestValidDb < -75.0, $"the trace stopped at {status.DeepestValidDb} dB");

        int checkedBins = 0;
        // About a decibel between records at this speed, so most bins hold one reading per stroke.
        foreach (var bin in status.Bins.Where(b => b.AttenuationDb >= -60.0))
        {
            // x is the mean of the two attenuations, a - e(a)/2, so a is found by iterating.
            double a = bin.AttenuationDb;
            for (int i = 0; i < 6; i++)
                a = bin.AttenuationDb + (pot.TrackingErrorDb(a) / 2.0);

            Assert.True(
                Math.Abs(bin.MeanErrorDb - pot.TrackingErrorDb(a)) < 0.1,
                $"at {bin.AttenuationDb} dB the curve reads {bin.MeanErrorDb:0.###} dB against the model's {pot.TrackingErrorDb(a):0.###}");
            checkedBins++;
        }

        // Down and back up through 60 dB at 0.5 dB bins, a reading about every decibel each way.
        Assert.True(checkedBins > 60, $"only {checkedBins} bins were checked");
    }
}
