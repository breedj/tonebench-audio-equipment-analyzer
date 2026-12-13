namespace Tonebench.Dsp.Tests;

/// <summary>
/// Every case is a closed form: a flat or known density through a known gain curve, so the referred
/// density and the integrals can be checked against arithmetic rather than a reference implementation.
/// </summary>
public class InputReferredNoiseTests
{
    private const double BinHz = 0.5;
    private const int Bins = 48001; // 0 .. 24 kHz

    private static double[] Flat(double densityV2PerHz)
    {
        var psd = new double[Bins];
        Array.Fill(psd, densityV2PerHz);
        return psd;
    }

    private static readonly double[] GainHz = [20.0, 200.0, 2000.0, 20000.0];

    [Fact]
    public void ColumnEdges_SplitTheBandIntoEqualLogSteps_EndingExactlyAtTheTop()
    {
        var edges = InputReferredNoise.ColumnEdges(20.0, 20000.0, 3);
        Assert.Equal(31, edges.Length); // 9.97 octaves at 3 to the octave -> 30 columns
        Assert.Equal(20.0, edges[0]);
        Assert.Equal(20000.0, edges[^1]);
        double ratio = edges[1] / edges[0];
        for (int i = 1; i < edges.Length; i++)
            Assert.Equal(ratio, edges[i] / edges[i - 1], 9);
    }

    [Fact]
    public void ColumnDensity_IsThePowerMean_NotTheMeanOfDecibels()
    {
        // Alternate bins at 1 and 9 nV²... a dB mean would read the geometric mean, 3.
        var psd = new double[Bins];
        for (int k = 0; k < Bins; k++)
            psd[k] = k % 2 == 0 ? 1e-18 : 9e-18;

        var edges = InputReferredNoise.ColumnEdges(1000.0, 2000.0, 1);
        double density = InputReferredNoise.ColumnDensities(psd, BinHz, edges)[0];
        Assert.Equal(5.0, density * 1e18, 12);
    }

    [Fact]
    public void Gain_IsInterpolatedLinearlyInDbAgainstLogFrequency_AndAbsentOutsideThePoints()
    {
        // A 20 dB/decade slope: 0, 20, 40, 60 dB at the four decades.
        double[] gainDb = [0.0, 20.0, 40.0, 60.0];
        Assert.Equal(20.0, InputReferredNoise.GainDbAt(GainHz, gainDb, 200.0)!.Value, 12);
        Assert.Equal(30.0, InputReferredNoise.GainDbAt(GainHz, gainDb, Math.Sqrt(200.0 * 2000.0))!.Value, 9);
        Assert.Null(InputReferredNoise.GainDbAt(GainHz, gainDb, 19.0));
        Assert.Null(InputReferredNoise.GainDbAt(GainHz, gainDb, 21000.0));
        Assert.Null(InputReferredNoise.GainDbAt(GainHz, [0.0, double.NaN, 40.0, 60.0], 100.0));
    }

    [Fact]
    public void WhiteNoiseOfKnownDensity_ThroughAKnownGain_IsReferredBackToTheDensityThatWasPutIn()
    {
        // The input density, white, through a gain that rises 20 dB a decade: what comes out is
        // density x |G|^2, and dividing by the same gain must give the density back in every column.
        const double inputV2PerHz = 1e-17; // 3.16 nV/sqrt(Hz)
        double[] gainDb = [0.0, 20.0, 40.0, 60.0];
        var output = new double[Bins];
        for (int k = 1; k < Bins; k++)
        {
            double f = k * BinHz;
            double? g = InputReferredNoise.GainDbAt(GainHz, gainDb, f);
            output[k] = g is { } gain ? inputV2PerHz * Math.Pow(10.0, gain / 10.0) : 0.0;
        }

        var edges = InputReferredNoise.ColumnEdges(25.0, 19000.0, 6);
        var centres = InputReferredNoise.ColumnCentres(edges);
        var referred = InputReferredNoise.ReferToInput(
            InputReferredNoise.ColumnDensities(output, BinHz, edges), centres, GainHz, gainDb);

        // Within a column the gain moves, so the power mean of a rising output divided by the gain
        // at the centre is not exact: over linear bins a 1/6-octave column of a 20 dB/decade slope
        // reads (r^3 - 1) / (3r(r - 1)) high, 0.018 dB, and the bottom columns -- six bins wide --
        // a little more for where their edges fall. Neither is a fault of the referral.
        var errorsDb = referred.Select(d => 10.0 * Math.Log10(d / inputV2PerHz)).ToArray();
        foreach (double e in errorsDb)
            Assert.InRange(e, -0.1, 0.1);
        Assert.InRange(errorsDb.OrderBy(e => e).ElementAt(errorsDb.Length / 2), 0.0, 0.03);

        double? integral = InputReferredNoise.IntegrateV2(
            output, BinHz, 20.0, 20000.0, FlatWeighting.Instance, referToInput: true, GainHz, gainDb, edges, referred);
        Assert.Equal(inputV2PerHz * (20000.0 - 20.0), integral!.Value, 1e-3 * inputV2PerHz * 20000.0);
    }

    [Fact]
    public void AWeightedWhiteNoise_IsTheClosedFormIntegralOfTheCurve()
    {
        // White noise, unity gain: the A-weighted power over 20 Hz-20 kHz is the density times the
        // integral of the A curve's power gain, done here by the trapezium at 0.01 Hz.
        const double densityV2PerHz = 1e-16;
        var psd = Flat(densityV2PerHz);
        double[] unity = [0.0, 0.0, 0.0, 0.0];
        var edges = InputReferredNoise.ColumnEdges(20.0, 20000.0, 3);

        double? weighted = InputReferredNoise.IntegrateV2(
            psd, BinHz, 20.0, 20000.0, AWeighting.Instance, referToInput: true, GainHz, unity, edges, []);

        double reference = 0.0;
        for (double f = 20.0; f < 20000.0; f += 0.01)
            reference += Math.Pow(10.0, AWeighting.Instance.GainDb(f) / 10.0) * 0.01;
        reference *= densityV2PerHz;

        // The bin sum and the fine trapezium differ by the bin edges' sampling of the curve.
        Assert.InRange(weighted!.Value / reference, 0.999, 1.001);
        // And A-weighting white noise over the audio band reads about 2.3 dB below flat, the
        // well-known figure; nothing here depends on that, it says the curve is the one meant.
        double flat = densityV2PerHz * (20000.0 - 20.0);
        Assert.InRange(10.0 * Math.Log10(weighted.Value / flat), -2.6, -1.9);
    }

    [Fact]
    public void AnIntegralReachingPastTheGainPass_HasNoInputReferredFigure()
    {
        double[] unity = [0.0, 0.0, 0.0, 0.0];
        var edges = InputReferredNoise.ColumnEdges(10.0, 22000.0, 3);
        Assert.Null(InputReferredNoise.IntegrateV2(
            Flat(1e-16), BinHz, 10.0, 22000.0, FlatWeighting.Instance, referToInput: true, GainHz, unity, edges, []));

        // The output-referred integral needs no gain and is there.
        Assert.NotNull(InputReferredNoise.IntegrateV2(
            Flat(1e-16), BinHz, 10.0, 22000.0, FlatWeighting.Instance, referToInput: false, [], [], edges, []));
    }

    [Fact]
    public void AMainsNotch_IsFilledWithItsColumnsOwnDensity_SoAFlatFloorIntegratesTheSame()
    {
        // A flat floor with 50 Hz lines on top: notched, the lines go and the floor under them is
        // put back from the column's other bins, so the integral is the floor's own.
        const double floor = 1e-16;
        var psd = Flat(floor);
        for (int h = 1; h * 50.0 < 24000.0; h++)
            psd[(int)Math.Round(h * 50.0 / BinHz)] = 1e-9;

        var sums = Window.Get(WindowType.Hann, 96000).Sums;
        Assert.True(MainsNotch.TryCreate(50.0, BinHz, sums, out var notch));

        var edges = InputReferredNoise.ColumnEdges(20.0, 20000.0, 3);
        var columns = InputReferredNoise.ColumnDensities(psd, BinHz, edges, notch);
        foreach (double c in columns)
            Assert.Equal(1.0, c / floor, 12);

        double? integral = InputReferredNoise.IntegrateV2(
            psd, BinHz, 20.0, 20000.0, FlatWeighting.Instance, referToInput: false, [], [], edges, columns, notch);
        Assert.Equal(floor * (20000.0 - 20.0), integral!.Value, 1e-3 * floor * 20000.0);
    }

    [Fact]
    public void TheEquivalentNoiseResistance_OfA47kOhmResistorsOwnNoise_Is47kOhm()
    {
        double density = 4.0 * InputReferredNoise.BoltzmannJPerK * InputReferredNoise.ReferenceTemperatureK * 47000.0;
        Assert.Equal(47000.0, InputReferredNoise.EquivalentNoiseResistanceOhms(density), 6);
        // 27.4 nV/sqrt(Hz) at 290 K -- the 27.6 usually quoted is the same resistor at 300 K.
        Assert.InRange(Math.Sqrt(density) * 1e9, 27.40, 27.48);
    }
}
