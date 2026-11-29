namespace Tonebench.Device;

/// <summary>
/// Where a device's DAC samples come from when they are not synthesized, set on
/// <see cref="IAnalyzerDevice.StimulusSource"/> while a pass-through is configured and null the rest
/// of the time. The mirror of <see cref="IStimulusTap"/>, and deliberately its exact shape.
///
/// <para><b>Why a device needs one at all.</b> Every stimulus this analyzer plays is a pure function
/// of the frame index — a tone, a chirp, a quantised square, a resampled <c>.wav</c> table read with
/// a modulo — so the three synthesizers can each build a chunk from nothing but the configuration and
/// a counter. A pass-through is the first stimulus that is not: what the DAC plays is what the ADC
/// just captured, through a filter chain, so the samples have to be handed in from outside. That is
/// the whole of what this interface exists for.</para>
///
/// <para><b>Called from inside the transfer loop</b>, which CLAUDE.md otherwise reserves for transfer
/// management, so the same bargain as the tap: copy a span and return. The filtering happens on the
/// <i>consumer</i> thread, where <c>SpectrumPipeline.Enqueue</c> already filters the analysis path —
/// <c>Tonebench.Device</c> cannot reference <c>Tonebench.Dsp</c> anyway, so an implementation here
/// has nowhere to put a cascade even if it wanted one. What the loop pays is one virtual call per
/// chunk and a copy.</para>
///
/// <para><b>It must never hand out stale samples.</b> Short of audio — the consumer thread parked,
/// the stream only just opened — an implementation writes <i>silence</i> and counts the underrun.
/// Repeating whatever was there last is the one answer that sounds wrong rather than absent: a held
/// buffer is a buzz at the chunk rate, and on a 512-frame chunk at 192 kHz that is a 375 Hz tone the
/// DUT never saw.</para>
/// </summary>
public interface IStimulusSource
{
    /// <summary>
    /// Fill one buffer of stimulus, interleaved, in volts at the analyzer's output terminals, in
    /// <b>logical</b> channel order (left first) whatever order the wire uses — so the caller applies
    /// its own L/R swap and its own calibration afterwards, exactly as it does for a synthesized
    /// sample.
    ///
    /// <para>Every frame of the span is written, silence included: the caller does not clear it
    /// first, and a partially filled buffer would play whatever the pool happened to hand over.</para>
    /// </summary>
    /// <param name="interleavedVolts">Frames × <paramref name="channelCount"/> samples to fill. Valid only for the duration of the call.</param>
    /// <param name="channelCount">Channels per frame, 2 on every device here.</param>
    /// <param name="sampleRateHz">The stream's sample rate.</param>
    /// <param name="startFrameIndex">The stream-relative index of the first frame, so an implementation can tell a gap in its own supply from a caller that has jumped.</param>
    void Fill(Span<float> interleavedVolts, int channelCount, double sampleRateHz, long startFrameIndex);
}
