namespace Tonebench.Device;

/// <summary>
/// One period of a stimulus that has already been through the generator's filter chain, in volts,
/// ready to be played on a loop.
///
/// <para><b>This is the whole of what the output side of filtering costs the transfer loop:
/// nothing.</b> Every stimulus that gets a table here is periodic over a whole number of frames —
/// the chirp's own rule, and the reason the frequency-response measurement works at all — so the
/// filter is applied once, offline, to one period, and playback is a modulo and an array read.
/// There is no per-sample filtering anywhere near the TX path, which is the one place this project
/// refuses to put work.</para>
///
/// <para><b>The level is not normalised back out, deliberately.</b> A filter that takes 6 dB off
/// the band leaves the stimulus 6 dB quieter, and the level the user set means "before the filter".
/// Restoring the level afterwards would make the filter's own response unmeasurable through a
/// loopback — the first thing anybody does to check it — and would quietly change how hard the DUT
/// is driven when a block was switched on. So the samples here are volts, not a unit-rms shape,
/// unlike <see cref="ArbitraryWaveformTable"/>.</para>
///
/// <para><b><see cref="PeakVolts"/> is measured, and that is what makes the range right.</b>
/// Band-limiting a square <i>raises</i> its peak — Gibbs overshoot, about 9 % for a sharp corner —
/// so a range derived from the unfiltered level would clip the very stimulus the filter was added
/// to clean up, with nothing on screen saying so. The samples are all in hand, so the figure is the
/// real one rather than an allowance, the same way an arbitrary waveform's crest factor is.</para>
///
/// <para>Built by the App layer, which is the only place that can see both a
/// <see cref="ChannelGeneratorConfig"/> and <c>Tonebench.Dsp</c>'s biquads — the same division
/// <see cref="ArbitraryWaveformTable"/> already makes, and the reason this record holds samples
/// rather than a filter.</para>
/// </summary>
/// <param name="Samples">One period, in volts, at <paramref name="SampleRateHz"/>.</param>
/// <param name="PeakVolts">The largest absolute sample: measured, not allowed for.</param>
/// <param name="SampleRateHz">The rate this was built for. A rate change needs a new one.</param>
public sealed record FilteredStimulusTable(float[] Samples, double PeakVolts, double SampleRateHz)
{
    /// <summary>The period in frames, which is the stimulus's own period.</summary>
    public int Frames => Samples.Length;
}

/// <summary>
/// Playing a <see cref="FilteredStimulusTable"/>: a modulo and an array read, like
/// <see cref="ArbitraryWave"/> and for the same reason.
/// </summary>
public static class FilteredStimulus
{
    /// <summary>
    /// This channel's filtered stimulus at <paramref name="frameIndex"/>, in volts.
    ///
    /// <para>Integer modulo on the frame index, never a wrapped counter: the loop has to land on
    /// exactly the same frame however long the stream has been running, or the waveform walks off
    /// its own grid and every line smears.</para>
    /// </summary>
    public static double Sample(FilteredStimulusTable? table, long frameIndex)
    {
        if (table is null || table.Samples.Length == 0)
            return 0.0;

        long phase = frameIndex % table.Samples.Length;
        if (phase < 0)
            phase += table.Samples.Length;

        return table.Samples[(int)phase];
    }
}
