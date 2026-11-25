using Tonebench.Dsp;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// Two chains carrying the same settings are the same chain, which a record does not give for free.
///
/// <para><b>This is a regression suite, and the regression is worth stating.</b> A record compares
/// each member with <c>EqualityComparer&lt;T&gt;.Default</c>, and for an
/// <see cref="IReadOnlyList{T}"/> that is <i>reference</i> equality — so until 2026-11-23 two
/// chains holding identical blocks compared unequal while the blocks themselves compared equal.
/// <c>SpectrumPipeline</c> keys its analysis filters on "is this the chain I already have",
/// precisely so re-sending an unchanged chain does not throw the settled state away; with reference
/// equality that test was always false, so every <c>spectrum-config</c> write rebuilt the cascades
/// from zero state and put a filter transient into whatever record was being filled.</para>
///
/// <para>The first case below is that fault stated as a test: it fails against the generated
/// equality and passes against the written one.</para>
/// </summary>
public class FilterSpecEqualityTests
{
    [Fact]
    public void TwoChainsBuiltFromTheSameSettings_AreEqual()
    {
        var a = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 1000.0, Order: 4)]);
        var b = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 1000.0, Order: 4)]);

        Assert.Equal(a, b);
        Assert.True(a == b);
        Assert.Equal(a.GetHashCode(), b.GetHashCode());
    }

    [Fact]
    public void APairOfChains_IsEqualWhenBothSidesAre()
    {
        FilterChainSpec Chain() => new([new FilterBlockSpec(FilterKind.Notch, 50.0, Q: 8.0)]);

        Assert.Equal(new ChannelFilterSpec(Chain(), Chain()), new ChannelFilterSpec(Chain(), Chain()));
        Assert.NotEqual(new ChannelFilterSpec(Chain(), null), new ChannelFilterSpec(Chain(), Chain()));
    }

    [Theory]
    [InlineData(1100.0, 4)]
    [InlineData(1000.0, 2)]
    public void AChainWhoseBlockDiffers_IsNotEqual(double freqHz, int order)
    {
        var a = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, 1000.0, Order: 4)]);
        var b = new FilterChainSpec([new FilterBlockSpec(FilterKind.LowPass, freqHz, Order: order)]);

        Assert.NotEqual(a, b);
    }

    [Fact]
    public void TheWholePatchBypass_IsPartOfIt()
    {
        var blocks = new[] { new FilterBlockSpec(FilterKind.LowPass, 1000.0) };

        Assert.NotEqual(new FilterChainSpec(blocks), new FilterChainSpec(blocks, Bypassed: true));
    }

    /// <summary>
    /// The order of the blocks counts, although a cascade's <i>response</i> does not depend on it:
    /// the patch is what is being compared, and two patches with their nodes in different places
    /// are two patches — their layout differs, and under wiring so does what they do.
    /// </summary>
    [Fact]
    public void TheOrderOfTheBlocks_CountsEvenThoughACascadesResponseDoesNot()
    {
        var low = new FilterBlockSpec(FilterKind.LowPass, 1000.0);
        var high = new FilterBlockSpec(FilterKind.HighPass, 100.0);

        Assert.NotEqual(new FilterChainSpec([low, high]), new FilterChainSpec([high, low]));
    }

    /// <summary>
    /// The wires count, and <b>absent wires are not empty wires</b> — which is the one distinction
    /// <see cref="FilterChainSpec.IsGraph"/> exists to make: null is a cascade in list order and an
    /// empty list is a patch with nothing wired, i.e. silence.
    /// </summary>
    [Fact]
    public void TheWiresCount_AndNoWiresIsNotAnEmptyListOfThem()
    {
        var blocks = new[] { new FilterBlockSpec(FilterKind.LowPass, 1000.0) };

        Assert.NotEqual(new FilterChainSpec(blocks), new FilterChainSpec(blocks, Edges: []));
        Assert.NotEqual(
            new FilterChainSpec(blocks, Edges: []),
            new FilterChainSpec(blocks, Edges: [new FilterEdge(-1, 0)]));
        Assert.Equal(
            new FilterChainSpec(blocks, Edges: [new FilterEdge(-1, 0)]),
            new FilterChainSpec(blocks, Edges: [new FilterEdge(-1, 0)]));
    }

    /// <summary>
    /// <b>Where a node sits is not what the filter does</b>, so moving one is NOT a change here —
    /// which is the reverse of what this test asserted until 2026-11-24, when the terminals became
    /// draggable and the same question had to be answered for two more fields.
    ///
    /// <para>The one consumer of this equality is <c>SpectrumPipeline</c>, which keys its cascades
    /// on it precisely so a re-sent chain keeps its settled state. With the layout counting, a node
    /// dragged on the canvas while the analyzer was running rebuilt every cascade and put a
    /// settling transient into the record being filled — the exact fault
    /// <c>FilterSpecEquality</c> was written for, arriving through the one field that had been let
    /// through. Nothing is lost by dropping it: App.vue’s own watcher sees the x and y, so a drag
    /// still marks the measurement dirty and is still saved.</para>
    /// </summary>
    [Fact]
    public void WhereANodeSits_IsNotPartOfWhatTheFilterDoes()
    {
        var blocks = new[] { new FilterBlockSpec(FilterKind.LowPass, 1000.0) };

        Assert.Equal(
            new FilterChainSpec(blocks, Layout: [new FilterNodeLayout(10.0, 20.0)]),
            new FilterChainSpec(blocks, Layout: [new FilterNodeLayout(10.0, 21.0)]));

        // And the two terminals, which are the same statement about the same canvas.
        Assert.Equal(
            new FilterChainSpec(blocks, SourceAt: new FilterNodeLayout(0.0, 0.0)),
            new FilterChainSpec(blocks, SourceAt: new FilterNodeLayout(400.0, 90.0)));
        Assert.Equal(
            new FilterChainSpec(blocks, SinkAt: null),
            new FilterChainSpec(blocks, SinkAt: new FilterNodeLayout(400.0, 90.0)));

        // What the filter IS still counts, which is the half this must not have cost.
        Assert.NotEqual(
            new FilterChainSpec(blocks, Layout: [new FilterNodeLayout(10.0, 20.0)]),
            new FilterChainSpec(
                [new FilterBlockSpec(FilterKind.LowPass, 2000.0)],
                Layout: [new FilterNodeLayout(10.0, 20.0)]));
    }

    /// <summary>
    /// <b>Which library entry a patch came from is not part of what it does.</b> The same statement
    /// as the layout above, for the field added when the chains got a library.
    ///
    /// <para>A name is provenance: the blocks are what is applied, and nothing re-resolves the
    /// name at read time. Were it compared, renaming a saved chain while the analyzer was running
    /// would rebuild every cascade and put a settling transient into the record being filled —
    /// which is the fault the layout paragraph above is about, arriving through a field that has
    /// nothing to do with the arithmetic at all.</para>
    ///
    /// <para>It is excluded <i>by construction</i> rather than by anyone remembering, because
    /// <c>FilterChainSpec.Equals</c> is a whitelist: a field added to the record stays out until it
    /// is named there. This case exists because "completing the equality" is a tidy-up somebody
    /// will reach for, and nothing else would fail.</para>
    /// </summary>
    [Fact]
    public void WhichLibraryEntryAPatchCameFrom_IsNotPartOfWhatTheFilterDoes()
    {
        var blocks = new[] { new FilterBlockSpec(FilterKind.Notch, 50.0, Q: 8.0) };

        var unnamed = new FilterChainSpec(blocks);
        var named = new FilterChainSpec(blocks, Name: "Hum notch");
        var renamed = named with { Name = "Mains notch" };

        Assert.Equal(unnamed, named);
        Assert.Equal(named, renamed);
        Assert.Equal(unnamed.GetHashCode(), named.GetHashCode());
        Assert.Equal(named.GetHashCode(), renamed.GetHashCode());

        // The name is still carried, which is the half that must not have been lost in making it
        // not count: a stored measurement has to be able to say where its patch came from.
        Assert.Equal("Mains notch", renamed.Name);
        Assert.Null(unnamed.Name);

        // And a chain that really is different is still different, named or not.
        Assert.NotEqual(named, new FilterChainSpec([new FilterBlockSpec(FilterKind.Notch, 60.0, Q: 8.0)], Name: "Hum notch"));
    }

    /// <summary>
    /// An equaliser's gains are compared element by element, which they are not by default — the
    /// same fault one layer down, and the one that would make every re-sent equaliser a new filter.
    /// </summary>
    [Fact]
    public void AnEqualisersGains_AreComparedElementByElement()
    {
        GraphicEqSettings Eq(params double[] gains) => new(gains, 31.25, 1);

        Assert.Equal(Eq(0.0, 3.0, -2.0), Eq(0.0, 3.0, -2.0));
        Assert.Equal(Eq(0.0, 3.0, -2.0).GetHashCode(), Eq(0.0, 3.0, -2.0).GetHashCode());
        Assert.NotEqual(Eq(0.0, 3.0, -2.0), Eq(0.0, 3.0, -2.5));
        Assert.NotEqual(Eq(0.0, 3.0), Eq(0.0, 3.0, 0.0));
        Assert.NotEqual(new GraphicEqSettings([1.0], 31.25, 1), new GraphicEqSettings([1.0], 31.25, 3));
    }

    /// <summary>And a FIR's points, for the same reason.</summary>
    [Fact]
    public void AFirsPoints_AreComparedElementByElement()
    {
        ResponseFilterSettings Fir(int taps, params double[] gains) =>
            new([.. gains.Select((g, i) => new ResponsePoint(100.0 * (i + 1), g))], taps);

        Assert.Equal(Fir(101, 0.0, -6.0), Fir(101, 0.0, -6.0));
        Assert.Equal(Fir(101, 0.0, -6.0).GetHashCode(), Fir(101, 0.0, -6.0).GetHashCode());
        Assert.NotEqual(Fir(101, 0.0, -6.0), Fir(101, 0.0, -6.5));
        Assert.NotEqual(Fir(101, 0.0, -6.0), Fir(201, 0.0, -6.0));
    }

    /// <summary>
    /// A loaded impulse response's <b>taps are compared by reference</b>, and that is the one place
    /// the rule is deliberately the other way.
    ///
    /// <para>The loader hands back the same array for the same file, channel, limit and rate, so two
    /// resolves of one chain carry the identical instance and compare equal. Comparing eight
    /// thousand doubles on every equality check — which the pipeline asks per block of audio —
    /// would be the most expensive thing about a filter that is not running.</para>
    /// </summary>
    [Fact]
    public void ALoadedKernel_IsComparedByInstanceRatherThanElementByElement()
    {
        double[] taps = [1.0, -0.5];
        var settings = new ConvolutionSettings("cab.wav", ConvolutionChannel.Left, 2048, true);

        Assert.Equal(settings with { Taps = taps }, settings with { Taps = taps });
        Assert.NotEqual(settings with { Taps = taps }, settings with { Taps = [1.0, -0.5] });
        // And the settings themselves compare by value, which is what makes a re-sent block equal
        // once the loader has given both copies the same array.
        Assert.Equal(settings, new ConvolutionSettings("cab.wav", ConvolutionChannel.Left, 2048, true));
        Assert.NotEqual(settings, settings with { Channel = ConvolutionChannel.Right });
        Assert.NotEqual(settings, settings with { Normalise = false });
        Assert.NotEqual(settings, settings with { Path = "other.wav" });
    }

    /// <summary>
    /// Two chains that are equal hash the same, which is what makes them usable as a dictionary key
    /// — and what a hand-written <c>Equals</c> without a matching <c>GetHashCode</c> breaks
    /// silently.
    /// </summary>
    [Fact]
    public void EqualChains_HashTheSame()
    {
        var seen = new HashSet<FilterChainSpec>
        {
            new([new FilterBlockSpec(FilterKind.Peaking, 1000.0, 1.2, 6.0)], Edges: [new FilterEdge(-1, 0)]),
        };

        Assert.Contains(
            new FilterChainSpec(
                [new FilterBlockSpec(FilterKind.Peaking, 1000.0, 1.2, 6.0)],
                Edges: [new FilterEdge(-1, 0)]),
            seen);
    }
}
