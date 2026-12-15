using Tonebench.App.Services;
using Tonebench.Data;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The run list: which of a project's measurements the Run list dialog runs, with the wiring each
/// was given, and the hold that keeps the project open while it runs (<see cref="RunListHold"/>).
/// The list itself is sequenced in the browser -- see web/src/runList/.
/// </summary>
public static class RunListEndpoints
{
    public static void MapRunListEndpoints(this WebApplication app)
    {
        // A whole-selection write, written when the list is started: every measurement named is
        // listed with its wiring, every other measurement of the project is taken out. See
        // ProjectRepository.SetRunListAsync.
        app.MapPut("/api/projects/{id:long}/run-list", async (
            long id, SetRunListRequest request, ProjectRepository repo, CancellationToken ct) =>
        {
            var items = request.Items ?? [];
            foreach (var item in items)
            {
                if (!RunListEntry.IsValidWiring(item.Wiring))
                    return Results.BadRequest($"'{item.Wiring}' is not a wiring setup id.");
            }

            try
            {
                bool written = await repo.SetRunListAsync(
                    id, items.Select(i => (i.Id, new RunListEntry(i.Wiring))).ToList(), ct);
                return written ? Results.Ok() : Results.NotFound();
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // Taken when the list starts, renewed while it runs, released when it ends.
        app.MapPost("/api/run-list/hold", (RunListHoldRequest request, RunListHold hold, ILoggerFactory loggers) =>
        {
            var logger = loggers.CreateLogger("Tonebench.RunList");
            if (request.Active)
            {
                if (hold.Renew()) logger.LogInformation("Run list started: project switching is held until it ends");
            }
            else if (hold.Release())
            {
                logger.LogInformation("Run list ended: project switching released");
            }

            return Results.Ok(new RunListHoldResponse(hold.Active));
        });
    }
}

/// <summary>One listed measurement: its id and the wiring setup chosen for it, null for the proposed one.</summary>
public sealed record RunListItemRequest(long Id, string? Wiring);

public sealed record SetRunListRequest(IReadOnlyList<RunListItemRequest>? Items);

public sealed record RunListHoldRequest(bool Active);

public sealed record RunListHoldResponse(bool Active);
