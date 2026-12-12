using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The potentiometer-tracking measurement's REST surface. The status is read by a long poll rather
/// than a progress frame — see <see cref="PotTrackingRunner"/> — and a stored result is binned again
/// from its records on the way out.
/// </summary>
public static class PotTrackingEndpoints
{
    /// <summary>The longest a poll is held open. Short enough that a dropped connection is noticed, long enough that an idle screen is not a request storm.</summary>
    public const int MaxPollWaitMs = 2000;

    public static void MapPotTrackingEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/pot-tracking");

        group.MapPost("/start", async (PotTrackingStartRequest request, PotTrackingRunner runner, CancellationToken ct) =>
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

        // The setup steps of a run and no tracking: what a panel stores for the Stored reference
        // mode. Answers when it is done, a second or two.
        group.MapPost("/capture-reference", async (PotTrackingStartRequest request, PotTrackingRunner runner, CancellationToken ct) =>
        {
            if (!request.TryToMeasurement(out var measurement, out var error))
                return Results.BadRequest(error);

            try
            {
                return Results.Ok(await runner.CaptureReferenceAsync(measurement!, ct));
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

        group.MapPost("/cancel", async (PotTrackingRunner runner) =>
        {
            await runner.CancelAsync();
            return Results.Ok(runner.Status);
        });

        group.MapGet("/status", (PotTrackingRunner runner) => Results.Ok(runner.Status));

        // The status, held until it changes past `after` or for `waitMs`. No `after` is answered at
        // once. Not behind the run guard: it changes nothing.
        group.MapGet("/poll", async (PotTrackingRunner runner, long? after, int? waitMs, CancellationToken ct) =>
        {
            if (after is { } stamp)
            {
                try
                {
                    await runner.WaitForChangeAsync(stamp, TimeSpan.FromMilliseconds(Math.Clamp(waitMs ?? 0, 0, MaxPollWaitMs)), ct);
                }
                catch (OperationCanceledException)
                {
                    // The client let go of a parked request -- nothing is listening for this answer.
                    return Results.NoContent();
                }
            }

            return Results.Ok(runner.Read());
        });

        group.MapPost("/clear", (PotTrackingRunner runner) =>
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
        group.MapPost("/owner", (RunOwnerRequest request, PotTrackingRunner runner) =>
            Results.Ok(runner.SwitchOwner(request.Normalized)));

        group.MapPost("/save", async (
            SaveFrequencyResponseRequest request, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                long id = await saveService.SavePotTrackingAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // A stored result, binned again from its records -- for redrawing it or overlaying it.
        app.MapGet("/api/measurements/{id:long}/pot-tracking", async (
            long id, MeasurementRepository repo, IOptions<JsonOptions> jsonOptions, CancellationToken ct) =>
        {
            var stored = await ReadStoredAsync(id, repo, jsonOptions.Value.SerializerOptions, ct);
            return stored is null ? Results.NotFound() : Results.Ok(stored.Value.Result);
        });
    }

    /// <summary>
    /// A stored result's parameters, records and binned curve, or null where the result is not a
    /// potentiometer-tracking one, has no records, or carries no reference.
    /// </summary>
    internal static async Task<(PotTrackingParameters Parameters, IReadOnlyList<PotTrackingSampleRow> Rows, PotTrackingStoredResult Result)?> ReadStoredAsync(
        long id, MeasurementRepository repo, System.Text.Json.JsonSerializerOptions options, CancellationToken ct)
    {
        var detail = await repo.GetResultAsync(id, ct);
        if (detail is null || !MeasurementSaveService.IsPotTrackingKind(detail.Kind))
            return null;

        var rows = await repo.GetPotTrackingSamplesAsync(id, ct);
        if (rows.Count == 0)
            return null;

        PotTrackingParameters? parameters;
        try
        {
            parameters = AppJson.Deserialize<PotTrackingParameters>(detail.ParamsJson, options);
        }
        catch (System.Text.Json.JsonException)
        {
            return null;
        }

        if (parameters is null || PotTrackingResults.From(parameters, rows) is not { } result)
            return null;

        return (parameters, rows, result);
    }
}

/// <summary>
/// Wire shape for starting a potentiometer-tracking run, and for capturing its reference. Enums
/// arrive as strings — see <see cref="EnumParsing"/>.
/// </summary>
/// <param name="LevelUnit">"Dbv", "Volt" or "MilliVolt".</param>
/// <param name="ReferenceMode">"AtStart" (the default), "Stored" or "None".</param>
public sealed record PotTrackingStartRequest(
    double FrequencyHz = PotTrackingRequest.DefaultFrequencyHz,
    double LevelValue = PotTrackingRequest.DefaultLevelDbv,
    string? LevelUnit = null,
    int FftSize = PotTrackingRequest.DefaultFftSize,
    double SampleRateHz = PotTrackingRequest.DefaultSampleRateHz,
    string? ReferenceMode = null,
    double? StoredReferenceLeftGainDb = null,
    double? StoredReferenceRightGainDb = null,
    double FloorMarginDb = Dsp.PotTracking.DefaultFloorMarginDb,
    double BinWidthDb = Dsp.PotTracking.DefaultBinWidthDb,
    double ToleranceDb = PotTrackingRequest.DefaultToleranceDb,
    double ToleranceDownToDb = PotTrackingRequest.DefaultToleranceDownToDb)
{
    /// <summary>
    /// The measurement this request asks for, written out field by field so a field left out is a
    /// test failure rather than a silent default — see <see cref="SteppedResponseStartRequest.ToMeasurement"/>.
    /// </summary>
    public PotTrackingRequest ToMeasurement(ThdSweepLevelUnit levelUnit, PotTrackingReferenceMode referenceMode) =>
        new(FrequencyHz,
            LevelValue,
            levelUnit,
            FftSize,
            SampleRateHz,
            referenceMode,
            StoredReferenceLeftGainDb is { } left && StoredReferenceRightGainDb is { } right
                ? new PotTrackingStoredReference(left, right)
                : null,
            FloorMarginDb,
            BinWidthDb,
            ToleranceDb,
            ToleranceDownToDb);

    /// <summary>The two enums parsed and the measurement built, or the 400's message.</summary>
    public bool TryToMeasurement(out PotTrackingRequest? measurement, out string? error)
    {
        measurement = null;

        if (!EnumParsing.TryParse(LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit levelUnit, out error))
            return false;

        if (!EnumParsing.TryParse(ReferenceMode, PotTrackingReferenceMode.AtStart, out PotTrackingReferenceMode referenceMode, out error))
            return false;

        measurement = ToMeasurement(levelUnit, referenceMode);
        return true;
    }
}
