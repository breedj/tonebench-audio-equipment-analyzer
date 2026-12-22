namespace Tonebench.Dsp;

/// <summary>
/// What a <see cref="LevelMeter"/> reads at one moment. Every level is in dBV and sine-equivalent: a
/// steady 1 kHz sine of 1 V rms reads 0 dBV on all of them, whatever each rectifier does inside.
/// </summary>
/// <param name="RmsFastDbv">True RMS, exponential average of 125 ms (IEC 61672 "Fast").</param>
/// <param name="RmsSlowDbv">True RMS, exponential average of 1 s ("Slow").</param>
/// <param name="VuDbv">The VU movement's position.</param>
/// <param name="PpmTypeIDbv">Programme meter, type I (DIN, Nordic): the highest since the last <see cref="LevelMeter.Take"/>.</param>
/// <param name="PpmTypeIIDbv">Programme meter, type II (BBC, EBU): likewise.</param>
public readonly record struct LevelMeterReading(
    double RmsFastDbv, double RmsSlowDbv, double VuDbv, double PpmTypeIDbv, double PpmTypeIIDbv);

/// <summary>
/// One input's level meters with the ballistics their standards name, fed the stream sample by
/// sample: RMS fast and slow, VU (IEC 60268-17) and the two programme-meter types (IEC 60268-10).
///
/// <para><b>Fed the stream and not FFT records</b>, because every one of them is a statement about
/// time: a VU needle takes 300 ms and a type I programme meter 5 ms, where a 65 536-point record is
/// a third of a second long and arrives with flushes between.</para>
///
/// <para><b>The rectifying meters run on an oversampled signal</b> (at least ~176 kHz). A rectifier
/// makes harmonics, and at 48 kHz those of a 12 kHz tone land back on DC: the reading would depend
/// on where on the wave the four samples of a cycle happen to fall, by up to 3 dB.</para>
///
/// <para><b>DC is tracked and removed first.</b> The analyzer's inputs are AC-coupled and what is
/// left is their own standing offset, a few millivolts, which a rectifier would otherwise read as a
/// signal at about -50 dBV. The tracker is a 1 Hz low-pass, so 20 Hz loses 0.01 dB.</para>
///
/// <para>Not thread-safe: one stream thread feeds and reads it.</para>
/// </summary>
public sealed class LevelMeter
{
    /// <summary>What an input with nothing on it reads, rather than minus infinity.</summary>
    public const double FloorDbv = -200.0;

    /// <summary>The oversampled rate the rectifiers run at is never below this.</summary>
    private const double MinDetectorRateHz = 170_000.0;

    private const double FastS = 0.125;
    private const double SlowS = 1.0;

    /// <summary>
    /// The VU movement: 99 % of a step in 300 ms with 1.25 % overshoot (IEC 60268-17 asks 1 to
    /// 1.5 %), solved for the second-order system. The same two numbers as Lobdell and Allen, J.
    /// Acoust. Soc. Am. 121 (2007), appendix A.
    /// </summary>
    private const double VuDamping = 0.81272;
    private const double VuNaturalRadS = 13.512;

    /// <summary>
    /// The programme meters: two charging branches averaged, one fall. One branch cannot meet the
    /// standard's tone-burst table (it is too kind to the 0.5 ms burst when it is right at 5 ms);
    /// these were fitted to it with 5 kHz bursts and land within 0.6 dB at every duration, the
    /// tolerances there being 0.5 to 2 dB. The falls are the standard's: 20 dB in 1.7 s and 24 dB
    /// in 2.8 s.
    /// </summary>
    private static readonly (double Slow, double Fast, double FallDbPerS) TypeI = (410.8, 1185.3, 20.0 / 1.7);
    private static readonly (double Slow, double Fast, double FallDbPerS) TypeII = (202.7, 832.6, 24.0 / 2.8);

    /// <summary>How long after the first sample nothing is read: the DC tracker settling, seeded from the first tenth of a second.</summary>
    private const double WarmUpS = 0.5;
    private const double DcSeedS = 0.1;

    private readonly double _rateHz;
    private readonly Oversampler _oversampler;
    private readonly double _dcAlpha;
    private readonly double _fastAlpha;
    private readonly double _slowAlpha;
    private readonly double _vuDt;
    private readonly long _dcSeedFrames;
    private readonly long _warmUpFrames;

    private double _dc;
    private double _dcSum;
    private long _frames;
    private int _skip;

    private double _fast;
    private double _slow;
    private double _vu;
    private double _vuVelocity;
    private QuasiPeak _typeI;
    private QuasiPeak _typeII;

    public LevelMeter(double sampleRateHz)
    {
        if (!(sampleRateHz >= 8000.0))
            throw new ArgumentOutOfRangeException(nameof(sampleRateHz), "The level meters need a sample rate of at least 8 kHz.");

        _rateHz = sampleRateHz;
        int factor = 1;
        while (sampleRateHz * factor < MinDetectorRateHz)
            factor *= 2;
        _oversampler = new Oversampler(factor);
        DetectorRateHz = sampleRateHz * factor;

        _dcAlpha = 1.0 - Math.Exp(-2.0 * Math.PI * 1.0 / sampleRateHz);
        _fastAlpha = 1.0 - Math.Exp(-1.0 / (FastS * sampleRateHz));
        _slowAlpha = 1.0 - Math.Exp(-1.0 / (SlowS * sampleRateHz));
        _vuDt = 1.0 / DetectorRateHz;
        _dcSeedFrames = (long)(DcSeedS * sampleRateHz);
        _warmUpFrames = (long)(WarmUpS * sampleRateHz);
        _typeI = QuasiPeak.For(TypeI, DetectorRateHz);
        _typeII = QuasiPeak.For(TypeII, DetectorRateHz);
    }

    /// <summary>The rate the VU and programme-meter rectifiers run at.</summary>
    public double DetectorRateHz { get; }

    /// <summary>False for the first half second of a stream, while the inputs' standing offset is being found.</summary>
    public bool Ready => _frames >= _warmUpFrames;

    /// <summary>
    /// The stream broke before the next sample: what is in the interpolator is not its neighbour, and
    /// a step there would read as a peak. The meters themselves carry on from where they were -- a
    /// needle does not jump to zero because a transfer was lost.
    /// </summary>
    public void Break()
    {
        _oversampler.Clear();
        _skip = _oversampler.HistoryFrames;
    }

    /// <summary>Takes the next samples of the input, in volts.</summary>
    public void Process(ReadOnlySpan<double> volts)
    {
        Span<double> detector = stackalloc double[_oversampler.Factor];

        foreach (double raw in volts)
        {
            _frames++;
            if (_frames <= _dcSeedFrames)
            {
                _dcSum += raw;
                _dc = _dcSum / _frames;
            }
            else
            {
                _dc += _dcAlpha * (raw - _dc);
            }

            double x = raw - _dc;
            _oversampler.Next(x, detector);

            if (_frames < _warmUpFrames)
                continue;

            double square = x * x;
            _fast += _fastAlpha * (square - _fast);
            _slow += _slowAlpha * (square - _slow);

            if (_skip > 0)
            {
                _skip--;
                continue;
            }

            foreach (double sample in detector)
            {
                double rectified = Math.Abs(sample);

                // Semi-implicit Euler: the movement is a 2 Hz system stepped at 176 kHz or more.
                _vuVelocity += _vuDt * ((VuNaturalRadS * VuNaturalRadS * (rectified - _vu))
                    - (2.0 * VuDamping * VuNaturalRadS * _vuVelocity));
                _vu += _vuDt * _vuVelocity;

                _typeI.Next(rectified);
                _typeII.Next(rectified);
            }
        }
    }

    /// <summary>The readings now, and restarts the programme meters' "highest since".</summary>
    public LevelMeterReading Take()
    {
        // Average of a rectified sine is 2√2/π of its RMS; a quasi-peak reads close to its crest.
        double vuRms = Math.Max(0.0, _vu) * Math.PI / (2.0 * Math.Sqrt(2.0));
        return new LevelMeterReading(
            PowerToDbv(_fast),
            PowerToDbv(_slow),
            VoltsToDbv(vuRms),
            VoltsToDbv(_typeI.TakeHighest() / Math.Sqrt(2.0)),
            VoltsToDbv(_typeII.TakeHighest() / Math.Sqrt(2.0)));
    }

    private static double VoltsToDbv(double volts) => volts > 1e-10 ? 20.0 * Math.Log10(volts) : FloorDbv;

    private static double PowerToDbv(double power) => power > 1e-20 ? 10.0 * Math.Log10(power) : FloorDbv;

    /// <summary>A rectifier charging two capacitors through different resistances and discharging both at one constant rate in dB.</summary>
    private struct QuasiPeak
    {
        private double _slowAlpha;
        private double _fastAlpha;
        private double _fall;
        private double _gain;
        private double _slow;
        private double _fast;
        private double _highest;

        public static QuasiPeak For((double Slow, double Fast, double FallDbPerS) type, double rateHz)
        {
            var meter = new QuasiPeak
            {
                _slowAlpha = 1.0 - Math.Exp(-type.Slow / rateHz),
                _fastAlpha = 1.0 - Math.Exp(-type.Fast / rateHz),
                _fall = Math.Pow(10.0, -type.FallDbPerS / 20.0 / rateHz),
                _gain = 1.0,
            };

            // The capacitors charge only near the crest and leak all the time, so a steady tone
            // settles a little under it. Aligned on a 1 kHz sine, as the real instrument is.
            var probe = meter;
            double step = 2.0 * Math.PI * 1000.0 / rateHz;
            int settle = (int)(0.3 * rateHz);
            for (int i = 0; i < settle; i++)
                probe.Next(Math.Abs(Math.Sin(step * i)));
            meter._gain = 1.0 / probe.TakeHighest();
            return meter;
        }

        public void Next(double rectified)
        {
            _slow *= _fall;
            _fast *= _fall;
            if (rectified > _slow)
                _slow += _slowAlpha * (rectified - _slow);
            if (rectified > _fast)
                _fast += _fastAlpha * (rectified - _fast);
            double value = 0.5 * (_slow + _fast);
            if (value > _highest)
                _highest = value;
        }

        /// <summary>The highest value since the last call, or where it stands now where nothing charged it since.</summary>
        public double TakeHighest()
        {
            double highest = _highest * _gain;
            _highest = 0.0;
            return highest;
        }
    }

    /// <summary>Kaiser-windowed sinc interpolation by a whole power of two, one input sample in and <see cref="Factor"/> out.</summary>
    private sealed class Oversampler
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
}
