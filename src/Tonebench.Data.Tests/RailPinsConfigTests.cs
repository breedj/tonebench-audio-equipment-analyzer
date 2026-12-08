using System.Text.Json;

namespace Tonebench.Data.Tests;

/// <summary>
/// The rail-pins document: which icon-rail panels are pinned beside the chart, per measurement kind,
/// in the order they stack.
///
/// <para>One list is both "which" and "in what order", so the round trip has to keep the order as
/// well as the members — a document that came back sorted would restack a bench's pinned panels
/// every time the app started. Registration in <c>AppJsonContext</c> is covered by
/// <c>RequestBodyRegistrationTests</c>, the PUT route binding this type.</para>
/// </summary>
public class RailPinsConfigTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public void Default_IsNothingPinned_WhichIsTheChartAtFullWidth()
    {
        Assert.Empty(RailPinsConfig.Default.Kinds);
        Assert.True(RailPinsConfig.Default.IsValid);
    }

    [Fact]
    public void APinList_SurvivesARoundTrip_InItsOwnOrder()
    {
        var pins = new RailPinsConfig(new Dictionary<string, string[]>
        {
            ["FftSpectrum"] = ["display", "generator", "fft"],
        });

        var back = JsonSerializer.Deserialize<RailPinsConfig>(JsonSerializer.Serialize(pins, Web), Web);

        Assert.NotNull(back);
        Assert.True(back.IsValid);
        Assert.Equal(["display", "generator", "fft"], back.Kinds["FftSpectrum"]);
    }

    /// <summary>Everything unpinned is an empty list, and that is a real state rather than an error.</summary>
    [Fact]
    public void AnEmptyPinList_IsValid()
    {
        Assert.True(new RailPinsConfig(new Dictionary<string, string[]> { ["FftSpectrum"] = [] }).IsValid);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void AnEmptyKind_IsRefused(string kind)
    {
        Assert.False(new RailPinsConfig(new Dictionary<string, string[]> { [kind] = ["generator"] }).IsValid);
    }

    [Fact]
    public void AnEmptyItemId_IsRefused()
    {
        Assert.False(new RailPinsConfig(new Dictionary<string, string[]> { ["FftSpectrum"] = ["generator", " "] }).IsValid);
    }

    /// <summary>
    /// An id this build does not render is kept, not refused: the client drops it when it reads the
    /// list, and refusing the document would throw away every other kind's pins with it.
    /// </summary>
    [Fact]
    public void AnIdThisBuildDoesNotKnow_IsValid()
    {
        Assert.True(new RailPinsConfig(new Dictionary<string, string[]>
        {
            ["FftSpectrum"] = ["a-panel-removed-later", "generator"],
        }).IsValid);
    }
}
