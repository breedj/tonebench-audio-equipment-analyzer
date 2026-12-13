using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The monitor measurement's REST surface. Its status is read by a long poll that sends only the
/// readings the client has not seen — see <see cref="MonitorRunner"/>.
/// </summary>
public static class MonitorEndpoints
{
    /// <summary>The longest a poll is held open — <see cref="PotTrackingEndpoints.MaxPollWaitMs"/>'s reasoning.</summary>
    public const int MaxPollWaitMs = 2000;

    public static void MapMonitorEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/monitor");

        group.MapPost("/start", async (MonitorStartRequest request, MonitorRunner runner, CancellationToken ct) =>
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

        group.MapPost("/cancel", async (MonitorRunner runner) =>
        {
            await runner.CancelAsync();
            return Results.Ok(runner.Status);
        });

        group.MapGet("/status", (MonitorRunner runner) => Results.Ok(runner.Status));

        // The status, held until it changes past `after` or for `waitMs`, carrying only the readings
        // from `since` on. No `after` is answered at once. Not behind the run guard: it changes nothing.
        group.MapGet("/poll", async (MonitorRunner runner, long? after, int? waitMs, int? since, CancellationToken ct) =>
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

            return Results.Ok(runner.Read(since ?? 0));
        });

        group.MapPost("/clear", (MonitorRunner runner) =>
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
        group.MapPost("/owner", (RunOwnerRequest request, MonitorRunner runner) =>
            Results.Ok(runner.SwitchOwner(request.Normalized)));

        group.MapPost("/save", async (
            SaveFrequencyResponseRequest request, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                long id = await saveService.SaveMonitorAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // A stored result's readings -- for redrawing it or overlaying it.
        app.MapGet("/api/measurements/{id:long}/monitor", async (
            long id, MeasurementRepository repo, IOptions<JsonOptions> jsonOptions, CancellationToken ct) =>
        {
            var stored = await ReadStoredAsync(id, repo, jsonOptions.Value.SerializerOptions, ct);
            return stored is null ? Results.NotFound() : Results.Ok(stored);
        });
    }

    /// <summary>A stored monitor result, or null where the result is not one or holds no readings.</summary>
    internal static async Task<MonitorStoredResult?> ReadStoredAsync(
        long id, MeasurementRepository repo, System.Text.Json.JsonSerializerOptions options, CancellationToken ct)
    {
        var detail = await repo.GetResultAsync(id, ct);
        if (detail is null || !MeasurementSaveService.IsMonitorKind(detail.Kind))
            return null;

        var points = await repo.GetMonitorPointsAsync(id, ct);
        if (points.Count == 0)
            return null;

        MonitorParameters? parameters;
        try
        {
            parameters = AppJson.Deserialize<MonitorParameters>(detail.ParamsJson, options);
        }
        catch (System.Text.Json.JsonException)
        {
            parameters = null;
        }

        var stimulus = parameters is not null && Enum.TryParse<MonitorStimulus>(parameters.Stimulus, out var parsed) ? parsed : MonitorStimulus.Tone;
        return new MonitorStoredResult(stimulus, parameters?.IntervalS ?? 0.0, points);
    }
}

/// <summary>Wire shape for starting a monitor run. Enums arrive as strings — see <see cref="EnumParsing"/>.</summary>
/// <param name="Stimulus">"Tone" (the default) or "Off".</param>
/// <param name="LevelUnit">"Dbv", "Volt" or "MilliVolt".</param>
public sealed record MonitorStartRequest(
    string? Stimulus = null,
    double FrequencyHz = MonitorRequest.DefaultFrequencyHz,
    double LevelValue = MonitorRequest.DefaultLevelDbv,
    string? LevelUnit = null,
    bool GenerateLeft = true,
    bool GenerateRight = true,
    double IntervalS = MonitorRequest.DefaultIntervalS,
    double DurationS = MonitorRequest.DefaultDurationS,
    int FftSize = MonitorRequest.DefaultFftSize,
    double SampleRateHz = MonitorRequest.DefaultSampleRateHz,
    int AverageCount = MonitorRequest.DefaultAverageCount)
{
    /// <summary>The measurement this request asks for, field by field — see <see cref="SteppedResponseStartRequest.ToMeasurement"/>.</summary>
    public MonitorRequest ToMeasurement(MonitorStimulus stimulus, ThdSweepLevelUnit levelUnit) =>
        new(stimulus,
            FrequencyHz,
            LevelValue,
            levelUnit,
            GenerateLeft,
            GenerateRight,
            IntervalS,
            DurationS,
            FftSize,
            SampleRateHz,
            AverageCount);

    /// <summary>The two enums parsed and the measurement built, or the 400's message.</summary>
    public bool TryToMeasurement(out MonitorRequest? measurement, out string? error)
    {
        measurement = null;

        if (!EnumParsing.TryParse(Stimulus, MonitorStimulus.Tone, out MonitorStimulus stimulus, out error))
            return false;

        if (!EnumParsing.TryParse(LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit levelUnit, out error))
            return false;

        measurement = ToMeasurement(stimulus, levelUnit);
        return true;
    }
}
