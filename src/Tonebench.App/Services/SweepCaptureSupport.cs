using Tonebench.App.Streaming;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// The capture mechanics the stepped sweep runners share — waiting for a single shot, the timeout
/// that bounds it, and the readings taken off a snapshot. Pure arithmetic and one polling loop;
/// the runners' control flow (what to play, how to range, what a point is) stays in each runner
/// on purpose, the way <see cref="ResponseCaptureSupport"/> keeps the response runners' out.
/// </summary>
internal static class SweepCaptureSupport
{
    /// <summary>How often <see cref="WaitForSingleShotAsync"/> re-checks. Short against the 20 Hz pipeline tick, so it costs a poll or two per average.</summary>
    public static readonly TimeSpan CapturePollInterval = TimeSpan.FromMilliseconds(20);

    /// <summary>
    /// The stimulus latency the flush discards is ~65 ms at every sample rate (see
    /// <c>Qa40xUsbDevice.StimulusLatencyFrames</c>); 100 ms is a deliberately loose stand-in rather
    /// than widening <see cref="DeviceSessionService"/>'s surface for a timeout estimate.
    /// </summary>
    private const double StimulusLatencySeconds = 0.1;

    /// <summary>
    /// How long one point may take: the time to refill the FFT window after the flush (including
    /// the discarded in-flight audio and the settle time), plus the records the averages cost at
    /// the given hop, times three for slack. Generous on purpose — this exists to notice a wedged
    /// device, not to police timing. <paramref name="captureDelayMs"/> is the user's settle time
    /// (<see cref="DeviceSessionService.CaptureDelayMs"/>), which has to be in the budget or a long
    /// settle reads as a wedged device.
    /// </summary>
        /// <param name="streamSettleMs">
    /// Samples the device will withhold at the start of this acquisition while its hardware
    /// settles (DeviceSessionService.StreamSettleMs). Added to the budget rather than ignored:
    /// those frames are genuinely not coming, and at 8192 points with one average the budget is
    /// 3.3 s against a 3 s settle, so leaving it out turns a settling card into a TimeoutException.
    /// </param>
    public static TimeSpan CaptureTimeout(int fftSize, double sampleRateHz, int averageCount, double hopFraction, double captureDelayMs, double streamSettleMs = 0.0)
    {
        double recordSeconds = fftSize / sampleRateHz;
        double fillSeconds = recordSeconds + StimulusLatencySeconds + (captureDelayMs / 1000.0);

        // Averages are paced by fresh signal, not by the display tick, so the budget is too:
        // averageCount averages at hopFraction cost (1 + (n-1)*hop) records.
        double averageSeconds = (1.0 + ((Math.Max(1, averageCount) - 1) * hopFraction)) * recordSeconds;
        return TimeSpan.FromSeconds(((fillSeconds + averageSeconds) * 3.0) + 2.0 + (streamSettleMs / 1000.0));
    }

    /// <summary>Polls until the pipeline's single shot completes, or <paramref name="timeout"/> passes.</summary>
    /// <exception cref="TimeoutException">The device may have stopped streaming.</exception>
    public static async Task WaitForSingleShotAsync(SpectrumPipeline pipeline, TimeSpan timeout, CancellationToken ct)
    {
        long deadline = Environment.TickCount64 + (long)timeout.TotalMilliseconds;

        while (!pipeline.SingleShotComplete)
        {
            ct.ThrowIfCancellationRequested();

            if (Environment.TickCount64 > deadline)
            {
                throw new TimeoutException(
                    $"A sweep point did not complete within {timeout.TotalSeconds:0.0} s. The device may have stopped streaming.");
            }

            await Task.Delay(CapturePollInterval, ct).ConfigureAwait(false);
        }
    }

    /// <summary>
    /// The largest time-domain peak level any measured channel saw, in the same "Pk dBV"
    /// (peak volts / sqrt(2)) convention <c>Qa40xAutoRanger</c> compares against — one input range
    /// serves both channels, so the louder one decides. Negative infinity when nothing was measured.
    ///
    /// <para>The <em>analyzer's</em> peak, not the DUT's: every caller feeds this to
    /// <see cref="InputRangeSelector"/>, whose ladder is in the analyzer's own dBV, so an external
    /// input gain (see <see cref="ExternalGainSetting"/>) is put back here. Every other level a
    /// runner reads stays DUT-referred.</para>
    /// </summary>
    public static double MeasuredPeakDbv(SpectrumSnapshot[] snapshots)
    {
        double best = double.NegativeInfinity;
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Meters is { } meters)
                best = Math.Max(best, meters.AnalyzerPeakDbv);
        }

        return best;
    }

    /// <summary>The loudest fundamental any measured channel reported, or negative infinity when nothing was measured.</summary>
    public static double MeasuredFundamentalDbv(SpectrumSnapshot[] snapshots)
    {
        double best = double.NegativeInfinity;
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Meters is { } meters)
                best = Math.Max(best, meters.FundamentalDbv);
        }

        return best;
    }

    /// <summary>
    /// Mean per-bin Vrms over [loHz, hiHz] of a retained dBV trace — the generator-off residual the
    /// sweeps plot as their noise trace. The snapshot carries dBV per bin, so convert back to volts
    /// first.
    ///
    /// The mean of the amplitudes, matching the previous app, not the RMS of them: for
    /// Rayleigh-distributed noise bins those differ by 1 dB, which is not worth a difference from
    /// the reading this is meant to be comparable with. See <c>ThdSweepRunner.MeasureNoiseFloorAsync</c>
    /// for why it is per bin and not band-integrated.
    /// </summary>
    public static double MeanBandBinVrms(SpectrumSnapshot snapshot, double loHz, double hiHz)
    {
        // Same DC guard as PsdSpectrum.BandOf, from the same window sums -- this is a mean per bin
        // rather than an integral, so one contaminated bin is diluted by the band's length instead
        // of swamping it, but it still lifts the trace and for the same reason.
        int loBin = Math.Max(snapshot.Sums.DcGuardBins, (int)Math.Round(loHz / snapshot.BinSizeHz));
        int hiBin = Math.Min(snapshot.Dbv.Length - 1, (int)Math.Round(hiHz / snapshot.BinSizeHz));
        if (hiBin < loBin)
            return 0.0;

        double sum = 0.0;
        for (int k = loBin; k <= hiBin; k++)
            sum += Math.Pow(10.0, snapshot.Dbv[k] / 20.0);

        return sum / (hiBin - loBin + 1);
    }

    /// <summary>
    /// One sweep point from one channel's meters: the harmonic percentages, the D6+ bucket, the
    /// noise ratio and the power, in the order and the units a stored sweep reads back in.
    ///
    /// <para>Shared rather than written twice because the <i>simulated</i> sweep import does
    /// exactly this to each step of a <c>.step</c>ped transient run, and a second copy of the
    /// harmonic-to-percent mapping would drift from this one silently — the figures would still
    /// look like figures. A measured point and an imported one are now the same arithmetic over the
    /// same metric names, which is what lets the chart, the CSV and the report read them without
    /// knowing which they have.</para>
    /// </summary>
    /// <param name="generatorAmpDbv">
    /// What the gain is measured against. A simulation has no generator this side of the schematic,
    /// so the import passes the fundamental itself, making the gain 0 dB rather than a number
    /// derived from a level that does not exist.
    /// </param>
    /// <param name="noiseVrms">The generator-off residual, or 0 where no noise pass was run — which is every imported point.</param>
    public static ThdSweepPoint PointFromMeters(
        double freqHz,
        int channel,
        SpectrumMeters meters,
        double generatorAmpDbv,
        double loadOhms,
        double noiseVrms,
        SweepPreviewSeries? previewFft,
        SweepPreviewSeries? previewScope)
    {
        var harmonics = meters.Harmonics;
        double fundamentalVrms = Math.Pow(10.0, meters.FundamentalDbv / 20.0);

        var harmonicPercent = new List<double>(4);
        for (int order = 2; order <= 5; order++)
        {
            var match = harmonics.FirstOrDefault(h => h.Order == order);
            if (match.Order != order)
                break;

            harmonicPercent.Add(100.0 * Math.Pow(10.0, match.Dbc / 20.0));
        }

        double d6Plus = harmonics.Length > 0 && harmonics[0].Order == 1
            ? 100.0 * SpectrumMetrics.PartialThd(harmonics, 6)
            : 0.0;

        double noisePercent = fundamentalVrms > 0.0 ? 100.0 * noiseVrms / fundamentalVrms : 0.0;
        double powerWatt = loadOhms > 0.0 ? fundamentalVrms * fundamentalVrms / loadOhms : 0.0;

        return new ThdSweepPoint(
            freqHz,
            channel,
            meters.FundamentalFreqHz,
            meters.FundamentalDbv,
            meters.FundamentalDbv - generatorAmpDbv,
            powerWatt,
            meters.ThdPercent,
            meters.ThdNPercent,
            meters.SnrDb,
            harmonicPercent,
            d6Plus,
            noisePercent,
            generatorAmpDbv,
            previewFft,
            previewScope);
    }

    public static double DbvToVolt(double dbv) => Math.Pow(10.0, dbv / 20.0);

    public static double VoltToDbv(double volt) => 20.0 * Math.Log10(Math.Max(volt, double.Epsilon));

    /// <summary>
    /// The frames a single-shot capture of <paramref name="averages"/> averages at
    /// <paramref name="hopFraction"/> has to have been fed after its discard: one record to fill the
    /// window, then a hop of fresh signal per further average -- the rule
    /// <c>SpectrumPipeline.HasFreshSignal</c> enforces, so a capture cannot complete on less.
    /// </summary>
    public static long FramesAnAveragedCaptureNeeds(int fftSize, int averages, double hopFraction)
    {
        long hop = hopFraction <= 0.0 ? 0 : (long)Math.Ceiling(fftSize * Math.Min(hopFraction, 1.0));
        return fftSize + ((Math.Max(1, averages) - 1) * hop);
    }

    /// <summary>
    /// Whether a capture can have been built from its own stimulus alone: the audio delivered since
    /// the flush that armed it covers the discard that flush left owed plus everything the averages
    /// needed. <see cref="SteppedCaptureSupport.CaptureHeldItsOwnStimulus"/>'s rule with the
    /// averages in it, which the stepped response does not need -- it averages behind flushes of
    /// its own -- and the distortion sweeps do.
    /// </summary>
    public static bool CaptureHeldItsOwnStimulus(long delivered, long discardOwed, int fftSize, int averages, double hopFraction) =>
        delivered >= discardOwed + FramesAnAveragedCaptureNeeds(fftSize, averages, hopFraction);

    /// <summary>
    /// Whether the fundamental the analysis found is the tone that was played: within 1 % or two
    /// bins, whichever is wider -- the FFT screen's own tolerance for its frequency mismatch mark
    /// (see CLAUDE.md, "the fundamental is searched for"). Generous on purpose: what it exists to
    /// catch is a reading of the previous point's tone, or of mains hum on a quiet channel, neither
    /// of which is a near miss. The two-bin floor matters at a coarse FFT, where half a bin of
    /// legitimate rounding is several per cent of a low tone.
    /// </summary>
    public static bool ToneIsWherePlayed(double measuredHz, double playedHz, double binSizeHz) =>
        double.IsFinite(measuredHz) && Math.Abs(measuredHz - playedHz) <= Math.Max(0.01 * playedHz, 2.0 * binSizeHz);
}

/// <summary>
/// Why a sweep point cannot be fully trusted, as bits stored on the point. Zero means nothing was
/// wrong with how it was captured -- which says nothing about the DUT.
///
/// <para>An int rather than an enum on the wire and in the database: it is a set, it is written as
/// a metric row and a trailing frame field, and a NaN-free integer cannot truncate a JSON response
/// the way a NaN on a status record does.</para>
/// </summary>
public static class SweepSuspect
{
    public const int None = 0;

    /// <summary>Audio was lost while the point's record was being filled -- a dropped RX chunk or assembled block, which nothing flushes, so the record is spliced.</summary>
    public const int StreamBreak = 1;

    /// <summary>The capture completed on less audio than its own stimulus could have delivered -- the record cannot have been all post-change audio.</summary>
    public const int ShortCapture = 2;

    /// <summary>The fundamental found is not the tone that was played: a stale record, or something louder than the DUT's output on that channel.</summary>
    public const int ToneMismatch = 4;

    /// <summary>
    /// The generator clipped during the acquisition -- the session's sticky flag
    /// (<see cref="DeviceSessionService.OutputClippedDuringAcquisition"/>). An FFT result's bit: a
    /// sweep reports its clipping on the run, not per point.
    /// </summary>
    public const int Clipped = 8;

    /// <summary>The trace holds fewer averages than were asked for -- a run stopped before the averager filled. An FFT result's bit.</summary>
    public const int ShortAverage = 16;

    /// <summary>
    /// The capture's own peak reached the input range's full scale (within
    /// <see cref="Streaming.SpectrumPipeline.InputOverRangeMarginDb"/>), so the ADC may have clipped
    /// and every harmonic figure may be the analyzer's own. An FFT result's bit.
    /// </summary>
    public const int InputOverRange = 32;

    /// <summary>
    /// The tone played was not found above the noise floor around its own bin on the channel the
    /// point is judged on -- a DUT unplugged or switched off, or a filter's stopband. A stepped
    /// kind's bit (<see cref="SteppedCaptureSupport.ToneIsPresent"/>): its reading is the floor.
    /// </summary>
    public const int NoTone = 64;

    /// <summary>
    /// The tone dropped out, or jumped, part-way through the record
    /// (<see cref="Tonebench.Dsp.ToneBreakDetector"/>) -- a break no counter saw: measured on a split
    /// bench as the generator's own sound card playing 1–5 ms of silence in place of samples it had
    /// been given, which read THD ten to twenty times high and SNR 30–39 dB on both inputs.
    /// </summary>
    public const int ToneBreak = 128;

    /// <summary>The reasons, in words, for a log line or a report footnote.</summary>
    public static string Describe(int bits)
    {
        var parts = new List<string>(5);
        if ((bits & StreamBreak) != 0)
            parts.Add("captured across a break in the audio stream");
        if ((bits & ShortCapture) != 0)
            parts.Add("completed before its own stimulus could have filled the record");
        if ((bits & ToneMismatch) != 0)
            parts.Add("the fundamental found is not the tone played");
        if ((bits & Clipped) != 0)
            parts.Add("the generator clipped");
        if ((bits & InputOverRange) != 0)
            parts.Add("the input was at or over its range's full scale");
        if ((bits & ShortAverage) != 0)
            parts.Add("fewer averages than asked for");
        if ((bits & NoTone) != 0)
            parts.Add("no tone found above the noise floor");
        if ((bits & ToneBreak) != 0)
            parts.Add("the tone dropped out part-way through the record");
        return string.Join("; ", parts);
    }
}

/// <summary>
/// A distortion sweep's generator-off noise floor, kept per pair of input and output range -- a
/// point's noise trace is referenced against the floor of the two ranges it was captured on.
///
/// <para><b>Why per range.</b> The floor is the analyzer's own, and it moves with the input range:
/// measured on a QA403, 0 dBV -161 dB re 1 V/sqrt(Hz), 24 dBV -126. The sweep took one floor before
/// its first point, and on a device whose ranger can still step down that pass walked the range to
/// its most sensitive rung -- so on a wide level sweep every point above the first range change read
/// a noise trace that was the wrong range's floor, too low by up to 35 dB, with nothing to say
/// so. The THD runner's own comment claimed the pass was taken after step-down was suppressed; that
/// was true of the output-referred frequency sweep only.</para>
///
/// <para><b>When.</b> A floor is measured for a range once the device can no longer walk the range
/// down (<see cref="RangeCanWalkDown"/>), and only then: with step-down live a generator-off capture
/// is the one thing guaranteed to move the range. On a device with no ranger of its own -- the
/// simulator, a sound card -- that is already true before the first point, so the sweep's one pass is
/// taken where it always was. Keyed to 0.1 dB, the ladder's rungs being whole numbers.</para>
///
/// <para><b>And per output range (2026-12-19).</b> The DAC's own noise reaches the input too, and it
/// moves with the output range: in loopback at input range 0, -161.2 dB re 1 V/sqrt(Hz) on the -12
/// rung and -149.3 on the 18 rung, the same with the generator off. A silent generator is put on the
/// smallest rung, so a floor taken in silence was the -12 rung's whatever rung the point played on,
/// and read low for every point played louder. The floor capture now holds the point's own rung
/// (<c>DeviceSessionService.ConfigureGeneratorAsync</c>'s <c>silentAtOutputRangeDbv</c>).</para>
/// </summary>
internal sealed class RangeNoiseFloors
{
    private readonly Dictionary<(long In, long Out), double[]> _byRange = [];

    private static (long, long) Key(double inputRangeDbv, double outputRangeDbv) =>
        ((long)Math.Round(inputRangeDbv * 10.0), (long)Math.Round(outputRangeDbv * 10.0));

    public bool Has(double inputRangeDbv, double outputRangeDbv) => _byRange.ContainsKey(Key(inputRangeDbv, outputRangeDbv));

    public void Set(double inputRangeDbv, double outputRangeDbv, double[] noiseVrms) =>
        _byRange[Key(inputRangeDbv, outputRangeDbv)] = noiseVrms;

    /// <summary>The floor measured on this pair of ranges, or zeros -- the point's "absent" noise figure, drawn as a gap -- where none was.</summary>
    public double[] For(double inputRangeDbv, double outputRangeDbv) =>
        _byRange.TryGetValue(Key(inputRangeDbv, outputRangeDbv), out var floor) ? floor : new double[2];

    public int Count => _byRange.Count;

    /// <summary>
    /// Whether the device's own ranger could still step the range down. A generator-off capture is
    /// only a floor of the range it starts on when it cannot: silence is exactly what step-down
    /// answers. Both flags matter -- under an in-process Manual the step-down flag stays true.
    /// </summary>
    public static bool RangeCanWalkDown(DeviceSessionService session) =>
        session.AutoRangeEnabled is true && session.AutoRangeStepDownEnabled is true;
}

/// <summary>What the stop threshold makes of a point -- see <see cref="StopThresholdTracker"/>.</summary>
internal enum StopDecision
{
    Continue,

    /// <summary>A trustworthy point crossed the threshold: the DUT gave up here.</summary>
    Stop,

    /// <summary>Two flagged points in a row crossed it: stopped rather than drive a DUT on through a capture fault.</summary>
    StopOnFlagged,
}

/// <summary>
/// Decides whether a sweep's stop threshold ends the run, point by point.
///
/// <para>A point flagged by <see cref="SweepPointTrust"/> does not end the run on its own: its
/// figure may be the splice or the stale tone rather than the DUT, and a sweep stopped on a fault
/// of the capture says the DUT gave up where it did not. But two flagged points over the threshold
/// in a row do end it -- the threshold is also what stops a DUT being driven ever harder, and a
/// capture fault that persists should not switch that protection off.</para>
/// </summary>
internal sealed class StopThresholdTracker
{
    private int _flaggedRun;

    /// <param name="cleanOver">A trustworthy point at this step exceeded the threshold.</param>
    /// <param name="flaggedOver">A flagged point at this step exceeded it.</param>
    public StopDecision Observe(bool cleanOver, bool flaggedOver)
    {
        if (cleanOver)
        {
            _flaggedRun = 0;
            return StopDecision.Stop;
        }

        if (flaggedOver)
            return ++_flaggedRun >= 2 ? StopDecision.StopOnFlagged : StopDecision.Continue;

        _flaggedRun = 0;
        return StopDecision.Continue;
    }
}

/// <summary>What one channel of a sweep capture read, as far as trusting it goes.</summary>
internal enum ChannelReading
{
    /// <summary>A reading of the tone that was played.</summary>
    Ok,

    /// <summary>No reading at all -- no fundamental, or the IMD tones unresolved. No point is made from it.</summary>
    NoReading,

    /// <summary>A reading of something other than the tone played.</summary>
    ToneMismatch,
}

/// <summary>A sweep capture and what is known about it, per channel (index 0 = left).</summary>
internal sealed record TrustedCapture(SpectrumSnapshot[] Snapshots, int[] SuspectByChannel, bool[] NoReadingByChannel, bool Retaken);

/// <summary>
/// Takes a distortion-sweep point's capture, checks it, and takes it once more if it cannot be
/// trusted -- then accepts it and says what is wrong with it. One per run.
///
/// <para><b>What is checked.</b> Three things that each make a point plausible and wrong with
/// nothing on screen to say so. A dropped RX chunk or assembled block while the record filled
/// splices it -- CLAUDE.md: "a spurious THD spike" -- and nothing flushes for either; the other
/// holes in the stream (a range step, a split bench's stimulus gap) arrive flagged in band and
/// already re-capture the point, so they are not counted here and cost no second retake. A capture
/// that completed on less audio than its own stimulus could have delivered cannot hold only that
/// stimulus: the stepped response's 2026-11-14 notch, guarded there and not here until now. And a
/// fundamental that is not the tone played is a stale record or something louder than the DUT.</para>
///
/// <para><b>No extra record is spent on a good point</b> -- the checks read counters, so an
/// ordinary sweep takes exactly as long as it did. A retake costs one point's time, and happens
/// at most once: a fresh flush failing the same way twice is structural, and looping would turn
/// one bad point into a sweep that never ends.</para>
///
/// <para><b>The per-channel latch</b> is what stops one channel's standing fault costing a retake
/// on every point. A channel with nothing connected, or a DUT that is off on one side, reads no
/// tone at every level: once a retake has not cured it, that channel stops asking for retakes
/// until it reads clean again, though its points go on being flagged. Stream breaks and short
/// captures always retake -- they are about the capture, not the channel.</para>
/// </summary>
internal sealed class SweepPointTrust(DeviceSessionService session, SpectrumPipeline pipeline, ILogger logger)
{
    private readonly bool[] _latched = new bool[2];

    // The tone-break check's own latch, for the same reason as _latched: a DUT whose output really
    // does move within a record -- intermittent, oscillating, still settling at every level -- breaks
    // on every point, and retaking each one would double the sweep for a fault the retake never
    // cures. Released by a record that holds steady.
    private readonly bool[] _breakLatched = new bool[2];

    /// <summary>Retakes taken over the run, for the summary line and for tests.</summary>
    public int Retakes { get; private set; }

    /// <param name="captureOnce">The runner's own capture: configure the stimulus, wait, return the snapshots.</param>
    /// <param name="processed">Which channels the run measures (index 0 = left).</param>
    /// <param name="judge">What a channel's snapshot read, or null for a capture that reads no tone (the generator-off noise floor).</param>
    /// <param name="label">How the log names the point -- "point 7/31 at 1.26 kHz".</param>
    public async Task<TrustedCapture> CaptureAsync(
        Func<CancellationToken, Task<SpectrumSnapshot[]>> captureOnce,
        int fftSize, int averages, double hopFraction,
        bool[] processed, Func<SpectrumSnapshot, ChannelReading>? judge,
        string label, CancellationToken ct)
    {
        for (int attempt = 1; ; attempt++)
        {
            var breaksBefore = (session.DroppedRxChunks, session.DroppedBlocks);
            var snapshots = await captureOnce(ct).ConfigureAwait(false);
            var (delivered, owed) = pipeline.CaptureProgress;
            var breaksAfter = (session.DroppedRxChunks, session.DroppedBlocks);

            // != rather than >: both counters are per acquisition and restart with the stream.
            bool broke = breaksAfter != breaksBefore;
            bool shortCapture = !SweepCaptureSupport.CaptureHeldItsOwnStimulus(delivered, owed, fftSize, averages, hopFraction);
            int common = (broke ? SweepSuspect.StreamBreak : 0) | (shortCapture ? SweepSuspect.ShortCapture : 0);

            var verdicts = new ChannelReading[2];
            var toneBroke = new bool[2];
            for (int ch = 0; ch < 2; ch++)
            {
                if (!processed[ch] || judge is null)
                    continue;
                var snapshot = snapshots.FirstOrDefault(s => (s.Channel == StreamChannel.Left ? 0 : 1) == ch);
                verdicts[ch] = snapshot is null ? ChannelReading.NoReading : judge(snapshot);

                // Judged only on a channel that read the tone played: a channel with no reading has
                // no steady tone to have broken, and its own verdict already says what is wrong.
                toneBroke[ch] = verdicts[ch] == ChannelReading.Ok && snapshot?.ToneBreak is { IsBreak: true };
            }

            bool channelAsks = Enumerable.Range(0, 2).Any(ch => verdicts[ch] != ChannelReading.Ok && !_latched[ch]);
            bool breakAsks = Enumerable.Range(0, 2).Any(ch => toneBroke[ch] && !_breakLatched[ch]);
            bool worthRetaking = broke || shortCapture || channelAsks || breakAsks;

            if (!worthRetaking || attempt > 1)
            {
                var suspect = new int[2];
                var noReading = new bool[2];
                for (int ch = 0; ch < 2; ch++)
                {
                    suspect[ch] = common
                        | (verdicts[ch] == ChannelReading.ToneMismatch ? SweepSuspect.ToneMismatch : 0)
                        | (toneBroke[ch] ? SweepSuspect.ToneBreak : 0);
                    noReading[ch] = verdicts[ch] == ChannelReading.NoReading;

                    // Latched once a retake has not cured it, or kept latched; released by a clean read.
                    // Only a capture that judged the channel can do either: a generator-off noise
                    // floor reads no tone by design, and taking its "nothing wrong" as a clean read
                    // released the latch mid-run and cost the dead channel a second retake.
                    if (judge is null || !processed[ch])
                        continue;
                    if (verdicts[ch] == ChannelReading.Ok)
                        _latched[ch] = false;
                    else if (attempt > 1 || _latched[ch])
                        _latched[ch] = true;

                    // The break latch is only ever about a channel that read its tone.
                    if (verdicts[ch] == ChannelReading.Ok)
                        _breakLatched[ch] = toneBroke[ch] && (attempt > 1 || _breakLatched[ch]);
                }

                if (attempt > 1 && (suspect[0] | suspect[1]) != 0)
                {
                    logger.LogWarning(
                        "Sweep {Label} was retaken and is still not trustworthy -- kept and flagged: {Reasons}",
                        label, SweepSuspect.Describe(suspect[0] | suspect[1]));
                }

                return new TrustedCapture(snapshots, suspect, noReading, attempt > 1);
            }

            Retakes++;
            int reasons = common | (breakAsks ? SweepSuspect.ToneBreak : 0);
            logger.LogWarning(
                "Sweep {Label}: {Reasons}{Channels}{Where} -- retaking it ({Delivered} frames delivered since the flush against "
                    + "{Needed} needed, {Owed} of them owed to the discard)",
                label,
                SweepSuspect.Describe(reasons) is { Length: > 0 } d ? d : "no reading of the tone played",
                channelAsks ? $" (channel reading: L {verdicts[0]}, R {verdicts[1]})" : "",
                breakAsks ? ToneBreakWhere(snapshots) : "",
                delivered, owed + SweepCaptureSupport.FramesAnAveragedCaptureNeeds(fftSize, averages, hopFraction), owed);
        }
    }

    /// <summary>" (L: 100 % off its level at 421.1 ms ...)" -- where each broken channel's worst departure was, for the log line.</summary>
    internal static string ToneBreakWhere(IEnumerable<SpectrumSnapshot> snapshots)
    {
        var parts = snapshots
            .Where(s => s.ToneBreak is { IsBreak: true })
            .Select(s => $"{(s.Channel == StreamChannel.Left ? "L" : "R")}: {s.ToneBreak!.Value.Deviation * 100.0:0} % off its level "
                + $"at {s.ToneBreak.Value.AtSeconds * 1000.0:0.0} ms into the record")
            .ToList();
        return parts.Count == 0 ? "" : $" ({string.Join(", ", parts)})";
    }
}
