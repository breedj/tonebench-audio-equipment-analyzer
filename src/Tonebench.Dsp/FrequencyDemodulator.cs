namespace Tonebench.Dsp;

/// <summary>
/// Turns a stream holding one test tone (3150 Hz for IEC / DIN, 3000 Hz for NAB / JIS) into its
/// instantaneous frequency, as a fractional deviation from the nominal carrier on a grid of about
/// 1.5 kHz -- the input of a wow and flutter reading.
///
/// <para><b>Two stages, both decimating FIRs evaluated only where an output is due.</b> The first
/// is a complex band-pass at the nominal carrier: its taps are a Kaiser low-pass's taps rotated to
/// the carrier, so one real-by-complex multiply-accumulate per tap mixes and filters at once, and
/// multiplying the result by the conjugate carrier phase at that instant brings it to baseband. It
/// keeps ±<see cref="PassbandHz"/> around the carrier -- a ±10 % speed error and a 200 Hz flutter
/// line on top of it -- and decimates to about 3 kHz. The phase step between two baseband samples
/// is the frequency offset, and it cannot wrap: a step of π would need an offset of half the
/// output rate, i.e. 1.5 kHz. The second stage low-passes that frequency signal and halves its
/// rate, the standards' band stopping at 200 Hz.</para>
///
/// <para><b>What is not a reading is NaN</b>, never a held or interpolated value: the first
/// samples while the filters fill, everything after a stream break until they have filled again
/// (the samples either side of a hole belong to different phases of the tone), and every sample
/// where the carrier has fallen <see cref="DropoutDb"/> below its own recent level -- a dropout on
/// tape, a scratch on a record. The analysis decides what to do with them; a demodulator that
/// papered over them would hand the detectors a frequency nobody measured.</para>
///
/// <para>Per channel and stateful; built per run, not per block.</para>
/// </summary>
public sealed class FrequencyDemodulator
{
    /// <summary>The half-width of the band kept around the carrier, Hz.</summary>
    public const double PassbandHz = 600.0;

    /// <summary>The stop-band attenuation both stages are designed for, dB.</summary>
    public const double StopbandDb = 100.0;

    /// <summary>How far the carrier may fall below its running level before a sample is a dropout, dB.</summary>
    public const double DropoutDb = 20.0;

    /// <summary>The time constant of the carrier's running level, seconds.</summary>
    public const double LevelTimeConstantS = 0.5;

    private const double FirstStageRateHz = 3000.0;

    private readonly double _carrierHz;

    // Stage 1: complex taps, a doubled ring of input samples so the window is always contiguous.
    private readonly double[] _tapRe;
    private readonly double[] _tapIm;
    private readonly double[] _ring;
    private readonly int _decimation1;
    private int _ringPos;
    private int _filled;
    private int _countdown1;

    // The carrier's phase at the current input sample, in cycles, reduced to [0, 1).
    private readonly double _cyclesPerSample;
    private double _carrierCycles;

    private double _previousRe;
    private double _previousIm;
    private bool _havePrevious;
    private double _levelPeak;
    private readonly double _levelAlpha;

    // Stage 2: real low-pass over the stage-1 frequency signal, decimating by two.
    private readonly double[] _taps2;
    private readonly double[] _ring2;
    private int _ring2Pos;
    private int _validRun2;
    private int _countdown2;

    /// <param name="sampleRateHz">The rate of the stream fed to <see cref="Write"/>.</param>
    /// <param name="carrierHz">The nominal test-tone frequency the deviation is reckoned from.</param>
    public FrequencyDemodulator(double sampleRateHz, double carrierHz)
    {
        if (!(sampleRateHz >= 8000.0))
            throw new ArgumentOutOfRangeException(nameof(sampleRateHz), "Wow and flutter needs a sample rate of at least 8 kHz.");
        if (!(carrierHz > 0.0 && carrierHz * 1.2 < sampleRateHz / 2.0))
            throw new ArgumentOutOfRangeException(nameof(carrierHz), "The carrier must lie well below the Nyquist frequency.");

        SampleRateHz = sampleRateHz;
        _carrierHz = carrierHz;
        _decimation1 = Math.Max(1, (int)Math.Round(sampleRateHz / FirstStageRateHz));
        double rate1 = sampleRateHz / _decimation1;

        // Kaiser low-pass, pass edge PassbandHz, stop edge where the decimation folds back onto it.
        var lowPass = KaiserLowPass(sampleRateHz, PassbandHz, rate1 - PassbandHz, StopbandDb);
        int n1 = lowPass.Length;
        _tapRe = new double[n1];
        _tapIm = new double[n1];
        double w = 2.0 * Math.PI * carrierHz / sampleRateHz;
        for (int k = 0; k < n1; k++)
        {
            // Tap k multiplies x[n-k]; rotating it by e^{+jwk} and the sum by e^{-jwn} is the mixer.
            _tapRe[k] = lowPass[k] * Math.Cos(w * k);
            _tapIm[k] = lowPass[k] * Math.Sin(w * k);
        }

        _ring = new double[2 * n1];
        _countdown1 = _decimation1;
        _cyclesPerSample = carrierHz / sampleRateHz;
        _levelAlpha = 1.0 - Math.Exp(-1.0 / (LevelTimeConstantS * rate1));

        // Stage 2: pass 300 Hz, stop where halving the rate folds onto 300 Hz.
        _taps2 = KaiserLowPass(rate1, 300.0, rate1 / 2.0 - 300.0, StopbandDb);
        _ring2 = new double[2 * _taps2.Length];
        _countdown2 = 2;

        OutputRateHz = rate1 / 2.0;
        LatencyS = ((n1 - 1) / 2.0 / sampleRateHz) + ((_taps2.Length - 1) / 2.0 / rate1);
    }

    /// <summary>The input stream's rate.</summary>
    public double SampleRateHz { get; }

    /// <summary>The rate of the deviation samples <see cref="Write"/> produces: the input rate over a whole factor, about 1.5 kHz.</summary>
    public double OutputRateHz { get; }

    /// <summary>The filters' combined group delay, seconds -- how far behind the input an output sample describes.</summary>
    public double LatencyS { get; }

    /// <summary>The carrier's running peak amplitude, in the input's own units, or 0 before any carrier was seen.</summary>
    public double CarrierPeak => _levelPeak;

    /// <summary>How many output samples were dropouts (the carrier fell away), counted since construction.</summary>
    public long DropoutSamples { get; private set; }

    /// <summary>
    /// Feeds one block of one channel of an interleaved stream and appends the deviation samples
    /// that fell due, as <c>f / f_nominal - 1</c>, NaN where there is no reading.
    /// </summary>
    /// <param name="interleaved">The block, all channels interleaved.</param>
    /// <param name="channelCount">The number of channels interleaved in it.</param>
    /// <param name="channel">The channel to read.</param>
    /// <param name="scale">A gain applied to every sample (the external input gain), which changes only <see cref="CarrierPeak"/>.</param>
    /// <param name="startsAfterDiscontinuity">The stream broke before this block: the filters are emptied and refill.</param>
    /// <param name="output">Where the deviation samples are appended.</param>
    public void Write(
        ReadOnlySpan<float> interleaved, int channelCount, int channel, double scale,
        bool startsAfterDiscontinuity, List<float> output)
    {
        if (startsAfterDiscontinuity)
            Restart();

        int n1 = _tapRe.Length;
        for (int i = channel; i < interleaved.Length; i += channelCount)
        {
            double x = interleaved[i] * scale;
            _ring[_ringPos] = x;
            _ring[_ringPos + n1] = x;
            _ringPos = _ringPos + 1 == n1 ? 0 : _ringPos + 1;
            if (_filled < n1)
                _filled++;

            _carrierCycles += _cyclesPerSample;
            if (_carrierCycles >= 1.0)
                _carrierCycles -= Math.Floor(_carrierCycles);

            if (--_countdown1 > 0)
                continue;
            _countdown1 = _decimation1;

            if (_filled < n1)
            {
                _havePrevious = false;
                PushStage2(double.NaN, output);
                continue;
            }

            // The newest sample is at _ringPos - 1, i.e. x[n] at offset (ringPos - 1 + n1) in the
            // doubled ring; x[n-k] is then k places before it. Read the window oldest-first.
            int newest = _ringPos - 1 + n1;
            double re = 0.0, im = 0.0;
            for (int k = 0; k < n1; k++)
            {
                double v = _ring[newest - k];
                re += _tapRe[k] * v;
                im += _tapIm[k] * v;
            }

            // Bring to baseband: multiply by e^{-j 2π cycles}.
            double angle = -2.0 * Math.PI * _carrierCycles;
            double c = Math.Cos(angle), s = Math.Sin(angle);
            double bre = (re * c) - (im * s);
            double bim = (re * s) + (im * c);

            double peak = 2.0 * Math.Sqrt((bre * bre) + (bim * bim));
            bool dropout = _levelPeak > 0.0 && peak < _levelPeak * Math.Pow(10.0, -DropoutDb / 20.0);
            if (_levelPeak == 0.0)
                _levelPeak = peak;
            else if (!dropout)
                _levelPeak += (peak - _levelPeak) * _levelAlpha;

            double deviation = double.NaN;
            if (dropout)
            {
                DropoutSamples++;
                _havePrevious = false;
            }
            else
            {
                if (_havePrevious)
                {
                    // arg(y[m] * conj(y[m-1])): the phase advance over one output period.
                    double pr = (bre * _previousRe) + (bim * _previousIm);
                    double pi = (bim * _previousRe) - (bre * _previousIm);
                    double step = Math.Atan2(pi, pr);
                    deviation = step * (SampleRateHz / _decimation1) / (2.0 * Math.PI * _carrierHz);
                }

                _previousRe = bre;
                _previousIm = bim;
                _havePrevious = true;
            }

            PushStage2(deviation, output);
        }
    }

    private void PushStage2(double value, List<float> output)
    {
        int n2 = _taps2.Length;
        bool valid = !double.IsNaN(value);
        _ring2[_ring2Pos] = valid ? value : 0.0;
        _ring2[_ring2Pos + n2] = valid ? value : 0.0;
        _ring2Pos = _ring2Pos + 1 == n2 ? 0 : _ring2Pos + 1;
        _validRun2 = valid ? _validRun2 + 1 : 0;

        if (--_countdown2 > 0)
            return;
        _countdown2 = 2;

        if (_validRun2 < n2)
        {
            output.Add(float.NaN);
            return;
        }

        int newest = _ring2Pos - 1 + n2;
        double sum = 0.0;
        for (int k = 0; k < n2; k++)
            sum += _taps2[k] * _ring2[newest - k];
        output.Add((float)sum);
    }

    private void Restart()
    {
        _filled = 0;
        _havePrevious = false;
        _validRun2 = 0;
    }

    /// <summary>
    /// A Kaiser-window linear-phase low-pass with unity DC gain, its length from Kaiser's formula
    /// for the transition and the attenuation asked for, made odd so the delay is whole samples.
    /// </summary>
    internal static double[] KaiserLowPass(double sampleRateHz, double passHz, double stopHz, double attenuationDb)
    {
        double transition = 2.0 * Math.PI * (stopHz - passHz) / sampleRateHz;
        int length = (int)Math.Ceiling(((attenuationDb - 8.0) / (2.285 * transition)) + 1.0);
        if (length % 2 == 0)
            length++;
        length = Math.Max(length, 3);

        double beta = attenuationDb > 50.0
            ? 0.1102 * (attenuationDb - 8.7)
            : 0.5842 * Math.Pow(attenuationDb - 21.0, 0.4) + (0.07886 * (attenuationDb - 21.0));
        double cutoff = (passHz + stopHz) / 2.0 / sampleRateHz; // cycles per sample
        double centre = (length - 1) / 2.0;
        double norm = Window.BesselI0(beta);

        var taps = new double[length];
        double sum = 0.0;
        for (int k = 0; k < length; k++)
        {
            double t = k - centre;
            double sinc = t == 0.0 ? 2.0 * cutoff : Math.Sin(2.0 * Math.PI * cutoff * t) / (Math.PI * t);
            double r = t / centre;
            double kaiser = Window.BesselI0(beta * Math.Sqrt(Math.Max(0.0, 1.0 - (r * r)))) / norm;
            taps[k] = sinc * kaiser;
            sum += taps[k];
        }

        for (int k = 0; k < length; k++)
            taps[k] /= sum;
        return taps;
    }
}
