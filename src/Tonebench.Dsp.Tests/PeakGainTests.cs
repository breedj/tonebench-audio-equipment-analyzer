namespace Tonebench.Dsp.Tests;

/// <summary>
/// <see cref="FilterChainSpec.PeakGainDb"/>: the most a patch can amplify anything, which is what a
/// pass-through's output range is derived from.
///
/// <para>Every expectation here is a closed form. The one that matters most is
/// <see cref="AHighQResonance_IsFoundAtItsOwnCorner_NotMissedBetweenGridPoints"/>: a grid alone
/// steps over a narrow resonance and answers a peak gain of nothing where the filter has twenty
/// decibels, which on a signal path is a clipped insert nobody asked for.</para>
/// </summary>
public class PeakGainTests
{
    private const double Rate = 192000.0;

    private static FilterChainSpec Chain(params FilterBlockSpec[] blocks) => new(blocks);

    // -------------------------------------------------------------- nothing to amplify

    [Fact]
    public void AnEmptyChain_AmplifiesNothing()
    {
        Assert.Equal(0.0, Chain().PeakGainDb(Rate));
        Assert.Equal(0.0, new FilterChainSpec([], Bypassed: true).PeakGainDb(Rate));
    }

    [Fact]
    public void ARateOfZero_AnswersNothingRatherThanThrowing()
    {
        // Reachable: a generator write may carry no rate at all, and the session asks for a bound
        // before it knows one. A refusal there would be a configure that fails rather than a range
        // that is merely conservative.
        Assert.Equal(0.0, Chain(new FilterBlockSpec(FilterKind.Peaking, 1000.0, 2.0, 12.0)).PeakGainDb(0.0));
    }

    /// <summary>
    /// The clamp at zero, which is the whole reason a filter that only ever attenuates buys no
    /// narrower output range: the signal handed to it may already have no headroom to give back.
    /// </summary>
    [Theory]
    [InlineData(FilterKind.LowPass)]
    [InlineData(FilterKind.HighPass)]
    [InlineData(FilterKind.Notch)]
    public void AChainThatOnlyAttenuates_AnswersZeroRatherThanANegativeGain(FilterKind kind)
    {
        double peak = Chain(new FilterBlockSpec(kind, 1000.0, Order: 4)).PeakGainDb(Rate);

        Assert.Equal(0.0, peak, 6);
    }

    // -------------------------------------------------------------- the closed forms

    /// <summary>
    /// A peaking section reaches exactly its own gain at exactly its own frequency, whatever Q is
    /// — which is why the peak is looked for there and not only on a grid.
    /// </summary>
    [Theory]
    [InlineData(0.5, 6.0)]
    [InlineData(0.707, 12.0)]
    [InlineData(4.0, 3.0)]
    [InlineData(20.0, 18.0)]
    public void APeakingBlock_PeaksAtItsOwnGain(double q, double gainDb)
    {
        double peak = Chain(new FilterBlockSpec(FilterKind.Peaking, 1000.0, q, gainDb)).PeakGainDb(Rate);

        Assert.Equal(gainDb, peak, 3);
    }

    /// <summary>
    /// The case a grid cannot answer. Q 30 at 50 Hz is about 1.7 Hz wide; the grid's own spacing
    /// there is 2.4 Hz, so without the block's own frequency being evaluated the search walks past
    /// it entirely.
    /// </summary>
    [Fact]
    public void AHighQResonance_IsFoundAtItsOwnCorner_NotMissedBetweenGridPoints()
    {
        var chain = Chain(new FilterBlockSpec(FilterKind.Peaking, 50.0, 30.0, 20.0));

        Assert.Equal(20.0, chain.PeakGainDb(Rate), 3);
    }

    /// <summary>
    /// A drawn response reaches its own loudest point, and that point is evaluated exactly rather
    /// than approached on the grid -- a reader who draws +9 dB at one frequency has asked for a
    /// filter whose peak gain is 9 dB.
    /// </summary>
    [Fact]
    public void ADrawnResponse_ReachesItsLoudestPoint()
    {
        var response = new ResponseFilterSettings(
            [
                new ResponsePoint(100.0, 0.0),
                new ResponsePoint(1000.0, 9.0),
                new ResponsePoint(10000.0, 0.0),
            ]);

        double peak = Chain(new FilterBlockSpec(FilterKind.Response, 0.0, Response: response))
            .PeakGainDb(Rate);

        // The designed kernel is a finite-length approximation of the drawn curve, so it lands near
        // its peak rather than on it. Bounded on both sides: well under would mean the point was
        // never evaluated, well over would mean the design overshoots more than a window allows.
        Assert.True(peak >= 7.0 && peak <= 10.0, $"peak gain {peak:0.###} dB");
    }

    /// <summary>A flat gain block is its own gain everywhere, which is the simplest check there is.</summary>
    [Fact]
    public void AGainBlock_IsItsOwnGainEverywhere()
    {
        Assert.Equal(6.0, Chain(new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: 6.0)).PeakGainDb(Rate), 6);
    }

    /// <summary>
    /// A delay shifts and does not amplify, so its peak gain is nothing — and that is worth pinning
    /// rather than assuming, because the kernel's own droop makes it very slightly lossy and a
    /// clamp that let a rounding error through would read as a filter with gain.
    /// </summary>
    [Fact]
    public void ADelay_AmplifiesNothing()
    {
        Assert.Equal(0.0, Chain(new FilterBlockSpec(FilterKind.Delay, 0.0, DelaySeconds: 0.001)).PeakGainDb(Rate), 6);
    }

    [Fact]
    public void TwoBlocksInALine_AddTheirGains()
    {
        var chain = Chain(
            new FilterBlockSpec(FilterKind.Peaking, 1000.0, 4.0, 6.0),
            new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: 3.0));

        Assert.Equal(9.0, chain.PeakGainDb(Rate), 2);
    }

    // -------------------------------------------------------------- the equaliser's bands

    /// <summary>
    /// Every band centre is evaluated, so the loudest band is found wherever in the set it sits —
    /// the grid alone would be close at one band per octave and is not relied on.
    /// </summary>
    [Fact]
    public void AGraphicEqualiser_PeaksAtItsLoudestBand()
    {
        var eq = new GraphicEqSettings([0.0, 0.0, 0.0, 15.0, 0.0, 0.0], BandsPerOctave: 1);
        var chain = Chain(new FilterBlockSpec(FilterKind.GraphicEq, 0.0, Equaliser: eq));

        double peak = chain.PeakGainDb(Rate);

        Assert.True(peak >= 15.0 - 0.2 && peak <= 15.0 + 1.0, $"peak gain {peak:0.###} dB");
    }

    [Fact]
    public void AFlatGraphicEqualiser_AmplifiesNothing()
    {
        var eq = new GraphicEqSettings([0.0, 0.0, 0.0, 0.0], BandsPerOctave: 1);

        Assert.Equal(0.0, Chain(new FilterBlockSpec(FilterKind.GraphicEq, 0.0, Equaliser: eq)).PeakGainDb(Rate), 6);
    }

    // -------------------------------------------------------------- what the chain says about itself

    [Fact]
    public void ABypassedBlock_ContributesNothing()
    {
        var chain = Chain(
            new FilterBlockSpec(FilterKind.Peaking, 1000.0, 4.0, 18.0, Bypassed: true),
            new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: 2.0));

        Assert.Equal(2.0, chain.PeakGainDb(Rate), 2);
    }

    /// <summary>
    /// Two unity branches into the sink sum, so a patch amplifies where neither of its blocks does —
    /// which is exactly what the range derivation has to be told about, and why this is a property
    /// of the chain rather than of its loudest block.
    /// </summary>
    [Fact]
    public void TwoParallelUnityBranches_AmplifyBySixDecibels()
    {
        var chain = new FilterChainSpec(
            [
                new FilterBlockSpec(FilterKind.Gain, 0.0),
                new FilterBlockSpec(FilterKind.Gain, 0.0),
            ],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        Assert.Equal(20.0 * Math.Log10(2.0), chain.PeakGainDb(Rate), 3);
    }

    /// <summary>
    /// The band is the rate's, so the same chain answers differently at two rates wherever its peak
    /// sits above the lower one's ceiling. A 60 kHz resonance is in band at 192 kS/s and above
    /// <c>Biquad.MaxFrequencyHz(48000)</c> = 21.6 kHz, so the 48 kHz answer must not find it.
    /// </summary>
    [Fact]
    public void ThePeakIsSoughtOnlyInsideTheBandTheRateCanCarry()
    {
        var chain = Chain(new FilterBlockSpec(FilterKind.Peaking, 60000.0, 8.0, 15.0));

        Assert.Equal(15.0, chain.PeakGainDb(192000.0), 2);
        Assert.Equal(0.0, chain.PeakGainDb(48000.0), 2);
    }
}
