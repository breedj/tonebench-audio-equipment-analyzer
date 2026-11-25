using Tonebench.Dsp;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// The same closed forms <c>web/src/filters/biquad.test.ts</c> asserts, in the same order and with
/// the same figures — deliberately, because these two files are the two implementations' own tests
/// and a difference between them is the first place a drift would show. The fixture in
/// <see cref="FilterAgreementFixtureTests"/> is what pins the answers themselves.
/// </summary>
public class BiquadTests
{
    private const double Rate = 48000.0;

    private static FilterBlockSpec Block(
        FilterKind kind = FilterKind.LowPass,
        double freqHz = 1000.0,
        double q = 0.707,
        double gainDb = 0.0,
        int order = 2) => new(kind, freqHz, q, gainDb, order);

    /// <summary>Defaults to the block's own frequency, which is what the corner cases ask about.</summary>
    private static double DbAt(FilterBlockSpec spec, double freqHz = 1000.0, double rate = Rate) =>
        Biquad.ResponseAt(Biquad.Sections(spec, rate), freqHz, rate).MagnitudeDb;

    [Fact]
    public void ButterworthQs_HaveTheProductThatMakesEveryOrder3dBDownAtItsCorner()
    {
        // The Butterworth property stated directly: |H| = 1/sqrt(2) at the corner at every order.
        // Each conjugate pair contributes its own Q there and an odd order's one-pole contributes
        // 1/sqrt(2), so the product is 1/sqrt(2) for an even order and 1 for an odd one.
        //
        // This is the case that fails against the cosine form at orders 3, 5 and 7 -- which is how
        // that form was caught -- and passes against it at 2, 4, 6 and 8.
        foreach (int order in new[] { 2, 4, 6, 8 })
        {
            double product = Biquad.ButterworthQs(order).Aggregate(1.0, (a, q) => a * q);
            Assert.Equal(1.0 / Math.Sqrt(2.0), product, 10);
        }

        foreach (int order in new[] { 1, 3, 5, 7 })
        {
            double product = Biquad.ButterworthQs(order).Aggregate(1.0, (a, q) => a * q);
            Assert.Equal(1.0, product, 10);
        }
    }

    [Fact]
    public void ButterworthQs_AreNotAStackOfIdentical0Point707Sections()
    {
        double[] fourth = Biquad.ButterworthQs(4);
        Assert.Equal(2, fourth.Length);
        Assert.Equal(1.30656, fourth[0], 4);
        Assert.Equal(0.54120, fourth[1], 4);
    }

    [Fact]
    public void ButterworthQs_GiveAThirdOrderFilterThePairItReallyHas()
    {
        // sin(pi/6) = 1/2, so Q = 1. The cosine form answers 0.577 and the cascade then reads
        // -7.8 dB at its own corner.
        Assert.Single(Biquad.ButterworthQs(3));
        Assert.Equal(1.0, Biquad.ButterworthQs(3)[0], 10);
        Assert.Empty(Biquad.ButterworthQs(1));
    }

    [Theory]
    [InlineData(FilterKind.LowPass)]
    [InlineData(FilterKind.HighPass)]
    public void Sections_PutAPassFilterExactly3dBDownAtItsOwnCorner(FilterKind kind)
    {
        foreach (int order in new[] { 1, 2, 3, 4, 6, 8 })
            Assert.Equal(-3.0103, DbAt(Block(kind, order: order)), 3);
    }

    [Fact]
    public void Sections_AreExactlyTheButterworthMagnitude_FromThePassbandTo190dBDown()
    {
        // The strongest statement available here, and the one that pins the Q ladder rather than
        // only its asymptote: a Butterworth of order n is -10 log10(1 + r^2n), where r is the
        // frequency as a multiple of the corner **on the warped axis** -- tan(pi f / fs) over
        // tan(pi f0 / fs), the rule FilterDutTests.AnalogEquivalentHz already exists for. Nominal
        // frequencies instead would be 0.8 dB out an octave above the corner and would pass only
        // with a tolerance loose enough to hide a wrong Q.
        //
        // The span stops at 1600 Hz because order 8 is already 193 dB down there: one more octave
        // reaches MagnitudeFloorDb and the reading becomes the floor's rather than the filter's.
        static double Warp(double freqHz) => Math.Tan(Math.PI * freqHz / Rate);

        foreach (var kind in new[] { FilterKind.LowPass, FilterKind.HighPass })
        {
            foreach (int order in new[] { 1, 2, 3, 4, 6, 8 })
            {
                foreach (double freqHz in new[] { 25.0, 50.0, 100.0, 200.0, 400.0, 800.0, 1600.0 })
                {
                    var spec = Block(kind, freqHz: 100.0, order: order);
                    double r = kind == FilterKind.LowPass
                        ? Warp(freqHz) / Warp(100.0)
                        : Warp(100.0) / Warp(freqHz);
                    double want = -10.0 * Math.Log10(1.0 + Math.Pow(r, 2.0 * order));
                    Assert.Equal(want, DbAt(spec, freqHz), 6);
                }
            }
        }
    }

    [Fact]
    public void Sections_CountOnePerConjugatePair_AndOneMoreForAnOddOrder()
    {
        Assert.Single(Biquad.Sections(Block(order: 2), Rate));
        Assert.Equal(2, Biquad.Sections(Block(order: 3), Rate).Length);
        Assert.Equal(4, Biquad.Sections(Block(order: 8), Rate).Length);
    }

    [Fact]
    public void Sections_PeakingReachesExactlyItsOwnGainAtItsOwnFrequency_WhateverQIs()
    {
        foreach (double gainDb in new[] { -24.0, -6.0, 6.0, 11.5, 24.0 })
        {
            foreach (double q in new[] { 0.2, 0.707, 3.0, 12.0 })
                Assert.Equal(gainDb, DbAt(Block(FilterKind.Peaking, gainDb: gainDb, q: q)), 6);
        }
    }

    [Fact]
    public void Sections_NotchRemovesItsOwnFrequencyEntirely_AndLeavesAnOctaveAwayAlone()
    {
        Assert.Equal(Biquad.MagnitudeFloorDb, DbAt(Block(FilterKind.Notch, q: 4.0)), 9);
        Assert.True(DbAt(Block(FilterKind.Notch, q: 8.0), 2000.0) > -1.0);
    }

    [Fact]
    public void Sections_AnswerNothingForAFrequencyThisRateCannotRealise()
    {
        // Which is why the editor's slider is bounded by MaxFrequencyHz rather than by a constant:
        // an empty cascade evaluates as unity, so a block offered an impossible corner would
        // silently do nothing.
        Assert.Empty(Biquad.Sections(Block(freqHz: Rate / 2.0), Rate));
        Assert.Empty(Biquad.Sections(Block(freqHz: Rate), Rate));
        Assert.Empty(Biquad.Sections(Block(freqHz: 0.0), Rate));
        Assert.NotEmpty(Biquad.Sections(Block(freqHz: Biquad.MaxFrequencyHz(Rate)), Rate));
    }

    [Fact]
    public void Sections_AnswerNothingForABypassedBlock()
    {
        Assert.Empty(Biquad.Sections(Block() with { Bypassed = true }, Rate));
    }

    [Fact]
    public void ResponseAt_ReadsAnEmptyCascadeAsUnity()
    {
        var flat = Biquad.ResponseAt([], 1000.0, Rate);
        Assert.Equal(0.0, flat.MagnitudeDb, 12);
        Assert.Equal(0.0, flat.PhaseDeg, 12);
    }

    [Fact]
    public void ResponseAt_MultipliesTheSections()
    {
        var one = Biquad.Sections(Block(order: 2), Rate);
        double single = Biquad.ResponseAt(one, 4000.0, Rate).MagnitudeDb;
        double doubled = Biquad.ResponseAt([.. one, .. one], 4000.0, Rate).MagnitudeDb;
        Assert.Equal(single * 2.0, doubled, 9);
    }

    [Fact]
    public void ResponseAt_WrapsPhaseIntoTheStoredConvention()
    {
        // An order-8 low-pass runs through several turns across the band; every reading must still
        // land in (-180, 180], or the editor's phase view and the Bode screens would disagree about
        // where the top of the axis is.
        var sections = Biquad.Sections(Block(order: 8), Rate);
        for (int i = 0; i <= 200; i++)
        {
            double freq = 10.0 * Math.Pow(2000.0, i / 200.0);
            double phase = Biquad.ResponseAt(sections, freq, Rate).PhaseDeg;
            Assert.InRange(phase, -180.000001, 180.000001);
        }
    }

    [Fact]
    public void ResponseAt_IsTheSameFilterAtTheSameFractionOfTheRate()
    {
        double at48 = DbAt(Block(freqHz: 1000.0, order: 4), 2000.0, 48000.0);
        double at192 = DbAt(Block(freqHz: 4000.0, order: 4), 8000.0, 192000.0);
        Assert.Equal(at192, at48, 9);
    }

    [Fact]
    public void GainAt_IsTheLinearFormOfTheSameAnswer()
    {
        var sections = Biquad.Sections(Block(FilterKind.Peaking, gainDb: 6.0), Rate);
        var (gain, phaseRad) = Biquad.GainAt(sections, 1000.0, Rate);
        Assert.Equal(Math.Pow(10.0, 6.0 / 20.0), gain, 9);
        var point = Biquad.ResponseAt(sections, 1000.0, Rate);
        Assert.Equal(point.PhaseDeg * Math.PI / 180.0, phaseRad, 12);
    }

    [Fact]
    public void GainAt_AnswersZeroRatherThanAnUnrepresentableNumberAtANotchsOwnFrequency()
    {
        // The floor is -240 dB, which converts to 1e-12 rather than to 0 -- harmless, except that
        // what a caller does with it is scale a tone, and a tone at 1e-12 of its level is a line in
        // the spectrum that is not there. Zero is the honest answer and is what the closed-form
        // path writes.
        var sections = Biquad.Sections(Block(FilterKind.Notch, q: 2.0), Rate);
        Assert.Equal(0.0, Biquad.GainAt(sections, 1000.0, Rate).Gain);
    }

    [Fact]
    public void SettlingFrames_GrowWithQ_AndAreFiniteForEveryDesignTheEditorCanCompose()
    {
        long gentle = Biquad.SettlingFrames(Biquad.Sections(Block(freqHz: 1000.0), Rate));
        long ringing = Biquad.SettlingFrames(Biquad.Sections(Block(FilterKind.Notch, freqHz: 50.0, q: 20.0), Rate));
        Assert.True(gentle > 0);
        Assert.True(ringing > gentle, $"a high-Q notch at 50 Hz should ring longer than a 1 kHz corner, got {ringing} against {gentle}");
        Assert.NotEqual(long.MaxValue, ringing);
    }

    /// <summary>
    /// A representative block of every kind the enum names, for the audit below. A kind added
    /// without an entry here fails that audit by name, which is the point: the table is the thing
    /// somebody has to fill in, and filling it in is what forces the decision about what the new
    /// kind realises.
    /// </summary>
    private static FilterBlockSpec Representative(FilterKind kind) => kind switch
    {
        FilterKind.LowPass or FilterKind.HighPass => Block(kind, freqHz: 1000.0, order: 4),
        FilterKind.Peaking => Block(kind, freqHz: 1000.0, gainDb: 6.0),
        FilterKind.Notch => Block(kind, freqHz: 1000.0, q: 8.0),
        FilterKind.GraphicEq => new FilterBlockSpec(
            kind, 0.0, Equaliser: new GraphicEqSettings([0.0, 6.0, 0.0])),
        FilterKind.Response => new FilterBlockSpec(
            kind,
            0.0,
            Response: new ResponseFilterSettings(
                [new ResponsePoint(20.0, 0.0), new ResponsePoint(1000.0, -6.0)], Taps: 63)),
        FilterKind.Convolution => new FilterBlockSpec(
            kind,
            0.0,
            Convolution: new ConvolutionSettings("ir.wav") { Taps = [0.5, 0.25] }),
        FilterKind.Gain => new FilterBlockSpec(kind, 0.0, GainDb: -6.0),
        FilterKind.Delay => new FilterBlockSpec(kind, 0.0, DelaySeconds: 0.001),
        _ => throw new ArgumentOutOfRangeException(
            nameof(kind),
            kind,
            "Add a representative block for this kind, and then decide what it realises: sections "
                + "from Biquad.Sections, or a stage from FilterStage.For."),
    };

    /// <summary>
    /// Every kind the enum names realises something, and <b>no kind falls through to a low-pass</b>.
    ///
    /// <para>This is the audit for the missing-switch-arm fault, which this project has paid for
    /// twice already — <c>ChirpStartHz</c>, where a field left out of a mapping was a silent
    /// <i>default</i> rather than an error, and <c>GeneratorChannelPanel.currentConfig</c>, where a
    /// stimulus kind with no arm played the record's default level. <c>Biquad.Sections</c> had
    /// exactly that shape until 2026-11-24: <c>LowPass</c> and <c>HighPass</c> shared the
    /// <c>default:</c> arm, so a seventh kind added without an arm would have been designed as a
    /// <b>fourth-order low-pass</b> — a filter of plausible order rather than an error, with
    /// nothing on screen contradicting it.</para>
    ///
    /// <para><b>The agreement fixture could not have caught it</b>, which is why this test is worth
    /// more than it looks: <c>web/src/filters/biquad.ts</c> has the same tail
    /// (<c>const highPass = block.kind === 'highpass'</c>), so both implementations would have
    /// agreed about being wrong and <c>agreement.test.ts</c> would have passed.</para>
    /// </summary>
    [Fact]
    public void EveryFilterKind_IsRealisable_AndNoneFallsThroughToALowPass()
    {
        foreach (FilterKind kind in Enum.GetValues<FilterKind>())
        {
            var spec = Representative(kind);

            var sections = Biquad.Sections(spec, Rate);
            var stage = FilterStage.For(spec, Rate);

            Assert.True(
                sections.Length > 0 || stage is not null,
                $"{kind} realises nothing: Biquad.Sections came back empty and FilterStage.For "
                    + "answered null, so a block of this kind would sit in the patch doing nothing. "
                    + "Give it sections, or a stage.");

            // The two convolved kinds have no sections at any length and say so; everything else
            // is biquads, and a kind that answers empty HERE while FilterStage.For builds a stage
            // is one that has quietly become a third sort of thing.
            Assert.Equal(spec.IsCascade, sections.Length > 0);
        }
    }

    /// <summary>
    /// And a kind the enum does not name is refused rather than designed. Reachable only in
    /// process — both endpoints map a kind through <c>EnumParsing.TryParse</c>, so an unknown
    /// name is a 400 naming the block — which is what makes a throw affordable here: the cascade
    /// is built inside <c>SpectrumPipeline.Enqueue</c>, on the acquisition consumer thread.
    /// </summary>
    [Fact]
    public void AKindTheEnumDoesNotName_IsRefused_RatherThanDesignedAsALowPass()
    {
        var bogus = new FilterBlockSpec((FilterKind)99, 1000.0);

        Assert.Throws<ArgumentOutOfRangeException>(() => Biquad.Sections(bogus, Rate));
        Assert.Throws<ArgumentOutOfRangeException>(() => FilterStage.For(bogus, Rate));
    }
}
