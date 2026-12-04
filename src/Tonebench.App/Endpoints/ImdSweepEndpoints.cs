using System.Text.Json;
using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The IMD-vs-amplitude sweep's endpoints — <see cref="SweepEndpoints"/>' shape under its own
/// prefix. Stored points come back through the kind-agnostic <c>GET /api/measurements/{id}/sweep-points</c>.
/// </summary>
public static class ImdSweepEndpoints
{
    public static void MapImdSweepEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/imd-sweep");

        group.MapPost("/start", async (ImdSweepStartRequest request, ImdSweepRunner runner, CancellationToken ct) =>
        {
            if (!EnumParsing.TryParse(request.Preset, IntermodulationPreset.Custom, out IntermodulationPreset preset, out var presetError))
                return Results.BadRequest(presetError);

            if (!EnumParsing.TryParse(request.Method, IntermodulationMethod.Smpte, out IntermodulationMethod method, out var methodError))
                return Results.BadRequest(methodError);

            if (!EnumParsing.TryParse(request.LevelMode, ThdSweepLevelMode.GeneratorVoltage, out ThdSweepLevelMode levelMode, out var modeError))
                return Results.BadRequest(modeError);

            if (!EnumParsing.TryParse(request.LevelUnit, ThdSweepLevelUnit.Volt, out ThdSweepLevelUnit levelUnit, out var unitError))
                return Results.BadRequest(unitError);

            var sweep = request.ToMeasurement(preset, method, levelMode, levelUnit);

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

        group.MapPost("/cancel", async (ImdSweepRunner runner) =>
        {
            await runner.CancelAsync();
            return Results.Ok(runner.Status);
        });

        group.MapGet("/status", (ImdSweepRunner runner) => Results.Ok(runner.Status));

        group.MapPost("/clear", (ImdSweepRunner runner) =>
        {
            try
            {
                return Results.Ok(runner.Clear());
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        group.MapPost("/save", async (SaveImdSweepRequest request, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                long id = await saveService.SaveImdSweepAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });
    }
}

/// <summary>
/// Wire shape for starting an IMD-vs-amplitude sweep. Enums arrive as strings (see
/// <see cref="EnumParsing"/>); the FFT size, sample rate and window are fixed server-side
/// (<see cref="ImdSweepRequest"/>). Levels are sine-equivalent volts.
/// </summary>
public sealed record ImdSweepStartRequest(
    string? Preset,
    double ToneLowHz,
    double ToneHighHz,
    double LowToHighRatio,
    string? Method,
    int MaxOrder,
    double StartLevelVolt,
    double EndLevelVolt,
    int StepsPerOctave,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int AverageCount,
    bool MeasureNoiseFloor = true,
    double? MaxProductFreqHz = null,
    /// <summary>End the sweep once a channel's IMD exceeds this many percent — see <see cref="ImdSweepRequest.StopImdPercent"/>. Absent means sweep to the end.</summary>
    double? StopImdPercent = null,
    /// <summary>The band this sweep's noise figures are read over - see <see cref="ThdSweepRequest.MeasurementLoFreqHz"/>. Defaulted so an older client keeps the 20 Hz - 20 kHz band it always ran.</summary>
    double MeasurementLoFreqHz = 20.0,
    double MeasurementHiFreqHz = 20000.0,
    /// <summary>Where the ladder's two ends are given -- see <see cref="ImdSweepRequest.LevelMode"/>. Absent means at the generator, which is what an older client sent.</summary>
    string? LevelMode = null,
    string? LevelUnit = null,
    double StartLevelValue = 0.0,
    double EndLevelValue = 0.0,
    /// <summary>The level the IMD threshold is tested from -- see <see cref="ImdSweepRequest.StopFromLevel"/>. Absent tests every point.</summary>
    double? StopFromLevel = null,
    /// <summary>Seconds of silence before each point after the first -- see <see cref="ImdSweepRequest.RestSeconds"/>.</summary>
    double RestSeconds = 0.0)
{
    /// <summary>
    /// The runner's request, field by field — a method so a test can check every wire field
    /// arrives; a field left out of this mapping is not an error, it is a default the run then
    /// silently measures with (see <c>ImdSweepStartRequestTests</c>).
    /// </summary>
    public ImdSweepRequest ToMeasurement(
        IntermodulationPreset preset, IntermodulationMethod method, ThdSweepLevelMode levelMode, ThdSweepLevelUnit levelUnit) =>
        new(
            preset, ToneLowHz, ToneHighHz, LowToHighRatio, method, MaxOrder,
            StartLevelVolt, EndLevelVolt, StepsPerOctave, LoadOhms,
            ProcessLeft, ProcessRight, AverageCount, MeasureNoiseFloor, MaxProductFreqHz,
            StopImdPercent: StopImdPercent,
            MeasurementLoFreqHz: MeasurementLoFreqHz, MeasurementHiFreqHz: MeasurementHiFreqHz,
            LevelMode: levelMode, LevelUnit: levelUnit,
            StartLevelValue: StartLevelValue, EndLevelValue: EndLevelValue,
            StopFromLevel: StopFromLevel, RestSeconds: RestSeconds);
}

/// <param name="ChartAnnotations">
/// The notes on this measurement's charts at the moment of the save, which the result keeps as its
/// own frozen copy -- see <see cref="Tonebench.Data.FftSpectrumParameters.ChartAnnotations"/>.
/// An empty list is a result with none; null is a caller that sent none at all, which stores
/// nothing rather than reaching for the measurement type's.
/// </param>
public sealed record SaveImdSweepRequest(long MeasurementTypeId, string Name, string? Notes,
    IReadOnlyList<JsonElement>? ChartAnnotations = null);
