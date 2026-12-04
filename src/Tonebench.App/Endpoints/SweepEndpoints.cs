using System.Text.Json;
using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

public static class SweepEndpoints
{
    public static void MapSweepEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/sweep");

        group.MapPost("/thd-vs-frequency/start", async (ThdSweepStartRequest request, ThdSweepRunner runner, CancellationToken ct) =>
        {
            if (!EnumParsing.TryParse(request.LevelMode, ThdSweepLevelMode.GeneratorVoltage, out ThdSweepLevelMode levelMode, out var modeError))
                return Results.BadRequest(modeError);

            if (!EnumParsing.TryParse(request.LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit levelUnit, out var unitError))
                return Results.BadRequest(unitError);

            if (!EnumParsing.TryParse(request.Window, WindowType.Hann, out WindowType window, out var windowError))
                return Results.BadRequest(windowError);

            if (!EnumParsing.TryParse(request.ThdMethod, ThdMethod.Conventional, out ThdMethod thdMethod, out var methodError))
                return Results.BadRequest(methodError);

            var sweep = request.ToMeasurement(levelMode, levelUnit, window, thdMethod);

            try
            {
                return Results.Ok(await runner.StartAsync(sweep, ct));
            }
            catch (ArgumentOutOfRangeException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                // Already running, or no device — both are states the UI can reach, same convention
                // as /api/acquisition/start.
                return Results.Conflict(ex.Message);
            }
        }).AddEndpointFilter<MeasurementRunGuard>();

        // The same sweep at several levels, one saved result per level -- see ThdLevelSequence. Its
        // own endpoint because the server saves each pass, so it needs the measurement to save into,
        // which an ordinary start never does.
        group.MapPost("/thd-vs-frequency/start-levels", async (ThdLevelSweepStartRequest request, ThdLevelSequence sequence, CancellationToken ct) =>
        {
            var sweepRequest = request.Sweep;
            if (!EnumParsing.TryParse(sweepRequest.LevelMode, ThdSweepLevelMode.GeneratorVoltage, out ThdSweepLevelMode levelMode, out var modeError))
                return Results.BadRequest(modeError);

            if (!EnumParsing.TryParse(sweepRequest.LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit levelUnit, out var unitError))
                return Results.BadRequest(unitError);

            if (!EnumParsing.TryParse(sweepRequest.Window, WindowType.Hann, out WindowType window, out var windowError))
                return Results.BadRequest(windowError);

            if (!EnumParsing.TryParse(sweepRequest.ThdMethod, ThdMethod.Conventional, out ThdMethod thdMethod, out var methodError))
                return Results.BadRequest(methodError);

            var sweep = sweepRequest.ToMeasurement(levelMode, levelUnit, window, thdMethod);

            try
            {
                return Results.Ok(await sequence.StartAsync(
                    sweep, request.LevelValues, request.MeasurementTypeId, request.Notes, request.ChartAnnotations, ct));
            }
            catch (ArgumentOutOfRangeException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        }).AddEndpointFilter<MeasurementRunGuard>();

        // The amplitude axis. A far smaller request than its frequency counterpart because most of
        // what that one carries has no meaning here: there is no adaptive resolution to size a
        // moving tone with, and the analysis preset is fixed (see
        // ThdSweepRequest.AmplitudeSweepFftSize). The level mode names where the ladder's two ends
        // are -- at the generator, or at the DUT's output.
        group.MapPost("/thd-vs-amplitude/start", async (ThdAmplitudeSweepStartRequest request, ThdSweepRunner runner, CancellationToken ct) =>
        {
            if (!EnumParsing.TryParse(request.LevelMode, ThdSweepLevelMode.GeneratorVoltage, out ThdSweepLevelMode levelMode, out var modeError))
                return Results.BadRequest(modeError);

            if (!EnumParsing.TryParse(request.LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit levelUnit, out var unitError))
                return Results.BadRequest(unitError);

            var sweep = request.ToMeasurement(levelMode, levelUnit);

            try
            {
                return Results.Ok(await runner.StartAsync(sweep, ct));
            }
            catch (ArgumentOutOfRangeException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        }).AddEndpointFilter<MeasurementRunGuard>();

        // The list first, so it starts no further pass once the one in flight has stopped.
        group.MapPost("/cancel", async (ThdSweepRunner runner, ThdLevelSequence sequence) =>
        {
            await sequence.CancelAsync();
            await runner.CancelAsync();
            return Results.Ok(sequence.Decorate(runner.Status));
        });

        // Carries the accumulated points, not just a progress counter, so a browser that reloaded
        // mid-sweep can redraw everything measured so far instead of waiting for the next one. And
        // the level list this run is a pass of, which keeps it Running across the gaps between passes.
        group.MapGet("/status", (ThdSweepRunner runner, ThdLevelSequence sequence) => Results.Ok(sequence.Decorate(runner.Status)));

        // The sweep counterpart of /api/acquisition/clear, and server-side for the same reason the
        // status endpoint exists at all: the runner holds the points, so a browser-only clear would
        // be undone by the next status poll. Conflict rather than BadRequest while a sweep runs,
        // matching /save's own "finish or cancel first".
        group.MapPost("/clear", (ThdSweepRunner runner, ThdLevelSequence sequence) =>
        {
            try
            {
                // Between two passes of a list the runner is idle, but the list is not.
                if (sequence.Running)
                    throw new InvalidOperationException("Wait for the list of levels to finish (or cancel it) before clearing.");
                return Results.Ok(sequence.Decorate(runner.Clear()));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // Points both sweep runners at the measurement now on screen -- the sweep counterpart of
        // /api/acquisition/retention-owner, and one call rather than two because the THD and IMD
        // sweeps are one screen to the user. Posted when a sweep screen is arrived at; nothing but
        // a sweep writes these runners, so the owner can be left alone while the user is elsewhere.
        // Both statuses come back, so the switch and the redraw are one round trip.
        //
        // Ignored while a list of levels runs, as the runner ignores it while a pass runs: between two
        // passes the runner is idle, and a switch landing there would put the next pass into another
        // measurement's slot.
        group.MapPost("/owner", (RunOwnerRequest request, ThdSweepRunner thd, ImdSweepRunner imd, ThdLevelSequence sequence) =>
        {
            if (sequence.Running)
                return Results.Ok(new SweepOwnerResponse(sequence.Decorate(thd.Status), imd.Status));

            string? owner = request.Normalized;
            return Results.Ok(new SweepOwnerResponse(sequence.Decorate(thd.SwitchOwner(owner)), imd.SwitchOwner(owner)));
        });

        // Its own endpoint rather than POST /api/measurements, which saves the spectrum pipeline's
        // retained snapshot — a different source and a different row shape (N captures, not one).
        group.MapPost("/save", async (SaveSweepRequest request, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                long id = await saveService.SaveSweepAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // Reads a stored sweep back as points, for redrawing a saved result on the chart.
        app.MapGet("/api/measurements/{id:long}/sweep-points", async (
            long id, MeasurementRepository repo, CancellationToken ct) =>
        {
            var points = await repo.GetSweepPointsAsync(id, ct);
            return points.Count == 0 ? Results.NotFound() : Results.Ok(new StoredSweepResponse(points));
        });
    }
}

/// <summary>
/// Wire shape for starting a THD-vs-frequency sweep. Enums arrive as strings (matching the rest of
/// the API — see <see cref="EnumParsing"/>) rather than as ints, so a bad value gets a 400 naming
/// the allowed set instead of silently meaning something else.
/// </summary>
public sealed record ThdSweepStartRequest(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    string? LevelMode,
    double LevelValue,
    string? LevelUnit,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int FftSize,
    string? Window,
    int AverageCount,
    double SampleRateHz,
    bool MeasureNoiseFloor,
    /// <summary>Size the FFT per point and pick the sample rate from the sweep range — see <see cref="ThdSweepRequest.AdaptiveResolution"/>. Defaults off so an older client keeps the fixed behaviour.</summary>
    bool AdaptiveResolution = false,
    /// <summary>"Conventional" or "FrequencyNormalized" — see <see cref="Services.ThdMethod"/>. Absent means conventional, so an older client is unaffected.</summary>
    string? ThdMethod = null,
    /// <summary>The band this sweep's noise figures are read over - see <see cref="ThdSweepRequest.MeasurementLoFreqHz"/>. Defaulted so an older client keeps the 20 Hz - 20 kHz band it always ran.</summary>
    double MeasurementLoFreqHz = 20.0,
    double MeasurementHiFreqHz = 20000.0)
{
    /// <summary>
    /// The runner's request, field by field. A method rather than an inline construction in the
    /// endpoint so that a test can check every wire field actually arrives: the mapping fails
    /// silently otherwise — a field left out is not an error, it is a default, and the run then
    /// measures settings the user never asked for (see <c>ThdSweepStartRequestTests</c>).
    /// </summary>
    public ThdSweepRequest ToMeasurement(ThdSweepLevelMode levelMode, ThdSweepLevelUnit levelUnit, WindowType window, ThdMethod thdMethod) =>
        new(
            StartFreqHz, EndFreqHz, StepsPerOctave,
            levelMode, LevelValue, levelUnit, LoadOhms,
            ProcessLeft, ProcessRight,
            FftSize, window, AverageCount,
            SampleRateHz, MeasureNoiseFloor, AdaptiveResolution,
            ThdMethod: thdMethod,
            MeasurementLoFreqHz: MeasurementLoFreqHz, MeasurementHiFreqHz: MeasurementHiFreqHz);
}

/// <summary>
/// Wire shape for starting a THD-vs-amplitude sweep. The window, FFT size and sample rate are fixed
/// for this axis and filled in server-side, which is also what stops a client asking for a
/// combination <see cref="ThdSweepRequest.Validate"/> would only reject; the level mode and unit are
/// the two enums it parses.
/// </summary>
public sealed record ThdAmplitudeSweepStartRequest(
    double FixedFreqHz,
    double StartAmplitudeVolt,
    double EndAmplitudeVolt,
    int StepsPerOctave,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int AverageCount,
    /// <summary>Capture one generator-off record before the sweep, for the residual the distortion traces sit above.</summary>
    bool MeasureNoiseFloor = true,
    /// <summary>End the sweep once a channel's THD exceeds this many percent — see <see cref="ThdSweepRequest.StopThdPercent"/>. Absent means sweep to the end.</summary>
    double? StopThdPercent = null,
    /// <summary>The band this sweep's noise figures are read over - see <see cref="ThdSweepRequest.MeasurementLoFreqHz"/>. Defaulted so an older client keeps the 20 Hz - 20 kHz band it always ran.</summary>
    double MeasurementLoFreqHz = 20.0,
    double MeasurementHiFreqHz = 20000.0,
    /// <summary>
    /// Where the ladder's two ends are given: "GeneratorVoltage" (absent -- an older client) uses
    /// <see cref="StartAmplitudeVolt"/>/<see cref="EndAmplitudeVolt"/>; "OutputVoltage" or
    /// "OutputPower" use <see cref="StartLevelValue"/>/<see cref="EndLevelValue"/> in
    /// <see cref="LevelUnit"/>, at the DUT's output -- see <see cref="ThdSweepRequest.StartLevelValue"/>.
    /// </summary>
    string? LevelMode = null,
    string? LevelUnit = null,
    double StartLevelValue = 0.0,
    double EndLevelValue = 0.0,
    /// <summary>The level the THD threshold is tested from -- see <see cref="ThdSweepRequest.StopFromLevel"/>. Absent tests every point.</summary>
    double? StopFromLevel = null,
    /// <summary>Seconds of silence before each point after the first -- see <see cref="ThdSweepRequest.RestSeconds"/>.</summary>
    double RestSeconds = 0.0)
{
    /// <summary>
    /// The runner's request, with everything this axis fixes filled in. A method for the same
    /// reason <see cref="ThdSweepStartRequest.ToMeasurement"/> is one: a wire field left out of the
    /// mapping is a default, not an error, and <c>ThdAmplitudeSweepStartRequestTests</c> checks
    /// that every field arrives.
    /// </summary>
    public ThdSweepRequest ToMeasurement(ThdSweepLevelMode levelMode, ThdSweepLevelUnit levelUnit) =>
        new(
            StartFreqHz: FixedFreqHz,
            EndFreqHz: FixedFreqHz,
            StepsPerOctave: StepsPerOctave,
            LevelMode: levelMode,
            LevelValue: 0.0,
            LevelUnit: levelUnit,
            LoadOhms: LoadOhms,
            ProcessLeft: ProcessLeft,
            ProcessRight: ProcessRight,
            FftSize: ThdSweepRequest.AmplitudeSweepFftSize,
            Window: WindowType.Hann,
            AverageCount: AverageCount,
            SampleRateHz: ThdSweepRequest.AmplitudeSweepSampleRateHz,
            MeasureNoiseFloor: MeasureNoiseFloor,
            AdaptiveResolution: false,
            Axis: SweepAxis.Amplitude,
            FixedFreqHz: FixedFreqHz,
            StartAmplitudeVolt: StartAmplitudeVolt,
            EndAmplitudeVolt: EndAmplitudeVolt,
            StopThdPercent: StopThdPercent,
            MeasurementLoFreqHz: MeasurementLoFreqHz, MeasurementHiFreqHz: MeasurementHiFreqHz,
            StartLevelValue: StartLevelValue, EndLevelValue: EndLevelValue,
            StopFromLevel: StopFromLevel, RestSeconds: RestSeconds);
}

/// <summary>
/// Wire shape for a THD-vs-frequency run at several levels -- see <see cref="ThdLevelSequence"/>.
/// The sweep is an ordinary start request, whose <c>LevelValue</c> is replaced by each of
/// <see cref="LevelValues"/> in turn, all in its <c>LevelUnit</c>.
/// </summary>
/// <param name="MeasurementTypeId">The measurement every pass is saved into, as its own result.</param>
/// <param name="ChartAnnotations">The notes each result keeps as its own frozen copy -- see <see cref="SaveSweepRequest"/>.</param>
public sealed record ThdLevelSweepStartRequest(
    ThdSweepStartRequest Sweep,
    IReadOnlyList<double> LevelValues,
    long MeasurementTypeId,
    string? Notes = null,
    IReadOnlyList<JsonElement>? ChartAnnotations = null);

/// <param name="ChartAnnotations">
/// The notes on this measurement's charts at the moment of the save, which the result keeps as its
/// own frozen copy -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartAnnotations"/>.
/// An empty list is a result with none; null is a caller that sent none at all, which stores
/// nothing rather than reaching for the measurement type's.
/// </param>
public sealed record SaveSweepRequest(long MeasurementTypeId, string Name, string? Notes,
    IReadOnlyList<JsonElement>? ChartAnnotations = null);

/// <summary>
/// Both sweep runners as the switch left them, so the caller redraws without a second round trip.
/// The one owner endpoint that answers with two statuses: the THD and IMD sweeps are one screen to
/// the user, so arriving at it switches both. The other six runners each have a screen of their own
/// and answer with their own status alone.
/// </summary>
public sealed record SweepOwnerResponse(ThdSweepStatus Thd, ImdSweepStatus Imd);

/// <summary>A stored sweep's points, ascending by frequency, each carrying its per-channel metrics.</summary>
public sealed record StoredSweepResponse(IReadOnlyList<StoredSweepPoint> Points);
