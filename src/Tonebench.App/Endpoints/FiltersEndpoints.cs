using System.Text.Json;
using System.Text.Json.Nodes;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

/// <summary>
/// What the filter editor cannot work out for itself.
///
/// <para>Every other block kind is arithmetic, so the editor designs its own curve and the
/// agreement fixture pins the two implementations together. A loaded impulse response is the one
/// kind whose coefficients are a <i>file</i>: the browser cannot read one off the bench, and a
/// curve the editor could not draw would leave the one kind with no visible response at all.</para>
///
/// <para><b>So this answers the taps themselves rather than a sampled response</b>, which is the
/// decision worth recording. A response sampled at a few hundred points would be a tenth of the
/// bytes and would make the editor's curve an <i>interpolation</i> of the filter rather than the
/// filter — and then the chain's own curve, which is the product of its blocks, would be a product
/// of one interpolated factor. Handing over the kernel keeps the rule the fixture states: the
/// client's curve is the server's. 2048 doubles is about 40 kB, fetched when the file is chosen and
/// not while anything is being dragged.</para>
/// </summary>
public static class FiltersEndpoints
{
    public static void MapFiltersEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/filters");

        // ---- The library -------------------------------------------------------------------
        //
        // A palette of named patches, kept per bench in the configuration database. Here rather
        // than in ConfigEndpoints because this is a collection rather than a setting, and because
        // every setting in that file pairs its document write with a live-state write, which these
        // do not: nothing in the acquisition path reads the library at all. A chain reaches the
        // device by value through the generator and spectrum-config seams, exactly as before.

        group.MapGet("/library", async (ConfigRepository repo, CancellationToken ct) =>
            Results.Ok((await ReadDocumentAsync(repo, ct)).ToResponse()));

        group.MapPut("/library/{name}", async (
            string name,
            FilterChainRequest request,
            ConfigRepository repo,
            DeviceSessionService session,
            CancellationToken ct) =>
        {
            string trimmed = (name ?? string.Empty).Trim();
            if (trimmed.Length == 0)
                return Results.BadRequest("A saved filter chain needs a name.");

            if (trimmed.Length > FilterChainSpec.MaxNameLength)
            {
                return Results.BadRequest(
                    $"A name cannot be longer than {FilterChainSpec.MaxNameLength} characters.");
            }

            // The patch's own refusals, through the one mapping the generator seam uses — so a
            // chain that cannot be played cannot be saved either, and both answer in the same
            // words.
            // "Saved chain" rather than a channel: a library entry is one patch and belongs to no
            // end of the analyzer until it is loaded into a position.
            if (!GeneratorEndpoints.TryMapFilter(request, "Saved chain", out var chain, out string error))
                return Results.BadRequest(error);

            // TryMapFilter answers null for a chain with no blocks, which is unity: there is
            // nothing to save and a library full of empty entries is worse than a refusal.
            if (chain is null)
                return Results.BadRequest("There is nothing in this patch to save.");

            // An impulse response's path in its stored form -- relative to the project where the
            // file lives with it -- which is the form every other seam that keeps a chain writes.
            // The library was the one that kept whatever path the editor held.
            chain = ImpulseKernelLoader.ForStorage(chain, session.ProjectFilePath)!;

            await LibraryGate.WaitAsync(ct);
            try
            {
                var document = await ReadDocumentAsync(repo, ct);
                if (document.Unparseable)
                    return Results.Conflict(UnparseableRefusal);

                var library = document.Library;
                if (library.For(trimmed) is null && document.Count >= FilterLibraryConfig.MaxEntries)
                {
                    return Results.BadRequest(
                        $"The filter library holds {FilterLibraryConfig.MaxEntries} chains, which is "
                        + "its limit. Delete one to make room.");
                }

                // The entry's own name goes onto the chain, so loading it into a measurement carries
                // its provenance with no second step — and so the stored chain cannot disagree with
                // the entry it sits under.
                var entry = new NamedFilterChain(trimmed, chain with { Name = trimmed }, DateTimeOffset.UtcNow);
                var updated = document with { Library = library.With(entry) };

                await WriteDocumentAsync(repo, updated, ct);
                return Results.Ok(updated.ToResponse());
            }
            finally
            {
                LibraryGate.Release();
            }
        });

        group.MapDelete("/library/{name}", async (
            string name, ConfigRepository repo, CancellationToken ct) =>
        {
            await LibraryGate.WaitAsync(ct);
            try
            {
                var document = await ReadDocumentAsync(repo, ct);
                if (document.Unparseable)
                    return Results.Conflict(UnparseableRefusal);

                if (document.Library.For(name) is null)
                    return Results.NotFound($"There is no saved filter chain called \"{name}\".");

                var updated = document with { Library = document.Library.Without(name) };
                await WriteDocumentAsync(repo, updated, ct);
                return Results.Ok(updated.ToResponse());
            }
            finally
            {
                LibraryGate.Release();
            }
        });

        group.MapPost("/impulse", (
            ImpulseKernelRequest request, DeviceSessionService session) =>
        {
            if (string.IsNullOrWhiteSpace(request.Path))
                return Results.BadRequest("An impulse response block needs a file.");

            if (!EnumParsing.TryParse(
                    request.Channel, ConvolutionChannel.Left, out ConvolutionChannel channel, out string error))
            {
                return Results.BadRequest(error);
            }

            int maxTaps = request.MaxTaps ?? ConvolutionSettings.DefaultMaxTaps;
            if (maxTaps < ConvolutionSettings.MinTapsLimit || maxTaps > ConvolutionSettings.MaxTapsLimit)
            {
                return Results.BadRequest(
                    $"The tap limit must be between {ConvolutionSettings.MinTapsLimit} and "
                    + $"{ConvolutionSettings.MaxTapsLimit}.");
            }

            // The rate the editor is previewing at, falling back to the bench's own: the kernel is
            // resampled, so a curve drawn at one rate is not the curve at another -- which is the
            // whole reason the preview names the rate it is drawn for.
            double rateHz = request.SampleRateHz is { } asked && asked > 0.0
                ? asked
                : session.GeneratorSampleRateHz > 0.0 ? session.GeneratorSampleRateHz : 48000.0;

            var settings = new ConvolutionSettings(
                request.Path, channel, maxTaps, request.Normalise ?? true);

            try
            {
                var kernel = ImpulseKernelLoader.Load(settings, rateHz, session.ProjectFilePath);

                return Results.Ok(new ImpulseKernelResponse(
                    // The stored form, so the editor holds the same path the measurement will.
                    ArbitraryPath.ForStorage(request.Path, session.ProjectFilePath),
                    kernel.Taps,
                    rateHz,
                    kernel.SourceRateHz,
                    kernel.SourceFrames,
                    kernel.Truncated,
                    kernel.FadedTaps,
                    kernel.NormalisationDb,
                    kernel.PeakTapIndex));
            }
            catch (Exception ex) when (ex is WaveFileException or IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest(ex.Message);
            }
        });
    }

    /// <summary>
    /// One read-modify-write of the document at a time. Two saves racing would each read the same
    /// library and the second write would drop the first one's entry — somebody's design work,
    /// lost with a 200 to say it was kept.
    /// </summary>
    private static readonly SemaphoreSlim LibraryGate = new(1, 1);

    private const string UnparseableRefusal =
        "The saved filter chains could not be read, so saving or deleting now would replace every "
        + "one of them. Nothing was changed.";

    /// <summary>The saved chains that can be used, and nothing else — what a caller that only reads wants.</summary>
    public static async Task<FilterLibraryConfig> ReadLibraryAsync(
        ConfigRepository repo, CancellationToken ct) =>
        (await ReadDocumentAsync(repo, ct)).Library;

    /// <summary>
    /// The library as stored, read <b>one entry at a time</b>.
    ///
    /// <para><b>Per entry, which it was not until 2026-12-02.</b> The whole document used to be
    /// deserialized and validated as one, so a single entry that would not read — a hand edit, a
    /// block kind from a newer build — made the library read as <i>empty</i>, and the next save
    /// wrote that empty library plus the one new entry over the document: every other chain gone,
    /// with a 200. Now an entry that does not read is kept <b>as its own JSON</b>, written back
    /// untouched by every save and delete, and named in the answer so the editor can say it is
    /// there. A document that does not parse at all — no entry can be separated from another —
    /// reads as empty and makes every write refuse, which is the one way to answer it that cannot
    /// lose anything.</para>
    /// </summary>
    internal static async Task<LibraryDocument> ReadDocumentAsync(ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.FilterLibraryKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return LibraryDocument.Empty;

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
            return LibraryDocument.Empty with { Unparseable = true };

        var usable = new List<NamedFilterChain>();
        var kept = new List<JsonNode>();
        var keptNames = new List<string>();
        foreach (var node in entries)
        {
            if (node is null)
                continue;

            NamedFilterChain? entry;
            try
            {
                entry = node.Deserialize(AppJsonContext.Default.NamedFilterChain);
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

        return new LibraryDocument(new FilterLibraryConfig(usable), kept, keptNames, Unparseable: false);
    }

    /// <summary>What an entry that could not be read is called, as near as the document says.</summary>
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

    /// <summary>
    /// Writes the usable entries, newest first as <see cref="FilterLibraryConfig.With"/> keeps them,
    /// and then every entry that could not be read, exactly as it was found.
    /// </summary>
    internal static async Task WriteDocumentAsync(ConfigRepository repo, LibraryDocument document, CancellationToken ct)
    {
        var entries = new JsonArray();
        foreach (var entry in document.Library.Entries)
            entries.Add(JsonSerializer.SerializeToNode(entry, AppJsonContext.Default.NamedFilterChain));
        foreach (var node in document.Unreadable)
            entries.Add(node.DeepClone());

        await repo.SetAsync(
            ConfigRepository.FilterLibraryKey,
            new JsonObject { ["entries"] = entries }.ToJsonString(),
            ct);
    }
}

/// <summary>
/// The library document as read: the entries that can be used, the ones that cannot (kept verbatim
/// so a write puts them back), and whether the document could be read at all.
/// </summary>
internal sealed record LibraryDocument(
    FilterLibraryConfig Library,
    IReadOnlyList<JsonNode> Unreadable,
    IReadOnlyList<string> UnreadableNames,
    bool Unparseable)
{
    public static LibraryDocument Empty { get; } = new(FilterLibraryConfig.Default, [], [], Unparseable: false);

    /// <summary>Every entry the document holds, usable or not — what the cap counts.</summary>
    public int Count => Library.Entries.Count + Unreadable.Count;

    public FilterLibraryResponse ToResponse() => new(Library.Entries, UnreadableNames, Unparseable);
}

/// <summary>
/// What the library routes answer: the usable entries, and what the editor has to be told about
/// the rest.
/// </summary>
/// <param name="Entries">The entries that can be loaded, newest saved first.</param>
/// <param name="Unreadable">
/// The names of entries this build could not read — a hand edit, or a block kind from a newer build.
/// They are kept in the document and written back by every save, so they are not lost; they are
/// named so the list can say they are there rather than look shorter than it is.
/// </param>
/// <param name="DocumentUnreadable">
/// True when the document itself would not parse: the list then reads empty and every save and
/// delete refuses, rather than replacing what is there with what this build can see.
/// </param>
public sealed record FilterLibraryResponse(
    IReadOnlyList<NamedFilterChain> Entries,
    IReadOnlyList<string> Unreadable,
    bool DocumentUnreadable);

/// <summary>
/// Which file, read how. <paramref name="SampleRateHz"/> is the rate the editor is previewing at;
/// absent, the bench's own is used.
/// </summary>
public sealed record ImpulseKernelRequest(
    string? Path = null,
    string? Channel = null,
    int? MaxTaps = null,
    bool? Normalise = null,
    double? SampleRateHz = null);

/// <summary>
/// The kernel and what reading the file came to — every figure the card shows, so the card needs no
/// second request to describe what it loaded.
/// </summary>
public sealed record ImpulseKernelResponse(
    string Path,
    double[] Taps,
    double SampleRateHz,
    double SourceRateHz,
    int SourceFrames,
    bool Truncated,
    int FadedTaps,
    double NormalisationDb,
    int PeakTapIndex);
