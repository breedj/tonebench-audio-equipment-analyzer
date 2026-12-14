using Tonebench.App.Services;
using Tonebench.App.Streaming;

namespace Tonebench.App.Endpoints;

/// <summary>
/// "These measurements no longer exist." The counterpart of the eight <c>POST .../owner</c> calls:
/// those say which measurement a runner's results belong to now, and this says that a measurement
/// they may still be held under has been destroyed.
///
/// <para><b>One call for all nine stores</b>, unlike the owner switches. A switch is an arrival at
/// one screen and touches the one runner that screen draws; this is not about a screen at all — a
/// destroyed measurement may have a parked run in any of them and a parked snapshot besides — so
/// splitting it would be nine round trips to say one thing.</para>
///
/// <para><b>The client names the owners, and this end still never parses one.</b> The key is the
/// browser's "projectId:typeId" string (see <c>measurements/liveOwner.ts</c>); building it here
/// would make the server know a format that is deliberately the client's, so the trash view sends
/// the keys of what it just destroyed and this hands them straight to the stores. See
/// <see cref="RunOwnerRequest"/>, whose opaqueness this preserves.</para>
///
/// <para><b>Not behind <see cref="MeasurementRunGuard"/></b>, for <c>TrashEndpoints</c>' reason and
/// one of its own: the destructive trash actions it follows are not guarded either, and each store
/// refuses to touch a run that is still going (see <c>ThdSweepRunner.ForgetOwner</c>).</para>
/// </summary>
public static class RunOwnersEndpoints
{
    public static void MapRunOwnerEndpoints(this WebApplication app)
    {
        // Idempotent, and quiet about owners it has never heard of: the trash sends every
        // measurement it destroyed, and most of them will never have been run in this process.
        app.MapPost("/api/runs/forget", (
            RunOwnersRequest request,
            ThdSweepRunner thd,
            ImdSweepRunner imd,
            FrequencyResponseRunner response,
            SteppedResponseRunner stepped,
            CrosstalkRunner crosstalk,
            ImpedanceRunner impedance,
            ImpulseResponseRunner impulse,
            OutputImpedanceRunner outputImpedance,
            OscilloscopeRunner oscilloscope,
            PotTrackingRunner potTracking,
            MonitorRunner monitor,
            InputNoiseRunner inputNoise,
            CmrrRunner cmrr,
            WowFlutterRunner wowFlutter,
            SpectrumPipeline pipeline) =>
        {
            foreach (string owner in request.Normalized)
            {
                potTracking.ForgetOwner(owner);
                monitor.ForgetOwner(owner);
                inputNoise.ForgetOwner(owner);
                cmrr.ForgetOwner(owner);
                wowFlutter.ForgetOwner(owner);
                thd.ForgetOwner(owner);
                imd.ForgetOwner(owner);
                response.ForgetOwner(owner);
                stepped.ForgetOwner(owner);
                crosstalk.ForgetOwner(owner);
                impedance.ForgetOwner(owner);
                impulse.ForgetOwner(owner);
                outputImpedance.ForgetOwner(owner);
                oscilloscope.ForgetOwner(owner);
                pipeline.ForgetRetentionOwner(owner);
            }

            return Results.NoContent();
        });

        // Which measurement owns the run that is going, so a page loaded mid-run can open it. A reload
        // starts with nothing selected and the run lock greys every row while anything measures, so
        // without this a run outliving its page -- an hour-long monitor above all -- could not be
        // reached again until it ended.
        app.MapGet("/api/runs/active", (
            ThdSweepRunner thd,
            ImdSweepRunner imd,
            FrequencyResponseRunner response,
            SteppedResponseRunner stepped,
            CrosstalkRunner crosstalk,
            ImpedanceRunner impedance,
            ImpulseResponseRunner impulse,
            OutputImpedanceRunner outputImpedance,
            OscilloscopeRunner oscilloscope,
            PotTrackingRunner potTracking,
            MonitorRunner monitor,
            InputNoiseRunner inputNoise,
            CmrrRunner cmrr,
            WowFlutterRunner wowFlutter) =>
            Results.Ok(new ActiveRunResponse(ActiveOwner(
            [
                (thd, thd.Owner), (imd, imd.Owner), (response, response.Owner), (stepped, stepped.Owner),
                (crosstalk, crosstalk.Owner), (impedance, impedance.Owner), (impulse, impulse.Owner),
                (outputImpedance, outputImpedance.Owner), (oscilloscope, oscilloscope.Owner),
                (potTracking, potTracking.Owner), (monitor, monitor.Owner), (inputNoise, inputNoise.Owner), (cmrr, cmrr.Owner),
                (wowFlutter, wowFlutter.Owner),
            ]))));
    }

    /// <summary>
    /// The owner of the first run that is going, or null when none is -- or when the one going has no
    /// owner, which a run started before any screen said whose it was can be.
    /// </summary>
    public static string? ActiveOwner(IEnumerable<(IMeasurementRun Run, string? Owner)> runs) =>
        runs.FirstOrDefault(r => r.Run.Running).Owner;
}

/// <summary>The answer of <c>GET /api/runs/active</c>: the owner key of the run going, null for none.</summary>
public sealed record ActiveRunResponse(string? Owner);

/// <summary>
/// The measurements that have stopped existing, by the same opaque owner key
/// <see cref="RunOwnerRequest"/> carries. Absent or empty is a no-op rather than an error — the
/// trash reports what it destroyed, and destroying only results destroys no measurement at all.
/// </summary>
public sealed record RunOwnersRequest(IReadOnlyList<string>? Owners)
{
    /// <summary>The owners worth acting on: blank entries are nobody, and nobody owns nothing.</summary>
    public IEnumerable<string> Normalized =>
        (Owners ?? []).Where(o => !string.IsNullOrWhiteSpace(o));
}
