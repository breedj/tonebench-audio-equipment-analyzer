using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The kernel loader: one channel of a file as a filter, resampled, truncated and normalised.
///
/// <para>Every expectation is against the response the kernel was <b>built</b> to have rather than
/// against a previous run — a one-tap kernel is a gain, a two-tap comb has nulls where arithmetic
/// says, and a normalised kernel's loudest frequency is 0 dB by definition. The cases that matter
/// most are the three where this type differs from <c>ArbitraryWaveformLoader</c> on purpose: it
/// resamples a record rather than a loop, it normalises by response rather than by rms, and it
/// truncates where that one refuses.</para>
/// </summary>
public class ImpulseKernelLoaderTests
{
    private static WaveFileContents Mono(double[] samples, int sampleRateHz) =>
        new([.. samples.Select(v => (float)v)], sampleRateHz, 1, 32, IsFloat: true);

    private static WaveFileContents Stereo(double[] left, double[] right, int sampleRateHz)
    {
        var interleaved = new float[left.Length * 2];
        for (int i = 0; i < left.Length; i++)
        {
            interleaved[i * 2] = (float)left[i];
            interleaved[(i * 2) + 1] = (float)right[i];
        }

        return new WaveFileContents(interleaved, sampleRateHz, 2, 32, IsFloat: true);
    }

    /// <summary>|H(f)| in dB from the taps, which is the only thing about a kernel worth asserting.</summary>
    private static double MagnitudeDb(IReadOnlyList<double> taps, double freqHz, double rateHz)
    {
        var (re, im) = FirStage.TransferAt([.. taps], freqHz, rateHz);
        return 20.0 * Math.Log10(Math.Max(double.Hypot(re, im), 1e-300));
    }

    /// <summary>A decaying oscillation with a reflection behind it — a measured response's shape.</summary>
    private static double[] Measured(int taps, double rateHz, double toneHz = 900.0, double decayS = 0.0012)
    {
        var kernel = new double[taps];
        for (int n = 0; n < taps; n++)
        {
            double t = n / rateHz;
            kernel[n] = Math.Exp(-t / decayS) * Math.Sin(2.0 * Math.PI * toneHz * t);
        }

        kernel[Math.Min(taps - 1, (int)Math.Round(0.0011 * rateHz))] += 0.5;
        return kernel;
    }

    // ----------------------------------------------------------------- the kernel itself

    /// <summary>
    /// At the analyzer's own rate and inside the limit the taps are the file's samples, which is
    /// what makes every other case here a statement about one named step rather than about two.
    /// </summary>
    [Fact]
    public void AtTheSameRate_InsideTheLimit_TheTapsAreTheFile()
    {
        double[] samples = [0.5, -0.25, 0.125, 0.0, -0.0625];

        var kernel = ImpulseKernelLoader.Build(
            Mono(samples, 48000), ConvolutionChannel.Left, maxTaps: 64, normalise: false, 48000.0);

        Assert.False(kernel.Truncated);
        Assert.Equal(0, kernel.FadedTaps);
        Assert.Equal(0.0, kernel.NormalisationDb);
        Assert.Equal(samples.Length, kernel.Taps.Length);
        for (int i = 0; i < samples.Length; i++)
            Assert.Equal(samples[i], kernel.Taps[i], 6);
    }

    /// <summary>
    /// A single tap is a plain gain at every frequency, which is the simplest claim about a kernel
    /// that is not about its own numbers.
    /// </summary>
    [Fact]
    public void AOneTapKernel_IsAFlatGain()
    {
        var kernel = ImpulseKernelLoader.Build(
            Mono([0.5, 0.0], 48000), ConvolutionChannel.Left, maxTaps: 64, normalise: false, 48000.0);

        foreach (double f in new[] { 20.0, 1000.0, 15000.0 })
            Assert.Equal(-6.0206, MagnitudeDb(kernel.Taps, f, 48000.0), 3);
    }

    /// <summary>
    /// Two taps one sample apart are a comb, whose nulls are at odd multiples of half the rate over
    /// twice the spacing — so the response is checked against the formula rather than against a
    /// recorded figure.
    /// </summary>
    [Fact]
    public void ATwoTapCombHasItsNullsWhereTheArithmeticSaysItDoes()
    {
        const double rate = 48000.0;
        var kernel = ImpulseKernelLoader.Build(
            Mono([0.5, 0.5], 48000), ConvolutionChannel.Left, maxTaps: 64, normalise: false, rate);

        // |H(f)| = |cos(pi f / fs)| for 0.5 + 0.5 z^-1: unity at DC, a null at Nyquist.
        Assert.Equal(0.0, MagnitudeDb(kernel.Taps, 0.0, rate), 6);
        Assert.Equal(-3.0103, MagnitudeDb(kernel.Taps, rate / 4.0, rate), 3);
        Assert.True(MagnitudeDb(kernel.Taps, rate / 2.0, rate) < -250.0);
    }

    // ----------------------------------------------------------------- normalising

    /// <summary>
    /// Normalising puts the <b>loudest frequency</b> at 0 dB, so the filter only ever takes away —
    /// which is the whole of what that switch promises.
    /// </summary>
    [Fact]
    public void Normalised_NoFrequencyIsAboveZeroDb_AndTheLoudestIsAtIt()
    {
        const double rate = 48000.0;
        var kernel = ImpulseKernelLoader.Build(
            Mono(Measured(256, rate), (int)rate),
            ConvolutionChannel.Left,
            maxTaps: 512,
            normalise: true,
            rate);

        double peak = double.NegativeInfinity;
        for (int i = 0; i <= 2000; i++)
            peak = Math.Max(peak, MagnitudeDb(kernel.Taps, i * rate / 2.0 / 2000.0, rate));

        // The bound is the SEARCH GRID's, not zero: the loader finds the maximum over the bins of a
        // transform four times the kernel's length, and a finer grid than that can land a little
        // above it. Measured here at 0.0011 dB, so "only ever takes away" is true to about a
        // hundredth of a decibel rather than exactly -- which is what the 4x oversampling buys and
        // why it is there. A bin-only search reads a few tenths high.
        Assert.True(peak <= 0.01, $"the loudest frequency reads {peak:0.####} dB");
        Assert.True(peak > -0.05, $"the loudest frequency reads {peak:0.####} dB, which is not 0");
    }

    /// <summary>
    /// What normalising cost is reported, and it is the gain that was taken out — so the same
    /// kernel read both ways differs by exactly that figure.
    /// </summary>
    [Fact]
    public void TheNormalisationItAppliedIsWhatItReports()
    {
        const double rate = 48000.0;
        double[] samples = Measured(192, rate);

        var plain = ImpulseKernelLoader.Build(
            Mono(samples, (int)rate), ConvolutionChannel.Left, 512, normalise: false, rate);
        var scaled = ImpulseKernelLoader.Build(
            Mono(samples, (int)rate), ConvolutionChannel.Left, 512, normalise: true, rate);

        Assert.NotEqual(0.0, scaled.NormalisationDb);
        for (double f = 50.0; f < rate / 2.0; f *= 1.7)
        {
            Assert.Equal(
                MagnitudeDb(plain.Taps, f, rate) + scaled.NormalisationDb,
                MagnitudeDb(scaled.Taps, f, rate),
                6);
        }
    }

    /// <summary>
    /// What normalising promises is "nothing above 0 dB <b>from 10 Hz up</b>", which is narrower
    /// than it first reads: a kernel may well be above unity below that, because the scaling never
    /// looked there.
    ///
    /// <para>Stated as both halves, because the interesting one is the limitation. A kernel with a
    /// standing offset in it reads <b>above</b> 0 dB at DC after normalising — proof that DC was not
    /// the scaling point — while every frequency the analyzer can see is at or under it.</para>
    ///
    /// <para><b>And this case is where a wrong claim was caught.</b> The loader was written on the
    /// reasoning that excluding the sub-audio band rescues such a response from being scaled down by
    /// its own offset. It does not: measured here, the 900 Hz resonance comes out <b>18 dB
    /// down</b> whatever the lower bound is, because the kernel's gain at 10 Hz is real rather than
    /// an artefact. The answer to an offset is to trim the file.</para>
    /// </summary>
    [Fact]
    public void Normalising_PromisesNothingAboveZeroDbFromTenHzUp_AndNothingBelowIt()
    {
        const double rate = 48000.0;

        // A long offset with a short response in front of it: 4096 taps of 0.25 sum to 1024, where
        // the resonance's own peak is about 30. An offset over a few hundred taps does not dominate
        // at all -- tried first, and it came out 0.28 dB above the band.
        double[] samples = new double[4096];
        double[] response = Measured(128, rate);
        Array.Copy(response, samples, response.Length);
        for (int i = 0; i < samples.Length; i++)
            samples[i] += 0.25;

        var kernel = ImpulseKernelLoader.Build(
            Mono(samples, (int)rate), ConvolutionChannel.Left, 8192, normalise: true, rate);

        // The promise: nothing over 0 dB from 10 Hz up. The bound is the search grid's own residue,
        // the same hundredth of a decibel the plain case measures.
        double worst = double.NegativeInfinity;
        for (int i = 0; i <= 4000; i++)
        {
            double f = 10.0 + (i * (rate / 2.0 - 10.0) / 4000.0);
            worst = Math.Max(worst, MagnitudeDb(kernel.Taps, f, rate));
        }

        Assert.True(worst <= 0.01, $"the loudest frequency from 10 Hz up reads {worst:0.####} dB");

        // And the limitation: DC was not looked at, so it is free to be above unity -- which it is,
        // by 13.5 dB here. A reader who wants the band at 0 dB has to trim the file.
        double dc = MagnitudeDb(kernel.Taps, 0.0, rate);
        Assert.True(dc > 1.0, $"DC reads {dc:0.##} dB, so this case does not show the limitation");
    }

    // ----------------------------------------------------------------- truncation

    /// <summary>
    /// Past the limit the kernel is cut and faded, and both are reported — where the stimulus
    /// loader refuses a file that is too long, because a stimulus cut short is a different
    /// stimulus and a response cut short is the same filter with less of its tail.
    /// </summary>
    [Fact]
    public void PastTheLimit_TheKernelIsCutAndFadedAndSaysSo()
    {
        const double rate = 48000.0;
        var kernel = ImpulseKernelLoader.Build(
            Mono(Measured(4096, rate), (int)rate),
            ConvolutionChannel.Left,
            maxTaps: 256,
            normalise: false,
            rate);

        Assert.True(kernel.Truncated);
        Assert.Equal(256, kernel.Taps.Length);
        Assert.Equal(256 / 16, kernel.FadedTaps);
        // The fade ends at zero, which is the whole point of it: a hard cut leaves a step whose own
        // spectrum is ripple across the band, and that ripple would be ours rather than the file's.
        Assert.Equal(0.0, kernel.Taps[^1], 12);
    }

    /// <summary>
    /// And the fade is what makes a truncated kernel's response smooth: cut with a step, the same
    /// response carries ripple that is the step's rather than the file's.
    ///
    /// <para>Asserted as a comparison between the two rather than as a tolerance, because a
    /// tolerance loose enough for the stepped version to pass would hide what the fade buys.</para>
    /// </summary>
    [Fact]
    public void TheFade_LeavesLessRippleThanAHardCutWouldHave()
    {
        const double rate = 48000.0;
        // A long, slowly decaying response, so the cut really lands on a large sample.
        double[] samples = Measured(8192, rate, toneHz: 300.0, decayS: 0.05);

        var faded = ImpulseKernelLoader.Build(
            Mono(samples, (int)rate), ConvolutionChannel.Left, 1024, normalise: false, rate);

        // The same kernel cut with a step, which is what this would be without the fade.
        var stepped = new double[1024];
        Array.Copy(samples, stepped, stepped.Length);

        double Ripple(IReadOnlyList<double> taps)
        {
            // The spread between neighbouring probes well above the resonance, where the response
            // should be smooth and a truncation step is the only thing that can roughen it.
            double worst = 0.0;
            double previous = MagnitudeDb(taps, 4000.0, rate);
            for (double f = 4100.0; f <= 12000.0; f += 100.0)
            {
                double here = MagnitudeDb(taps, f, rate);
                worst = Math.Max(worst, Math.Abs(here - previous));
                previous = here;
            }

            return worst;
        }

        double withFade = Ripple(faded.Taps);
        double withStep = Ripple(stepped);

        Assert.True(
            withFade < withStep / 2.0,
            $"the fade leaves {withFade:0.###} dB of ripple against the step's {withStep:0.###} dB");
    }

    // ----------------------------------------------------------------- resampling

    /// <summary>
    /// Resampled, the kernel's response at a given <b>frequency</b> is the same response — which is
    /// the only sense in which a resampled impulse response is the same filter.
    ///
    /// <para>Checked below the source's own Nyquist, where both kernels have something to say.
    /// Above it the lower-rate kernel has no information at all, so an agreement there would be a
    /// claim about the resampler's stopband rather than about the filter.</para>
    /// </summary>
    [Fact]
    public void Resampled_TheResponseAtAFrequencyIsTheSameResponse()
    {
        double[] samples = Measured(512, 48000.0);

        var at48 = ImpulseKernelLoader.Build(
            Mono(samples, 48000), ConvolutionChannel.Left, 4096, normalise: false, 48000.0);
        var at192 = ImpulseKernelLoader.Build(
            Mono(samples, 48000), ConvolutionChannel.Left, 4096, normalise: false, 192000.0);

        Assert.Equal(48000.0, at48.SourceRateHz);
        Assert.Equal(48000.0, at192.SourceRateHz);
        // Four times as many taps for the same stretch of response.
        Assert.InRange(at192.Taps.Length, at48.Taps.Length * 4 - 2, at48.Taps.Length * 4 + 2);

        for (double f = 100.0; f < 20000.0; f *= 1.6)
        {
            double low = MagnitudeDb(at48.Taps, f, 48000.0);
            double high = MagnitudeDb(at192.Taps, f, 192000.0);
            Assert.True(
                Math.Abs(low - high) < 0.25,
                $"at {f:0} Hz the two rates read {low:0.###} and {high:0.###} dB");
        }
    }

    /// <summary>
    /// A file longer than the limit is <b>not</b> resampled in full and then thrown away: what it
    /// hands back is the limit's worth, read from only as much of the source as those taps reach.
    /// </summary>
    [Fact]
    public void PastTheLimit_ResamplingStopsAtTheLimit()
    {
        var kernel = ImpulseKernelLoader.Build(
            Mono(Measured(48000, 48000.0), 48000),
            ConvolutionChannel.Left,
            maxTaps: 512,
            normalise: false,
            192000.0);

        Assert.Equal(512, kernel.Taps.Length);
        Assert.True(kernel.Truncated);
    }

    // ----------------------------------------------------------------- the channel

    [Fact]
    public void TheChannelAskedForIsTheChannelRead()
    {
        double[] left = [1.0, 0.0, 0.0];
        double[] right = [0.0, 0.5, 0.0];

        var l = ImpulseKernelLoader.Build(
            Stereo(left, right, 48000), ConvolutionChannel.Left, 64, false, 48000.0);
        var r = ImpulseKernelLoader.Build(
            Stereo(left, right, 48000), ConvolutionChannel.Right, 64, false, 48000.0);
        var mix = ImpulseKernelLoader.Build(
            Stereo(left, right, 48000), ConvolutionChannel.Mix, 64, false, 48000.0);

        Assert.Equal(1.0, l.Taps[0], 6);
        Assert.Equal(0.0, l.Taps[1], 6);
        Assert.Equal(0.0, r.Taps[0], 6);
        Assert.Equal(0.5, r.Taps[1], 6);
        Assert.Equal(0.5, mix.Taps[0], 6);
        Assert.Equal(0.25, mix.Taps[1], 6);
    }

    /// <summary>
    /// Right on a mono file falls back to the first channel rather than refusing, for the stimulus
    /// loader's own reason: a stereo setting left behind when the file was swapped must not stop the
    /// new one loading, and there is no second channel to be wrong about.
    /// </summary>
    [Fact]
    public void RightOnAMonoFile_ReadsTheOneChannelThereIs()
    {
        var kernel = ImpulseKernelLoader.Build(
            Mono([1.0, 0.25, 0.0], 48000), ConvolutionChannel.Right, 64, false, 48000.0);

        Assert.Equal(1.0, kernel.Taps[0], 6);
        Assert.Equal(0.25, kernel.Taps[1], 6);
    }

    // ----------------------------------------------------------------- what is reported

    /// <summary>
    /// Where the response actually starts is reported, because leading silence is deliberately not
    /// trimmed — it is part of what was measured, and it spends taps from the limit.
    /// </summary>
    [Fact]
    public void LeadingSilenceIsKept_AndWhereTheResponseStartsIsReported()
    {
        double[] samples = new double[64];
        samples[20] = 1.0;
        samples[21] = -0.5;

        var kernel = ImpulseKernelLoader.Build(
            Mono(samples, 48000), ConvolutionChannel.Left, 128, false, 48000.0);

        Assert.Equal(20, kernel.PeakTapIndex);
        Assert.Equal(0.0, kernel.Taps[0], 12);
        Assert.Equal(1.0, kernel.Taps[20], 6);
    }

    // ----------------------------------------------------------------- refusals

    [Fact]
    public void DigitalSilence_IsRefusedRatherThanFilteringEverythingAway()
    {
        var thrown = Assert.Throws<WaveFileException>(() => ImpulseKernelLoader.Build(
            Mono(new double[64], 48000), ConvolutionChannel.Left, 128, false, 48000.0));

        Assert.Contains("silence", thrown.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void AFileWithNoAudio_IsRefused() =>
        Assert.Throws<WaveFileException>(() => ImpulseKernelLoader.Build(
            Mono([0.5], 48000), ConvolutionChannel.Left, 128, false, 48000.0));

    [Fact]
    public void WithNoFileChosen_LoadSaysSo()
    {
        var thrown = Assert.Throws<WaveFileException>(
            () => ImpulseKernelLoader.Load(new ConvolutionSettings(), 48000.0));

        Assert.Contains("file", thrown.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void AMissingFile_IsNamedInTheRefusal()
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-no-such-{Guid.NewGuid():N}.wav");

        var thrown = Assert.Throws<WaveFileException>(() => ImpulseKernelLoader.Load(
            new ConvolutionSettings(path), 48000.0));

        Assert.Contains(path, thrown.Message);
    }

    // ----------------------------------------------------------------- the defaults

    /// <summary>
    /// The literal defaults on the record are the constants beside it — a positional parameter's
    /// default cannot name a constant declared in the record's own body, so the two are written
    /// twice and this is what keeps them one figure.
    /// </summary>
    [Fact]
    public void TheLiteralDefaultsAreTheConstantsBesideThem()
    {
        var settings = new ConvolutionSettings("x.wav");

        Assert.Equal(ConvolutionSettings.DefaultMaxTaps, settings.MaxTaps);
        Assert.Equal(ConvolutionChannel.Left, settings.Channel);
        Assert.True(settings.Normalise);
    }

    /// <summary>
    /// An unstated limit reads as the default rather than as zero — the source-generated
    /// serializer's own trap, which <c>GraphicEqSettings.ResolvedStartHz</c> carries the reasoning
    /// for. Zero would clamp to the shortest kernel offered, which is a filter nobody asked for.
    /// </summary>
    [Fact]
    public void AnUnstatedLimit_ReadsAsTheDefaultRatherThanAsZero()
    {
        Assert.Equal(
            ConvolutionSettings.DefaultMaxTaps,
            new ConvolutionSettings("x.wav", MaxTaps: 0).ResolvedMaxTaps);

        Assert.Equal(
            ConvolutionSettings.MaxTapsLimit,
            new ConvolutionSettings("x.wav", MaxTaps: 999999).ResolvedMaxTaps);

        Assert.Equal(
            ConvolutionSettings.MinTapsLimit,
            new ConvolutionSettings("x.wav", MaxTaps: 1).ResolvedMaxTaps);
    }
}
