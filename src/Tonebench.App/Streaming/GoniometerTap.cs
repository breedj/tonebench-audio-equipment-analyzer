using Tonebench.Dsp;

namespace Tonebench.App.Streaming;

/// <summary>
/// The FFT screen's goniometer on the sample stream: hands both inputs of a block to the
/// <see cref="Goniometer"/> together, and says when a frame is due.
///
/// <para>It reads what every other reading on that screen reads -- the DUT's volts, after the
/// external gain and the analysis filter. <b>But always both inputs, whichever of them are being
/// analysed</b>: one input alone has no direction, and the converter samples both regardless.</para>
///
/// <para>Written and read by the stream thread alone, from <c>SpectrumPipeline.Enqueue</c>.</para>
/// </summary>
internal sealed class GoniometerTap
{
    private const int Channels = 2;

    /// <summary>A frame at most this often; a block longer than it sends one per block.</summary>
    private const double FrameIntervalS = 0.035;

    private readonly double[][] _volts = [[], []];
    private readonly bool[] _fed = new bool[Channels];
    private Goniometer? _meter;
    private double _rateHz;
    private double _sinceFrameS;

    /// <summary>Starts from rest: a new acquisition, or the tab coming back on screen.</summary>
    public void Reset() => _rateHz = 0.0;

    /// <summary>The first sample of the next block does not follow the last one of the block before.</summary>
    public void Break() => _meter?.Break();

    public void BeginBlock(double sampleRateHz)
    {
        if (sampleRateHz != _rateHz)
        {
            _rateHz = sampleRateHz;
            _sinceFrameS = 0.0;
            _meter = new Goniometer(sampleRateHz);
        }

        Array.Clear(_fed);
    }

    /// <summary>
    /// One channel of a block. <paramref name="analysed"/> is the same samples as the analysis takes
    /// them; empty where nothing filters this channel, and then they are the raw ones times
    /// <paramref name="scale"/>. Copied, the caller's scratch being the next channel's a moment later.
    /// </summary>
    public void Write(int channel, ReadOnlySpan<float> interleaved, int channelCount, double scale, ReadOnlySpan<double> analysed)
    {
        if ((uint)channel >= Channels)
            return;

        int frames = interleaved.Length / channelCount;
        if (_volts[channel].Length < frames)
            _volts[channel] = new double[frames];

        var volts = _volts[channel].AsSpan(0, frames);
        if (!analysed.IsEmpty)
        {
            analysed.CopyTo(volts);
        }
        else
        {
            for (int i = 0, at = channel; i < frames; i++, at += channelCount)
                volts[i] = interleaved[at] * scale;
        }

        _fed[channel] = true;
    }

    /// <summary>Closes a block and hands out the frame that is due, if one is. A device with one input has none.</summary>
    public void EndBlock(int frameCount, Action<GoniometerReading, double> send)
    {
        if (_meter is not { } meter || !_fed[0] || !_fed[1])
            return;

        meter.Process(_volts[0].AsSpan(0, frameCount), _volts[1].AsSpan(0, frameCount));

        _sinceFrameS += frameCount / _rateHz;
        if (_sinceFrameS < FrameIntervalS || !meter.Ready)
            return;

        double interval = _sinceFrameS;
        _sinceFrameS = 0.0;
        send(meter.Take(), interval);
    }
}
