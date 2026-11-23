namespace Tonebench.Dsp.Tests;

/// <summary>
/// The patch: its refusals, its topological order, and its response.
///
/// <para>Every expectation here is a closed form or a comparison against the cascade the same
/// blocks make in a line, never a number read off a previous run. The two that matter most are
/// <see cref="ALineOfNodes_IsTheCascadeTheSameBlocksMake"/>, which is the whole compatibility
/// claim, and <see cref="TenStagesOfSplitAndRejoin_AreAnsweredExactly"/>, which is a patch with
/// 1024 source-to-sink paths and is why the response is propagated rather than enumerated.</para>
/// </summary>
public class FilterGraphTests
{
    private const double Rate = 48000.0;

    private static FilterBlockSpec LowPass(double freqHz = 1000.0, int order = 2) =>
        new(FilterKind.LowPass, freqHz, Order: order);

    private static FilterBlockSpec HighPass(double freqHz = 1000.0, int order = 2) =>
        new(FilterKind.HighPass, freqHz, Order: order);

    private static double DbAt(FilterChainSpec spec, double freqHz) =>
        spec.ResponseAt(freqHz, Rate).MagnitudeDb;

    // ---------------------------------------------------------------- the two forms

    [Fact]
    public void WithNoEdges_ItIsACascade_AndSaysSo()
    {
        var chain = new FilterChainSpec([LowPass(), HighPass()]);

        Assert.False(chain.IsGraph);
        Assert.Null(chain.Validate());
        Assert.Equal<int>([0, 1], chain.TopologicalOrder()!);
    }

    [Fact]
    public void WithAnEmptyEdgeList_ItIsAGraph_WithNothingWired()
    {
        var chain = new FilterChainSpec([LowPass()], Edges: []);

        Assert.True(chain.IsGraph);
        Assert.Null(chain.Validate());

        // Nothing wired to the sink is pass-through, never silence: a deleted wire must not make
        // the analyzer go quiet with nothing on screen saying why.
        Assert.True(chain.IsEmpty);
        Assert.Equal(0.0, DbAt(chain, 100.0), 9);
        Assert.Equal(0.0, DbAt(chain, 20000.0), 9);
    }

    [Fact]
    public void ALineOfNodes_IsTheCascadeTheSameBlocksMake()
    {
        FilterBlockSpec[] blocks = [LowPass(2000.0, 4), HighPass(200.0, 2), new(FilterKind.Peaking, 800.0, 1.4, 6.0)];
        var cascade = new FilterChainSpec(blocks);
        var line = new FilterChainSpec(
            blocks,
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, 1),
                new FilterEdge(1, 2),
                new FilterEdge(2, FilterChainSpec.Terminal),
            ]);

        Assert.Null(line.Validate());
        foreach (double freq in new[] { 20.0, 97.3, 200.0, 800.0, 2000.0, 7_919.0, 20_000.0 })
        {
            Assert.Equal(DbAt(cascade, freq), DbAt(line, freq), 9);
            Assert.Equal(
                cascade.ResponseAt(freq, Rate).PhaseDeg,
                line.ResponseAt(freq, Rate).PhaseDeg,
                9);
        }
    }

    [Fact]
    public void ALineWiredInADifferentOrderThanTheListIsTheSameFilter()
    {
        // A cascade's response is a product, so the wiring order is what decides it and the list
        // order says nothing -- which is the point of the edges: block 1 is listed first and runs
        // second.
        FilterBlockSpec[] blocks = [HighPass(300.0, 2), LowPass(3000.0, 4)];
        var forwards = new FilterChainSpec(
            blocks,
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, 1),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);
        var backwards = new FilterChainSpec(
            blocks,
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(1, 0),
                new FilterEdge(0, FilterChainSpec.Terminal),
            ]);

        Assert.Equal<int>([1, 0], backwards.TopologicalOrder()!);
        foreach (double freq in new[] { 50.0, 300.0, 1000.0, 3000.0, 15_000.0 })
            Assert.Equal(DbAt(forwards, freq), DbAt(backwards, freq), 9);
    }

    // ---------------------------------------------------------------- summing

    [Fact]
    public void TwoParallelBranchesOfUnity_SumToSixDb()
    {
        // The one consequence of summing at a junction that a reader has to be told rather than
        // shown, and the reason the manual says it: this is arithmetic, not a fault.
        var patch = new FilterChainSpec(
            [LowPass() with { Bypassed = true }, LowPass() with { Bypassed = true }],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        Assert.Null(patch.Validate());
        Assert.Equal(6.0206, DbAt(patch, 1000.0), 4);
    }

    [Fact]
    public void ASplitAndRejoin_IsTheSumOfItsTwoBranches()
    {
        var low = LowPass(1000.0, 4);
        var high = HighPass(1000.0, 4);
        var patch = new FilterChainSpec(
            [low, high],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        foreach (double freq in new[] { 20.0, 500.0, 1000.0, 2000.0, 20_000.0 })
        {
            var (lr, li) = Biquad.TransferAt(Biquad.Sections(low, Rate), freq, Rate);
            var (hr, hi) = Biquad.TransferAt(Biquad.Sections(high, Rate), freq, Rate);
            double expected = 20.0 * Math.Log10(Math.Sqrt(
                ((lr + hr) * (lr + hr)) + ((li + hi) * (li + hi))));
            Assert.Equal(expected, DbAt(patch, freq), 9);
        }
    }

    [Fact]
    public void AWireStraightAcross_IsTheDryHalfOfABlend()
    {
        // (Terminal, Terminal) is a legal wire and the only way to express a dry path, which is
        // what makes "dry plus filtered" a patch rather than a block kind.
        var low = LowPass(1000.0, 2);
        var patch = new FilterChainSpec(
            [low],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(FilterChainSpec.Terminal, FilterChainSpec.Terminal),
            ]);

        Assert.Null(patch.Validate());
        foreach (double freq in new[] { 20.0, 1000.0, 20_000.0 })
        {
            var (re, im) = Biquad.TransferAt(Biquad.Sections(low, Rate), freq, Rate);
            double expected = 20.0 * Math.Log10(Math.Sqrt(
                ((1.0 + re) * (1.0 + re)) + (im * im)));
            Assert.Equal(expected, DbAt(patch, freq), 9);
        }
    }

    [Fact]
    public void ABypassedNodeInALine_LeavesTheLineIntact()
    {
        var low = LowPass(2000.0, 4);
        var high = HighPass(200.0, 2);
        var pair = new FilterChainSpec([low, high]);
        var withABypassedMiddle = new FilterChainSpec(
            [low, new FilterBlockSpec(FilterKind.Notch, 1000.0, 8.0, Bypassed: true), high],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, 1),
                new FilterEdge(1, 2),
                new FilterEdge(2, FilterChainSpec.Terminal),
            ]);

        foreach (double freq in new[] { 50.0, 1000.0, 2000.0, 10_000.0 })
            Assert.Equal(DbAt(pair, freq), DbAt(withABypassedMiddle, freq), 9);
    }

    [Fact]
    public void ANodeWithNoInput_ContributesNothing()
    {
        // A block dropped on the canvas and wired to the sink but not to the source is the ordinary
        // state while a patch is being built. Its output is zero, which adds nothing -- so this is
        // not refused and the patch reads as the line beside it.
        var low = LowPass(1000.0, 2);
        var line = new FilterChainSpec(
            [low],
            Edges: [new FilterEdge(FilterChainSpec.Terminal, 0), new FilterEdge(0, FilterChainSpec.Terminal)]);
        var withAnOrphan = new FilterChainSpec(
            [low, HighPass(500.0, 2)],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        Assert.Null(withAnOrphan.Validate());
        foreach (double freq in new[] { 100.0, 1000.0, 10_000.0 })
            Assert.Equal(DbAt(line, freq), DbAt(withAnOrphan, freq), 9);
    }

    [Fact]
    public void TenStagesOfSplitAndRejoin_AreAnsweredExactly()
    {
        // 1024 paths from source to sink. The response is propagated one value per node rather than
        // enumerated per path, so this is twenty multiplies rather than a thousand products -- which
        // is the whole reason the propagation is the way it is.
        const int stages = 10;
        var blocks = new List<FilterBlockSpec>();
        var edges = new List<FilterEdge>();
        for (int stage = 0; stage < stages; stage++)
        {
            int first = blocks.Count;
            blocks.Add(LowPass() with { Bypassed = true });
            blocks.Add(LowPass() with { Bypassed = true });

            for (int node = first; node < first + 2; node++)
            {
                if (stage == 0)
                {
                    edges.Add(new FilterEdge(FilterChainSpec.Terminal, node));
                }
                else
                {
                    edges.Add(new FilterEdge(first - 2, node));
                    edges.Add(new FilterEdge(first - 1, node));
                }
            }
        }

        edges.Add(new FilterEdge(blocks.Count - 2, FilterChainSpec.Terminal));
        edges.Add(new FilterEdge(blocks.Count - 1, FilterChainSpec.Terminal));

        var patch = new FilterChainSpec(blocks, Edges: edges);
        Assert.Null(patch.Validate());

        // Every node is pass-through, so each stage doubles: 2^10 = 1024.
        Assert.Equal(20.0 * Math.Log10(1024.0), DbAt(patch, 1000.0), 9);
    }

    // ---------------------------------------------------------------- refusals

    [Fact]
    public void ALoop_IsRefused_AndReadsAsUnity()
    {
        var patch = new FilterChainSpec(
            [LowPass(), HighPass()],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, 1),
                new FilterEdge(1, 0),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        Assert.Null(patch.TopologicalOrder());
        Assert.Contains("loop", patch.Validate(), StringComparison.OrdinalIgnoreCase);

        // The three readers of a loop agree that it is unity -- the response, the processor and the
        // stimulus path -- so the only thing that stops one is the endpoint's own refusal.
        Assert.Equal(0.0, DbAt(patch, 1000.0), 9);
        Assert.Null(FilterGraphProcessor.For(patch, Rate));
    }

    [Fact]
    public void ABlockWiredToItself_IsRefused()
    {
        var patch = new FilterChainSpec([LowPass()], Edges: [new FilterEdge(0, 0)]);
        Assert.Contains("itself", patch.Validate());
    }

    [Fact]
    public void TwoWiresJoiningTheSamePair_AreRefused()
    {
        // A drag that landed twice. It would double that branch, which is nothing anybody meant.
        var patch = new FilterChainSpec(
            [LowPass()],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 0),
            ]);

        Assert.Contains("Two wires", patch.Validate());
    }

    [Fact]
    public void AWireNamingABlockThatIsNotThere_IsRefused()
    {
        var patch = new FilterChainSpec([LowPass()], Edges: [new FilterEdge(FilterChainSpec.Terminal, 3)]);
        Assert.Contains("not in the patch", patch.Validate());
    }

    [Fact]
    public void ALayoutOfTheWrongLength_IsRefused()
    {
        var patch = new FilterChainSpec(
            [LowPass(), HighPass()],
            Edges: [],
            Layout: [new FilterNodeLayout(0.0, 0.0)]);

        Assert.Contains("position", patch.Validate());
    }

    [Fact]
    public void ACascadeCannotBeInvalid()
    {
        Assert.Null(new FilterChainSpec([LowPass(), HighPass()]).Validate());
        Assert.Null(FilterChainSpec.None.Validate());
    }

    // ---------------------------------------------------------------- the two gates

    [Fact]
    public void EveryBlockBypassed_IsUnityForACascadeAndIsNotForAPatch()
    {
        // The one place the two forms genuinely differ. A bypassed node passes through, so a patch
        // that splits into two bypassed branches is x2 -- which is why IsEmpty may not read
        // "all bypassed" as "nothing to do" once there are wires.
        FilterBlockSpec[] blocks = [LowPass() with { Bypassed = true }, LowPass() with { Bypassed = true }];

        Assert.True(new FilterChainSpec(blocks).IsEmpty);

        var split = new FilterChainSpec(
            blocks,
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        Assert.False(split.IsEmpty);
        Assert.Equal(6.0206, DbAt(split, 1000.0), 4);
    }

    [Fact]
    public void TheWholePatchBypassed_IsUnityWhateverTheWiringSays()
    {
        var split = new FilterChainSpec(
            [LowPass() with { Bypassed = true }, LowPass() with { Bypassed = true }],
            Bypassed: true,
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        Assert.True(split.IsEmpty);
        Assert.Equal(0.0, DbAt(split, 1000.0), 9);
    }

    [Fact]
    public void Sections_OnAPatch_Throws()
    {
        // A patch with a split has no single cascade, and answering for one path or concatenating
        // them all would be applied as a filter nobody composed. Specified rather than unreachable:
        // FilterGraphProcessor is what every caller handed either form uses.
        var patch = new FilterChainSpec([LowPass()], Edges: []);
        var thrown = Assert.Throws<InvalidOperationException>(() => patch.Sections(Rate));
        Assert.Contains("FilterGraphProcessor", thrown.Message);
    }

    [Fact]
    public void GainAt_OnAPatch_StillAnswersZeroAtANotchsOwnFrequency()
    {
        // The floor is behaviour and not rounding: ApplyClosedForm drops a tone whose gain is zero,
        // so a tone sitting dead on a notch has to come back as exactly 0 on both forms or the
        // graph path would quote it at -340 dBV and keep it on the effective list.
        var block = new FilterBlockSpec(FilterKind.Notch, 1000.0, 2.0);
        var line = new FilterChainSpec(
            [block],
            Edges: [new FilterEdge(FilterChainSpec.Terminal, 0), new FilterEdge(0, FilterChainSpec.Terminal)]);

        Assert.Equal(0.0, new FilterChainSpec([block]).GainAt(1000.0, Rate).Gain);
        Assert.Equal(0.0, line.GainAt(1000.0, Rate).Gain);
    }

    [Fact]
    public void GainAt_ForACascade_IsBitForBitWhatBiquadAnswers()
    {
        // The compatibility claim at the one seam the stimulus path reads: every level already
        // measured through a chain, and every one stored in a params_json, still means what it said.
        var chain = new FilterChainSpec([LowPass(2000.0, 4), new FilterBlockSpec(FilterKind.Peaking, 500.0, 1.2, -4.0)]);
        var sections = chain.Sections(Rate);

        foreach (double freq in new[] { 20.0, 500.0, 2000.0, 19_999.0 })
        {
            var (gain, phase) = Biquad.GainAt(sections, freq, Rate);
            var mine = chain.GainAt(freq, Rate);
            Assert.Equal(gain, mine.Gain);
            Assert.Equal(phase, mine.PhaseRad);
        }
    }
}
