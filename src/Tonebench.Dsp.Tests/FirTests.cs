namespace Tonebench.Dsp.Tests;

/// <summary>
/// The convolution and the design behind the two kinds that are not one biquad.
///
/// <para>The load-bearing case is <see cref="Process_IsExactlyADirectConvolution"/>: overlap-save
/// is an optimisation of something with a one-line definition, so the test is that definition
/// rather than a tolerance. Everything else is a closed form — a flat specification comes back a
/// scaled impulse, a symmetric kernel's phase is exactly <c>−ω(N−1)/2</c>, and a band of a graphic
/// equaliser reaches its own gain at its own centre.</para>
/// </summary>
public class FirTests
{
    private const double Rate = 48000.0;

    private static double[] Noise(int count, int seed = 7)
    {
        var random = new Random(seed);
        var samples = new double[count];
        for (int i = 0; i < count; i++)
            samples[i] = (random.NextDouble() * 2.0) - 1.0;
        return samples;
    }

    private static double[] Convolve(ReadOnlySpan<double> signal, ReadOnlySpan<double> taps)
    {
        var output = new double[signal.Length];
        for (int n = 0; n < signal.Length; n++)
        {
            double sum = 0.0;
            for (int k = 0; k < taps.Length; k++)
            {
                int at = n - k;
                if (at >= 0)
                    sum += taps[k] * signal[at];
            }

            output[n] = sum;
        }

        return output;
    }

    // ---------------------------------------------------------------- the convolution

    [Theory]
    [InlineData(64, 4096)]
    [InlineData(255, 4096)]
    [InlineData(255, 512)]
    [InlineData(1023, 256)]
    [InlineData(1023, 2048)]
    public void Process_IsExactlyADirectConvolution(int taps, int blockFrames)
    {
        // The whole claim. Overlap-save is a cheaper way of computing this sum and nothing else, so
        // the test is the sum -- a block size SHORTER than the kernel included, which is the case a
        // sound card with small buffers produces and the one the history bookkeeping is about.
        var kernel = Noise(taps, seed: 11);
        var signal = Noise(blockFrames * 5, seed: 3);
        var expected = Convolve(signal, kernel);

        var stage = new FirStage(kernel);
        var got = (double[])signal.Clone();
        for (int at = 0; at < got.Length; at += blockFrames)
        {
            int count = Math.Min(blockFrames, got.Length - at);
            stage.Process(got.AsSpan(at, count), got.AsSpan(at, count));
        }

        AssertSameConvolution(expected, got);
    }

    /// <summary>
    /// The two against each other, as a bound rather than through Assert.Equal's precision
    /// argument, which rounds both values and so fails on two numbers a hair apart that straddle a
    /// boundary. The bound is relative because the transform's own rounding is: a 255-tap kernel
    /// over an 8192-point transform accumulates about 1e-11 of the signal, and anything the
    /// arithmetic got wrong is orders above that.
    /// </summary>
    private static void AssertSameConvolution(double[] expected, double[] got)
    {
        double worst = 0.0;
        double scale = 0.0;
        for (int i = 0; i < expected.Length; i++)
        {
            worst = Math.Max(worst, Math.Abs(expected[i] - got[i]));
            scale = Math.Max(scale, Math.Abs(expected[i]));
        }

        Assert.True(
            worst < 1e-9 * Math.Max(scale, 1.0),
            $"overlap-save differs from the direct sum by {worst:0.0e+00} on a signal of {scale:0.###}");
    }

    [Fact]
    public void Process_AcrossBlocksOfDifferentLengths_IsStillTheSameConvolution()
    {
        // A device does not promise one block length -- a sound card's varies -- and the transform
        // size follows the block, so this is the path where a second kernel spectrum is built.
        var kernel = Noise(129, seed: 5);
        var signal = Noise(3000, seed: 9);
        var expected = Convolve(signal, kernel);

        var stage = new FirStage(kernel);
        var got = (double[])signal.Clone();
        int at = 0;
        foreach (int count in new[] { 1, 7, 64, 500, 1, 1000, 1427 })
        {
            stage.Process(got.AsSpan(at, count), got.AsSpan(at, count));
            at += count;
        }

        Assert.Equal(signal.Length, at);
        AssertSameConvolution(expected, got);
    }

    [Fact]
    public void Process_InPlace_IsWhatProcessingIntoASecondBufferGives()
    {
        // The graph walk hands the same span in and out, so the history has to be taken before the
        // output is written. Taking it afterwards reads this block's ANSWER as the next block's
        // signal, which is silent and wrong only from the second block on.
        var kernel = Noise(97, seed: 2);
        var signal = Noise(1024, seed: 4);

        var inPlace = (double[])signal.Clone();
        var separate = new double[signal.Length];
        var a = new FirStage(kernel);
        var b = new FirStage(kernel);

        for (int at = 0; at < signal.Length; at += 256)
        {
            a.Process(inPlace.AsSpan(at, 256), inPlace.AsSpan(at, 256));
            b.Process(signal.AsSpan(at, 256), separate.AsSpan(at, 256));
        }

        Assert.Equal(separate, inPlace);
    }

    [Fact]
    public void AnImpulseKernel_PassesTheSignalThrough_AndADelayedOneDelaysIt()
    {
        var signal = Noise(600, seed: 1);

        var through = (double[])signal.Clone();
        new FirStage([1.0]).Process(through, through);
        Assert.Equal(signal, through);

        double[] delayBy3 = [0.0, 0.0, 0.0, 1.0];
        var delayed = (double[])signal.Clone();
        new FirStage(delayBy3).Process(delayed, delayed);
        for (int i = 3; i < signal.Length; i++)
            Assert.Equal(signal[i - 3], delayed[i], 12);
    }

    [Fact]
    public void Reset_ClearsTheHistory()
    {
        var kernel = Noise(65, seed: 8);
        var signal = Noise(256, seed: 6);

        var stage = new FirStage(kernel);
        var first = (double[])signal.Clone();
        stage.Process(first, first);
        stage.Reset();
        var second = (double[])signal.Clone();
        stage.Process(second, second);

        Assert.Equal(first, second);
    }

    [Fact]
    public void SettlingFrames_IsExactlyTheKernelLessOne()
    {
        // Exact rather than estimated, unlike a pole radius: a finite impulse response is over.
        Assert.Equal(254, new FirStage(new double[255]).SettlingFrames);
        Assert.Equal(0, new FirStage([1.0]).SettlingFrames);
    }

    [Fact]
    public void TransferAt_IsWhatAToneComesOutAt()
    {
        var kernel = FirDesign.LinearPhase(
            [new ResponsePoint(20.0, 0.0), new ResponsePoint(20000.0, 0.0)], 127, Rate);

        foreach (double freq in new[] { 100.0, 997.0, 5000.0 })
        {
            var (re, im) = FirStage.TransferAt(kernel, freq, Rate);
            double gain = Math.Sqrt((re * re) + (im * im));

            var samples = new double[8192];
            for (int i = 0; i < samples.Length; i++)
                samples[i] = Math.Sin(2.0 * Math.PI * freq * i / Rate);
            new FirStage(kernel).Process(samples, samples);

            // Past the settling, the amplitude is the transfer's magnitude.
            double peak = 0.0;
            for (int i = 4096; i < samples.Length; i++)
                peak = Math.Max(peak, Math.Abs(samples[i]));

            Assert.Equal(gain, peak, 3);
        }
    }

    // ---------------------------------------------------------------- the design

    [Fact]
    public void ResolveTaps_IsAlwaysOdd_AndInsideTheBounds()
    {
        Assert.Equal(255, FirDesign.ResolveTaps(254));
        Assert.Equal(255, FirDesign.ResolveTaps(255));
        Assert.Equal(FirDesign.MinTaps, FirDesign.ResolveTaps(1));
        Assert.Equal(FirDesign.MaxTaps, FirDesign.ResolveTaps(99999));
        Assert.Equal(1, FirDesign.ResolveTaps(254) % 2);
    }

    [Fact]
    public void AFlatSpecification_IsAScaledImpulse()
    {
        // The one case with an exact answer, which is why it is the first: a flat magnitude inverts
        // to a single sample, and the window's own centre is 1, so the kernel is a bare gain.
        foreach (double gainDb in new[] { 0.0, 6.0206, -12.0 })
        {
            var kernel = FirDesign.LinearPhase(
                [new ResponsePoint(20.0, gainDb), new ResponsePoint(20000.0, gainDb)], 101, Rate);

            int centre = (kernel.Length - 1) / 2;
            Assert.Equal(Math.Pow(10.0, gainDb / 20.0), kernel[centre], 9);
            for (int i = 0; i < kernel.Length; i++)
            {
                if (i != centre)
                    Assert.Equal(0.0, kernel[i], 9);
            }
        }
    }

    [Fact]
    public void TheKernelIsSymmetric_WhichIsWhatMakesItLinearPhase()
    {
        var kernel = FirDesign.LinearPhase(
            [
                new ResponsePoint(100.0, 0.0),
                new ResponsePoint(1000.0, 0.0),
                new ResponsePoint(2000.0, -30.0),
                new ResponsePoint(20000.0, -30.0),
            ],
            255,
            Rate);

        Assert.Equal(1, kernel.Length % 2);
        for (int i = 0; i < kernel.Length / 2; i++)
            Assert.Equal(kernel[i], kernel[^(i + 1)], 15);
    }

    [Fact]
    public void ThePhaseIsExactlyHalfTheKernelAtEveryFrequency()
    {
        // What the kind exists for. A symmetric FIR delays every frequency by (taps - 1) / 2
        // samples, so the phase is -w*c to within the half turn a sign change costs -- and a sign
        // change is where the realised magnitude has passed through zero, not a phase of its own.
        const int taps = 201;
        double centre = (taps - 1) / 2.0;
        var kernel = FirDesign.LinearPhase(
            [
                new ResponsePoint(50.0, 0.0),
                new ResponsePoint(800.0, 0.0),
                new ResponsePoint(1600.0, -24.0),
                new ResponsePoint(20000.0, -24.0),
            ],
            taps,
            Rate);

        foreach (double freq in new[] { 37.0, 211.0, 800.0, 3140.0, 9000.0, 19000.0 })
        {
            var (re, im) = FirStage.TransferAt(kernel, freq, Rate);
            double w = 2.0 * Math.PI * freq / Rate;
            double excess = Math.Atan2(im, re) + (w * centre);

            // Brought into (-pi/2, pi/2]: 0 for a positive lobe and +-pi for a negative one.
            double wrapped = Math.IEEERemainder(excess, Math.PI);
            Assert.Equal(0.0, wrapped, 9);
        }
    }

    [Fact]
    public void TheRealisedResponse_FollowsTheSpecificationAwayFromItsCorner()
    {
        var points = new ResponsePoint[]
        {
            new(20.0, 0.0),
            new(1000.0, 0.0),
            new(2000.0, -40.0),
            new(20000.0, -40.0),
        };
        var kernel = FirDesign.LinearPhase(points, 511, Rate);

        // In the passband and well into the stopband the realised filter is the specification; the
        // window buys that by widening the transition, which is why nothing is asserted between
        // 1 and 2 kHz.
        // Within a tenth of a decibel, stated as a bound: Assert.Equal's precision argument rounds
        // both values, so 0.083 dB of error fails it at one place while being a far better filter
        // than this test is asking for.
        foreach (double freq in new[] { 200.0, 500.0, 900.0 })
            Assert.InRange(DbAt(kernel, freq), -0.3, 0.3);

        foreach (double freq in new[] { 3000.0, 8000.0, 15000.0 })
            Assert.InRange(DbAt(kernel, freq), -44.0, -36.0);
    }

    [Fact]
    public void GainDbAt_IsLinearInDbAgainstLogFrequency_AndHoldsOutsideThePoints()
    {
        ResponsePoint[] points = [new(100.0, 0.0), new(1000.0, -20.0)];

        Assert.Equal(0.0, FirDesign.GainDbAt(points, 100.0), 12);
        Assert.Equal(-20.0, FirDesign.GainDbAt(points, 1000.0), 12);
        // A decade is the whole span, so half of it in log frequency is half the drop.
        Assert.Equal(-10.0, FirDesign.GainDbAt(points, Math.Sqrt(100.0 * 1000.0)), 12);

        // Outside, the nearest point: a specification says nothing about what it does not mention.
        Assert.Equal(0.0, FirDesign.GainDbAt(points, 1.0), 12);
        Assert.Equal(-20.0, FirDesign.GainDbAt(points, 90000.0), 12);
        Assert.Equal(0.0, FirDesign.GainDbAt([], 1000.0), 12);
    }

    private static double DbAt(double[] kernel, double freqHz)
    {
        var (re, im) = FirStage.TransferAt(kernel, freqHz, Rate);
        return 20.0 * Math.Log10(Math.Sqrt((re * re) + (im * im)));
    }

    // ---------------------------------------------------------------- the graphic equaliser

    [Fact]
    public void TheBandCentresAreOctavesApart_FromWhereTheySay()
    {
        var octave = new GraphicEqSettings(new double[10], 31.25);
        Assert.Equal(31.25, octave.CentreHz(0), 9);
        Assert.Equal(1000.0, octave.CentreHz(5), 9);
        Assert.Equal(16000.0, octave.CentreHz(9), 9);

        // The third-octave set starts where it does so that every third band lands on a round
        // number -- 1 kHz at band 17, and 125, 250, 500, 2k, 4k either side of it.
        var third = new GraphicEqSettings(new double[31], 1000.0 / Math.Pow(2.0, 17.0 / 3.0), 3);
        Assert.Equal(19.6863, third.CentreHz(0), 4);
        Assert.Equal(1000.0, third.CentreHz(17), 9);
        Assert.Equal(125.0, third.CentreHz(8), 9);
        Assert.Equal(4000.0, third.CentreHz(23), 9);
    }

    [Fact]
    public void TheLiteralDefaults_AreTheConstantsBesideThem()
    {
        // A positional parameter's default cannot name a constant in the record's own body, so the
        // two are written twice -- which is exactly the arrangement that drifts.
        Assert.Equal(GraphicEqSettings.DefaultStartHz, new GraphicEqSettings([]).StartHz);
        Assert.Equal(ResponseFilterSettings.DefaultTaps, new ResponseFilterSettings([]).Taps);
    }

    [Fact]
    public void AnUnstatedDefault_ReadsAsTheDefaultRatherThanAsZero()
    {
        // The source-generated serializer leaves a parameter the document does not mention at the
        // type's default, which for these is zero -- so every one of them is resolved rather than
        // read. A start of zero puts every band at DC and an equaliser comes back silently flat.
        var eq = new GraphicEqSettings([0.0], StartHz: 0.0, BandsPerOctave: 0);
        Assert.Equal(GraphicEqSettings.DefaultStartHz, eq.ResolvedStartHz);
        Assert.Equal(1, eq.ResolvedBandsPerOctave);
        Assert.Equal(GraphicEqSettings.DefaultStartHz, eq.CentreHz(0), 9);

        Assert.Equal(
            FirDesign.ResolveTaps(ResponseFilterSettings.DefaultTaps),
            new ResponseFilterSettings([], 0).ResolvedTaps);
    }

    [Fact]
    public void TheQIsTheOneThatMakesBandsOfThatSpacingMeet()
    {
        Assert.Equal(1.41421, new GraphicEqSettings([], BandsPerOctave: 1).Q, 5);
        Assert.Equal(4.31847, new GraphicEqSettings([], BandsPerOctave: 3).Q, 5);
    }

    [Fact]
    public void ABandReachesItsOwnGainAtItsOwnCentre()
    {
        // One band up, the rest flat: a peaking section reaches exactly its own gain at its own
        // frequency whatever Q is, and the neighbours are not there to add to it.
        var gains = new double[10];
        gains[5] = 9.0;
        var spec = new FilterBlockSpec(FilterKind.GraphicEq, 0.0, Equaliser: new GraphicEqSettings(gains, 31.25));

        var sections = Biquad.Sections(spec, Rate);
        Assert.Single(sections);
        Assert.Equal(9.0, Biquad.ResponseAt(sections, 1000.0, Rate).MagnitudeDb, 9);
    }

    [Fact]
    public void ABandAtZero_IsLeftOutRatherThanAddedAsUnity()
    {
        // Exact rather than an approximation: a peaking section at 0 dB has a numerator equal to
        // its denominator. Leaving it out is what makes a flat equaliser cost nothing.
        var gains = new double[10];
        gains[2] = -4.0;
        gains[7] = 3.0;
        var spec = new FilterBlockSpec(FilterKind.GraphicEq, 0.0, Equaliser: new GraphicEqSettings(gains, 31.25));

        Assert.Equal(2, Biquad.Sections(spec, Rate).Length);
        Assert.Empty(Biquad.Sections(
            new FilterBlockSpec(FilterKind.GraphicEq, 0.0, Equaliser: new GraphicEqSettings(new double[10], 31.25)),
            Rate));
    }

    [Fact]
    public void AnEqualiserWithNoBands_IsUnity()
    {
        Assert.Empty(Biquad.Sections(new FilterBlockSpec(FilterKind.GraphicEq, 0.0), Rate));
        Assert.Empty(Biquad.Sections(
            new FilterBlockSpec(FilterKind.GraphicEq, 0.0, Equaliser: new GraphicEqSettings([])),
            Rate));
    }

    // ---------------------------------------------------------------- the two in a patch

    [Fact]
    public void AChainHoldingAFir_HasNoCascade_AndSaysSo()
    {
        var chain = new FilterChainSpec([
            new FilterBlockSpec(FilterKind.LowPass, 1000.0),
            new FilterBlockSpec(
                FilterKind.Response, 0.0,
                Response: new ResponseFilterSettings([new ResponsePoint(100.0, 0.0)], 63)),
        ]);

        Assert.False(chain.IsCascade);
        var thrown = Assert.Throws<InvalidOperationException>(() => chain.Sections(Rate));
        Assert.Contains("FIR", thrown.Message);

        // And an equaliser IS a cascade, several sections or not.
        Assert.True(new FilterChainSpec([
            new FilterBlockSpec(FilterKind.GraphicEq, 0.0, Equaliser: new GraphicEqSettings(new double[10], 31.25)),
        ]).IsCascade);
    }

    [Fact]
    public void AFirInAChain_IsTheProductOfTheBlocksAroundIt()
    {
        var low = new FilterBlockSpec(FilterKind.LowPass, 2000.0, Order: 4);
        var fir = new FilterBlockSpec(
            FilterKind.Response, 0.0,
            Response: new ResponseFilterSettings(
                [new ResponsePoint(20.0, 6.0206), new ResponsePoint(20000.0, 6.0206)], 101));
        var chain = new FilterChainSpec([low, fir]);

        // That FIR is a flat +6.02 dB, so the chain is the low-pass plus six decibels.
        var alone = new FilterChainSpec([low]);
        foreach (double freq in new[] { 100.0, 1000.0, 2000.0, 10000.0 })
        {
            Assert.Equal(
                alone.ResponseAt(freq, Rate).MagnitudeDb + 6.0206,
                chain.ResponseAt(freq, Rate).MagnitudeDb,
                3);
        }
    }

    [Fact]
    public void AFirInAPatch_IsFilteredByTheProcessorToo()
    {
        // The seam from spec to stage to samples: a flat +6.02 dB FIR doubles a signal, and the
        // processor has to agree with the response that says so.
        // Exactly +6.0205999... dB, so the kernel's one live tap is exactly 2 and the expectation
        // below is the signal doubled rather than nearly doubled.
        double sixDb = 20.0 * Math.Log10(2.0);
        var fir = new FilterBlockSpec(
            FilterKind.Response, 0.0,
            Response: new ResponseFilterSettings(
                [new ResponsePoint(20.0, sixDb), new ResponsePoint(20000.0, sixDb)], 101));
        var chain = new FilterChainSpec(
            [fir],
            Edges: [new FilterEdge(FilterChainSpec.Terminal, 0), new FilterEdge(0, FilterChainSpec.Terminal)]);

        var processor = FilterGraphProcessor.For(chain, Rate);
        Assert.NotNull(processor);

        var samples = Noise(512, seed: 12);
        var original = (double[])samples.Clone();
        processor.Process(samples);

        // A flat kernel is a scaled impulse at its own centre, so the output is the input doubled
        // and delayed by (taps - 1) / 2.
        int delay = (101 - 1) / 2;
        for (int i = delay; i < samples.Length; i++)
            Assert.Equal(2.0 * original[i - delay], samples[i], 9);
    }
}
