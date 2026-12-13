namespace Tonebench.Dsp;

/// <summary>
/// A step response, read off a measured impulse response, and the four readings a step is quoted by.
/// </summary>
/// <param name="TimeS">Column centres, seconds from the impulse peak (negative before it).</param>
/// <param name="MinValue">Each column's lowest value of the step, in output per unit input (V/V).</param>
/// <param name="MaxValue">Each column's highest value.</param>
/// <param name="FullSampleCount">How many samples the step was computed over, before decimation.</param>
/// <param name="ReadingWindowS">
/// How far past the impulse the readings look: see <see cref="StepResponse.DroopFraction"/>. The
/// curve is drawn across the whole record; the figures are read only where it is the DUT's.
/// </param>
/// <param name="SettledLevel">
/// The level the step settles at inside the reading window, V/V: the mean of the window's second half.
/// Null when the step never rises (a DUT with no DC path inside the window reads nothing).
/// </param>
/// <param name="RiseTimeS">10 % to 90 % of the settled level, interpolated between samples.</param>
/// <param name="OvershootPercent">How far the step goes past the settled level after reaching 90 % of it; 0 when it does not.</param>
/// <param name="SettlingTimeS">From the 50 % crossing until the step stays within ± <paramref name="SettlingBandPercent"/> of the settled level.</param>
public sealed record StepResponseResult(
    float[] TimeS,
    float[] MinValue,
    float[] MaxValue,
    double SampleRateHz,
    int FullSampleCount,
    double ReadingWindowS,
    double? SettledLevel,
    double? PeakLevel,
    double? PeakTimeS,
    double? RiseTimeS,
    double? OvershootPercent,
    double? SettlingTimeS,
    double SettlingBandPercent);

/// <summary>
/// The step response of a measured impulse response: its running sum.
///
/// <para><b>What a measured step can say, and the one thing it cannot.</b> The impulse comes from a
/// sweep (or a noise sequence) that does not reach DC, so the transfer function below the stimulus'
/// lowest frequency is the estimator's regularisation rather than the DUT, and the step droops
/// towards zero on that time scale whatever the DUT does — a DC-coupled amplifier included. So the
/// curve is drawn whole, and the readings are taken only inside a window short enough for that droop
/// to be under <see cref="DroopFraction"/> of the step: rise time, overshoot and settling are fast
/// events, and they are what a step is read for.</para>
///
/// <para>Scaled as the impulse is: output per unit input, so a unity-gain DUT settles at 1 and an
/// inverting one at −1. Pure, and circular in the index, as the impulse is.</para>
/// </summary>
public static class StepResponse
{
    /// <summary>How many columns the drawn curve is decimated to — the impulse trace's own figure.</summary>
    public const int DisplayColumns = 2000;

    /// <summary>
    /// The droop the readings tolerate. A first-order high-pass at the stimulus' lowest frequency
    /// takes a step to e^(−t/τ), τ = 1/(2πf); this fraction of τ is where that has fallen by about as
    /// much — 4 ms for a 2 Hz chirp start, 0.4 ms for 20 Hz.
    /// </summary>
    public const double DroopFraction = 0.05;

    /// <summary>The fewest samples a reading window may hold, however high the stimulus starts.</summary>
    public const int MinimumWindowSamples = 32;

    /// <summary>
    /// How far before the impulse the sum starts. Enough for any band-limited DUT's pre-ringing, and
    /// deliberately not the whole stretch the gate keeps: on a noise stimulus that is half the period,
    /// and the record before the impulse is then the <i>wrapped tail</i> of the response — small per
    /// sample and large summed, so starting there put −0.87 into a unity step before its edge arrived
    /// (found on the simulator's Butterworth, 2026-12-13).
    /// </summary>
    public const double LookbackS = 0.001;

    /// <summary>
    /// The shortest stretch after the impulse the curve is drawn over. The curve is drawn to
    /// <see cref="DrawnWindows"/> reading windows past the impulse or this, whichever is longer, and
    /// never past what the gate keeps: across a whole noise period the columns were 0.6 ms wide and
    /// the edge being read was two of them.
    /// </summary>
    public const double MinimumDrawnS = 0.05;

    /// <summary>How many reading windows past the impulse the curve is drawn, so the droop is in view as well as the edge.</summary>
    public const int DrawnWindows = 20;

    /// <param name="ir">The sweep-gated impulse response, circular, the length of the record.</param>
    /// <param name="peakIndex">Where the impulse is.</param>
    /// <param name="availablePre">How many samples before the peak are the DUT rather than the gate's edge.</param>
    /// <param name="availablePost">And after it.</param>
    /// <param name="lowestFrequencyHz">The lowest frequency the stimulus reached — the chirp's start, or the noise's cut-off.</param>
    /// <param name="settlingBandPercent">The band the settling time is measured into, ± percent of the settled level.</param>
    public static StepResponseResult Compute(
        ReadOnlySpan<double> ir, int peakIndex, double sampleRateHz, int availablePre, int availablePost,
        double lowestFrequencyHz, double settlingBandPercent = 2.0)
    {
        if (ir.Length == 0)
            throw new ArgumentException("There is no impulse response to integrate.", nameof(ir));
        if (!(sampleRateHz > 0.0))
            throw new ArgumentOutOfRangeException(nameof(sampleRateHz), sampleRateHz, "The sample rate must be positive.");

        double lowHz = lowestFrequencyHz > 0.0 ? lowestFrequencyHz : 1.0;
        int available = Math.Clamp(availablePost, 1, ir.Length - 1);
        int window = (int)Math.Round(DroopFraction / (2.0 * Math.PI * lowHz) * sampleRateHz);
        window = Math.Clamp(window, Math.Min(MinimumWindowSamples, available), available);
        double windowS = window / sampleRateHz;

        int pre = Math.Clamp(Math.Min(availablePre, (int)Math.Round(LookbackS * sampleRateHz)), 0, ir.Length - 1 - available);
        int drawn = (int)Math.Round(Math.Max(MinimumDrawnS, DrawnWindows * windowS) * sampleRateHz);
        int post = Math.Clamp(drawn, window, available);
        int count = pre + post + 1;

        var step = new double[count];
        double sum = 0.0;
        for (int k = 0; k < count; k++)
        {
            sum += ImpulseSegment.At(ir, peakIndex - pre + k);
            step[k] = sum;
        }

        // The drawn curve: min/max columns, linear in time, the impulse trace's own decimation.
        int columns = Math.Min(DisplayColumns, count);
        var minMax = new MinMax[columns];
        SpectrumDecimator.DecimateLinear(step, minMax);
        var timeS = new float[columns];
        var minValue = new float[columns];
        var maxValue = new float[columns];
        for (int c = 0; c < columns; c++)
        {
            double centre = (c + 0.5) * count / columns;
            timeS[c] = (float)((centre - pre) / sampleRateHz);
            minValue[c] = (float)minMax[c].Min;
            maxValue[c] = (float)minMax[c].Max;
        }

        var readings = Read(step, pre, window, sampleRateHz, settlingBandPercent);
        return new StepResponseResult(
            timeS, minValue, maxValue, sampleRateHz, count, windowS,
            readings.Settled, readings.Peak, readings.PeakTimeS,
            readings.RiseS, readings.OvershootPercent, readings.SettlingS, settlingBandPercent);
    }

    private readonly record struct Readings(
        double? Settled, double? Peak, double? PeakTimeS, double? RiseS, double? OvershootPercent, double? SettlingS);

    /// <summary>
    /// The four readings, over the step from the start of the record to <paramref name="window"/>
    /// samples past the peak. Each is null when the step does not support it inside the window,
    /// never a guess and never NaN.
    /// </summary>
    private static Readings Read(double[] step, int pre, int window, double fs, double bandPercent)
    {
        int end = Math.Min(step.Length - 1, pre + window);

        // The peak excursion, signed, inside the window — what an inverting DUT reaches as well.
        int peakAt = 0;
        for (int k = 1; k <= end; k++)
            if (Math.Abs(step[k]) > Math.Abs(step[peakAt])) peakAt = k;
        double peak = step[peakAt];

        // Settled: the mean of the window's second half.
        int from = pre + (window / 2);
        double settled = 0.0;
        int n = 0;
        for (int k = from; k <= end; k++)
        {
            settled += step[k];
            n++;
        }
        settled = n > 0 ? settled / n : 0.0;

        if (Math.Abs(peak) < 1e-12 || Math.Abs(settled) < 1e-6 * Math.Abs(peak))
            return new Readings(null, null, null, null, null, null);

        // Normalised so the step rises to 1 whichever its sign.
        double U(int k) => step[k] / settled;

        int k90 = -1;
        for (int k = 0; k <= end; k++)
        {
            if (U(k) >= 0.9)
            {
                k90 = k;
                break;
            }
        }

        double? rise = null, overshoot = null, settling = null;
        // The rise has to finish in the window's first half, or the "settled" level was read during it.
        if (k90 > 0 && k90 < from)
        {
            int k10 = -1;
            for (int k = k90; k > 0; k--)
            {
                if (U(k - 1) < 0.1)
                {
                    k10 = k - 1;
                    break;
                }
            }

            int k50 = -1;
            for (int k = k90; k > 0; k--)
            {
                if (U(k - 1) < 0.5)
                {
                    k50 = k - 1;
                    break;
                }
            }

            if (k10 >= 0)
                rise = (Crossing(step, settled, k90 - 1, 0.9) - Crossing(step, settled, k10, 0.1)) / fs;

            double max = 1.0;
            for (int k = k90; k <= end; k++) max = Math.Max(max, U(k));
            overshoot = (max - 1.0) * 100.0;

            if (k50 >= 0)
            {
                double band = bandPercent / 100.0;
                int lastOutside = -1;
                for (int k = k50; k <= end; k++)
                    if (Math.Abs(U(k) - 1.0) > band) lastOutside = k;

                // Still outside the band in the window's last quarter: it has not settled inside it.
                if (lastOutside < end - (window / 4))
                    settling = Math.Max(0.0, (lastOutside + 1) - Crossing(step, settled, k50, 0.5)) / fs;
            }
        }

        return new Readings(settled, peak, (peakAt - pre) / fs, rise, overshoot, settling);
    }

    /// <summary>Where, in fractional samples, the normalised step crosses <paramref name="level"/> between sample k and k + 1.</summary>
    private static double Crossing(double[] step, double settled, int k, double level)
    {
        double a = step[k] / settled;
        double b = step[k + 1] / settled;
        return b == a ? k : k + ((level - a) / (b - a));
    }
}

/// <summary>Circular reads of an impulse response, which is periodic in the record length.</summary>
internal static class ImpulseSegment
{
    public static double At(ReadOnlySpan<double> ir, int index) => ir[((index % ir.Length) + ir.Length) % ir.Length];
}
