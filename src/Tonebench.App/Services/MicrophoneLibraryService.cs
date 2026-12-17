using System.Text.Json;
using System.Text.Json.Nodes;
using Tonebench.App.Json;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// A refusal the library routes answer with a status code and a sentence for the user. Thrown by
/// <see cref="MicrophoneLibraryService"/> so the rules live in one place and the endpoints only
/// translate.
/// </summary>
public sealed class MicrophoneLibraryRefusal(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}

/// <summary>What the library routes answer: the library, what could not be read, and the assignment.</summary>
public sealed record MicrophoneLibraryResponse(
    IReadOnlyList<MicrophoneEntry> Entries,
    IReadOnlyList<string> UnreadableNames,
    bool Unparseable,
    MicrophoneInputsConfig Inputs,
    int MaxEntries);

/// <summary>
/// The bench's microphones: importing a calibration file, editing and deleting an entry, and saying
/// which microphone is on which input. The two config documents are the durable copy and
/// <see cref="MicrophoneSetting"/> the live one, and every write here updates both, in one place,
/// behind one gate.
///
/// <para><b>The library is read one entry at a time</b>, the filter library's lesson of
/// 2026-12-02 applied from the start: a single entry that will not read — a hand edit, a field a
/// newer build added — must not make the library read as empty, or the next import writes that
/// empty library over every calibration on the bench with a 200. An unreadable entry is kept as its
/// own JSON, written back untouched by every write, and named in the answer. A document that does
/// not parse at all makes every write refuse.</para>
///
/// <para><b>A rename and a delete keep the assignment in step</b>, because the assignment names an
/// entry: a renamed microphone stays on its input, and a deleted one comes off it.</para>
///
/// <para><b>While a measurement runs, nothing that changes the correction in force may move.</b>
/// <c>runActive</c> is the caller's answer to "is a run (or a run list) holding the bench"; a
/// change that touches only microphones nobody is measuring through is still allowed, so the
/// library can be tidied during a long run.</para>
/// </summary>
public sealed class MicrophoneLibraryService(
    ConfigRepository repo, MicrophoneSetting setting, ILogger<MicrophoneLibraryService> logger)
{
    /// <summary>
    /// The largest file an import reads. A calibration file is a few kilobytes; one a thousand times
    /// that is not one, and reading it whole would put it on the large-object heap for nothing.
    /// </summary>
    public const long MaxFileBytes = 2L * 1024 * 1024;

    public const string RunningMessage =
        "A measurement is running through this microphone — stop it before changing the microphone's "
        + "calibration or which input it is on.";

    private const string UnparseableRefusal =
        "The microphone library could not be read, so changing it now would replace every entry in "
        + "it. Nothing was changed.";

    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<MicrophoneLibraryResponse> ReadAsync(CancellationToken ct)
    {
        var document = await ReadDocumentAsync(ct);
        var inputs = await ReadInputsAsync(ct);
        return Respond(document, inputs);
    }

    /// <summary>
    /// Reads the calibration file at <paramref name="path"/> into the library under
    /// <paramref name="name"/> (the file's own name when none is given). An existing entry of that
    /// name is refused unless <paramref name="replace"/> is set, and then only its rows and what the
    /// file says are replaced: the sensitivity and the notes somebody typed are kept.
    /// </summary>
    public async Task<MicrophoneLibraryResponse> ImportAsync(
        string? path, string? name, bool replace, bool runActive, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(path))
            throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest, "Choose a calibration file to import.");
        if (!File.Exists(path))
            throw new MicrophoneLibraryRefusal(StatusCodes.Status404NotFound, $"There is no file at {path}.");

        long length = new FileInfo(path).Length;
        if (length > MaxFileBytes)
        {
            throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest,
                $"{Path.GetFileName(path)} is {length / 1024.0 / 1024.0:0.0} MB. A calibration file is a few kilobytes, "
                + "so this is probably not one.");
        }

        MicCalFile file;
        try
        {
            file = MicCalFileParser.Parse(await File.ReadAllTextAsync(path, ct));
        }
        catch (FormatException ex)
        {
            throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest, $"{Path.GetFileName(path)}: {ex.Message}");
        }

        string trimmed = (string.IsNullOrWhiteSpace(name) ? Path.GetFileNameWithoutExtension(path) : name).Trim();
        RequireName(trimmed);

        double? fileSensitivity = file.SensitivityMvPerPa is { } mv && MicrophoneEntry.IsSensitivityInRange(mv) ? mv : null;

        await _gate.WaitAsync(ct);
        try
        {
            var document = await ReadDocumentAsync(ct);
            if (document.Unparseable)
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, UnparseableRefusal);
            var inputs = await ReadInputsAsync(ct);

            var existing = document.Library.For(trimmed);
            if (existing is not null && !replace)
            {
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict,
                    $"There is already a microphone called {existing.Name}. Replace its calibration, or import this "
                    + "file under another name.");
            }
            if (existing is null && document.Count >= MicrophoneLibraryConfig.MaxEntries)
            {
                throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest,
                    $"The library holds {MicrophoneLibraryConfig.MaxEntries} microphones, which is its limit. "
                    + "Delete one to make room.");
            }
            if (existing is not null && runActive && IsInForce(existing.Name, inputs))
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, RunningMessage);

            var entry = existing is null
                ? new MicrophoneEntry(
                    trimmed, file.Points, fileSensitivity, file.Serial, Notes: null,
                    Path.GetFullPath(path), DateTimeOffset.UtcNow, file.SensitivityDbfs, file.SensFactorDb)
                : existing with
                {
                    Points = file.Points,
                    SensitivityMvPerPa = existing.SensitivityMvPerPa ?? fileSensitivity,
                    Serial = file.Serial ?? existing.Serial,
                    SourcePath = Path.GetFullPath(path),
                    ImportedUtc = DateTimeOffset.UtcNow,
                    FileSensitivityDbfs = file.SensitivityDbfs,
                    FileSensFactorDb = file.SensFactorDb,
                };

            document = document with { Library = document.Library.With(entry) };
            await WriteDocumentAsync(document, ct);
            Apply(document.Library, inputs);

            logger.LogInformation(
                "Microphone {Name} {Action} from {Path}: {Count} points{Phase}, {Low}–{High} Hz, sensitivity {Sensitivity}",
                entry.Name, existing is null ? "imported" : "re-imported", path, entry.Points.Count,
                file.HasPhase ? " with phase" : string.Empty, entry.Points[0].FreqHz, entry.Points[^1].FreqHz,
                entry.SensitivityMvPerPa is { } s ? $"{s:0.###} mV/Pa" : "not given");
            return Respond(document, inputs);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Replaces the fields a user edits on the entry called <paramref name="name"/>: its name, its
    /// sensitivity, its serial number and its notes. A rename keeps the microphone on its input.
    /// </summary>
    public async Task<MicrophoneLibraryResponse> UpdateAsync(
        string? name, string? newName, double? sensitivityMvPerPa, string? serial, string? notes,
        bool runActive, CancellationToken ct)
    {
        string trimmed = (newName ?? string.Empty).Trim();
        RequireName(trimmed);
        if (sensitivityMvPerPa is { } mv && !MicrophoneEntry.IsSensitivityInRange(mv))
        {
            throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest,
                $"A sensitivity of {mv.ToString("G3", System.Globalization.CultureInfo.InvariantCulture)} mV/Pa is outside {MicrophoneEntry.MinSensitivityMvPerPa} to "
                + $"{MicrophoneEntry.MaxSensitivityMvPerPa:0} mV/Pa — check the unit: a measurement microphone is "
                + "usually between 1 and 100 mV/Pa.");
        }
        string? trimmedNotes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        if (trimmedNotes is { Length: > MicrophoneEntry.MaxNotesLength })
        {
            throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest,
                $"Notes cannot be longer than {MicrophoneEntry.MaxNotesLength} characters.");
        }

        await _gate.WaitAsync(ct);
        try
        {
            var document = await ReadDocumentAsync(ct);
            if (document.Unparseable)
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, UnparseableRefusal);
            var inputs = await ReadInputsAsync(ct);

            var existing = document.Library.For(name)
                ?? throw new MicrophoneLibraryRefusal(StatusCodes.Status404NotFound, $"There is no microphone called {name}.");
            if (!existing.Matches(trimmed) && document.Library.For(trimmed) is { } clash)
            {
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict,
                    $"There is already a microphone called {clash.Name}.");
            }
            // A rename leaves the correction alone; a sensitivity changes what a dB SPL reading means.
            bool sensitivityChanges = existing.SensitivityMvPerPa != sensitivityMvPerPa;
            if (runActive && sensitivityChanges && IsInForce(existing.Name, inputs))
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, RunningMessage);

            var entry = existing with
            {
                Name = trimmed,
                SensitivityMvPerPa = sensitivityMvPerPa,
                Serial = string.IsNullOrWhiteSpace(serial) ? null : serial.Trim(),
                Notes = trimmedNotes,
            };

            document = document with { Library = document.Library.Replacing(existing.Name, entry) };
            var renamedInputs = inputs with
            {
                Left = existing.Matches(inputs.Left) ? entry.Name : inputs.Left,
                Right = existing.Matches(inputs.Right) ? entry.Name : inputs.Right,
            };

            await WriteDocumentAsync(document, ct);
            if (renamedInputs != inputs)
                await WriteInputsAsync(renamedInputs, ct);
            Apply(document.Library, renamedInputs);
            return Respond(document, renamedInputs);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Deletes the entry called <paramref name="name"/> and takes it off any input it was on.</summary>
    public async Task<MicrophoneLibraryResponse> DeleteAsync(string? name, bool runActive, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            var document = await ReadDocumentAsync(ct);
            if (document.Unparseable)
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, UnparseableRefusal);
            var inputs = await ReadInputsAsync(ct);

            var existing = document.Library.For(name)
                ?? throw new MicrophoneLibraryRefusal(StatusCodes.Status404NotFound, $"There is no microphone called {name}.");
            if (runActive && IsInForce(existing.Name, inputs))
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, RunningMessage);

            document = document with { Library = document.Library.Without(existing.Name) };
            var clearedInputs = inputs with
            {
                Left = existing.Matches(inputs.Left) ? null : inputs.Left,
                Right = existing.Matches(inputs.Right) ? null : inputs.Right,
            };

            await WriteDocumentAsync(document, ct);
            if (clearedInputs != inputs)
                await WriteInputsAsync(clearedInputs, ct);
            Apply(document.Library, clearedInputs);
            logger.LogInformation("Microphone {Name} deleted", existing.Name);
            return Respond(document, clearedInputs);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Sets whether the correction is on and which microphone is on each input; null or blank is
    /// none. A name the library does not hold is refused rather than stored.
    /// </summary>
    public async Task<MicrophoneLibraryResponse> SetInputsAsync(
        bool enabled, string? left, string? right, bool runActive, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            var document = await ReadDocumentAsync(ct);
            var inputs = await ReadInputsAsync(ct);
            if (document.Unparseable && (!string.IsNullOrWhiteSpace(left) || !string.IsNullOrWhiteSpace(right)))
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, UnparseableRefusal);

            string? Resolve(string? asked) =>
                string.IsNullOrWhiteSpace(asked)
                    ? null
                    : (document.Library.For(asked)
                        ?? throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest,
                            $"There is no microphone called {asked.Trim()}.")).Name;

            var updated = new MicrophoneInputsConfig(enabled, Resolve(left), Resolve(right));
            if (Effective(updated, document.Library) == Effective(inputs, document.Library))
            {
                // Nothing in force moves, so a run is no reason to refuse; only the stored names may.
                await WriteInputsAsync(updated, ct);
                Apply(document.Library, updated);
                return Respond(document, updated);
            }
            if (runActive)
                throw new MicrophoneLibraryRefusal(StatusCodes.Status409Conflict, RunningMessage);

            await WriteInputsAsync(updated, ct);
            Apply(document.Library, updated);
            logger.LogInformation(
                "Microphone correction {State}: left {Left}, right {Right}",
                updated.Enabled ? "on" : "off", updated.Left ?? "none", updated.Right ?? "none");
            return Respond(document, updated);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Loads the assignment at startup. Never throws: a damaged document leaves the bench with no
    /// microphone and is logged, the way a missing device does not abort startup.
    /// </summary>
    public async Task LoadAsync(CancellationToken ct)
    {
        try
        {
            var document = await ReadDocumentAsync(ct);
            var inputs = await ReadInputsAsync(ct);
            if (document.UnreadableNames.Count > 0)
            {
                logger.LogWarning(
                    "Microphone library: {Count} entries could not be read and are kept as they are: {Names}",
                    document.UnreadableNames.Count, string.Join(", ", document.UnreadableNames));
            }
            Apply(document.Library, inputs);
            if (inputs.Enabled)
            {
                logger.LogInformation(
                    "Microphone correction on: left {Left}, right {Right}",
                    setting.EntryFor(0)?.Name ?? "none", setting.EntryFor(1)?.Name ?? "none");
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "The microphone assignment could not be loaded; no microphone is applied");
        }
    }

    private void Apply(MicrophoneLibraryConfig library, MicrophoneInputsConfig inputs) =>
        setting.Set(inputs.Enabled, library.For(inputs.Left), library.For(inputs.Right));

    private static (bool, string?, string?) Effective(MicrophoneInputsConfig inputs, MicrophoneLibraryConfig library) =>
        inputs.Enabled
            ? (true, library.For(inputs.Left)?.Name, library.For(inputs.Right)?.Name)
            : (false, null, null);

    private static bool IsInForce(string name, MicrophoneInputsConfig inputs) =>
        inputs.Enabled
        && (string.Equals(inputs.Left, name, StringComparison.OrdinalIgnoreCase)
            || string.Equals(inputs.Right, name, StringComparison.OrdinalIgnoreCase));

    private static void RequireName(string name)
    {
        if (name.Length == 0)
            throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest, "A microphone needs a name.");
        if (name.Length > MicrophoneEntry.MaxNameLength)
        {
            throw new MicrophoneLibraryRefusal(StatusCodes.Status400BadRequest,
                $"A name cannot be longer than {MicrophoneEntry.MaxNameLength} characters.");
        }
    }

    private static MicrophoneLibraryResponse Respond(MicrophoneDocument document, MicrophoneInputsConfig inputs) =>
        new(document.Library.Entries,
            document.UnreadableNames,
            document.Unparseable,
            // The names as the library spells them, and none where the library no longer holds one.
            inputs with { Left = document.Library.For(inputs.Left)?.Name, Right = document.Library.For(inputs.Right)?.Name },
            MicrophoneLibraryConfig.MaxEntries);

    private async Task<MicrophoneInputsConfig> ReadInputsAsync(CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.MicrophoneInputsKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return MicrophoneInputsConfig.Default;
        try
        {
            return JsonSerializer.Deserialize(stored, AppJsonContext.Default.MicrophoneInputsConfig) ?? MicrophoneInputsConfig.Default;
        }
        catch (JsonException)
        {
            return MicrophoneInputsConfig.Default;
        }
    }

    private Task WriteInputsAsync(MicrophoneInputsConfig inputs, CancellationToken ct) =>
        repo.SetAsync(
            ConfigRepository.MicrophoneInputsKey,
            JsonSerializer.Serialize(inputs, AppJsonContext.Default.MicrophoneInputsConfig),
            ct);

    /// <summary>The library as stored, read one entry at a time — see the class remarks.</summary>
    internal async Task<MicrophoneDocument> ReadDocumentAsync(CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.MicrophoneLibraryKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return MicrophoneDocument.Empty;

        JsonArray? entries;
        try
        {
            entries = (JsonNode.Parse(stored) as JsonObject)?["entries"] as JsonArray;
        }
        catch (JsonException)
        {
            entries = null;
        }

        if (entries is null)
            return MicrophoneDocument.Empty with { Unparseable = true };

        var usable = new List<MicrophoneEntry>();
        var kept = new List<JsonNode>();
        var keptNames = new List<string>();
        foreach (var node in entries)
        {
            if (node is null)
                continue;

            MicrophoneEntry? entry;
            try
            {
                entry = node.Deserialize(AppJsonContext.Default.MicrophoneEntry);
            }
            catch (Exception ex) when (ex is JsonException or NotSupportedException or InvalidOperationException)
            {
                entry = null;
            }

            if (entry is { IsValid: true } && usable.All(e => !e.Matches(entry.Name)))
            {
                usable.Add(entry);
                continue;
            }

            kept.Add(node.DeepClone());
            keptNames.Add(NameOf(node));
        }

        return new MicrophoneDocument(new MicrophoneLibraryConfig(usable), kept, keptNames, Unparseable: false);
    }

    private static string NameOf(JsonNode node)
    {
        try
        {
            if (node is JsonObject obj && obj["name"] is JsonValue value
                && value.TryGetValue(out string? name) && !string.IsNullOrWhiteSpace(name))
            {
                return name.Trim();
            }
        }
        catch (InvalidOperationException)
        {
            // A name that is not a string falls through to the placeholder below.
        }

        return "(unnamed)";
    }

    private async Task WriteDocumentAsync(MicrophoneDocument document, CancellationToken ct)
    {
        var entries = new JsonArray();
        foreach (var entry in document.Library.Entries)
            entries.Add(JsonSerializer.SerializeToNode(entry, AppJsonContext.Default.MicrophoneEntry));
        foreach (var node in document.Unreadable)
            entries.Add(node.DeepClone());

        await repo.SetAsync(
            ConfigRepository.MicrophoneLibraryKey,
            new JsonObject { ["entries"] = entries }.ToJsonString(),
            ct);
    }
}

/// <summary>
/// The library document as read: the usable entries, the ones that could not be read (kept verbatim
/// so a write puts them back), and whether the document could be read at all.
/// </summary>
internal sealed record MicrophoneDocument(
    MicrophoneLibraryConfig Library,
    IReadOnlyList<JsonNode> Unreadable,
    IReadOnlyList<string> UnreadableNames,
    bool Unparseable)
{
    public static MicrophoneDocument Empty { get; } = new(MicrophoneLibraryConfig.Default, [], [], Unparseable: false);

    /// <summary>Every entry the document holds, usable or not — what the cap counts.</summary>
    public int Count => Library.Entries.Count + Unreadable.Count;
}
