using Tonebench.Dsp;

namespace Tonebench.App.Streaming;

/// <summary>One input's level meters at one moment -- the payload of a <see cref="StreamMsgType.LevelMeters"/> frame.</summary>
/// <param name="FullScaleDbv">The input's digital full scale on the range in force: the RMS of the largest sine it can take, analyzer volts.</param>
/// <param name="PeakDbfs">Sample peak against that, falling 20 dB in 1.7 s (IEC 60268-18).</param>
/// <param name="Over">A sample reached full scale since the last frame.</param>
public readonly record struct LevelMeterFigures(
    double FullScaleDbv, double PeakDbfs, bool Over, LevelMeterReading Levels, double IntervalS);

/// <summary>
/// The FFT screen's level meters on the sample stream: feeds each input's <see cref="LevelMeter"/>
/// and says when a frame is due.
///
/// <para><b>Two signals, on purpose.</b> dBV, VU and the programme meters read what every other
/// reading on that screen reads -- the DUT's volts, after the external gain and the analysis
/// filter. dBFS reads the analyzer's own volts before either, because the question it answers is how
/// close the converter is to clipping, and a filter or a declared gain does not move that.</para>
///
/// <para>Written and read by the stream thread alone, from <c>SpectrumPipeline.Enqueue</c>.</para>
/// </summary>
internal sealed class LevelMeterTap
{
    private const int MaxChannels = 2;

    /// <summary>A frame at most this often; a block longer than it sends one per block.</summary>
    private const double FrameIntervalS = 0.035;

    /// <summary>The dBFS bar's fall (IEC 60268-18: 20 dB in 1.7 s).</summary>
    private const double PeakFallDbPerS = 20.0 / 1.7;

    /// <summary>A sample this close to full scale counts as an over: a clipped converter does not always reach its last code.</summary>
    internal const double OverDbfs = -0.1;

    private readonly Channel[] _channels = [new(), new()];
    private double _rateHz;
    private double _sinceFrameS;
    private double[] _scratch = [];

    private sealed class Channel
    {
        public LevelMeter? Meter;
        public double RawDc;
        public long RawFrames;
        /// <summary>The largest sample since the last frame, as a fraction of full scale.</summary>
        public double Peak;
        public double FullScaleDbv;
        public double HeldDbfs = LevelMeter.FloorDbv;
        public bool Fed;
    }

    /// <summary>Starts every meter from rest: a new acquisition, or the meters coming back on screen.</summary>
    public void Reset() => _rateHz = 0.0;

    /// <summary>The first sample of the next block does not follow the last one of the block before.</summary>
    public void Break()
    {
        foreach (var channel in _channels)
            channel.Meter?.Break();
    }

    public void BeginBlock(double sampleRateHz)
    {
        if (sampleRateHz != _rateHz)
        {
            _rateHz = sampleRateHz;
            _sinceFrameS = 0.0;
            for (int ch = 0; ch < MaxChannels; ch++)
                _channels[ch] = new Channel();
        }

        foreach (var channel in _channels)
            channel.Fed = false;
    }

    /// <summary>
    /// One channel of a block. <paramref name="analysed"/> is the same samples as the analysis takes
    /// them; empty where nothing filters this channel, and then they are the raw ones times
    /// <paramref name="scale"/>.
    ///
    /// <para><b>The peak is taken against the full scale of its own block</b>, not of the frame it
    /// is sent in: a frame can span a range change, and the overload that caused the change would
    /// then be measured against the wider range it led to and never show.</para>
    /// </summary>
    /// <param name="fullScaleDbv">This input's digital full scale for this block, as an RMS-referenced dBV.</param>
    public void Write(
        int channel, ReadOnlySpan<float> interleaved, int channelCount, double scale, ReadOnlySpan<double> analysed,
        double fullScaleDbv)
    {
        if ((uint)channel >= MaxChannels)
            return;

        var state = _channels[channel];
        state.Meter ??= new LevelMeter(_rateHz);
        state.Fed = true;

        int frames = interleaved.Length / channelCount;
        if (_scratch.Length < frames)
            _scratch = new double[frames];

        // The converter's own peak, less its standing offset -- LevelMeter's 1 Hz tracker again.
        double alpha = 1.0 - Math.Exp(-2.0 * Math.PI / _rateHz);
        double dc = state.RawDc;
        double peak = 0.0;
        bool ready = state.Meter.Ready;
        for (int i = 0, at = channel; i < frames; i++, at += channelCount)
        {
            double raw = interleaved[at];
            state.RawFrames++;
            dc += Math.Max(alpha, 1.0 / state.RawFrames) * (raw - dc);
            double size = Math.Abs(raw - dc);
            if (ready && size > peak)
                peak = size;
            _scratch[i] = raw * scale;
        }

        state.RawDc = dc;
        state.FullScaleDbv = fullScaleDbv;
        state.Peak = Math.Max(state.Peak, peak / (Math.Sqrt(2.0) * Math.Pow(10.0, fullScaleDbv / 20.0)));
        state.Meter.Process(analysed.IsEmpty ? _scratch.AsSpan(0, frames) : analysed);
    }

    /// <summary>
    /// Closes a block and hands out the frames that are due: one per channel fed, or none.
    /// </summary>
    public void EndBlock(int frameCount, Action<int, LevelMeterFigures> send)
    {
        _sinceFrameS += frameCount / _rateHz;
        if (_sinceFrameS < FrameIntervalS)
            return;

        double interval = _sinceFrameS;
        _sinceFrameS = 0.0;
        for (int ch = 0; ch < MaxChannels; ch++)
        {
            var state = _channels[ch];
            if (!state.Fed || state.Meter is not { Ready: true } meter)
                continue;

            double peakDbfs = state.Peak > 1e-10 ? 20.0 * Math.Log10(state.Peak) : LevelMeter.FloorDbv;
            state.Peak = 0.0;
            state.HeldDbfs = Math.Max(Math.Max(peakDbfs, state.HeldDbfs - (PeakFallDbPerS * interval)), LevelMeter.FloorDbv);
            send(ch, new LevelMeterFigures(state.FullScaleDbv, state.HeldDbfs, peakDbfs >= OverDbfs, meter.Take(), interval));
        }
    }
}
