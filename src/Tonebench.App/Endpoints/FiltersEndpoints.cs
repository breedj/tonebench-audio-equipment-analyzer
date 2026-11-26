using System.Text.Json;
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
            Results.Ok(await ReadLibraryAsync(repo, ct)));

        group.MapPut("/library/{name}", async (
            string name, FilterChainRequest request, ConfigRepository repo, CancellationToken ct) =>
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

            var library = await ReadLibraryAsync(repo, ct);
            if (library.For(trimmed) is null && library.IsFull)
            {
                return Results.BadRequest(
                    $"The filter library holds {FilterLibraryConfig.MaxEntries} chains, which is "
                    + "its limit. Delete one to make room.");
            }

            // The entry's own name goes onto the chain, so loading it into a measurement carries
            // its provenance with no second step — and so the stored chain cannot disagree with
            // the entry it sits under.
            var entry = new NamedFilterChain(trimmed, chain with { Name = trimmed }, DateTimeOffset.UtcNow);
            var updated = library.With(entry);

            await repo.SetAsync(
                ConfigRepository.FilterLibraryKey,
                JsonSerializer.Serialize(updated, AppJsonContext.Default.FilterLibraryConfig),
                ct);

            return Results.Ok(updated);
        });

        group.MapDelete("/library/{name}", async (
            string name, ConfigRepository repo, CancellationToken ct) =>
        {
            var library = await ReadLibraryAsync(repo, ct);
            if (library.For(name) is null)
                return Results.NotFound($"There is no saved filter chain called \"{name}\".");

            var updated = library.Without(name);
            await repo.SetAsync(
                ConfigRepository.FilterLibraryKey,
                JsonSerializer.Serialize(updated, AppJsonContext.Default.FilterLibraryConfig),
                ct);

            return Results.Ok(updated);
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
    /// The saved chains, or an empty library. A document that will not parse, or one a hand edit has
    /// made invalid, reads as empty rather than throwing — the house rule every
    /// <c>ConfigEndpoints</c> reader follows, and the right one here: a library nobody can open is a
    /// worse answer than one that looks empty and can be written again.
    /// </summary>
    public static async Task<FilterLibraryConfig> ReadLibraryAsync(
        ConfigRepository repo, CancellationToken ct)
    {
        string? stored = await repo.GetAsync(ConfigRepository.FilterLibraryKey, ct);
        if (string.IsNullOrWhiteSpace(stored))
            return FilterLibraryConfig.Default;

        try
        {
            var library = JsonSerializer.Deserialize(stored, AppJsonContext.Default.FilterLibraryConfig);
            return library is { IsValid: true } ? library : FilterLibraryConfig.Default;
        }
        catch (JsonException)
        {
            return FilterLibraryConfig.Default;
        }
    }
}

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
