using Tonebench.Dsp;
using Xunit;

namespace Tonebench.Dsp.Tests;

/// <summary>The level meters against the standards' own test signals: a steady tone, a step and the tone bursts.</summary>
public class LevelMeterTests
{
    private const double Rate = 192_000.0;

    private static double[] Sine(double freqHz, double rmsV, double seconds, double rateHz = Rate, double phase = 0.0, double dcV = 0.0)
    {
        var x = new double[(int)(seconds * rateHz)];
        double w = 2.0 * Math.PI * freqHz / rateHz;
        for (int i = 0; i < x.Length; i++)
            x[i] = dcV + (rmsV * Math.Sqrt(2.0) * Math.Sin((w * i) + phase));
        return x;
    }

    /// <summary>Past the warm-up on silence, so a test starts with every meter at rest.</summary>
    private static LevelMeter AtRest(double rateHz = Rate)
    {
        var meter = new LevelMeter(rateHz);
        meter.Process(new double[(int)(0.6 * rateHz)]);
        Assert.True(meter.Ready);
        meter.Take();
        return meter;
    }

    [Theory]
    [InlineData(48_000.0)]
    [InlineData(96_000.0)]
    [InlineData(192_000.0)]
    public void ASteadySine_ReadsItsRms_OnEveryMeter(double rateHz)
    {
        var meter = new LevelMeter(rateHz);
        meter.Process(Sine(1000.0, 1.0, 9.0, rateHz));
        meter.Take();
        meter.Process(Sine(1000.0, 1.0, 0.05, rateHz));
        var r = meter.Take();

        Assert.Equal(0.0, r.RmsFastDbv, 1);
        Assert.InRange(r.RmsSlowDbv, -0.03, 0.03);
        Assert.InRange(r.VuDbv, -0.05, 0.05);
        Assert.InRange(r.PpmTypeIDbv, -0.05, 0.05);
        Assert.InRange(r.PpmTypeIIDbv, -0.05, 0.05);
    }

    /// <summary>
    /// The case the oversampling is for: at 48 kHz a 12 kHz tone is four samples a cycle, and a
    /// rectifier run on those reads anything from its crest to 3 dB under it, by phase alone.
    /// </summary>
    [Theory]
    [InlineData(0.0)]
    [InlineData(Math.PI / 4.0)]
    public void ATwelveKilohertzToneAt48kHz_ReadsTheSame_WhateverItsPhase(double phase)
    {
        var meter = new LevelMeter(48_000.0);
        meter.Process(Sine(12_000.0, 1.0, 3.0, 48_000.0, phase));
        meter.Take();
        meter.Process(Sine(12_000.0, 1.0, 0.05, 48_000.0, phase));
        var r = meter.Take();

        Assert.InRange(r.VuDbv, -0.3, 0.3);
        Assert.InRange(r.PpmTypeIDbv, -0.3, 0.3);
        Assert.InRange(r.PpmTypeIIDbv, -0.3, 0.3);
    }

    /// <summary>IEC 60268-17: 99 % of the final reading at 300 ms, then 1 to 1.5 % over it.</summary>
    [Fact]
    public void TheVuNeedle_Reaches99PercentIn300Ms_AndOvershootsByOneToOneAndAHalfPercent()
    {
        var meter = AtRest();
        var tone = Sine(1000.0, 1.0, 1.5);
        int slice = (int)(Rate / 1000.0);
        double highest = 0.0;
        double? reachedMs = null;
        for (int ms = 1; ms * slice <= tone.Length; ms++)
        {
            meter.Process(tone.AsSpan((ms - 1) * slice, slice));
            double reading = Math.Pow(10.0, meter.Take().VuDbv / 20.0);
            highest = Math.Max(highest, reading);
            if (reachedMs is null && reading >= 0.99)
                reachedMs = ms;
        }

        Assert.InRange(reachedMs!.Value, 290.0, 310.0);
        Assert.InRange(highest, 1.010, 1.015);
    }

    /// <summary>IEC 60268-10's tone-burst table: one burst of 5 kHz from rest, against the same tone left on.</summary>
    [Theory]
    [InlineData(true, 10.0, -1.0, 0.5)]
    [InlineData(true, 5.0, -2.0, 1.0)]
    [InlineData(true, 3.0, -4.0, 1.0)]
    [InlineData(true, 0.4, -15.0, 2.0)]
    [InlineData(false, 100.0, 0.0, 0.5)]
    [InlineData(false, 10.0, -2.2, 0.5)]
    [InlineData(false, 5.0, -4.0, 0.75)]
    [InlineData(false, 1.5, -9.0, 1.0)]
    [InlineData(false, 0.5, -17.0, 2.0)]
    public void ProgrammeMeters_ReadAToneBurst_AsTheStandardsTableSays(bool typeI, double burstMs, double expectedDb, double toleranceDb)
    {
        double Read(double seconds)
        {
            var meter = AtRest();
            meter.Process(Sine(5000.0, 1.0, seconds));
            var r = meter.Take();
            return typeI ? r.PpmTypeIDbv : r.PpmTypeIIDbv;
        }

        double under = Read(burstMs / 1000.0) - Read(1.0);
        Assert.InRange(under, expectedDb - toleranceDb, expectedDb + toleranceDb);
    }

    [Theory]
    [InlineData(true, 1.7, -20.0)]
    [InlineData(false, 2.8, -24.0)]
    public void ProgrammeMeters_FallBackAtTheStandardsRate(bool typeI, double seconds, double expectedDb)
    {
        var meter = AtRest();
        meter.Process(Sine(1000.0, 1.0, 1.0));
        double Value(LevelMeterReading r) => typeI ? r.PpmTypeIDbv : r.PpmTypeIIDbv;
        double before = Value(meter.Take());
        meter.Process(new double[(int)(seconds * Rate)]);
        meter.Take();
        meter.Process(new double[(int)(0.001 * Rate)]);

        Assert.InRange(Value(meter.Take()) - before, expectedDb - 0.3, expectedDb + 0.3);
    }

    /// <summary>The analyzer's own few millivolts of offset: without the tracker every rectifying meter would idle near -47 dBV.</summary>
    [Fact]
    public void AStandingOffset_IsNotASignal()
    {
        var meter = new LevelMeter(Rate);
        meter.Process(Sine(1000.0, 0.0001, 6.0, dcV: 0.0045));
        meter.Take();
        meter.Process(Sine(1000.0, 0.0001, 0.05, dcV: 0.0045));
        var r = meter.Take();

        Assert.InRange(r.PpmTypeIDbv, -80.2, -79.8);
        Assert.InRange(r.VuDbv, -80.2, -79.8);
    }

    /// <summary>A hole in the stream may not read as a peak: the interpolator's old neighbours are dropped with it.</summary>
    [Fact]
    public void ABreakInTheStream_AddsNoPeak()
    {
        var meter = new LevelMeter(48_000.0);
        meter.Process(Sine(1000.0, 1.0, 2.0, 48_000.0));
        meter.Take();
        meter.Break();
        meter.Process(Sine(1000.0, 1.0, 0.1, 48_000.0, Math.PI / 2.0));

        Assert.InRange(meter.Take().PpmTypeIDbv, -0.2, 0.1);
    }

    [Fact]
    public void Silence_ReadsTheFloor_NeverMinusInfinity()
    {
        var r = AtRest().Take();
        Assert.Equal(LevelMeter.FloorDbv, r.VuDbv);
        Assert.Equal(LevelMeter.FloorDbv, r.PpmTypeIIDbv);
        Assert.Equal(LevelMeter.FloorDbv, r.RmsSlowDbv);
    }
}
