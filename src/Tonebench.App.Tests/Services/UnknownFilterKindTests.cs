using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device.Simulation;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A stored filter chain holding a block kind this build does not know — which only a project file
/// written by a newer build can hold, and which a <c>.tbench</c> exported from one carries.
/// </summary>
public class UnknownFilterKindTests
{
    /// <summary>A whole FFT document with a generator chain whose second block is from the future.</summary>
    private static string WithUnknownBlock(string currentJson)
    {
        var doc = JsonNode.Parse(currentJson)!.AsObject();
        doc["generatorFilter"] = JsonNode.Parse(
            """
            {"left":{"blocks":[
              {"kind":"LowPass","frequencyHz":1000,"q":0.707,"gainDb":0,"order":2,"bypassed":false},
              {"kind":"LowShelf","frequencyHz":100,"q":0.707,"gainDb":6,"order":2,"bypassed":false,"slope":1.5}
            ],"bypassed":false,"edges":[{"from":-1,"to":0},{"from":0,"to":1},{"from":1,"to":-1}]}}
            """);
        return doc.ToJsonString();
    }

    /// <summary>
    /// The measurement opens, and says what it left out.
    ///
    /// <para>Until 2026-12-02 this threw a <c>JsonException</c> on <c>blocks[1].kind</c>: the whole
    /// measurement answered a 500 when selected, not merely the block being missing — worse than
    /// the documented limitation, whose client-side "dropped kind" path was never reached.</para>
    /// </summary>
    [Fact]
    public async Task AMeasurementHoldingABlockOfAnUnknownKind_StillOpens_AndNamesWhatItLeftOut()
    {
        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync(WithUnknownBlock(h.SaveService.BuildCurrentParametersJson()));

            var applied = await h.SaveService.ApplyAsync(typeId, CancellationToken.None);

            Assert.Equal(["LowShelf"], applied.DroppedFilterKinds);
            var left = applied.GeneratorFilter!.Left!;
            Assert.Equal(FilterKind.LowPass, Assert.Single(left.Blocks).Kind);

            // The wires around the dropped block went with it and the rest kept their meaning: the
            // source still feeds the low-pass. The low-pass's only way out was through the block
            // that went, so nothing reaches the sink -- which is pass-through, never silence.
            Assert.Equal([new FilterEdge(FilterChainSpec.Terminal, 0)], left.Edges);
            Assert.Null(left.Validate());
        });
    }

    [Fact]
    public void AnOrdinaryDocument_IsHandedBackUntouched()
    {
        const string json = """{"generatorFilter":{"left":{"blocks":[{"kind":"Notch","frequencyHz":50}]}}}""";
        Assert.Same(json, StoredFilterChains.DropUnknownKinds(json, out var dropped));
        Assert.Empty(dropped);
    }

    [Fact]
    public void LayoutAndEdgesAreRenumberedAroundTheBlockThatWent()
    {
        var doc = JsonNode.Parse(
            """
            {"analysisFilter":{"right":{
              "blocks":[{"kind":"lowpass"},{"kind":"Future"},{"kind":"Notch"}],
              "layout":[{"x":0,"y":0},{"x":1,"y":1},{"x":2,"y":2}],
              "edges":[{"from":-1,"to":0},{"from":0,"to":1},{"from":1,"to":2},{"from":0,"to":2},{"from":2,"to":-1}]
            }}}
            """)!.AsObject();

        var dropped = StoredFilterChains.DropUnknownKinds(doc);

        Assert.Equal(["Future"], dropped);
        var chain = doc["analysisFilter"]!["right"]!;
        Assert.Equal(2, chain["blocks"]!.AsArray().Count);
        Assert.Equal(2.0, (double)chain["layout"]![1]!["x"]!);
        Assert.Equal(
            """[{"from":-1,"to":0},{"from":0,"to":1},{"from":1,"to":-1}]""",
            chain["edges"]!.ToJsonString());
    }

    private sealed class Harness(DeviceSessionService session, SpectrumPipeline pipeline, MeasurementSaveService saveService, ProjectRepository projects)
    {
        public DeviceSessionService Session { get; } = session;
        public SpectrumPipeline Pipeline { get; } = pipeline;
        public MeasurementSaveService SaveService { get; } = saveService;
        public ProjectRepository Projects { get; } = projects;

        private long? _projectId;

        public async Task<long> CreateFftTypeAsync(string paramsJson)
        {
            _projectId ??= await Projects.CreateProjectAsync("unknown-kind", null, CancellationToken.None);
            return await Projects.CreateTypeAsync(_projectId.Value, "FFTSpectrum", "fft", null, paramsJson, CancellationToken.None);
        }
    }

    private static async Task WithHarnessAsync(Func<Harness, Task> body)
    {
        var userWeighting = new UserWeightingSetting();
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance, userWeighting: userWeighting);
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
                projects, measurements, Options.Create(jsonOptions), userWeighting);

            await body(new Harness(session, pipeline, saveService, projects));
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
