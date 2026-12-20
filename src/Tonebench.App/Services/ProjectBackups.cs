using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Tonebench.Data;

namespace Tonebench.App.Services;

/// <summary>
/// Whether a project is backed up when it is opened, and how many copies of it are kept.
///
/// <para>A config-database document like <see cref="TrashRetentionConfig"/>, and for the same
/// reason: a policy about this bench's disk, not about the project, so a project file copied to
/// another machine carries none of it.</para>
/// </summary>
/// <param name="Enabled">On by default: a safety net that has to be switched on is one nobody has the day it is needed.</param>
/// <param name="Keep">Copies kept per project, newest first; the oldest go once there are more.</param>
// The literal 10 rather than DefaultKeep, for the reason TrashRetentionConfig gives.
public sealed record ProjectBackupConfig(bool Enabled = true, int Keep = 10)
{
    public const int DefaultKeep = 10;
    public const int MinKeep = 1;
    public const int MaxKeep = 100;

    public static ProjectBackupConfig Default { get; } = new();

    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsValid => Keep >= MinKeep && Keep <= MaxKeep;
}

/// <summary>One backup file.</summary>
public sealed record ProjectBackupEntry(string Path, string FileName, DateTimeOffset CreatedUtc, long Bytes);

/// <summary>The backups of one project file, newest first.</summary>
/// <param name="ProjectPath">The project file they are copies of, as it was when the newest was made.</param>
/// <param name="ProjectName">The project's name in the newest copy.</param>
public sealed record ProjectBackupSet(
    string Directory, string ProjectPath, string ProjectName, IReadOnlyList<ProjectBackupEntry> Entries);

/// <summary>
/// Automatic copies of project files, taken when a project is opened.
///
/// <para><b>Under the app's data folder, never beside the project.</b> A project is wherever the
/// user put it, and on this bench that is OneDrive: a copy written beside it would be uploaded,
/// ten times over, and would turn up in the project browser beside the file it is a copy of. Each
/// project gets a folder of its own, named after the file plus a short hash of its full path, so
/// two projects called <c>Test.tbench</c> in different folders do not share — and so prune — one
/// set.</para>
///
/// <para><b>SQLite's online backup, not a file copy.</b> The same reason Save As uses it: it reads
/// through the <c>-wal</c>, so a project closed by a crash is copied with what it holds rather than
/// without it, and a copy of the open project is consistent while a save is landing.</para>
///
/// <para><b>Only when the file changed.</b> Opening a project every day for a week must not push
/// the copies that are worth having out of the set with seven identical ones. What the last backup
/// saw is recorded in the set's <c>backup-set.json</c> as the file's (and its <c>-wal</c>'s) size
/// and write time, and a backup is taken only when those differ — compared for equality, never as
/// "newer than", so a clock that moved or a file synced from another machine still counts as a
/// change.</para>
///
/// <para>A backup is written under a <c>.partial</c> name and renamed when it is complete, so a set
/// never holds a half-written file under a name that reads as a good one.</para>
/// </summary>
public sealed class ProjectBackups(string rootDirectory, TimeProvider? clock = null)
{
    private const string ManifestName = "backup-set.json";
    private const string PartialSuffix = ".partial";
    private readonly TimeProvider _clock = clock ?? TimeProvider.System;

    public string RootDirectory { get; } = Path.GetFullPath(rootDirectory);

    /// <summary>The folder holding <paramref name="projectPath"/>'s backups. Not created here.</summary>
    public string DirectoryFor(string projectPath)
    {
        string full = Path.GetFullPath(projectPath);
        // The hash follows the file system's own case rule, which is what RecentProjects compares
        // paths with: on Windows C:\X.tbench and c:\x.tbench are one file and must be one set.
        string key = OperatingSystem.IsLinux() ? full : full.ToUpperInvariant();
        string hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)))[..8].ToLowerInvariant();
        return Path.Combine(RootDirectory, $"{SafeStem(full)}-{hash}");
    }

    /// <summary>Whether <paramref name="path"/> is inside the backups folder, i.e. is one of the copies.</summary>
    public bool IsBackup(string path)
    {
        string full = Path.GetFullPath(path);
        string root = RootDirectory.EndsWith(Path.DirectorySeparatorChar) ? RootDirectory : RootDirectory + Path.DirectorySeparatorChar;
        return full.StartsWith(root, OperatingSystem.IsLinux() ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Whether the file differs from what the newest backup was taken of — true when there is no
    /// backup yet, or the record of the last one is missing or unreadable.
    /// </summary>
    public bool HasChangedSinceLastBackup(string projectPath)
    {
        string dir = DirectoryFor(projectPath);
        if (ListEntries(dir).Count == 0)
            return true;
        var manifest = ReadManifest(dir);
        return manifest is null || manifest.Stamp != StampOf(projectPath);
    }

    /// <summary>
    /// Copies <paramref name="projectPath"/> into its set and prunes the set to <paramref name="keep"/>
    /// copies. The file need not be open; it must exist.
    /// </summary>
    public async Task<ProjectBackupEntry> CreateAsync(string projectPath, int keep, CancellationToken ct)
    {
        string full = Path.GetFullPath(projectPath);
        string dir = DirectoryFor(full);
        Directory.CreateDirectory(dir);
        DeleteLeftoverPartials(dir);

        // Taken before the copy: a save landing during it makes the next open copy again, which
        // is the right way round — the other order could record a change as already copied.
        var stamp = StampOf(full);
        DateTimeOffset now = _clock.GetUtcNow();
        string target = UniqueName(dir, $"{SafeStem(full)} {now.ToLocalTime():yyyy-MM-dd HH.mm.ss}");
        string partial = target + PartialSuffix;

        string name;
        try
        {
            await using (var from = await SqliteConnectionFactory.OpenAtAsync(full, create: false, ct))
            {
                name = await ReadProjectNameAsync(from) ?? Path.GetFileNameWithoutExtension(full);
                // Unpooled and plain, as Save As does it: a pooled handle would keep the copy open
                // (and on Windows, undeletable and unrenamable), and a destination already in WAL
                // refuses to take the source's page size.
                await using var to = new SqliteConnection(new SqliteConnectionStringBuilder
                {
                    DataSource = partial,
                    Mode = SqliteOpenMode.ReadWriteCreate,
                    Pooling = false,
                }.ToString());
                await to.OpenAsync(ct);
                from.BackupDatabase(to);
            }

            File.Move(partial, target);
        }
        catch
        {
            TryDelete(partial);
            throw;
        }

        File.SetLastWriteTimeUtc(target, now.UtcDateTime);
        WriteManifest(dir, new Manifest(full, name, stamp));
        Prune(dir, keep);
        var info = new FileInfo(target);
        return new ProjectBackupEntry(target, info.Name, now, info.Length);
    }

    /// <summary>The backups of one project, newest first; empty when it has none.</summary>
    public IReadOnlyList<ProjectBackupEntry> List(string projectPath) => ListEntries(DirectoryFor(projectPath));

    /// <summary>Every set under the backups folder, the one with the newest copy first.</summary>
    public IReadOnlyList<ProjectBackupSet> ListAll()
    {
        if (!Directory.Exists(RootDirectory))
            return [];

        var sets = new List<ProjectBackupSet>();
        foreach (string dir in Directory.EnumerateDirectories(RootDirectory))
        {
            var entries = ListEntries(dir);
            if (entries.Count == 0)
                continue;
            var manifest = ReadManifest(dir);
            string folder = Path.GetFileName(dir);
            sets.Add(new ProjectBackupSet(
                dir, manifest?.ProjectPath ?? "", manifest?.ProjectName ?? folder, entries));
        }

        return [.. sets.OrderByDescending(s => s.Entries[0].CreatedUtc)];
    }

    // ---- internals -------------------------------------------------------------------------------

    private sealed record Stamp(long MainBytes, long MainWriteTicks, long WalBytes, long WalWriteTicks);

    private sealed record Manifest(string ProjectPath, string ProjectName, Stamp Stamp);

    /// <summary>
    /// The file's size and write time, and its <c>-wal</c>'s — but only a <c>-wal</c> that holds
    /// something. An empty one carries no data and is re-created, with a new write time, by every
    /// connection that opens the file: the open's own <c>quick_check</c> leaves one behind just
    /// before the backup is considered, so counting it made every open of an unchanged project
    /// look like a change.
    /// </summary>
    private static Stamp StampOf(string path)
    {
        var main = new FileInfo(path);
        var wal = new FileInfo(path + "-wal");
        bool walHoldsData = wal.Exists && wal.Length > 0;
        return new Stamp(
            main.Exists ? main.Length : -1, main.Exists ? main.LastWriteTimeUtc.Ticks : 0,
            walHoldsData ? wal.Length : 0, walHoldsData ? wal.LastWriteTimeUtc.Ticks : 0);
    }

    private static IReadOnlyList<ProjectBackupEntry> ListEntries(string dir)
    {
        if (!Directory.Exists(dir))
            return [];

        // Ordered by the time each copy was written, which CreateAsync sets exactly, rather than by
        // name: the name carries local time, which runs backwards once a year.
        return [.. new DirectoryInfo(dir).EnumerateFiles("*" + ProjectPaths.Extension)
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .ThenByDescending(f => f.Name, StringComparer.Ordinal)
            .Select(f => new ProjectBackupEntry(
                f.FullName, f.Name, new DateTimeOffset(f.LastWriteTimeUtc, TimeSpan.Zero), f.Length))];
    }

    private static void Prune(string dir, int keep)
    {
        foreach (var old in ListEntries(dir).Skip(Math.Max(ProjectBackupConfig.MinKeep, keep)))
            TryDelete(old.Path);
    }

    private static void DeleteLeftoverPartials(string dir)
    {
        foreach (string partial in Directory.EnumerateFiles(dir, "*" + PartialSuffix))
            TryDelete(partial);
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path))
                File.Delete(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // A copy somebody has open elsewhere: it goes next time rather than failing this one.
        }
    }

    private static string UniqueName(string dir, string stem)
    {
        string candidate = Path.Combine(dir, stem + ProjectPaths.Extension);
        for (int n = 2; File.Exists(candidate); n++)
            candidate = Path.Combine(dir, $"{stem} ({n}){ProjectPaths.Extension}");
        return candidate;
    }

    private static string SafeStem(string fullPath)
    {
        string stem = Path.GetFileNameWithoutExtension(fullPath);
        var invalid = Path.GetInvalidFileNameChars();
        var safe = new StringBuilder(stem.Length);
        foreach (char c in stem)
            safe.Append(Array.IndexOf(invalid, c) >= 0 ? '_' : c);
        return safe.Length == 0 ? "project" : safe.ToString();
    }

    private static async Task<string?> ReadProjectNameAsync(SqliteConnection connection)
    {
        try
        {
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT name FROM project ORDER BY id LIMIT 1;";
            return await command.ExecuteScalarAsync() as string;
        }
        catch (SqliteException)
        {
            return null;
        }
    }

    // Written and read by hand rather than serialized: Tonebench.Data has no source-generated JSON
    // context, and the published build is trimmed, where reflection-based serialization is off.
    private static void WriteManifest(string dir, Manifest manifest)
    {
        using var stream = File.Create(Path.Combine(dir, ManifestName));
        using var writer = new Utf8JsonWriter(stream, new JsonWriterOptions { Indented = true });
        writer.WriteStartObject();
        writer.WriteString("projectPath", manifest.ProjectPath);
        writer.WriteString("projectName", manifest.ProjectName);
        writer.WriteNumber("mainBytes", manifest.Stamp.MainBytes);
        writer.WriteNumber("mainWriteTicks", manifest.Stamp.MainWriteTicks);
        writer.WriteNumber("walBytes", manifest.Stamp.WalBytes);
        writer.WriteNumber("walWriteTicks", manifest.Stamp.WalWriteTicks);
        writer.WriteEndObject();
    }

    private static Manifest? ReadManifest(string dir)
    {
        string path = Path.Combine(dir, ManifestName);
        if (!File.Exists(path))
            return null;
        try
        {
            using var document = JsonDocument.Parse(File.ReadAllBytes(path));
            var root = document.RootElement;
            return new Manifest(
                root.GetProperty("projectPath").GetString() ?? "",
                root.GetProperty("projectName").GetString() ?? "",
                new Stamp(
                    root.GetProperty("mainBytes").GetInt64(), root.GetProperty("mainWriteTicks").GetInt64(),
                    root.GetProperty("walBytes").GetInt64(), root.GetProperty("walWriteTicks").GetInt64()));
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or FormatException or IOException)
        {
            return null;
        }
    }
}
