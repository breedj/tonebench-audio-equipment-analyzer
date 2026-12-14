using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// One input's noise capture and gain points turned into its curves and readings -- the arithmetic
/// of <see cref="InputReferredNoise"/> applied to what <see cref="InputNoiseRunner"/> measured, kept
/// apart from the runner so it can be fed a known density and a known gain.
/// </summary>
internal static class InputNoiseSolver
{
    /// <summary>
    /// A capture's averaged amplitude trace as a PSD, V²/Hz -- the conversion <c>ReanalyseRetained</c>
    /// makes. <b>The amplitude power is the peak amplitude squared, A², twice the RMS power dBV names</b>:
    /// <see cref="PsdSpectrum.FromAmplitudePower"/> is the inverse of <c>A = 2|X|/S1</c>, and feeding
    /// it 10^(dBV/10) reads every density 3.01 dB low -- which is how this was first written.
    /// </summary>
    public static double[] PsdOf(SpectrumSnapshot snapshot)
    {
        var amplitudePower = new double[snapshot.Dbv.Length];
        for (int k = 0; k < amplitudePower.Length; k++)
        {
            double dbv = snapshot.Dbv[k];
            amplitudePower[k] = double.IsFinite(dbv) ? 2.0 * Math.Pow(10.0, dbv / 10.0) : 0.0;
        }

        var psd = new double[amplitudePower.Length];
        PsdSpectrum.FromAmplitudePower(amplitudePower, snapshot.SampleRateHz, snapshot.BinSizeHz, snapshot.Sums, psd);
        return psd;
    }

    /// <summary>The bins a mains notch covers at this capture's resolution, or none.</summary>
    public static MainsNotch NotchFor(SpectrumSnapshot snapshot, double? mainsHz) =>
        mainsHz is { } hz && MainsNotch.TryCreate(hz, snapshot.BinSizeHz, snapshot.Sums, out var notch) ? notch : MainsNotch.None;

    /// <param name="gainFreqHz">The stepped points, ascending.</param>
    /// <param name="gainDb">The gain at each, null where its tone was missing.</param>
    /// <param name="psd">The output noise, V²/Hz per bin.</param>
    /// <param name="floorPsd">The analyzer's own floor on this input at the same range, or null.</param>
    /// <param name="notch">The mains lines left out of the curve and the integrals: the bench's mains under Exclude mains hum, else none.</param>
    /// <param name="spotNotch">
    /// The mains lines left out of the 1 kHz density and the noise resistance read from it, <b>whatever
    /// Exclude mains hum says</b>. 1000 Hz is the 20th harmonic of 50 Hz, and the 1/12-octave column
    /// holding it holds 1020 Hz on a 60 Hz bench, so on a DUT with hum the spot reading was the hum
    /// line's: 221 nV/√Hz on a push-pull EL84 whose noise between the lines there is ~55. A spot
    /// density is a figure about the DUT's random noise, so it never includes a line.
    /// </param>
    public static InputNoiseChannel Solve(
        IReadOnlyList<double> gainFreqHz,
        IReadOnlyList<double?> gainDb,
        double[] psd,
        double binSizeHz,
        double[]? floorPsd,
        IReadOnlyList<double> edges,
        double bandLowHz,
        double bandHighHz,
        double nominalInputDbv,
        MainsNotch notch,
        MainsNotch spotNotch = default)
    {
        var centres = InputReferredNoise.ColumnCentres(edges);
        double[] gains = [.. gainDb.Select(g => g ?? double.NaN)];

        var outputColumns = InputReferredNoise.ColumnDensities(psd, binSizeHz, edges, notch);
        var inputColumns = InputReferredNoise.ReferToInput(outputColumns, centres, gainFreqHz, gains);
        double[]? floorColumns = floorPsd is null ? null : InputReferredNoise.ColumnDensities(floorPsd, binSizeHz, edges, notch);

        double? Integral(IWeightingCurve weighting, bool referToInput) =>
            InputReferredNoise.IntegrateV2(
                psd, binSizeHz, bandLowHz, bandHighHz, weighting, referToInput, gainFreqHz, gains, edges, outputColumns, notch);

        double? outputFlat = Dbv(Integral(FlatWeighting.Instance, false));
        double? outputA = Dbv(Integral(AWeighting.Instance, false));
        double? einFlat = Dbv(Integral(FlatWeighting.Instance, true));
        double? einA = Dbv(Integral(AWeighting.Instance, true));
        double? gainAt1k = InputReferredNoise.GainDbAt(gainFreqHz, gains, InputNoiseRequest.ReferenceHz);

        int at1k = ColumnHolding(edges, InputNoiseRequest.ReferenceHz);
        double spotV2 = at1k >= 0 ? SpotDensity(psd, binSizeHz, edges, at1k, centres, gainFreqHz, gains, notch, spotNotch) : double.NaN;
        double? einDensityAt1k = DensityDbv(spotV2);

        double? referred = outputFlat is { } o && gainAt1k is { } g ? o - g : null;
        double? referredA = outputA is { } oa && gainAt1k is { } ga ? oa - ga : null;

        int? nearFloor = null;
        if (floorColumns is not null)
        {
            nearFloor = 0;
            for (int c = 0; c < outputColumns.Length; c++)
            {
                if (double.IsFinite(outputColumns[c]) && double.IsFinite(floorColumns[c]) && floorColumns[c] > 0.0
                    && 10.0 * Math.Log10(outputColumns[c] / floorColumns[c]) < InputNoiseRequest.NearFloorDb)
                {
                    nearFloor++;
                }
            }
        }

        var readings = new InputNoiseReadings(
            gainAt1k,
            outputFlat,
            outputA,
            einFlat,
            einA,
            einDensityAt1k,
            referred,
            referredA,
            referred is { } r ? nominalInputDbv - r : null,
            referredA is { } ra ? nominalInputDbv - ra : null,
            double.IsFinite(spotV2) && spotV2 > 0.0 ? InputReferredNoise.EquivalentNoiseResistanceOhms(spotV2) : null,
            nearFloor);

        return new InputNoiseChannel(
            gainFreqHz,
            gainDb,
            [.. outputColumns.Select(DensityDbv)],
            [.. inputColumns.Select(DensityDbv)],
            floorColumns is null ? [] : [.. floorColumns.Select(DensityDbv)],
            readings);
    }

    /// <summary>
    /// The input-referred density of one column with the mains lines left out: <paramref name="notch"/>
    /// where it is in force (the curve's own column, then), else <paramref name="spotNotch"/>. A column
    /// the notch would empty -- a resolution too coarse for one -- keeps its lines rather than reading nothing.
    /// </summary>
    private static double SpotDensity(
        double[] psd, double binSizeHz, IReadOnlyList<double> edges, int column, double[] centres,
        IReadOnlyList<double> gainFreqHz, double[] gains, MainsNotch notch, MainsNotch spotNotch)
    {
        var columnEdges = new[] { edges[column], edges[column + 1] };
        var output = InputReferredNoise.ColumnDensities(psd, binSizeHz, columnEdges, notch.FrequencyHz > 0.0 ? notch : spotNotch);
        if (!double.IsFinite(output[0]))
            output = InputReferredNoise.ColumnDensities(psd, binSizeHz, columnEdges, notch);

        return InputReferredNoise.ReferToInput(output, [centres[column]], gainFreqHz, gains)[0];
    }

    /// <summary>The index of the column whose edges hold <paramref name="freqHz"/>, or −1.</summary>
    internal static int ColumnHolding(IReadOnlyList<double> edges, double freqHz)
    {
        for (int c = 0; c < edges.Count - 1; c++)
        {
            if (freqHz >= edges[c] && freqHz < edges[c + 1])
                return c;
        }

        return -1;
    }

    private static double? Dbv(double? powerV2) =>
        powerV2 is { } p && p > 0.0 && double.IsFinite(p) ? InputReferredNoise.ToDbv(p) : null;

    private static double? DensityDbv(double v2PerHz) =>
        v2PerHz > 0.0 && double.IsFinite(v2PerHz) ? 10.0 * Math.Log10(v2PerHz) : null;
}
