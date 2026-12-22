namespace Tonebench.Dsp;

/// <summary>What a <see cref="Goniometer"/> reads at one moment.</summary>
/// <param name="DirectionsDbv">
/// The highest level in each direction since the last <see cref="Goniometer.Take"/>:
/// <see cref="Goniometer.DirectionCount"/> of them, clockwise from mono, dBV and sine-equivalent.
/// </param>
/// <param name="LeftDbv">The left input's RMS level, averaged over 300 ms, as are all the figures below.</param>
/// <param name="MidDbv">RMS of (L + R) / 2: what a mono sum keeps.</param>
/// <param name="SideDbv">RMS of (L - R) / 2: what a mono sum loses.</param>
/// <param name="Correlation">
/// +1 where the inputs are the same but for level, 0 where they have nothing in common, -1 where one is
/// the other inverted. Null where an input is exactly silent.
/// </param>
public sealed record GoniometerReading(
    double[] DirectionsDbv, double LeftDbv, double RightDbv, double MidDbv, double SideDbv, double? Correlation);

/// <summary>
/// The stereo goniometer: how loud the two inputs are in each <i>direction</i> between left, mono,
/// right and out of phase, fed the stream sample by sample, with the correlation of the two.
///
/// <para><b>The circle is twice the angle.</b> Plot left against right and a sample and its negative
/// are the same direction, so a direction repeats every half turn. Doubling the angle opens that
/// half turn out to a whole circle in which every direction appears once: mono at the top, right at
/// the right, inverted (side) at the bottom, left at the left. The upper half is then exactly the
/// samples with L·R above zero -- positive correlation -- and the lower half the rest.</para>
///
/// <para><b>A direction's level is √(L² + R²)</b>, the two inputs' powers together. So a tone on one
/// input alone reads its own level, a source panned across at constant power keeps its radius, and
/// two equal tones a quarter turn apart draw a perfect circle.</para>
///
/// <para><b>The line between two samples is followed, not only its ends.</b> A steady tone at a whole
/// fraction of the sample rate gives the same few points for ever, which would draw as a few spokes
/// where the signal is an ellipse. The chord's distance from the centre is exact for every direction
/// it crosses, so a mono tone still draws nothing beside its own line. It cuts inside the curve
/// between two far-apart samples, which is what the oversampling (as <see cref="LevelMeter"/>'s) is
/// for: at 20 kHz it is 0.6 dB at the worst.</para>
///
/// <para>Not thread-safe: one stream thread feeds and reads it.</para>
/// </summary>
public sealed class Goniometer
{
    /// <summary>Directions round the circle: 3 degrees apart, so left, mono, right and side each fall on one.</summary>
    public const int DirectionCount = 120;

    /// <summary>What a silent direction or input reads, rather than minus infinity.</summary>
    public const double FloorDbv = LevelMeter.FloorDbv;

    private const double MinDetectorRateHz = 170_000.0;
    private const double AverageS = 0.3;
    private const double WarmUpS = 0.5;
    private const double DcSeedS = 0.1;

    /// <summary>Steps of the undoubled angle in one whole turn: a direction and its opposite are the same one.</summary>
    private const int Steps = 2 * DirectionCount;

    private static readonly double[] StepCos = [.. Enumerable.Range(0, Steps).Select(k => Math.Cos(2.0 * Math.PI * k / Steps))];
    private static readonly double[] StepSin = [.. Enumerable.Range(0, Steps).Select(k => Math.Sin(2.0 * Math.PI * k / Steps))];

    private readonly Oversampler _leftOversampler;
    private readonly Oversampler _rightOversampler;
    private readonly double _dcAlpha;
    private readonly double _averageAlpha;
    private readonly long _dcSeedFrames;
    private readonly long _warmUpFrames;

    private readonly double[] _highestSquared = new double[DirectionCount];
    private double _leftDc;
    private double _rightDc;
    private long _frames;
    private int _skip;

    // The point before this one, on the mono (u) and right-minus-left (v) axes.
    private bool _hasPrevious;
    private double _u;
    private double _v;
    private double _step;

    private double _ll;
    private double _rr;
    private double _lr;

    public Goniometer(double sampleRateHz)
    {
        if (!(sampleRateHz >= 8000.0))
            throw new ArgumentOutOfRangeException(nameof(sampleRateHz), "The goniometer needs a sample rate of at least 8 kHz.");

        int factor = 1;
        while (sampleRateHz * factor < MinDetectorRateHz)
            factor *= 2;
        _leftOversampler = new Oversampler(factor);
        _rightOversampler = new Oversampler(factor);

        _dcAlpha = 1.0 - Math.Exp(-2.0 * Math.PI / sampleRateHz);
        _averageAlpha = 1.0 - Math.Exp(-1.0 / (AverageS * sampleRateHz));
        _dcSeedFrames = (long)(DcSeedS * sampleRateHz);
        _warmUpFrames = (long)(WarmUpS * sampleRateHz);
    }

    /// <summary>False for the first half second of a stream, while the inputs' standing offset is being found.</summary>
    public bool Ready => _frames >= _warmUpFrames;

    /// <summary>The stream broke before the next sample, so no line joins it to the last one.</summary>
    public void Break()
    {
        _leftOversampler.Clear();
        _rightOversampler.Clear();
        _skip = _leftOversampler.HistoryFrames;
        _hasPrevious = false;
    }

    /// <summary>Takes the next samples of both inputs, in volts, taken at the same instants.</summary>
    public void Process(ReadOnlySpan<double> left, ReadOnlySpan<double> right)
    {
        if (left.Length != right.Length)
            throw new ArgumentException("Both inputs need the same number of samples.", nameof(right));

        Span<double> l = stackalloc double[_leftOversampler.Factor];
        Span<double> r = stackalloc double[_rightOversampler.Factor];

        for (int i = 0; i < left.Length; i++)
        {
            _frames++;

            // A running mean to begin with, then a 1 Hz tracker: LevelMeter's, for its reason.
            double alpha = _frames <= _dcSeedFrames ? 1.0 / _frames : _dcAlpha;
            _leftDc += alpha * (left[i] - _leftDc);
            _rightDc += alpha * (right[i] - _rightDc);
            double x = left[i] - _leftDc;
            double y = right[i] - _rightDc;

            _leftOversampler.Next(x, l);
            _rightOversampler.Next(y, r);
            if (_frames < _warmUpFrames)
                continue;

            _ll += _averageAlpha * ((x * x) - _ll);
            _rr += _averageAlpha * ((y * y) - _rr);
            _lr += _averageAlpha * ((x * y) - _lr);

            if (_skip > 0)
            {
                _skip--;
                continue;
            }

            for (int k = 0; k < l.Length; k++)
                Point(l[k], r[k]);
        }
    }

    /// <summary>The reading now, and restarts every direction's "highest since".</summary>
    public GoniometerReading Take()
    {
        var directions = new double[DirectionCount];
        for (int i = 0; i < DirectionCount; i++)
            directions[i] = PowerToDbv(0.5 * _highestSquared[i]);
        Array.Clear(_highestSquared);

        double product = Math.Sqrt(_ll) * Math.Sqrt(_rr);
        return new GoniometerReading(
            directions,
            PowerToDbv(_ll),
            PowerToDbv(_rr),
            PowerToDbv(0.25 * (_ll + _rr + (2.0 * _lr))),
            PowerToDbv(0.25 * (_ll + _rr - (2.0 * _lr))),
            product > 0.0 ? Math.Clamp(_lr / product, -1.0, 1.0) : null);
    }

    private void Point(double left, double right)
    {
        // Scaled by 1/√2 so that u² + v² is L² + R².
        double u = (left + right) * 0.70710678118654752;
        double v = (right - left) * 0.70710678118654752;
        double step = Math.Atan2(v, u) * (Steps / (2.0 * Math.PI));

        Raise((int)Math.Round(step), (u * u) + (v * v));

        if (_hasPrevious)
        {
            // The short way round, which is the way a straight line goes.
            double sweep = step - _step;
            if (sweep > DirectionCount)
                sweep -= Steps;
            else if (sweep < -DirectionCount)
                sweep += Steps;

            double cross = (_u * v) - (_v * u);
            double du = u - _u;
            double dv = v - _v;
            int first = (int)Math.Ceiling(Math.Min(_step, _step + sweep));
            int last = (int)Math.Floor(Math.Max(_step, _step + sweep));
            double crossSquared = cross * cross;
            int at = Wrap(first, Steps);
            for (int k = first; k <= last; k++, at = at == Steps - 1 ? 0 : at + 1)
            {
                double across = (StepCos[at] * dv) - (StepSin[at] * du);
                int direction = at >= DirectionCount ? at - DirectionCount : at;

                // The division only for a line that is further out than what is there: on noise a
                // line crosses some sixty directions and hardly ever raises one.
                if (crossSquared <= _highestSquared[direction] * across * across)
                    continue;

                // Never beyond the further end, whatever rounding makes of a line almost along the axis.
                double limit = Math.Max((u * u) + (v * v), (_u * _u) + (_v * _v));
                Raise(direction, across == 0.0 ? 0.0 : Math.Min(crossSquared / (across * across), limit));
            }
        }

        _hasPrevious = true;
        _u = u;
        _v = v;
        _step = step;
    }

    private void Raise(int step, double squared)
    {
        int direction = Wrap(step, DirectionCount);
        if (squared > _highestSquared[direction])
            _highestSquared[direction] = squared;
    }

    private static int Wrap(int value, int count)
    {
        int wrapped = value % count;
        return wrapped < 0 ? wrapped + count : wrapped;
    }

    private static double PowerToDbv(double power) => power > 1e-20 ? 10.0 * Math.Log10(power) : FloorDbv;
}
