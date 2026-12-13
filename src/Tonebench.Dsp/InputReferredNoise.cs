namespace Tonebench.Dsp;

/// <summary>
/// A DUT's noise referred to its input: the output noise density, measured with the input shorted,
/// divided point by point by the gain measured at those frequencies. Pure arithmetic on a PSD and a
/// gain curve, so it can be checked against closed forms -- the runner only supplies the two.
///
/// <para><b>Power means, never dB means.</b> A column's density is the mean of its bins' V²/Hz, which
/// is what a noise density <i>is</i>; a mean of their decibels reads 2.5 dB low on noise whose bins
/// are chi-square distributed, as every averaged-periodogram bin is.</para>
///
/// <para><b>The gain is interpolated in log frequency, linearly in dB</b>, between the stepped
/// points it was measured at, and is <i>absent</i> outside them: a column the gain pass never reached
/// has no input-referred figure rather than one extrapolated from the nearest point, which on a
/// phono stage's 6 dB/octave slopes would be wrong by the octave.</para>
///
/// <para><b>An integral fills the bins the mains notch removed</b> with the density of their own
/// column, taken over that column's other bins -- adding back the noise the notch cut out from
/// under the hum rather than scaling the whole band, which inflates anything that is not flat (the
/// FFT screen's rule; see SpectrumMetrics).</para>
/// </summary>
public static class InputReferredNoise
{
    /// <summary>Boltzmann's constant, J/K.</summary>
    public const double BoltzmannJPerK = 1.380649e-23;

    /// <summary>The reference temperature for a noise resistance, K -- IEC's 290 K.</summary>
    public const double ReferenceTemperatureK = 290.0;

    /// <summary>dBu is dBV plus this: 20·log10(1 / 0.7746).</summary>
    public const double DbuOverDbv = 2.2184874961635637;

    /// <summary>
    /// The edges of a log-frequency column grid from <paramref name="lowHz"/> to
    /// <paramref name="highHz"/>, <paramref name="perOctave"/> columns to the octave; the last column
    /// ends exactly at <paramref name="highHz"/>. Columns = edges − 1.
    /// </summary>
    public static double[] ColumnEdges(double lowHz, double highHz, int perOctave)
    {
        if (!(lowHz > 0.0) || !(highHz > lowHz))
            throw new ArgumentOutOfRangeException(nameof(highHz), "The band must run upwards from above 0 Hz.");
        if (perOctave < 1)
            throw new ArgumentOutOfRangeException(nameof(perOctave), "At least one column to the octave.");

        int count = Math.Max(1, (int)Math.Ceiling(perOctave * Math.Log2(highHz / lowHz) - 1e-9));
        var edges = new double[count + 1];
        for (int i = 0; i <= count; i++)
            edges[i] = lowHz * Math.Pow(highHz / lowHz, (double)i / count);
        edges[count] = highHz;
        return edges;
    }

    /// <summary>Each column's centre, geometric -- what a column's figure is plotted against.</summary>
    public static double[] ColumnCentres(IReadOnlyList<double> edges)
    {
        var centres = new double[edges.Count - 1];
        for (int i = 0; i < centres.Length; i++)
            centres[i] = Math.Sqrt(edges[i] * edges[i + 1]);
        return centres;
    }

    /// <summary>
    /// The power mean of the PSD over each column, V²/Hz, the bins the notch covers left out. A column
    /// narrower than a bin takes the bin its centre falls in; a column whose every bin is notched, or
    /// that lies above the spectrum, is NaN.
    /// </summary>
    public static double[] ColumnDensities(ReadOnlySpan<double> psdV2PerHz, double binSizeHz, IReadOnlyList<double> edges, MainsNotch notch = default)
    {
        var densities = new double[edges.Count - 1];
        for (int c = 0; c < densities.Length; c++)
        {
            int lo = (int)Math.Ceiling(edges[c] / binSizeHz);
            int hi = (int)Math.Ceiling(edges[c + 1] / binSizeHz) - 1;
            if (hi < lo)
            {
                int centre = (int)Math.Round(Math.Sqrt(edges[c] * edges[c + 1]) / binSizeHz);
                lo = hi = centre;
            }

            double sum = 0.0;
            int n = 0;
            for (int k = Math.Max(lo, 1); k <= hi && k < psdV2PerHz.Length; k++)
            {
                if (notch.Covers(k))
                    continue;
                sum += psdV2PerHz[k];
                n++;
            }

            densities[c] = n > 0 ? sum / n : double.NaN;
        }

        return densities;
    }

    /// <summary>
    /// The gain at <paramref name="freqHz"/>, dB, interpolated linearly in dB against log frequency
    /// between the measured points (ascending), or null outside them or where a neighbour is not
    /// finite. Exactly a measured point's figure at its own frequency.
    /// </summary>
    public static double? GainDbAt(IReadOnlyList<double> pointFreqHz, IReadOnlyList<double> pointGainDb, double freqHz)
    {
        int n = pointFreqHz.Count;
        if (n == 0 || !(freqHz > 0.0))
            return null;

        const double slack = 1e-9;
        if (freqHz < pointFreqHz[0] * (1.0 - slack) || freqHz > pointFreqHz[n - 1] * (1.0 + slack))
            return null;

        if (n == 1)
            return double.IsFinite(pointGainDb[0]) ? pointGainDb[0] : null;

        int i = 0;
        while (i < n - 2 && freqHz > pointFreqHz[i + 1])
            i++;

        double a = pointGainDb[i], b = pointGainDb[i + 1];
        if (!double.IsFinite(a) || !double.IsFinite(b))
            return null;

        double t = Math.Log(freqHz / pointFreqHz[i]) / Math.Log(pointFreqHz[i + 1] / pointFreqHz[i]);
        return a + (Math.Clamp(t, 0.0, 1.0) * (b - a));
    }

    /// <summary>
    /// The input-referred density of each column, V²/Hz: the output density over the gain's power at
    /// the column's centre. NaN where either is absent.
    /// </summary>
    public static double[] ReferToInput(
        IReadOnlyList<double> outputV2PerHz, IReadOnlyList<double> centresHz,
        IReadOnlyList<double> pointFreqHz, IReadOnlyList<double> pointGainDb)
    {
        var input = new double[outputV2PerHz.Count];
        for (int c = 0; c < input.Length; c++)
        {
            double? gainDb = GainDbAt(pointFreqHz, pointGainDb, centresHz[c]);
            input[c] = gainDb is { } g && double.IsFinite(outputV2PerHz[c])
                ? outputV2PerHz[c] / Math.Pow(10.0, g / 10.0)
                : double.NaN;
        }

        return input;
    }

    /// <summary>
    /// The noise power over [<paramref name="lowHz"/>, <paramref name="highHz"/>], V², integrated bin
    /// by bin: each bin's density divided by the gain's power there when <paramref name="referToInput"/>,
    /// times the weighting's power gain, times the bin width. A notched bin contributes its column's
    /// density instead of its own (see the class remarks). Null when any bin in the band has no gain --
    /// a band reaching past the gain pass has no input-referred integral -- or nothing to integrate.
    /// </summary>
    public static double? IntegrateV2(
        ReadOnlySpan<double> psdV2PerHz, double binSizeHz, double lowHz, double highHz,
        IWeightingCurve weighting, bool referToInput,
        IReadOnlyList<double> pointFreqHz, IReadOnlyList<double> pointGainDb,
        IReadOnlyList<double> edges, IReadOnlyList<double> columnV2PerHz, MainsNotch notch = default)
    {
        int lo = Math.Max(1, (int)Math.Ceiling(lowHz / binSizeHz));
        int hi = Math.Min(psdV2PerHz.Length - 1, (int)Math.Floor(highHz / binSizeHz));
        if (hi < lo)
            return null;

        double sum = 0.0;
        int column = 0;
        for (int k = lo; k <= hi; k++)
        {
            double f = k * binSizeHz;
            double density = psdV2PerHz[k];
            if (notch.Covers(k))
            {
                while (column < columnV2PerHz.Count - 1 && f >= edges[column + 1])
                    column++;
                density = column < columnV2PerHz.Count && double.IsFinite(columnV2PerHz[column]) ? columnV2PerHz[column] : 0.0;
            }

            if (referToInput)
            {
                if (GainDbAt(pointFreqHz, pointGainDb, f) is not { } g)
                    return null;
                density /= Math.Pow(10.0, g / 10.0);
            }

            double w = weighting.GainDb(f);
            sum += density * (double.IsNegativeInfinity(w) ? 0.0 : Math.Pow(10.0, w / 10.0)) * binSizeHz;
        }

        return sum;
    }

    /// <summary>A power in V² as an RMS level in dBV; −∞ for none.</summary>
    public static double ToDbv(double powerV2) => powerV2 > 0.0 ? 10.0 * Math.Log10(powerV2) : double.NegativeInfinity;

    /// <summary>
    /// The resistance whose thermal noise is <paramref name="densityV2PerHz"/>: e²/(4kT) at the
    /// reference temperature, Ω. What a phono stage's noise is quoted against -- a 47 kΩ input is
    /// 27.4 nV/√Hz of its own at 290 K.
    /// </summary>
    public static double EquivalentNoiseResistanceOhms(double densityV2PerHz) =>
        densityV2PerHz / (4.0 * BoltzmannJPerK * ReferenceTemperatureK);
}
