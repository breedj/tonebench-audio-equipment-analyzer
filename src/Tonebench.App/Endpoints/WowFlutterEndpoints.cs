using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The wow and flutter measurement's REST surface. Its status is read by a long poll on a change
/// stamp, the whole status each time: the analysis is redone over the whole run on each pass, so
/// there is nothing to send by increments.
/// </summary>
public static class WowFlutterEndpoints
{
    /// <summary>The longest a poll is held open -- <see cref="PotTrackingEndpoints.MaxPollWaitMs"/>'s reasoning.</summary>
    public const int MaxPollWaitMs = 2000;

    public static void MapWowFlutterEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/wow-flutter");

        group.MapPost("/start", async (WowFlutterStartRequest request, WowFlutterRunner runner, CancellationToken ct) =>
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

        group.MapPost("/cancel", async (WowFlutterRunner runner) =>
        {
            await runner.CancelAsync();
            return Results.Ok(runner.Status);
        });

        group.MapGet("/status", (WowFlutterRunner runner) => Results.Ok(runner.Status));

        // The status, held until it changes past `after` or for `waitMs`. No `after` is answered at once.
        group.MapGet("/poll", async (WowFlutterRunner runner, long? after, int? waitMs, CancellationToken ct) =>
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

        group.MapPost("/clear", (WowFlutterRunner runner) =>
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
        group.MapPost("/owner", (RunOwnerRequest request, WowFlutterRunner runner) =>
            Results.Ok(runner.SwitchOwner(request.Normalized)));

        group.MapPost("/save", async (
            SaveFrequencyResponseRequest request, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                long id = await saveService.SaveWowFlutterAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // A stored result, re-analysed from its stored deviation signal -- for redrawing or overlaying it.
        app.MapGet("/api/measurements/{id:long}/wow-flutter", async (
            long id, MeasurementRepository repo, IOptions<JsonOptions> jsonOptions, CancellationToken ct) =>
        {
            var stored = await ReadStoredAsync(id, repo, jsonOptions.Value.SerializerOptions, ct);
            return stored is null ? Results.NotFound() : Results.Ok(stored);
        });
    }

    /// <summary>A stored result's settings and stored signal, or null where the result is not a wow and flutter run.</summary>
    internal static async Task<(MeasurementDetail Detail, WowFlutterParameters? Parameters, StoredPcm Pcm)?> LoadAsync(
        long id, MeasurementRepository repo, System.Text.Json.JsonSerializerOptions options, CancellationToken ct)
    {
        var detail = await repo.GetResultAsync(id, ct);
        if (detail is null || !MeasurementSaveService.IsWowFlutterKind(detail.Kind))
            return null;

        var pcm = await repo.GetCapturePcmAsync(detail.CaptureId, ct);
        if (pcm is null || pcm.Channels.Length == 0)
            return null;

        WowFlutterParameters? parameters;
        try
        {
            parameters = AppJson.Deserialize<WowFlutterParameters>(detail.ParamsJson, options);
        }
        catch (System.Text.Json.JsonException)
        {
            parameters = null;
        }

        return (detail, parameters, pcm);
    }

    /// <summary>Which input each stored channel is, from the parameters or, failing them, the order a run stores them in.</summary>
    internal static IReadOnlyList<string> ChannelNames(WowFlutterParameters? parameters, int count) =>
        parameters?.Channels is { Count: > 0 } names && names.Count == count
            ? names
            : count == 2 ? ["Left", "Right"] : parameters?.ReadRight == true && parameters.ReadLeft == false ? ["Right"] : ["Left"];

    internal static async Task<WowFlutterStoredResult?> ReadStoredAsync(
        long id, MeasurementRepository repo, System.Text.Json.JsonSerializerOptions options, CancellationToken ct)
    {
        if (await LoadAsync(id, repo, options, ct) is not { } loaded)
            return null;

        var (_, parameters, pcm) = loaded;
        double carrierHz = parameters?.CarrierHz ?? WowFlutterRequest.DefaultCarrierHz;
        var names = ChannelNames(parameters, pcm.Channels.Length);

        WowFlutterChannelResult? left = null, right = null;
        for (int ch = 0; ch < pcm.Channels.Length; ch++)
        {
            bool isRight = names[ch] == "Right";
            double? levelDbv = isRight ? parameters?.RightCarrierLevelDbv : parameters?.LeftCarrierLevelDbv;
            double? peakV = levelDbv is { } l ? Math.Sqrt(2.0) * Math.Pow(10.0, l / 20.0) : null;
            var result = WowFlutterRunner.Analyse(Array.ConvertAll(pcm.Channels[ch], v => (float)v), pcm.SampleRateHz, carrierHz, peakV);
            if (isRight)
                right = result;
            else
                left = result;
        }

        var source = parameters is not null && Enum.TryParse<WowFlutterSource>(parameters.Source, out var parsed) ? parsed : WowFlutterSource.Record;
        return new WowFlutterStoredResult(carrierHz, source, parameters?.DurationS ?? 0.0, left, right, parameters?.Warning);
    }
}

/// <summary>Wire shape for starting a wow and flutter run. The enums arrive as strings -- see <see cref="EnumParsing"/>.</summary>
/// <param name="Source">"Record" or "PlayTone".</param>
/// <param name="LevelUnit">"Dbv", "Volt" or "MilliVolt".</param>
public sealed record WowFlutterStartRequest(
    double CarrierHz = WowFlutterRequest.DefaultCarrierHz,
    string? Source = null,
    double LevelValue = WowFlutterRequest.DefaultLevelDbv,
    string? LevelUnit = null,
    bool ReadLeft = true,
    bool ReadRight = false,
    double DurationS = WowFlutterRequest.DefaultDurationS,
    double SampleRateHz = WowFlutterRequest.DefaultSampleRateHz,
    string? FilePath = null)
{
    /// <summary>The measurement this request asks for, field by field -- see <see cref="SteppedResponseStartRequest.ToMeasurement"/>.</summary>
    public WowFlutterRequest ToMeasurement(WowFlutterSource source, ThdSweepLevelUnit levelUnit) =>
        new(CarrierHz,
            source,
            LevelValue,
            levelUnit,
            ReadLeft,
            ReadRight,
            DurationS,
            SampleRateHz)
        {
            FilePath = FilePath,
        };

    /// <summary>The enums parsed and the measurement built, or the 400's message.</summary>
    public bool TryToMeasurement(out WowFlutterRequest? measurement, out string? error)
    {
        measurement = null;
        if (!EnumParsing.TryParse(Source, WowFlutterSource.Record, out WowFlutterSource source, out error))
            return false;
        if (!EnumParsing.TryParse(LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit unit, out error))
            return false;

        measurement = ToMeasurement(source, unit);
        return true;
    }
}
