using System.Text.Json;
using Microsoft.Data.Sqlite;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

public static class ProjectsEndpoints
{
    public static void MapProjectsEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/projects");

        // The project itself — one per file — is ProjectSessionEndpoints' business (/api/project);
        // this group is its measurement types, addressed by the project id the file holds.
        group.MapGet("/{id:long}/measurement-types", async (long id, ProjectRepository repo, CancellationToken ct) =>
        {
            var types = await repo.ListTypesAsync(id, ct);
            return Results.Ok(types.Select(ToResponse));
        });

        // An omitted ParamsJson defaults to a snapshot of whatever the pipeline/device is currently
        // configured to — every FftSpectrumParameters property is required, so an empty object
        // would fail to deserialize the first time ApplyAsync tried to load this type back, making
        // "Apply" useless for anything created without params. Staged carries the generator/
        // acquisition/range fields the UI has edited but not yet pushed to the device (see
        // AcquisitionPanel's "stage until Run" panel) — without it, saving before ever pressing Run
        // would silently persist stale defaults instead of what's actually showing on screen.
        group.MapPost("/{id:long}/measurement-types", async (
            long id, SaveMeasurementTypeRequest request, ProjectRepository repo, MeasurementSaveService saveService,
            ConfigRepository config, CancellationToken ct) =>
        {
            if (MeasurementSaveService.UnknownKindMessage(request.Kind) is { } unknownKind)
                return Results.BadRequest(unknownKind);

            try
            {
                // A new impedance measurement starts on the global fixture calibration when there is
                // one, with the leads subtracted when that calibration holds a short. Only read for
                // that kind: it is a second database round trip, and every other kind ignores the
                // answer. Two flags off one read, because an open alone satisfies HasCalibration
                // while only a short can be subtracted -- see DefaultImpedanceParametersJson.
                ImpedanceFixtureConfig? fixture = MeasurementSaveService.IsImpedanceKind(request.Kind)
                    ? await ReadGlobalFixtureAsync(config, ct)
                    : null;

                string paramsJson = saveService.ResolveTypeParamsJson(
                    request.ParamsJson, request.Kind, existingParamsJson: null, request.Staged,
                    globalCalibrationAvailable: fixture is { HasCalibration: true },
                    globalShortAvailable: fixture is { HasCalibration: true, ShortCal.IsUsable: true });
                long typeId = await repo.CreateTypeAsync(id, request.Kind, request.Name, request.Notes, paramsJson, ct);
                return Results.Ok(new IdResponse(typeId));
            }
            catch (SqliteException)
            {
                return Results.Conflict($"A measurement type named '{request.Name}' already exists in this project.");
            }
        });

        // The sidebar's drag-drop reorder. Whole-list rewrite rather than a per-type "move to
        // index": the client already holds the full ordered list it just rendered, and a partial
        // update would leave two types sharing a sort_order -- see ProjectRepository.ReorderTypesAsync.
        group.MapPut("/{id:long}/measurement-types/order", async (
            long id, ReorderMeasurementTypesRequest request, ProjectRepository repo, CancellationToken ct) =>
        {
            try
            {
                bool reordered = await repo.ReorderTypesAsync(id, request.Ids, ct);
                return reordered ? Results.Ok() : Results.NotFound();
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        var typeGroup = app.MapGroup("/api/measurement-types");

        // Same omitted-ParamsJson fallback as create, above: the "Save" button sends only
        // {kind, name, notes, staged} and relies on this to snapshot the live spectrum options
        // together with whatever's staged in the Acquisition/Generator panels. A bare "{}" default
        // here would silently wipe out the type's params instead.
        typeGroup.MapPut("/{id:long}", async (
            long id, SaveMeasurementTypeRequest request, ProjectRepository repo, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            // Read first, so an omitted ParamsJson on a sweep type can fall back to what it already
            // has rather than to a live-state snapshot that would describe a different measurement
            // entirely — see MeasurementSaveService.ResolveTypeParamsJson. The sweep screen always
            // sends its own params (App.vue's buildTypeParamsJson); the fallback is the path a bulk
            // project save takes for a dirty sweep type that isn't the open one.
            var existing = await repo.GetTypeAsync(id, ct);
            if (existing is null)
                return Results.NotFound();

            string paramsJson = saveService.ResolveTypeParamsJson(
                request.ParamsJson, existing.Kind, existing.ParamsJson, request.Staged);

            bool updated = await repo.UpdateTypeAsync(id, request.Name, request.Notes, paramsJson, ct);
            return updated ? Results.Ok() : Results.NotFound();
        });

        // How many results the delete below would take with the type. Its own endpoint rather than a
        // column on the type listing, and read fresh at the moment the question is asked — see
        // ProjectRepository.CountTypeResultsAsync for why a count carried on that list is stale in
        // the one direction that matters.
        typeGroup.MapGet("/{id:long}/result-count", async (long id, ProjectRepository repo, CancellationToken ct) =>
        {
            // A type that is already gone has no results to lose, so this is a 404 rather than a 0:
            // the caller is about to tell the user what a delete destroys, and "nothing" and "no
            // such measurement" are not the same answer.
            if (await repo.GetTypeAsync(id, ct) is null)
                return Results.NotFound();

            return Results.Ok(new MeasurementTypeResultCountResponse(await repo.CountTypeResultsAsync(id, ct)));
        });

        // Moves the type to the trash, results and all — see ProjectRepository.TrashTypeAsync, and
        // TrashEndpoints for what then lists and restores it. Nothing is destroyed here: the
        // permanent delete is DELETE /api/trash/measurement-types/{id}, and the retention purge.
        //
        // The route keeps its meaning rather than gaining a sibling, because there is one client
        // and one ordinary way to delete a measurement. There is deliberately no 409 for "still
        // has results": the sidebar asks first (useProjects.deleteMeasurementType, over the count
        // above), which is where that refusal would otherwise have to live.
        typeGroup.MapDelete("/{id:long}", async (long id, ProjectRepository repo, CancellationToken ct) =>
        {
            bool trashed = await repo.TrashTypeAsync(id, ct);
            return trashed ? Results.NoContent() : Results.NotFound();
        });

        // Pushes this type's stored parameters (FFT size, window, averaging, band, ranges) into the
        // live pipeline/device and returns its generator/acquisition settings for the UI to stage —
        // "load this configured measurement", not "start playing it". See MeasurementSaveService.ApplyAsync.
        typeGroup.MapPost("/{id:long}/apply", async (long id, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                var response = await saveService.ApplyAsync(id, ct);
                return Results.Ok(response);
            }
            catch (KeyNotFoundException ex)
            {
                return Results.NotFound(ex.Message);
            }
        });
    }

    private static ProjectResponse ToResponse(ProjectRow row) => new(row.Id, row.Name, row.Notes, row.CreatedUtc);

    private static MeasurementTypeResponse ToResponse(MeasurementTypeRow row) =>
        new(row.Id, row.ProjectId, row.Kind, row.Name, row.Notes, row.ParamsJson, row.SortOrder, row.CreatedUtc, row.RunList);

    /// <summary>
    /// The stored global impedance fixture, or null where there is none to read.
    ///
    /// <para>The whole record rather than a bool, because a new measurement's defaults ask it two
    /// questions — is there a calibration, and does it carry a short — and one database read should
    /// answer both.</para>
    ///
    /// <para>Tolerant of a configuration database that cannot be read or holds something that is not
    /// a fixture: the answer only decides a checkbox's and a dropdown's starting position on a new
    /// measurement, so failing closed (no calibration, panel starts on its own standards) is right
    /// and throwing a 500 out of "create a measurement" because of it would not be.</para>
    /// </summary>
    private static async Task<ImpedanceFixtureConfig?> ReadGlobalFixtureAsync(ConfigRepository config, CancellationToken ct)
    {
        try
        {
            string? json = await config.GetAsync(ConfigRepository.ImpedanceFixtureKey, ct);
            if (string.IsNullOrWhiteSpace(json))
                return null;

            // Through the source-generated context, never JsonSerializerOptions.Web: that static
            // instance carries no TypeInfoResolver, so it reaches for reflection — which a
            // published build has turned off. It threw InvalidOperationException from here rather
            // than the JsonException below, so creating an Impedance measurement answered 500 in
            // every 0.10.0 install. Pinned by TheAppLayer_NeverBuildsItsOwnSerializerOptions.
            return JsonSerializer.Deserialize(json, AppJsonContext.Default.ImpedanceFixtureConfig);
        }
        catch (Exception ex) when (ex is JsonException or SqliteException)
        {
            return null;
        }
    }
}

public sealed record IdResponse(long Id);

/// <summary>How many results are stored under a measurement type — see the result-count endpoint.</summary>
public sealed record MeasurementTypeResultCountResponse(int Count);

public sealed record ProjectResponse(long Id, string Name, string? Notes, DateTimeOffset CreatedUtc);

public sealed record SaveMeasurementTypeRequest(string Kind, string Name, string? Notes, string? ParamsJson, StagedMeasurementConfig? Staged = null);

/// <summary>
/// The Acquisition/Generator panels' current staged (possibly not-yet-applied-to-the-device)
/// values, sent along with a measurement-type save so params_json reflects what's on screen rather
/// than whatever the device last actually ran — see MeasurementSaveService.BuildParameters. Reuses
/// GeneratorEndpoints' own channel request shape and mapping (GeneratorEndpoints.TryMapChannel)
/// rather than a second, drifting copy of it.
/// </summary>
public sealed record StagedMeasurementConfig(
    double SampleRateHz, int ChannelCount, double InputRangeDbv, bool? AutoRangeEnabled,
    GeneratorChannelRequest GeneratorLeft, GeneratorChannelRequest GeneratorRight, bool? SnapToBin,
    IReadOnlyList<string>? SelectedMetrics = null, int? ScopePeriods = null,
    double? ChartYTopDbv = null, double? ChartYBottomDbv = null, double? ChartXFromHz = null, double? ChartXToHz = null,
    bool? ChartThickLines = null, bool? ChartShowDataPoints = null, bool? ChartShowMinMax = null, bool? ChartShowPeakHold = null,
    bool? ChartAutofitOnDone = null,
    bool? ChartShowSpectrogram = null, bool? ChartShowOscilloscope = null, bool? ChartShowHarmonics = null, bool? ChartShowOtherPeaks = null,
    /// <summary>The generator panel's IMD template and analysis choice -- see <see cref="Tonebench.Data.FftSpectrumParameters.ImdPreset"/>. The tones themselves ride in the generator config.</summary>
    string? ImdPreset = null, string? ImdMethod = null, int? ImdMaxOrder = null,
    /// <summary>The DUT gain under the chart's unit dropdown, and that unit -- see <see cref="Tonebench.Data.FftSpectrumParameters.DutGainDb"/>.</summary>
    double? DutGainDb = null, string? ChartUnit = null, bool? ChartShowWeightingCurve = null,
    /// <summary>The unit the generator panel's level boxes are typed in -- see <see cref="Tonebench.Data.FftSpectrumParameters.GeneratorLevelUnit"/>. The tones themselves are always dBV.</summary>
    string? GeneratorLevelUnit = null,
    /// <summary>Whether the spectrum chart draws the live trace itself -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowFftTrace"/>.</summary>
    bool? ChartShowFftTrace = null,
    /// <summary>Whether the chart draws each column's mean -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowMean"/>.</summary>
    bool? ChartShowMean = null,
    /// <summary>Whether the spectrum chart draws the harmonic markers -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowHarmonicMarkers"/>.</summary>
    bool? ChartShowHarmonicMarkers = null,
    /// <summary>How the two peak tables are sorted -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartHarmonicsSort"/>.</summary>
    string? ChartHarmonicsSort = null,
    string? ChartOtherPeaksSort = null,
    /// <summary>What the harmonic markers are labelled with -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartHarmonicMarkerUnit"/>.</summary>
    string? ChartHarmonicMarkerUnit = null,
    /// <summary>The Generator panel's Load field, for the power tiles -- see <see cref="Tonebench.Data.FftSpectrumParameters.LoadOhms"/>.</summary>
    double? LoadOhms = null,
    /// <summary>
    /// The chart's annotations -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartAnnotations"/>.
    /// A field missing from this DTO is not an error, it is a silent default: left off, the notes a
    /// user placed would quietly fail to survive a measurement switch.
    /// </summary>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// Whether the IMD analysis is pinned rather than derived -- see
    /// <see cref="Tonebench.Data.FftSpectrumParameters.ImdAnalysisMode"/>.
    /// </summary>
    string? ImdAnalysisMode = null,
    /// <summary>
    /// The pinned pair and its product limit, staged beside the mode above.
    ///
    /// <para>Read from the pipeline options where a spec is in force, since that is what was
    /// measured; from here where it is not. Both are needed because <b>the spec is cleared the
    /// moment the stimulus stops being two sine tones under Auto</b>, and a figure that exists
    /// only in the options is lost with it -- which is how a measurement saved in Auto with DIM's
    /// six tones staged came back as Custom, with its template, its method and its pinned pair all
    /// forgotten (Joost, 2026-11-28). Carried only under Manual: under Auto the pair really is
    /// derived from the stimulus, and a stale one stored there would have
    /// <c>ApplyAsync</c> push a spec the client clears again a tick later.</para>
    /// </summary>
    double? ImdToneLowHz = null, double? ImdToneHighHz = null, double? ImdMaxProductFreqHz = null,
    /// <summary>
    /// The generator panel's level mode, its target and the per-mode memory -- see
    /// <see cref="Tonebench.Data.FftSpectrumParameters.LevelMode"/>. Staged rather than read off the
    /// device, because on this screen the mode is provenance: what the device is playing is always
    /// plain dBV, and the mode only says what the Set level button was aiming at.
    /// </summary>
    string? LevelMode = null, double? LevelValue = null, string? LevelUnit = null,
    PerModeLevels? LevelByMode = null,
    /// <inheritdoc cref="Tonebench.Data.FftSpectrumParameters.SettledStimulusLevelDbv"/>
    double? SettledStimulusLevelDbv = null, double? SettledMeasuredDbv = null,
    string? SettledLevelReading = null,
    /// <summary>The Ripple tab and its two settings -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowRipple"/>.</summary>
    bool? ChartShowRipple = null, int? ChartRippleSupplyChannel = null, double? ChartRippleDivider = null,
    /// <summary>The Dynamic range tab and its full scale -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowDynamicRange"/>.</summary>
    bool? ChartShowDynamicRange = null, double? ChartDynamicRangeFullScaleDbv = null,
    /// <summary>The Harmonics tab's last-column unit -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartHarmonicsUnit"/>.</summary>
    string? ChartHarmonicsUnit = null,
    /// <summary>The measurement's own line styles -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartLineStyles"/>.</summary>
    JsonElement? ChartLineStyles = null,
    /// <summary>The Meters tab and its settings -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartMeters"/>.</summary>
    bool? ChartShowMeters = null, JsonElement? ChartMeters = null,
    /// <summary>The Goniometer tab and its settings -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartGoniometer"/>.</summary>
    bool? ChartShowGoniometer = null, JsonElement? ChartGoniometer = null);

/// <param name="RunList">Its place in the run list, null when it is not listed -- see <see cref="RunListEntry"/>.</param>
public sealed record MeasurementTypeResponse(
    long Id, long ProjectId, string Kind, string Name, string? Notes, string ParamsJson, int SortOrder, DateTimeOffset CreatedUtc,
    RunListEntry? RunList = null);

/// <summary>Every measurement-type id in the project, in the order the sidebar should list them.</summary>
public sealed record ReorderMeasurementTypesRequest(IReadOnlyList<long> Ids);

/// <summary>
/// What a measurement type's stored generator/acquisition config actually is, for the UI to load
/// into its forms — same wire shape as live device status (<see cref="GeneratorChannelResponse"/>)
/// so the frontend's existing form-sync logic works from either source.
/// </summary>
public sealed record MeasurementTypeAppliedResponse(
    GeneratorChannelResponse GeneratorLeft,
    GeneratorChannelResponse GeneratorRight,
    bool SnapToBin,
    double SampleRateHz,
    int ChannelCount,
    int BlockFrameCount,
    double InputRangeDbv,
    double OutputRangeDbv,
    bool? AutoRangeEnabled,
    IReadOnlyList<string>? SelectedMetrics,
    int? ScopePeriods,
    double? ChartYTopDbv,
    double? ChartYBottomDbv,
    double? ChartXFromHz,
    double? ChartXToHz,
    bool? ChartThickLines,
    bool? ChartShowDataPoints,
    bool? ChartShowMinMax,
    bool? ChartShowPeakHold,
    bool? ChartAutofitOnDone,
    bool? ChartShowSpectrogram,
    bool? ChartShowOscilloscope,
    bool? ChartShowHarmonics,
    bool? ChartShowOtherPeaks,
    string? ImdPreset,
    string? ImdMethod,
    int? ImdMaxOrder,
    /// <summary>The stored weighting, for the panel to show while a type is selected — see <see cref="Tonebench.Data.FftSpectrumParameters.Weighting"/>.</summary>
    string? Weighting = null,
    bool? WeightingUser1 = null,
    bool? WeightingUser2 = null,
    double? DutGainDb = null,
    string? ChartUnit = null,
    bool? ChartShowWeightingCurve = null,
    /// <summary>Whether the oscilloscope shows the THD residual — see <see cref="Tonebench.Data.FftSpectrumParameters.ScopeResidual"/>.</summary>
    bool? ScopeResidual = null,
    /// <summary>The unit the generator panel's level boxes are typed in — see <see cref="Tonebench.Data.FftSpectrumParameters.GeneratorLevelUnit"/>.</summary>
    string? GeneratorLevelUnit = null,
    /// <summary>Whether the spectrum chart draws the live trace itself — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowFftTrace"/>.</summary>
    bool? ChartShowFftTrace = null,
    /// <summary>Whether the chart draws each column's mean — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowMean"/>.</summary>
    bool? ChartShowMean = null,
    /// <summary>Whether the spectrum chart draws the harmonic markers — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowHarmonicMarkers"/>.</summary>
    bool? ChartShowHarmonicMarkers = null,
    /// <summary>How the two peak tables are sorted — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartHarmonicsSort"/>.</summary>
    string? ChartHarmonicsSort = null,
    string? ChartOtherPeaksSort = null,
    /// <summary>What the harmonic markers are labelled with — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartHarmonicMarkerUnit"/>.</summary>
    string? ChartHarmonicMarkerUnit = null,
    /// <summary>The Generator panel's Load field — see <see cref="Tonebench.Data.FftSpectrumParameters.LoadOhms"/>.</summary>
    double? LoadOhms = null,
    /// <summary>The chart's annotations, so selecting a measurement puts the notes it was saved with back on the chart — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartAnnotations"/>.</summary>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// The generator's filter chains — see <see cref="Tonebench.Data.FftSpectrumParameters.GeneratorFilter"/>.
    ///
    /// <para>On this record because the editor's store is the client's, so the only way a stored
    /// chain gets back on screen is through the applied response. A field stored and not projected
    /// here is not an error, it is a <b>default</b>: the measurement keeps its chain in
    /// <c>params_json</c> and the editor comes up empty, which is the <c>ChirpStartHz</c> fault.</para>
    /// </summary>
    ChannelFilterSpec? GeneratorFilter = null,
    /// <summary>
    /// The analysis filter chains — see <see cref="Tonebench.Data.FftSpectrumParameters.AnalysisFilter"/>.
    /// Projected for the same reason the generator's is: the editor's store is the client's, so a
    /// field stored and not projected reads back as a default with nothing failing.
    /// </summary>
    ChannelFilterSpec? AnalysisFilter = null,
    /// <summary>
    /// Whether this measurement leaves mains hum out of its noise figures, and the grid frequency it
    /// was stored with — see <see cref="Tonebench.Data.FftSpectrumParameters.MainsExcluded"/>.
    /// Projected for the reason the two filter chains above are: the checkbox's state lives in the
    /// client, so a field stored and not projected here reads back as a default.
    /// </summary>
    bool? MainsExcluded = null,
    double? MainsFrequencyHz = null,
    /// <summary>
    /// The IMD analysis mode and, under Manual, the frequencies it is pinned to — see
    /// <see cref="Tonebench.Data.FftSpectrumParameters.ImdAnalysisMode"/>.
    ///
    /// <para>The tone pair is projected here and the other three IMD fields above are not, because
    /// under Auto the client can re-derive the pair from the stimulus and under Manual it cannot:
    /// the boxes would come back empty and the next push would clear the spec the restore had just
    /// put in place.</para>
    /// </summary>
    string? ImdAnalysisMode = null,
    double? ImdToneLowHz = null,
    double? ImdToneHighHz = null,
    double? ImdMaxProductFreqHz = null,
    /// <summary>
    /// The pass-through position's chains — see
    /// <see cref="Tonebench.Data.FftSpectrumParameters.PassthroughFilter"/>. Projected for the
    /// reason the other two chains are: the editor's state lives in the client, and a field stored
    /// and not projected reads back as no filter at all, which is a pass-through quietly playing
    /// unfiltered.
    /// </summary>
    ChannelFilterSpec? PassthroughFilter = null,
    /// <summary>
    /// The filter block kinds this build did not know and left out of the three chains above — see
    /// <see cref="Tonebench.App.Services.StoredFilterChains"/>. Null in the ordinary case. The
    /// rail says which went, in red, because the next save stores the chains without them.
    /// </summary>
    IReadOnlyList<string>? DroppedFilterKinds = null,
    /// <summary>
    /// The FFT screen's own level mode and its target — see
    /// <see cref="Tonebench.Data.FftSpectrumParameters.LevelMode"/>. Projected because the panel's
    /// state lives in the client: stored and not projected, the control would come back on its
    /// default and the next save would write that default over what the user chose.
    /// </summary>
    string? LevelMode = null,
    double? LevelValue = null,
    string? LevelUnit = null,
    /// <inheritdoc cref="Tonebench.Data.FftSpectrumParameters.LevelByMode"/>
    PerModeLevels? LevelByMode = null,
    /// <inheritdoc cref="Tonebench.Data.FftSpectrumParameters.SettledStimulusLevelDbv"/>
    double? SettledStimulusLevelDbv = null,
    double? SettledMeasuredDbv = null,
    string? SettledLevelReading = null,
    /// <summary>The Ripple tab and its two settings — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowRipple"/>.</summary>
    bool? ChartShowRipple = null,
    int? ChartRippleSupplyChannel = null,
    double? ChartRippleDivider = null,
    /// <summary>The Dynamic range tab and its full scale — see <see cref="Tonebench.Data.FftSpectrumParameters.ChartShowDynamicRange"/>.</summary>
    bool? ChartShowDynamicRange = null,
    double? ChartDynamicRangeFullScaleDbv = null,
    /// <summary>The Harmonics tab's last-column unit -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartHarmonicsUnit"/>.</summary>
    string? ChartHarmonicsUnit = null,
    /// <summary>The measurement's own line styles -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartLineStyles"/>.</summary>
    JsonElement? ChartLineStyles = null,
    /// <summary>The Meters tab and its settings -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartMeters"/>.</summary>
    bool? ChartShowMeters = null, JsonElement? ChartMeters = null,
    /// <summary>The Goniometer tab and its settings -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartGoniometer"/>.</summary>
    bool? ChartShowGoniometer = null, JsonElement? ChartGoniometer = null);
