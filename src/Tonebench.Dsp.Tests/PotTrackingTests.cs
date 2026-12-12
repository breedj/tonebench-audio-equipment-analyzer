using Tonebench.Dsp;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// The potentiometer-tracking arithmetic against readings built from a formula: a reference that
/// has to drop out, a floor that has to keep noise off the curve, and bins that have to hold what
/// was put in them.
/// </summary>
public class PotTrackingTests
{
    private const double FloorDbv = -140.0;

    private static PotTrackingPoint Point(double leftDbv, double rightDbv, double floorDbv = FloorDbv) =>
        new(leftDbv, rightDbv, floorDbv, floorDbv);

    [Fact]
    public void AReading_IsMeasuredDownFromEachChannelsOwnReference()
    {
        // The right channel reads 0.3 dB hot at full volume; ten dB down it is still 0.3 dB hot,
        // so the pot tracks perfectly and the error reads zero.
        var reference = new PotTrackingReference(-20.0, -19.7);
        var reading = PotTracking.Read(Point(-30.0, -29.7), reference);

        Assert.Equal(-10.0, reading.LeftAttenuationDb, 12);
        Assert.Equal(-10.0, reading.RightAttenuationDb, 12);
        Assert.Equal(-10.0, reading.AttenuationDb, 12);
        Assert.Equal(0.0, reading.ErrorDb, 12);
        Assert.True(reading.Valid);
    }

    [Fact]
    public void TheErrorIsLeftMinusRight_AndTheAxisIsTheMeanOfTheTwo()
    {
        var reference = new PotTrackingReference(-20.0, -20.0);

        // Left 40 dB down, right 42: the left is the louder by 2 dB, and the pot sits at −41.
        var reading = PotTracking.Read(Point(-60.0, -62.0), reference);

        Assert.Equal(2.0, reading.ErrorDb, 12);
        Assert.Equal(-41.0, reading.AttenuationDb, 12);
    }

    [Fact]
    public void WithTheGeneratorLevelAsTheReference_TheMismatchIsPartOfTheError()
    {
        // No reference measured: both channels against the generator's own -20 dBV. The 0.3 dB the
        // right channel reads hot is then on every reading -- which is what a reference removes.
        var generator = new PotTrackingReference(-20.0, -20.0);
        var reading = PotTracking.Read(Point(-30.0, -29.7), generator);

        Assert.Equal(-0.3, reading.ErrorDb, 12);
    }

    [Theory]
    [InlineData(-110.0, -110.0, true)]   // exactly 30 dB above a -140 floor on both: counts
    [InlineData(-110.01, -100.0, false)] // the left a hundredth short
    [InlineData(-100.0, -110.01, false)] // the right a hundredth short
    public void AReading_IsValidOnlyWhenBothChannelsClearTheirFloorByTheMargin(double left, double right, bool valid)
    {
        var reading = PotTracking.Read(Point(left, right), new PotTrackingReference(-20.0, -20.0), floorMarginDb: 30.0);
        Assert.Equal(valid, reading.Valid);
    }

    [Fact]
    public void EachChannelIsJudgedAgainstItsOwnFloor()
    {
        // A hum line on the right input's tone bin raises that channel's floor and not the left's.
        var point = new PotTrackingPoint(-100.0, -100.0, LeftFloorDbv: -140.0, RightFloorDbv: -120.0);
        Assert.False(PotTracking.Read(point, new PotTrackingReference(-20.0, -20.0)).Valid);
    }

    [Fact]
    public void ALevelThatIsNotANumber_IsNeverValid_AndSilenceBesideTheToneIsNoFloorAtAll()
    {
        var reference = new PotTrackingReference(-20.0, -20.0);

        Assert.False(PotTracking.Read(Point(double.NaN, -30.0), reference).Valid);
        Assert.False(PotTracking.Read(Point(double.NegativeInfinity, -30.0), reference).Valid);
        Assert.False(PotTracking.Read(new PotTrackingPoint(-30.0, -30.0, double.NaN, FloorDbv), reference).Valid);

        // Digital silence around the tone reads a floor of minus infinity, which any level clears.
        Assert.True(PotTracking.Read(Point(-30.0, -30.0, double.NegativeInfinity), reference).Valid);
    }

    [Theory]
    [InlineData(0.1, 0.0)]
    [InlineData(-0.1, 0.0)]
    [InlineData(-0.24, 0.0)]
    [InlineData(-0.26, -0.5)]
    [InlineData(-40.2, -40.0)]
    [InlineData(-40.3, -40.5)]
    public void ABinIsCentredOnAMultipleOfItsWidth(double attenuationDb, double centreDb)
    {
        double got = PotTracking.BinCentreDb(attenuationDb);
        Assert.Equal(centreDb, got, 12);

        // A reading a hair below zero lands in the bin a reader calls 0, not "-0".
        Assert.False(got == 0.0 && double.IsNegative(got));
    }

    [Fact]
    public void TheCurve_HoldsEachBinsMeanAndSpread_FromTheTopDownwards()
    {
        var reference = new PotTrackingReference(0.0, 0.0);
        var readings = new[]
        {
            // Three readings in the -10 dB bin, one stroke each way and a third: errors 0.1, 0.3, 0.2.
            PotTracking.Read(Point(-9.95, -10.05), reference),
            PotTracking.Read(Point(-9.85, -10.15), reference),
            PotTracking.Read(Point(-9.9, -10.1), reference),

            // One at the top.
            PotTracking.Read(Point(0.0, 0.0), reference),

            // One deeper, read on the way back up.
            PotTracking.Read(Point(-49.5, -50.5), reference),
        };

        var curve = PotTracking.Bin(readings);

        Assert.Equal(new[] { 0.0, -10.0, -50.0 }, curve.Bins.Select(b => b.AttenuationDb));
        Assert.Equal(5, curve.ValidCount);
        Assert.Equal(0, curve.InvalidCount);
        Assert.Equal(-50.0, curve.DeepestValidDb!.Value, 12);

        var ten = curve.Bins[1];
        Assert.Equal(3, ten.Count);
        Assert.Equal(0.2, ten.MeanErrorDb, 12);
        Assert.Equal(0.1, ten.MinErrorDb, 12);
        Assert.Equal(0.3, ten.MaxErrorDb, 12);

        Assert.Equal(1.0, curve.Bins[2].MeanErrorDb, 12);
    }

    [Fact]
    public void AReadingUnderTheFloorMargin_IsCountedAndNeverBinned()
    {
        var reference = new PotTrackingReference(-20.0, -20.0);
        var readings = new[]
        {
            PotTracking.Read(Point(-60.0, -60.0), reference),

            // 15 dB above the floor: what noise reads like when it is taken for tracking error.
            PotTracking.Read(Point(-125.0, -119.0), reference),
        };

        var curve = PotTracking.Bin(readings);

        Assert.Single(curve.Bins);
        Assert.Equal(-40.0, curve.Bins[0].AttenuationDb, 12);
        Assert.Equal(1, curve.ValidCount);
        Assert.Equal(1, curve.InvalidCount);

        // Where the trace stops is the deepest *valid* reading, not the deepest one taken.
        Assert.Equal(-40.0, curve.DeepestValidDb!.Value, 12);
    }

    [Fact]
    public void NothingValid_IsAnEmptyCurveWithNoDepth()
    {
        var curve = PotTracking.Bin([]);

        Assert.Empty(curve.Bins);
        Assert.Null(curve.DeepestValidDb);
        Assert.Equal(0, curve.ValidCount);
    }

    [Fact]
    public void AWiderBin_GathersMoreReadingsIntoOne()
    {
        var reference = new PotTrackingReference(0.0, 0.0);
        var readings = Enumerable.Range(0, 21)
            .Select(i => PotTracking.Read(Point(-i * 0.1, -i * 0.1), reference))
            .ToList();

        Assert.Equal(5, PotTracking.Bin(readings, binWidthDb: 0.5).Bins.Count);
        Assert.Equal(2, PotTracking.Bin(readings, binWidthDb: 2.0).Bins.Count);
    }

    [Fact]
    public void ANonPositiveBinWidthOrANegativeMargin_IsRefused()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => PotTracking.Bin([], binWidthDb: 0.0));
        Assert.Throws<ArgumentOutOfRangeException>(() => PotTracking.BinCentreDb(-1.0, binWidthDb: -0.5));
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            PotTracking.Read(Point(-30.0, -30.0), new PotTrackingReference(0.0, 0.0), floorMarginDb: -1.0));
    }
}
