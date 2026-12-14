using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The 1 kHz density leaves the mains line out whatever Exclude mains hum says. 1000 Hz is the 20th
/// harmonic of 50 Hz, so on a DUT with hum the column holding it read the line: 221 nV/√Hz on a
/// push-pull EL84 whose noise between the lines there is ~55 (2026-12-14). The curve itself keeps the
/// line unless the switch is on.
/// </summary>
public class InputNoiseSpotReadingTests
{
    private const double RateHz = 48_000.0;
    private const int FftSize = 65_536;
    private const double FloorV2PerHz = 1e-15;

    private static (double[] Psd, double BinSizeHz, MainsNotch Mains) HumOverAFlatFloor()
    {
        double binSizeHz = RateHz / FftSize;
        var psd = new double[FftSize / 2 + 1];
        Array.Fill(psd, FloorV2PerHz);

        // A hum line at 1000 Hz, 40 dB over the floor, spread over the Hann main lobe.
        int line = (int)Math.Round(1000.0 / binSizeHz);
        for (int k = line - 1; k <= line + 1; k++)
            psd[k] = FloorV2PerHz * 1e4;

        var sums = new WindowSums(FftSize / 2.0, 3.0 * FftSize / 8.0, FftSize);
        Assert.True(MainsNotch.TryCreate(50.0, binSizeHz, sums, out var mains));
        return (psd, binSizeHz, mains);
    }

    private static Tonebench.Data.InputNoiseChannel Solve(MainsNotch notch, MainsNotch spotNotch)
    {
        var (psd, binSizeHz, _) = HumOverAFlatFloor();
        var edges = InputReferredNoise.ColumnEdges(20.0, 20_000.0, InputNoiseRequest.ColumnsPerOctave);
        return InputNoiseSolver.Solve(
            [20.0, 20_000.0], [0.0, 0.0], psd, binSizeHz, null, edges, 20.0, 20_000.0, -46.0, notch, spotNotch);
    }

    [Fact]
    public void TheOneKilohertzDensity_LeavesTheMainsLineOut_WithExcludeMainsOff()
    {
        var (_, _, mains) = HumOverAFlatFloor();
        double floorDbv = 10.0 * Math.Log10(FloorV2PerHz);

        var withLine = Solve(MainsNotch.None, MainsNotch.None);
        var spotNotched = Solve(MainsNotch.None, mains);

        // Without the spot notch the line lifts the reading well clear of the floor...
        Assert.True(withLine.Readings!.EinDensityAt1kDbv > floorDbv + 10.0);

        // ...with it the reading is the floor, and so is the noise resistance taken from it.
        Assert.Equal(floorDbv, spotNotched.Readings!.EinDensityAt1kDbv!.Value, 0.01);
        Assert.Equal(
            InputReferredNoise.EquivalentNoiseResistanceOhms(FloorV2PerHz),
            spotNotched.Readings.NoiseResistanceOhms!.Value,
            InputReferredNoise.EquivalentNoiseResistanceOhms(FloorV2PerHz) * 1e-3);

        // The curve keeps its line: only the spot reading leaves it out.
        Assert.Equal(withLine.InputDbv, spotNotched.InputDbv);
    }

    [Fact]
    public void WithExcludeMainsOn_TheSpotReadingIsTheCurvesOwnColumn()
    {
        var (_, _, mains) = HumOverAFlatFloor();
        var excluded = Solve(mains, mains);
        int at1k = InputNoiseSolver.ColumnHolding(
            InputReferredNoise.ColumnEdges(20.0, 20_000.0, InputNoiseRequest.ColumnsPerOctave), InputNoiseRequest.ReferenceHz);

        Assert.Equal(excluded.InputDbv[at1k]!.Value, excluded.Readings!.EinDensityAt1kDbv!.Value, 1e-9);
    }
}
