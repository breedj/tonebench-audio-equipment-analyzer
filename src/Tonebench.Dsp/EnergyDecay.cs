using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp;

/// <summary>
/// One reverberation-time fit: a straight line through the energy decay curve between two levels,
/// extrapolated to 60 dB of decay.
/// </summary>
/// <param name="TimeS">The time the curve would take to fall 60 dB at the fitted slope.</param>
/// <param name="Linearity">−r of the fit, 1 for a straight line — ISO 3382 asks for better than 0.95 or so before a figure is trusted.</param>
/// <param name="FromS">Where the fit starts, seconds from the impulse peak.</param>
/// <param name="ToS">And where it ends.</param>
/// <param name="InterceptDb">The fitted line's level at <paramref name="FromS"/>, so a chart can draw it.</param>
/// <param name="SlopeDbPerS">Its slope, always negative.</param>
public sealed record EnergyDecayFit(
    double TimeS,
    double Linearity,
    double FromS,
    double ToS,
    double InterceptDb,
    double SlopeDbPerS);

/// <summary>
/// The energy decay of one band: the Schroeder curve and what is read off it.
/// </summary>
/// <param name="CentreHz">The octave's centre, or null for the broadband curve.</param>
/// <param name="TimeS">The curve's points, seconds from the impulse peak, up to where it was truncated.</param>
/// <param name="LevelDb">The backward-integrated energy, dB re its own start: 0 at the onset, falling.</param>
/// <param name="Edt">Early decay time: the 0 to −10 dB stretch, extrapolated.</param>
/// <param name="T20">−5 to −25 dB, extrapolated.</param>
/// <param name="T30">−5 to −35 dB, extrapolated.</param>
/// <param name="C50Db">Clarity: energy in the first 50 ms over the rest, dB — speech.</param>
/// <param name="C80Db">The same with 80 ms — music.</param>
/// <param name="D50Percent">Definition: the first 50 ms as a share of all of it.</param>
/// <param name="CentreTimeS">The energy's centre of gravity in time, from the onset.</param>
/// <param name="DecayRangeDb">How far the band falls before it meets its own noise floor — what decides which fits it can support.</param>
/// <param name="TruncationS">Where the curve stops: the band's noise floor, seconds from the impulse peak.</param>
/// <param name="FilterLimitS">
/// The shortest decay this octave's own filter lets through unaltered, 16 / bandwidth (ISO 3382's
/// B·T &gt; 16); null for the broadband curve, which has no filter. A fit shorter than this is the
/// filter ringing, not the DUT — measured on the simulator's 2 kHz low-pass, whose whole decay is
/// under 2 ms, the 63 Hz octave read 99 ms.
/// </param>
public sealed record EnergyDecayBand(
    double? CentreHz,
    float[] TimeS,
    float[] LevelDb,
    EnergyDecayFit? Edt,
    EnergyDecayFit? T20,
    EnergyDecayFit? T30,
    double? C50Db,
    double? C80Db,
    double? D50Percent,
    double? CentreTimeS,
    double DecayRangeDb,
    double TruncationS,
    double? FilterLimitS = null);

/// <param name="OnsetS">Where the direct sound starts — 20 dB below the impulse's peak, ISO 3382's onset — seconds from the peak.</param>
/// <param name="AvailableS">How far past the peak the record is the DUT rather than the gate's edge.</param>
/// <param name="Octaves">63 Hz to 8 kHz; an octave the stimulus or the sample rate cannot reach is left out.</param>
public sealed record EnergyDecayResult(
    double SampleRateHz,
    double OnsetS,
    double AvailableS,
    EnergyDecayBand Broadband,
    EnergyDecayBand[] Octaves);

/// <summary>
/// Reverberation time and the room-acoustics readings beside it, read off a measured impulse response
/// by Schroeder's backward integration — what a room, a loudspeaker cabinet or a spring reverb is
/// quoted by.
///
/// <para><b>Noise is what decides every figure</b>, and that is where the arithmetic is careful. The
/// backward integral of h² is exact only for a noiseless record; a measured one carries a floor, and
/// integrated from the end that floor bends the curve flat and lengthens every decay time. So the
/// floor is estimated from the record's own last tenth, subtracted from h² before integrating
/// (Chu's compensation), and the integral stops where the curve meets it. A fit is then reported only
/// where the curve really reaches the fit's lower end with 10 dB to spare above the floor — EDT
/// needs 20 dB of range, T20 35 dB and T30 45 dB, ISO 3382's own margins — and is null otherwise,
/// never extrapolated from a stretch the record does not hold.</para>
///
/// <para><b>Octave bands are filtered in the frequency domain, zero phase</b>: a sixth-order
/// Butterworth band-pass magnitude applied to the transform of the whole segment, the band's own
/// onset kept where the broadband one is. A causal filter would add its own ringing to the decay
/// being measured, which at 63 Hz is a large share of a small room's.</para>
/// </summary>
public static class EnergyDecay
{
    /// <summary>The octave centres analysed — ISO 3382's 63 Hz to 8 kHz.</summary>
    public static readonly double[] OctaveCentresHz = [63, 125, 250, 500, 1000, 2000, 4000, 8000];

    /// <summary>How far below the impulse's peak energy the onset is taken, per ISO 3382.</summary>
    public const double OnsetDb = -20.0;

    /// <summary>The fraction of the record, at its end, the noise floor is estimated from.</summary>
    public const double NoiseTailFraction = 0.1;

    /// <summary>The block the envelope is levelled over when finding where the decay meets the floor.</summary>
    public const double EnvelopeBlockS = 0.005;

    /// <summary>The headroom above the floor a fit's lower end must keep, dB.</summary>
    public const double FitMarginDb = 10.0;

    /// <summary>How many points each drawn curve is thinned to. The curve is monotone, so a stride loses nothing a reader can see.</summary>
    public const int CurvePoints = 600;

    /// <summary>The Butterworth order of each octave's band-pass, per side: 3 is a sixth-order band-pass, IEC 61260 class 1 in shape.</summary>
    public const int OctaveOrder = 3;

    /// <summary>
    /// ISO 3382's bound on what a band filter can measure: bandwidth × reverberation time above 16.
    /// Conservative for the zero-phase filter here, whose own decay measured about 4 / B.
    /// </summary>
    public const double BandwidthTimeProduct = 16.0;

    /// <summary>An octave's bandwidth as a fraction of its centre: f·√2 − f/√2.</summary>
    public static readonly double OctaveBandwidthFraction = Math.Sqrt(2.0) - (1.0 / Math.Sqrt(2.0));

    /// <param name="ir">The sweep-gated impulse response, circular, the length of the record.</param>
    /// <param name="peakIndex">Where the impulse is.</param>
    /// <param name="availablePre">How many samples before the peak are the DUT.</param>
    /// <param name="availablePost">And after it.</param>
    /// <param name="lowestFrequencyHz">The lowest frequency the stimulus reached; an octave whose lower edge is below it is left out.</param>
    /// <param name="highestFrequencyHz">The highest; an octave whose upper edge is above it is left out.</param>
    public static EnergyDecayResult Compute(
        ReadOnlySpan<double> ir, int peakIndex, double sampleRateHz, int availablePre, int availablePost,
        double lowestFrequencyHz, double highestFrequencyHz, IFftBackend? fft = null)
    {
        if (ir.Length == 0)
            throw new ArgumentException("There is no impulse response to analyse.", nameof(ir));
        if (!(sampleRateHz > 0.0))
            throw new ArgumentOutOfRangeException(nameof(sampleRateHz), sampleRateHz, "The sample rate must be positive.");

        int pre = Math.Clamp(availablePre, 0, ir.Length - 1);
        int post = Math.Clamp(availablePost, 1, ir.Length - 1 - pre);
        int count = pre + post + 1;
        var segment = new double[count];
        for (int k = 0; k < count; k++)
            segment[k] = ImpulseSegment.At(ir, peakIndex - pre + k);

        // The onset: the first sample, coming up to the peak, within 20 dB of the peak's energy.
        double peakEnergy = segment[pre] * segment[pre];
        for (int k = 0; k < count; k++) peakEnergy = Math.Max(peakEnergy, segment[k] * segment[k]);
        double onsetThreshold = peakEnergy * Math.Pow(10.0, OnsetDb / 10.0);
        int onset = pre;
        for (int k = 0; k <= pre; k++)
        {
            if (segment[k] * segment[k] >= onsetThreshold)
            {
                onset = k;
                break;
            }
        }

        var broadband = Analyse(segment, onset, pre, sampleRateHz, centreHz: null);

        var octaves = new List<EnergyDecayBand>();
        double nyquistUse = 0.45 * sampleRateHz;
        double high = highestFrequencyHz > 0.0 ? Math.Min(highestFrequencyHz, nyquistUse) : nyquistUse;
        double low = Math.Max(lowestFrequencyHz, 0.0);
        var bands = OctaveCentresHz.Where(fc => fc / Math.Sqrt(2.0) >= low && fc * Math.Sqrt(2.0) <= high).ToArray();
        if (bands.Length > 0)
        {
            fft ??= new FftFlatBackend();
            // Padded to twice the next power of two, so the zero-phase filter's ringing at either end
            // lands in zeros rather than wrapping onto the decay.
            int n = 1;
            while (n < count) n <<= 1;
            n <<= 1;
            var padded = new double[n];
            segment.CopyTo(padded, 0);
            var spectrum = new Complex[(n / 2) + 1];
            fft.Forward(padded, spectrum);

            var filtered = new Complex[spectrum.Length];
            var time = new double[n];
            double qr = 1.0 / (Math.Sqrt(2.0) - (1.0 / Math.Sqrt(2.0)));
            foreach (double fc in bands)
            {
                for (int b = 0; b < spectrum.Length; b++)
                {
                    double f = b * sampleRateHz / n;
                    double gain = 0.0;
                    if (f > 0.0)
                    {
                        double x = qr * ((f / fc) - (fc / f));
                        gain = 1.0 / Math.Sqrt(1.0 + Math.Pow(x * x, OctaveOrder));
                    }
                    filtered[b] = spectrum[b] * gain;
                }
                fft.Inverse(filtered, time);
                octaves.Add(Analyse(time.AsSpan(0, count).ToArray(), onset, pre, sampleRateHz, fc)
                    with { FilterLimitS = BandwidthTimeProduct / (OctaveBandwidthFraction * fc) });
            }
        }

        return new EnergyDecayResult(sampleRateHz, (onset - pre) / sampleRateHz, post / sampleRateHz, broadband, octaves.ToArray());
    }

    /// <summary>One band's curve and readings, from <paramref name="onset"/> to the end of <paramref name="x"/>.</summary>
    private static EnergyDecayBand Analyse(double[] x, int onset, int pre, double fs, double? centreHz)
    {
        int length = x.Length - onset;
        var energy = new double[length];
        for (int i = 0; i < length; i++) energy[i] = x[onset + i] * x[onset + i];

        int tail = Math.Max(1, (int)(length * NoiseTailFraction));
        double noise = 0.0;
        for (int i = length - tail; i < length; i++) noise += energy[i];
        noise /= tail;

        // The envelope in short blocks, for the peak level and for where the decay meets the floor.
        int block = Math.Max(1, (int)Math.Round(EnvelopeBlockS * fs));
        int blocks = Math.Max(1, length / block);
        double peakBlock = 0.0;
        int peakBlockIndex = 0;
        var blockPower = new double[blocks];
        for (int b = 0; b < blocks; b++)
        {
            double sum = 0.0;
            for (int i = b * block; i < Math.Min(length, (b + 1) * block); i++) sum += energy[i];
            blockPower[b] = sum / block;
            if (blockPower[b] > peakBlock)
            {
                peakBlock = blockPower[b];
                peakBlockIndex = b;
            }
        }

        double floor = Math.Max(noise, 1e-300);
        double decayRangeDb = peakBlock > 0.0 ? 10.0 * Math.Log10(peakBlock / floor) : 0.0;

        // Truncated at the first block after the peak that is within 3 dB of the floor.
        int truncation = length;
        for (int b = peakBlockIndex + 1; b < blocks; b++)
        {
            if (blockPower[b] <= floor * 2.0)
            {
                truncation = b * block;
                break;
            }
        }
        truncation = Math.Max(1, truncation);

        // Chu's compensation: the floor's own energy taken out of every sample before integrating.
        var schroeder = new double[truncation];
        double running = 0.0;
        for (int i = truncation - 1; i >= 0; i--)
        {
            running += energy[i] - noise;
            schroeder[i] = running;
        }

        double total = schroeder[0];
        double OffsetS(int i) => (onset + i - pre) / fs;

        if (!(total > 0.0))
        {
            return new EnergyDecayBand(centreHz, [], [], null, null, null, null, null, null, null,
                Finite(decayRangeDb), OffsetS(truncation));
        }

        var levelDb = new double[truncation];
        for (int i = 0; i < truncation; i++)
            levelDb[i] = schroeder[i] > 0.0 ? 10.0 * Math.Log10(schroeder[i] / total) : -200.0;

        EnergyDecayFit? Fit(double fromDb, double toDb)
        {
            if (decayRangeDb < -toDb + FitMarginDb) return null;
            int a = -1, z = -1;
            for (int i = 0; i < truncation; i++)
            {
                if (a < 0 && levelDb[i] <= fromDb) a = i;
                if (levelDb[i] <= toDb)
                {
                    z = i;
                    break;
                }
            }
            if (a < 0 || z <= a + 1) return null;

            double sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
            int n = z - a + 1;
            for (int i = a; i <= z; i++)
            {
                double t = i / fs;
                double y = levelDb[i];
                sx += t;
                sy += y;
                sxx += t * t;
                sxy += t * y;
                syy += y * y;
            }
            double varX = (n * sxx) - (sx * sx);
            double varY = (n * syy) - (sy * sy);
            if (!(varX > 0.0) || !(varY > 0.0)) return null;
            double slope = ((n * sxy) - (sx * sy)) / varX;
            if (!(slope < 0.0)) return null;
            double intercept = (sy - (slope * sx)) / n;
            double r = ((n * sxy) - (sx * sy)) / Math.Sqrt(varX * varY);
            return new EnergyDecayFit(
                -60.0 / slope, -r, OffsetS(a), OffsetS(z), intercept + (slope * a / fs), slope);
        }

        // Early-to-late ratios, compensated like the curve, and null where the late part is not there.
        double EnergyBetween(int from, int to)
        {
            double sum = 0.0;
            for (int i = from; i < Math.Min(to, truncation); i++) sum += energy[i] - noise;
            return sum;
        }

        int n50 = (int)Math.Round(0.050 * fs);
        int n80 = (int)Math.Round(0.080 * fs);
        double? Clarity(int split)
        {
            if (truncation <= split) return null;
            double early = EnergyBetween(0, split);
            double late = EnergyBetween(split, truncation);
            return early > 0.0 && late > 0.0 ? 10.0 * Math.Log10(early / late) : null;
        }

        double? d50 = null;
        if (truncation > n50)
        {
            double early = EnergyBetween(0, n50);
            if (early > 0.0) d50 = Math.Clamp(100.0 * early / total, 0.0, 100.0);
        }

        double moment = 0.0;
        for (int i = 0; i < truncation; i++) moment += (i / fs) * (energy[i] - noise);
        double? centreTime = moment > 0.0 ? moment / total : null;

        // Thinned by stride; the curve is monotone, so nothing a reader could see is lost.
        int points = Math.Min(CurvePoints, truncation);
        var timeS = new float[points];
        var drawn = new float[points];
        for (int p = 0; p < points; p++)
        {
            int i = points == 1 ? 0 : (int)Math.Round((double)p * (truncation - 1) / (points - 1));
            timeS[p] = (float)OffsetS(i);
            drawn[p] = (float)levelDb[i];
        }

        return new EnergyDecayBand(
            centreHz, timeS, drawn,
            Fit(0.0, -10.0), Fit(-5.0, -25.0), Fit(-5.0, -35.0),
            Clarity(n50), Clarity(n80), d50, centreTime,
            Finite(decayRangeDb), OffsetS(truncation));
    }

    private static double Finite(double value) => double.IsFinite(value) ? value : 0.0;
}
