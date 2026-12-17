using Tonebench.App.Services;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The bench's microphones: the library of calibration files and which one is on each input.
///
/// <para>Its own file rather than <c>ConfigEndpoints</c>, following <c>FiltersEndpoints</c>: this
/// is a collection, and the rules — what a rename does to the assignment, what may change while a
/// run is measuring through a microphone — live in <see cref="MicrophoneLibraryService"/>, so the
/// routes only translate.</para>
///
/// <para><b>The microphone's name travels in the query string, never in the route</b>: a name such
/// as <c>EMM-6 S/N 1234</c> carries a slash, which a <c>{name}</c> segment cannot hold.</para>
///
/// <para><b>"A run is active" includes a run list</b>, whose hold keeps the bench between two
/// measurements with nothing running — the moment a stray change would land unseen between them.</para>
/// </summary>
public static class MicrophoneEndpoints
{
    public static void MapMicrophoneEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/microphones");

        group.MapGet("/", async (MicrophoneLibraryService library, CancellationToken ct) =>
            Results.Ok(await library.ReadAsync(ct)));

        group.MapPost("/import", async (
            MicrophoneImportRequest request,
            MicrophoneLibraryService library,
            DeviceSessionService session,
            IEnumerable<IMeasurementRun> runs,
            RunListHold hold,
            MicrophoneSetting microphones,
            Streaming.SpectrumPipeline pipeline,
            CancellationToken ct) =>
            await Answer(microphones, pipeline, () => library.ImportAsync(
                request.Path, request.Name, request.Replace ?? false, RunActive(session, runs, hold), ct)));

        group.MapPut("/", async (
            MicrophoneUpdateRequest request,
            string? name,
            MicrophoneLibraryService library,
            DeviceSessionService session,
            IEnumerable<IMeasurementRun> runs,
            RunListHold hold,
            MicrophoneSetting microphones,
            Streaming.SpectrumPipeline pipeline,
            CancellationToken ct) =>
            await Answer(microphones, pipeline, () => library.UpdateAsync(
                name, request.Name, request.SensitivityMvPerPa, request.Serial, request.Notes,
                RunActive(session, runs, hold), ct)));

        group.MapDelete("/", async (
            string? name,
            MicrophoneLibraryService library,
            DeviceSessionService session,
            IEnumerable<IMeasurementRun> runs,
            RunListHold hold,
            MicrophoneSetting microphones,
            Streaming.SpectrumPipeline pipeline,
            CancellationToken ct) =>
            await Answer(microphones, pipeline, () => library.DeleteAsync(name, RunActive(session, runs, hold), ct)));

        group.MapPut("/inputs", async (
            MicrophoneInputsRequest request,
            MicrophoneLibraryService library,
            DeviceSessionService session,
            IEnumerable<IMeasurementRun> runs,
            RunListHold hold,
            MicrophoneSetting microphones,
            Streaming.SpectrumPipeline pipeline,
            CancellationToken ct) =>
            await Answer(microphones, pipeline, () => library.SetInputsAsync(
                request.Enabled, request.Left, request.Right, RunActive(session, runs, hold), ct)));
    }

    private static bool RunActive(DeviceSessionService session, IEnumerable<IMeasurementRun> runs, RunListHold hold) =>
        MeasurementRunGuard.AnotherRunIsActive(session, runs) || hold.Active;

    /// <summary>
    /// Runs one library action and answers it. When the action changed a correction in force, a
    /// stopped capture is analysed again so the screen and the saved result cannot disagree with
    /// the assignment; while acquiring that is a no-op, the next tick taking the new correction up
    /// by itself -- it is applied after the averagers, so nothing is blended.
    /// </summary>
    private static async Task<IResult> Answer(
        MicrophoneSetting microphones, Streaming.SpectrumPipeline pipeline, Func<Task<MicrophoneLibraryResponse>> action)
    {
        try
        {
            int before = microphones.Version;
            var answer = await action();
            if (microphones.Version != before)
                pipeline.ReanalyseRetained();
            return Results.Ok(answer);
        }
        catch (MicrophoneLibraryRefusal refusal)
        {
            // The same shapes every other refusal in the app takes, which the client's error reader expects.
            return refusal.Status switch
            {
                StatusCodes.Status404NotFound => Results.NotFound(refusal.Message),
                StatusCodes.Status409Conflict => Results.Conflict(refusal.Message),
                _ => Results.BadRequest(refusal.Message),
            };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return Results.BadRequest(ex.Message);
        }
    }
}

/// <summary>Import a calibration file by its path on this machine; <c>Name</c> defaults to the file's own name.</summary>
public sealed record MicrophoneImportRequest(string Path, string? Name = null, bool? Replace = null);

/// <summary>The fields a user edits on an entry, all of them, so an absent sensitivity means "not known".</summary>
public sealed record MicrophoneUpdateRequest(string Name, double? SensitivityMvPerPa = null, string? Serial = null, string? Notes = null);

/// <summary>Whether the correction is on, and the microphone on each input; null or blank is none.</summary>
public sealed record MicrophoneInputsRequest(bool Enabled, string? Left = null, string? Right = null);
