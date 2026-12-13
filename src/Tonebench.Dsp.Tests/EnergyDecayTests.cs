namespace Tonebench.Dsp.Tests;

/// <summary>
/// The reverberation readings against an impulse response whose decay is known: Gaussian noise under
/// an exponential envelope, which is what a diffuse room's tail is, plus a constant noise floor at a
/// chosen depth. Seeded, so a figure that moves has moved for a reason.
/// </summary>
public class EnergyDecayTests
{
    private const double Fs = 48000.0;
    private const int Length = 131072;
    private const int Peak = 2000;
    private const int Pre = 1000;
    private const int Post = 90000;

    /// <summary>
    /// A decaying noise burst whose energy falls 60 dB in <paramref name="rt60S"/>, starting at the
    /// peak, over a floor <paramref name="floorDb"/> below the starting energy.
    /// </summary>
    private static double[] Room(double rt60S, double floorDb, int seed = 7)
    {
        var random = new Random(seed);
        double Gaussian()
        {
            double u1 = 1.0 - random.NextDouble();
            double u2 = random.NextDouble();
            return Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * u2);
        }

        double floor = Math.Pow(10.0, floorDb / 20.0);
        // Amplitude falls 60 dB in rt60, i.e. e^(−6.908 t / rt60).
        double k = Math.Log(1000.0) / rt60S;
        var ir = new double[Length];
        for (int n = 0; n < Length; n++)
        {
            double t = (n - Peak) / Fs;
            double tail = t >= 0 ? Math.Exp(-k * t) * Gaussian() : 0.0;
            ir[n] = tail + (floor * Gaussian());
        }
        ir[Peak] += 3.0; // a direct sound, so the peak is where the impulse is
        return ir;
    }

    [Fact]
    public void AnExponentialDecay_ReadsItsOwnReverberationTime_OnEveryFit()
    {
        var r = EnergyDecay.Compute(Room(0.5, -90), Peak, Fs, Pre, Post, 20.0, 20000.0);

        AssertClose(0.5, r.Broadband.T30!.TimeS, 0.5 * 0.03);
        AssertClose(0.5, r.Broadband.T20!.TimeS, 0.5 * 0.03);
        Assert.True(r.Broadband.T30.Linearity > 0.99);
        // The direct sound is a step at the top of the curve, so EDT reads a little short; within 10 %.
        AssertClose(0.5, r.Broadband.Edt!.TimeS, 0.05);
    }

    [Fact]
    public void ANoiseFloor_DoesNotLengthenTheDecay_BecauseItIsCompensated()
    {
        var clean = EnergyDecay.Compute(Room(0.5, -100), Peak, Fs, Pre, Post, 20.0, 20000.0);
        var noisy = EnergyDecay.Compute(Room(0.5, -55), Peak, Fs, Pre, Post, 20.0, 20000.0);

        // 55 dB of range still supports a T30 (45 dB), and the floor must not bend it long.
        AssertClose(clean.Broadband.T30!.TimeS, noisy.Broadband.T30!.TimeS, 0.5 * 0.05);
        Assert.True(noisy.Broadband.DecayRangeDb < clean.Broadband.DecayRangeDb);
    }

    [Fact]
    public void AFitTheRecordCannotSupport_IsAbsent_NotExtrapolated()
    {
        // 30 dB of range: EDT needs 20, T20 35 and T30 45.
        var r = EnergyDecay.Compute(Room(0.5, -30), Peak, Fs, Pre, Post, 20.0, 20000.0);

        Assert.NotNull(r.Broadband.Edt);
        Assert.Null(r.Broadband.T20);
        Assert.Null(r.Broadband.T30);
    }

    [Fact]
    public void Clarity_IsTheClosedFormRatioOfAnExponentialDecay()
    {
        var r = EnergyDecay.Compute(Room(0.5, -100), Peak, Fs, Pre, Post, 20.0, 20000.0);

        // Energy e^(−13.82 t / rt60): early/late at 50 ms is (1 − e^(−k·0.05)) / e^(−k·0.05), plus the
        // direct sound's 9 units of energy against the tail's integral of 1/(2·6.908/0.5)/Fs·Fs.
        double k = 2 * Math.Log(1000.0) / 0.5;
        double tailEnergy = Fs / k; // Σ e^(−k t) over samples, unit-variance noise
        double direct = 9.0;
        double early = direct + (tailEnergy * (1 - Math.Exp(-k * 0.05)));
        double late = tailEnergy * Math.Exp(-k * 0.05);
        AssertClose(10 * Math.Log10(early / late), r.Broadband.C50Db!.Value, 0.3);
        AssertClose(100 * early / (early + late), r.Broadband.D50Percent!.Value, 1.5);
    }

    [Fact]
    public void ALoneSpike_HasNoLateEnergy_SoClarityIsAbsent_AndNothingIsNaN()
    {
        var ir = new double[Length];
        ir[Peak] = 1.0;
        var r = EnergyDecay.Compute(ir, Peak, Fs, Pre, Post, 20.0, 20000.0);

        Assert.Null(r.Broadband.C50Db);
        Assert.Null(r.Broadband.C80Db);
        Assert.All(r.Broadband.LevelDb, v => Assert.True(float.IsFinite(v)));
        Assert.True(double.IsFinite(r.Broadband.DecayRangeDb));
    }

    [Fact]
    public void OnlyTheOctavesInsideTheStimulusBand_AreAnalysed()
    {
        var r = EnergyDecay.Compute(Room(0.5, -90), Peak, Fs, Pre, Post, lowestFrequencyHz: 100.0, highestFrequencyHz: 6000.0);

        // An octave is kept only when both its edges are inside: 125 Hz reaches down to 88 Hz and
        // 8 kHz up to 11.3 kHz, so both go; 4 kHz reaches 5.66 kHz and stays.
        Assert.Equal(new double?[] { 250.0, 500.0, 1000.0, 2000.0, 4000.0 }, r.Octaves.Select(o => o.CentreHz).ToArray());
    }

    [Fact]
    public void EachOctaveOfAWhiteDecay_DecaysAtTheBroadbandRate()
    {
        var r = EnergyDecay.Compute(Room(0.5, -100), Peak, Fs, Pre, Post, 20.0, 20000.0);

        foreach (var band in r.Octaves.Where(o => o.CentreHz >= 250))
            AssertClose(0.5, band.T20!.TimeS, 0.5 * 0.08);
    }

    [Fact]
    public void EachOctave_CarriesTheShortestDecayItsFilterCanMeasure()
    {
        var r = EnergyDecay.Compute(Room(0.5, -90), Peak, Fs, Pre, Post, 20.0, 20000.0);

        Assert.Null(r.Broadband.FilterLimitS);
        var at1k = r.Octaves.Single(o => o.CentreHz == 1000.0);
        // B·T > 16 with B = 707 Hz: 22.6 ms.
        AssertClose(16.0 / (1000.0 * (Math.Sqrt(2) - (1 / Math.Sqrt(2)))), at1k.FilterLimitS!.Value, 1e-9);
    }

    [Fact]
    public void ADecayFasterThanAnOctavesFilter_ReadsTheFilterThere_WhichIsWhyTheLimitIsCarried()
    {
        // A 5 ms decay: the 63 Hz octave's filter rings far longer than that, so what it reports is
        // the filter, and its limit says so.
        var r = EnergyDecay.Compute(Room(0.005, -120), Peak, Fs, Pre, Post, 20.0, 20000.0);
        var at63 = r.Octaves.Single(o => o.CentreHz == 63.0);

        Assert.True(at63.FilterLimitS > 0.3);
        Assert.True(at63.T20 is null || at63.T20.TimeS < at63.FilterLimitS);
    }

    [Fact]
    public void TheOnset_IsTheFirstSampleWithin20DbOfThePeak()
    {
        var ir = new double[Length];
        ir[Peak - 30] = 0.2; // −14 dB: inside 20 dB of the peak
        ir[Peak - 60] = 0.05; // −26 dB: outside
        ir[Peak] = 1.0;
        var r = EnergyDecay.Compute(ir, Peak, Fs, Pre, Post, 20.0, 20000.0);

        AssertClose(-30 / Fs, r.OnsetS, 1e-9);
    }

    private static void AssertClose(double expected, double actual, double tolerance) =>
        Assert.True(Math.Abs(expected - actual) <= tolerance, $"Expected {expected} ± {tolerance}, got {actual}.");
}
