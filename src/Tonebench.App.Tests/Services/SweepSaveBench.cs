using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device.Simulation;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// A simulated session, both distortion runners, the save service and a throwaway database: what a
/// test needs to run a sweep and read back what was stored.
/// </summary>
internal sealed class SweepSaveBench : IAsyncDisposable
{
    private readonly string _path;

    private SweepSaveBench(string path, ThdSweepRunner thd, ImdSweepRunner imd, MeasurementSaveService save, ProjectRepository projects, MeasurementRepository measurements)
    {
        _path = path;
        ThdRunner = thd;
        ImdRunner = imd;
        Save = save;
        Projects = projects;
        Measurements = measurements;
    }

    public ThdSweepRunner ThdRunner { get; }
    public ImdSweepRunner ImdRunner { get; }
    public MeasurementSaveService Save { get; }
    public ProjectRepository Projects { get; }
    public MeasurementRepository Measurements { get; }

    public static async Task<SweepSaveBench> CreateAsync(int fftSize)
    {
        var pipeline = new SpectrumPipeline(new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance)
        {
            Options = new SpectrumPipelineOptions { FftSize = fftSize, TargetFrameRateHz = 100, DisplayColumns = 200 },
        };
        var session = new DeviceSessionService(new SimulatedDevice(randomSeed: 1), pipeline, NullLogger<DeviceSessionService>.Instance);
        await session.ConnectAsync(CancellationToken.None);

        string path = Path.Combine(Path.GetTempPath(), $"tonebench-test-{Guid.NewGuid():N}.db");
        var factory = new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = path });
        await using (var connection = await factory.OpenAsync(CancellationToken.None))
            await new MigrationRunner().RunAsync(connection, CancellationToken.None);

        var jsonOptions = new JsonOptions();
        jsonOptions.SerializerOptions.Converters.Add(new JsonStringEnumConverter());

        var projects = new ProjectRepository(factory);
        var measurements = new MeasurementRepository(factory);
        var thd = new ThdSweepRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ThdSweepRunner>.Instance);
        var imd = new ImdSweepRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImdSweepRunner>.Instance);
        var save = new MeasurementSaveService(
            session, pipeline, thd, imd,
            new FrequencyResponseRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<FrequencyResponseRunner>.Instance),
            new SteppedResponseRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<SteppedResponseRunner>.Instance),
            new CrosstalkRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<CrosstalkRunner>.Instance),
            new OutputImpedanceRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<OutputImpedanceRunner>.Instance),
            new ImpulseResponseRunner(session, pipeline, new InMemoryLoopbackReferenceStore(), NullLogger<ImpulseResponseRunner>.Instance),
            new ImpedanceRunner(session, pipeline, new SpectrumBroadcastHub(), NullLogger<ImpedanceRunner>.Instance),
            projects, measurements, Options.Create(jsonOptions));

        return new SweepSaveBench(path, thd, imd, save, projects, measurements);
    }

    public async Task<long> CreateTypeAsync(string kind, string paramsJson)
    {
        long projectId = await Projects.CreateProjectAsync("p", null, CancellationToken.None);
        return await Projects.CreateTypeAsync(projectId, kind, "t", null, paramsJson, CancellationToken.None);
    }

    public static async Task AwaitAsync(Func<bool> running)
    {
        var deadline = DateTime.UtcNow.AddSeconds(60);
        while (running())
        {
            if (DateTime.UtcNow > deadline)
                throw new TimeoutException("The sweep did not finish within 60 s.");
            await Task.Delay(25);
        }
    }

    public ValueTask DisposeAsync()
    {
        SqliteConnection.ClearAllPools();
        File.Delete(_path);
        return ValueTask.CompletedTask;
    }
}
