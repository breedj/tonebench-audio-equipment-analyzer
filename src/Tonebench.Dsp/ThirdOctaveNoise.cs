namespace Tonebench.Dsp;

/// <summary>
/// The noise in each one-third-octave band of a spectrum, with the tone and every harmonic of it
/// left out: the reading noise modulation is made of.
///
/// <para><b>Noise modulation</b> is a noise floor that moves with the signal -- an undithered
/// converter whose error follows the waveform, a class-B stage whose crossover noise depends on
/// where the signal sits, a compander that lifts the floor behind a loud note. It is read by playing
/// one tone at a series of levels and measuring the noise in each band at each level; the noise
/// modulation is how far any one band moves. A tone and its harmonics are in that spectrum too, and
/// they move with the level by definition, so every one of them is cut out before the bands are
/// summed -- otherwise a DUT's ordinary distortion would read as noise modulation.</para>
///
/// <para><b>Cut out, then scaled back up.</b> A band's level is the mean power of the bins kept,
/// times the bins the band holds: the noise that lay under the cut-out lines is restored at the
/// density of the noise around it, so a band with half its bins cut out does not read 3 dB low.
/// The width cut out around each line is the DC guard's (<see cref="WindowSums.DcGuardBins"/>), the
/// distance past a line's main lobe at which its leakage is gone, so it is window-aware.</para>
///
/// <para>Levels are band powers in dBV: the per-bin RMS of an amplitude-normalised spectrum squared
/// and divided by the window's ENBW in bins, which turns a coherent-tone scale into a noise one.
/// The bands are the IEC base-ten centres from 20 Hz to 20 kHz, 31 of them.</para>
/// </summary>
public static class ThirdOctaveNoise
{
    /// <summary>The 31 one-third-octave centres, 1000 · 10^(n/10) for n = −17 … 13: 19.95 Hz to 19.95 kHz.</summary>
    public static readonly IReadOnlyList<double> CentresHz =
        Enumerable.Range(-17, 31).Select(n => 1000.0 * Math.Pow(10.0, n / 10.0)).ToArray();

    /// <summary>A band's lower edge: half a third of an octave below its centre (base ten).</summary>
    public static double LowerEdgeHz(double centreHz) => centreHz * Math.Pow(10.0, -0.05);

    /// <summary>A band's upper edge.</summary>
    public static double UpperEdgeHz(double centreHz) => centreHz * Math.Pow(10.0, 0.05);

    /// <summary>
    /// The band levels of one spectrum.
    /// </summary>
    /// <param name="binDbv">Each bin's level in dBV, coherent-tone normalised (A = 2|X|/S1, then RMS).</param>
    /// <param name="binSizeHz">The bin width.</param>
    /// <param name="sums">The window the spectrum was taken with: its ENBW and its DC guard.</param>
    /// <param name="toneHz">The tone played, as the analyzer located it; 0 or less cuts out nothing but DC.</param>
    public static NoiseBands Measure(ReadOnlySpan<double> binDbv, double binSizeHz, WindowSums sums, double toneHz)
    {
        int guard = sums.DcGuardBins;
        double enbwBins = sums.EnbwBins;
        var levels = new double?[CentresHz.Count];
        var kept = new int[CentresHz.Count];

        for (int b = 0; b < CentresHz.Count; b++)
        {
            int lo = Math.Max(guard, (int)Math.Ceiling(LowerEdgeHz(CentresHz[b]) / binSizeHz));
            int hi = Math.Min(binDbv.Length - 1, (int)Math.Ceiling(UpperEdgeHz(CentresHz[b]) / binSizeHz) - 1);
            if (hi < lo)
                continue;

            double sum = 0.0;
            int count = 0;
            for (int k = lo; k <= hi; k++)
            {
                if (NearALine(k, binSizeHz, toneHz, guard))
                    continue;
                sum += Math.Pow(10.0, binDbv[k] / 10.0);
                count++;
            }

            kept[b] = count;
            if (count == 0)
                continue;

            int total = hi - lo + 1;
            double power = sum / count * total / enbwBins;
            levels[b] = 10.0 * Math.Log10(Math.Max(power, 1e-30));
        }

        return new NoiseBands(levels, kept, enbwBins);
    }

    /// <summary>Whether bin <paramref name="k"/> lies within <paramref name="guard"/> bins of the tone or a harmonic of it.</summary>
    private static bool NearALine(int k, double binSizeHz, double toneHz, int guard)
    {
        if (toneHz <= 0.0)
            return false;

        double toneBins = toneHz / binSizeHz;
        // The nearest harmonic order to this bin, and the one either side of it: the lobes are at
        // most 2·guard wide, so a harmonic further than one order away cannot reach.
        long nearest = (long)Math.Round(k / toneBins);
        for (long order = Math.Max(1, nearest - 1); order <= nearest + 1; order++)
        {
            if (Math.Abs(k - Math.Round(order * toneBins)) <= guard)
                return true;
        }
        return false;
    }
}

/// <summary>
/// One spectrum's one-third-octave noise: a level per band of <see cref="ThirdOctaveNoise.CentresHz"/>,
/// null where the band holds no bin that was kept, and how many bins each was read from.
/// <b>Null, never NaN</b>: this rides on the sweep status, which a NaN truncates.
/// </summary>
/// <param name="Dbv">Band power in dBV, one per centre.</param>
/// <param name="Bins">The bins each band was read from, after the tone's lines were cut out.</param>
/// <param name="EnbwBins">The window's equivalent noise bandwidth in bins, for an estimate of how much a band scatters.</param>
public sealed record NoiseBands(IReadOnlyList<double?> Dbv, IReadOnlyList<int> Bins, double EnbwBins);
