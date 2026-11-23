namespace Tonebench.Dsp.Tests;

/// <summary>
/// The patch in the time domain. The two claims worth pinning are that a cascade goes through
/// unchanged — <see cref="ACascade_IsTheSameSamplesTheBiquadCascadeProduces"/>, which is what keeps
/// every figure already measured through a chain meaning what it said — and that what a patch does
/// to a steady tone is what its own transfer says it does, which is the only check that the
/// per-sample walk and the propagated response describe one filter.
/// </summary>
public class FilterGraphProcessorTests
{
    private const double Rate = 48000.0;

    private static FilterBlockSpec LowPass(double freqHz = 1000.0, int order = 2) =>
        new(FilterKind.LowPass, freqHz, Order: order);

    private static FilterBlockSpec HighPass(double freqHz = 1000.0, int order = 2) =>
        new(FilterKind.HighPass, freqHz, Order: order);

    private static FilterChainSpec Line(params FilterBlockSpec[] blocks)
    {
        var edges = new List<FilterEdge> { new(FilterChainSpec.Terminal, 0) };
        for (int i = 1; i < blocks.Length; i++)
            edges.Add(new FilterEdge(i - 1, i));
        edges.Add(new FilterEdge(blocks.Length - 1, FilterChainSpec.Terminal));
        return new FilterChainSpec(blocks, Edges: edges);
    }

    private static FilterChainSpec Split(FilterBlockSpec a, FilterBlockSpec b) =>
        new(
            [a, b],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

    private static double[] Tone(double freqHz, int frames)
    {
        var samples = new double[frames];
        for (int i = 0; i < frames; i++)
            samples[i] = Math.Sin(2.0 * Math.PI * freqHz * i / Rate);
        return samples;
    }

    private static double Rms(ReadOnlySpan<double> samples)
    {
        double sum = 0.0;
        foreach (double x in samples)
            sum += x * x;
        return Math.Sqrt(sum / samples.Length);
    }

    // ---------------------------------------------------------------- the cascade path

    [Fact]
    public void ACascade_IsTheSameSamplesTheBiquadCascadeProduces()
    {
        var chain = new FilterChainSpec([LowPass(1500.0, 4), HighPass(200.0, 3)]);
        var mine = Tone(997.0, 4096);
        var theirs = (double[])mine.Clone();

        FilterGraphProcessor.For(chain, Rate)!.Process(mine);
        new BiquadCascade(chain.Sections(Rate)).Process(theirs);

        for (int i = 0; i < mine.Length; i++)
            Assert.Equal(theirs[i], mine[i]);
    }

    [Fact]
    public void ALineOfNodes_IsTheSameSamplesTheCascadeProduces()
    {
        // Not bit-for-bit this time and it cannot be: a line of nodes runs each block's cascade to
        // completion before the next sees the sample, where one cascade runs every section on one
        // sample. Same arithmetic in a different order, so the two agree to about a part in 10^13.
        FilterBlockSpec[] blocks = [LowPass(1500.0, 4), HighPass(200.0, 3)];
        var line = Tone(997.0, 4096);
        var cascade = (double[])line.Clone();

        FilterGraphProcessor.For(Line(blocks), Rate)!.Process(line);
        new BiquadCascade(new FilterChainSpec(blocks).Sections(Rate)).Process(cascade);

        for (int i = 0; i < line.Length; i++)
            Assert.Equal(cascade[i], line[i], 12);
    }

    [Fact]
    public void ForACascade_TheSettlingIsWhatBiquadAnswers()
    {
        var chain = new FilterChainSpec([LowPass(1000.0), new FilterBlockSpec(FilterKind.Notch, 50.0, 20.0)]);
        Assert.Equal(
            Biquad.SettlingFrames(chain.Sections(Rate)),
            FilterGraphProcessor.For(chain, Rate)!.SettlingFrames);
    }

    [Fact]
    public void ForALineOfTheSameBlocks_TheSettlingIsTheSameNumber()
    {
        // The slowest pole among every section is the slowest pole among every block, so the rule
        // is one level up rather than a different rule.
        FilterBlockSpec[] blocks = [LowPass(1000.0), new FilterBlockSpec(FilterKind.Notch, 50.0, 20.0)];
        Assert.Equal(
            FilterGraphProcessor.For(new FilterChainSpec(blocks), Rate)!.SettlingFrames,
            FilterGraphProcessor.For(Line(blocks), Rate)!.SettlingFrames);
    }

    // ---------------------------------------------------------------- the graph path

    [Theory]
    [InlineData(200.0)]
    [InlineData(1000.0)]
    [InlineData(4000.0)]
    public void WhatAPatchDoesToASteadyTone_IsWhatItsOwnTransferSays(double freqHz)
    {
        // The one check that the per-sample walk and the propagated response describe one filter.
        var patch = Split(LowPass(1000.0, 4), HighPass(1000.0, 4));
        var samples = Tone(freqHz, 1 << 16);
        FilterGraphProcessor.For(patch, Rate)!.Process(samples);

        // Past the settling, over a whole number of periods, so the RMS is the amplitude over root
        // two whatever the phase came out at.
        int periodFrames = (int)Math.Round(Rate / freqHz);
        int from = 1 << 14;
        int frames = periodFrames * ((samples.Length - from) / periodFrames);

        double measured = 20.0 * Math.Log10(Rms(samples.AsSpan(from, frames)) * Math.Sqrt(2.0));
        Assert.Equal(patch.ResponseAt(freqHz, Rate).MagnitudeDb, measured, 3);
    }

    [Fact]
    public void TwoParallelBypassedBranches_DoubleTheSignal()
    {
        var patch = Split(LowPass() with { Bypassed = true }, LowPass() with { Bypassed = true });
        var samples = Tone(1000.0, 1024);
        var original = (double[])samples.Clone();

        FilterGraphProcessor.For(patch, Rate)!.Process(samples);

        for (int i = 0; i < samples.Length; i++)
            Assert.Equal(2.0 * original[i], samples[i], 12);
    }

    [Fact]
    public void NothingWiredToTheSink_PassesTheSignalThrough()
    {
        // The processor's own answer to a deleted wire, and it has to be the same one the response
        // gives -- silence with nothing on screen saying why is the fault this avoids.
        var patch = new FilterChainSpec([LowPass()], Edges: [new FilterEdge(FilterChainSpec.Terminal, 0)]);
        Assert.Null(FilterGraphProcessor.For(patch, Rate));
    }

    [Fact]
    public void AnOrphanNode_ContributesNothing()
    {
        var withAnOrphan = new FilterChainSpec(
            [LowPass(1000.0, 2), HighPass(500.0, 2)],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        var mine = Tone(997.0, 2048);
        var theirs = (double[])mine.Clone();
        FilterGraphProcessor.For(withAnOrphan, Rate)!.Process(mine);
        FilterGraphProcessor.For(Line(LowPass(1000.0, 2)), Rate)!.Process(theirs);

        for (int i = 0; i < mine.Length; i++)
            Assert.Equal(theirs[i], mine[i], 12);
    }

    [Fact]
    public void Reset_ClearsEveryNode()
    {
        var patch = Split(LowPass(100.0, 4), HighPass(100.0, 4));
        var processor = FilterGraphProcessor.For(patch, Rate)!;

        var first = Tone(997.0, 512);
        var second = (double[])first.Clone();

        processor.Process(first);
        processor.Reset();
        processor.Process(second);

        for (int i = 0; i < first.Length; i++)
            Assert.Equal(first[i], second[i]);
    }

    [Fact]
    public void For_AnswersNullWhereThereIsNothingToDo()
    {
        Assert.Null(FilterGraphProcessor.For(null, Rate));
        Assert.Null(FilterGraphProcessor.For(FilterChainSpec.None, Rate));
        Assert.Null(FilterGraphProcessor.For(new FilterChainSpec([LowPass()], Bypassed: true), Rate));
        Assert.Null(FilterGraphProcessor.For(new FilterChainSpec([LowPass() with { Bypassed = true }]), Rate));
        Assert.Null(FilterGraphProcessor.For(new FilterChainSpec([LowPass()], Edges: []), Rate));
    }

    [Fact]
    public void AFullyBypassedPatch_IsUnityRatherThanAbsent()
    {
        // The other face of "a bypassed node passes through": a wired patch with every block
        // switched off is a filter that does nothing rather than no filter, so it still walks. That
        // is the price of a bypass that cannot break the line it sits in, and it is what Bypass all
        // -- or no wires at all -- is for where a reader wants it to cost nothing.
        var patch = Line(LowPass() with { Bypassed = true }, HighPass() with { Bypassed = true });
        var processor = FilterGraphProcessor.For(patch, Rate);

        Assert.NotNull(processor);
        Assert.False(patch.IsEmpty);

        var samples = Tone(997.0, 256);
        var original = (double[])samples.Clone();
        processor.Process(samples);
        Assert.Equal(original, samples);
    }

    // ---------------------------------------------------------------- periodic filtering

    [Fact]
    public void FilterPeriodic_ForACascade_IsTheSameSamplesBiquadCascadeProduces()
    {
        var chain = new FilterChainSpec([LowPass(500.0, 4)]);
        var mine = Tone(375.0, 1024);
        var theirs = (double[])mine.Clone();

        FilterGraphProcessor.FilterPeriodic(chain, Rate, mine);
        BiquadCascade.FilterPeriodic(theirs, chain.Sections(Rate));

        for (int i = 0; i < mine.Length; i++)
            Assert.Equal(theirs[i], mine[i]);
    }

    [Fact]
    public void FilterPeriodic_ForAPatch_LeavesNoStepAtTheJoint()
    {
        // The whole point of filtering a period circularly: the end has to run into the beginning,
        // or every repeat carries a click that is ours rather than the signal's.
        var patch = Split(LowPass(400.0, 4), HighPass(400.0, 4));

        // A whole number of periods of 375 Hz in 1024 frames at 48 kS/s: 8 cycles exactly.
        var samples = Tone(375.0, 1024);
        FilterGraphProcessor.FilterPeriodic(patch, Rate, samples);

        double step = Math.Abs(samples[0] - samples[^1]);
        double oneStepInside = Math.Abs(samples[1] - samples[0]);
        Assert.True(
            step < oneStepInside * 2.0,
            $"the joint steps by {step:0.######} against {oneStepInside:0.######} between neighbours inside");
    }

    [Fact]
    public void FilterPeriodic_ForAPatch_IsWhatAForEverSignalWouldHaveProduced()
    {
        var patch = Split(LowPass(400.0, 4), HighPass(400.0, 4));
        var one = Tone(375.0, 1024);
        FilterGraphProcessor.FilterPeriodic(patch, Rate, one);

        // The same period played forty times through a cold processor: the last lap is what a
        // for-ever signal is producing, and that is what one circular pass has to equal.
        var many = Tone(375.0, 1024 * 40);
        FilterGraphProcessor.For(patch, Rate)!.Process(many);

        // Held to the settling target the lap count is derived from -- Biquad.SettlingFrames aims
        // at about 1e-7 of the signal -- and stated as a bound rather than through Assert.Equal's
        // precision argument, which ROUNDS both values to that many places and compares the
        // results: two numbers 6e-10 apart that straddle a rounding boundary fail it at seven
        // places, which is what this test did first. The measured residue is 6.2e-10.
        double residue = 0.0;
        for (int i = 0; i < one.Length; i++)
            residue = Math.Max(residue, Math.Abs(many[many.Length - 1024 + i] - one[i]));

        Assert.True(
            residue < 1e-7,
            $"the circular answer differs from the for-ever one by {residue:0.0e+00}");
    }

    [Fact]
    public void FilterPeriodic_WithNothingToDo_LeavesTheBufferAlone()
    {
        foreach (var spec in new FilterChainSpec?[]
                 {
                     null,
                     FilterChainSpec.None,
                     new FilterChainSpec([LowPass()], Bypassed: true),
                     new FilterChainSpec([LowPass()], Edges: []),
                 })
        {
            var samples = Tone(375.0, 256);
            var original = (double[])samples.Clone();
            FilterGraphProcessor.FilterPeriodic(spec, Rate, samples);
            Assert.Equal(original, samples);
        }
    }
}
