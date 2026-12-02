using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp;

/// <summary>
/// One point of a wanted response: a level at a frequency. The list of them is what a FIR block is
/// specified by.
/// </summary>
public sealed record ResponsePoint(double FreqHz, double GainDb);

/// <summary>
/// Designs a linear-phase FIR from a wanted magnitude response.
///
/// <para><b>Linear phase is the whole reason this kind exists</b>, and it is the one thing the
/// biquad blocks cannot do: every one of them is minimum phase, so a correction built out of them
/// carries its own phase shift with it. A symmetric FIR delays every frequency by exactly the same
/// <c>(taps − 1) / 2</c> samples, so what it does to a waveform's shape is only what the magnitude
/// says.</para>
///
/// <para><b>Frequency sampling, oversampled, then truncated and windowed.</b> The wanted magnitude
/// is sampled on a grid twice as long as the kernel, inverted to a zero-phase impulse response,
/// and the middle <c>taps</c> of it are taken and windowed. Sampling at the kernel's own length
/// instead is the textbook frequency-sampling design and passes exactly through the points asked
/// for — at the price of ringing between them, which on a log-spaced specification is where almost
/// all of the curve is. The window is what buys a monotone transition for a little width.</para>
///
/// <para><b>The window is a symmetric Hann and is not offered as a choice.</b> Symmetric rather
/// than the periodic form <see cref="Window"/> builds for analysis: a periodic window of odd length
/// is not symmetric, and a kernel that is not symmetric is not linear phase — so reusing that one
/// would have quietly produced the thing this class exists to avoid. One window rather than a
/// control because the tap count already trades transition width against cost, and because every
/// other choice is sharper at the price of ringing the specification did not ask for.</para>
///
/// <para><b>An odd tap count, always.</b> An even-length symmetric FIR delays by half a sample,
/// which is a real filter and a poor one to explain: the editor would have to draw a phase that is
/// exactly linear and a delay that is not an integer, and anything that later compensated for the
/// delay would have to resample. A requested count is rounded up to odd.</para>
/// </summary>
public static class FirDesign
{
    /// <summary>Below this a kernel cannot shape anything; the editor's own slider starts here.</summary>
    public const int MinTaps = 15;

    /// <summary>
    /// The longest kernel offered.
    ///
    /// <para>Not a limit of the arithmetic but of what stays comfortable: the editor designs the
    /// same kernel in the browser to draw it, at a cost that goes as the square of this, and the
    /// convolution's own cost against a <i>small</i> acquisition block goes up with it too. 4095
    /// taps is 85 ms at 48 kS/s and 21 ms at 192, which resolves well below anything this is for.
    /// </para>
    /// </summary>
    public const int MaxTaps = 4095;

    /// <summary>
    /// The wanted level at a frequency, interpolated between the points: <b>linear in dB against
    /// log frequency</b>, which is how the curve is drawn and how a reader reads it.
    ///
    /// <para>Outside the points the nearest one is held rather than extrapolated — a specification
    /// says nothing about what it does not mention, and a slope continued to DC or to Nyquist is a
    /// claim nobody made. The points are taken in the order given; an unsorted list is sorted by
    /// the caller.</para>
    /// </summary>
    public static double GainDbAt(IReadOnlyList<ResponsePoint> points, double freqHz)
    {
        ArgumentNullException.ThrowIfNull(points);
        if (points.Count == 0)
            return 0.0;
        if (points.Count == 1 || freqHz <= points[0].FreqHz)
            return points[0].GainDb;
        if (freqHz >= points[^1].FreqHz)
            return points[^1].GainDb;

        for (int i = 1; i < points.Count; i++)
        {
            if (freqHz > points[i].FreqHz)
                continue;

            var low = points[i - 1];
            var high = points[i];
            if (!(low.FreqHz > 0.0) || !(high.FreqHz > low.FreqHz))
                return high.GainDb;

            double t = Math.Log(freqHz / low.FreqHz) / Math.Log(high.FreqHz / low.FreqHz);
            return low.GainDb + (t * (high.GainDb - low.GainDb));
        }

        return points[^1].GainDb;
    }

    /// <summary>The tap count this one comes to: odd, and inside the two bounds.</summary>
    public static int ResolveTaps(int taps)
    {
        int clamped = Math.Clamp(taps, MinTaps, MaxTaps);
        return clamped % 2 == 0 ? clamped + 1 : clamped;
    }

    /// <summary>
    /// The kernel. Symmetric, so its own delay is <c>(taps − 1) / 2</c> samples at every frequency.
    /// </summary>
    public static double[] LinearPhase(
        IReadOnlyList<ResponsePoint> points,
        int taps,
        double sampleRateHz)
    {
        ArgumentNullException.ThrowIfNull(points);

        int n = ResolveTaps(taps);
        if (points.Count == 0 || !(sampleRateHz > 0.0))
            return Unity(n);

        int grid = TransformSize(2 * n);
        var spectrum = new Complex[(grid / 2) + 1];
        double binHz = sampleRateHz / grid;
        for (int k = 0; k < spectrum.Length; k++)
        {
            // DC takes the lowest point's level: a log interpolation has nothing to say at zero,
            // and holding the nearest point is what this does everywhere else outside the span.
            double freqHz = k == 0 ? points[0].FreqHz : k * binHz;
            spectrum[k] = new Complex(Math.Pow(10.0, GainDbAt(points, freqHz) / 20.0), 0.0);
        }

        // Zero phase in, so what comes out is circularly symmetric about index 0 -- which is what
        // lets the kernel be read off as the samples either side of it.
        var impulse = new double[grid];
        new FftFlatBackend().Inverse(spectrum, impulse);

        int centre = (n - 1) / 2;
        var kernel = new double[n];
        for (int m = 0; m < n; m++)
        {
            int index = ((m - centre) % grid + grid) % grid;
            kernel[m] = impulse[index];
        }

        ApplyHann(kernel);
        return kernel;
    }

    /// <summary>A kernel that passes the signal through, which is what no points mean.</summary>
    public static double[] Unity(int taps)
    {
        int n = ResolveTaps(taps);
        var kernel = new double[n];
        kernel[(n - 1) / 2] = 1.0;
        return kernel;
    }

    /// <summary>
    /// The symmetric Hann, in place. <c>w[0]</c> and <c>w[n−1]</c> are both zero and the two halves
    /// are mirror images, which is what keeps a symmetric kernel symmetric.
    /// </summary>
    private static void ApplyHann(Span<double> kernel)
    {
        int n = kernel.Length;
        if (n < 2)
            return;

        for (int i = 0; i < n; i++)
            kernel[i] *= 0.5 * (1.0 - Math.Cos(2.0 * Math.PI * i / (n - 1)));
    }

    /// <summary>
    /// The smallest power of two at or above <paramref name="wanted"/>, and never below 64 — the
    /// transform length both the design here and <c>FirStage</c>'s overlap-save use, so the two
    /// cannot come to round differently.
    /// </summary>
    internal static int TransformSize(int wanted)
    {
        int size = 64;
        while (size < wanted)
            size *= 2;
        return size;
    }
}
