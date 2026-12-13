using Microsoft.Data.Sqlite;

namespace Tonebench.Data.Tests;

/// <summary>
/// A monitor run saved, read back on a fresh connection, and exported: absent figures stay absent
/// (never a zero, never a NaN), an input that was not read comes back null, and the range and the
/// suspect flag ride along.
/// </summary>
public class MonitorRepositoryTests
{
    private static readonly MonitorChannelReading Tone = new(-20.01, 1001.95, 0.21, 0.22, 97.5, -53.6, -80.2, -150.3);

    private static readonly MonitorPoint[] Points =
    [
        new(0.0, Tone with { ThdPercent = 2.0 }, null, 0.0, Suspect: false),
        new(5.0, Tone with { H3Dbc = null }, null, 0.0, Suspect: true),
        new(10.0, Tone, null, 6.0, Suspect: false),
    ];

    [Fact]
    public async Task AMonitorRun_RoundTripsEveryFigure_AndKeepsAbsentFiguresAbsent()
    {
        string path = TestDb.CreateTempPath();
        try
        {
            var factory = await TestDb.CreateMigratedFactoryAsync(path);
            long resultId = await SaveAsync(factory, Points);

            SqliteConnection.ClearAllPools();
            var reloaded = new MeasurementRepository(new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = path }));
            var stored = await reloaded.GetMonitorPointsAsync(resultId, CancellationToken.None);

            Assert.Equal(3, stored.Count);
            Assert.Equal([0.0, 5.0, 10.0], stored.Select(p => p.ElapsedS));
            Assert.Equal([0.0, 0.0, 6.0], stored.Select(p => p.InputRangeDbv));
            Assert.Equal([false, true, false], stored.Select(p => p.Suspect));
            Assert.All(stored, p => Assert.Null(p.Right));

            // Stored as float32, so the figures come back to that precision.
            var first = stored[0].Left!;
            Assert.Equal(-20.01, first.LevelDbv!.Value, 4);
            Assert.Equal(1001.95, first.FrequencyHz!.Value, 2);
            Assert.Equal(2.0, first.ThdPercent!.Value, 5);
            Assert.Equal(-150.3, first.NoiseDbvPerRootHz!.Value, 3);

            Assert.Null(stored[1].Left!.H3Dbc);
            Assert.Equal(-80.2, stored[2].Left!.H3Dbc!.Value, 4);
        }
        finally
        {
            TestDb.Cleanup(path);
        }
    }

    [Fact]
    public async Task TheCsv_HasARowPerReading_AndAnEmptyCellForAnAbsentFigure()
    {
        string path = TestDb.CreateTempPath();
        try
        {
            var factory = await TestDb.CreateMigratedFactoryAsync(path);
            long resultId = await SaveAsync(factory, Points);
            var repo = new MeasurementRepository(factory);

            var detail = await repo.GetResultAsync(resultId, CancellationToken.None);
            string csv = CsvExporter.ExportMonitor(detail!, await repo.GetMonitorPointsAsync(resultId, CancellationToken.None));
            string[] data = [.. csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#'))];

            Assert.Equal(
                "time_s,left_level_dbv,left_freq_hz,left_thd_percent,left_thdn_percent,left_snr_db,left_h2_dbc,left_h3_dbc,left_noise_dbv_per_root_hz,input_range_dbv,suspect",
                data[0]);
            Assert.Equal(4, data.Length);

            string[] second = data[2].Split(',');
            Assert.Equal("5.000", second[0]);
            Assert.Equal("", second[7]);
            Assert.Equal("1", second[^1]);
        }
        finally
        {
            TestDb.Cleanup(path);
        }
    }

    [Fact]
    public async Task AResultOfAnotherKind_HasNoMonitorPoints()
    {
        string path = TestDb.CreateTempPath();
        try
        {
            var factory = await TestDb.CreateMigratedFactoryAsync(path);
            Assert.Empty(await new MeasurementRepository(factory).GetMonitorPointsAsync(12345, CancellationToken.None));
        }
        finally
        {
            TestDb.Cleanup(path);
        }
    }

    private static async Task<long> SaveAsync(SqliteConnectionFactory factory, IReadOnlyList<MonitorPoint> points)
    {
        var projects = new ProjectRepository(factory);
        long projectId = await projects.CreateProjectAsync("Bench", null, CancellationToken.None);
        long typeId = await projects.CreateTypeAsync(projectId, "Monitor", "Warm-up", null, "{}", CancellationToken.None);

        return await new MeasurementRepository(factory).SaveMonitorResultAsync(
            new MonitorSaveRequest(typeId, "Warm-up 1", null, "{}", "Simulator", null, null, true, 48_000.0, 32768, 0.0, 0.0, points),
            CancellationToken.None);
    }
}
