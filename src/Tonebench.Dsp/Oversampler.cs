namespace Tonebench.Dsp;

/// <summary>Kaiser-windowed sinc interpolation by a whole power of two, one input sample in and <see cref="Factor"/> out.</summary>
internal sealed class Oversampler
{
    private const int TapsPerPhase = 32;
    private const double Beta = 5.0;

    private readonly double[][] _phases;
    private readonly double[] _ring = new double[2 * TapsPerPhase];
    private int _position;

    public Oversampler(int factor)
    {
        Factor = factor;
        _phases = new double[factor][];
        if (factor == 1)
            return;

        for (int phase = 0; phase < factor; phase++)
        {
            var taps = new double[TapsPerPhase];
            double sum = 0.0;
            for (int k = 0; k < TapsPerPhase; k++)
            {
                double t = k - ((TapsPerPhase / 2) - 1) - ((double)phase / factor);
                double edge = t / (TapsPerPhase / 2.0);
                double window = Math.Abs(edge) >= 1.0 ? 0.0 : BesselI0(Beta * Math.Sqrt(1.0 - (edge * edge))) / BesselI0(Beta);
                double sinc = Math.Abs(t) < 1e-12 ? 1.0 : Math.Sin(Math.PI * t) / (Math.PI * t);
                taps[k] = sinc * window;
                sum += taps[k];
            }

            for (int k = 0; k < TapsPerPhase; k++)
                taps[k] /= sum;
            _phases[phase] = taps;
        }
    }

    public int Factor { get; }

    /// <summary>How many samples the interpolator has to have seen before what it answers is all signal.</summary>
    public int HistoryFrames => Factor == 1 ? 0 : TapsPerPhase;

    public void Clear() => Array.Clear(_ring);

    public void Next(double x, Span<double> output)
    {
        if (Factor == 1)
        {
            output[0] = x;
            return;
        }

        // Written twice so the newest TapsPerPhase samples are always one contiguous run.
        _ring[_position] = x;
        _ring[_position + TapsPerPhase] = x;
        _position = (_position + 1) % TapsPerPhase;

        var history = _ring.AsSpan(_position, TapsPerPhase);
        for (int phase = 0; phase < Factor; phase++)
        {
            double[] taps = _phases[phase];
            double sum = 0.0;
            for (int k = 0; k < TapsPerPhase; k++)
                sum += taps[k] * history[k];
            output[phase] = sum;
        }
    }

    private static double BesselI0(double x)
    {
        double sum = 1.0;
        double term = 1.0;
        for (int k = 1; k < 40; k++)
        {
            term *= x / (2.0 * k) * (x / (2.0 * k));
            sum += term;
        }

        return sum;
    }
}
