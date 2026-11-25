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
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// How the mains exclusion rides through a measurement type, and the one thing about it that is not
/// the weighting's rule: the <b>switch</b> is the measurement's and travels in <c>params_json</c>,
/// while the <b>frequency</b> is the bench's and is read from
/// <see cref="MainsFrequencySetting"/> on the way back in. So a project file taken from a 60 Hz
/// bench to a 50 Hz one re-measures on 50 Hz rather than carrying the sender's grid.
/// </summary>
public class MainsExclusionTypeParamsTests
{
    [Fact]
    public async Task BuildCurrentParametersJson_CarriesTheSwitchAndTheFrequency()
    {
        await WithHarnessAsync(async h =>
        {
            h.Pipeline.Options = h.Pipeline.Options with { MainsExclusion = new MainsExclusionSpec(true, 60.0) };

            var parameters = Deserialize(h.SaveService.BuildCurrentParametersJson());

            Assert.True(parameters.MainsExcluded);
            Assert.Equal(60.0, parameters.MainsFrequencyHz);
            await Task.CompletedTask;
        });
    }

    [Fact]
    public async Task BuildCurrentParametersJson_WithNoExclusion_RecordsItAsOff()
    {
        await WithHarnessAsync(async h =>
        {
            h.Pipeline.Options = h.Pipeline.Options with { MainsExclusion = null };

            var parameters = Deserialize(h.SaveService.BuildCurrentParametersJson());

            Assert.False(parameters.MainsExcluded);
            Assert.Null(parameters.MainsFrequencyHz);
            await Task.CompletedTask;
        });
    }

    [Fact]
    public async Task Apply_RestoresTheExclusion_AtThisBenchsFrequencyRatherThanTheStoredOne()
    {
        await WithHarnessAsync(async h =>
        {
            // Stored on a 60 Hz bench...
            h.Pipeline.Options = h.Pipeline.Options with { MainsExclusion = new MainsExclusionSpec(true, 60.0) };
            long typeId = await h.CreateFftTypeAsync(h.SaveService.BuildCurrentParametersJson());
            h.Pipeline.Options = h.Pipeline.Options with { MainsExclusion = null };

            // ...reopened on this one, which is on 50.
            h.MainsFrequency.Hz = 50.0;
            var applied = await h.SaveService.ApplyAsync(typeId, CancellationToken.None);

            Assert.NotNull(h.Pipeline.Options.MainsExclusion);
            Assert.True(h.Pipeline.Options.MainsExclusion!.Excluded);
            Assert.Equal(50.0, h.Pipeline.Options.MainsExclusion.FrequencyHz);

            // The applied response still reports what the measurement stored, so the panel can show
            // the frequency it was taken at.
            Assert.True(applied.MainsExcluded);
            Assert.Equal(60.0, applied.MainsFrequencyHz);
        });
    }

    [Fact]
    public async Task Apply_WithoutTheExclusion_ClearsIt_RatherThanInheritingThePreviousMeasurements()
    {
        await WithHarnessAsync(async h =>
        {
            h.Pipeline.Options = h.Pipeline.Options with { MainsExclusion = null };
            long typeId = await h.CreateFftTypeAsync(h.SaveService.BuildCurrentParametersJson());

            // The previous measurement left a notch in force.
            h.Pipeline.Options = h.Pipeline.Options with { MainsExclusion = new MainsExclusionSpec(true, 50.0) };

            var applied = await h.SaveService.ApplyAsync(typeId, CancellationToken.None);

            Assert.Null(h.Pipeline.Options.MainsExclusion);
            Assert.False(applied.MainsExcluded);
        });
    }

    [Fact]
    public async Task Apply_OfATypeStoredBeforeTheFieldExisted_LeavesTheHumIn()
    {
        await WithHarnessAsync(async h =>
        {
            // A params_json with neither field, i.e. every FFT measurement saved before this.
            string stored = h.SaveService.BuildCurrentParametersJson();
            using var document = JsonDocument.Parse(stored);
            var trimmed = new Dictionary<string, JsonElement>();
            foreach (var property in document.RootElement.EnumerateObject())
            {
                if (property.Name is not ("mainsExcluded" or "mainsFrequencyHz"))
                    trimmed[property.Name] = property.Value.Clone();
            }

            long typeId = await h.CreateFftTypeAsync(JsonSerializer.Serialize(trimmed));
            h.Pipeline.Options = h.Pipeline.Options with { MainsExclusion = new MainsExclusionSpec(true, 50.0) };

            var applied = await h.SaveService.ApplyAsync(typeId, CancellationToken.None);

            Assert.Null(h.Pipeline.Options.MainsExclusion);
            Assert.Null(applied.MainsExcluded);
        });
    }

    [Fact]
    public void MergeMainsExclusion_HasPatchSemantics_AndTakesTheFrequencyFromTheBench()
    {
        var current = new MainsExclusionSpec(true, 50.0);

        // Null leaves whatever is in force alone, frequency included.
        Assert.Same(current, AcquisitionEndpoints.MergeMainsExclusion(current, null, benchFrequencyHz: 60.0));

        // False clears it to null rather than to a disabled spec, so an unnotched session's options
        // are identical to one built before any of this existed.
        Assert.Null(AcquisitionEndpoints.MergeMainsExclusion(current, false, benchFrequencyHz: 60.0));

        // True takes the bench's frequency -- never one the client sent, because it does not send one.
        var merged = AcquisitionEndpoints.MergeMainsExclusion(null, true, benchFrequencyHz: 60.0);
        Assert.Equal(new MainsExclusionSpec(true, 60.0), merged);
    }

    private static FftSpectrumParameters Deserialize(string json) =>
        JsonSerializer.Deserialize<FftSpectrumParameters>(json, SerializerOptions())!;

    private static JsonSerializerOptions SerializerOptions()
    {
        var options = new JsonOptions();
        options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
        return options.SerializerOptions;
    }

    private sealed class Harness(
        SpectrumPipeline pipeline, MeasurementSaveService saveService, ProjectRepository projects,
        MainsFrequencySetting mainsFrequency)
    {
        public SpectrumPipeline Pipeline { get; } = pipeline;

        public MeasurementSaveService SaveService { get; } = saveService;

        public MainsFrequencySetting MainsFrequency { get; } = mainsFrequency;

        private long? _projectId;

        public async Task<long> CreateFftTypeAsync(string paramsJson)
        {
            _projectId ??= await projects.CreateProjectAsync("mains", null, CancellationToken.None);
            return await projects.CreateTypeAsync(
                _projectId.Value, $"FFT {Guid.NewGuid():N}", "fft", null, paramsJson, CancellationToken.None);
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
            var mainsFrequency = new MainsFrequencySetting();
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
                projects, measurements, Options.Create(jsonOptions),
                mainsFrequency: mainsFrequency);

            await body(new Harness(pipeline, saveService, projects, mainsFrequency));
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
