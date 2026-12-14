using Tonebench.Dsp;

namespace Tonebench.App.Streaming;

/// <summary>
/// The wow and flutter measurement's tap on the sample stream: while armed it frequency-demodulates
/// each input it was asked for, block by block, and keeps the deviation signal for the runner to
/// analyse.
///
/// <para><b>Why a tap and not FFT records.</b> A flutter reading is about the time between two
/// records as much as within one: a quasi-continuous frequency signal of a 0.5 Hz wow needs tens of
/// seconds without a seam, and the pipeline hands out records with flushes between them. So this
/// sits beside the oscilloscope's engine in <c>DeviceSessionService.ForwardBlock</c>, sees every
/// block the acquisition delivers, and copies what it needs; disarmed it returns at once.</para>
///
/// <para><b>A stream break empties the demodulators</b> -- the samples either side of a hole are
/// different phases of the tone -- so the deviation carries NaN until they have filled again, and
/// the analysis counts it as a dropout. Nothing is spliced.</para>
///
/// <para>Written on the stream thread, read on the runner's; one lock, held for a block's
/// demodulation or for a copy of what has been kept.</para>
/// </summary>
public sealed class FlutterEngine
{
    private readonly object _lock = new();
    private FrequencyDemodulator?[] _demodulators = [];
    private List<float>?[] _deviations = [];
    private int _maxSamples;
    private bool _armed;

    /// <summary>Whether a run is capturing.</summary>
    public bool Armed
    {
        get { lock (_lock) return _armed; }
    }

    /// <summary>
    /// Starts capturing: a fresh demodulator per input asked for, from the next block on.
    /// </summary>
    /// <param name="maxSeconds">The longest the deviation is kept for; past it, capturing stops by itself.</param>
    public void Arm(double sampleRateHz, double carrierHz, bool left, bool right, double maxSeconds)
    {
        lock (_lock)
        {
            _demodulators =
            [
                left ? new FrequencyDemodulator(sampleRateHz, carrierHz) : null,
                right ? new FrequencyDemodulator(sampleRateHz, carrierHz) : null,
            ];
            _deviations = [left ? [] : null, right ? [] : null];
            double rate = (_demodulators[0] ?? _demodulators[1])!.OutputRateHz;
            _maxSamples = (int)Math.Ceiling(maxSeconds * rate);
            _armed = true;
        }
    }

    /// <summary>Stops capturing; what was kept stays readable until the next <see cref="Arm"/>.</summary>
    public void Disarm()
    {
        lock (_lock)
            _armed = false;
    }

    /// <summary>
    /// One block of the stream.
    /// </summary>
    /// <param name="interleaved">The block's samples, channels interleaved, analyzer volts.</param>
    /// <param name="scale">Per channel, the external input gain; its length is the channel count.</param>
    /// <param name="startsAfterDiscontinuity">The stream broke before this block.</param>
    public void Write(ReadOnlySpan<float> interleaved, ReadOnlySpan<double> scale, bool startsAfterDiscontinuity)
    {
        lock (_lock)
        {
            if (!_armed)
                return;

            int channels = scale.Length;
            for (int ch = 0; ch < _demodulators.Length && ch < channels; ch++)
            {
                if (_demodulators[ch] is not { } demod || _deviations[ch] is not { } kept)
                    continue;
                demod.Write(interleaved, channels, ch, scale[ch], startsAfterDiscontinuity, kept);
                if (kept.Count >= _maxSamples)
                    _armed = false;
            }
        }
    }

    /// <summary>A copy of what has been kept so far, per input (null for one not read), the deviation's rate and each input's carrier peak in volts.</summary>
    public FlutterCapture Snapshot()
    {
        lock (_lock)
        {
            var demod = _demodulators.FirstOrDefault(d => d is not null);
            return new FlutterCapture(
                _deviations.Length > 0 ? _deviations[0]?.ToArray() : null,
                _deviations.Length > 1 ? _deviations[1]?.ToArray() : null,
                demod?.OutputRateHz ?? 0.0,
                _demodulators.Length > 0 ? _demodulators[0]?.CarrierPeak : null,
                _demodulators.Length > 1 ? _demodulators[1]?.CarrierPeak : null);
        }
    }

    /// <summary>How many deviation samples the first input read holds -- the run's clock.</summary>
    public int SampleCount
    {
        get
        {
            lock (_lock)
                return _deviations.FirstOrDefault(d => d is not null)?.Count ?? 0;
        }
    }
}

/// <summary>What <see cref="FlutterEngine.Snapshot"/> hands out.</summary>
public sealed record FlutterCapture(float[]? Left, float[]? Right, double RateHz, double? LeftCarrierPeak, double? RightCarrierPeak);
