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
        MainsNotch notch)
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
        double? einDensityAt1k = at1k >= 0 ? DensityDbv(inputColumns[at1k]) : null;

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
            at1k >= 0 && double.IsFinite(inputColumns[at1k]) ? InputReferredNoise.EquivalentNoiseResistanceOhms(inputColumns[at1k]) : null,
            nearFloor);

        return new InputNoiseChannel(
            gainFreqHz,
            gainDb,
            [.. outputColumns.Select(DensityDbv)],
            [.. inputColumns.Select(DensityDbv)],
            floorColumns is null ? [] : [.. floorColumns.Select(DensityDbv)],
            readings);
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
