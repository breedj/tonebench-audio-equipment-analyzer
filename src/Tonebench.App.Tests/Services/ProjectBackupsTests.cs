using Dapper;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The automatic project backups, through <see cref="ProjectSessionService"/> the way the app takes
/// them: on open, before the migration, only when the file changed, never of a damaged file, and
/// never by opening a copy in place. Runs alone for <see cref="ProjectSessionServiceTests"/>'s
/// reason — the session clears every SQLite pool in the process.
/// </summary>
[Collection(nameof(SqlitePoolCollection))]
public class ProjectBackupsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), $"tonebench-backups-{Guid.NewGuid():N}");
    private readonly CurrentProjectFile _current = new();
    private readonly DatabaseHealth _health = new();
    private readonly ConfigRepository _config;
    private readonly ProjectBackups _backups;
    private readonly ProjectSessionService _session;
    private readonly SqliteConnectionFactory _factory;

    public ProjectBackupsTests()
    {
        Directory.CreateDirectory(_dir);
        string configPath = Path.Combine(_dir, "config.db");
        _config = new ConfigRepository(new ConfigConnectionFactory(new TonebenchConfigDatabaseOptions { Path = configPath }));

        var jsonOptions = new JsonOptions();
        jsonOptions.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonContext.Default);

        _backups = new ProjectBackups(Path.Combine(_dir, "appdata", "backups"));
        _session = new ProjectSessionService(
            _current, _config, _health, [], Options.Create(jsonOptions),
            NullLogger<ProjectSessionService>.Instance, runListHold: null, backups: _backups);
        _factory = new SqliteConnectionFactory(_current);

        using var connection = SqliteConnectionFactory.OpenAtAsync(configPath, create: true, CancellationToken.None).GetAwaiter().GetResult();
        new MigrationRunner(MigrationRunner.ConfigResourcePrefix).RunAsync(connection, CancellationToken.None).GetAwaiter().GetResult();
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        Directory.Delete(_dir, recursive: true);
    }

    private string In(string name) => Path.Combine(_dir, name);

    private static CancellationToken Ct => CancellationToken.None;

    /// <summary>Opens the file, adds a measurement type (a change), and closes it again.</summary>
    private async Task ChangeAsync(string path, string typeName)
    {
        var info = await _session.OpenAsync(path, Ct);
        await new ProjectRepository(_factory).CreateTypeAsync(info.Id, "FftSpectrum", typeName, null, "{}", Ct);
        await _session.CloseAsync(Ct);
    }

    private static async Task<List<string>> TypeNamesInAsync(string path)
    {
        await using var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = path, Mode = SqliteOpenMode.ReadOnly, Pooling = false,
        }.ToString());
        await connection.OpenAsync();
        return [.. await connection.QueryAsync<string>("SELECT name FROM measurement_type ORDER BY id;")];
    }

    [Fact]
    public async Task Opening_BacksTheProjectUp_IntoAFolderOfItsOwnUnderTheBackupsRoot()
    {
        var info = await _session.CreateAsync(In("amp"), "GM70 amp", null, Ct);
        await new ProjectRepository(_factory).CreateTypeAsync(info.Id, "FftSpectrum", "noise", null, "{}", Ct);
        await _session.CloseAsync(Ct);

        await _session.OpenAsync(info.Path, Ct);

        var entry = Assert.Single(_backups.List(info.Path));
        Assert.StartsWith(_backups.RootDirectory, entry.Path);
        Assert.StartsWith("amp ", entry.FileName);
        Assert.Equal(["noise"], await TypeNamesInAsync(entry.Path));

        var set = Assert.Single(_backups.ListAll());
        Assert.Equal(info.Path, set.ProjectPath);
        Assert.Equal("GM70 amp", set.ProjectName);
    }

    /// <summary>
    /// The rule that keeps the set worth having: a week of opening an unchanged project must not
    /// push the older copies out with seven identical ones. Also what shows an open and a close
    /// that wrote nothing leave the file's size and write time exactly as they were.
    /// </summary>
    [Fact]
    public async Task Reopening_AnUnchangedProject_TakesNoSecondBackup()
    {
        var info = await _session.CreateAsync(In("same"), "same", null, Ct);
        await _session.CloseAsync(Ct);

        for (int i = 0; i < 4; i++)
        {
            await _session.OpenAsync(info.Path, Ct);
            await _session.CloseAsync(Ct);
        }

        Assert.Single(_backups.List(info.Path));
    }

    [Fact]
    public async Task AChangedProject_IsBackedUpAgain_AndEachCopyHoldsWhatTheFileHeldThen()
    {
        var info = await _session.CreateAsync(In("grow"), "grow", null, Ct);
        await _session.CloseAsync(Ct);

        await ChangeAsync(info.Path, "first");
        await ChangeAsync(info.Path, "second");
        await _session.OpenAsync(info.Path, Ct);

        var entries = _backups.List(info.Path);
        Assert.Equal(3, entries.Count);
        // Newest first, and each one the file as the previous session left it.
        Assert.Equal(["first", "second"], await TypeNamesInAsync(entries[0].Path));
        Assert.Equal(["first"], await TypeNamesInAsync(entries[1].Path));
        Assert.Empty(await TypeNamesInAsync(entries[2].Path));
    }

    [Fact]
    public async Task TheSetIsPruned_ToTheNumberToKeep_OldestFirst()
    {
        await _config.SetAsync(ConfigRepository.ProjectBackupsKey, """{"enabled":true,"keep":2}""", Ct);
        var info = await _session.CreateAsync(In("prune"), "prune", null, Ct);
        await _session.CloseAsync(Ct);

        await ChangeAsync(info.Path, "a");
        await ChangeAsync(info.Path, "b");
        await ChangeAsync(info.Path, "c");

        var entries = _backups.List(info.Path);
        Assert.Equal(2, entries.Count);
        Assert.Equal(["a", "b"], await TypeNamesInAsync(entries[0].Path));
        Assert.Equal(["a"], await TypeNamesInAsync(entries[1].Path));
    }

    [Fact]
    public async Task SwitchedOff_NothingIsBackedUp()
    {
        await _config.SetAsync(ConfigRepository.ProjectBackupsKey, """{"enabled":false,"keep":10}""", Ct);
        var info = await _session.CreateAsync(In("off"), "off", null, Ct);
        await _session.CloseAsync(Ct);

        await ChangeAsync(info.Path, "x");

        Assert.Empty(_backups.List(info.Path));
        Assert.False(Directory.Exists(_backups.DirectoryFor(info.Path)));
    }

    /// <summary>
    /// A damaged file copied into the set would push a good copy out of it, the one thing a backup
    /// must never do. The open itself still goes ahead, as it always has.
    /// </summary>
    [Fact]
    public async Task ADamagedFile_IsNotBackedUp_AndTheEarlierCopiesAreKept()
    {
        await _config.SetAsync(ConfigRepository.ProjectBackupsKey, """{"enabled":true,"keep":1}""", Ct);
        var info = await _session.CreateAsync(In("hurt"), "hurt", null, Ct);
        await using (var connection = await _factory.OpenAsync(Ct))
            await connection.ExecuteAsync("CREATE TABLE t (id INTEGER PRIMARY KEY, blob BLOB); INSERT INTO t (blob) VALUES (randomblob(200000));");
        await _session.CloseAsync(Ct);
        await _session.OpenAsync(info.Path, Ct);
        await _session.CloseAsync(Ct);
        var good = Assert.Single(_backups.List(info.Path));
        byte[] goodBytes = await File.ReadAllBytesAsync(good.Path);

        DatabaseLifecycleHostedServiceTests.ZeroLastPages(info.Path);
        await _session.OpenAsync(info.Path, Ct);

        Assert.NotNull(_health.ProjectProblem);
        var kept = Assert.Single(_backups.List(info.Path));
        Assert.Equal(good.Path, kept.Path);
        Assert.Equal(goodBytes, await File.ReadAllBytesAsync(kept.Path));
    }

    [Fact]
    public async Task ABackup_CannotBeOpenedInPlace()
    {
        var info = await _session.CreateAsync(In("orig"), "orig", null, Ct);
        await _session.CloseAsync(Ct);
        await _session.OpenAsync(info.Path, Ct);
        await _session.CloseAsync(Ct);
        string backup = Assert.Single(_backups.List(info.Path)).Path;

        var refused = await Assert.ThrowsAsync<ProjectFileException>(() => _session.OpenAsync(backup, Ct));

        Assert.Contains("automatic backups", refused.Message);
        Assert.Null(_session.Current);
    }

    [Fact]
    public async Task Restore_OpensACopy_AndLeavesTheBackupAsItWas()
    {
        var info = await _session.CreateAsync(In("orig"), "orig", null, Ct);
        await _session.CloseAsync(Ct);
        await ChangeAsync(info.Path, "kept");
        await ChangeAsync(info.Path, "later");
        // Two copies: the empty file, then the file holding "kept" -- the newest, first.
        var older = _backups.List(info.Path)[0];
        byte[] before = await File.ReadAllBytesAsync(older.Path);

        var restored = await _session.RestoreBackupAsync(older.Path, In("restored"), Ct);

        Assert.Equal(In("restored.tbench"), restored.Path);
        Assert.Equal(restored.Path, _current.Path);
        Assert.Equal(["kept"], (await new ProjectRepository(_factory).ListTypesAsync(restored.Id, Ct)).Select(t => t.Name));
        await _session.CloseAsync(Ct);
        Assert.Equal(before, await File.ReadAllBytesAsync(older.Path));
    }

    [Fact]
    public async Task Restore_RefusesATargetThatExists_AndAFileThatIsNotABackup()
    {
        var info = await _session.CreateAsync(In("orig"), "orig", null, Ct);
        await _session.CloseAsync(Ct);
        await _session.OpenAsync(info.Path, Ct);
        string backup = Assert.Single(_backups.List(info.Path)).Path;

        await Assert.ThrowsAsync<InvalidOperationException>(() => _session.RestoreBackupAsync(backup, info.Path, Ct));
        await Assert.ThrowsAsync<ProjectFileException>(() => _session.RestoreBackupAsync(info.Path, In("elsewhere"), Ct));
        Assert.False(File.Exists(In("elsewhere.tbench")));
    }

    [Fact]
    public async Task BackUpNow_CopiesTheOpenProject_EvenUnchanged_IncludingWhatIsStillInItsWal()
    {
        var info = await _session.CreateAsync(In("now"), "now", null, Ct);
        await new ProjectRepository(_factory).CreateTypeAsync(info.Id, "FftSpectrum", "unsaved-to-main", null, "{}", Ct);
        Assert.True(File.Exists(info.Path + "-wal"));

        var first = await _session.BackUpNowAsync(Ct);
        var second = await _session.BackUpNowAsync(Ct);

        Assert.NotEqual(first.Path, second.Path);
        Assert.Equal(2, _backups.List(info.Path).Count);
        Assert.Equal(["unsaved-to-main"], await TypeNamesInAsync(second.Path));
    }

    [Fact]
    public void TwoProjectsOfOneName_InDifferentFolders_GetSetsOfTheirOwn()
    {
        string a = _backups.DirectoryFor(Path.Combine(_dir, "one", "Test.tbench"));
        string b = _backups.DirectoryFor(Path.Combine(_dir, "two", "Test.tbench"));

        Assert.NotEqual(a, b);
        Assert.StartsWith("Test-", Path.GetFileName(a));
        if (!OperatingSystem.IsLinux())
            Assert.Equal(a, _backups.DirectoryFor(Path.Combine(_dir, "ONE", "test.tbench")), StringComparer.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task ALeftoverPartialFile_IsNeverListed_AndIsClearedByTheNextBackup()
    {
        var info = await _session.CreateAsync(In("p"), "p", null, Ct);
        string dir = _backups.DirectoryFor(info.Path);
        Directory.CreateDirectory(dir);
        string partial = Path.Combine(dir, "p 2026-01-01 00.00.00.tbench.partial");
        await File.WriteAllTextAsync(partial, "half a copy");

        Assert.Empty(_backups.List(info.Path));
        await _session.BackUpNowAsync(Ct);

        Assert.False(File.Exists(partial));
        Assert.Single(_backups.List(info.Path));
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void TheNumberToKeep_IsBounded(int keep, bool valid) =>
        Assert.Equal(valid, new ProjectBackupConfig(Keep: keep).IsValid);

    [Fact]
    public void TheDefault_IsOn_AndKeepsTen()
    {
        Assert.True(ProjectBackupConfig.Default.Enabled);
        Assert.Equal(ProjectBackupConfig.DefaultKeep, ProjectBackupConfig.Default.Keep);
        Assert.Equal(10, ProjectBackupConfig.DefaultKeep);
    }

    /// <summary>
    /// A project replaced by New or deleted from the recent list is copied into its backups first,
    /// which is what the question put to the user says -- so its last state can be restored.
    /// </summary>
    [Fact]
    public async Task Replacing_OrDeletingAProject_KeepsACopyOfItFirst()
    {
        var replaced = await _session.CreateAsync(In("replaced"), "replaced", null, Ct);
        await new ProjectRepository(_factory).CreateTypeAsync(replaced.Id, "FftSpectrum", "before", null, "{}", Ct);
        var deleted = await _session.CreateAsync(In("deleted"), "deleted", null, Ct);
        await new ProjectRepository(_factory).CreateTypeAsync(deleted.Id, "FftSpectrum", "last", null, "{}", Ct);
        await _session.CloseAsync(Ct);

        Assert.True((await _session.InspectTargetAsync(replaced.Path, Ct)).KeepsBackup);

        await _session.CreateAsync(replaced.Path, "new", null, Ct, overwrite: true);
        await _session.CloseAsync(Ct);
        await _session.DeleteProjectFileAsync(deleted.Path, Ct);

        Assert.Equal(["before"], await TypeNamesInAsync(Assert.Single(_backups.List(replaced.Path)).Path));
        Assert.Equal(["last"], await TypeNamesInAsync(Assert.Single(_backups.List(deleted.Path)).Path));
        Assert.False(File.Exists(deleted.Path));
    }

    [Fact]
    public async Task SwitchedOff_AReplacedProjectIsNotCopied_AndTheTargetSaysSo()
    {
        await _config.SetAsync(ConfigRepository.ProjectBackupsKey, """{"enabled":false,"keep":10}""", Ct);
        var info = await _session.CreateAsync(In("plain"), "plain", null, Ct);
        await _session.CloseAsync(Ct);

        Assert.False((await _session.InspectTargetAsync(info.Path, Ct)).KeepsBackup);
        await _session.DeleteProjectFileAsync(info.Path, Ct);

        Assert.Empty(_backups.List(info.Path));
    }
}
