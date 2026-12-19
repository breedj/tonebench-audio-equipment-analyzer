using System.Buffers;
using System.Numerics;

namespace Tonebench.Dsp;

/// <summary>
/// How far a record's tone strayed from its own steady level -- see <see cref="ToneBreakDetector"/>.
/// </summary>
/// <param name="Deviation">The largest departure of the tone's envelope from its median, as a fraction of that median.</param>
/// <param name="Threshold">The departure this record has to exceed to count as a break: <see cref="ToneBreakDetector.MinDeviation"/>, or more where the envelope is noisy.</param>
/// <param name="AtSeconds">Where in the record the largest departure is centred.</param>
/// <param name="ResolutionSeconds">The length the envelope is averaged over: a break shorter than this is seen as a shallower one.</param>
public readonly record struct ToneBreakReading(double Deviation, double Threshold, double AtSeconds, double ResolutionSeconds)
{
    /// <summary>Whether the tone broke off, or jumped, somewhere in the record.</summary>
    public bool IsBreak => Deviation > Threshold;

    /// <summary>How far past its own threshold this reading is -- what decides which of several records was the worst.</summary>
    public double Severity => Threshold > 0.0 ? Deviation / Threshold : 0.0;
}

/// <summary>
/// Finds a short break in a steady tone: a stretch of a record where the tone's level falls away
/// from (or jumps above) the level it holds everywhere else.
///
/// <para><b>Why it exists.</b> A break of a millisecond is invisible to every counter: on the
/// split bench measured on 2026-12-19 the MOTU M4 played silence for 1–5 ms at a time, about once
/// every ten seconds, with the tone coming back in exactly its old phase -- samples replaced on the
/// device's own clock, not delayed, so no underflow was reported and nothing was dropped. A sweep
/// point whose record held one read THD ten to twenty times high and SNR 30–39 dB, identically on
/// both inputs, with nothing saying why. Any one-off fault of that shape -- a lost USB frame, a
/// relay chattering, an intermittent cable -- looks the same.</para>
///
/// <para><b>How.</b> The record is mixed down by the tone's frequency and averaged over a whole
/// number of the tone's periods. That average is the tone's complex amplitude over that stretch:
/// a boxcar of whole periods has its nulls at every multiple of the tone, so the mixing image at
/// twice the tone and every harmonic's image are cancelled, and a constant tone gives a constant
/// envelope however distorted it is. A frequency slightly off -- two clocks, an unsnapped tone --
/// only turns the averaged phasor slowly, which leaves its magnitude alone. It is O(N), one complex
/// multiply-add per sample, so it costs nothing next to the record's own FFT.</para>
///
/// <para><b>The threshold.</b> A fifth of the tone's level, or eight times the envelope's own
/// robust spread where that is larger, so a tone near the noise floor does not read its own noise
/// as breaks. A record that is not mostly tone -- a channel with nothing on it, hum on a crosstalk
/// victim -- is not judged at all (<see cref="MinToneShareOfRecord"/>).</para>
///
/// <para><b>What it cannot see.</b> A break shorter than the averaging length reads shallower in
/// proportion: the length is half a millisecond or one period, whichever is longer, so at 1 kHz a
/// 1 ms dropout reads in full and at 20 Hz it reads as 2 % and is missed -- its damage to the
/// record shrinks in about the same proportion. A single-sample click moves the envelope by about
/// one part in the averaging length and is not a break.</para>
/// </summary>
public static class ToneBreakDetector
{
    /// <summary>The smallest departure from the median level that counts as a break: a fifth, 1.9 dB down.</summary>
    public const double MinDeviation = 0.2;

    /// <summary>How many robust standard deviations of the envelope a departure must also exceed.</summary>
    public const double NoiseMultiple = 8.0;

    /// <summary>
    /// How much of the record's AC power the tone must carry to be judged. Below it the record is
    /// mostly something else, and that something else's own beating would read as breaks.
    /// </summary>
    public const double MinToneShareOfRecord = 0.5;

    /// <summary>The shortest averaging length, so a high tone is averaged over enough samples that rounding its period to whole samples leaves no ripple.</summary>
    public const double MinAveragingSeconds = 0.0005;

    /// <summary>The fewest envelope lengths a record must hold to be judged -- a median needs something to be the median of.</summary>
    private const int MinLengthsPerRecord = 4;

    /// <summary>
    /// Judges <paramref name="record"/> for a break in the tone at <paramref name="toneHz"/>. Null
    /// where it cannot be judged: no usable tone frequency, a record too short for the averaging
    /// length, or a record that is not mostly that tone.
    /// </summary>
    public static ToneBreakReading? Find(ReadOnlySpan<double> record, double sampleRateHz, double toneHz)
    {
        int n = record.Length;
        if (!(toneHz > 0.0) || !(sampleRateHz > 0.0) || toneHz >= sampleRateHz / 2.0 || n == 0)
            return null;

        int length = AveragingLength(sampleRateHz, toneHz);
        if (length < 2 || (long)length * MinLengthsPerRecord > n)
            return null;

        double mean = 0.0;
        for (int i = 0; i < n; i++)
            mean += record[i];
        mean /= n;

        double acPower = 0.0;
        for (int i = 0; i < n; i++)
        {
            double d = record[i] - mean;
            acPower += d * d;
        }
        acPower /= n;
        if (!(acPower > 0.0))
            return null;

        int step = Math.Max(1, length / 4);
        int count = ((n - length) / step) + 1;
        double[] envelope = ArrayPool<double>.Shared.Rent(count);
        double[] scratch = ArrayPool<double>.Shared.Rent(count);
        try
        {
            double omega = 2.0 * Math.PI * toneHz / sampleRateHz;
            var rotate = new Complex(Math.Cos(omega), -Math.Sin(omega));
            Complex lead = Complex.One;   // e^{-j omega i}
            Complex lag = Complex.One;    // e^{-j omega (i - length)}
            Complex sum = Complex.Zero;
            double scale = 2.0 / length;
            int written = 0;
            int nextSample = length - 1;

            for (int i = 0; i < n; i++)
            {
                sum += (record[i] - mean) * lead;
                lead *= rotate;
                if (i >= length)
                {
                    sum -= (record[i - length] - mean) * lag;
                    lag *= rotate;
                }

                // The recurrence's magnitude drifts by a rounding error per step; renormalising
                // now and then keeps a million-point record's last phasor on the unit circle.
                if ((i & 4095) == 4095)
                {
                    lead /= lead.Magnitude;
                    lag /= lag.Magnitude;
                }

                if (i == nextSample && written < count)
                {
                    envelope[written++] = sum.Magnitude * scale;
                    nextSample += step;
                }
            }

            if (written < MinLengthsPerRecord)
                return null;

            var values = envelope.AsSpan(0, written);
            values.CopyTo(scratch);
            double median = Median(scratch.AsSpan(0, written));
            if (!(median > 0.0))
                return null;

            // The tone's power from its own median amplitude, against everything the record holds.
            if (median * median / 2.0 < MinToneShareOfRecord * acPower)
                return null;

            int worstIndex = 0;
            double worst = -1.0;
            for (int k = 0; k < written; k++)
            {
                double dev = Math.Abs(values[k] - median);
                scratch[k] = dev;
                if (dev > worst)
                {
                    worst = dev;
                    worstIndex = k;
                }
            }

            double robustSigma = 1.4826 * Median(scratch.AsSpan(0, written));
            double threshold = Math.Max(MinDeviation, NoiseMultiple * robustSigma / median);
            double centreSample = (length - 1) + ((double)worstIndex * step) - ((length - 1) / 2.0);

            return new ToneBreakReading(worst / median, threshold, centreSample / sampleRateHz, length / sampleRateHz);
        }
        finally
        {
            ArrayPool<double>.Shared.Return(envelope);
            ArrayPool<double>.Shared.Return(scratch);
        }
    }

    /// <summary>
    /// The envelope's averaging length in samples: the whole number of tone periods, at least
    /// <see cref="MinAveragingSeconds"/> long, whose length lands closest to a whole number of
    /// samples -- the nearer it lands, the more completely the boxcar cancels the tone's image.
    /// </summary>
    public static int AveragingLength(double sampleRateHz, double toneHz)
    {
        double period = sampleRateHz / toneHz;
        int fewest = Math.Max(1, (int)Math.Ceiling(MinAveragingSeconds * toneHz));
        int bestPeriods = fewest;
        double bestError = double.MaxValue;
        for (int m = fewest; m <= 2 * fewest; m++)
        {
            double samples = m * period;
            double error = Math.Abs(samples - Math.Round(samples)) / samples;
            if (error < bestError)
            {
                bestError = error;
                bestPeriods = m;
            }
        }

        return (int)Math.Round(bestPeriods * period);
    }

    private static double Median(Span<double> values)
    {
        values.Sort();
        int mid = values.Length / 2;
        return values.Length % 2 == 1 ? values[mid] : 0.5 * (values[mid - 1] + values[mid]);
    }
}
