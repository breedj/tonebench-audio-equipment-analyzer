using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Tonebench.App.Json;
using Tonebench.App.Services;
using Tonebench.Data;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The input-referred noise measurement's REST surface. Its status is read by a long poll on a
/// change stamp, the whole status each time -- a run's curves are a few hundred numbers.
/// </summary>
public static class InputNoiseEndpoints
{
    /// <summary>The longest a poll is held open — <see cref="PotTrackingEndpoints.MaxPollWaitMs"/>'s reasoning.</summary>
    public const int MaxPollWaitMs = 2000;

    public static void MapInputNoiseEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/input-noise");

        group.MapPost("/start", async (InputNoiseStartRequest request, InputNoiseRunner runner, CancellationToken ct) =>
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
        group.MapPost("/continue", (InputNoiseRunner runner) =>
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

        group.MapPost("/cancel", async (InputNoiseRunner runner) =>
        {
            await runner.CancelAsync();
            return Results.Ok(runner.Status);
        });

        group.MapGet("/status", (InputNoiseRunner runner) => Results.Ok(runner.Status));

        // The status, held until it changes past `after` or for `waitMs`. No `after` is answered at once.
        group.MapGet("/poll", async (InputNoiseRunner runner, long? after, int? waitMs, CancellationToken ct) =>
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

        group.MapPost("/clear", (InputNoiseRunner runner) =>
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
        group.MapPost("/owner", (RunOwnerRequest request, InputNoiseRunner runner) =>
            Results.Ok(runner.SwitchOwner(request.Normalized)));

        group.MapPost("/save", async (
            SaveFrequencyResponseRequest request, MeasurementSaveService saveService, CancellationToken ct) =>
        {
            try
            {
                long id = await saveService.SaveInputNoiseAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // A stored result's curves and readings -- for redrawing it or overlaying it.
        app.MapGet("/api/measurements/{id:long}/input-noise", async (
            long id, MeasurementRepository repo, IOptions<JsonOptions> jsonOptions, CancellationToken ct) =>
        {
            var stored = await ReadStoredAsync(id, repo, jsonOptions.Value.SerializerOptions, ct);
            return stored is null ? Results.NotFound() : Results.Ok(stored);
        });
    }

    /// <summary>A stored input-noise result with its readings back on its curves, or null where the result is not one.</summary>
    internal static async Task<InputNoiseStoredResult?> ReadStoredAsync(
        long id, MeasurementRepository repo, System.Text.Json.JsonSerializerOptions options, CancellationToken ct)
    {
        var detail = await repo.GetResultAsync(id, ct);
        if (detail is null || !MeasurementSaveService.IsInputNoiseKind(detail.Kind))
            return null;

        var curves = await repo.GetInputNoiseCurvesAsync(id, ct);
        if (curves is null)
            return null;

        InputNoiseParameters? parameters;
        try
        {
            parameters = AppJson.Deserialize<InputNoiseParameters>(detail.ParamsJson, options);
        }
        catch (System.Text.Json.JsonException)
        {
            parameters = null;
        }

        curves = curves with
        {
            Left = curves.Left is null ? null : curves.Left with { Readings = parameters?.LeftReadings },
            Right = curves.Right is null ? null : curves.Right with { Readings = parameters?.RightReadings },
        };

        return new InputNoiseStoredResult(
            parameters?.BandLowHz ?? InputNoiseRequest.DefaultStartFreqHz,
            parameters?.BandHighHz ?? InputNoiseRequest.DefaultEndFreqHz,
            parameters?.NominalInputMv ?? InputNoiseRequest.DefaultNominalInputMv,
            parameters?.FloorMeasured ?? false,
            curves,
            parameters?.Warning);
    }
}

/// <summary>Wire shape for starting an input-noise run. The unit arrives as a string — see <see cref="EnumParsing"/>.</summary>
/// <param name="LevelUnit">"Dbv", "Volt" or "MilliVolt".</param>
public sealed record InputNoiseStartRequest(
    double StartFreqHz = InputNoiseRequest.DefaultStartFreqHz,
    double EndFreqHz = InputNoiseRequest.DefaultEndFreqHz,
    int StepsPerOctave = InputNoiseRequest.DefaultStepsPerOctave,
    double LevelValue = InputNoiseRequest.DefaultLevelDbv,
    string? LevelUnit = null,
    bool MeasureLeft = true,
    bool MeasureRight = true,
    int FftSize = InputNoiseRequest.DefaultFftSize,
    int AverageCount = InputNoiseRequest.DefaultAverageCount,
    double SampleRateHz = InputNoiseRequest.DefaultSampleRateHz,
    bool AdaptiveResolution = true,
    int NoiseFftSize = InputNoiseRequest.DefaultNoiseFftSize,
    int NoiseAverageCount = InputNoiseRequest.DefaultNoiseAverageCount,
    double BandLowHz = InputNoiseRequest.DefaultStartFreqHz,
    double BandHighHz = InputNoiseRequest.DefaultEndFreqHz,
    bool ExcludeMains = false,
    double NominalInputMv = InputNoiseRequest.DefaultNominalInputMv,
    bool MeasureAnalyzerFloor = false)
{
    /// <summary>The measurement this request asks for, field by field — see <see cref="SteppedResponseStartRequest.ToMeasurement"/>.</summary>
    public InputNoiseRequest ToMeasurement(ThdSweepLevelUnit levelUnit) =>
        new(StartFreqHz,
            EndFreqHz,
            StepsPerOctave,
            LevelValue,
            levelUnit,
            MeasureLeft,
            MeasureRight,
            FftSize,
            AverageCount,
            SampleRateHz,
            AdaptiveResolution,
            NoiseFftSize,
            NoiseAverageCount,
            BandLowHz,
            BandHighHz,
            ExcludeMains,
            NominalInputMv,
            MeasureAnalyzerFloor);

    /// <summary>The unit parsed and the measurement built, or the 400's message.</summary>
    public bool TryToMeasurement(out InputNoiseRequest? measurement, out string? error)
    {
        measurement = null;
        if (!EnumParsing.TryParse(LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit levelUnit, out error))
            return false;

        measurement = ToMeasurement(levelUnit);
        return true;
    }
}
