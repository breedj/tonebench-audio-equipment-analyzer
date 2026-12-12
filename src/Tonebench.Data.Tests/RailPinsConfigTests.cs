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

    /// <summary>
    /// The shortcut modifier rides on the same document, and a document written before it existed
    /// has no such field: that reads as null, which the client takes as its default, Alt.
    /// </summary>
    [Fact]
    public void ADocumentWithoutAShortcutModifier_ReadsAsNull_AndKeepsItsPins()
    {
        var back = JsonSerializer.Deserialize<RailPinsConfig>("""{"kinds":{"FftSpectrum":["display"]}}""", Web);

        Assert.NotNull(back);
        Assert.True(back.IsValid);
        Assert.Null(back.ShortcutModifier);
        Assert.Equal(["display"], back.Kinds["FftSpectrum"]);
    }

    [Theory]
    [InlineData("Alt")]
    [InlineData("Ctrl")]
    public void AShortcutModifier_SurvivesARoundTrip(string modifier)
    {
        var pins = new RailPinsConfig(new Dictionary<string, string[]>(), modifier);

        var back = JsonSerializer.Deserialize<RailPinsConfig>(JsonSerializer.Serialize(pins, Web), Web);

        Assert.Equal(modifier, back!.ShortcutModifier);
    }

    /// <summary>
    /// Only a blank or absurd value is refused. A name this build does not know is the client's to
    /// fall back on, so it must not make the document — and every pin in it — unreadable.
    /// </summary>
    [Fact]
    public void AnUnknownShortcutModifier_IsKept_AndABlankOneRefused()
    {
        Assert.True(new RailPinsConfig(new Dictionary<string, string[]>(), "Hyper").IsValid);
        Assert.False(new RailPinsConfig(new Dictionary<string, string[]>(), " ").IsValid);
        Assert.False(new RailPinsConfig(new Dictionary<string, string[]>(), new string('x', 17)).IsValid);
    }

    /// <summary>
    /// The results drawer rides on the same document. A document written before it existed has no
    /// such field and reads as null, keeping its pins; one written with it round-trips whole.
    /// </summary>
    [Fact]
    public void TheDrawerState_SurvivesARoundTrip_AndItsAbsenceReadsAsNull()
    {
        var old = JsonSerializer.Deserialize<RailPinsConfig>("""{"kinds":{"FftSpectrum":["fft"]}}""", Web);
        Assert.Null(old!.Drawers);

        var pins = new RailPinsConfig(
            new Dictionary<string, string[]> { ["FftSpectrum"] = ["fft"] },
            "Alt",
            new Dictionary<string, ResultsDrawerState> { ["FftSpectrum"] = new("history", true, 340) });

        var back = JsonSerializer.Deserialize<RailPinsConfig>(JsonSerializer.Serialize(pins, Web), Web)!;

        Assert.True(back.IsValid);
        Assert.Equal(new ResultsDrawerState("history", true, 340), back.Drawers!["FftSpectrum"]);
        Assert.Equal(["fft"], back.Kinds["FftSpectrum"]);
    }

    /// <summary>
    /// A drawer entry is checked leniently: a tab this build does not render and a height out of
    /// range are the client's to drop and clamp, so neither may make the pins beside them unreadable.
    /// Only a missing entry, a blank kind or an absurd tab name is refused.
    /// </summary>
    [Fact]
    public void ADrawerEntry_IsCheckedOnlyForShape()
    {
        RailPinsConfig With(string kind, ResultsDrawerState? drawer) => new(
            new Dictionary<string, string[]>(), null, new Dictionary<string, ResultsDrawerState> { [kind] = drawer! });

        Assert.True(With("FftSpectrum", new("a-tab-from-a-later-build", false, -5)).IsValid);
        Assert.True(With("FftSpectrum", new(null, false, 0)).IsValid);
        Assert.False(With(" ", new("notes", true, 280)).IsValid);
        Assert.False(With("FftSpectrum", null).IsValid);
        Assert.False(With("FftSpectrum", new(new string('x', 65), true, 280)).IsValid);
    }

    /// <summary>
    /// The drawer's tab order rides on the drawer entry: absent reads as null (the screen's own order),
    /// present it round-trips in its order; a blank id is refused, an unknown one kept for the client.
    /// </summary>
    [Fact]
    public void ADrawersTabOrder_SurvivesARoundTrip_AndOnlyItsShapeIsChecked()
    {
        var old = JsonSerializer.Deserialize<RailPinsConfig>("""{"kinds":{},"drawers":{"FFTSpectrum":{"tab":"notes","open":true,"heightPx":0}}}""", Web)!;
        Assert.Null(old.Drawers!["FFTSpectrum"].Order);

        string[] order = ["history", "readouts", "a-tab-from-a-later-build"];
        var pins = new RailPinsConfig(new Dictionary<string, string[]>(), null,
            new Dictionary<string, ResultsDrawerState> { ["FFTSpectrum"] = new("notes", true, 0, order) });
        var back = JsonSerializer.Deserialize<RailPinsConfig>(JsonSerializer.Serialize(pins, Web), Web)!;

        Assert.True(back.IsValid);
        Assert.Equal(order, back.Drawers!["FFTSpectrum"].Order);
        Assert.False(new RailPinsConfig(new Dictionary<string, string[]>(), null,
            new Dictionary<string, ResultsDrawerState> { ["FFTSpectrum"] = new("notes", true, 0, ["readouts", " "]) }).IsValid);
    }

    /// <summary>
    /// The Readouts tiles ride on the same document. Absent reads as null — the client's "open the
    /// default tiles" — and keeps the pins; present, the list round-trips in its own order, the bar
    /// and its absence included. An empty list is a bench that removed every tile, not an error.
    /// </summary>
    [Fact]
    public void TheReadouts_SurviveARoundTrip_InOrder_AndTheirAbsenceReadsAsNull()
    {
        var old = JsonSerializer.Deserialize<RailPinsConfig>("""{"kinds":{"FftSpectrum":["fft"]}}""", Web);
        Assert.Null(old!.Readouts);

        ReadoutWidgetState[] tiles =
        [
            new("w2", "RMS Volts", "RMS dBV", "R", 4, 2, new ReadoutBarRange(-80, 20)),
            new("w1", "Freq Hz", null, "L", 2, 1, null, Spark: true, X: 4, Y: 3),
        ];
        var pins = new RailPinsConfig(
            new Dictionary<string, string[]> { ["FftSpectrum"] = ["fft"] },
            null,
            null,
            new Dictionary<string, ReadoutWidgetState[]> { ["FftSpectrum"] = tiles, ["ImdVsAmplitude"] = [] });

        var back = JsonSerializer.Deserialize<RailPinsConfig>(JsonSerializer.Serialize(pins, Web), Web)!;

        Assert.True(back.IsValid);
        Assert.Equal(tiles, back.Readouts!["FftSpectrum"]);
        Assert.Empty(back.Readouts["ImdVsAmplitude"]);
        Assert.Equal(["fft"], back.Kinds["FftSpectrum"]);
    }

    /// <summary>
    /// A tile is checked for shape only: a reading this build does not know, a channel it does not
    /// know and a size out of range are the client's to drop and clamp. Refused: a missing entry, a
    /// blank kind, and a list longer than anything a bench could read.
    /// </summary>
    [Fact]
    public void AReadoutsEntry_IsCheckedOnlyForShape()
    {
        RailPinsConfig With(string kind, ReadoutWidgetState[]? tiles) => new(
            new Dictionary<string, string[]>(), null, null, new Dictionary<string, ReadoutWidgetState[]> { [kind] = tiles! });

        Assert.True(With("FftSpectrum", [new("w1", "A reading from a later build", null, "Q", -3, 99, null)]).IsValid);
        Assert.False(With(" ", []).IsValid);
        Assert.False(With("FftSpectrum", null).IsValid);
        Assert.False(With("FftSpectrum", [null!]).IsValid);
        Assert.False(With("FftSpectrum", Enumerable.Range(0, RailPinsConfig.MaxReadoutsPerKind + 1)
            .Select(i => new ReadoutWidgetState($"w{i}", "THD %", null, "L", 2, 1, null)).ToArray()).IsValid);
    }

    /// <summary>
    /// The dock rides on the same document: which drawer tabs are out of the drawer and where.
    /// Absent reads as null — every tab in the drawer — and keeps the pins; present, it round-trips.
    /// A zone this build does not know is kept, the client sending that panel home.
    /// </summary>
    [Fact]
    public void TheDock_SurvivesARoundTrip_AndOnlyItsShapeIsChecked()
    {
        var old = JsonSerializer.Deserialize<RailPinsConfig>("""{"kinds":{"FftSpectrum":["fft"]}}""", Web);
        Assert.Null(old!.Docks);

        var dock = new Dictionary<string, Dictionary<string, DockPlacement>>
        {
            ["FFTSpectrum"] = new() { ["tab:harmonics"] = new("center-top", 0), ["tab:readouts"] = new("a zone from a later build", 1) },
        };
        var pins = new RailPinsConfig(new Dictionary<string, string[]>(), null, null, null, dock);
        var back = JsonSerializer.Deserialize<RailPinsConfig>(JsonSerializer.Serialize(pins, Web), Web)!;

        Assert.True(back.IsValid);
        Assert.Equal(new DockPlacement("center-top", 0), back.Docks!["FFTSpectrum"]["tab:harmonics"]);

        RailPinsConfig With(string panel, DockPlacement? place) => new(
            new Dictionary<string, string[]>(), null, null, null,
            new Dictionary<string, Dictionary<string, DockPlacement>> { ["FFTSpectrum"] = new() { [panel] = place! } });
        Assert.False(With(" ", new("center-top", 0)).IsValid);
        Assert.False(With("tab:notes", null).IsValid);
        Assert.False(With(new string('x', 65), new("center-top", 0)).IsValid);
    }
}
