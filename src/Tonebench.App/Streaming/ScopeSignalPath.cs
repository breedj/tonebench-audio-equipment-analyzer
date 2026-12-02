namespace Tonebench.App.Streaming;

/// <summary>
/// The display path, applied to a record before it is sliced, measured, combined or plotted against
/// itself.
///
/// <para><b>It is applied to the whole record once, and everything downstream works from the
/// result.</b> Not per slice: a window moved along the record would otherwise be processed from a
/// different starting state each time, so the trace would change as it was scrolled; and the
/// readings, the math channel and the X–Y figure would be of the processed trace or the raw one
/// depending on which of them happened to do the work.</para>
///
/// <para><b>What is stored is never processed.</b> The samples go into <c>capture.pcm</c> as the
/// analyzer saw them, because the display path is a way of <i>looking</i> at a capture rather than
/// a property of it: a saved result can be reopened and read a different way, or raw, which a
/// processed-at-save record could not be.</para>
///
/// <para><b>There is no coupling control any more, and that is not a simplification — it is the
/// hardware.</b> Both the QA40x and every sound card are AC-coupled in their own front ends, with a
/// corner near 0.2 Hz, so a DC reading here was never the DUT's: it was the analyzer's own standing
/// offset, measured at about −4.5 mV on this bench's left input and different on the two channels.
/// Offering DC offered a view of an artefact, and a reader who took it at face value was reading
/// the instrument. Removed 2026-11-27 at the bench's request — "all sound cards and the QA40x are
/// AC, so keep it AC, remove any DC" — so the mean is now always subtracted and
/// <c>ScopeCoupling</c> is gone with the control.</para>
///
/// <para><b>The in-path filter was removed on 2026-11-18</b> (low-pass / high-pass / band-pass /
/// notch, with its own order, Q and response preview), to be rebuilt properly later. It was
/// zero-phase — run forward and then backward, so it added no delay and an edge stayed where it
/// happened — and that is what made its one real fault unavoidable rather than a bug: filtering a
/// sample needs signal on both sides of it, a record has none outside itself, and the mirror pad
/// that stood in for the missing signal left the first and last period of the corner reading up to
/// a third of full scale wrong. Measured on a tone sitting on the corner: the first millisecond
/// overshot the settled amplitude by 69 %. What would remove that rather than bound it is filtering
/// <i>in context</i> — keeping a margin of real samples either side of the record when it is taken
/// — which is a change to the capture path and the reason the rebuild is its own piece of work. The
/// arithmetic is in git: <c>Tonebench.Dsp/WaveformFilters.cs</c> and its 18 tests, deleted in the
/// same commit as that note. This type is where it goes when it comes back.</para>
/// </summary>
public static class ScopeSignalPath
{
    /// <summary>
    /// The record as the screen sees it: <b>the record's own mean subtracted</b>, per channel.
    ///
    /// <para><b>A mean and not a high-pass</b>, and on this hardware that is the more correct
    /// operation rather than the cheaper one. There is no DC left to block — the front ends do that
    /// — so what is being removed is a <i>constant</i>, which a mean removes exactly: no corner to
    /// choose, no settling, and nothing to ring. A software high-pass would do the same job
    /// approximately and put a transient at the start of the record, which is where a pre-trigger
    /// view is read.</para>
    ///
    /// <para>The mean is the <b>record's</b> and not the window's, so scrolling a window along the
    /// record does not move the trace up and down: what is removed is a property of the input
    /// rather than of the stretch being looked at. The one case where that is more than an offset
    /// is a record short against the signal's own period — a 20 ms window of a 10 Hz square has a
    /// mean that is partly signal — which is what the removed DC setting could have shown and is
    /// the whole of what it cost.</para>
    /// </summary>
    public static ScopeRecord Apply(ScopeRecord record)
    {
        ArgumentNullException.ThrowIfNull(record);

        if (record.FrameCount <= 0)
            return record;

        if (record.Lower is { } lowerOutlines)
            return ApplyToEnvelope(record, lowerOutlines);

        var channels = new double[record.ChannelCount][];
        var removed = new double[record.ChannelCount];
        for (int ch = 0; ch < record.ChannelCount; ch++)
        {
            var source = record.Channels[ch];
            var target = new double[source.Length];

            double sum = 0.0;
            for (int i = 0; i < source.Length; i++)
                sum += source[i];
            double mean = sum / source.Length;
            for (int i = 0; i < source.Length; i++)
                target[i] = source[i] - mean;

            channels[ch] = target;
            removed[ch] = mean;
        }

        // Said rather than only done: the trigger compares the samples this was taken off, so
        // anything that places a trigger level against the picture needs the figure. See
        // ScopeRecord.RemovedMeanV.
        //
        // The context loses the RECORD's mean too, never its own. Left alone it would sit a few
        // millivolts away from the trace it continues -- on a QA403 the front end's -4.5 mV -- and
        // the kernel would draw that step as ringing at both ends: the very wobble the context
        // exists to remove, made worse.
        return record with
        {
            Channels = channels,
            RemovedMeanV = removed,
            ContextBefore = Offset(record.ContextBefore, removed),
            ContextAfter = Offset(record.ContextAfter, removed),
        };
    }

    private static double[][]? Offset(double[][]? context, double[] removed)
    {
        if (context is null)
            return null;

        var shifted = new double[context.Length][];
        for (int ch = 0; ch < context.Length; ch++)
        {
            double mean = ch < removed.Length ? removed[ch] : 0.0;
            var source = context[ch];
            var target = new double[source.Length];
            for (int i = 0; i < source.Length; i++)
                target[i] = source[i] - mean;
            shifted[ch] = target;
        }

        return shifted;
    }

    /// <summary>
    /// The same for an envelope, which is two outlines of one band: <b>one offset per channel,
    /// taken off both</b>.
    ///
    /// <para>It used to fall through the loop above, which rewrites <c>Channels</c> and nothing
    /// else — so the upper outline lost its own mean and the lower one lost nothing. The two were
    /// then drawn and measured as a pair, one shifted and one not: a band whose top edge had been
    /// pulled down by the upper outline's mean while its bottom edge still carried the front
    /// end's standing offset, and on a signal of a few millivolts a band that could turn inside
    /// out.</para>
    ///
    /// <para>The offset is the mean of the band's <b>midline</b>. For the reason the waveform
    /// path gives, what is being removed is a constant belonging to the input, and the midline is
    /// the one line through a band that sits where the waveform it was built from sits: for a
    /// symmetric signal it is that signal's mean exactly. Either outline's own mean would be off
    /// by half the band's height in one direction or the other.</para>
    /// </summary>
    private static ScopeRecord ApplyToEnvelope(ScopeRecord record, double[][] lowerOutlines)
    {
        var upper = new double[record.ChannelCount][];
        var lower = new double[record.ChannelCount][];
        var removed = new double[record.ChannelCount];
        for (int ch = 0; ch < record.ChannelCount; ch++)
        {
            var high = record.Channels[ch];
            var low = lowerOutlines[ch];
            int count = Math.Min(high.Length, low.Length);

            double sum = 0.0;
            for (int i = 0; i < count; i++)
                sum += 0.5 * (high[i] + low[i]);
            double offset = count > 0 ? sum / count : 0.0;

            var newHigh = new double[high.Length];
            for (int i = 0; i < high.Length; i++)
                newHigh[i] = high[i] - offset;

            var newLow = new double[low.Length];
            for (int i = 0; i < low.Length; i++)
                newLow[i] = low[i] - offset;

            upper[ch] = newHigh;
            lower[ch] = newLow;
            removed[ch] = offset;
        }

        // An envelope is always drawn as columns, never reconstructed, so it has no use for context.
        return record with
        {
            Channels = upper,
            Lower = lower,
            RemovedMeanV = removed,
            ContextBefore = null,
            ContextAfter = null,
        };
    }
}
