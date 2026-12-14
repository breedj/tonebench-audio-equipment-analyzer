using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The CMRR measurement's REST surface. Its status is read by a long poll on a change stamp, the
/// whole status each time -- a run's curves are a few hundred numbers, as on the input-noise screen.
/// </summary>
public static class CmrrEndpoints
{
    /// <summary>The longest a poll is held open -- <see cref="PotTrackingEndpoints.MaxPollWaitMs"/>'s reasoning.</summary>
    public const int MaxPollWaitMs = 2000;

    public static void MapCmrrEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/cmrr");

        group.MapPost("/start", async (CmrrStartRequest request, CmrrRunner runner, CancellationToken ct) =>
        {
            if (!request.TryToMeasurement(out var measurement, out var error))
                return Results.BadRequest(error);

            try
            {
                return Results.Ok(await runner.StartAsync(measurement!, ct));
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

        // Not behind the run guard: this run is the one running, and Continue is how it goes on.
        group.MapPost("/continue", (CmrrRunner runner) =>
        {
            try
            {
                runner.Continue();
                return Results.Ok(runner.Status);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        group.MapPost("/cancel", async (CmrrRunner runner) =>
        {
            await runner.CancelAsync();
            return Results.Ok(runner.Status);
        });

        group.MapGet("/status", (CmrrRunner runner) => Results.Ok(runner.Status));

        // The status, held until it changes past `after` or for `waitMs`. No `after` is answered at once.
        group.MapGet("/poll", async (CmrrRunner runner, long? after, int? waitMs, CancellationToken ct) =>
        {
            if (after is { } stamp)
            {
                try
                {
                    await runner.WaitForChangeAsync(stamp, TimeSpan.FromMilliseconds(Math.Clamp(waitMs ?? 0, 0, MaxPollWaitMs)), ct);
                }
                catch (OperationCanceledException)
                {
                    return Results.NoContent();
                }
            }

            return Results.Ok(runner.Read());
        });

        group.MapPost("/clear", (CmrrRunner runner) =>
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

        // See POST /api/frequency-response/owner for what this family of endpoints is.
        group.MapPost("/owner", (RunOwnerRequest request, CmrrRunner runner) =>
            Results.Ok(runner.SwitchOwner(request.Normalized)));

        group.MapPost("/save", async (
            SaveFrequencyResponseRequest request, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                long id = await saveService.SaveCmrrAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // A stored result's curves -- for redrawing it or overlaying it.
        app.MapGet("/api/measurements/{id:long}/cmrr", async (
            long id, MeasurementRepository repo, IOptions<JsonOptions> jsonOptions, CancellationToken ct) =>
        {
            var stored = await ReadStoredAsync(id, repo, jsonOptions.Value.SerializerOptions, ct);
            return stored is null ? Results.NotFound() : Results.Ok(stored);
        });
    }

    /// <summary>A stored CMRR result with what its common-mode pass was driven at, or null where the result is not one.</summary>
    internal static async Task<CmrrStoredResult?> ReadStoredAsync(
        long id, MeasurementRepository repo, System.Text.Json.JsonSerializerOptions options, CancellationToken ct)
    {
        var detail = await repo.GetResultAsync(id, ct);
        if (detail is null || !MeasurementSaveService.IsCmrrKind(detail.Kind))
            return null;

        var curves = await repo.GetCmrrCurvesAsync(id, ct);
        if (curves is null)
            return null;

        CmrrParameters? parameters;
        try
        {
            parameters = AppJson.Deserialize<CmrrParameters>(detail.ParamsJson, options);
        }
        catch (System.Text.Json.JsonException)
        {
            parameters = null;
        }

        return new CmrrStoredResult(
            parameters?.DifferentialGeneratorDbv ?? CmrrRequest.DefaultDifferentialLevelDbv,
            parameters?.CommonModeDriveDbv ?? CmrrRequest.DefaultCommonModeLevelDbv,
            parameters?.OutputBalanced ?? false,
            curves,
            parameters?.Warning);
    }
}

/// <summary>Wire shape for starting a CMRR run. The units arrive as strings -- see <see cref="EnumParsing"/>.</summary>
/// <param name="DifferentialLevelUnit">"Dbv", "Volt" or "MilliVolt".</param>
/// <param name="CommonModeLevelUnit">"Dbv", "Volt" or "MilliVolt".</param>
public sealed record CmrrStartRequest(
    double StartFreqHz = CmrrRequest.DefaultStartFreqHz,
    double EndFreqHz = CmrrRequest.DefaultEndFreqHz,
    int StepsPerOctave = CmrrRequest.DefaultStepsPerOctave,
    double DifferentialLevelValue = CmrrRequest.DefaultDifferentialLevelDbv,
    string? DifferentialLevelUnit = null,
    double CommonModeLevelValue = CmrrRequest.DefaultCommonModeLevelDbv,
    string? CommonModeLevelUnit = null,
    bool MeasureLeft = true,
    bool MeasureRight = false,
    int FftSize = CmrrRequest.DefaultFftSize,
    int AverageCount = CmrrRequest.DefaultAverageCount,
    double SampleRateHz = CmrrRequest.DefaultSampleRateHz,
    bool AdaptiveResolution = true)
{
    /// <summary>The measurement this request asks for, field by field -- see <see cref="SteppedResponseStartRequest.ToMeasurement"/>.</summary>
    public CmrrRequest ToMeasurement(ThdSweepLevelUnit differentialLevelUnit, ThdSweepLevelUnit commonModeLevelUnit) =>
        new(StartFreqHz,
            EndFreqHz,
            StepsPerOctave,
            DifferentialLevelValue,
            differentialLevelUnit,
            CommonModeLevelValue,
            commonModeLevelUnit,
            MeasureLeft,
            MeasureRight,
            FftSize,
            AverageCount,
            SampleRateHz,
            AdaptiveResolution);

    /// <summary>The units parsed and the measurement built, or the 400's message.</summary>
    public bool TryToMeasurement(out CmrrRequest? measurement, out string? error)
    {
        measurement = null;
        if (!EnumParsing.TryParse(DifferentialLevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit differentialUnit, out error))
            return false;
        if (!EnumParsing.TryParse(CommonModeLevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit commonModeUnit, out error))
            return false;

        measurement = ToMeasurement(differentialUnit, commonModeUnit);
        return true;
    }
}
