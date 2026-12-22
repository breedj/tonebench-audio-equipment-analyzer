using Tonebench.Dsp;
using Xunit;

namespace Tonebench.Dsp.Tests;

/// <summary>The goniometer against signals whose picture is known: one input, both, inverted, a quarter turn, noise.</summary>
public class GoniometerTests
{
    private const int Mono = 0;
    private const int Right = 30;
    private const int Side = 60;
    private const int Left = 90;

    private static double[] Sine(double freqHz, double rmsV, double phaseDeg, double seconds, double rateHz, double dcV = 0.0) =>
        [.. Enumerable.Range(0, (int)(seconds * rateHz)).Select(i =>
            dcV + (rmsV * Math.Sqrt(2.0) * Math.Sin((2.0 * Math.PI * freqHz * i / rateHz) + (phaseDeg * Math.PI / 180.0))))];

    /// <summary>Three seconds to settle, then what a tenth of a second reads.</summary>
    private static GoniometerReading Read(double[] left, double[] right, double rateHz = 48_000.0)
    {
        var meter = new Goniometer(rateHz);
        int last = (int)(0.1 * rateHz);
        meter.Process(left.AsSpan(0, left.Length - last), right.AsSpan(0, right.Length - last));
        Assert.True(meter.Ready);
        meter.Take();
        meter.Process(left.AsSpan(left.Length - last), right.AsSpan(right.Length - last));
        return meter.Take();
    }

    private static int Loudest(GoniometerReading reading) => Array.IndexOf(reading.DirectionsDbv, reading.DirectionsDbv.Max());

    [Theory]
    [InlineData(1.0, 0.0, Left, 0.0)]
    [InlineData(0.0, 1.0, Right, 0.0)]
    [InlineData(1.0, 1.0, Mono, 3.0103)]
    [InlineData(1.0, -1.0, Side, 3.0103)]
    public void ATone_PointsWhereItIsHeard_AtTheLevelOfBothInputsTogether(double leftV, double rightV, int direction, double levelDbv)
    {
        var tone = Sine(1000.0, 1.0, 0.0, 3.0, 48_000.0);
        var r = Read([.. tone.Select(x => x * leftV)], [.. tone.Select(x => x * rightV)]);

        Assert.Equal(direction, Loudest(r));
        Assert.Equal(levelDbv, r.DirectionsDbv[direction], 2);

        // A line, not a lobe: nothing beside it. What is there is the 1 Hz offset tracker following the tone.
        for (int i = 0; i < Goniometer.DirectionCount; i++)
            if (i != direction)
                Assert.True(r.DirectionsDbv[i] < levelDbv - 40.0, $"direction {i} read {r.DirectionsDbv[i]:F1} dBV");
    }

    [Fact]
    public void AToneLouderOnTheRight_PointsBetweenMonoAndRight()
    {
        // tan of the angle from mono is (R - L)/(R + L) = 1/3, and the circle doubles it: 36.87 degrees.
        var tone = Sine(1000.0, 1.0, 0.0, 3.0, 48_000.0);
        var r = Read(tone, [.. tone.Select(x => 2.0 * x)]);

        Assert.Equal((int)Math.Round(2.0 * Math.Atan(1.0 / 3.0) * 180.0 / Math.PI / 3.0), Loudest(r));
        Assert.Equal(6.0206, r.RightDbv - r.LeftDbv, 3);
        Assert.Equal(1.0, r.Correlation!.Value, 6);
    }

    /// <summary>
    /// Two equal tones a quarter turn apart: every direction at one level. At 12 kHz and 48 kHz there
    /// are four samples to a cycle, always the same four, which without following the line between
    /// them would be two spokes.
    /// </summary>
    [Theory]
    [InlineData(1000.0, 48_000.0, 0.01)]
    [InlineData(1000.0, 192_000.0, 0.01)]
    [InlineData(12_000.0, 48_000.0, 0.2)]
    [InlineData(20_000.0, 192_000.0, 0.6)]
    public void AQuarterTurnApart_IsACircle(double freqHz, double rateHz, double toleranceDb)
    {
        var r = Read(Sine(freqHz, 1.0, 0.0, 3.0, rateHz), Sine(freqHz, 1.0, 90.0, 3.0, rateHz), rateHz);

        Assert.All(r.DirectionsDbv, level => Assert.InRange(level, -toleranceDb, 0.02));
        Assert.Equal(0.0, r.Correlation!.Value, 3);
    }

    [Theory]
    [InlineData(0.0, 1.0)]
    [InlineData(60.0, 0.5)]
    [InlineData(120.0, -0.5)]
    [InlineData(180.0, -1.0)]
    public void TheCorrelationOfTwoTones_IsTheCosineOfTheAngleBetweenThem(double phaseDeg, double expected)
    {
        var r = Read(Sine(1000.0, 1.0, 0.0, 4.0, 48_000.0), Sine(1000.0, 0.1, phaseDeg, 4.0, 48_000.0));

        Assert.Equal(expected, r.Correlation!.Value, 3);
    }

    [Fact]
    public void MidAndSide_AreTheHalfSumAndTheHalfDifference()
    {
        var tone = Sine(1000.0, 1.0, 0.0, 4.0, 48_000.0);
        var r = Read(tone, [.. tone.Select(x => 0.5 * x)]);

        Assert.Equal(20.0 * Math.Log10(0.75), r.MidDbv, 2);
        Assert.Equal(20.0 * Math.Log10(0.25), r.SideDbv, 2);
    }

    [Fact]
    public void UnrelatedNoise_FillsTheCircle_AndCorrelatesWithNothing()
    {
        var random = new Random(1);
        double[] Noise() => [.. Enumerable.Range(0, 48_000 * 4).Select(_ => random.NextDouble() - 0.5)];
        var r = Read(Noise(), Noise());

        Assert.InRange(r.Correlation!.Value, -0.05, 0.05);
        Assert.True(r.DirectionsDbv.Max() - r.DirectionsDbv.Min() < 6.0);
    }

    [Fact]
    public void AStandingOffset_IsNotADirection()
    {
        var r = Read(Sine(1000.0, 0.001, 0.0, 6.0, 48_000.0, dcV: -0.0045), Sine(1000.0, 0.001, 0.0, 6.0, 48_000.0, dcV: 0.0065));

        Assert.Equal(Mono, Loudest(r));
        Assert.Equal(1.0, r.Correlation!.Value, 3);
    }

    [Fact]
    public void AnInputThatIsExactlySilent_HasNoCorrelation()
    {
        var r = Read(Sine(1000.0, 1.0, 0.0, 2.0, 48_000.0), new double[96_000]);

        Assert.Null(r.Correlation);
        Assert.Equal(Goniometer.FloorDbv, r.RightDbv);
    }

    /// <summary>Two stretches of a mono tone that do not meet, the second inverted on one input: no line is drawn from one to the other.</summary>
    [Fact]
    public void ABreakInTheStream_IsNotJoinedAcross()
    {
        const double rate = 192_000.0;
        var tone = Sine(1000.0, 1.0, 0.0, 3.0, rate);
        var inverted = tone.Select(x => -x).ToArray();
        int crest = (3 * 192_000) - 192 + 48;

        double Between(bool broke)
        {
            var meter = new Goniometer(rate);
            meter.Process(tone.AsSpan(0, crest), tone.AsSpan(0, crest));
            meter.Take();
            if (broke)
                meter.Break();
            meter.Process(tone.AsSpan(crest, 4), inverted.AsSpan(crest, 4));
            return meter.Take().DirectionsDbv[Left];
        }

        Assert.True(Between(broke: false) > -10.0);
        Assert.True(Between(broke: true) < -40.0);
    }

    [Fact]
    public void TakingAReading_StartsTheDirectionsAgain()
    {
        var meter = new Goniometer(48_000.0);
        var tone = Sine(1000.0, 1.0, 0.0, 2.0, 48_000.0);
        meter.Process(tone, tone);
        Assert.Equal(3.01, meter.Take().DirectionsDbv[Mono], 1);
        Assert.All(meter.Take().DirectionsDbv, level => Assert.Equal(Goniometer.FloorDbv, level));
    }

    [Fact]
    public void InputsOfDifferentLengths_AreRefused() =>
        Assert.Throws<ArgumentException>(() => new Goniometer(48_000.0).Process(new double[4], new double[5]));
}
