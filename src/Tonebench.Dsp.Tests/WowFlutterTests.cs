namespace Tonebench.Dsp.Tests;

/// <summary>
/// Wow and flutter against closed forms: a tone frequency-modulated by a sine of known depth and
/// rate reads that depth on every detector, scaled by the weighting where one applies, and a pure
/// tone reads nothing. Every signal is synthesised from its phase in closed form, so the only
/// thing between the answer and the reading is the demodulator and the analysis.
/// </summary>
public class WowFlutterTests
{
    private const double Fs = 48000.0;
    private const double Carrier = 3150.0;

    /// <summary>One sinusoidal modulation: <c>f(t) = f_c (1 + speed) (1 + depth sin(2π rate t))</c>.</summary>
    private sealed record Fm(double DepthFraction, double RateHz);

    /// <summary>A tone of peak 0.1 V whose frequency is <paramref name="carrierHz"/>·(1 + speed)·(1 + Σ depth·sin).</summary>
    private static float[] Tone(double seconds, double carrierHz = Carrier, double speed = 0.0, double fs = Fs, params Fm[] fms)
    {
        int n = (int)(seconds * fs);
        var x = new float[n];
        double mean = carrierHz * (1.0 + speed);
        for (int i = 0; i < n; i++)
        {
            double t = i / fs;
            // ∫ f dt = mean·(t - Σ depth/(2π rate)·(cos(2π rate t) - 1)), in cycles; reduced before the 2π.
            double cycles = mean * t;
            foreach (var fm in fms)
                cycles -= mean * fm.DepthFraction / (2.0 * Math.PI * fm.RateHz) * (Math.Cos(2.0 * Math.PI * fm.RateHz * t) - 1.0);
            cycles -= Math.Floor(cycles);
            x[i] = (float)(0.1 * Math.Sin(2.0 * Math.PI * cycles));
        }

        return x;
    }

    private static List<float> Demodulate(float[] x, double fs = Fs, double carrierHz = Carrier, Func<int, bool>? breakBefore = null)
    {
        var demod = new FrequencyDemodulator(fs, carrierHz);
        var output = new List<float>();
        const int block = 4096;
        for (int start = 0, b = 0; start < x.Length; start += block, b++)
        {
            int len = Math.Min(block, x.Length - start);
            demod.Write(x.AsSpan(start, len), 1, 0, 1.0, breakBefore?.Invoke(b) ?? false, output);
        }

        return output;
    }

    private static WowFlutterAnalysis Analyse(float[] x, double fs = Fs, double carrierHz = Carrier)
    {
        var demod = new FrequencyDemodulator(fs, carrierHz);
        var deviation = Demodulate(x, fs, carrierHz);
        return WowFlutter.Analyse(deviation.ToArray(), demod.OutputRateHz, carrierHz);
    }

    [Fact]
    public void TheWeighting_IsWithinAThirdOfADecibelOfEveryPointOfTheCcirTable()
    {
        foreach (var (hz, db) in WowFlutter.WeightingTable)
            Assert.InRange(WowFlutter.WeightingDb(hz) - db, -0.35, 0.35);

        Assert.Equal(0.0, WowFlutter.WeightingDb(4.0), 9);
    }

    [Fact]
    public void TheWeighting_DoesNotRiseAgainOutsideTheTabulatedBand()
    {
        // DIN's requirement: falling away below 0.2 Hz and above 200 Hz, never coming back.
        double previous = WowFlutter.WeightingDb(0.2);
        for (double f = 0.19; f > 0.01; f *= 0.9)
        {
            double g = WowFlutter.WeightingDb(f);
            Assert.True(g < previous, $"{f} Hz");
            previous = g;
        }

        previous = WowFlutter.WeightingDb(200.0);
        for (double f = 210.0; f < 20000.0; f *= 1.1)
        {
            double g = WowFlutter.WeightingDb(f);
            Assert.True(g < previous, $"{f} Hz");
            previous = g;
        }
    }

    [Theory]
    [InlineData(48000.0, 1500.0)]
    [InlineData(96000.0, 1500.0)]
    [InlineData(192000.0, 1500.0)]
    [InlineData(44100.0, 1470.0)]
    public void TheDeviationRate_IsAboutAKilohertzAndAHalfAtEveryRate(double fs, double expected)
    {
        Assert.Equal(expected, new FrequencyDemodulator(fs, Carrier).OutputRateHz, 6);
    }

    [Fact]
    public void A4HzModulation_ReadsItsDepthOnEveryDetector_AndTheSpeedErrorItWasGiven()
    {
        // 4 Hz is the weighting's own 0 dB point and the standards' calibration frequency.
        var a = Analyse(Tone(12.0, speed: 0.003, fms: new Fm(0.001, 4.0))).Readings;

        Assert.Equal(0.300, a.SpeedErrorPercent!.Value, 3);
        Assert.Equal(Carrier * 1.003, a.MeanFrequencyHz!.Value, 2);
        // A peak picks up the noise floor's own largest excursion, a few ten-thousandths of a
        // percent here (see the pure-tone case); the statistics do not.
        Assert.Equal(0.100, a.WeightedPeakPercent!.Value, 0.001);
        Assert.Equal(0.100 * 0.99692, a.Weighted2SigmaPercent!.Value, 3);
        Assert.Equal(0.100 / Math.Sqrt(2.0), a.WeightedRmsPercent!.Value, 3);
        Assert.Equal(0.100, a.UnweightedPeakPercent!.Value, 0.001);
        Assert.Equal(0.100 / Math.Sqrt(2.0), a.UnweightedRmsPercent!.Value, 3);
        Assert.Equal(0.100 / Math.Sqrt(2.0), a.WowRmsPercent!.Value, 3);
        Assert.InRange(a.FlutterRmsPercent!.Value, 0.0, 0.0005);
        Assert.Equal(0, a.Dropouts);
    }

    [Theory]
    [InlineData(0.8)]
    [InlineData(2.0)]
    [InlineData(10.0)]
    [InlineData(20.0)]
    [InlineData(63.0)]
    [InlineData(100.0)]
    public void AModulationAtAnotherRate_IsScaledByTheWeighting(double rateHz)
    {
        var a = Analyse(Tone(12.0, fms: new Fm(0.001, rateHz))).Readings;
        double expected = 0.100 / Math.Sqrt(2.0) * Math.Pow(10.0, WowFlutter.WeightingDb(rateHz) / 20.0);

        // 2 %: the analysed span is not a whole number of periods, which an RMS of a slow sine feels.
        Assert.Equal(expected, a.WeightedRmsPercent!.Value, expected * 0.02);
        double band = WowFlutter.UnweightedBand(rateHz).Magnitude;
        Assert.Equal(0.100 / Math.Sqrt(2.0) * band, a.UnweightedRmsPercent!.Value, 0.0015 * band);
    }

    [Fact]
    public void APureTone_ReadsUnderAThousandthOfAPercent()
    {
        var a = Analyse(Tone(10.0)).Readings;

        Assert.InRange(Math.Abs(a.SpeedErrorPercent!.Value), 0.0, 1e-5);
        Assert.InRange(a.Weighted2SigmaPercent!.Value, 0.0, 0.001);
        Assert.InRange(a.UnweightedPeakPercent!.Value, 0.0, 0.001);
        Assert.InRange(a.DriftPercent!.Value, 0.0, 0.001);
    }

    [Fact]
    public void A3000HzRecord_ReadsAt3000_AndReadAgainst3150_ReadsTheGapAsASpeedError()
    {
        var tone = Tone(8.0, carrierHz: 3000.0, fms: new Fm(0.001, 4.0));

        var right = Analyse(tone, carrierHz: 3000.0).Readings;
        Assert.Equal(0.0, right.SpeedErrorPercent!.Value, 4);
        Assert.Equal(0.0997, right.Weighted2SigmaPercent!.Value, 3);

        var wrong = Analyse(tone, carrierHz: 3150.0).Readings;
        Assert.Equal((3000.0 / 3150.0 - 1.0) * 100.0, wrong.SpeedErrorPercent!.Value, 3);
        Assert.Equal(0.0997, wrong.Weighted2SigmaPercent!.Value, 3);
    }

    [Fact]
    public void ADropout_IsLeftOutAndCounted_AndTheReadingsDoNotMove()
    {
        var tone = Tone(12.0, fms: new Fm(0.001, 4.0));
        int start = (int)(5.0 * Fs), end = (int)(5.1 * Fs);
        for (int i = start; i < end; i++)
            tone[i] = 0f;

        var a = Analyse(tone).Readings;

        Assert.Equal(1, a.Dropouts);
        Assert.InRange(a.InvalidSeconds, 0.1, 0.2);
        Assert.Equal(0.0997, a.Weighted2SigmaPercent!.Value, 3);
        // The bridge is not what the deviation did and rings a little past the guard; a peak, being
        // the largest sample anywhere, is the reading that feels it -- to within a percent.
        Assert.Equal(0.100, a.UnweightedPeakPercent!.Value, 0.001);
    }

    [Fact]
    public void AStreamBreak_EmptiesTheFilters_AndTheSplicedPhaseNeverBecomesAReading()
    {
        // Drop 1234 samples between two blocks, as a lost USB chunk would, and say so.
        var whole = Tone(12.0, fms: new Fm(0.001, 4.0));
        int cut = 4096 * 60;
        var spliced = whole.Take(cut).Concat(whole.Skip(cut + 1234)).ToArray();

        var demod = new FrequencyDemodulator(Fs, Carrier);
        var deviation = Demodulate(spliced, breakBefore: b => b == 60);
        var a = WowFlutter.Analyse(deviation.ToArray(), demod.OutputRateHz, Carrier).Readings;

        Assert.Equal(1, a.Dropouts);
        Assert.Equal(0.100, a.UnweightedPeakPercent!.Value, 0.001);

        // Told nothing, the same splice is a frequency jump the readings would carry.
        var blind = WowFlutter.Analyse(Demodulate(spliced).ToArray(), demod.OutputRateHz, Carrier).Readings;
        Assert.True(blind.UnweightedPeakPercent > 0.2, $"{blind.UnweightedPeakPercent}");
    }

    [Fact]
    public void TheSpectrum_NamesEachLineAtItsFrequencyAndDepth_AndTheBandsSplitThem()
    {
        // A turntable's once-per-revolution wow at 33⅓ rpm and a belt's flutter.
        var a = Analyse(Tone(30.0, speed: 0.003, fms: [new Fm(0.001, 100.0 / 180.0), new Fm(0.0005, 9.6)]));

        var wow = a.Peaks.OrderBy(p => Math.Abs(p.FrequencyHz - 0.5556)).First();
        var flutter = a.Peaks.OrderBy(p => Math.Abs(p.FrequencyHz - 9.6)).First();
        Assert.Equal(0.5556, wow.FrequencyHz, 0.01);
        Assert.Equal(0.100, wow.Percent, 0.002);
        Assert.Equal(9.6, flutter.FrequencyHz, 0.01);
        Assert.Equal(0.050, flutter.Percent, 0.001);
        Assert.Equal(a.Peaks.Max(p => p.Percent), wow.Percent);

        Assert.Equal(0.100 / Math.Sqrt(2.0), a.Readings.WowRmsPercent!.Value, 0.0015);
        Assert.Equal(0.050 / Math.Sqrt(2.0), a.Readings.FlutterRmsPercent!.Value, 0.001);
        // The mean over 30 s holds 16.7 periods of the wow, and the part period is in it: up to
        // depth / (π · periods) = 0.0019 %, which is what a speed error over a short run really is.
        Assert.Equal(0.300, a.Readings.SpeedErrorPercent!.Value, 0.002);
    }

    [Fact]
    public void TheTwoSigmaReading_IsThe95thPercentile_NotTwiceTheStandardDeviation()
    {
        int n = 100000;
        var x = new double[n];
        var include = new bool[n];
        for (int i = 0; i < n; i++)
        {
            x[i] = Math.Sin(2.0 * Math.PI * i / 977.0);
            include[i] = true;
        }

        Assert.Equal(Math.Sin(0.475 * Math.PI), WowFlutter.Percentile95Abs(x, include)!.Value, 3);
    }

    [Fact]
    public void NoSignalAtAll_GivesNoReadings_NotZeroes()
    {
        var a = WowFlutter.Analyse(Enumerable.Repeat(float.NaN, 3000).ToArray(), 1500.0, Carrier).Readings;

        Assert.Null(a.SpeedErrorPercent);
        Assert.Null(a.Weighted2SigmaPercent);
        Assert.Equal(2.0, a.InvalidSeconds, 6);
    }

    [Fact]
    public void ARunShorterThanTheSettle_HasASpeedErrorButNoStatistics()
    {
        var a = Analyse(Tone(3.5, speed: 0.01)).Readings;

        Assert.Equal(1.0, a.SpeedErrorPercent!.Value, 3);
        Assert.Null(a.Weighted2SigmaPercent);
    }
}
