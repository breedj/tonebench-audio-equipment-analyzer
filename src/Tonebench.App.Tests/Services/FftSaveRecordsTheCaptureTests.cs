using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// An FFT result records the capture it holds, not the state the session is left in afterwards.
///
/// <para>A result can only be saved once stopped, and the app's Stop (web/src/deviceControl.ts)
/// stops acquisition and then silences both generator channels. That closes the stream and leaves
/// the session holding a silent generator and the output range Auto derives for silence -- so a
/// save that read the live session recorded a 48 kHz capture as 192 kHz (the stream's fallback),
/// its stimulus as "off", and its output range as the quiet one. Every test here saves in that
/// order, which is the only order the app ever saves in.</para>
/// </summary>
public class FftSaveRecordsTheCaptureTests
{
    private const double SampleRateHz = 48_000.0;
    private const int FftSize = 8192;

    [Fact]
    public async Task ASaveAfterTheAppsStop_RecordsTheCapturesRateStimulusAndRanges()
    {
        await WithHarnessAsync(async h =>
        {
            double toneHz = CoherentFrequency.Nearest(1000.0, SampleRateHz, FftSize).FrequencyHz;
            var playing = new GeneratorConfig(
                new ChannelGeneratorConfig(true, [new GeneratorTone(toneHz, 2.0)]), ChannelGeneratorConfig.Off) { SnapToBin = false };

            var (rangeDuringCaptureDbv, typeId) = await h.CaptureAndStopAsync(playing);

            // The case this test exists for still holds: silencing moved the session's output range.
            Assert.NotEqual(rangeDuringCaptureDbv, h.Session.OutputRangeDbv);
            Assert.Null(h.Session.StreamConfig);

            long resultId = await h.SaveService.SaveAsync(typeId, "after stop", null, null, CancellationToken.None);
            var detail = await h.Measurements.GetResultAsync(resultId, CancellationToken.None);
            Assert.NotNull(detail);

            Assert.Equal(SampleRateHz, detail.SampleRateHz);
            Assert.Equal(FftSize, detail.FftSize);
            Assert.Equal(rangeDuringCaptureDbv, detail.OutRangeDbv);

            var stored = JsonSerializer.Deserialize<GeneratorConfig>(detail.GenJson!, ReadOptions())!;
            Assert.True(stored.Left.Enabled);
            Assert.Equal(toneHz, Assert.Single(stored.Left.Tones).FrequencyHz, 6);

            var parameters = JsonSerializer.Deserialize<FftSpectrumParameters>(detail.ParamsJson, ReadOptions())!;
            Assert.Equal(SampleRateHz, parameters.SampleRateHz);
            Assert.Equal(FftSize, parameters.FftSize);
            Assert.True(parameters.Generator.Left.Enabled);
            Assert.Equal(rangeDuringCaptureDbv, parameters.OutputRangeDbv);
        });
    }

    [Fact]
    public async Task AnalysisSettingsChangedWhileStopped_DoNotRelabelTheCapture()
    {
        await WithHarnessAsync(async h =>
        {
            double toneHz = CoherentFrequency.Nearest(1000.0, SampleRateHz, FftSize).FrequencyHz;
            var playing = new GeneratorConfig(
                new ChannelGeneratorConfig(true, [new GeneratorTone(toneHz, -10.0)]), ChannelGeneratorConfig.Off) { SnapToBin = false };
            var (_, typeId) = await h.CaptureAndStopAsync(playing);

            // A user changes the analysis while stopped; the trace on screen was not taken with it.
            h.Pipeline.Options = h.Pipeline.Options with
            {
                FftSize = 4 * FftSize,
                Window = WindowType.FlatTop,
                Averaging = AveragingMode.Linear,
                AverageCount = 16,
            };

            long resultId = await h.SaveService.SaveAsync(typeId, "relabelled?", null, null, CancellationToken.None);
            var detail = await h.Measurements.GetResultAsync(resultId, CancellationToken.None);
            Assert.NotNull(detail);
            var parameters = JsonSerializer.Deserialize<FftSpectrumParameters>(detail.ParamsJson, ReadOptions())!;

            Assert.Equal(FftSize, detail.FftSize);
            Assert.Equal(FftSize, parameters.FftSize);
            Assert.Equal(WindowType.Hann, parameters.Window);
            Assert.Equal(AveragingMode.Off, parameters.Averaging);
        });
    }

    [Fact]
    public async Task ASavedCapture_KeepsItsOtherPeaks_ItsAveragesAndTheLoadItsPowerWasDividedBy()
    {
        await WithHarnessAsync(async h =>
        {
            double toneHz = CoherentFrequency.Nearest(1000.0, SampleRateHz, FftSize).FrequencyHz;
            var playing = new GeneratorConfig(
                new ChannelGeneratorConfig(true, [new GeneratorTone(toneHz, -10.0)]), ChannelGeneratorConfig.Off) { SnapToBin = false };
            var staged = new StagedMeasurementConfig(
                SampleRateHz, 1, 0.0, true,
                new GeneratorChannelRequest(true, [new GeneratorToneRequest(toneHz, -10.0)]),
                new GeneratorChannelRequest(false, []), false) { LoadOhms = 4.0 };

            var (_, typeId) = await h.CaptureAndStopAsync(playing, staged, averages: 2);
            var snapshot = h.Pipeline.LatestSnapshots().Single();
            Assert.NotNull(snapshot.Meters);

            long resultId = await h.SaveService.SaveAsync(typeId, "kept", null, null, CancellationToken.None);
            var detail = await h.Measurements.GetResultAsync(resultId, CancellationToken.None);
            Assert.NotNull(detail);
            var metrics = detail.MetricsByChannel[0];

            Assert.Equal(2, metrics["averages_taken"]);
            Assert.Equal(snapshot.Meters.OtherPeaks.Length, metrics.Keys.Count(k => k.StartsWith("other_peak_", StringComparison.Ordinal) && k.EndsWith("_hz", StringComparison.Ordinal)));
            for (int k = 0; k < snapshot.Meters.OtherPeaks.Length; k++)
            {
                Assert.Equal(snapshot.Meters.OtherPeaks[k].FreqHz, metrics[$"other_peak_{k + 1}_hz"], 3);
                Assert.Equal(snapshot.Meters.OtherPeaks[k].Dbc, metrics[$"other_peak_{k + 1}_dbc"], 3);
            }
            Assert.DoesNotContain(MeasurementSaveService.SuspectMetric, metrics.Keys);

            var parameters = JsonSerializer.Deserialize<FftSpectrumParameters>(detail.ParamsJson, ReadOptions())!;
            Assert.Equal(4.0, parameters.LoadOhms);
            Assert.Equal(AveragingMode.Linear, parameters.Averaging);
            Assert.Equal(2, parameters.AverageCount);
        });
    }

    /// <summary>
    /// A record whose peak reaches the input range's full scale is over range: the status says so
    /// for the capture on screen, and a save marks it. Under Manual ranging, which is where nothing
    /// steps the range up by itself; the same tone 12 dB down is clean.
    /// </summary>
    [Theory]
    [InlineData(0.0, true)]
    [InlineData(-12.0, false)]
    public async Task ACaptureAtTheInputRangesFullScale_IsOverRange_OnScreenAndInTheSave(double toneDbv, bool overRange)
    {
        await WithHarnessAsync(async h =>
        {
            await h.Session.SetRangingModeAsync(RangingMode.Manual, CancellationToken.None);
            await h.Session.SetInputRangeAsync(0.0, CancellationToken.None);
            double toneHz = CoherentFrequency.Nearest(1000.0, SampleRateHz, FftSize).FrequencyHz;
            var playing = new GeneratorConfig(
                new ChannelGeneratorConfig(true, [new GeneratorTone(toneHz, toneDbv)]), ChannelGeneratorConfig.Off) { SnapToBin = false };

            var (_, typeId) = await h.CaptureAndStopAsync(playing);

            Assert.Equal(overRange, h.Session.GetStatus().InputOverRange);
            Assert.Equal(overRange, h.Pipeline.LatestSnapshots()[0].InputOverRange);

            long resultId = await h.SaveService.SaveAsync(typeId, "range", null, null, CancellationToken.None);
            var detail = await h.Measurements.GetResultAsync(resultId, CancellationToken.None);
            int suspect = detail!.MetricsByChannel[0].TryGetValue("suspect", out double bits) ? (int)bits : 0;
            Assert.Equal(overRange, (suspect & SweepSuspect.InputOverRange) != 0);
        });
    }

    [Fact]
    public void ACaptureIsSuspect_ForLostAudio_AClippedGenerator_OrAnAverageCutShort()
    {
        var generator = new GeneratorConfig(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off);
        CaptureContext Context(bool clipped = false, long chunks = 0, long blocks = 0) =>
            new(1, 1024, 0.0, -12.0, true, generator, clipped, chunks, blocks);
        SpectrumSnapshot Snapshot(CaptureContext? capture, AveragingMode averaging = AveragingMode.Off, int asked = 1, int taken = 1) =>
            new(StreamChannel.Left, 1, DateTimeOffset.UtcNow, SampleRateHz, SampleRateHz / FftSize, FftSize,
                WindowType.Hann, default, [], null,
                Averaging: averaging, AverageCount: asked, AveragesTaken: taken, Capture: capture);

        Assert.Equal(SweepSuspect.None, MeasurementSaveService.CaptureSuspect(Snapshot(Context())));
        Assert.Equal(SweepSuspect.None, MeasurementSaveService.CaptureSuspect(Snapshot(null)));
        Assert.Equal(SweepSuspect.StreamBreak, MeasurementSaveService.CaptureSuspect(Snapshot(Context(chunks: 1))));
        Assert.Equal(SweepSuspect.StreamBreak, MeasurementSaveService.CaptureSuspect(Snapshot(Context(blocks: 3))));
        Assert.Equal(SweepSuspect.Clipped, MeasurementSaveService.CaptureSuspect(Snapshot(Context(clipped: true))));
        Assert.Equal(SweepSuspect.ShortAverage,
            MeasurementSaveService.CaptureSuspect(Snapshot(Context(), AveragingMode.Linear, asked: 8, taken: 3)));
        // A full average, and averaging off, are both clean.
        Assert.Equal(SweepSuspect.None, MeasurementSaveService.CaptureSuspect(Snapshot(Context(), AveragingMode.Linear, asked: 8, taken: 8)));
        Assert.Equal(SweepSuspect.None, MeasurementSaveService.CaptureSuspect(Snapshot(Context(), AveragingMode.Off, asked: 8, taken: 1)));

        // A SINGLE of one tone whose record held a dropout is marked; one judged steady is not.
        Assert.Equal(SweepSuspect.ToneBreak, MeasurementSaveService.CaptureSuspect(
            Snapshot(Context()) with { ToneBreak = new ToneBreakReading(1.0, 0.2, 0.42, 0.001) }));
        Assert.Equal(SweepSuspect.None, MeasurementSaveService.CaptureSuspect(
            Snapshot(Context()) with { ToneBreak = new ToneBreakReading(0.01, 0.2, 0.42, 0.001) }));
    }

    private static JsonSerializerOptions ReadOptions()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter());
        return options;
    }

    private sealed class Harness(
        DeviceSessionService session, SpectrumPipeline pipeline, MeasurementSaveService saveService,
        ProjectRepository projects, MeasurementRepository measurements)
    {
        public DeviceSessionService Session { get; } = session;
        public SpectrumPipeline Pipeline { get; } = pipeline;
        public MeasurementSaveService SaveService { get; } = saveService;
        public MeasurementRepository Measurements { get; } = measurements;

        /// <summary>One SINGLE capture of <paramref name="playing"/>, then the app's own Stop. Returns the output range the capture ran on.</summary>
        public async Task<(double RangeDuringCaptureDbv, long TypeId)> CaptureAndStopAsync(
            GeneratorConfig playing, StagedMeasurementConfig? staged = null, int averages = 1)
        {
            Pipeline.Options = Pipeline.Options with
            {
                FftSize = FftSize,
                Window = WindowType.Hann,
                Averaging = averages > 1 ? AveragingMode.Linear : AveragingMode.Off,
                AverageCount = averages,
                SingleShot = true,
            };
            long projectId = await projects.CreateProjectAsync("fft save", null, CancellationToken.None);
            long typeId = await projects.CreateTypeAsync(
                projectId, "FFTSpectrum", "fft", null, SaveService.BuildCurrentParametersJson(staged), CancellationToken.None);

            await Session.ConfigureGeneratorAsync(playing, CancellationToken.None);
            await Session.StartAcquisitionAsync(
                new AcquisitionConfig(SampleRateHz, ChannelCount: 1, BlockFrameCount: DeviceSessionService.MinBlockFrameCount),
                CancellationToken.None);
            double rangeDuringCaptureDbv;
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                while (!Pipeline.SingleShotComplete)
                    await Task.Delay(20, timeout.Token);
                rangeDuringCaptureDbv = Session.OutputRangeDbv;
            }
            finally
            {
                // deviceControl.ts's order: stop acquisition first, then silence the generator.
                await Session.StopAcquisitionAsync();
            }
            await Session.ConfigureGeneratorAsync(
                new GeneratorConfig(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off), CancellationToken.None);
            return (rangeDuringCaptureDbv, typeId);
        }
    }

    private static async Task WithHarnessAsync(Func<Harness, Task> body)
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
        var session = new DeviceSessionService(new SimulatedDevice(randomSeed: 1), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        string path = Path.Combine(Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        try
        {
            var factory = new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = path });
            await using (var connection = await factory.OpenAsync(CancellationToken.None))
                await new MigrationRunner().RunAsync(connection, CancellationToken.None);

            var jsonOptions = new JsonOptions();
            jsonOptions.SerializerOptions.Converters.Add(new JsonStringEnumConverter());

            var projects = new ProjectRepository(factory);
            var measurements = new MeasurementRepository(factory);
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
                projects, measurements, Options.Create(jsonOptions));

            await body(new Harness(session, pipeline, saveService, projects, measurements));
        }
        finally
        {
            await pipeline.StopAsync();

            SqliteConnection.ClearAllPools();
            foreach (string candidate in new[] { path, path + "-wal", path + "-shm" })
            {
                if (File.Exists(candidate))
                    File.Delete(candidate);
            }
        }
    }
}
