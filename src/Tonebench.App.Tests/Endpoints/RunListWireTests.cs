using System.Text.Json;
using Tonebench.App.Endpoints;
using Tonebench.App.Json;
using Tonebench.Data;

namespace Tonebench.App.Tests.Endpoints;

/// <summary>
/// The run list's wire shapes go through the app's source-generated context and nothing else: a
/// request record that context does not name builds perfectly and fails only when a request
/// arrives, and a field a response record forgets is not an error but a default.
/// </summary>
public class RunListWireTests
{
    [Fact]
    public void TheRequests_ReadThroughTheAppsOwnContext()
    {
        var list = JsonSerializer.Deserialize(
            """{"items":[{"id":3,"wiring":null},{"id":7,"wiring":"power-amp"}]}""",
            AppJsonContext.Default.SetRunListRequest);
        Assert.Equal([new RunListItemRequest(3, null), new RunListItemRequest(7, "power-amp")], list!.Items);

        Assert.True(JsonSerializer.Deserialize("""{"active":true}""", AppJsonContext.Default.RunListHoldRequest)!.Active);
        Assert.Equal("""{"active":false}""", JsonSerializer.Serialize(new RunListHoldResponse(false), AppJsonContext.Default.RunListHoldResponse));
    }

    [Fact]
    public void AMeasurementType_CarriesItsPlaceInTheRunList_AsRunListWiring()
    {
        var response = new MeasurementTypeResponse(1, 1, "FFTSpectrum", "A", null, "{}", 0, DateTimeOffset.UnixEpoch, new RunListEntry("loopback"));
        string json = JsonSerializer.Serialize(response, AppJsonContext.Default.MeasurementTypeResponse);
        Assert.Contains("\"runList\":{\"wiring\":\"loopback\"}", json);

        string unlisted = JsonSerializer.Serialize(response with { RunList = null }, AppJsonContext.Default.MeasurementTypeResponse);
        Assert.Contains("\"runList\":null", unlisted);
    }

    /// <summary>The response repeats the repository's row field for field, so a field added to one is in the other.</summary>
    [Fact]
    public void TheResponse_NamesEveryFieldOfTheRepositorysRow()
    {
        var rowFields = typeof(MeasurementTypeRow).GetConstructors().Single().GetParameters().Select(p => p.Name);
        var responseFields = typeof(MeasurementTypeResponse).GetConstructors().Single().GetParameters().Select(p => p.Name);
        Assert.Equal(rowFields, responseFields);
    }
}
