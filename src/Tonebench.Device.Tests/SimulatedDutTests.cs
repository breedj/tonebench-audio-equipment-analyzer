using Tonebench.Device.Simulation;

namespace Tonebench.Device.Tests;

/// <summary>
/// The simulated DUT models, measured the only way that proves they are actually in the signal
/// path: by streaming from <see cref="SimulatedDevice"/> and reading the level that comes back.
///
/// <para>Every assertion is a <b>ratio against the same tone through a straight wire</b>, never an
/// absolute level. That isolates one section of one model — a peaking filter's own lift, a
/// high-pass's own roll-off, the reflection's own comb — from everything else in the chain, and it
/// is what keeps these tests from turning into a transcription of the coefficients.</para>
/// </summary>
public class SimulatedDutTests
{
    private const double SampleRateHz = 48_000.0;

    /// <summary>
    /// Streams a tone through the given model and returns its RMS. Only the second half of the
    /// capture is measured: a Q of 20 rings for tens of milliseconds, and a filter chain read from
    /// rest reports its transient rather than its response.
    /// </summary>
    private static async Task<double> ToneRmsAsync(
        SimulatedDutModel model, double freqHz, double seconds = 0.25, int channel = 0, double dbv = 0.0)
    {
        var samples = await ToneCaptureAsync(model, freqHz, dbv, seconds, channel);

        double sum = 0.0;
        int from = samples.Length / 2;
        for (int i = from; i < samples.Length; i++)
            sum += samples[i] * samples[i];

        return Math.Sqrt(sum / (samples.Length - from));
    }

    /// <summary>
    /// The amplitudes of the tone and its harmonics, index 0 = the fundamental, from a single-bin
    /// DFT over the second half of the capture. The half has to hold a whole number of periods, so
    /// <paramref name="freqHz"/> is a multiple of <c>2 / seconds</c>.
    /// </summary>
    private static async Task<double[]> HarmonicsAsync(
        SimulatedDutModel model, double freqHz, double peakV, int orders, double seconds = 1.0,
        int channel = 0, bool harmonics = false)
    {
        double dbv = 20.0 * Math.Log10(peakV / Math.Sqrt(2.0));
        var samples = await ToneCaptureAsync(model, freqHz, dbv, seconds, channel, harmonics);

        // Exactly half the requested capture, and the last of it: the stream hands out whole
        // 512-frame blocks, so the array runs a little past `seconds` and its midpoint is not on a
        // period boundary. A window that is not a whole number of periods leaks the fundamental
        // into every harmonic bin.
        int count = (int)Math.Round(seconds * SampleRateHz / 2.0);
        int from = samples.Length - count;
        var amplitudes = new double[orders];
        for (int k = 1; k <= orders; k++)
        {
            double w = 2.0 * Math.PI * freqHz * k / SampleRateHz;
            double re = 0.0, im = 0.0;
            for (int n = 0; n < count; n++)
            {
                re += samples[from + n] * Math.Cos(w * n);
                im -= samples[from + n] * Math.Sin(w * n);
            }

            amplitudes[k - 1] = 2.0 * Math.Sqrt((re * re) + (im * im)) / count;
        }

        return amplitudes;
    }

    private static double Dbc(double[] harmonics, int order) => 20.0 * Math.Log10(harmonics[order - 1] / harmonics[0]);

    /// <summary>Total harmonic distortion over every order captured, as a ratio.</summary>
    private static double Thd(double[] harmonics)
    {
        double sum = 0.0;
        for (int i = 1; i < harmonics.Length; i++)
            sum += harmonics[i] * harmonics[i];

        return Math.Sqrt(sum) / harmonics[0];
    }


    // ------------------------------------------------------------------ the slew-rate limiter ----

    /// <summary>
    /// Below its onset the limiter is <b>exactly</b> unity, which is the property that makes the
    /// model usable: every linear measurement run against it has to read the same as a straight
    /// wire until the slope budget is actually reached.
    ///
    /// <para>Not approximately unity, as the crossover and the triode are at low level — while the
    /// signal's own slope stays inside the budget the clamp never binds, so the output is the input
    /// sample for sample to within a rounding of the addition.</para>
    /// </summary>
    [Fact]
    public async Task SlewLimiter_BelowItsOnset_IsExactlyUnity()
    {
        const double PeakV = 1.0;
        const double GentleHz = 500.0;

        // A quarter of the way to the onset -- and a ROUND frequency, because the helper measures
        // half a second and a tone that is not a whole number of periods in it leaks the
        // fundamental into every harmonic bin. 1989.4 Hz / 4 reads 0.13 % THD that is not there.
        Assert.True(SimulatedDut.SlewOnsetHz(PeakV) > 3.0 * GentleHz);

        var gentle = await HarmonicsAsync(SimulatedDutModel.SlewRateLimited, GentleHz, PeakV, orders: 5);
        // 1e-7 rather than zero: the clamp never binds, but `last + (x - last)` is not bitwise `x`
        // for doubles, so what is left is the addition's own rounding -- measured at 6.6e-9, which
        // is -164 dB and some 140 dB below anything this model is read for.
        Assert.True(Thd(gentle) < 1e-7, $"THD a quarter of the way to the onset reads {Thd(gentle):E2}");

        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.SlewRateLimited, GentleHz, dbv: -3.0), 0.0005);
    }

    /// <summary>
    /// <b>The onset follows the amplitude, which is the whole of what a slew limit is.</b> What it
    /// bounds is the slope, <c>2πfA</c> for a sine — so the same frequency distorts at one level and
    /// not at another, and the same level distorts at one frequency and not at another. Nothing else
    /// in this simulator behaves that way: the triode and the clipper depend on the amplitude alone,
    /// the core on the frequency alone.
    ///
    /// <para>Asserted as the <i>crossing</i> rather than as a curve: at four times the onset for
    /// 1 V peak a quarter-volt tone is still perfectly clean, because its own onset is four times
    /// higher. One comparison, and it fails for a model that read either axis on its own.</para>
    /// </summary>
    [Fact]
    public async Task SlewLimiter_TheOnsetMovesWithTheAmplitude()
    {
        const double LoudV = 1.0;
        const double QuietV = 0.25;
        const double FreqHz = 4000.0;

        // Twice the loud tone's own onset, and half the quiet one's.
        Assert.True(SimulatedDut.SlewOnsetHz(LoudV) < FreqHz);

        var loud = await HarmonicsAsync(SimulatedDutModel.SlewRateLimited, FreqHz, LoudV, orders: 5);

        // The same frequency, a quarter of the amplitude: a quarter of the slope, half its own
        // onset away, and nothing to measure.
        var quiet = await HarmonicsAsync(SimulatedDutModel.SlewRateLimited, FreqHz, QuietV, orders: 5);

        Assert.True(Thd(loud) > 0.05, $"THD at twice the onset reads only {Thd(loud):P3}");
        Assert.True(Thd(quiet) < 1e-7, $"a quarter of the amplitude still reads {Thd(quiet):E2}");
        Assert.True(
            SimulatedDut.SlewOnsetHz(QuietV) > FreqHz,
            "the quiet tone's own onset should be above the frequency being tested");
    }

    /// <summary>
    /// And it is <b>odd-symmetric</b>: a symmetric clamp on a symmetric signal produces a symmetric
    /// waveform, so what comes back is odd harmonics and nothing else. A second harmonic here would
    /// mean the limiter had become asymmetric, which is a different fault in a different stage.
    /// </summary>
    [Fact]
    public async Task SlewLimiter_ProducesOddHarmonicsOnly()
    {
        var limited = await HarmonicsAsync(SimulatedDutModel.SlewRateLimited, 4000.0, peakV: 1.0, orders: 5);

        Assert.True(Dbc(limited, 3) > -40.0, $"H3 reads {Dbc(limited, 3):F1} dBc, which is nothing like a limited sine");
        Assert.True(Dbc(limited, 2) < -100.0, $"H2 at {Dbc(limited, 2):F1} dBc from a symmetric clamp");
    }

    /// <summary>
    /// It is the <b>mirror of the core-saturation model</b>, and the pair is why it was worth
    /// adding: on one THD-vs-frequency sweep at one drive, one of them falls away towards the top
    /// of the band and the other climbs, so a reader meets both shapes against the same axis.
    /// </summary>
    [Fact]
    public async Task SlewLimiter_RisesWithFrequencyWhereTheCoreFalls()
    {
        const double PeakV = 1.0;

        var slewLow = await HarmonicsAsync(SimulatedDutModel.SlewRateLimited, 50.0, PeakV, orders: 3);
        var slewHigh = await HarmonicsAsync(SimulatedDutModel.SlewRateLimited, 4000.0, PeakV, orders: 3);
        var coreLow = await HarmonicsAsync(SimulatedDutModel.TransformerCoreSaturation, 50.0, PeakV, orders: 3);
        var coreHigh = await HarmonicsAsync(SimulatedDutModel.TransformerCoreSaturation, 4000.0, PeakV, orders: 3);

        Assert.True(Thd(slewHigh) > 100.0 * Thd(slewLow), $"the limiter reads {Thd(slewHigh):P3} at 4 kHz against {Thd(slewLow):E2} at 50 Hz");
        Assert.True(Thd(coreLow) > 100.0 * Thd(coreHigh), "the core should fall with frequency");
    }

    /// <summary>
    /// Bounded by its own input, which every model in this family has to be: the output only ever
    /// moves <i>towards</i> a value the input has already reached, so no drive the generator can
    /// produce turns into something larger downstream.
    /// </summary>
    [Fact]
    public void SlewLimiter_IsBoundedByWhateverItIsGiven()
    {
        var dut = SimulatedDut.For(SimulatedDutModel.SlewRateLimited, SampleRateHz)!;

        // A square at the top of what the generator can do, which is the worst case there is: every
        // edge asks for an infinite slope.
        const double PeakV = 8.0;
        double worst = 0.0;
        for (int i = 0; i < 4096; i++)
            worst = Math.Max(worst, Math.Abs(dut.Process(i % 48 < 24 ? PeakV : -PeakV)));

        Assert.True(worst <= PeakV + 1e-12, $"the limiter reached {worst:F4} V from a {PeakV:F1} V input");

        // And it really does limit: a step takes the budget's own number of samples to arrive.
        var fresh = SimulatedDut.For(SimulatedDutModel.SlewRateLimited, SampleRateHz)!;
        double perSample = SimulatedDut.SlewRateVoltsPerMicrosecond * 1.0e6 / SampleRateHz;
        Assert.Equal(perSample, fresh.Process(PeakV), 9);
        Assert.Equal(2.0 * perSample, fresh.Process(PeakV), 9);
    }

    // ------------------------------------------------------------------------- the quantiser ----

    /// <summary>
    /// Every sample it produces is a multiple of one step, which is the definition and the thing
    /// every other claim here rests on.
    /// </summary>
    [Fact]
    public async Task Quantiser_EmitsNothingBetweenItsCodes()
    {
        var samples = await ToneCaptureAsync(
            SimulatedDutModel.QuantisedOutput, 1000.0, dbv: -10.0, seconds: 0.05, channel: 0);

        double step = SimulatedDut.QuantiserStepVolts;
        foreach (double v in samples)
        {
            double codes = v / step;
            Assert.Equal(Math.Round(codes), codes, 6);
        }
    }

    /// <summary>
    /// <b>The one model whose distortion improves as the level rises.</b> Quantisation error is
    /// bounded by half a step whatever the signal is doing, so it is a fixed quantity in volts —
    /// and a fixed quantity under a rising signal is a ratio that falls exactly as fast as the
    /// signal climbs. Measured as the error itself rather than as a harmonic sum, because that is
    /// what the claim is about: the error's RMS holds at <c>Δ/√12</c> across 40 dB of drive while
    /// the signal moves by 40.
    /// </summary>
    [Fact]
    public async Task Quantiser_ErrorHoldsAtOneStepOverRootTwelveWhateverTheLevel()
    {
        double step = SimulatedDut.QuantiserStepVolts;
        double expectedRms = step / Math.Sqrt(12.0);

        foreach (double dbv in new[] { -60.0, -50.0, -40.0, -30.0, -20.0, -10.0, -4.0 })
        {
            var quantised = await ToneCaptureAsync(
                SimulatedDutModel.QuantisedOutput, 1000.0, dbv, seconds: 0.2, channel: 0);
            var straight = await ToneCaptureAsync(
                SimulatedDutModel.StraightWire, 1000.0, dbv, seconds: 0.2, channel: 0);

            double sum = 0.0;
            int n = Math.Min(quantised.Length, straight.Length);
            for (int i = 0; i < n; i++)
            {
                double error = quantised[i] - straight[i];
                Assert.True(
                    Math.Abs(error) <= (step / 2.0) + 1e-12,
                    $"an error of {error:E3} V is more than half a step");
                sum += error * error;
            }

            double rms = Math.Sqrt(sum / n);
            // 2.5 dB rather than a tight bound, and the scatter is the point rather than slack:
            // measured across these seven levels it reads -0.11, +1.26, +0.20, -0.21, -1.94, +0.40
            // and +0.59 dB -- either way and not converging, because an UNDITHERED error is
            // deterministic rather than random. The statistical figure is what a dithered converter
            // would give; this one gives whatever that particular tone's samples happen to land on
            // between the codes, which is the same fact as the harmonics below.
            Assert.True(
                Math.Abs(20.0 * Math.Log10(rms / expectedRms)) < 2.5,
                $"at {dbv:F0} dBV the error RMS is {rms:E3} V against {expectedRms:E3} predicted");
        }
    }

    /// <summary>
    /// Undithered, which is what makes it worth having: the error is a deterministic function of
    /// the signal rather than noise, so on a coherent tone it lands as <b>harmonics</b>. At the
    /// bottom of the default amplitude sweep the tone spans a handful of codes and the comb is
    /// enormous; at the top it spans two thousand and there is little left to see.
    /// </summary>
    [Fact]
    public async Task Quantiser_DistortsFarMoreAtTheBottomOfASweepThanAtTheTop()
    {
        var quiet = await HarmonicsAsync(SimulatedDutModel.QuantisedOutput, 1000.0, peakV: 0.0014, orders: 9);
        var loud = await HarmonicsAsync(SimulatedDutModel.QuantisedOutput, 1000.0, peakV: 1.0, orders: 9);

        Assert.True(Thd(quiet) > 0.02, $"THD at the bottom of the sweep is only {Thd(quiet):P2}");
        Assert.True(Thd(quiet) > 50.0 * Thd(loud), $"quiet {Thd(quiet):P2} against loud {Thd(loud):P4}");
    }

    /// <summary>
    /// A tone smaller than half a step never reaches a code at all, so the output is <b>exactly
    /// zero</b> — the idle-channel behaviour every undithered converter has, and the reason dither
    /// exists. With the simulator's own noise off there is nothing to make it reappear.
    /// </summary>
    [Fact]
    public async Task Quantiser_BelowHalfAStep_IsSilent()
    {
        // A quarter of a step, peak: nothing to round to.
        double peakV = SimulatedDut.QuantiserStepVolts / 4.0;
        double dbv = 20.0 * Math.Log10(peakV / Math.Sqrt(2.0));

        var samples = await ToneCaptureAsync(
            SimulatedDutModel.QuantisedOutput, 1000.0, dbv, seconds: 0.05, channel: 0);

        foreach (double v in samples)
            Assert.Equal(0.0, v, 12);
    }

    /// <summary>
    /// It runs out of codes at the same ±1 V rail <see cref="SimulatedDutModel.SolidStateClipping"/>
    /// runs out of voltage at, so the two can be driven identically and compared — and so the model
    /// stays bounded like every other one here.
    /// </summary>
    [Fact]
    public async Task Quantiser_ClipsAtTheSameRailTheSolidStateModelDoes()
    {
        var samples = await ToneCaptureAsync(
            SimulatedDutModel.QuantisedOutput, 1000.0, dbv: 6.0, seconds: 0.05, channel: 0);

        double peak = 0.0;
        foreach (double v in samples)
            peak = Math.Max(peak, Math.Abs(v));

        Assert.Equal(SimulatedDut.QuantiserFullScaleVolts, peak, 6);
        Assert.Equal(SimulatedDut.ClipRailVolts, SimulatedDut.QuantiserFullScaleVolts, 12);
    }

    /// <summary>
    /// And at an ordinary measurement level it is unity gain, as every DUT model here has to be:
    /// rounding is unity on average, so the fundamental comes back where it went in.
    /// </summary>
    [Fact]
    public async Task Quantiser_IsUnityGainAtOrdinaryLevels()
    {
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.QuantisedOutput, 1000.0, dbv: -10.0), 0.02);
    }

    /// <summary>
    /// Both of the new models distort on their own, so both switch the synthesizer's additive
    /// harmonic stack off — the rule every nonlinear model follows, and the one a new one is most
    /// likely to be added without.
    /// </summary>
    [Theory]
    [InlineData(SimulatedDutModel.SlewRateLimited)]
    [InlineData(SimulatedDutModel.QuantisedOutput)]
    [InlineData(SimulatedDutModel.Compressor)]
    [InlineData(SimulatedDutModel.SampleAndHold)]
    public void TheNewNonlinearModels_SupplyTheirOwnDistortion(SimulatedDutModel model)
    {
        Assert.True(SimulatedDut.For(model, SampleRateHz)!.SuppliesOwnDistortion);
        Assert.Equal(0, model.MeasuredChannel());
    }

    /// <summary>
    /// <b>An undithered quantiser's distortion depends on how the tone sits against the sample
    /// rate, and 1 kHz at 48 kS/s is the worst case there is.</b> The error is a function of the
    /// signal rather than noise, so where the signal's own period is a whole number of samples the
    /// error repeats on that period too and every bit of it lands on the tone's own harmonics.
    /// 1000 Hz at 48 kS/s is exactly 48 samples; move the tone two hertz and the error no longer
    /// closes on itself, so it spreads and the harmonic reading falls.
    ///
    /// <para>Measured here: at 10 mV RMS, <b>0.717 % at 1000 Hz against 0.149 % at 1002</b>, and at
    /// 100 mV 0.050 % against 0.005 % — a factor of ten from two hertz. Worth pinning because it
    /// reads as a measurement fault and is not one, and because it is why the manual's own computed
    /// curve (which analyses a tone snapped to its record, 996.09 Hz) and a 1 kHz sweep on the app
    /// do not have to agree to the digit.</para>
    /// </summary>
    [Fact]
    public async Task Quantiser_DistortsMostWhereTheToneClosesOnTheSampleRate()
    {
        var locked = await HarmonicsAsync(SimulatedDutModel.QuantisedOutput, 1000.0, peakV: 0.01 * Math.Sqrt(2.0), orders: 9);
        var loose = await HarmonicsAsync(SimulatedDutModel.QuantisedOutput, 1002.0, peakV: 0.01 * Math.Sqrt(2.0), orders: 9);

        // 1000 Hz at 48 kS/s is a period of exactly 48 samples; 1002 Hz is not.
        Assert.Equal(48.0, SampleRateHz / 1000.0, 9);
        Assert.True(
            Thd(locked) > 3.0 * Thd(loose),
            $"locked {Thd(locked):P3} against loose {Thd(loose):P3}: the lock should pile the error onto the harmonics");

        // And it is the same error either way -- what moves is where it lands, not how big it is.
        Assert.True(Thd(locked) < 0.02, $"even locked, 10 mV through 12 bits reads {Thd(locked):P3}");
    }


    // ------------------------------------------------------------------------- the compressor ----

    /// <summary>
    /// Below its threshold the compressor is <b>exactly</b> unity, at every frequency — the
    /// property every linear measurement run against this model depends on, and the one a
    /// threshold stated in dBV has to earn. It is exact rather than near: the target gain is
    /// literally 1, the gain is already 1, and nothing moves.
    /// </summary>
    [Theory]
    [InlineData(50.0)]
    [InlineData(1000.0)]
    [InlineData(8000.0)]
    public async Task Compressor_BelowItsThreshold_IsExactlyUnity(double freqHz)
    {
        // 6 dB under, which is 0.05 V RMS against a 0.1 V threshold.
        double dbv = SimulatedDut.CompressorThresholdDbv - 6.0;

        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.Compressor, freqHz, dbv: dbv), 6);

        // Only the orders that fit under Nyquist: this helper reads bins at k*f with no guard of
        // its own, so an orders-5 reading of an 8 kHz tone at 48 kS/s measures H3 AT Nyquist and
        // folds H5 straight back onto the fundamental -- 100 % THD out of a stage doing nothing.
        int orders = (int)(SampleRateHz / 2.0 / freqHz);
        var h = await HarmonicsAsync(
            SimulatedDutModel.Compressor, freqHz, peakV: Math.Pow(10.0, dbv / 20.0) * Math.Sqrt(2.0), orders: orders);
        Assert.True(Thd(h) < 1.0e-6, $"{freqHz:F0} Hz under the threshold reads {Thd(h):P6}");
    }

    /// <summary>
    /// <b>The compression law, which is the whole reason this model is worth having: four decibels
    /// in for one out, exactly.</b> In dB the output is the input below the threshold and
    /// <c>T + (in − T)/ratio</c> above it, so a THD-vs-amplitude sweep's <i>gain</i> trace is flat
    /// to a knee at −20 dBV and then climbs at a quarter of a dB per dB. Nothing else in this
    /// simulator has a level-dependent gain to read at all.
    ///
    /// <para>The <b>slope</b> is exact for a reason worth knowing rather than measuring: the whole
    /// stage is homogeneous of degree <c>1/ratio</c> in the signal, since the detector is linear in
    /// it and the gain is a power of the detector. So the slope cannot drift with whatever the
    /// detector settles to — only the knee's position could, and a symmetric RMS detector settles
    /// at the true mean square, which is what puts the knee where the threshold says.</para>
    ///
    /// <para>Measured end to end, every level is within <b>0.02 dB</b> of the law, and the residual
    /// is the same at every level — it is the asymmetric gain smoother being pulled very slightly
    /// down by the ripple on its target, not an error in the law.</para>
    /// </summary>
    [Theory]
    [InlineData(-40.0, -40.0)]
    [InlineData(-26.0, -26.0)]
    [InlineData(-20.0, -20.0)]
    [InlineData(-14.0, -18.5)]
    [InlineData(-8.0, -17.0)]
    [InlineData(0.0, -15.0)]
    [InlineData(4.0, -14.0)]
    public async Task Compressor_FollowsItsOwnLaw_FourDecibelsInForOne(double inDbv, double expectedDbv)
    {
        // The law, written out rather than taken from the expectation: below the threshold the
        // input, above it the threshold plus a quarter of the excess.
        double law = inDbv <= SimulatedDut.CompressorThresholdDbv
            ? inDbv
            : SimulatedDut.CompressorThresholdDbv
                + ((inDbv - SimulatedDut.CompressorThresholdDbv) / SimulatedDut.CompressorRatio);
        Assert.Equal(expectedDbv, law, 6);

        // A whole second, measured over the second half: the gain smoother's release is 100 ms, so
        // a shorter capture reads the attack rather than the settled level.
        double gain = await GainDbAsync(SimulatedDutModel.Compressor, 1000.0, seconds: 1.0, dbv: inDbv);
        Assert.Equal(law - inDbv, gain, 1);
        Assert.True(
            Math.Abs((inDbv + gain) - law) < 0.05,
            $"{inDbv:F0} dBV in came out {inDbv + gain:F3} dBV against the law's {law:F2}");
    }

    /// <summary>
    /// <b>Its output depends on how long the signal has been there, and nothing else here does.</b>
    /// A tone arriving at 0 dBV passes its first cycles at full gain and is pulled down to the
    /// law's −15 dB over the attack time — which is why a compressor needs a time-domain
    /// measurement and not just a level sweep, and what the oscilloscope and the tone-burst
    /// stimulus are for.
    ///
    /// <para>Measured from the first sample of the stream, in 5 ms windows: about 0 dB at the
    /// start, roughly −5 dB one attack time in, and settled by ten of them. The figures are loose
    /// on purpose — what is being pinned is that the envelope falls monotonically on the attack's
    /// own scale, not a transcription of a one-pole.</para>
    /// </summary>
    [Fact]
    public async Task Compressor_TakesItsAttackTimeToPullTheGainDown()
    {
        var samples = await ToneCaptureAsync(
            SimulatedDutModel.Compressor, 1000.0, dbv: 0.0, seconds: 0.4, channel: 0);

        // 5 ms windows, which is half the attack time -- short enough to see it move, long enough
        // to hold five whole periods of the tone.
        int window = (int)(0.005 * SampleRateHz);
        double WindowDb(int index)
        {
            double sum = 0.0;
            for (int i = index * window; i < (index + 1) * window; i++)
                sum += samples[i] * samples[i];

            return 20.0 * Math.Log10(Math.Sqrt(sum / window));
        }

        double first = WindowDb(0);
        double oneAttack = WindowDb((int)(SimulatedDut.CompressorAttackMs / 5.0));
        double settled = WindowDb((samples.Length / window) - 1);

        Assert.True(first > -2.0, $"the first 5 ms should pass nearly ungained; read {first:F2} dBV");
        Assert.InRange(oneAttack, -8.0, -3.0);
        Assert.Equal(-15.0, settled, 1);

        // And monotonically, which is what makes it an envelope rather than a wobble.
        for (int i = 1; i < SimulatedDut.CompressorAttackMs / 5.0 * 4; i++)
            Assert.True(WindowDb(i) < WindowDb(i - 1) + 0.01, $"window {i} rose: {WindowDb(i):F3} after {WindowDb(i - 1):F3}");
    }

    /// <summary>
    /// <b>The one model in this simulator that makes the two intermodulation standards disagree,
    /// and the clearest demonstration of why there is more than one.</b> What the detector follows
    /// is the envelope, so a test whose two tones beat <i>slowly</i> modulates the gain and one
    /// whose tones beat quickly cannot: SMPTE's 60 Hz + 7 kHz has an envelope moving at 60 Hz,
    /// inside the detector's range, and the 7 kHz tone comes back amplitude-modulated at 60 Hz —
    /// which is precisely what SMPTE measures. CCIF's 19 + 20 kHz beat at 1 kHz, two decades above
    /// the detector, and nothing happens at all.
    ///
    /// <para>Measured at 0 dBV sine-equivalent: <b>0.095 % against 0.000 %</b>. A real compressor's
    /// own signature — they are notorious for exactly this — and it is also a reminder that an IMD
    /// figure is a property of the test as much as of the DUT.</para>
    /// </summary>
    [Fact]
    public async Task Compressor_ModulatesASlowBeatAndLeavesAFastOneAlone()
    {
        // The app's own sine-equivalent levels: a 4:1 SMPTE pair and an equal CCIF pair whose peak
        // matches a 1 Vrms sine's.
        var smpte = await ToneSetCaptureAsync(
            SimulatedDutModel.Compressor, [(60.0, -1.94), (7000.0, -13.98)], seconds: 1.0);
        var ccif = await ToneSetCaptureAsync(
            SimulatedDutModel.Compressor, [(19_000.0, -6.02), (20_000.0, -6.02)], seconds: 1.0);

        double Sidebands(double[] s, double carrierHz, double spacingHz)
        {
            double sum = 0.0;
            for (int k = 1; k <= 3; k++)
            {
                sum += Math.Pow(AmplitudeAt(s, carrierHz + (k * spacingHz)), 2.0);
                sum += Math.Pow(AmplitudeAt(s, carrierHz - (k * spacingHz)), 2.0);
            }

            return Math.Sqrt(sum);
        }

        double smpteImd = Sidebands(smpte, 7000.0, 60.0) / AmplitudeAt(smpte, 7000.0);
        double ccifImd = AmplitudeAt(ccif, 1000.0)
            / Math.Sqrt(Math.Pow(AmplitudeAt(ccif, 19_000.0), 2.0) + Math.Pow(AmplitudeAt(ccif, 20_000.0), 2.0));

        Assert.InRange(smpteImd, 0.0005, 0.005);
        Assert.True(
            ccifImd < smpteImd / 100.0,
            $"SMPTE read {smpteImd:P4} and CCIF {ccifImd:P4}: a 1 kHz beat is far above the detector and should do nothing");
    }

    /// <summary>
    /// Its distortion is envelope ripple getting through to the gain, so it <b>rises towards the
    /// bass at a flat 12 dB per octave</b> — two poles, the detector's and the gain smoother's,
    /// both of them a long way above their own corners at every frequency this is measured at.
    ///
    /// <para><b>That it is flat is what tells it from
    /// <see cref="SimulatedDutModel.TransformerCoreSaturation"/>, rather than the number.</b> The
    /// core's cubic reaches 18 dB per octave only asymptotically, because the flux integrator's
    /// corner is at 30 Hz and the bottom of the audio band is barely past it — measured, the core
    /// reads 9.6 dB per octave from 25 to 50 Hz, 14.4 from 50 to 100 and 17.8 from 200 to 400,
    /// where the compressor reads 12.2, 12.2 and 12.0. So <b>the two curves cross</b>: the
    /// compressor is the steeper of the two at the bottom of the band and the shallower at the top,
    /// which is a far better way to tell them apart on one screen than a slope figure quoted at one
    /// frequency.</para>
    ///
    /// <para>Third harmonic only, since the gain is modulated at twice the tone and symmetrically:
    /// 0.45 % at 25 Hz, 0.11 % at 50, 0.028 % at 100, essentially nothing by 1 kHz.</para>
    /// </summary>
    [Fact]
    public async Task Compressor_DistortsTowardsTheBass_AtAFlatTwelveDecibelsAnOctave()
    {
        const double PeakV = 1.414; // 0 dBV, i.e. 20 dB over the threshold.

        // Round frequencies an octave apart: the helper measures half the capture, and a tone that
        // is not a whole number of periods in it leaks the fundamental into every harmonic bin.
        double[] frequencies = [25.0, 50.0, 100.0, 200.0, 400.0];
        var compressor = new double[frequencies.Length];
        var core = new double[frequencies.Length];
        for (int i = 0; i < frequencies.Length; i++)
        {
            compressor[i] = Thd(await HarmonicsAsync(
                SimulatedDutModel.Compressor, frequencies[i], PeakV, orders: 5, seconds: 2.0));
            core[i] = Thd(await HarmonicsAsync(
                SimulatedDutModel.TransformerCoreSaturation, frequencies[i], PeakV, orders: 5, seconds: 2.0));
        }

        double SlopeDb(double[] thd, int i) => 20.0 * Math.Log10(thd[i] / thd[i + 1]);

        // Flat, at every one of the four octaves -- which is the claim.
        for (int i = 0; i < frequencies.Length - 1; i++)
            Assert.InRange(SlopeDb(compressor, i), 11.0, 13.5);

        // The core's steepens instead, from well under the compressor's to well over it.
        Assert.True(
            SlopeDb(core, 0) < SlopeDb(compressor, 0),
            $"at the bottom the core should be the shallower: {SlopeDb(core, 0):F1} against {SlopeDb(compressor, 0):F1} dB/octave");
        Assert.True(
            SlopeDb(core, 3) > SlopeDb(compressor, 3) + 3.0,
            $"by 200 Hz the core should be clearly steeper: {SlopeDb(core, 3):F1} against {SlopeDb(compressor, 3):F1} dB/octave");

        // Third harmonic only: a symmetric gain modulation at 2f puts sidebands at f and 3f.
        var low = await HarmonicsAsync(SimulatedDutModel.Compressor, 50.0, PeakV, orders: 5, seconds: 2.0);
        Assert.True(Dbc(low, 2) < -80.0, $"H2 should be absent; read {Dbc(low, 2):F1} dBc");
        Assert.True(Dbc(low, 3) > -65.0, $"H3 at 50 Hz read {Dbc(low, 3):F1} dBc");
    }

    /// <summary>
    /// A gain that only ever reduces, which is what bounds the model with no rail to clip against:
    /// the target is at or below unity by construction and the smoother starts at unity, so the
    /// output can never exceed its own input.
    /// </summary>
    [Fact]
    public async Task Compressor_IsBoundedByItsOwnInput()
    {
        // Twelve dB past the top of the generator's useful range.
        var samples = await ToneCaptureAsync(
            SimulatedDutModel.Compressor, 1000.0, dbv: 18.0, seconds: 0.5, channel: 0);

        double peak = 0.0;
        foreach (double s in samples)
            peak = Math.Max(peak, Math.Abs(s));

        Assert.True(peak <= Math.Pow(10.0, 18.0 / 20.0) * Math.Sqrt(2.0) * 1.0001, $"peaked at {peak:F4} V");
    }

    // ---------------------------------------------------------------------- the sample and hold ----

    /// <summary>
    /// <b>It is exactly linear, which is what separates it from every other stage here.</b> Double
    /// the input and the output doubles to the last bit — there is no curve anywhere in it. What it
    /// is not is time-<i>invariant</i>, and that alone is enough to give it no transfer function
    /// and to make it produce frequencies the input did not contain.
    ///
    /// <para>Worth pinning because it is the one claim about this model somebody would reasonably
    /// disbelieve, and because every other non-<c>None</c> shaper fails it.</para>
    /// </summary>
    [Fact]
    public async Task SampleAndHold_IsExactlyLinear_UnlikeEveryOtherShaper()
    {
        // Twenty decibels apart, i.e. exactly ten times the drive -- so exactly ten times the
        // output at every single sample, if the stage really is linear.
        static async Task<double> WorstDepartureAsync(SimulatedDutModel model)
        {
            var quiet = await ToneCaptureAsync(model, 1000.0, dbv: -26.02, seconds: 0.2, channel: 0);
            var loud = await ToneCaptureAsync(model, 1000.0, dbv: -6.02, seconds: 0.2, channel: 0);

            double worst = 0.0;
            for (int i = 0; i < Math.Min(quiet.Length, loud.Length); i++)
                worst = Math.Max(worst, Math.Abs(loud[i] - (10.0 * quiet[i])));

            return worst;
        }

        double held = await WorstDepartureAsync(SimulatedDutModel.SampleAndHold);
        double triode = await WorstDepartureAsync(SimulatedDutModel.TriodeSingleEnded);

        // The residue is the simulated converter's own float32 sample format -- 0.5 V at 2^-24 is
        // about 3e-8 -- and nothing else. It is not a tolerance for a curve: a curve is what the
        // second figure measures.
        Assert.True(held < 1.0e-6, $"worst departure from exact scaling: {held:E2} V");
        Assert.True(
            triode > 100.0 * held,
            $"the triode departed by {triode:E2} V against the hold's {held:E2}: without that contrast this bound proves nothing");
    }

    /// <summary>
    /// <b>It moves energy about without adding or removing any</b>, so the level reads right while
    /// the signal is wrecked. Holding a sample repeats values the signal really had: the held
    /// sequence's mean square is the tone's own, so the total RMS is <i>exactly</i> unchanged —
    /// while the fundamental is down by the hold's Dirichlet kernel and the difference has gone
    /// somewhere else entirely.
    ///
    /// <para>Which is also why an RMS or peak reading cannot detect this fault at all, and the
    /// spectrum is the only place it shows.</para>
    /// </summary>
    [Fact]
    public async Task SampleAndHold_MovesEnergyWithoutAddingAny()
    {
        // TailRms over a whole second's capture reads its last 24000 samples -- 24 whole periods of
        // the tone and exactly 4800 whole holds, so the window is aligned to both and the equality
        // is the arithmetic rather than an average over a ragged edge.
        double straight = TailRms(
            await ToneSetCaptureAsync(SimulatedDutModel.StraightWire, [(1000.0, 0.0)], seconds: 1.0), 1.0);
        double held = TailRms(
            await ToneSetCaptureAsync(SimulatedDutModel.SampleAndHold, [(1000.0, 0.0)], seconds: 1.0), 1.0);

        Assert.Equal(straight, held, 6);
    }

    /// <summary>
    /// The fundamental is attenuated by the hold's own <b>Dirichlet kernel</b>, which is the exact
    /// figure and not the familiar <c>sinc</c> approximation to it — −0.15 dB at 1 kHz for a
    /// 9.6 kHz hold, and −3.78 dB at the hold's own Nyquist.
    ///
    /// <para>Exact because the stage is linear and periodic in N: the component that comes back at
    /// the input's own frequency has as its coefficient the average of <c>e^(−jωr)</c> over the N
    /// samples each value is held for, and that average <i>is</i> the kernel.</para>
    /// </summary>
    [Theory]
    [InlineData(200.0)]
    [InlineData(1000.0)]
    [InlineData(2000.0)]
    [InlineData(4000.0)]
    public async Task SampleAndHold_AttenuatesTheToneByItsOwnDirichletKernel(double freqHz)
    {
        int factor = SimulatedDut.SampleHoldFactorAt(SampleRateHz);
        double predicted = 20.0 * Math.Log10(
            SimulatedDut.SampleHoldFundamentalGain(freqHz, SampleRateHz, factor));

        var h = await HarmonicsAsync(SimulatedDutModel.SampleAndHold, freqHz, peakV: 1.0, orders: 1, seconds: 1.0);
        var reference = await HarmonicsAsync(SimulatedDutModel.StraightWire, freqHz, peakV: 1.0, orders: 1, seconds: 1.0);
        double measured = 20.0 * Math.Log10(h[0] / reference[0]);

        Assert.Equal(predicted, measured, 2);
    }

    /// <summary>
    /// <b>At the hold's own Nyquist the answer depends on the tone's PHASE, and nothing else in
    /// this simulator behaves that way.</b> Which is the sharpest possible statement that a
    /// sample-and-hold has no frequency response at all: a stage with one would answer a tone the
    /// same way whenever it arrived.
    ///
    /// <para><b>And both ends of it are closed form, which is what makes this a measurement rather
    /// than an anecdote.</b> The kernel above is the component the <i>input's</i> own frequency
    /// comes back at, and it only tells the whole story <i>below</i> the hold's Nyquist. At exactly
    /// half the hold rate the first image lands <i>on the tone itself</i>, and because a real tone
    /// is two exponentials the two contributions are equal in size — so they either add or subtract
    /// in full, and which it is depends on the phase. On the <b>peaks</b> the output is exactly
    /// <c>2 × K</c>, i.e. <b>+2.24 dB — louder than it went in</b>; on the <b>zero crossings</b>
    /// every latched value is zero and the output is <b>silence</b>. Same stage, same tone, same
    /// rate; twice the signal or none of it.</para>
    ///
    /// <para>(On the peaks the output is a 50 %-duty square wave of the tone's own amplitude, and
    /// <c>2K</c> is that square's own discrete fundamental, <c>2/(N sin(π/2N))</c> = 1.2944. The
    /// continuous <c>4/π</c> = 1.2732 is the N → ∞ limit of it and reads 0.14 dB low at N = 5,
    /// which is worth knowing before that figure is reached for.)</para>
    ///
    /// <para>This is also why the figure here and the one a bench reads do not have to agree: the
    /// phase between the hold grid and the tone is whatever the run happens to arrange. Measured
    /// through the running app at 4800 Hz, the same model read <b>−7.96 dB</b>; the kernel alone
    /// predicts −3.92; this test arranges +2.24 and silence. All four are correct, which is the
    /// point.</para>
    /// </summary>
    [Fact]
    public async Task SampleAndHold_AtTheHoldsNyquist_DependsEntirelyOnThePhase()
    {
        double nyquistHz = SimulatedDut.SampleHoldRateHz / 2.0;
        Assert.Equal(4800.0, nyquistHz, 9);

        // The generator's tones are cosines, so phase 0 latches on alternate peaks and -pi/2
        // latches on the zero crossings. Two holds span one period here, so it never moves off
        // whichever pair of points it started on.
        var onThePeaks = await TonePhaseCaptureAsync(nyquistHz, 0.0);
        var onTheCrossings = await TonePhaseCaptureAsync(nyquistHz, -Math.PI / 2.0);

        // Twice the kernel, exactly: the image lands on the tone and adds to it in full.
        int factor = SimulatedDut.SampleHoldFactorAt(SampleRateHz);
        double doubled = 2.0 * SimulatedDut.SampleHoldFundamentalGain(nyquistHz, SampleRateHz, factor);
        double louderDb = 20.0 * Math.Log10(AmplitudeAt(onThePeaks, nyquistHz) / 1.0);
        Assert.Equal(20.0 * Math.Log10(doubled), louderDb, 3);
        Assert.InRange(louderDb, 2.0, 2.5);

        // Which is the discrete square wave's own fundamental, and NOT the continuous 4/pi that
        // somebody would reach for -- 1.2944 against 1.2732, i.e. 0.14 dB apart at N = 5.
        Assert.Equal(2.0 / (factor * Math.Sin(Math.PI / (2.0 * factor))), doubled, 9);
        Assert.True(
            Math.Abs(louderDb - (20.0 * Math.Log10(4.0 / Math.PI))) > 0.1,
            "the continuous 4/pi is the N -> infinity limit and is measurably not this");

        // And on the crossings, nothing whatsoever -- not quiet, zero.
        Assert.True(
            TailRms(onTheCrossings, 1.0) < 1.0e-6,
            $"latched on its zero crossings the output should be silence; read {TailRms(onTheCrossings, 1.0):E2} V rms");

        // The kernel on its own, which describes the whole band below here, predicts neither.
        double kernelDb = 20.0 * Math.Log10(
            SimulatedDut.SampleHoldFundamentalGain(nyquistHz, SampleRateHz, factor));
        Assert.InRange(kernelDb, -4.0, -3.5);
    }

    /// <summary>
    /// A one-tone capture of unit peak amplitude at an explicit phase — which only the
    /// sample-and-hold needs, and needs because it is the one model whose answer a phase can
    /// change. <see cref="GeneratorTone.PhaseRad"/> reaches the simulator's synthesizer, so this
    /// is the stimulus the device really plays rather than a signal built beside it.
    /// </summary>
    private static async Task<double[]> TonePhaseCaptureAsync(double freqHz, double phaseRad)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        double dbv = 20.0 * Math.Log10(1.0 / Math.Sqrt(2.0));
        var tone = new ChannelGeneratorConfig(
            Enabled: true, Tones: [new GeneratorTone(freqHz, dbv) { PhaseRad = phaseRad }]);
        await device.ConfigureGeneratorAsync(
            new GeneratorConfig(tone, tone) { SnapToBin = false }, CancellationToken.None);

        device.SignalProfile = device.SignalProfile with
        {
            Dut = SimulatedDutModel.SampleAndHold,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = false,
        };

        return await CaptureAsync(device, 1.0, 0);
    }

    /// <summary>
    /// <b>Its energy lands off the harmonic grid, so THD and THD+N disagree completely — and that
    /// disagreement is the measurement.</b> Measured at 1 kHz through a 9.6 kHz hold: the harmonic
    /// bins hold <b>nothing</b> while <b>18.7 %</b> of the output is not the tone. No other model
    /// in this simulator can separate those two readings, and nothing else explains as plainly
    /// what the difference between them is.
    ///
    /// <para>The images are at <c>|k·9600 ± 1000|</c> — 8.6 and 10.6 kHz first — which are not
    /// multiples of 1 kHz, so a distortion analyser looking at harmonics sees a clean tone.</para>
    /// </summary>
    [Fact]
    public async Task SampleAndHold_PutsItsEnergyOffTheHarmonicGrid()
    {
        var samples = await ToneSetCaptureAsync(SimulatedDutModel.SampleAndHold, [(1000.0, 0.0)], seconds: 1.0);

        double fundamental = AmplitudeAt(samples, 1000.0);
        double harmonics = 0.0;
        for (int k = 2; k * 1000.0 < SampleRateHz / 2.0; k++)
            harmonics += Math.Pow(AmplitudeAt(samples, k * 1000.0), 2.0);

        double thd = Math.Sqrt(harmonics) / fundamental;

        // Everything that is not the tone, from the total power: total RMS is unchanged, so this
        // is sqrt(1 - D^2)/D for the kernel's D.
        double total = TailRms(samples, 1.0);
        double nonTone = Math.Sqrt(Math.Max(0.0, (total * total) - (fundamental * fundamental / 2.0)))
            / (fundamental / Math.Sqrt(2.0));

        Assert.True(thd < 0.0005, $"the harmonic bins should be empty; THD read {thd:P4}");
        Assert.InRange(nonTone, 0.17, 0.21);

        // The two images a reader would look for first, each a long way clear of nothing.
        foreach (double imageHz in new[] { 8600.0, 10_600.0 })
        {
            double dbc = 20.0 * Math.Log10(AmplitudeAt(samples, imageHz) / fundamental);
            Assert.InRange(dbc, -30.0, -10.0);
        }
    }

    /// <summary>
    /// <b>Whether it reads as harmonics or as junk depends on the tone</b> — the same class of fact
    /// as the quantiser's lock against the sample rate, one step along. Where the tone
    /// <i>divides</i> the hold rate the images land on that tone's own harmonics after all, so the
    /// identical error moves onto the bins a THD reading looks at: 1200 Hz is 9600/8, and reads
    /// <b>22.6 % THD</b> where 1000 Hz reads nothing.
    ///
    /// <para>Which is why the hold rate is 9.6 kHz. It has to divide 48, 96 and 192 kHz exactly and
    /// <i>not</i> divide the round frequencies anybody types, or the model's whole point —
    /// inharmonic content, which nothing else here produces — is invisible at the default
    /// tone.</para>
    /// </summary>
    [Fact]
    public async Task SampleAndHold_WhereTheToneDividesTheHoldRate_ItIsAllHarmonicsAfterAll()
    {
        // 1200 Hz divides 9600 exactly; 1000 Hz does not, which is the whole choice of hold rate.
        Assert.Equal(8.0, SimulatedDut.SampleHoldRateHz / 1200.0, 9);
        Assert.NotEqual(9.6, Math.Round(SimulatedDut.SampleHoldRateHz / 1000.0));

        var locked = await HarmonicsAsync(SimulatedDutModel.SampleAndHold, 1200.0, peakV: 1.0, orders: 18, seconds: 1.0);
        var loose = await HarmonicsAsync(SimulatedDutModel.SampleAndHold, 1000.0, peakV: 1.0, orders: 18, seconds: 1.0);

        Assert.InRange(Thd(locked), 0.20, 0.25);
        Assert.True(
            Thd(loose) < Thd(locked) / 100.0,
            $"locked read {Thd(locked):P2} and unlocked {Thd(loose):P4}: the lock should pile every image onto the harmonics");
    }

    /// <summary>
    /// It holds at the same <b>rate</b> on every bench, not for the same number of samples — the
    /// rule <see cref="SimulatedDut.SlewRateVoltsPerMicrosecond"/> follows, and the one a hold
    /// expressed as a count would break: six samples is an 8 kHz hold at 48 kS/s and a 32 kHz hold
    /// at 192.
    /// </summary>
    [Theory]
    [InlineData(48_000.0, 5)]
    [InlineData(96_000.0, 10)]
    [InlineData(192_000.0, 20)]
    public void SampleAndHold_HoldsAtTheSameRateOnEveryBench(double sampleRateHz, int expectedFactor)
    {
        Assert.Equal(expectedFactor, SimulatedDut.SampleHoldFactorAt(sampleRateHz));
        Assert.Equal(SimulatedDut.SampleHoldRateHz, SimulatedDut.RealisedSampleHoldRateHz(sampleRateHz), 9);
    }

    /// <summary>
    /// A rate at or below the hold's own leaves it a no-op rather than something undefined, and a
    /// rate the hold rate does not divide is rounded — a sound card at 44.1 kHz holds five samples,
    /// i.e. 8.82 kHz, which the model says rather than pretending otherwise.
    /// </summary>
    [Fact]
    public void SampleAndHold_AtAnAwkwardRate_RoundsAndSaysSo()
    {
        Assert.Equal(5, SimulatedDut.SampleHoldFactorAt(44_100.0));
        Assert.Equal(8820.0, SimulatedDut.RealisedSampleHoldRateHz(44_100.0), 6);

        Assert.Equal(1, SimulatedDut.SampleHoldFactorAt(8000.0));
        Assert.Equal(1.0, SimulatedDut.SampleHoldFundamentalGain(1000.0, 8000.0, 1), 9);
    }

    /// <summary>Samples from a capture with several tones at once — what the two IMD standards need.</summary>
    private static async Task<double[]> ToneSetCaptureAsync(
        SimulatedDutModel model, (double Hz, double Dbv)[] tones, double seconds, int channel = 0)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        var config = new ChannelGeneratorConfig(
            Enabled: true, Tones: [.. tones.Select(t => new GeneratorTone(t.Hz, t.Dbv))]);
        await device.ConfigureGeneratorAsync(
            new GeneratorConfig(config, config) { SnapToBin = false }, CancellationToken.None);

        device.SignalProfile = device.SignalProfile with
        {
            Dut = model,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = false,
        };

        return await CaptureAsync(device, seconds, channel);
    }

    /// <summary>
    /// One frequency's amplitude from the settled second half of a capture, by single-bin DFT —
    /// the same reading <see cref="HarmonicsAsync"/> takes, for a frequency that is not a harmonic
    /// of anything. Every frequency used here is a multiple of 2 Hz, so the half-second window
    /// holds a whole number of periods of it and nothing leaks.
    /// </summary>
    private static double AmplitudeAt(double[] samples, double freqHz, double seconds = 1.0)
    {
        int count = (int)Math.Round(seconds * SampleRateHz / 2.0);
        int from = samples.Length - count;
        double w = 2.0 * Math.PI * freqHz / SampleRateHz;
        double re = 0.0, im = 0.0;
        for (int n = 0; n < count; n++)
        {
            re += samples[from + n] * Math.Cos(w * n);
            im -= samples[from + n] * Math.Sin(w * n);
        }

        return 2.0 * Math.Sqrt((re * re) + (im * im)) / count;
    }

    /// <summary>The RMS of the same window <see cref="AmplitudeAt"/> reads, so the two are of one stretch of signal.</summary>
    private static double TailRms(double[] samples, double seconds)
    {
        int count = (int)Math.Round(seconds * SampleRateHz / 2.0);
        int from = samples.Length - count;
        double sum = 0.0;
        for (int n = 0; n < count; n++)
            sum += samples[from + n] * samples[from + n];

        return Math.Sqrt(sum / count);
    }

    private static async Task<double[]> ToneCaptureAsync(
        SimulatedDutModel model, double freqHz, double dbv, double seconds, int channel, bool harmonics = false)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        var tone = new ChannelGeneratorConfig(Enabled: true, Tones: [new GeneratorTone(freqHz, dbv)]);
        await device.ConfigureGeneratorAsync(new GeneratorConfig(tone, tone) { SnapToBin = false }, CancellationToken.None);

        // After the generator config, which rewrites GeneratorLeft/Right on the profile.
        device.SignalProfile = device.SignalProfile with
        {
            Dut = model,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = harmonics,
        };

        return await CaptureAsync(device, seconds, channel);
    }

    private static async Task<double[]> CaptureAsync(SimulatedDevice device, double seconds, int channel)
    {
        var config = new AcquisitionConfig(SampleRateHz, ChannelCount: 2, BlockFrameCount: 512);
        int wanted = (int)(seconds * SampleRateHz);
        var samples = new List<double>(wanted);

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        await foreach (var block in device.StreamAsync(config, cts.Token))
        {
            for (int frame = 0; frame * config.ChannelCount < block.SampleCount; frame++)
                samples.Add(block.Samples[(frame * config.ChannelCount) + channel]);

            block.Dispose();
            if (samples.Count >= wanted)
                break;
        }

        return [.. samples];
    }

    /// <summary>Raw samples from a run with the generator <b>off</b> — what the DUT produces unprompted.</summary>
    private static async Task<double[]> SilentCaptureAsync(SimulatedDutModel model, double seconds, int channel = 0)
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        device.SignalProfile = device.SignalProfile with
        {
            Dut = model,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = false,
        };

        return await CaptureAsync(device, seconds, channel);
    }

    private static async Task<double> GainDbAsync(
        SimulatedDutModel model, double freqHz, double seconds = 0.25, int channel = 0, double dbv = 0.0)
    {
        double reference = await ToneRmsAsync(SimulatedDutModel.StraightWire, freqHz, seconds, channel, dbv);
        double measured = await ToneRmsAsync(model, freqHz, seconds, channel, dbv);
        return 20.0 * Math.Log10(measured / reference);
    }

    /// <summary>
    /// The default has to stay a bit-for-bit no-op. Everything else in the app was built and tested
    /// against a simulator with no DUT in it, so a straight wire that was not quite straight would
    /// show up as a hundred small unexplained changes rather than as one.
    /// </summary>
    [Fact]
    public async Task StraightWire_ChangesNothing()
    {
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.StraightWire, 1000.0), 6);
    }

    /// <summary>
    /// The two resonances, and the thing that catches anyone reading the model's coefficients and
    /// expecting to find them: <b>the reflection combs the response everywhere</b>, so no single
    /// frequency reads its own section's gain on its own.
    ///
    /// <para>230 Hz: +4.0 dB of cabinet panel, +0.95 dB of comb (3 ms is 0.69 of a period there) =
    /// +4.95. 4200 Hz: +6.0 of cone breakup plus the comb again = +7.6. 2000 Hz has no resonance at
    /// all and still reads -2.9, because 3 ms is exactly six periods of it and an inverted echo
    /// 12 dB down subtracts 2.5 dB — with the 900 Hz dip's skirt supplying the rest.</para>
    /// </summary>
    [Fact]
    public async Task Loudspeaker_LiftsItsResonances_OverTheReflectionsComb()
    {
        Assert.Equal(4.99, await GainDbAsync(SimulatedDutModel.Loudspeaker, 230.0), 0.3);
        Assert.Equal(7.62, await GainDbAsync(SimulatedDutModel.Loudspeaker, 4200.0), 0.3);
        Assert.Equal(-2.89, await GainDbAsync(SimulatedDutModel.Loudspeaker, 2000.0), 0.3);
    }

    /// <summary>And the box alignment below it: a second-order roll-off at 45 Hz.</summary>
    [Fact]
    public async Task Loudspeaker_RollsOffBelowItsAlignment()
    {
        double gainDb = await GainDbAsync(SimulatedDutModel.Loudspeaker, 20.0, seconds: 0.5);
        Assert.InRange(gainDb, -30.0, -8.0);
    }

    /// <summary>
    /// The reflection, measured as the comb it makes rather than as an echo in the waveform: a copy
    /// 3 ms late and inverted adds at 1500 Hz (four and a half periods of delay) and subtracts at
    /// 1666.7 Hz (five), which is 4.4 dB between two frequencies a tenth of an octave apart. No
    /// filter in the chain can do that, so this is the delay line and nothing else.
    ///
    /// <para>The tube amplifier has no reflection and is the control: across the same two
    /// frequencies it is flat.</para>
    /// </summary>
    [Fact]
    public async Task Loudspeaker_CombsTheResponseWhereItsReflectionSays()
    {
        double peakDb = await GainDbAsync(SimulatedDutModel.Loudspeaker, 1500.0);
        double nullDb = await GainDbAsync(SimulatedDutModel.Loudspeaker, 1666.667);
        Assert.Equal(4.44, peakDb - nullDb, 1.0);

        double controlPeak = await GainDbAsync(SimulatedDutModel.TubeAmplifier, 1500.0);
        double controlNull = await GainDbAsync(SimulatedDutModel.TubeAmplifier, 1666.667);
        Assert.Equal(0.0, controlPeak - controlNull, 0.3);
    }

    /// <summary>The output transformer's low end. Its high end lives above 24 kHz and needs a 96 kHz span to see.</summary>
    [Fact]
    public async Task TubeAmplifier_RollsOffBelowItsTransformer()
    {
        Assert.True(await GainDbAsync(SimulatedDutModel.TubeAmplifier, 10.0, seconds: 0.6) < -3.0);
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.TubeAmplifier, 1000.0), 0.5);
    }

    /// <summary>
    /// The band-pass is the model that exists to be checked rather than looked at, so its own shape
    /// has to be exact: unity at the centre, and <b>-3 dB at the two half-power frequencies</b>,
    /// which for a Q of 20 sit at 1000 x (1 +/- 1/40) = 975 and 1025 Hz.
    ///
    /// <para>That is the assertion that matters, because Q is what fixes the ring: a second-order
    /// resonance loses 27.29/Q dB per period of its own centre frequency, so pinning the bandwidth
    /// pins the decay rate the two surfaces must draw without needing to run either of them here.</para>
    /// </summary>
    [Fact]
    public async Task BandpassFilter_HasTheBandwidthItsQPromises()
    {
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.BandpassFilter, 1000.0), 0.15);
        Assert.Equal(-3.0, await GainDbAsync(SimulatedDutModel.BandpassFilter, 975.0), 0.3);
        Assert.Equal(-3.0, await GainDbAsync(SimulatedDutModel.BandpassFilter, 1025.0), 0.3);
    }

    /// <summary>
    /// And nothing else in the path: an octave either side a lone second-order band-pass is down by
    /// <c>20 log10(Q |f/f0 - f0/f|)</c>, which is 29.5 dB at both 500 Hz and 2 kHz. A model that had
    /// picked up a second section, a roll-off or a reflection would not be symmetric about its
    /// centre like this, and would stop being the thing you can check an analysis against.
    /// </summary>
    [Fact]
    public async Task BandpassFilter_IsSymmetricAndAloneInThePath()
    {
        double below = await GainDbAsync(SimulatedDutModel.BandpassFilter, 500.0);
        double above = await GainDbAsync(SimulatedDutModel.BandpassFilter, 2000.0);

        Assert.Equal(-29.5, below, 0.5);
        Assert.Equal(below, above, 0.3);
    }

    /// <summary>
    /// The marginally stable amplifier, measured where it matters: the resonance is <b>narrow</b>,
    /// and narrow is what "about to oscillate" means. At Q 500 the half-power points sit 1 Hz either
    /// side of 1 kHz, so 1010 Hz — ten bandwidths away — is already back to flat.
    ///
    /// <para>Q is also what sets the ring, at 27.29/Q = 0.055 dB per period, so pinning the shape
    /// pins the decay the surfaces will draw. Every capture here is long: a resonance that takes a
    /// third of a second to die also takes that long to reach steady state, and a shorter one would
    /// measure the transient rather than the response.</para>
    /// </summary>
    [Fact]
    public async Task MarginallyStable_IsTallAndVeryNarrow()
    {
        Assert.Equal(12.0, await GainDbAsync(SimulatedDutModel.MarginallyStable, 1000.0, seconds: 3.0), 0.5);
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.MarginallyStable, 1010.0, seconds: 0.5), 0.5);
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.MarginallyStable, 500.0, seconds: 0.5), 0.3);
    }

    /// <summary>
    /// The oscillator's whole point: with the generator off and no noise, a straight wire is silent
    /// and this is not. Nothing else in the simulator produces an output its input had no part in.
    /// </summary>
    [Fact]
    public async Task Oscillating_SingsWithNoInputAtAll()
    {
        var quiet = await SilentCaptureAsync(SimulatedDutModel.StraightWire, 1.5);
        Assert.All(quiet, v => Assert.Equal(0.0, v, 12));

        var singing = await SilentCaptureAsync(SimulatedDutModel.Oscillating, 1.5);
        var settled = singing[(singing.Length / 2)..];
        double rms = Math.Sqrt(settled.Sum(v => v * v) / settled.Length);

        // A limit cycle against a 0.5 V rail: somewhere between a sine at the rail (0.354) and a
        // square at it (0.5).
        Assert.InRange(rms, 0.30, 0.50);
    }

    /// <summary>
    /// <b>Bounded, and that is the property the whole model hangs on.</b> An unstable pole grows
    /// without limit; in <c>double</c> it reaches infinity in about a minute and a half at this pole
    /// radius, and the first subtraction after that yields a NaN which then spreads into the FFT,
    /// the metrics and anything saved. The rail lives inside the recursion so the fed-back values
    /// are the clamped ones — clamping only the output would bound what the analyzer sees while the
    /// state ran away behind it, which looks correct right up until it doesn't.
    /// </summary>
    [Fact]
    public async Task Oscillating_StaysFiniteAndInsideItsRail()
    {
        var samples = await SilentCaptureAsync(SimulatedDutModel.Oscillating, 3.0);

        Assert.All(samples, v => Assert.True(double.IsFinite(v), "a non-finite sample reached the stream"));
        Assert.True(samples.Max(Math.Abs) <= 0.51, $"peak {samples.Max(Math.Abs)} V exceeded the rail");

        // And it is still going at the end rather than having decayed — it is unstable, not merely rung.
        var tail = samples[^4800..];
        Assert.True(Math.Sqrt(tail.Sum(v => v * v) / tail.Length) > 0.3);
    }

    /// <summary>
    /// It sings at its own frequency, not at whatever the input happens to be doing — and that
    /// frequency is about 1% above the pole rather than on it.
    ///
    /// <para>That 1% is the model working, not drifting: clipping drops the loop gain to exactly
    /// what sustains oscillation and the frequency moves to where the phase still closes,
    /// <c>cos w = cos(w0)/r</c>. The number is pinned here because it is also the check that the
    /// pole excess is scaled to w0^2 — with a radius fixed per sample instead, the same pole sings
    /// at 1029 Hz at 48 kHz and 1390 Hz at 192 kHz, and a demo that changes pitch with the sample
    /// rate is a bug however well it oscillates.</para>
    /// </summary>
    [Fact]
    public async Task Oscillating_SingsJustAboveItsPole()
    {
        var samples = await SilentCaptureAsync(SimulatedDutModel.Oscillating, 2.0);
        var settled = samples[(samples.Length / 2)..];

        int crossings = 0;
        for (int i = 1; i < settled.Length; i++)
        {
            if ((settled[i - 1] < 0.0 && settled[i] >= 0.0) || (settled[i - 1] >= 0.0 && settled[i] < 0.0))
                crossings++;
        }

        double hz = crossings / 2.0 / (settled.Length / SampleRateHz);
        Assert.Equal(1010.0, hz, 6.0);
    }

    /// <summary>
    /// The triode is the nonlinear model whose answer is on paper: for <c>y = x + k2 x^2 - k3 x^3</c>
    /// the second harmonic is <c>k2 A / 2</c> of the fundamental and the third <c>k3 A^2 / 4</c>, so
    /// H2 climbs exactly 6 dB when the drive doubles. That slope — 1 dB per dB — is what a
    /// THD-vs-amplitude sweep must draw against it.
    /// </summary>
    [Theory]
    [InlineData(0.5)]
    [InlineData(1.0)]
    public async Task Triode_H2IsHalfK2TimesTheDrive(double peakV)
    {
        var h = await HarmonicsAsync(SimulatedDutModel.TriodeSingleEnded, 1000.0, peakV, orders: 3);

        double expectedH2Dbc = 20.0 * Math.Log10(SimulatedDut.TriodeK2 * peakV / 2.0);
        double expectedH3Dbc = 20.0 * Math.Log10(SimulatedDut.TriodeK3 * peakV * peakV / 4.0);

        Assert.Equal(expectedH2Dbc, Dbc(h, 2), 0.2);
        Assert.Equal(expectedH3Dbc, Dbc(h, 3), 0.2);
    }

    /// <summary>
    /// Crossover distortion is the one kind that gets <i>worse</i> as the signal gets smaller: the
    /// notch is a fixed width, so THD at a drive of a notch width or two dwarfs THD at full level,
    /// where the notch is a sliver of the cycle. It does not rise for ever — a signal that fits
    /// inside the notch sees a stage that is linear at reduced gain with a cubic on top, whose third
    /// harmonic is <c>a A^2 / (8 w^2 (1 - a))</c> and falls with level again — so the curve is a
    /// hump, which is what the sweep must draw. Odd-symmetric, so no second harmonic at all.
    /// </summary>
    [Fact]
    public async Task Crossover_ThdIsAHumpNearTheNotchWidthAndIsOddOnly()
    {
        const double quietPeakV = 0.00141;

        var loud = await HarmonicsAsync(SimulatedDutModel.ClassAbCrossover, 1000.0, peakV: 1.414, orders: 9);
        var notch = await HarmonicsAsync(SimulatedDutModel.ClassAbCrossover, 1000.0, peakV: 0.0316, orders: 9);
        var quiet = await HarmonicsAsync(SimulatedDutModel.ClassAbCrossover, 1000.0, peakV: quietPeakV, orders: 9);

        Assert.True(Thd(notch) > 0.02, $"THD at the notch is only {Thd(notch):P2}");
        Assert.True(Thd(notch) > 10.0 * Thd(quiet), $"notch {Thd(notch):P2} should dwarf quiet {Thd(quiet):P3}");
        Assert.True(Thd(loud) < 0.0005, $"THD at full level reads {Thd(loud):P3}; the notch should be a sliver of the cycle there");

        double w = SimulatedDut.CrossoverWidthVolts;
        double a = SimulatedDut.CrossoverDepth;
        double expectedQuietH3Dbc = 20.0 * Math.Log10(a * quietPeakV * quietPeakV / (8.0 * w * w * (1.0 - a)));
        Assert.Equal(expectedQuietH3Dbc, Dbc(quiet, 3), 0.3);

        Assert.True(Dbc(notch, 2) < -100.0, $"H2 at {Dbc(notch, 2):F1} dBc from an odd-symmetric curve");
    }

    /// <summary>
    /// And at ordinary measurement levels the crossover stage is unity gain, because every linear
    /// measurement against it assumes so. Its gain loss lives below -40 dBV.
    /// </summary>
    [Fact]
    public async Task Crossover_IsUnityGainAtOrdinaryLevels()
    {
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.ClassAbCrossover, 1000.0, dbv: -18.0), 0.1);
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.ClassAbCrossover, 1000.0, dbv: 0.0), 0.05);
    }

    /// <summary>
    /// The solid-state amplifier is clean until its rail and not after: its residual cubic reads
    /// about -112 dBc at half a volt, and a sine that overshoots the 1 V rail by 40% is a different
    /// waveform altogether.
    /// </summary>
    [Fact]
    public async Task Clipper_IsCleanBelowItsRailAndNotAbove()
    {
        var below = await HarmonicsAsync(SimulatedDutModel.SolidStateClipping, 1000.0, peakV: 0.5, orders: 3);
        var above = await HarmonicsAsync(SimulatedDutModel.SolidStateClipping, 1000.0, peakV: 1.4, orders: 3);

        Assert.True(Dbc(below, 3) < -90.0, $"H3 below the rail reads {Dbc(below, 3):F1} dBc");
        Assert.True(Dbc(above, 3) > -40.0, $"H3 above the rail reads {Dbc(above, 3):F1} dBc");
    }

    /// <summary>
    /// The transformer distorts at the bottom of the band and nowhere else. The third harmonic
    /// follows the flux amplitude cubed, and the flux is the signal through a one-pole low-pass at
    /// <see cref="SimulatedDut.CoreCornerHz"/> — so at 20 Hz the small-signal formula holds to a
    /// fraction of a dB, at 1 kHz there is nothing to measure, and the linear gain is unity throughout.
    /// </summary>
    [Fact]
    public async Task CoreSaturation_DistortsAtLfOnly()
    {
        const double peakV = 0.3;

        // The discrete one-pole's own magnitude at 20 Hz, since that is the filter that ran.
        double c = 1.0 - Math.Exp(-2.0 * Math.PI * SimulatedDut.CoreCornerHz / SampleRateHz);
        double w = 2.0 * Math.PI * 20.0 / SampleRateHz;
        double lp = c / Math.Sqrt(1.0 - (2.0 * (1.0 - c) * Math.Cos(w)) + ((1.0 - c) * (1.0 - c)));
        double flux = peakV * lp;
        double phi = SimulatedDut.CoreFluxLimitVolts;
        double expectedH3Dbc = 20.0 * Math.Log10(flux * flux * flux / (12.0 * phi * phi) / peakV);

        var low = await HarmonicsAsync(SimulatedDutModel.TransformerCoreSaturation, 20.0, peakV, orders: 3);
        var mid = await HarmonicsAsync(SimulatedDutModel.TransformerCoreSaturation, 1000.0, peakV, orders: 3);

        Assert.Equal(expectedH3Dbc, Dbc(low, 3), 0.5);
        Assert.True(Dbc(mid, 3) < -100.0, $"H3 at 1 kHz reads {Dbc(mid, 3):F1} dBc");
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.TransformerCoreSaturation, 1000.0), 0.05);
    }

    /// <summary>
    /// A DUT that distorts on its own is measured on its own. The synthesizer's additive harmonic
    /// stack sits on the <i>generator</i>, both channels, at a fixed -46 dBc: under a nonlinear model
    /// it is switched off, so the right channel — which the DUT never touches — carries a clean tone,
    /// where under a linear model it still carries the stack.
    /// </summary>
    [Fact]
    public async Task NonlinearModels_SuppressTheAdditiveHarmonicStack()
    {
        var linear = await HarmonicsAsync(SimulatedDutModel.TubeAmplifier, 1000.0, peakV: 1.0, orders: 2, channel: 1, harmonics: true);
        var nonlinear = await HarmonicsAsync(SimulatedDutModel.TriodeSingleEnded, 1000.0, peakV: 1.0, orders: 2, channel: 1, harmonics: true);

        Assert.Equal(SimulatedSignalProfile.DefaultTriodeHarmonicDbc[0], Dbc(linear, 2), 0.1);
        Assert.True(Dbc(nonlinear, 2) < -120.0, $"the right channel still carries H2 at {Dbc(nonlinear, 2):F1} dBc");
    }

    /// <summary>
    /// The RIAA curve, against the analog figures every phono stage is specified to rather than
    /// against the section's own coefficients: unity at 1 kHz, +19.27 dB at 20 Hz, -13.73 at 10 kHz
    /// and -19.62 at 20 kHz. The top two are the ones a bilinear design gets wrong at 48 kHz — see
    /// <see cref="Biquad.RiaaPlayback"/> — and 20 Hz is driven at -20 dBV because at 0 dBV it would
    /// come back at 13 V peak and meet the simulated ADC's 12 dBV range.
    /// </summary>
    [Fact]
    public async Task PhonoRiaa_FollowsTheAnalogCurve()
    {
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.PhonoRiaa, 1000.0, seconds: 0.5, dbv: -20.0), 0.05);
        Assert.Equal(19.27, await GainDbAsync(SimulatedDutModel.PhonoRiaa, 20.0, seconds: 1.0, dbv: -20.0), 0.3);
        Assert.Equal(-13.73, await GainDbAsync(SimulatedDutModel.PhonoRiaa, 10_000.0, seconds: 0.5, dbv: -20.0), 0.5);
        Assert.Equal(-19.62, await GainDbAsync(SimulatedDutModel.PhonoRiaa, 20_000.0, seconds: 0.5, dbv: -20.0), 0.5);
    }

    /// <summary>
    /// The processor's latency, measured as the lag at which the left channel best matches the
    /// right: pink noise is the one stimulus the simulator plays identically on both generator
    /// channels, so the right channel is the undelayed reference. And its low-pass: unity at 1 kHz,
    /// -3 dB at the corner.
    /// </summary>
    [Fact]
    public async Task DigitalProcessor_DelaysByItsLatencyAndRollsOffAtItsCorner()
    {
        var device = new SimulatedDevice(randomSeed: 7);
        await device.ConnectAsync(CancellationToken.None);

        var pink = new ChannelGeneratorConfig(true, []) { Kind = GeneratorKind.PinkNoise, Noise = new WhiteNoiseSettings { LevelDbv = -20.0 } };
        await device.ConfigureGeneratorAsync(new GeneratorConfig(pink, pink), CancellationToken.None);
        device.SignalProfile = device.SignalProfile with
        {
            Dut = SimulatedDutModel.DigitalProcessor,
            NoiseEnabled = false,
            HumEnabled = false,
            HarmonicsEnabled = false,
        };

        var config = new AcquisitionConfig(SampleRateHz, ChannelCount: 2, BlockFrameCount: 512);
        const int wanted = 24_000;
        var left = new List<double>(wanted);
        var right = new List<double>(wanted);

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        await foreach (var block in device.StreamAsync(config, cts.Token))
        {
            for (int frame = 0; (frame * 2) + 1 < block.SampleCount; frame++)
            {
                left.Add(block.Samples[frame * 2]);
                right.Add(block.Samples[(frame * 2) + 1]);
            }

            block.Dispose();
            if (left.Count >= wanted)
                break;
        }

        int bestLag = -1;
        double best = double.NegativeInfinity;
        for (int lag = 0; lag <= 1000; lag++)
        {
            double sum = 0.0;
            for (int n = 4000; n < wanted; n++)
                sum += left[n] * right[n - lag];

            if (sum > best)
            {
                best = sum;
                bestLag = lag;
            }
        }

        // The low-pass ahead of the delay has about a sample of group delay of its own at the
        // frequencies pink noise puts most of its energy, so the peak sits a sample past the ring.
        int latencySamples = (int)Math.Round(SimulatedDut.ProcessorLatencyMs * SampleRateHz / 1000.0);
        Assert.InRange(bestLag, latencySamples, latencySamples + 2);

        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.DigitalProcessor, 1000.0), 0.05);
        Assert.Equal(-3.0, await GainDbAsync(SimulatedDutModel.DigitalProcessor, SimulatedDut.ProcessorCornerHz), 0.3);
    }

    /// <summary>
    /// The DUT is on the left input only, and that is load-bearing rather than an economy: the
    /// impulse response's <c>RightChannel</c> reference divides left by right, so a DUT on both
    /// would cancel itself out and report a flat line for every model.
    /// </summary>
    [Fact]
    public async Task Dut_IsOnTheLeftChannelOnly()
    {
        Assert.True(await GainDbAsync(SimulatedDutModel.Loudspeaker, 20.0, seconds: 0.5, channel: 0) < -8.0);
        Assert.Equal(0.0, await GainDbAsync(SimulatedDutModel.Loudspeaker, 20.0, seconds: 0.5, channel: 1), 6);
    }
}
