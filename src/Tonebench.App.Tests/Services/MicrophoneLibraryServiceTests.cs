using Microsoft.AspNetCore.Http;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The bench's microphone library and its assignment: importing a REW calibration file, keeping the
/// assignment in step with a rename or a delete, what may change while a run measures through a
/// microphone, and the two documents surviving a restart and a damaged entry.
/// </summary>
public sealed class MicrophoneLibraryServiceTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), $"tonebench-mics-{Guid.NewGuid():N}");
    private readonly string _configPath;
    private readonly MicrophoneSetting _setting = new();

    public MicrophoneLibraryServiceTests()
    {
        Directory.CreateDirectory(_dir);
        _configPath = Path.Combine(_dir, "config.db");
        using var connection = SqliteConnectionFactory
            .OpenAtAsync(_configPath, create: true, CancellationToken.None).GetAwaiter().GetResult();
        new MigrationRunner(MigrationRunner.ConfigResourcePrefix)
            .RunAsync(connection, CancellationToken.None).GetAwaiter().GetResult();
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        Directory.Delete(_dir, recursive: true);
    }

    private ConfigRepository Repository() =>
        new(new ConfigConnectionFactory(new TonebenchConfigDatabaseOptions { Path = _configPath }));

    private MicrophoneLibraryService Service(MicrophoneSetting? setting = null) =>
        new(Repository(), setting ?? _setting, NullLogger<MicrophoneLibraryService>.Instance);

    private string CalFile(string name, string text)
    {
        string path = Path.Combine(_dir, name);
        File.WriteAllText(path, text);
        return path;
    }

    private const string Emm6 =
        "Acme EMM-6 calibration\nSerial: 12345\nSensitivity: 12.5 mV/Pa\n20 -1.5\n1000 0.0\n5000 3.0\n20000 -2.0\n";

    private static MicrophoneLibraryRefusal Refused(Func<Task> action) =>
        Assert.ThrowsAsync<MicrophoneLibraryRefusal>(action).GetAwaiter().GetResult();

    [Fact]
    public async Task AnImport_IsNamedAfterItsFile_AndTakesTheFilesOwnSensitivityAndSerial()
    {
        var answer = await Service().ImportAsync(CalFile("EMM-6 1234.cal", Emm6), null, false, false, CancellationToken.None);

        var entry = Assert.Single(answer.Entries);
        Assert.Equal("EMM-6 1234", entry.Name);
        Assert.Equal(12.5, entry.SensitivityMvPerPa);
        Assert.Equal("12345", entry.Serial);
        Assert.Equal(4, entry.Points.Count);
        Assert.Equal(new MicCalPoint(5000.0, 3.0), entry.Points[2]);

        // A record compares its list by reference, so the rows are compared as a sequence.
        var reread = Assert.Single((await Service().ReadAsync(CancellationToken.None)).Entries);
        Assert.Equal(entry.Points, reread.Points);
        Assert.Equal(entry, reread with { Points = entry.Points });
    }

    [Fact]
    public async Task ImportingOverAName_IsRefused_UnlessReplacing_AndAReplaceKeepsWhatWasTyped()
    {
        var service = Service();
        await service.ImportAsync(CalFile("a.cal", "20 0\n20000 0\n"), "Room mic", false, false, CancellationToken.None);
        await service.UpdateAsync("Room mic", "Room mic", 9.8, "SN-77", "front of the desk", false, CancellationToken.None);

        var refusal = Refused(() => service.ImportAsync(CalFile("b.cal", Emm6), "room MIC", false, false, CancellationToken.None));
        Assert.Equal(StatusCodes.Status409Conflict, refusal.Status);
        Assert.Contains("Room mic", refusal.Message);

        var answer = await service.ImportAsync(CalFile("b.cal", Emm6), "room MIC", true, false, CancellationToken.None);
        var entry = Assert.Single(answer.Entries);
        Assert.Equal("Room mic", entry.Name);
        Assert.Equal(9.8, entry.SensitivityMvPerPa);
        Assert.Equal("front of the desk", entry.Notes);
        Assert.Equal(4, entry.Points.Count);
        // The file carries a serial, and it is the file that knows which capsule this calibration is of.
        Assert.Equal("12345", entry.Serial);
    }

    [Fact]
    public async Task ABadFile_IsRefusedNamingTheFileAndTheLine_AndNothingIsWritten()
    {
        var service = Service();

        var refusal = Refused(() => service.ImportAsync(CalFile("comma.cal", "20 -1,2\n1000 0\n"), null, false, false, CancellationToken.None));

        Assert.Equal(StatusCodes.Status400BadRequest, refusal.Status);
        Assert.StartsWith("comma.cal: Line 1", refusal.Message);
        Assert.Empty((await service.ReadAsync(CancellationToken.None)).Entries);
    }

    [Fact]
    public async Task AMissingFileIsNotFound_AndAHugeOneIsRefusedBeforeItIsRead()
    {
        var service = Service();

        Assert.Equal(StatusCodes.Status404NotFound,
            Refused(() => service.ImportAsync(Path.Combine(_dir, "nope.cal"), null, false, false, CancellationToken.None)).Status);

        string big = Path.Combine(_dir, "big.cal");
        using (var stream = File.Create(big))
            stream.SetLength(MicrophoneLibraryService.MaxFileBytes + 1);
        var refusal = Refused(() => service.ImportAsync(big, null, false, false, CancellationToken.None));
        Assert.Equal(StatusCodes.Status400BadRequest, refusal.Status);
        Assert.Contains("MB", refusal.Message);
    }

    [Fact]
    public async Task TheCap_RefusesANewMicrophone_ButNotAReplacement()
    {
        var entries = Enumerable.Range(0, MicrophoneLibraryConfig.MaxEntries)
            .Select(i => new MicrophoneEntry($"Mic {i}", [new(20.0, 0.0), new(20000.0, 0.0)]))
            .ToList();
        await Repository().SetAsync(
            ConfigRepository.MicrophoneLibraryKey,
            JsonSerializer.Serialize(new MicrophoneLibraryConfig(entries), AppJsonContext.Default.MicrophoneLibraryConfig),
            CancellationToken.None);
        var service = Service();
        string file = CalFile("x.cal", Emm6);

        var refusal = Refused(() => service.ImportAsync(file, "One more", false, false, CancellationToken.None));
        Assert.Contains($"{MicrophoneLibraryConfig.MaxEntries} microphones", refusal.Message);

        var answer = await service.ImportAsync(file, "Mic 3", true, false, CancellationToken.None);
        Assert.Equal(MicrophoneLibraryConfig.MaxEntries, answer.Entries.Count);
    }

    [Fact]
    public async Task ARename_KeepsTheMicrophoneOnItsInput_AndARenameOntoAnotherNameIsRefused()
    {
        var service = Service();
        await service.ImportAsync(CalFile("a.cal", Emm6), "Left mic", false, false, CancellationToken.None);
        await service.ImportAsync(CalFile("b.cal", Emm6), "Spare", false, false, CancellationToken.None);
        await service.SetInputsAsync(true, "left MIC", null, false, CancellationToken.None);

        var answer = await service.UpdateAsync("Left mic", "Desk mic", 12.5, null, null, false, CancellationToken.None);

        Assert.Equal("Desk mic", answer.Inputs.Left);
        Assert.Equal("Desk mic", _setting.ActiveEntryFor(0)?.Name);
        Assert.Equal(["Desk mic", "Spare"], answer.Entries.Select(e => e.Name));

        var refusal = Refused(() => service.UpdateAsync("Desk mic", "spare", null, null, null, false, CancellationToken.None));
        Assert.Equal(StatusCodes.Status409Conflict, refusal.Status);
    }

    [Fact]
    public async Task ADelete_TakesTheMicrophoneOffItsInput()
    {
        var service = Service();
        await service.ImportAsync(CalFile("a.cal", Emm6), "Mic", false, false, CancellationToken.None);
        await service.SetInputsAsync(true, "Mic", "Mic", false, CancellationToken.None);
        Assert.NotNull(_setting.CorrectionFor(1));

        var answer = await service.DeleteAsync("mic", false, CancellationToken.None);

        Assert.Empty(answer.Entries);
        Assert.Null(answer.Inputs.Left);
        Assert.Null(answer.Inputs.Right);
        Assert.Null(_setting.CorrectionFor(0));
        Assert.Null(_setting.CorrectionFor(1));
        Assert.Equal(StatusCodes.Status404NotFound,
            Refused(() => service.DeleteAsync("Mic", false, CancellationToken.None)).Status);
    }

    [Fact]
    public async Task AnInputMayOnlyNameAMicrophoneTheLibraryHolds()
    {
        var refusal = Refused(() => Service().SetInputsAsync(true, "Ghost", null, false, CancellationToken.None));

        Assert.Equal(StatusCodes.Status400BadRequest, refusal.Status);
        Assert.Contains("Ghost", refusal.Message);
    }

    [Fact]
    public async Task SwitchedOff_NoCorrectionIsInForce_ButTheAssignmentIsKept()
    {
        var service = Service();
        await service.ImportAsync(CalFile("a.cal", Emm6), "Mic", false, false, CancellationToken.None);

        await service.SetInputsAsync(false, "Mic", null, false, CancellationToken.None);
        Assert.Null(_setting.CorrectionFor(0));
        Assert.Null(_setting.ActiveEntryFor(0));
        Assert.Equal("Mic", _setting.EntryFor(0)?.Name);

        int before = _setting.Version;
        await service.SetInputsAsync(true, "Mic", null, false, CancellationToken.None);
        Assert.NotNull(_setting.CorrectionFor(0));
        Assert.True(_setting.Version > before);
    }

    [Fact]
    public async Task WhileARunMeasuresThroughAMicrophone_NothingInForceMayMove_ButTheRestOfTheLibraryMay()
    {
        var service = Service();
        await service.ImportAsync(CalFile("a.cal", Emm6), "In use", false, false, CancellationToken.None);
        await service.ImportAsync(CalFile("b.cal", Emm6), "Spare", false, false, CancellationToken.None);
        await service.SetInputsAsync(true, "In use", null, false, CancellationToken.None);
        const bool running = true;

        // What changes the correction in force, or what a dB SPL reading means, is refused...
        Assert.Equal(StatusCodes.Status409Conflict,
            Refused(() => service.SetInputsAsync(true, "Spare", null, running, CancellationToken.None)).Status);
        Assert.Equal(StatusCodes.Status409Conflict,
            Refused(() => service.SetInputsAsync(false, "In use", null, running, CancellationToken.None)).Status);
        Assert.Equal(StatusCodes.Status409Conflict,
            Refused(() => service.DeleteAsync("In use", running, CancellationToken.None)).Status);
        Assert.Equal(StatusCodes.Status409Conflict,
            Refused(() => service.ImportAsync(CalFile("c.cal", Emm6), "In use", true, running, CancellationToken.None)).Status);
        Assert.Equal(StatusCodes.Status409Conflict,
            Refused(() => service.UpdateAsync("In use", "In use", 50.0, null, null, running, CancellationToken.None)).Status);

        // ...and what does not, is not: the same assignment again, a note, a rename, the spare.
        await service.SetInputsAsync(true, "in USE", null, running, CancellationToken.None);
        await service.UpdateAsync("In use", "Front mic", 12.5, null, "a note", running, CancellationToken.None);
        await service.UpdateAsync("Spare", "Spare", 3.0, null, null, running, CancellationToken.None);
        await service.ImportAsync(CalFile("d.cal", Emm6), "New one", false, running, CancellationToken.None);
        var answer = await service.DeleteAsync("Spare", running, CancellationToken.None);

        Assert.Equal("Front mic", answer.Inputs.Left);
        Assert.Equal(["Front mic", "New one"], answer.Entries.Select(e => e.Name));
    }

    [Fact]
    public async Task AnEntryThatWillNotRead_IsKeptAsItIs_AndNamed_RatherThanEmptyingTheLibrary()
    {
        // The filter library's 2026-12-02 fault, from the other side: one unreadable entry made the
        // whole library read as empty, and the next save wrote that over every chain on the bench.
        const string stored =
            "{\"entries\":[{\"name\":\"Broken\",\"points\":[{\"freqHz\":20,\"gainDb\":0}]},"
            + "{\"name\":\"Good\",\"points\":[{\"freqHz\":20,\"gainDb\":0},{\"freqHz\":20000,\"gainDb\":1}]}]}";
        await Repository().SetAsync(ConfigRepository.MicrophoneLibraryKey, stored, CancellationToken.None);
        var service = Service();

        var answer = await service.ImportAsync(CalFile("a.cal", Emm6), "New", false, false, CancellationToken.None);

        Assert.Equal(["Good", "New"], answer.Entries.Select(e => e.Name));
        Assert.Equal(["Broken"], answer.UnreadableNames);
        string? written = await Repository().GetAsync(ConfigRepository.MicrophoneLibraryKey, CancellationToken.None);
        Assert.Contains("\"Broken\"", written);
    }

    [Fact]
    public async Task ADocumentThatDoesNotParse_RefusesEveryWrite_AndIsLeftAlone()
    {
        await Repository().SetAsync(ConfigRepository.MicrophoneLibraryKey, "{ not json", CancellationToken.None);
        var service = Service();

        var refusal = Refused(() => service.ImportAsync(CalFile("a.cal", Emm6), null, false, false, CancellationToken.None));

        Assert.Equal(StatusCodes.Status409Conflict, refusal.Status);
        Assert.True((await service.ReadAsync(CancellationToken.None)).Unparseable);
        Assert.Equal("{ not json", await Repository().GetAsync(ConfigRepository.MicrophoneLibraryKey, CancellationToken.None));
    }

    [Fact]
    public async Task TheAssignmentSurvivesARestart_AndADamagedOneLeavesNoMicrophone()
    {
        var service = Service();
        await service.ImportAsync(CalFile("a.cal", Emm6), "Mic", false, false, CancellationToken.None);
        await service.SetInputsAsync(true, null, "Mic", false, CancellationToken.None);

        var afterRestart = new MicrophoneSetting();
        await Service(afterRestart).LoadAsync(CancellationToken.None);
        Assert.True(afterRestart.Enabled);
        Assert.Null(afterRestart.CorrectionFor(0));
        Assert.Equal(-3.0, afterRestart.CorrectionFor(1)!.CorrectionDb(5000.0), 12);

        await Repository().SetAsync(ConfigRepository.MicrophoneInputsKey, "garbage", CancellationToken.None);
        var damaged = new MicrophoneSetting();
        await Service(damaged).LoadAsync(CancellationToken.None);
        Assert.False(damaged.Enabled);
        Assert.Null(damaged.CorrectionFor(1));
    }

    [Fact]
    public void AnEntryRoundTripsThroughTheAppsOwnJsonContext_PhaseAndAll()
    {
        var entry = new MicrophoneEntry(
            "Mic", [new(20.0, -1.0, 4.5), new(20000.0, 2.0, -12.0)], 11.2, "S1", "n", "C:\\x.cal",
            DateTimeOffset.UnixEpoch, -12.34, 0.75);

        string json = JsonSerializer.Serialize(entry, AppJsonContext.Default.MicrophoneEntry);
        var back = JsonSerializer.Deserialize(json, AppJsonContext.Default.MicrophoneEntry)!;

        Assert.Contains("\"phaseDeg\":4.5", json);
        Assert.Equal(entry.Points, back.Points);
        Assert.Equal(entry with { Points = back.Points }, back);
        Assert.True(back.IsValid);
    }
}
