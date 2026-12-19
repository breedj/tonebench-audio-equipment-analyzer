using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The broadband runs' warning line: what goes on it, when it goes, and when it is shown. Found by
/// the 2026-12-05 review -- a raised start was only logged on the impulse and impedance screens, a
/// cleared chart kept its old line, and a continuous run's line reached the screen only after STOP.
/// </summary>
public class RunWarningTests
{
    private const double FloorHz = 10.0;

    private static async Task<(DeviceSessionService Session, SpectrumPipeline Pipeline, SpectrumBroadcastHub Hub)> SessionAsync()
    {
        var hub = new SpectrumBroadcastHub();
        var pipeline = new SpectrumPipeline(hub, NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = 4096, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var inner = new SimulatedDevice(randomSeed: 1);
        inner.SignalProfile = inner.SignalProfile with { HarmonicsEnabled = false, NoiseEnabled = false, HumEnabled = false };
        var device = new SweepFaultDevice(inner) { MinStimulusFrequencyHz = FloorHz };
        var session = new DeviceSessionService(device, pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);
        return (session, pipeline, hub);
    }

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
    public void TheFloorWarning_ForNoise_NamesNoSweep()
    {
        (_, string? sweep) = StimulusFloor.Clamp(2.0, FloorHz);
        (_, string? noise) = StimulusFloor.Clamp(2.0, FloorHz, sweep: false);

        Assert.Contains("sweep", sweep, StringComparison.Ordinal);
        Assert.DoesNotContain("sweep", noise, StringComparison.Ordinal);
        Assert.DoesNotContain("2 Hz", noise, StringComparison.Ordinal);
        Assert.Contains("10 Hz", noise, StringComparison.Ordinal);
    }

    [Fact]
    public void JoinWarnings_KeepsBothLines_AndDropsTheBlankOnes()
    {
        Assert.Equal("a b", ResponseCaptureSupport.JoinWarnings("a", "b"));
        Assert.Equal("a", ResponseCaptureSupport.JoinWarnings("a", null));
        Assert.Equal("b", ResponseCaptureSupport.JoinWarnings("   ", "b"));
        Assert.Null(ResponseCaptureSupport.JoinWarnings(null, " "));
    }

    [Fact]
    public async Task AnImpulseRun_ThatRaisedItsStart_SaysSoAfterThePass()
    {
        // The pass rewrites the line with its own broken-records sentence, which overwrote the start's.
        var (session, pipeline, _) = await SessionAsync();
        var runner = new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance);

        await runner.StartAsync(
            new ImpulseResponseRequest(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 0, 1,
                ImpulseReferenceMode.None, null, ImpulseResponseRequest.DefaultGatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
                WindowType.Rectangular, ExtractHarmonics: false, MaxHarmonicOrder: 5, Continuous: false, ChirpStartHz: 2.0),
            CancellationToken.None);
        await AwaitAsync(() => runner.Running);

        var status = runner.Status;
        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        Assert.Contains("10 Hz", status.Warning, StringComparison.Ordinal);

        Assert.Null(runner.Clear().Warning);
    }

    [Fact]
    public async Task AFrequencyResponseCleared_KeepsNoWarningFromTheRunItCleared()
    {
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new FrequencyResponseRunner(session, pipeline, hub, NullLogger<FrequencyResponseRunner>.Instance);

        await runner.StartAsync(
            new FrequencyResponseRequest(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv,
                RightChannelIsReference: false, SmoothingDenominator: 0, AverageCount: 1, ChirpStartHz: 2.0),
            CancellationToken.None);
        await AwaitAsync(() => runner.Running);
        Assert.Contains("10 Hz", runner.Status.Warning, StringComparison.Ordinal);

        Assert.Null(runner.Clear().Warning);
    }

    private static ImpedanceRequest Impedance(ImpedanceStimulus stimulus) =>
        new(ImpedanceMethod.ReferenceResistor, stimulus, 100.0,
            RightChannelIsReference: false, 24_000.0, ResolutionMultiplier: 1,
            LevelValue: -20.0, LevelUnit: ThdSweepLevelUnit.Dbv, 0, 1, false, 2.0,
            ImpedanceCalTarget.None, ImpedanceCableMode.None, FixedCableOhms: 0.0, FixedCableMillihenry: 0.0,
            AnalyzerInputOhms: null, ApplySweepGate: false, null, null);

    /// <summary>
    /// Both broadband stimuli are bounded by the floor and say so, each in its own words. Until
    /// 2026-12-19 only the chirp was: this case asserted that noise said nothing, while its band ran
    /// on down to 4.4 Hz on a split bench whose M4 cannot play below 20 -- the card's own high-pass,
    /// reported as the DUT's.
    /// </summary>
    [Theory]
    [InlineData(ImpedanceStimulus.Chirp, true)]
    [InlineData(ImpedanceStimulus.PinkNoise, false)]
    public async Task AnImpedanceRun_SaysTheFloorRaisedIt_InTheWordsOfItsStimulus(ImpedanceStimulus stimulus, bool sweep)
    {
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        await runner.StartAsync(Impedance(stimulus), CancellationToken.None);
        string? warning = runner.Status.Warning;
        await runner.CancelAsync();

        Assert.Contains("10 Hz", warning, StringComparison.Ordinal);
        if (sweep)
            Assert.Contains("sweep", warning, StringComparison.Ordinal);
        else
            Assert.DoesNotContain("sweep", warning, StringComparison.Ordinal);
    }

    [Fact]
    public async Task AnImpedanceNoiseRun_ReportsNothingBelowTheFloor()
    {
        var (session, pipeline, hub) = await SessionAsync();
        var runner = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        await runner.StartAsync(Impedance(ImpedanceStimulus.PinkNoise), CancellationToken.None);
        await AwaitAsync(() => runner.Running);

        var status = runner.Status;
        Assert.Equal(FrequencyResponsePhase.Finished, status.Phase);
        var trace = Assert.Single(status.Traces);
        // The first column is the band's own bottom: at 1.465 Hz bins that was 4.4 Hz.
        Assert.True(trace.FreqHz[0] >= FloorHz, $"The curve starts at {trace.FreqHz[0]:0.##} Hz, below the {FloorHz} Hz floor.");
        Assert.True(trace.FreqHz[0] < FloorHz * 1.1, $"The curve starts at {trace.FreqHz[0]:0.##} Hz, well above the floor.");
    }

    [Fact]
    public void TheNoiseBand_IsRaisedByTheFloor_AndUnmovedWithoutOne()
    {
        var noise = Impedance(ImpedanceStimulus.PinkNoise);
        Assert.Equal(noise.NoiseBandLowHz, noise.AnalysisLowHz);
        Assert.InRange(noise.AnalysisLowHz, 4.0, 4.5);

        Assert.Equal(20.0, (noise with { StimulusFloorHz = 20.0 }).AnalysisLowHz);
        // A floor below the band's own bottom changes nothing.
        Assert.Equal(noise.NoiseBandLowHz, (noise with { StimulusFloorHz = 2.0 }).AnalysisLowHz);

        // The chirp's band follows its start, which the runner raises; the stamp alone does not move it.
        var chirp = Impedance(ImpedanceStimulus.Chirp);
        Assert.Equal(chirp.AnalysisLowHz, (chirp with { StimulusFloorHz = 20.0 }).AnalysisLowHz);
    }

    /// <summary>
    /// A saved result keeps the warning line its run ended with: on screen it is a line under the
    /// chart that goes with the next run, and a saved curve that has lost it reads as a clean one.
    /// </summary>
    [Theory]
    [InlineData(MeasurementSaveService.FrequencyResponseKind)]
    [InlineData(MeasurementSaveService.ImpulseResponseKind)]
    [InlineData(MeasurementSaveService.ImpedanceKind)]
    public async Task ASavedResult_KeepsTheWarningItsRunEndedWith(string kind)
    {
        var (session, pipeline, hub) = await SessionAsync();
        var response = new FrequencyResponseRunner(session, pipeline, hub, NullLogger<FrequencyResponseRunner>.Instance);
        var impulse = new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance);
        var impedance = new ImpedanceRunner(session, pipeline, hub, NullLogger<ImpedanceRunner>.Instance);

        switch (kind)
        {
            case MeasurementSaveService.FrequencyResponseKind:
                await response.StartAsync(
                    new FrequencyResponseRequest(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv,
                        RightChannelIsReference: false, SmoothingDenominator: 0, AverageCount: 1, ChirpStartHz: 2.0),
                    CancellationToken.None);
                await AwaitAsync(() => response.Running);
                break;
            case MeasurementSaveService.ImpulseResponseKind:
                await impulse.StartAsync(
                    new ImpulseResponseRequest(24_000.0, 1, ThdSweepLevelMode.GeneratorVoltage, -20.0, ThdSweepLevelUnit.Dbv, 0, 1,
                        ImpulseReferenceMode.None, null, ImpulseResponseRequest.DefaultGatePreMs, ImpulseResponseRequest.DefaultGatePostMs,
                        WindowType.Rectangular, ExtractHarmonics: false, MaxHarmonicOrder: 5, Continuous: false, ChirpStartHz: 2.0),
                    CancellationToken.None);
                await AwaitAsync(() => impulse.Running);
                break;
            default:
                await impedance.StartAsync(Impedance(ImpedanceStimulus.Chirp), CancellationToken.None);
                await AwaitAsync(() => impedance.Running);
                break;
        }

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
            var saveService = new MeasurementSaveService(
                session, pipeline,
                new ThdSweepRunner(session, pipeline, hub, NullLogger<ThdSweepRunner>.Instance),
                new ImdSweepRunner(session, pipeline, hub, NullLogger<ImdSweepRunner>.Instance),
                response,
                new SteppedResponseRunner(session, pipeline, hub, NullLogger<SteppedResponseRunner>.Instance),
                new CrosstalkRunner(session, pipeline, hub, NullLogger<CrosstalkRunner>.Instance),
                new OutputImpedanceRunner(session, pipeline, hub, NullLogger<OutputImpedanceRunner>.Instance),
                impulse, impedance,
                projects, measurements, Microsoft.Extensions.Options.Options.Create(jsonOptions));

            long projectId = await projects.CreateProjectAsync("warnings", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(projectId, kind, kind, null, "{}", CancellationToken.None);
            long resultId = kind switch
            {
                MeasurementSaveService.FrequencyResponseKind => await saveService.SaveFrequencyResponseAsync(typeId, "r", null, null, CancellationToken.None),
                MeasurementSaveService.ImpulseResponseKind => await saveService.SaveImpulseResponseAsync(typeId, "r", null, null, CancellationToken.None),
                _ => await saveService.SaveImpedanceAsync(typeId, "r", null, null, CancellationToken.None),
            };

            var detail = await measurements.GetResultAsync(resultId, CancellationToken.None);
            Assert.NotNull(detail);
            using var stored = System.Text.Json.JsonDocument.Parse(detail.ParamsJson);
            string? warning = stored.RootElement.GetProperty("warning").GetString();
            Assert.Contains("10 Hz", warning, StringComparison.Ordinal);

            // And on its own header line of the CSV, where a spreadsheet reader will see it.
            if (kind != MeasurementSaveService.ImpulseResponseKind)
            {
                var traces = await measurements.GetResponseTracesAsync(resultId, CancellationToken.None);
                string csv = kind == MeasurementSaveService.ImpedanceKind
                    ? Tonebench.Data.CsvExporter.ExportImpedance(detail, traces)
                    : Tonebench.Data.CsvExporter.ExportResponse(detail, traces);
                Assert.Contains("# warning: " + warning, csv, StringComparison.Ordinal);
            }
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

    [Fact]
    public void TheWarningBroadcast_SaysChangedOncePerChange()
    {
        var broadcast = new ResponseCaptureSupport.WarningBroadcast();

        Assert.False(broadcast.Changed(null));
        Assert.True(broadcast.Changed("a"));
        Assert.False(broadcast.Changed("a"));
        Assert.True(broadcast.Changed("a b"));
        Assert.True(broadcast.Changed(null));

        broadcast.Changed("a");
        broadcast.Reset();
        Assert.True(broadcast.Changed("a"));
    }

    [Fact]
    public void AProgressFrame_CarriesTheWarningChangedBit_BesideItsOrigin()
    {
        var plain = StreamFrame.DecodeHeader(StreamFrame.EncodeFrequencyResponseProgress(1, 2, FrequencyResponsePhase.Measuring, -20.0));
        var changed = StreamFrame.DecodeHeader(StreamFrame.EncodeFrequencyResponseProgress(
            1, 2, FrequencyResponsePhase.Measuring, -20.0, StreamFlags.SteppedResponse, warningChanged: true));
        var impedance = StreamFrame.DecodeHeader(StreamFrame.EncodeImpedanceProgress(
            1, 2, FrequencyResponsePhase.Measuring, -20.0, StreamFlags.None, warningChanged: true));

        Assert.Equal(StreamFlags.None, plain.Flags);
        Assert.Equal(StreamFlags.SteppedResponse | StreamFlags.WarningChanged, changed.Flags);
        Assert.Equal(StreamFlags.WarningChanged, impedance.Flags);
    }
}
