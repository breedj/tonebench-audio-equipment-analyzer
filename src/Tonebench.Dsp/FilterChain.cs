namespace Tonebench.Dsp;

/// <summary>
/// An ordered chain of filter blocks: what the editor composes, what a measurement stores, and what
/// is applied.
///
/// <para><b>Ordered rather than a graph, for now.</b> The patch canvas brings edges, a split and a
/// sum; until then a chain is a list, and the two are not the same thing — a list has one path from
/// source to sink, so its response really is the product of its blocks, where a graph's is a sum
/// over paths and needs a topological walk. Writing the list first is not wasted: the walk's
/// per-node arithmetic is this product, applied node by node.</para>
///
/// <para><b>Whether a chain is applied at all is the caller's.</b> This record says what the filter
/// <i>is</i>; every runner runs with one bypassed and restores it afterwards, the rule
/// <c>Weighting</c> already follows, because an output-referred level probe that read a filtered
/// level would drive the DUT harder than asked and a filtered chirp played against an unfiltered
/// reference would report the filter as DUT response.</para>
/// </summary>
/// <param name="Blocks">In order from the source. An empty list is unity.</param>
/// <param name="Bypassed">
/// The whole chain switched out of the path while every block keeps its settings — the editor's
/// "Bypass all". Separate from a block's own <see cref="FilterBlockSpec.Bypassed"/> so the two can
/// be undone independently.
/// </param>
public sealed record FilterChainSpec(IReadOnlyList<FilterBlockSpec> Blocks, bool Bypassed = false)
{
    /// <summary>A chain that does nothing, which is what a null chain means everywhere.</summary>
    public static FilterChainSpec None { get; } = new([]);

    /// <summary>
    /// Whether this chain leaves the signal alone — no blocks, every block bypassed, or the whole
    /// chain bypassed.
    ///
    /// <para>What the callers gate on, so that <b>an unfiltered session costs nothing and is
    /// byte-identical to one built before any of this existed</b>: the table is never built, the
    /// tones are never scaled, and the acquisition path never allocates a scratch buffer.</para>
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsEmpty => Bypassed || Blocks.Count == 0 || Blocks.All(b => b.Bypassed);

    /// <summary>Every section this chain contributes at this rate, in order, bypassed blocks left out.</summary>
    public BiquadSection[] Sections(double sampleRateHz)
    {
        if (IsEmpty)
            return [];

        var sections = new List<BiquadSection>();
        foreach (var block in Blocks)
            sections.AddRange(Biquad.Sections(block, sampleRateHz));
        return [.. sections];
    }

    /// <summary>The chain's response at one frequency — the product of its sections.</summary>
    public FilterResponsePoint ResponseAt(double freqHz, double sampleRateHz) =>
        Biquad.ResponseAt(Sections(sampleRateHz), freqHz, sampleRateHz);
}

/// <summary>
/// A filter chain per generator channel — the pair, because a generator has two and they are
/// configured together.
///
/// <para>Here rather than on <c>ChannelGeneratorConfig</c>, which is the natural-looking home and
/// is not available: <c>Tonebench.Device</c> references nothing, so a chain cannot travel inside a
/// generator config without the spec being duplicated into that assembly, and a data record defined
/// twice is a field added to one of them. It travels <i>beside</i> the config instead.</para>
///
/// <para><b>That is also what makes every measurement unfiltered by construction.</b> A runner
/// calls <c>ConfigureGeneratorAsync</c> without one, so there is no chain to bypass and nothing to
/// restore afterwards — where a chain held as session state would need every runner to switch it
/// off and switch it back, which is a line each of them could forget. It matters: an
/// output-referred level probe that read a filtered level would drive the DUT harder than asked,
/// and a filtered chirp played against an unfiltered reference would report the filter as DUT
/// response.</para>
/// </summary>
public sealed record GeneratorFilterSpec(FilterChainSpec? Left, FilterChainSpec? Right)
{
    /// <summary>Whether neither channel is filtered, which is what every caller gates on.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public bool IsEmpty => (Left is null || Left.IsEmpty) && (Right is null || Right.IsEmpty);

    /// <summary>This channel's chain, or null. 0 is left, 1 is right, as everywhere else here.</summary>
    public FilterChainSpec? For(int channelIndex) => channelIndex == 0 ? Left : Right;
}
