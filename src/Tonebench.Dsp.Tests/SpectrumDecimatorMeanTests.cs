namespace Tonebench.Dsp.Tests;

/// <summary>
/// The per-column mean: what it is for, and the two things about it that are easy to get wrong.
///
/// <para>It exists because the drawn line is a column's <i>maximum</i>, which for a noise floor
/// sits above the true level — so the picture reads several decibels worse than the noise-density
/// figure taken from the same record. A column's mean lands where the density says.</para>
/// </summary>
public class SpectrumDecimatorMeanTests
{
    [Fact]
    public void TheMean_IsTheArithmeticMeanOfTheColumnsOwnBins()
    {
        // One column over bins 1..4 (bin 0 is DC and startBin skips it), so the answer is the plain
        // mean of those four and is checkable by hand.
        double[] values = [999, 1, 2, 3, 4];
        var one = new MinMax[1];
        var oneCenter = new double[1];
        var oneMean = new double[1];

        SpectrumDecimator.DecimateLogWithCenters(values, one, oneCenter, startBin: 1, oneMean);

        Assert.Equal(2.5, oneMean[0], 9);
        Assert.Equal(1.0, one[0].Min, 9);
        Assert.Equal(4.0, one[0].Max, 9);

        // And over several columns -- whose widths the log spacing decides, so they are not equal --
        // each column's mean must still be the mean of exactly the bins its own min and max came
        // from, which is what bounds it between them.
        var columns = new MinMax[3];
        var centers = new double[3];
        var means = new double[3];
        SpectrumDecimator.DecimateLogWithCenters(values, columns, centers, startBin: 1, means);
        for (int c = 0; c < columns.Length; c++)
            Assert.InRange(means[c], columns[c].Min, columns[c].Max);
    }

    [Fact]
    public void TheMean_OfASingleBinColumn_IsThatBin()
    {
        // At one bin per column min, max and mean all coincide -- what a tight zoom gives, and the
        // state in which the three drawn curves must land on top of each other.
        double[] values = [0, 10, 20, 30, 40, 50];
        var columns = new MinMax[5];
        var centers = new double[5];
        var means = new double[5];

        SpectrumDecimator.DecimateLogWithCenters(values, columns, centers, startBin: 1, means);

        for (int c = 0; c < columns.Length; c++)
        {
            Assert.Equal(columns[c].Min, columns[c].Max);
            Assert.Equal(columns[c].Max, means[c]);
        }
    }

    [Fact]
    public void TheMean_SitsBelowTheMaximum_OnANoiseFloor()
    {
        // The whole point, as a property rather than a figure: over many bins of noise the maximum
        // is well above the mean, which is the gap between the drawn line and the density readout.
        var random = new Random(7);
        var values = new double[4097];
        for (int k = 0; k < values.Length; k++)
        {
            // Exponentially distributed, like a PSD bin's own power.
            values[k] = -Math.Log(1.0 - random.NextDouble());
        }

        var columns = new MinMax[16];
        var centers = new double[16];
        var means = new double[16];
        SpectrumDecimator.DecimateLogWithCenters(values, columns, centers, startBin: 1, means);

        // The widest column holds hundreds of bins, where the gap is unmistakable.
        var widest = columns[^1];
        Assert.True(means[^1] < widest.Max / 2.0,
            $"the mean should sit well below the column maximum, got {means[^1]:F3} against {widest.Max:F3}");
        Assert.True(means[^1] > widest.Min);
    }

    [Fact]
    public void AskingForNoMeans_LeavesTheOtherOutputsExactlyAsTheyWere()
    {
        var values = new double[513];
        for (int k = 0; k < values.Length; k++)
            values[k] = Math.Sin(k * 0.37) + 2.0;

        var withMeans = new MinMax[32];
        var withoutMeans = new MinMax[32];
        var centersA = new double[32];
        var centersB = new double[32];
        var means = new double[32];

        SpectrumDecimator.DecimateLogWithCenters(values, withoutMeans, centersA, startBin: 1);
        SpectrumDecimator.DecimateLogWithCenters(values, withMeans, centersB, startBin: 1, means);

        Assert.Equal(withoutMeans, withMeans);
        Assert.Equal(centersA, centersB);
    }

    [Fact]
    public void AMeansSpanOfTheWrongLength_IsRefused()
    {
        var values = new double[65];
        var columns = new MinMax[8];
        var centers = new double[8];

        Assert.Throws<ArgumentException>(() =>
        {
            var wrong = new double[4];
            SpectrumDecimator.DecimateLogWithCenters(values, columns, centers, 1, wrong);
        });
    }
}
