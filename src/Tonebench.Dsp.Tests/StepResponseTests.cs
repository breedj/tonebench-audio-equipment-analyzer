namespace Tonebench.Dsp.Tests;

/// <summary>
/// The step response is a running sum of the impulse, so every case here builds the impulse as the
/// first difference of a step known in closed form: the sum then gives that step back sample for
/// sample, and the readings can be checked against the textbook figure rather than a reference
/// implementation.
/// </summary>
public class StepResponseTests
{
    private const double Fs = 192000.0;
    private const int Length = 65536;
    private const int Peak = 20000;
    private const int Pre = 200;
    private const int Post = 20000;

    /// <summary>An impulse whose running sum is <paramref name="step"/>(t), t in seconds from <see cref="Peak"/>.</summary>
    private static double[] ImpulseOfStep(Func<double, double> step, double gain = 1.0)
    {
        var ir = new double[Length];
        double previous = 0.0;
        for (int n = Peak; n < Length; n++)
        {
            double s = gain * step((n - Peak) / Fs);
            ir[n] = s - previous;
            previous = s;
        }
        return ir;
    }

    private const double Tau = 50e-6;

    private static double FirstOrder(double t) => t < 0 ? 0 : 1.0 - Math.Exp(-(t + (1 / Fs)) / Tau);

    [Fact]
    public void AOnePoleLowPass_RisesIn2Point197TimeConstants_AndSettlesWithoutOvershoot()
    {
        var r = StepResponse.Compute(ImpulseOfStep(FirstOrder), Peak, Fs, Pre, Post, lowestFrequencyHz: 2.0);

        AssertClose(1.0, r.SettledLevel!.Value, 1e-3);
        // 10 % to 90 % of 1 − e^(−t/τ) is τ·ln 9.
        AssertClose(Tau * Math.Log(9), r.RiseTimeS!.Value, 0.5 / Fs);
        AssertClose(0.0, r.OvershootPercent!.Value, 1e-9);
        // From 50 % (τ·ln 2) to within 2 % (τ·ln 50) is τ·ln 25, to the sample.
        AssertClose(Tau * Math.Log(25), r.SettlingTimeS!.Value, 1.5 / Fs);
    }

    [Fact]
    public void AnUnderdampedSecondOrder_OvershootsByTheClosedFormFigure()
    {
        const double zeta = 0.5;
        const double wn = 2 * Math.PI * 5000.0;
        double wd = wn * Math.Sqrt(1 - (zeta * zeta));
        double Step(double t) =>
            t < 0 ? 0 : 1.0 - (Math.Exp(-zeta * wn * t) * (Math.Cos(wd * t) + (zeta / Math.Sqrt(1 - (zeta * zeta)) * Math.Sin(wd * t))));

        var r = StepResponse.Compute(ImpulseOfStep(Step), Peak, Fs, Pre, Post, lowestFrequencyHz: 2.0);

        double expected = 100.0 * Math.Exp(-Math.PI * zeta / Math.Sqrt(1 - (zeta * zeta)));
        // 16.3 %. At 5 kHz the true peak falls at most half a sample from one, which costs 0.04 points;
        // at 20 kHz it cost 0.65, which is the sampling and not the arithmetic.
        AssertClose(expected, r.OvershootPercent!.Value, 0.1);
    }

    [Fact]
    public void AnInvertingDut_SettlesAtMinusItsGain_AndReadsTheSameEdge()
    {
        var r = StepResponse.Compute(ImpulseOfStep(FirstOrder, gain: -3.0), Peak, Fs, Pre, Post, lowestFrequencyHz: 2.0);

        AssertClose(-3.0, r.SettledLevel!.Value, 3e-3);
        AssertClose(Tau * Math.Log(9), r.RiseTimeS!.Value, 0.5 / Fs);
        Assert.True(r.PeakLevel!.Value < 0);
    }

    [Fact]
    public void AnImpulseWrappingRoundTheRecord_IsReadCircularly()
    {
        // The impulse at sample 10 with 200 samples before it: the record's end is where those are.
        var straight = ImpulseOfStep(FirstOrder);
        var wrapped = new double[Length];
        for (int n = 0; n < Length; n++) wrapped[(n - Peak + 10 + Length) % Length] = straight[n];

        var a = StepResponse.Compute(straight, Peak, Fs, Pre, Post, 2.0);
        var b = StepResponse.Compute(wrapped, 10, Fs, Pre, Post, 2.0);

        Assert.Equal(a.RiseTimeS, b.RiseTimeS);
        Assert.Equal(a.MaxValue, b.MaxValue);
    }

    [Fact]
    public void ADutWithNoPathThroughIt_HasNoReadings_RatherThanNaN()
    {
        var r = StepResponse.Compute(new double[Length], Peak, Fs, Pre, Post, 2.0);

        Assert.Null(r.SettledLevel);
        Assert.Null(r.RiseTimeS);
        Assert.Null(r.OvershootPercent);
        Assert.Null(r.SettlingTimeS);
    }

    [Fact]
    public void TheReadingWindow_IsAShareOfTheStimulusLowestTimeConstant()
    {
        var at2Hz = StepResponse.Compute(ImpulseOfStep(FirstOrder), Peak, Fs, Pre, Post, 2.0);
        var at20Hz = StepResponse.Compute(ImpulseOfStep(FirstOrder), Peak, Fs, Pre, Post, 20.0);

        AssertClose(StepResponse.DroopFraction / (2 * Math.PI * 2.0), at2Hz.ReadingWindowS, 1 / Fs);
        AssertClose(at2Hz.ReadingWindowS / 10, at20Hz.ReadingWindowS, 1 / Fs);
    }

    [Fact]
    public void TheDrawnCurve_StartsJustBeforeTheImpulse_AndRunsTwentyReadingWindowsPastIt()
    {
        var r = StepResponse.Compute(ImpulseOfStep(FirstOrder), Peak, Fs, Pre, Post, 2.0);

        Assert.Equal(StepResponse.DisplayColumns, r.TimeS.Length);
        // A column centre, so up to half a column (20 µs here) after the start.
        AssertClose(-StepResponse.LookbackS, r.TimeS[0], 5e-5);
        // 20 windows of 4 ms is 80 ms, inside the 104 ms the gate keeps here.
        AssertClose(StepResponse.DrawnWindows * r.ReadingWindowS, r.TimeS[^1], 1e-4);
    }

    [Fact]
    public void AWrappedTailBeforeTheImpulse_IsNotSummedIntoTheStep()
    {
        // A noise stimulus keeps half the period before the impulse, and that stretch is the
        // response's own tail wrapped round the record: here a slow negative tail worth −0.9 in all.
        var ir = ImpulseOfStep(FirstOrder);
        const int tailStart = Peak - 19000;
        for (int n = tailStart; n < Peak - 400; n++) ir[n] = -0.9 / (Peak - 400 - tailStart);

        var r = StepResponse.Compute(ir, Peak, Fs, availablePre: 19500, Post, 2.0);

        AssertClose(0.0, r.MaxValue[0], 1e-6);
        AssertClose(1.0, r.SettledLevel!.Value, 1e-3);
        AssertClose(0.0, r.OvershootPercent!.Value, 1e-9);
    }

    private static void AssertClose(double expected, double actual, double tolerance) =>
        Assert.True(Math.Abs(expected - actual) <= tolerance, $"Expected {expected} ± {tolerance}, got {actual}.");
}
