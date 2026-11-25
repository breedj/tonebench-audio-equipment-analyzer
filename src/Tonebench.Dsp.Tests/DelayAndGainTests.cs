namespace Tonebench.Dsp.Tests;

/// <summary>
/// The two kinds that are not a shape: a level and a delay.
///
/// <para>Every expectation here is a closed form rather than a tolerance, because both of these
/// have exact answers and a loose bound would hide the faults they can actually have. A level is
/// <c>10^(g/20)</c> at every frequency; a delay of <c>τ</c> reads the analytic sinusoid at
/// <c>t − τ</c>, and <see cref="ADelayedToneIsTheAnalyticToneShiftedBackInTime"/> is that statement
/// — it is the one test that catches a sign error, an off-by-one in the ring, or an interpolation
/// kernel built around the wrong centre, all three of which produce a plausible delay of the wrong
/// length.</para>
///
/// <para>The second load-bearing case is
/// <see cref="BlockedProcessingIsTheSameAsOneLongBlock"/>: a delay line is history, and the two
/// ways history goes wrong — keeping the tail after the output has overwritten the input, and a
/// block shorter than the history — are invisible in a single-block test.</para>
/// </summary>
public class DelayAndGainTests
{
    private const double Rate = 48000.0;

    private static double[] Tone(int count, double freqHz, double rate = Rate, double phase = 0.0)
    {
        var samples = new double[count];
        for (int i = 0; i < count; i++)
            samples[i] = Math.Sin((2.0 * Math.PI * freqHz * i / rate) + phase);
        return samples;
    }

    private static double[] Through(IFilterStage stage, double[] input, int blockFrames = 0)
    {
        var output = new double[input.Length];
        int step = blockFrames > 0 ? blockFrames : input.Length;
        for (int at = 0; at < input.Length; at += step)
        {
            int n = Math.Min(step, input.Length - at);
            stage.Process(input.AsSpan(at, n), output.AsSpan(at, n));
        }

        return output;
    }

    // ---- the level ----------------------------------------------------------------------------

    [Theory]
    [InlineData(0.0)]
    [InlineData(6.0)]
    [InlineData(-12.0)]
    [InlineData(-60.0)]
    [InlineData(24.0)]
    public void AGainBlockIsExactlyItsOwnLevelAtEveryFrequency(double gainDb)
    {
        var block = new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: gainDb);

        foreach (double freqHz in new[] { 10.0, 1000.0, 20000.0, 0.44 * Rate })
        {
            var (re, im) = FilterStage.TransferAt(block, freqHz, Rate);
            Assert.Equal(gainDb, 20.0 * Math.Log10(Math.Sqrt(re * re + im * im)), 10);

            // And flat means flat: no phase shift at all, which is what separates a level from
            // every other kind here.
            Assert.Equal(0.0, Math.Atan2(im, re), 12);
        }
    }

    [Fact]
    public void InvertingIsAPolarityFlipRatherThanANegativeLevel()
    {
        var plain = new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: 6.0);
        var flipped = plain with { Invert = true };

        var (pr, pi) = FilterStage.TransferAt(plain, 1000.0, Rate);
        var (fr, fi) = FilterStage.TransferAt(flipped, 1000.0, Rate);

        // The same magnitude, the opposite sign -- 180 degrees, at every frequency, which is what
        // makes a sum into a difference.
        Assert.Equal(-pr, fr, 12);
        Assert.Equal(-pi, fi, 12);
        Assert.Equal(180.0, Math.Abs(Math.Atan2(fi, fr) * 180.0 / Math.PI), 9);
    }

    [Fact]
    public void AFlatGainIsNoSectionAtAll_ButAFlatInverterIsOne()
    {
        // 0 dB and not inverting is exactly nothing, so it costs the cascade nothing -- the rule a
        // 0 dB equaliser band already follows.
        Assert.Empty(Biquad.Sections(new FilterBlockSpec(FilterKind.Gain, 0.0), Rate));

        // 0 dB and INVERTING is a real operation and must not be optimised away with it, which is
        // the one case a bare `gainDb == 0` test would get wrong.
        var inverter = new FilterBlockSpec(FilterKind.Gain, 0.0, Invert: true);
        var sections = Biquad.Sections(inverter, Rate);
        Assert.Single(sections);
        Assert.Equal(-1.0, sections[0].B0, 12);
    }

    [Fact]
    public void AGainReallyScalesTheSamplesItIsGiven()
    {
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: -6.0, Invert: true)]);
        var processor = FilterGraphProcessor.For(chain, Rate);
        Assert.NotNull(processor);

        var samples = Tone(64, 1000.0);
        var expected = samples.Select(v => v * -Math.Pow(10.0, -6.0 / 20.0)).ToArray();
        processor.Process(samples);

        for (int i = 0; i < samples.Length; i++)
            Assert.Equal(expected[i], samples[i], 12);
    }

    [Fact]
    public void ACascadeOfNothingButLevelsSettlesInNothing()
    {
        // A gain section carries only a b0, so it has no state -- and SettlingFrames folded "no
        // poles" in with "a pole on the unit circle" until gain blocks existed, which would have
        // made a plain level book a one-second flush discard and 64 warm-up laps of a periodic
        // table. It is the opposite of the truth about it.
        var levels = Biquad.Sections(new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: 3.0), Rate);
        Assert.Equal(0, Biquad.SettlingFrames(levels));

        // And a chain holding one alongside a real filter still settles on the filter's own pole.
        var mixed = new FilterChainSpec(
        [
            new FilterBlockSpec(FilterKind.Gain, 0.0, GainDb: 3.0),
            new FilterBlockSpec(FilterKind.LowPass, 1000.0),
        ]);
        Assert.True(FilterGraphProcessor.For(mixed, Rate)!.SettlingFrames > 0);
    }

    // ---- the delay ---------------------------------------------------------------------------

    [Theory]
    [InlineData(32)]
    [InlineData(100)]
    [InlineData(1000)]
    public void AWholeSampleDelayShiftsTheSignalExactly(int samples)
    {
        var stage = new DelayStage(samples / Rate, Rate);
        var input = Tone(4096, 997.0);
        var output = Through(stage, input);

        // Exact rather than close: a whole-sample delay is a copy, not a convolution, which is what
        // keeps the commonest setting right in the last bits.
        for (int i = 0; i < samples; i++)
            Assert.Equal(0.0, output[i]);
        for (int i = samples; i < input.Length; i++)
            Assert.Equal(input[i - samples], output[i]);
    }

    [Fact]
    public void ADelayMovesAFeatureLaterRatherThanEarlier()
    {
        // The sign convention, stated as the thing a reader would check: an impulse at sample 0
        // comes out at sample D. FractionalDelay.Shift's own sign runs the other way -- a positive
        // shift there reads LATER in the source and so moves a feature earlier -- so this is worth
        // pinning rather than inferring.
        var stage = new DelayStage(64 / Rate, Rate);
        var input = new double[256];
        input[0] = 1.0;

        var output = Through(stage, input);

        Assert.Equal(1.0, output[64]);
        Assert.Equal(0.0, output[63]);
        Assert.Equal(0.0, output[65]);
    }

    [Theory]
    [InlineData(20.5)]
    [InlineData(64.25)]
    [InlineData(100.75)]
    [InlineData(1000.5)]
    public void ADelayedToneIsTheAnalyticToneShiftedBackInTime(double samples)
    {
        // The whole of what a fractional delay claims: y(t) = x(t - tau). Against the analytic
        // sinusoid rather than against another implementation, so a kernel built around the wrong
        // centre -- half a sample out, which is 19 degrees at 20 kHz here and reads as a plausible
        // delay of the wrong length -- fails rather than agreeing with itself.
        const double FreqHz = 2000.0;
        var stage = new DelayStage(samples / Rate, Rate);
        var input = Tone(8192, FreqHz);
        var output = Through(stage, input);

        double w = 2.0 * Math.PI * FreqHz / Rate;
        double worst = 0.0;

        // From past the kernel's own reach, where the ring holds only signal.
        for (int i = (int)samples + FractionalDelay.Taps * 2; i < input.Length; i++)
            worst = Math.Max(worst, Math.Abs(output[i] - Math.Sin(w * (i - samples))));

        // 2 kHz is 24 samples a period, where the truncated kernel's own residue is well under a
        // thousandth of full scale.
        Assert.True(worst < 1e-3, $"worst error {worst:0.######} at a delay of {samples} samples");
    }

    [Fact]
    public void BlockedProcessingIsTheSameAsOneLongBlock()
    {
        // Where a delay line goes wrong: the history has to be taken from the input BEFORE the
        // output is written, since the graph walk hands the same span in and out, and a block
        // shorter than the history has to slide what is already kept rather than replace it. Both
        // are invisible to a single-block test, and the second is what a sound card with small
        // buffers produces on every block.
        var input = Tone(4096, 1234.0);
        var whole = Through(new DelayStage(100.5 / Rate, Rate), input);

        foreach (int block in new[] { 1, 7, 31, 64, 512, 4096 })
        {
            var pieced = Through(new DelayStage(100.5 / Rate, Rate), input, block);
            for (int i = 0; i < input.Length; i++)
                Assert.Equal(whole[i], pieced[i], 12);
        }
    }

    [Fact]
    public void TheSameSpanMayBeHandedInAndOut()
    {
        // What IFilterStage promises and what the graph walk relies on.
        var input = Tone(1024, 900.0);
        var expected = Through(new DelayStage(50.5 / Rate, Rate), input);

        var inPlace = (double[])input.Clone();
        var stage = new DelayStage(50.5 / Rate, Rate);
        for (int at = 0; at < inPlace.Length; at += 128)
            stage.Process(inPlace.AsSpan(at, 128), inPlace.AsSpan(at, 128));

        for (int i = 0; i < input.Length; i++)
            Assert.Equal(expected[i], inPlace[i], 12);
    }

    [Fact]
    public void TheResponseIsTheFilterRatherThanTheIdealDelay()
    {
        // The rule this project applies to every second implementation: the curve a reader sees has
        // to be what is applied. Measured by running a tone through the stage and comparing its
        // amplitude and phase against TransferAt -- so a droop the kernel really has is reported
        // rather than being a discrepancy between the chart and the filter.
        const double Samples = 40.5;
        const int Total = 16384;
        const int From = 2048;
        const int Window = Total - From;
        double delaySeconds = Samples / Rate;

        // Coherent over the measured window, which is what makes the single-bin transform below
        // exact: a frequency that is not a whole number of cycles in it leaks, and the leakage was
        // five times the droop being measured.
        foreach (int cycles in new[] { 30, 300, 1500, 4500 })
        {
            double freqHz = cycles * Rate / Window;
            var stage = new DelayStage(delaySeconds, Rate);
            var input = Tone(Total, freqHz);
            var output = Through(stage, input);

            double w = 2.0 * Math.PI * freqHz / Rate;
            double re = 0.0;
            double im = 0.0;
            for (int i = From; i < input.Length; i++)
            {
                re += output[i] * Math.Sin(w * i);
                im += output[i] * Math.Cos(w * i);
            }

            const int n = Window;
            double measuredGain = 2.0 * Math.Sqrt(re * re + im * im) / n;
            double measuredPhase = Math.Atan2(im, re);

            var (pr, pi) = DelayStage.TransferAt(delaySeconds, freqHz, Rate);
            double predictedGain = Math.Sqrt(pr * pr + pi * pi);
            double predictedPhase = Math.Atan2(pi, pr);

            Assert.Equal(predictedGain, measuredGain, 4);

            double wrapped = Math.Atan2(
                Math.Sin(measuredPhase - predictedPhase),
                Math.Cos(measuredPhase - predictedPhase));
            Assert.True(
                Math.Abs(wrapped) < 0.01,
                $"{freqHz:0} Hz: measured {measuredPhase:0.####} rad against {predictedPhase:0.####} predicted");
        }
    }

    [Theory]
    [InlineData(1000.0)]
    [InlineData(20000.0)]
    public void AWholeSampleDelaysPhaseIsExactlyMinusOmegaTau(double freqHz)
    {
        const int Samples = 96;
        var (re, im) = DelayStage.TransferAt(Samples / Rate, freqHz, Rate);

        // No kernel at all for a whole number of samples, so the magnitude is exactly 1 and the
        // phase exactly -w*D -- which is also what makes the whole-sample case the one to reach for
        // when a delay has to be exact.
        Assert.Equal(1.0, Math.Sqrt(re * re + im * im), 12);

        double expected = -2.0 * Math.PI * freqHz * Samples / Rate;
        double wrapped = Math.Atan2(Math.Sin(expected), Math.Cos(expected));
        Assert.Equal(wrapped, Math.Atan2(im, re), 10);
    }

    [Fact]
    public void ADelayTooShortToCarryAFractionIsRoundedAndSaysSo()
    {
        // The one limitation, stated as a test so it is not mistaken for a bug. A windowed-sinc
        // interpolator is centred, so below its own half-length there is nowhere to put it: the
        // delay becomes whole samples, which is at most half a sample of error, and RealisedSeconds
        // is what the panel prints so the figure asked for and the figure applied are both on
        // screen.
        double asked = 7.4 / Rate;
        Assert.Equal(7.0 / Rate, DelayStage.RealisedSecondsFor(asked, Rate), 12);
        Assert.Equal(8.0 / Rate, DelayStage.RealisedSecondsFor(7.6 / Rate, Rate), 12);

        // Past the kernel's reach it is exact to a thousandth of a sample instead.
        Assert.Equal(40.25 / Rate, DelayStage.RealisedSecondsFor(40.25 / Rate, Rate), 12);
    }

    [Fact]
    public void ADelayThatRoundsToNothingIsNoStageAtAll()
    {
        // Rather than a stage that copies its input through, which would allocate a ring and cost a
        // block copy to do what no stage does for free -- and which StimulusFilter refuses by name,
        // because a block passing the signal through is the worst answer available.
        var tooShort = new FilterBlockSpec(FilterKind.Delay, 0.0, DelaySeconds: 0.4 / Rate);
        Assert.Null(FilterStage.For(tooShort, Rate));

        var none = new FilterBlockSpec(FilterKind.Delay, 0.0);
        Assert.Null(FilterStage.For(none, Rate));
    }

    [Fact]
    public void AFractionJustShortOfAWholeSampleTakesTheSampleAboveIt()
    {
        // The kernel answers a single tap at either end of its range, and at the TOP end that tap
        // is one sample later than the floor -- so the ring and the kernel have to move together or
        // 20.9999 samples would be realised as 20.
        Assert.Equal(41.0 / Rate, DelayStage.RealisedSecondsFor(40.9999 / Rate, Rate), 12);
        Assert.Equal(40.0 / Rate, DelayStage.RealisedSecondsFor(40.0001 / Rate, Rate), 12);
    }

    [Fact]
    public void TheDelayIsBoundedAndSettlesExactly()
    {
        // The bound is the type's own, for ConvolutionSettings.MaxTapsLimit's reason: this is for
        // alignment, a reflection and a known group delay, not for a reverb.
        double realised = DelayStage.RealisedSecondsFor(DelayStage.MaxDelaySeconds * 10.0, Rate);
        Assert.Equal(DelayStage.MaxDelaySeconds, realised, 6);

        // And its settling is a length rather than an estimate: after this many samples the ring
        // holds only signal. A whole-sample delay needs exactly its own length.
        Assert.Equal(64, new DelayStage(64 / Rate, Rate).SettlingFrames);
        Assert.Equal(64 + FractionalDelay.Taps, new DelayStage(64.5 / Rate, Rate).SettlingFrames);
    }

    [Fact]
    public void ADelayOnAPeriodicTableIsACircularRotation()
    {
        // The generator path, where a delay needs no special case at all: FilterPeriodic warms the
        // ring over whole laps of the period and then takes one output lap, which for a periodic
        // signal IS the rotation. Exact, and the only thing it needs is enough warm-up.
        const int Period = 240;
        var period = Tone(Period, Rate / Period * 3.0);
        var expected = new double[Period];
        const int Shift = 37;
        for (int i = 0; i < Period; i++)
            expected[i] = period[((i - Shift) % Period + Period) % Period];

        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.Delay, 0.0, DelaySeconds: Shift / Rate)]);
        FilterGraphProcessor.FilterPeriodic(chain, Rate, period);

        for (int i = 0; i < Period; i++)
            Assert.Equal(expected[i], period[i], 10);
    }

    [Fact]
    public void ALongDelayOnAShortPeriodIsStillWarmedRightThrough()
    {
        // The lap cap used to be 64 laps whatever the period, and a delay's settling is a LENGTH
        // rather than a decay -- so 64 laps of a 10-sample square against a 19200-sample delay
        // would have come back five sixths silent. This is that case: a period far shorter than the
        // delay, where the answer is still the rotation and nothing is zero.
        const int Period = 10;
        var period = new double[Period];
        for (int i = 0; i < Period; i++)
            period[i] = i < Period / 2 ? 1.0 : -1.0;

        // 4001 samples is 83 ms -- inside MaxDelaySeconds, and 401 laps of this period against the
        // 64 the cap used to allow.
        const int Shift = 4001;
        var chain = new FilterChainSpec([new FilterBlockSpec(FilterKind.Delay, 0.0, DelaySeconds: Shift / Rate)]);
        FilterGraphProcessor.FilterPeriodic(chain, Rate, period);

        for (int i = 0; i < Period; i++)
        {
            int from = ((i - Shift) % Period + Period) % Period;
            Assert.Equal(from < Period / 2 ? 1.0 : -1.0, period[i], 9);
        }
    }

    [Fact]
    public void TwoBranchesOneDelayedAreAComb()
    {
        // What the pair is actually for, and the one thing neither buys on its own: the junction
        // sums, so a dry branch plus a delayed one is a comb whose nulls sit where the delay puts
        // them. Asserted at the arithmetic's own frequencies -- 1/(2 tau) and its odd multiples --
        // rather than by eye.
        const int Samples = 48;
        double tau = Samples / Rate;
        var chain = new FilterChainSpec(
            [new FilterBlockSpec(FilterKind.Delay, 0.0, DelaySeconds: tau)],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(FilterChainSpec.Terminal, FilterChainSpec.Terminal),
            ]);

        // Dry plus delayed: 2 where they agree, 0 where they oppose.
        Assert.Equal(6.02, chain.ResponseAt(1.0 / tau, Rate).MagnitudeDb, 1);
        Assert.True(chain.ResponseAt(0.5 / tau, Rate).MagnitudeDb < -80.0);
        Assert.True(chain.ResponseAt(1.5 / tau, Rate).MagnitudeDb < -80.0);
    }

    [Fact]
    public void AnInvertedBranchSubtracts()
    {
        // The other half of the same argument: with an inverter on one branch the junction becomes
        // a difference, so a dry branch minus itself is silence -- which is the operation nothing
        // in the patch could express before a gain block could flip polarity.
        var chain = new FilterChainSpec(
            [new FilterBlockSpec(FilterKind.Gain, 0.0, Invert: true)],
            Edges:
            [
                new FilterEdge(FilterChainSpec.Terminal, 0),
                new FilterEdge(0, FilterChainSpec.Terminal),
                new FilterEdge(FilterChainSpec.Terminal, FilterChainSpec.Terminal),
            ]);

        foreach (double freqHz in new[] { 20.0, 1000.0, 20000.0 })
        {
            var (re, im) = chain.TransferAt(freqHz, Rate);
            Assert.Equal(0.0, re, 12);
            Assert.Equal(0.0, im, 12);
        }
    }

    [Fact]
    public void TheKernelIsTheOneFractionalDelayUsesInsideARecord()
    {
        // One definition, two readers: FractionalDelay.At reads inside an array it has all of, and
        // DelayStage reads a ring one block at a time. They must not disagree about what sits
        // between two samples, so the kernel is built by that type and this is the check that it
        // really is the same arithmetic.
        const double Fraction = 0.3;
        var kernel = FractionalDelay.Kernel(Fraction);
        var signal = Tone(256, 3000.0);

        // The kernel's own delay is Taps - 1 + fraction, so the output at index i reads the signal
        // at i - (Taps - 1) - fraction.
        for (int i = FractionalDelay.Taps * 2; i < signal.Length - FractionalDelay.Taps * 2; i++)
        {
            double sum = 0.0;
            for (int k = 0; k < kernel.Length; k++)
                sum += kernel[k] * signal[i - k];

            double direct = FractionalDelay.At(signal, i - (FractionalDelay.Taps - 1) - Fraction);
            Assert.Equal(direct, sum, 10);
        }
    }

    [Fact]
    public void AWholeFractionAnswersASingleTap()
    {
        Assert.Equal([1.0], FractionalDelay.Kernel(0.0));
        Assert.Equal([1.0], FractionalDelay.Kernel(1.0));
        Assert.Equal([1.0], FractionalDelay.Kernel(double.NaN));
        Assert.Equal(FractionalDelay.Taps * 2, FractionalDelay.Kernel(0.5).Length);

        // Normalised, which is what keeps a constant stretch of signal at its own level.
        Assert.Equal(1.0, FractionalDelay.Kernel(0.5).Sum(), 12);
    }
}
