namespace Tonebench.Device;

/// <summary>
/// What to stream. FFT size, window and averaging are <c>Tonebench.Dsp</c> pipeline concerns, not
/// device concerns, and deliberately do not appear here.
/// </summary>
/// <param name="SampleRateHz">Must be one of <see cref="DeviceCapabilities.SampleRatesHz"/>.</param>
/// <param name="ChannelCount">Must not exceed <see cref="DeviceCapabilities.MaxChannelCount"/>.</param>
/// <param name="BlockFrameCount">
/// Frames per yielded <see cref="PcmBlock"/>. Controls streaming granularity/latency and, for
/// <c>SimulatedDevice</c>, the block emission cadence — smaller values exercise the streaming
/// pipeline's backpressure behaviour more aggressively.
/// </param>
/// <param name="TxQueueSeconds">
/// How much audio to keep committed to the DAC ahead of real time, or null — the default — for the
/// device's own budget, which is what every measurement sends and what nothing already measured must
/// change.
///
/// <para><b>It exists for the pass-through and nothing else.</b> That queue is why a pump stall is a
/// latency bump rather than an audible gap, and on a QA403 it is 128 ms by design — which is also the
/// floor on how long a pass-through takes to come out. Nobody listening to an insert wants an eighth
/// of a second of delay, and nobody measuring wants a dropout, so the two want opposite things and
/// this is the one knob that can say which. A shortened queue is documented as risking clicks.</para>
///
/// <para>A <i>time</i> rather than a transfer count, for this project's standing reason: a fixed
/// count shrinks in time as the rate rises, which is how the DAC queue came to halve the day 384 kHz
/// was enabled. Floored by the device's own minimum depth, so an absurdly small figure is clamped
/// rather than refused.</para>
/// </param>
public readonly record struct AcquisitionConfig(
    double SampleRateHz,
    int ChannelCount,
    int BlockFrameCount = AcquisitionConfig.DefaultBlockFrameCount,
    double? TxQueueSeconds = null)
{
    /// <summary>
    /// The block size a caller gets without asking. Named so that whatever else has to agree with it
    /// (the simulator's idle-time <see cref="IAnalyzerDevice.StimulusLatencyFrames"/>) can say so.
    /// </summary>
    public const int DefaultBlockFrameCount = 4096;
}
