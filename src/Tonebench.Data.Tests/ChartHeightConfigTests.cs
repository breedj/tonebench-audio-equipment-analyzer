using System.Text.Json;

namespace Tonebench.Data.Tests;

/// <summary>
/// The chart-height document: how tall each measurement screen's chart was dragged to, per kind.
///
/// <para>The keys are the client's own vocabulary (see its <c>chartHeightKey</c>), so the server
/// stores the strings and checks nothing about them beyond their being strings. What it does check
/// is the <i>height</i>, and that check is the point of these: this document is reachable by hand
/// and is read on every startup, so a figure outside the bounds has to be refused rather than
/// handed back as a chart nobody can see the whole of.</para>
/// </summary>
public class ChartHeightConfigTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public void Default_IsNoHeightAtAll_WhichReadsAsFitTheChartToTheView()
    {
        Assert.Empty(ChartHeightConfig.Default.Charts);
        Assert.True(ChartHeightConfig.Default.IsValid);
    }

    [Fact]
    public void AHeight_SurvivesARoundTrip()
    {
        var heights = new ChartHeightConfig(new Dictionary<string, int>
        {
            ["FftSpectrum"] = 720,
            ["Oscilloscope:trend"] = 480,
        });

        var back = JsonSerializer.Deserialize<ChartHeightConfig>(JsonSerializer.Serialize(heights, Web), Web);

        Assert.NotNull(back);
        Assert.Equal(720, back!.Charts["FftSpectrum"]);
        Assert.Equal(480, back.Charts["Oscilloscope:trend"]);
        Assert.True(back.IsValid);
    }

    [Theory]
    [InlineData(ChartHeightConfig.MinHeightPx)]
    [InlineData(ChartHeightConfig.MaxHeightPx)]
    [InlineData(720)]
    public void AHeightInsideTheBounds_IsValid(int px)
    {
        Assert.True(new ChartHeightConfig(new Dictionary<string, int> { ["FftSpectrum"] = px }).IsValid);
    }

    [Theory]
    [InlineData(ChartHeightConfig.MinHeightPx - 1)]
    [InlineData(ChartHeightConfig.MaxHeightPx + 1)]
    [InlineData(0)]
    [InlineData(-320)]
    [InlineData(100000)]
    public void AHeightOutsideTheBounds_IsRefused(int px)
    {
        Assert.False(new ChartHeightConfig(new Dictionary<string, int> { ["FftSpectrum"] = px }).IsValid);
    }

    [Fact]
    public void AnEmptyKey_IsRefused()
    {
        // Not a key any client composes — chartHeightKey answers null before the kind is known and
        // nothing is written for a null key — so one here means a hand-edited document.
        Assert.False(new ChartHeightConfig(new Dictionary<string, int> { [" "] = 720 }).IsValid);
        Assert.False(new ChartHeightConfig(new Dictionary<string, int> { [""] = 720 }).IsValid);
    }

    [Fact]
    public void TheBounds_AreTheOnesTheClientClampsTo()
    {
        // Deliberately checked twice, here and in the client's chartHeightDrag.ts: the client
        // clamps so a drag cannot run away, and this clamps because the document is a file. They
        // are not each other's backstop, which is exactly why they have to agree — a server bound
        // tighter than the client's would refuse a height somebody had just dragged to, and the
        // write fails silently by design (useChartHeight leaves the screen as dragged).
        Assert.Equal(320, ChartHeightConfig.MinHeightPx);
        Assert.Equal(4000, ChartHeightConfig.MaxHeightPx);
    }
}
