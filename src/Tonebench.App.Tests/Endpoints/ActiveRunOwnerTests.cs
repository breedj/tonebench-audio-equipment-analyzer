using Tonebench.App.Endpoints;
using Tonebench.App.Services;
using Xunit;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// <c>GET /api/runs/active</c>: which measurement a page loaded mid-run should open. The run lock
/// greys every sidebar row while anything measures and a reload selects nothing, so this answer is
/// the only way back to a run that outlived its page.
/// </summary>
public sealed class ActiveRunOwnerTests
{
    private sealed class FakeRun(bool running) : IMeasurementRun
    {
        public bool Running { get; } = running;

        public Task CancelAsync() => Task.CompletedTask;
    }

    [Fact]
    public void TheOwnerOfTheRunGoingIsTheAnswer_NotAParkedOwnerOfOneThatIsNot()
    {
        string? owner = RunOwnersEndpoints.ActiveOwner(
        [
            (new FakeRun(false), "C:/a.tbench:1"),
            (new FakeRun(true), "C:/a.tbench:4"),
            (new FakeRun(false), "C:/a.tbench:2"),
        ]);

        Assert.Equal("C:/a.tbench:4", owner);
    }

    [Fact]
    public void NothingGoing_IsNull()
    {
        Assert.Null(RunOwnersEndpoints.ActiveOwner([(new FakeRun(false), "C:/a.tbench:1")]));
        Assert.Null(RunOwnersEndpoints.ActiveOwner([]));
    }

    [Fact]
    public void TheAnswer_SerializesThroughTheAppsOwnContext()
    {
        string json = System.Text.Json.JsonSerializer.Serialize(
            new ActiveRunResponse(null), Tonebench.App.Json.AppJsonContext.Default.ActiveRunResponse);
        Assert.Equal("{\"owner\":null}", json);
    }
}
