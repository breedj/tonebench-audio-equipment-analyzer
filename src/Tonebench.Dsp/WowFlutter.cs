using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp;

/// <summary>The figures a wow and flutter run reports. Every percentage is of the mean frequency; null where the run is too short or holds too little valid signal to say.</summary>
/// <param name="MeanFrequencyHz">The carrier's mean frequency over the valid samples.</param>
/// <param name="SpeedErrorPercent">How far that mean is from the nominal carrier, signed (fast is positive).</param>
/// <param name="DriftPercent">Half the peak-to-peak swing of the deviation below 0.2 Hz: the slow speed wander.</param>
/// <param name="Weighted2SigmaPercent">AES6: the level the weighted deviation exceeds no more than 5 % of the time.</param>
/// <param name="WeightedRmsPercent">JIS C 5551 / NAB: the RMS of the weighted deviation.</param>
/// <param name="WeightedPeakPercent">The largest weighted deviation, either sign.</param>
/// <param name="UnweightedPeakPercent">The largest deviation in the 0.2-200 Hz band, either sign.</param>
/// <param name="UnweightedRmsPercent">The RMS of the deviation in the 0.2-200 Hz band.</param>
/// <param name="WowRmsPercent">The RMS of the unweighted deviation between 0.5 and 6 Hz.</param>
/// <param name="FlutterRmsPercent">The RMS of the unweighted deviation between 6 and 200 Hz.</param>
/// <param name="AnalysedSeconds">How much of the run the statistics are taken over (after the settle, outside every dropout's guard).</param>
/// <param name="InvalidSeconds">How much of the run had no reading at all.</param>
/// <param name="Dropouts">How many separate spans without a reading came after the first reading.</param>
public sealed record WowFlutterReadings(
    double? MeanFrequencyHz,
    double? SpeedErrorPercent,
    double? DriftPercent,
    double? Weighted2SigmaPercent,
    double? WeightedRmsPercent,
    double? WeightedPeakPercent,
    double? UnweightedPeakPercent,
    double? UnweightedRmsPercent,
    double? WowRmsPercent,
    double? FlutterRmsPercent,
    double AnalysedSeconds,
    double InvalidSeconds,
    int Dropouts);

/// <summary>One line of the flutter spectrum: a frequency and the peak deviation it carries, % of the mean frequency.</summary>
public sealed record WowFlutterLine(double FrequencyHz, double Percent);

/// <summary>
/// Everything one analysis produces. The series are per sample of the deviation signal, in %, NaN
/// where there was no reading; the spectrum is on a log grid of columns, each the largest line in it.
/// </summary>
public sealed record WowFlutterAnalysis(
    WowFlutterReadings Readings,
    double[] Unweighted,
    double[] Weighted,
    double[] Drift,
    double[] SpectrumHz,
    double[] SpectrumPercent,
    IReadOnlyList<WowFlutterLine> Peaks,
    double SpectrumResolutionHz);

/// <summary>
/// Wow and flutter from a deviation signal (see <see cref="FrequencyDemodulator"/>): speed error,
/// drift, the weighted readings of AES6 and JIS, the unweighted ones, the wow / flutter split, and
/// the spectrum of the deviation that names the rotating part at fault.
///
/// <para><b>The weighting is CCIR Rec. 409-2's table</b> (identical in 409; IEC 60386, DIN 45507
/// and AES6 use the same curve), sixteen points from 0.2 to 200 Hz with 0 dB at 4 Hz. No standard
/// publishes a prototype, so <see cref="WeightingResponse"/> is a rational function fitted to the
/// table: three zeros at the origin and one at 39.3 Hz, real poles at 1.55, 9.02 and 53.3 Hz and a
/// pole pair at 0.442 Hz, Q 0.679. It lies within 0.35 dB of every tabulated point, where the
/// standard allows ±2 dB over most of the band. It is applied in the frequency domain over the
/// whole record, so the response is the fitted one exactly at any deviation rate -- a bilinear
/// version at 1.5 kHz loses half a decibel at 200 Hz -- and a stored result re-weights to the same
/// figures as the run that produced it.</para>
///
/// <para><b>What is deliberately not here: the DIN / IEC quasi-peak meter.</b> Its dynamics are
/// specified only by a pulse table (10 ms reads 21 %, 30 ms 62 %, 60 ms 90 %, 100 ms and longer
/// 100 %), and neither a peak-to-peak nor a full-wave detector after this weighting meets that
/// table for any attack and decay -- a 4 Hz band-pass rings for a quarter of a second, so its
/// reading cannot be flat from 100 ms upward. The detector's structure has to come from the
/// standard's own text, which was not available; until it is, the AES6 2σ reading (the current
/// standard's replacement for it) and the JIS RMS are what is reported.</para>
///
/// <para><b>Gaps.</b> Samples without a reading are bridged (point reflections cross-faded) so the filters
/// see a continuous signal, and the bridge and <see cref="GuardSeconds"/> either side of it are
/// left out of every statistic, as are the first <see cref="SettleSeconds"/> and the last
/// <see cref="TailSeconds"/> of the run.</para>
/// </summary>
public static class WowFlutter
{
    /// <summary>
    /// The start of a run left out of the statistics while the filters settle, seconds. Set by the
    /// slowest of them, the unweighted band's 0.2 Hz high-pass: whatever is assumed before the
    /// first reading, its start-up is still 1 % of a 4 Hz deviation two seconds in and a few
    /// hundredths of one at three -- measured, the mirror image used here being the extension that
    /// does least.
    /// </summary>
    public const double SettleSeconds = 3.0;

    /// <summary>
    /// The span either side of a dropout left out of the statistics, seconds. As long as it is
    /// because of the unweighted band's 0.2 Hz corner: the bridge across a gap is not what the
    /// deviation did, and that error rings out of a 0.2 Hz high-pass over about a second.
    /// </summary>
    public const double GuardSeconds = 1.0;

    /// <summary>The end of a run left out of the statistics, seconds: the reflection the filters see past it is not the signal either.</summary>
    public const double TailSeconds = 0.5;

    /// <summary>The least analysed time a reading is given for, seconds.</summary>
    public const double MinimumAnalysedSeconds = 1.0;

    /// <summary>The lowest and highest frequency of the flutter spectrum, Hz.</summary>
    public const double SpectrumLowHz = 0.1, SpectrumHighHz = 200.0;

    /// <summary>The number of columns the spectrum is reduced to.</summary>
    public const int SpectrumColumns = 600;

    /// <summary>The CCIR 409-2 weighting table: frequency (Hz) and relative response (dB).</summary>
    public static readonly IReadOnlyList<(double Hz, double Db)> WeightingTable =
    [
        (0.2, -30.6), (0.315, -19.7), (0.4, -15.0), (0.63, -8.4), (0.8, -6.0), (1.0, -4.2),
        (1.6, -1.8), (2.0, -0.9), (4.0, 0.0), (6.3, -0.9), (10.0, -2.1), (20.0, -5.9),
        (40.0, -10.4), (63.0, -14.2), (100.0, -17.3), (200.0, -23.0),
    ];

    // The fitted prototype, Hz: see the class remarks.
    private const double ZeroHz = 39.34236;
    private static readonly double[] RealPolesHz = [9.02253, 53.3127, 1.54605];
    private const double PairHz = 0.44177, PairQ = 0.67856;
    private static readonly double WeightingNorm = 1.0 / RawWeighting(4.0).Magnitude;

    /// <summary>The weighting's complex response at <paramref name="freqHz"/>, unity magnitude at 4 Hz.</summary>
    public static Complex WeightingResponse(double freqHz) => RawWeighting(freqHz) * WeightingNorm;

    /// <summary>The weighting's gain at <paramref name="freqHz"/>, dB, 0 at 4 Hz.</summary>
    public static double WeightingDb(double freqHz) => 20.0 * Math.Log10(WeightingResponse(freqHz).Magnitude);

    private static Complex RawWeighting(double freqHz)
    {
        var s = new Complex(0.0, 2.0 * Math.PI * freqHz);
        Complex h = s * s * s * (s + (2.0 * Math.PI * ZeroHz));
        foreach (double p in RealPolesHz)
            h /= s + (2.0 * Math.PI * p);
        double w = 2.0 * Math.PI * PairHz;
        return h / ((s * s) + (s * w / PairQ) + (w * w));
    }

    /// <summary>A second-order Butterworth high-pass at <paramref name="cornerHz"/>.</summary>
    private static Complex HighPass2(double freqHz, double cornerHz)
    {
        var s = new Complex(0.0, freqHz / cornerHz);
        return s * s / ((s * s) + (Math.Sqrt(2.0) * s) + 1.0);
    }

    /// <summary>A second-order Butterworth low-pass at <paramref name="cornerHz"/>.</summary>
    private static Complex LowPass2(double freqHz, double cornerHz)
    {
        var s = new Complex(0.0, freqHz / cornerHz);
        return 1.0 / ((s * s) + (Math.Sqrt(2.0) * s) + 1.0);
    }

    /// <summary>The unweighted measurement band, 0.2 to 200 Hz, as two second-order Butterworth sections.</summary>
    public static Complex UnweightedBand(double freqHz) => HighPass2(freqHz, 0.2) * LowPass2(freqHz, 200.0);

    /// <summary>
    /// Analyses a deviation signal.
    /// </summary>
    /// <param name="deviation">The signal as <see cref="FrequencyDemodulator"/> produces it: <c>f / f_nominal - 1</c>, NaN where there is no reading.</param>
    /// <param name="rateHz">Its sample rate.</param>
    /// <param name="carrierHz">The nominal carrier it is reckoned from.</param>
    public static WowFlutterAnalysis Analyse(ReadOnlySpan<float> deviation, double rateHz, double carrierHz)
    {
        int n = deviation.Length;
        double invalidSeconds = 0.0;
        int firstValid = -1, lastValid = -1, validCount = 0, dropouts = 0;
        double sum = 0.0;
        bool inGap = false;
        for (int i = 0; i < n; i++)
        {
            float v = deviation[i];
            if (float.IsNaN(v))
            {
                invalidSeconds += 1.0 / rateHz;
                if (firstValid >= 0 && !inGap)
                    inGap = true;
                continue;
            }

            if (inGap)
            {
                dropouts++;
                inGap = false;
            }

            if (firstValid < 0)
                firstValid = i;
            lastValid = i;
            validCount++;
            sum += v;
        }

        if (validCount < 2)
        {
            var nothing = new WowFlutterReadings(null, null, null, null, null, null, null, null, null, null, 0.0, invalidSeconds, dropouts);
            return new WowFlutterAnalysis(nothing, Nan(n), Nan(n), Nan(n), [], [], [], 0.0);
        }

        double mean = sum / validCount;

        // Relative to the mean frequency, every gap bridged (see Bridge), the ends held.
        var rel = new double[n];
        int previous = -1;
        for (int i = 0; i < n; i++)
        {
            if (float.IsNaN(deviation[i]))
                continue;
            rel[i] = ((1.0 + deviation[i]) / (1.0 + mean)) - 1.0;
            if (previous < 0)
            {
                for (int j = 0; j < i; j++)
                    rel[j] = rel[i];
            }
            else if (i - previous > 1)
            {
                Bridge(rel, previous, i);
            }

            previous = i;
        }

        for (int j = previous + 1; j < n; j++)
            rel[j] = rel[previous];

        // Which samples the statistics are taken over.
        var include = new bool[n];
        int settleEnd = firstValid + (int)Math.Round(SettleSeconds * rateHz);
        int tailStart = lastValid - (int)Math.Round(TailSeconds * rateHz);
        int guard = (int)Math.Round(GuardSeconds * rateHz);
        int lastInvalid = int.MinValue / 2;
        for (int i = 0; i < n; i++)
        {
            if (float.IsNaN(deviation[i]))
                lastInvalid = i;
            include[i] = i >= settleEnd && i <= tailStart && !float.IsNaN(deviation[i]) && i - lastInvalid > guard;
        }

        int nextInvalid = int.MaxValue / 2;
        for (int i = n - 1; i >= 0; i--)
        {
            if (float.IsNaN(deviation[i]))
                nextInvalid = i;
            if (nextInvalid - i <= guard)
                include[i] = false;
        }

        int included = 0;
        foreach (bool b in include)
            if (b)
                included++;
        double analysedSeconds = included / rateHz;

        // One forward transform of the padded record, five filtered inverses. The padding is the
        // record's mirror image at each end, faded to zero over its length: no step anywhere (a step
        // rings out of the 0.2 Hz high-pass for seconds, into the record) and no offset (a point
        // reflection carries twice the edge value into the padding, which that high-pass partly
        // passes). What is left is a kink in the slope at each end, inside the settle and the tail.
        var fft = new FftFlatBackend();
        // Only the span from the first reading to the last is filtered: before and after it there
        // is no signal to mirror, and a held value mirrored against a moving one is a kink.
        int span = lastValid - firstValid + 1;
        int pad = Math.Min(span - 1, (int)Math.Round(10.0 * rateHz));
        int size = 1;
        while (size < span + (2 * pad))
            size <<= 1;
        var padded = new double[size];
        for (int k = 1; k <= pad; k++)
        {
            double fade = 0.5 * (1.0 + Math.Cos(Math.PI * k / (pad + 1)));
            padded[pad - k] = fade * rel[firstValid + k];
            padded[pad + span - 1 + k] = fade * rel[lastValid - k];
        }

        Array.Copy(rel, firstValid, padded, pad, span);

        var spectrum = new Complex[(size / 2) + 1];
        fft.Forward(padded, spectrum);
        double binHz = rateHz / size;

        double[] Filtered(Func<double, Complex> response)
        {
            var shaped = new Complex[spectrum.Length];
            for (int k = 0; k < spectrum.Length; k++)
                shaped[k] = spectrum[k] * response(k * binHz);
            var time = new double[size];
            fft.Inverse(shaped, time);
            var result = new double[n];
            Array.Copy(time, pad, result, firstValid, span);
            return result;
        }

        double[] weighted = Filtered(f => f == 0.0 ? Complex.Zero : WeightingResponse(f));
        double[] unweighted = Filtered(f => f == 0.0 ? Complex.Zero : UnweightedBand(f));
        double[] drift = Filtered(f => LowPass2(f, 0.2));
        var (wowRms, flutterRms) = BandRms(rel, settleEnd, tailStart, rateHz, fft);

        bool enough = analysedSeconds >= MinimumAnalysedSeconds;
        double? Pct(double? v) => v is { } x && enough ? x * 100.0 : null;

        var readings = new WowFlutterReadings(
            MeanFrequencyHz: carrierHz * (1.0 + mean),
            SpeedErrorPercent: mean * 100.0,
            DriftPercent: Pct(HalfSwing(drift, include)),
            Weighted2SigmaPercent: Pct(Percentile95Abs(weighted, include)),
            WeightedRmsPercent: Pct(Rms(weighted, include)),
            WeightedPeakPercent: Pct(PeakAbs(weighted, include)),
            UnweightedPeakPercent: Pct(PeakAbs(unweighted, include)),
            UnweightedRmsPercent: Pct(Rms(unweighted, include)),
            WowRmsPercent: Pct(wowRms),
            FlutterRmsPercent: Pct(flutterRms),
            AnalysedSeconds: analysedSeconds,
            InvalidSeconds: invalidSeconds,
            Dropouts: dropouts);

        var (columnsHz, columnsPercent, peaks, resolution) = Spectrum(rel, firstValid, lastValid, rateHz, fft);

        return new WowFlutterAnalysis(
            readings,
            Percent(unweighted, deviation),
            Percent(weighted, deviation),
            Percent(drift, deviation),
            columnsHz,
            columnsPercent,
            peaks,
            resolution);
    }

    /// <summary>
    /// Fills the samples strictly between <paramref name="left"/> and <paramref name="right"/>: the
    /// signal point-reflected forward from the left edge, cross-faded into the signal reflected
    /// backward from the right edge. Value and slope stay continuous at both ends, which a straight
    /// line does not do -- and a kink is a broadband transient the filters then carry past the
    /// guard. It is still not what the deviation did; the guard is what keeps it out of the figures.
    /// </summary>
    private static void Bridge(double[] rel, int left, int right)
    {
        int span = right - left;
        for (int j = left + 1; j < right; j++)
        {
            int back = Math.Max(0, left - (j - left));
            int ahead = Math.Min(rel.Length - 1, right + (right - j));
            double fromLeft = (2.0 * rel[left]) - rel[back];
            double fromRight = (2.0 * rel[right]) - rel[ahead];
            double c = 0.5 * (1.0 - Math.Cos(Math.PI * (j - left) / span));
            rel[j] = ((1.0 - c) * fromLeft) + (c * fromRight);
        }
    }

    /// <summary>
    /// The RMS of the deviation between 0.5 and 6 Hz (wow) and between 6 and 200 Hz (flutter), from
    /// the Hann-windowed power spectrum of the analysed span: <c>mean square = 2 Σ|X_k|² / (N·S2)</c>
    /// over the band's bins. A spectrum rather than two brick-wall filters, because a brick wall in
    /// the transform rings whatever edge the record has across the whole of it -- measured, a pure
    /// 4 Hz deviation read 0.0008 % of "flutter" that way, against nothing from the spectrum.
    /// </summary>
    private static (double? Wow, double? Flutter) BandRms(double[] rel, int start, int end, double rateHz, FftFlatBackend fft)
    {
        int m = end - start + 1;
        if (start < 0 || m < 16)
            return (null, null);

        var window = Window.Get(WindowType.Hann, m);
        int size = 1;
        while (size < m)
            size <<= 1;
        var buffer = new double[size];
        Window.Apply(rel.AsSpan(start, m), window, buffer.AsSpan(0, m));
        var bins = new Complex[(size / 2) + 1];
        fft.Forward(buffer, bins);

        double binHz = rateHz / size, wow = 0.0, flutter = 0.0;
        for (int k = 1; k < bins.Length; k++)
        {
            double f = k * binHz, p = bins[k].Real * bins[k].Real + (bins[k].Imaginary * bins[k].Imaginary);
            if (f >= 0.5 && f < 6.0)
                wow += p;
            else if (f >= 6.0 && f <= 200.0)
                flutter += p;
        }

        double norm = 2.0 / (size * window.Sums.S2);
        return (Math.Sqrt(wow * norm), Math.Sqrt(flutter * norm));
    }

    private static double[] Nan(int n)
    {
        var a = new double[n];
        Array.Fill(a, double.NaN);
        return a;
    }

    private static double[] Percent(double[] values, ReadOnlySpan<float> deviation)
    {
        var a = new double[values.Length];
        for (int i = 0; i < a.Length; i++)
            a[i] = float.IsNaN(deviation[i]) ? double.NaN : values[i] * 100.0;
        return a;
    }

    private static double? Rms(double[] x, bool[] include)
    {
        double s = 0.0;
        int c = 0;
        for (int i = 0; i < x.Length; i++)
        {
            if (!include[i])
                continue;
            s += x[i] * x[i];
            c++;
        }

        return c == 0 ? null : Math.Sqrt(s / c);
    }

    private static double? PeakAbs(double[] x, bool[] include)
    {
        double m = 0.0;
        int c = 0;
        for (int i = 0; i < x.Length; i++)
        {
            if (!include[i])
                continue;
            m = Math.Max(m, Math.Abs(x[i]));
            c++;
        }

        return c == 0 ? null : m;
    }

    private static double? HalfSwing(double[] x, bool[] include)
    {
        double lo = double.PositiveInfinity, hi = double.NegativeInfinity;
        for (int i = 0; i < x.Length; i++)
        {
            if (!include[i])
                continue;
            lo = Math.Min(lo, x[i]);
            hi = Math.Max(hi, x[i]);
        }

        return double.IsInfinity(lo) ? null : (hi - lo) / 2.0;
    }

    /// <summary>
    /// The level |x| exceeds no more than 5 % of the time: AES6's "2σ", which instruments take as
    /// the 95th percentile rather than twice the standard deviation. A sine of amplitude A reads
    /// A·sin(0.475π) = 0.99692·A.
    /// </summary>
    public static double? Percentile95Abs(double[] x, bool[] include)
    {
        var values = new List<double>(x.Length);
        for (int i = 0; i < x.Length; i++)
            if (include[i])
                values.Add(Math.Abs(x[i]));
        if (values.Count == 0)
            return null;
        values.Sort();

        // Linear interpolation between order statistics, the usual definition.
        double rank = 0.95 * (values.Count - 1);
        int lo = (int)Math.Floor(rank);
        int hi = Math.Min(lo + 1, values.Count - 1);
        return values[lo] + ((values[hi] - values[lo]) * (rank - lo));
    }

    /// <summary>
    /// The spectrum of the deviation from its first to its last reading, flat-top windowed so a
    /// line reads its own amplitude to a hundredth of a decibel wherever it falls between bins,
    /// reduced to <see cref="SpectrumColumns"/> log-spaced columns, plus its largest peaks.
    /// </summary>
    private static (double[] Hz, double[] Percent, List<WowFlutterLine> Peaks, double ResolutionHz) Spectrum(
        double[] rel, int first, int last, double rateHz, FftFlatBackend fft)
    {
        int m = last - first + 1;
        if (m < 16)
            return ([], [], [], 0.0);

        var window = Window.Get(WindowType.FlatTop, m);
        int size = 1;
        while (size < m)
            size <<= 1;
        var buffer = new double[size];
        Window.Apply(rel.AsSpan(first, m), window, buffer.AsSpan(0, m));
        var bins = new Complex[(size / 2) + 1];
        fft.Forward(buffer, bins);

        double binHz = rateHz / size;
        double scale = 2.0 * 100.0 / window.Sums.S1;
        var amp = new double[bins.Length];
        for (int k = 0; k < bins.Length; k++)
            amp[k] = bins[k].Magnitude * scale;

        int kLo = Math.Max(1, (int)Math.Ceiling(SpectrumLowHz / binHz));
        int kHi = Math.Min(bins.Length - 2, (int)Math.Floor(SpectrumHighHz / binHz));

        var hz = new double[SpectrumColumns];
        var pct = new double[SpectrumColumns];
        double logLo = Math.Log(SpectrumLowHz), logHi = Math.Log(SpectrumHighHz);
        for (int c = 0; c < SpectrumColumns; c++)
        {
            double f0 = Math.Exp(logLo + ((logHi - logLo) * c / SpectrumColumns));
            double f1 = Math.Exp(logLo + ((logHi - logLo) * (c + 1) / SpectrumColumns));
            hz[c] = Math.Sqrt(f0 * f1);
            int a = (int)Math.Ceiling(f0 / binHz), b = (int)Math.Floor(f1 / binHz);
            if (b < a)
            {
                // No bin of its own: read between the two neighbours, so a fine grid is not a staircase.
                double pos = hz[c] / binHz;
                int k0 = Math.Clamp((int)Math.Floor(pos), 0, amp.Length - 2);
                pct[c] = amp[k0] + ((amp[k0 + 1] - amp[k0]) * (pos - k0));
                continue;
            }

            double best = 0.0;
            for (int k = Math.Max(a, 0); k <= Math.Min(b, amp.Length - 1); k++)
                best = Math.Max(best, amp[k]);
            pct[c] = best;
        }

        // Peaks: local maxima over ±3 bins (the flat top's main lobe is ±5), largest first.
        var candidates = new List<(int K, double A)>();
        for (int k = Math.Max(kLo, 3); k <= kHi - 3; k++)
        {
            double a = amp[k];
            if (a < 1e-4)
                continue;
            bool isMax = true;
            for (int d = 1; d <= 3 && isMax; d++)
                isMax = a >= amp[k - d] && a > amp[k + d];
            if (isMax)
                candidates.Add((k, a));
        }

        candidates.Sort((x, y) => y.A.CompareTo(x.A));
        var peaks = new List<WowFlutterLine>();
        foreach (var (k, a) in candidates)
        {
            if (peaks.Count == 8)
                break;
            double f = k * binHz;
            if (peaks.Any(p => Math.Abs(p.FrequencyHz - f) < 6.0 * binHz))
                continue;
            double y0 = amp[k - 1], y1 = amp[k], y2 = amp[k + 1];
            double denom = y0 - (2.0 * y1) + y2;
            double delta = denom == 0.0 ? 0.0 : Math.Clamp(0.5 * (y0 - y2) / denom, -0.5, 0.5);
            peaks.Add(new WowFlutterLine((k + delta) * binHz, a));
        }

        return (hz, pct, peaks, window.Sums.EnbwHz(rateHz));
    }
}
