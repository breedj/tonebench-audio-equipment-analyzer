using Tonebench.Dsp;

namespace Tonebench.Dsp.Tests;

public class BiquadCascadeTests
{
    private const double Rate = 48000.0;

    private static BiquadSection[] LowPass(double freqHz, int order = 2) =>
        Biquad.Sections(new FilterBlockSpec(FilterKind.LowPass, freqHz, Order: order), Rate);

    private static double[] Tone(double freqHz, int frames, double amplitude = 1.0, double rate = Rate)
    {
        var samples = new double[frames];
        for (int i = 0; i < frames; i++)
            samples[i] = amplitude * Math.Cos(2.0 * Math.PI * freqHz * i / rate);
        return samples;
    }

    private static double Rms(ReadOnlySpan<double> samples)
    {
        double sum = 0.0;
        foreach (double x in samples)
            sum += x * x;
        return Math.Sqrt(sum / samples.Length);
    }

    [Fact]
    public void Process_AppliesTheSameGainTheResponseSaysItWill()
    {
        // The two halves of this file against each other: what a steady tone comes out at, against
        // what ResponseAt predicts for that tone. A cascade whose coefficients were applied in the
        // wrong order, or whose state was laid out wrong, passes neither.
        var sections = LowPass(1000.0, order: 4);
        foreach (double freqHz in new[] { 100.0, 500.0, 1000.0, 2000.0, 4000.0 })
        {
            var samples = Tone(freqHz, 48000);
            new BiquadCascade(sections).Process(samples);

            // The last tenth, so the start-up transient is out of it.
            double settled = Rms(samples.AsSpan(43200));
            double wantDb = Biquad.ResponseAt(sections, freqHz, Rate).MagnitudeDb;
            double gotDb = 20.0 * Math.Log10(settled / Math.Sqrt(0.5));
            Assert.Equal(wantDb, gotDb, 2);
        }
    }

    [Fact]
    public void Process_WithNoSections_LeavesEverySampleAlone()
    {
        var samples = Tone(1000.0, 256);
        var copy = (double[])samples.Clone();
        new BiquadCascade([]).Process(samples);
        Assert.Equal(copy, samples);
    }

    [Fact]
    public void Reset_PutsTheCascadeBackWhereItStarted()
    {
        var cascade = new BiquadCascade(LowPass(1000.0));
        var first = Tone(1000.0, 512);
        var again = (double[])first.Clone();
        cascade.Process(first);
        cascade.Reset();
        cascade.Process(again);
        Assert.Equal(first, again);
    }

    [Fact]
    public void FilterPeriodic_LeavesNoStepAtTheJoint()
    {
        // The whole point of the circular form: the end has to run into the beginning, or the loop
        // clicks once per repeat. Measured as the jump across the joint against the largest jump
        // inside the period -- a ratio, so it does not depend on the signal's own level.
        //
        // A square is the worst case available: it has the steepest edges, so a transient left at
        // the front is at its most visible against them.
        int period = 480;
        var samples = new double[period];
        for (int i = 0; i < period; i++)
            samples[i] = i < period / 2 ? 1.0 : -1.0;

        var sections = LowPass(2000.0, order: 4);
        BiquadCascade.FilterPeriodic(samples, sections);

        double joint = Math.Abs(samples[0] - samples[^1]);
        double worstInside = 0.0;
        for (int i = 1; i < period; i++)
            worstInside = Math.Max(worstInside, Math.Abs(samples[i] - samples[i - 1]));

        Assert.True(
            joint <= worstInside * 1.05,
            $"the joint should be no worse than the steepest step inside the period, got {joint:G4} against {worstInside:G4}");
    }

    [Fact]
    public void FilterPeriodic_IsWhatAForEverSignalWouldHaveProduced()
    {
        // Stated as the property rather than as a tolerance: filtering the period circularly must
        // equal the tail of filtering many copies of it in a row, which is what "had been repeating
        // for ever" means. A one-lap implementation fails this by the whole start-up transient.
        int period = 1024;
        var one = Tone(300.0, period);
        var sections = LowPass(500.0, order: 2);
        BiquadCascade.FilterPeriodic(one, sections);

        var many = new double[period * 40];
        for (int lap = 0; lap < 40; lap++)
            Tone(300.0, period).CopyTo(many, lap * period);
        new BiquadCascade(sections).Process(many);

        var tail = many.AsSpan(period * 39);
        for (int i = 0; i < period; i++)
            Assert.Equal(tail[i], one[i], 9);
    }

    [Fact]
    public void FilterPeriodic_OnAShortPeriodUnderALowCorner_IsStillWhatAForEverSignalWouldHaveProduced()
    {
        // The warm-up used to be capped at 64 LAPS, and a lap is the period: a 19.2 kHz square at
        // 192 kS/s is ten frames, so 64 laps is 3.3 ms of warm-up against a 20 Hz high-pass whose
        // time constant is 8 ms. The start-up transient was still in the looped table -- a standing
        // offset the DAC then played for ever. The patch path had already moved to a cap in FRAMES
        // for the same reason (FilterGraphProcessor.MaxWarmupFrames); a plain cascade had not.
        const double rate = 192_000.0;
        const int period = 10;
        var sections = Biquad.Sections(new FilterBlockSpec(FilterKind.HighPass, 20.0, Order: 2), rate);

        var one = new double[period];
        for (int i = 0; i < period; i++)
            one[i] = i < period / 2 ? 1.0 : -1.0;
        var reference = (double[])one.Clone();
        BiquadCascade.FilterPeriodic(one, sections);

        // Two seconds of the square through one cascade, whose last period is settled to far below
        // anything the comparison below can see.
        const int laps = 2 * (int)rate / period;
        var many = new double[laps * period];
        for (int lap = 0; lap < laps; lap++)
            reference.CopyTo(many, lap * period);
        new BiquadCascade(sections).Process(many);

        var tail = many.AsSpan((laps - 1) * period);
        for (int i = 0; i < period; i++)
            Assert.True(Math.Abs(tail[i] - one[i]) < 1e-6, $"sample {i}: {one[i]:G6} against {tail[i]:G6}");
    }

    [Fact]
    public void FilterPeriodic_OnAHighQNotch_StillSettles()
    {
        // The case the lap count is derived for rather than guessed at: a Q-20 notch at 50 Hz rings
        // for far longer than one period of a short buffer, so a fixed two or three laps would
        // leave a visible transient here while being wasteful everywhere else.
        int period = 960;
        var samples = Tone(1000.0, period);
        var sections = Biquad.Sections(new FilterBlockSpec(FilterKind.Notch, 50.0, Q: 20.0), Rate);
        BiquadCascade.FilterPeriodic(samples, sections);

        double joint = Math.Abs(samples[0] - samples[^1]);
        double step = Math.Abs(samples[1] - samples[0]);
        Assert.True(joint <= step * 1.2, $"joint {joint:G4} against a sample step of {step:G4}");
    }

    [Fact]
    public void FilterPeriodic_WithNoSections_LeavesTheBufferAlone()
    {
        var samples = Tone(1000.0, 256);
        var copy = (double[])samples.Clone();
        BiquadCascade.FilterPeriodic(samples, []);
        Assert.Equal(copy, samples);
    }
}
