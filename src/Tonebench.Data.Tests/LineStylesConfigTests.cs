using System.Text.Json;

namespace Tonebench.Data.Tests;

/// <summary>
/// The chart line styles document (Configuration ▸ Chart lines). The role ids are the client's, so
/// nothing is checked about them beyond their being short non-empty strings; what is checked is what
/// reaches a canvas or a style attribute, because this document is reachable by hand.
/// </summary>
public class LineStylesConfigTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public void Default_IsNoSettingAtAll_WhichReadsAsTheBuiltInColours()
    {
        Assert.Empty(LineStylesConfig.Default.Lines);
        Assert.True(LineStylesConfig.Default.IsValid);
    }

    [Fact]
    public void ASetting_SurvivesARoundTrip_WithItsUnsetFieldsLeftNull()
    {
        var styles = new LineStylesConfig(new Dictionary<string, LineStyleSetting>
        {
            ["fft.live.left"] = new("#112233", "#AABBCC", "dotted"),
            ["fft.result.2"] = new(Light: "#000000"),
        });

        var back = JsonSerializer.Deserialize<LineStylesConfig>(JsonSerializer.Serialize(styles, Web), Web);

        Assert.NotNull(back);
        Assert.Equal(new LineStyleSetting("#112233", "#AABBCC", "dotted"), back!.Lines["fft.live.left"]);
        Assert.Equal(new LineStyleSetting("#000000"), back.Lines["fft.result.2"]);
        Assert.True(back.IsValid);
    }

    [Theory]
    [InlineData("red", null, null)]
    [InlineData("#12345", null, null)]
    [InlineData("#1234567", null, null)]
    [InlineData("#12345g", null, null)]
    [InlineData(null, "url(x)", null)]
    [InlineData(null, null, "wavy")]
    public void AnythingButAHexColourOrANamedStyle_IsRefused(string? light, string? dark, string? dash)
    {
        var styles = new LineStylesConfig(new Dictionary<string, LineStyleSetting> { ["fft.live.left"] = new(light, dark, dash) });
        Assert.False(styles.IsValid);
    }

    [Fact]
    public void AnEmptyOrOverlongKey_IsRefused()
    {
        Assert.False(new LineStylesConfig(new Dictionary<string, LineStyleSetting> { [" "] = new() }).IsValid);
        Assert.False(new LineStylesConfig(new Dictionary<string, LineStyleSetting> { [new string('a', 81)] = new() }).IsValid);
    }

    [Theory]
    [InlineData("solid")]
    [InlineData("dashed")]
    [InlineData("dotted")]
    [InlineData("dashdot")]
    public void EachNamedStyle_IsAccepted(string dash)
    {
        Assert.True(new LineStylesConfig(new Dictionary<string, LineStyleSetting> { ["fft.peakHold"] = new(Dash: dash) }).IsValid);
    }
}
