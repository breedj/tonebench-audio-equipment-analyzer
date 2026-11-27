using Tonebench.App.Services;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// Filtering an arbitrary waveform: the one stimulus whose period is the whole file.
///
/// <para>It used to be <b>refused</b>, and refused with the message for continuous noise — the
/// generic table path synthesizes one period as a <c>double[]</c> and keeps two more of the same
/// length, which at a 4½-minute <c>.wav</c> is 1.2 GB, so the bound said no and the caller could
/// only report the one reason it knew. Reported from a bench 2026-11-27, on a 270 s file: "when I
/// enable the filter during playing nothing happens. And when I enable it after the generator was
/// stopped I get a message, <i>Continuous noise cannot be filtered on the generator</i>."</para>
///
/// <para>The load-bearing test here is <see cref="TheChunkedAnswerIsTheSameAsTheWholePeriodOne"/>:
/// a second way of filtering one period is only safe with something pinning it to the first.</para>
/// </summary>
public class ArbitraryFilterTests
{
    private const double Rate = 48_000.0;

    private static FilterChainSpec Chain(params FilterBlockSpec[] blocks) => new(blocks);

    /// <summary>A unit-rms table of <paramref name="frames"/> samples, two cycles of a sine.</summary>
    private static ArbitraryWaveformTable Table(int frames, int cycles = 2)
    {
        var samples = new float[frames];
        for (int i = 0; i < frames; i++)
            samples[i] = (float)(Math.Sqrt(2.0) * Math.Sin(2.0 * Math.PI * cycles * i / frames));

        return new ArbitraryWaveformTable(samples, Math.Sqrt(2.0), Rate, frames, Rate);
    }

    private static ChannelGeneratorConfig Waveform(ArbitraryWaveformTable? table, double levelDbv = -6.0) =>
        new(true, [])
        {
            Kind = GeneratorKind.Arbitrary,
            Arbitrary = new ArbitrarySettings { Path = "amp.wav", LevelDbv = levelDbv, Table = table },
        };

    // ------------------------------------------------------------------ it is filtered at all ----

    /// <summary>
    /// A loop far longer than the generic path will hold is filtered rather than refused — and this
    /// length is the point: 12 Mi frames is over <see cref="StimulusFilter.MaxFilterableFrames"/>,
    /// which is where the refusal used to come from, and is 4½ minutes of the user's own file at
    /// 48 kS/s.
    /// </summary>
    [Fact]
    public void ALoopTooLongForTheGenericPathIsStillFiltered()
    {
        var table = Table(12 * 1024 * 1024, cycles: 4096);
        Assert.True(table.Frames > StimulusFilter.MaxFilterableFrames);

        var filtered = StimulusFilter.ApplyChannel(
            Waveform(table), Chain(new FilterBlockSpec(FilterKind.LowPass, 1000.0)), Rate);

        Assert.NotNull(filtered.FilteredTable);
        Assert.Equal(table.Frames, filtered.FilteredTable!.Frames);
    }

    /// <summary>
    /// <b>The chunked pass is the whole-period pass.</b> Asserted sample for sample against
    /// <see cref="FilterGraphProcessor.FilterPeriodic"/> on a table short enough for both — which is
    /// the only thing that makes two implementations of one answer safe, the rule the agreement
    /// fixture already applies to the browser's own copy of these filters.
    ///
    /// <para>At 1e-6 rather than exactly, because one side carries the samples as
    /// <c>float</c>: the table is a <c>float[]</c> and so is the answer, which is a relative
    /// 1.2e-7 apiece.</para>
    /// </summary>
    [Fact]
    public void TheChunkedAnswerIsTheSameAsTheWholePeriodOne()
    {
        var table = Table(4096);
        var chain = Chain(
            new FilterBlockSpec(FilterKind.LowPass, 2000.0, Q: 1.3),
            new FilterBlockSpec(FilterKind.Peaking, 400.0, Q: 4.0, GainDb: 6.0));

        var filtered = StimulusFilter.ApplyChannel(Waveform(table), chain, Rate).FilteredTable;
        Assert.NotNull(filtered);

        // The same period, in volts, through the generic path.
        double scale = Math.Pow(10.0, -6.0 / 20.0);
        var expected = table.Samples.Select(v => v * scale).ToArray();
        FilterGraphProcessor.FilterPeriodic(chain, Rate, expected);

        for (int i = 0; i < expected.Length; i++)
            Assert.Equal(expected[i], filtered!.Samples[i], tolerance: 1e-6);
    }

    /// <summary>
    /// And through a <b>graph</b> rather than a cascade, because the two run down different paths
    /// inside <see cref="FilterGraphProcessor"/> — a cascade short-circuits to one
    /// <c>BiquadCascade</c> and a patch walks its nodes — and a junction <i>sums</i>, so a split
    /// that rejoins is where a chunk boundary would show if the state were not carried across one.
    /// </summary>
    [Fact]
    public void AndThroughAWiredPatch_NotOnlyACascade()
    {
        var table = Table(4096);
        var chain = new FilterChainSpec(
            [
                new FilterBlockSpec(FilterKind.LowPass, 800.0),
                new FilterBlockSpec(FilterKind.HighPass, 3000.0),
            ],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(FilterChainSpec.Terminal, 1),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(1, FilterChainSpec.Terminal),
            ]);

        var filtered = StimulusFilter.ApplyChannel(Waveform(table), chain, Rate).FilteredTable;
        Assert.NotNull(filtered);

        double scale = Math.Pow(10.0, -6.0 / 20.0);
        var expected = table.Samples.Select(v => v * scale).ToArray();
        FilterGraphProcessor.FilterPeriodic(chain, Rate, expected);

        for (int i = 0; i < expected.Length; i++)
            Assert.Equal(expected[i], filtered!.Samples[i], tolerance: 1e-6);
    }

    /// <summary>
    /// And through a <b>convolution</b>, over a table of several chunks with a short last one.
    ///
    /// <para>The two above are a single chunk of biquads, which is the easy case: a cascade is
    /// per-sample and carries no notion of a block at all. A FIR is <b>overlap-save</b> — it
    /// remembers a tail, transforms, and takes a window out — so if a chunk boundary were going to
    /// cost anything it would cost it here, and the <i>short</i> last chunk is the one that asks a
    /// different transform size of it.</para>
    /// </summary>
    [Fact]
    public void AndThroughAConvolution_AcrossSeveralChunksWithAShortLastOne()
    {
        // Two whole chunks and a remainder, at this method's own 64 Ki.
        var table = Table((2 * 65536) + 1234, cycles: 64);
        var taps = new double[65];
        for (int i = 0; i < taps.Length; i++)
            taps[i] = Math.Exp(-i / 12.0) * Math.Cos(i * 0.35);

        var chain = Chain(new FilterBlockSpec(FilterKind.Convolution, 0.0)
        {
            Convolution = new ConvolutionSettings("ir.wav") { Taps = taps },
        });

        var filtered = StimulusFilter.ApplyChannel(Waveform(table), chain, Rate).FilteredTable;
        Assert.NotNull(filtered);

        double scale = Math.Pow(10.0, -6.0 / 20.0);
        var expected = table.Samples.Select(v => v * scale).ToArray();
        FilterGraphProcessor.FilterPeriodic(chain, Rate, expected);

        // Not vacuous: two filters that both did nothing would agree perfectly. A kernel this
        // short is still 65 taps of something, so the answer is nowhere near the input.
        Assert.True(
            expected.Zip(table.Samples, (a, b) => Math.Abs(a - (b * scale))).Max() > 0.05,
            "the convolution changed nothing, so this is comparing two pass-throughs");

        for (int i = 0; i < expected.Length; i++)
            Assert.Equal(expected[i], filtered!.Samples[i], tolerance: 1e-6);
    }

    // ------------------------------------------------------------------------- and the rules ----

    /// <summary>
    /// The level is <b>in</b> the filtered table, because a filtered table is played by
    /// <c>FilteredStimulus.Sample</c>, which returns volts and knows nothing about
    /// <c>ArbitrarySettings.LevelDbv</c> — where <c>ArbitraryWave.Sample</c> applies it. Left out,
    /// the stimulus would jump to unit rms the moment a filter was switched on.
    /// </summary>
    [Fact]
    public void TheLevelGoesIntoTheTable_BecauseThatIsWhatPlaysIt()
    {
        var table = Table(2048);

        // A block that does nothing in the band: a 1 Hz high-pass leaves two cycles of a 48 kHz
        // table alone to well inside a thousandth, so what is left to measure is the level.
        var filtered = StimulusFilter
            .ApplyChannel(Waveform(table, levelDbv: -20.0), Chain(new FilterBlockSpec(FilterKind.HighPass, 1.0)), Rate)
            .FilteredTable;

        Assert.NotNull(filtered);
        double rms = Math.Sqrt(filtered!.Samples.Sum(v => (double)v * v) / filtered.Frames);
        Assert.Equal(0.1, rms, tolerance: 1e-3);
    }

    /// <summary>
    /// The unit-rms table itself is never written to. It is shared with the loader's cache — and
    /// with every other channel and measurement playing the same file at the same rate — so
    /// filtering in place would filter it again on the next configure, and again after that.
    /// </summary>
    [Fact]
    public void TheWaveformsOwnTableIsLeftAlone()
    {
        var table = Table(2048);
        var before = table.Samples.ToArray();

        StimulusFilter.ApplyChannel(Waveform(table), Chain(new FilterBlockSpec(FilterKind.LowPass, 500.0)), Rate);

        Assert.Equal(before, table.Samples);
    }

    /// <summary>
    /// The peak is <b>measured from the filtered samples</b>, which is what keeps the output range
    /// right: a filter can raise a peak, and a range derived from the unfiltered one would clip the
    /// very stimulus the filter was added to clean up.
    /// </summary>
    [Fact]
    public void ThePeakIsMeasuredFromWhatWillBePlayed()
    {
        var table = Table(2048);
        var filtered = StimulusFilter
            .ApplyChannel(Waveform(table), Chain(new FilterBlockSpec(FilterKind.Peaking, 1000.0, Q: 0.7, GainDb: 12.0)), Rate)
            .FilteredTable;

        Assert.NotNull(filtered);

        // To the float format's own precision, not exactly: the figure is measured from the double
        // the cascade produced and the sample is the float it was stored as, which is how
        // ApplyTable measures its own peak too. 1.2e-7 relative, on a quantity a 6 dB range ladder
        // reads.
        Assert.Equal(filtered!.Samples.Max(v => Math.Abs((double)v)), filtered.PeakVolts, tolerance: 1e-6);

        // And it really is above the unfiltered peak, or this would be asserting nothing: the level
        // is -6 dBV, so unfiltered the table peaks at 0.7079 V.
        Assert.True(filtered.PeakVolts > 0.71, $"peak {filtered.PeakVolts:0.####} should be raised by +12 dB");
    }

    /// <summary>
    /// A chain with nothing in it leaves the stimulus alone rather than building a table that is a
    /// copy of it — and takes an earlier one off, because a chain switched off has to stop being
    /// played.
    /// </summary>
    [Fact]
    public void AnEmptyChainBuildsNoTable_AndClearsOne()
    {
        var table = Table(512);
        var filtered = StimulusFilter.ApplyChannel(Waveform(table), Chain(new FilterBlockSpec(FilterKind.LowPass, 1000.0)), Rate);
        Assert.NotNull(filtered.FilteredTable);

        Assert.Null(StimulusFilter.ApplyChannel(filtered, new FilterChainSpec([]), Rate).FilteredTable);
        Assert.Null(StimulusFilter.ApplyChannel(filtered, null, Rate).FilteredTable);
    }

    /// <summary>
    /// A silenced channel is never filtered, which is the rule that keeps Stop working: Stop and
    /// every measurement switch disable both channels unconditionally and must never fail.
    /// </summary>
    [Fact]
    public void ASilencedWaveformIsNotFiltered_EvenWithNothingLoaded()
    {
        var silent = Waveform(table: null) with { Enabled = false };
        Assert.Null(StimulusFilter.ApplyChannel(silent, Chain(new FilterBlockSpec(FilterKind.LowPass, 1000.0)), Rate).FilteredTable);
    }

    // ---------------------------------------------------------------------- the two refusals ----

    /// <summary>
    /// Nothing loaded is refused by name rather than as continuous noise. Unreachable from the app
    /// — the endpoint refuses a path-less Arbitrary channel and the session loads the file before
    /// this runs — so what it guards is an in-process caller that has not resolved one.
    /// </summary>
    [Fact]
    public void WithNoWaveformLoaded_TheRefusalSaysSo()
    {
        var refusal = Assert.Throws<InvalidOperationException>(
            () => StimulusFilter.ApplyChannel(Waveform(table: null), Chain(new FilterBlockSpec(FilterKind.LowPass, 1000.0)), Rate));

        Assert.Equal(StimulusFilter.NoWaveformRefusal, refusal.Message);
        Assert.Contains(".wav", refusal.Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// And the kind that <i>can</i> still outrun the generic path says how long it is rather than
    /// claiming to be noise: a tone burst's two cycle counts run to 100 000 each, so 20 000 cycles
    /// of a 20 Hz carrier is 1000 s — 48 M frames here, six times the bound.
    ///
    /// <para>In seconds as well as frames, because the frame count is a property of the rate while
    /// the seconds are the thing the user set.</para>
    /// </summary>
    [Fact]
    public void ABurstTooLongToFilter_IsRefusedWithItsOwnLength()
    {
        var burst = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.ToneBurst,
            Burst = new ToneBurstSettings
            {
                FrequencyHz = 20.0,
                LevelDbv = -10.0,
                CyclesOn = 10_000,
                CyclesOff = 10_000,
            },
        };

        var refusal = Assert.Throws<InvalidOperationException>(
            () => StimulusFilter.ApplyChannel(burst, Chain(new FilterBlockSpec(FilterKind.LowPass, 1000.0)), Rate));

        Assert.NotEqual(StimulusFilter.ContinuousNoiseRefusal, refusal.Message);
        Assert.Contains("ToneBurst", refusal.Message, StringComparison.Ordinal);
        Assert.Contains("1000 s", refusal.Message, StringComparison.Ordinal);
        Assert.Contains("Shorten the repeat", refusal.Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// Continuous noise keeps the message it had, because it is the one case anybody meets and the
    /// only one of the three that names something to do about it.
    /// </summary>
    [Fact]
    public void ContinuousNoiseKeepsItsOwnMessage()
    {
        var noise = new ChannelGeneratorConfig(true, [])
        {
            Kind = GeneratorKind.PinkNoise,
            Noise = new WhiteNoiseSettings { LevelDbv = -20.0 },
        };

        var refusal = Assert.Throws<InvalidOperationException>(
            () => StimulusFilter.ApplyChannel(noise, Chain(new FilterBlockSpec(FilterKind.LowPass, 1000.0)), Rate));

        Assert.Equal(StimulusFilter.ContinuousNoiseRefusal, refusal.Message);
    }

    // ------------------------------------------------------------------------- the reporting ----

    /// <summary>
    /// A long pass reports how far it has got, monotonically and ending at 1 — which is the whole
    /// of what the status bar needs, and the half of this feature that answers "nothing happens
    /// for a long time and then it suddenly plays".
    /// </summary>
    [Fact]
    public void ALongPassReportsItsProgress()
    {
        var table = Table(1 << 20, cycles: 256);
        var seen = new List<double>();

        StimulusFilter.ApplyChannel(
            Waveform(table),
            Chain(new FilterBlockSpec(FilterKind.LowPass, 1000.0)),
            Rate,
            seen.Add);

        Assert.True(seen.Count > 4, $"{seen.Count} reports over a 1 Mi-frame table is not progress");
        Assert.Equal(seen.OrderBy(v => v), seen);
        Assert.All(seen, v => Assert.InRange(v, 0.0, 1.0));
        Assert.Equal(1.0, seen[^1], tolerance: 1e-9);
    }
}
