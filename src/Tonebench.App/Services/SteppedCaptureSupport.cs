using Microsoft.Extensions.Logging;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>One planned point of a stepped sweep: the coherent tone to play, the bin it lands on, and the size it is coherent for.</summary>
internal readonly record struct SteppedStepPlan(double FrequencyHz, int Bin, int FftSize);

/// <summary>
/// The mechanics a stepped-sine measurement is made of, shared by <see cref="SteppedResponseRunner"/>
/// and <see cref="CrosstalkRunner"/> the way <see cref="SweepCaptureSupport"/> is shared by the two
/// distortion sweeps: the frequency grid, the tone config, the capture that outruns the stimulus
/// change, the level and input-range probes, and one point's trace. Static helpers rather than a base
/// class, so each runner keeps its own state, its own request record (pinned by its endpoint tests)
/// and its own <c>finally</c> — the control flow is the part of a runner that must stay readable in
/// one place. Only the mechanics live here.
/// </summary>
internal static class SteppedCaptureSupport
{
    /// <summary>Where the level probe starts, and the level below which it gives up. Both from the previous app.</summary>
    public const double ProbeStartDbv = -40.0;

    /// <summary>Most passes the probe will make. Each is a full capture, so this is a real time cost.</summary>
    public const int MaxProbeIterations = 5;

    /// <summary>How close to the requested level the probe has to get before it stops.</summary>
    public const double ProbeToleranceDb = 0.5;

    public const double ProbeFrequencyHz = 1000.0;

    /// <summary>Longest record either probe will use. Both want a level, not resolution, and at the sweep's own sizes each pass would cost seconds.</summary>
    public const int MaxProbeFftSize = 16384;

    /// <summary>
    /// Below this the probe is not measuring a quiet DUT, it is measuring nothing.
    ///
    /// <para>The analyzer's own residual is about −161 dBV per root hertz at its most sensitive
    /// input range, which integrates to far more than this across any band, so a reading under
    /// −120 dBV means the signal path is broken — nothing connected, the DUT unpowered, the wrong
    /// channel — and not that the DUT is very quiet. Worth a hard stop rather than a correction,
    /// because the correction is what makes it dangerous: an output-referred probe that reads
    /// silence computes an enormous shortfall and winds the generator all the way to the DAC's
    /// ceiling, which is full scale into whatever <em>is</em> connected.</para>
    /// </summary>
    public const double ProbeSilenceDbv = -120.0;

    /// <summary>
    /// Fresh signal between two averages, as a fraction of one record — Welch's 50 %, exactly as
    /// <see cref="ThdSweepRunner"/> uses it. Here as there, an average that adds nothing is time
    /// added to every single point.
    /// </summary>
    public const double AverageHopFraction = 0.5;

    /// <summary>Ranges closer than this count as the same one — the ladder is 6 dB apart, so this only absorbs float noise.</summary>
    public const double RangeEpsilonDb = 0.01;

    /// <summary>
    /// The points a stepped run will measure, in order: a log-spaced grid, each frequency snapped
    /// onto a coherent bin of the size it will be analyzed at, de-duplicated where the spacing is
    /// finer than the bins.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The grid has fewer than two distinct points.</exception>
    public static SteppedStepPlan[] BuildSteps(
        double startFreqHz, double endFreqHz, int stepsPerOctave, double sampleRateHz, double maxHz,
        bool adaptive, int fixedFftSize, Func<double, int> fftSizeAt)
    {
        var desired = SweepPoints.LogPerOctave(startFreqHz, endFreqHz, stepsPerOctave);

        SteppedStepPlan[] steps = adaptive
            ? [.. SweepPoints.SnapAndDedupeAdaptive(desired, sampleRateHz, fftSizeAt, maxHz)
                .Select(s => new SteppedStepPlan(s.FrequencyHz, BinOf(s.FrequencyHz, s.FftSize, sampleRateHz), s.FftSize))]
            : [.. SweepPoints.SnapAndDedupe(desired, sampleRateHz, fixedFftSize, maxHz)
                .Select(t => new SteppedStepPlan(t.FrequencyHz, t.Bin, fixedFftSize))];

        if (steps.Length < 2)
        {
            throw new ArgumentOutOfRangeException(
                "request",
                $"A response needs at least two distinct points below {maxHz:0} Hz; this grid produced {steps.Length}.");
        }

        return steps;
    }

    /// <summary>
    /// The bin a snapped tone sits on. Exact by construction — <see cref="SweepPoints"/> already
    /// rounded the frequency onto a bin centre for this size — and it is deliberately this rather
    /// than the peak the analyzer located: a peak search can lock onto mains hum or a DUT's own
    /// oscillation, and reading the level off the wrong bin is invisible in the result.
    /// </summary>
    public static int BinOf(double freqHz, int fftSize, double sampleRateHz) =>
        (int)Math.Round(freqHz * fftSize / sampleRateHz);

    /// <summary>
    /// The pipeline settings for a stepped capture. Two differ from
    /// <c>ThdSweepRunner.BuildSweepOptions</c> and both are load-bearing:
    /// <see cref="SpectrumPipelineOptions.RetainComplexSpectrum"/>, because the phase is read off the
    /// complex bin, and both channels always processed, because a gain or crosstalk trace is a ratio
    /// between them and the two have to come from the same tick.
    ///
    /// <para><c>Averaging</c> follows the same rule the sweep uses: a single average is "no
    /// averaging", not "Linear with count 1". <see cref="SpectrumAverager"/> treats count ≤ 1 as
    /// <see cref="AveragingMode.Off"/> and leaves its Count at 0, so asking for Linear would leave
    /// the single-shot completion check false forever and every point would time out waiting for a
    /// capture that can never complete.</para>
    /// </summary>
    /// <param name="capturePreview">
    /// Decimate a small FFT and waveform of every analysed record into the snapshot — see
    /// <see cref="SpectrumPipelineOptions.CapturePreview"/>. Off for the three runners whose points
    /// nobody looks inside (crosstalk, output impedance, stepped impedance): it is a second
    /// decimation per record per channel, and at these FFT sizes that is not free. The stepped-sine
    /// <i>response</i> turns it on, because its rail draws exactly that capture per point and the
    /// samples are gone the moment the tone moves on.
    /// </param>
    public static SpectrumPipelineOptions BuildSteppedOptions(
        SpectrumPipelineOptions current, int fftSize, WindowType window, int averageCount, double startFreqHz, double sampleRateHz,
        bool capturePreview = false) =>
        current with
        {
            FftSize = fftSize,
            Window = window,
            Averaging = averageCount > 1 ? AveragingMode.Linear : AveragingMode.Off,
            AverageCount = averageCount,
            ProcessLeft = true,
            ProcessRight = true,
            SingleShot = true,
            RetainComplexSpectrum = true,
            // A runner measures unweighted whatever the FFT screen has selected: a sweep's noise
            // and THD+N figures are defined over the plain band, and the weighting is restored
            // with the rest of the saved options afterwards.
            Weighting = WeightingSpec.None,
            // And unfiltered, on the same terms: the analysis chain is a live-screen setting,
            // and a sweep measured through a low-pass would report the filter's own roll-off as
            // the DUT's. Here rather than by construction because every runner inherits the live
            // options with a `with`-expression -- RunnerAnalysisFilterTests is the audit.
            InputFilter = null,
            // And with the hum left in, for the third time on the same terms: excluding the mains
            // lines is a live-screen setting, and a sweep whose per-point THD+N had been quietly
            // hum-notched would report a figure nobody asked for and nothing on screen would say so.
            MainsExclusion = null,

            CapturePreview = capturePreview,

            AverageHopFraction = AverageHopFraction,

            // The meters are only read for their peak (the ranging predictor), but the peak comes
            // with a located fundamental, and the default 200 Hz search floor exists to keep mains
            // hum from being mistaken for one. A run starting at 20 Hz would otherwise fail to
            // locate its own tone for the whole bottom decade and lose its range predictor with it.
            FundamentalMinSearchHz = Math.Min(current.FundamentalMinSearchHz, startFreqHz / 2.0),
            HarmonicMaxFreqHz = sampleRateHz / 2.0,
        };

    /// <summary>One coherent tone on the chosen output(s), the other silent.</summary>
    public static GeneratorConfig ToneConfig(double freqHz, double ampDbv, bool left, bool right)
    {
        var tone = new ChannelGeneratorConfig(true, [new GeneratorTone(freqHz, ampDbv)]) { Kind = GeneratorKind.Tones };
        return new GeneratorConfig(
            left ? tone : ChannelGeneratorConfig.Off,
            right ? tone : ChannelGeneratorConfig.Off)
        {
            // The frequency is already coherent; snapping again is idempotent and keeps the device's
            // reported tone identical to the one this run recorded.
            SnapToBin = true,
        };
    }

    /// <summary>
    /// Applies a stimulus and returns the analysis of a record that holds <em>only</em> that
    /// stimulus.
    ///
    /// <para><b>The record armed by the stimulus change is thrown away, not measured</b> — the same
    /// rule, for the same reason, as <see cref="FrequencyResponseRunner.MeasureOnceAsync"/>.
    /// <see cref="DeviceSessionService.ConfigureGeneratorAsync"/> discards the audio already queued
    /// for the DAC, but that is the <i>play</i> latency, not the round trip back through the DUT and
    /// the ADC, so some pre-change audio still reaches the front of the next record. A record that is
    /// part old tone and part new one reads the new tone's bin low by whatever fraction of the record
    /// the old tone occupied.</para>
    ///
    /// <para><see cref="ThdSweepRunner"/> tolerates exactly this, and is right to: THD is a ratio of
    /// harmonics to the fundamental <i>within one record</i>, so a level error common to both cancels.
    /// A stepped level measurement reads an absolute level, so nothing cancels.</para>
    ///
    /// <para>The residue is a fixed number of frames, so the damage scales as 1/<paramref name="fftSize"/>
    /// — which is why it showed up as "spikes only with adaptive resolution on". A fixed 192 kHz /
    /// 131072 run gives every point a 683 ms record and the residue is a per-cent of it; adaptive
    /// sizing takes the top of the band down to 4096 points (21 ms at 192 kHz), where the same
    /// residue is most of the record. Measured on the simulator before this: 6.0 dB low at 996 Hz /
    /// 8192, and a total miss (−205 dBV) at 2836 Hz / 4096, on a plain loopback.</para>
    ///
    /// <para>Waiting one whole record is the only bound available that does not depend on a latency
    /// figure the app never measures. It costs one extra record per point.</para>
    /// </summary>
    /// <param name="generatorFilter">
    /// The stimulus filter chain to play through, or null for none — which is what every sweep
    /// passes, because a measurement's stimulus is unfiltered by construction and a chirp
    /// deconvolved against an unfiltered reference would report the filter as DUT response.
    ///
    /// <para>The FFT screen's level probe is the one caller that passes one, and it has to: that
    /// screen's stimulus chain is a live setting the user may have in force, so a probe that played
    /// the stimulus unfiltered would settle the generator for a stimulus the measurement is not
    /// going to play. The analysis chain is still off — see <see cref="BuildSteppedOptions"/>.</para>
    /// </param>
    public static async Task<SpectrumSnapshot[]> CaptureWithStimulusAsync(
        DeviceSessionService session, SpectrumPipeline pipeline, GeneratorConfig generator, int fftSize,
        TimeSpan timeout, CancellationToken ct, ILogger? logger = null, ChannelFilterSpec? generatorFilter = null) =>
        (await CaptureWithStimulusCheckedAsync(session, pipeline, generator, fftSize, timeout, ct, logger, generatorFilter)).Snapshots;

    /// <summary>
    /// <see cref="CaptureWithStimulusAsync"/>, and what is known about the capture: retaken once if
    /// its throwaway could not have outlasted the discard <i>or</i> audio was lost while its measured
    /// record filled, and returned with <see cref="SweepSuspect"/> bits if the retake did not cure it.
    ///
    /// <para>The second reason is the distortion sweeps' rule brought here (see
    /// <see cref="SweepPointTrust"/>): a dropped RX chunk or assembled block splices the record and
    /// nothing flushes for either, and a stepped response, crosstalk or output-impedance point is an
    /// absolute level read off that record. It was bracketed by each caller and only logged. The
    /// bracket is around the <i>measured</i> record alone -- a hole in the throwaway is thrown away
    /// with it.</para>
    /// </summary>
    /// <param name="tone">
    /// Where the tone played should be found, and whether a point that has none is worth retaking --
    /// see <see cref="ToneIsPresent"/> and <see cref="ToneWatch"/>. Null judges nothing, which is
    /// what the probes and the FFT screen's level probe pass.
    /// </param>
    public static async Task<SteppedCapture> CaptureWithStimulusCheckedAsync(
        DeviceSessionService session, SpectrumPipeline pipeline, GeneratorConfig generator, int fftSize,
        TimeSpan timeout, CancellationToken ct, ILogger? logger = null, ChannelFilterSpec? generatorFilter = null,
        ToneJudge? tone = null)
    {
        for (int attempt = 1; ; attempt++)
        {
            var capture = await CaptureOnceAsync(session, pipeline, generator, fftSize, timeout, ct, generatorFilter);
            int suspect = (capture.Honest ? 0 : SweepSuspect.ShortCapture) | (capture.Broke ? SweepSuspect.StreamBreak : 0);
            if (tone is { } judge && !ToneIsPresent(capture.Snapshots, judge.Channel, judge.Bin))
                suspect |= SweepSuspect.NoTone;

            // A tone that dropped out part-way through the measured record, judged on the input the
            // tone is judged on -- the one that carries it; crosstalk's victim and a CMRR residue are
            // mostly something else, and the check declines to judge those anyway. A transient, so
            // retaken like a stream break. See ToneBreakDetector.
            else if (tone is { } carrier
                && capture.Snapshots.FirstOrDefault(s => s.Channel == carrier.Channel)?.ToneBreak is { IsBreak: true })
            {
                suspect |= SweepSuspect.ToneBreak;
            }

            // A missing tone is retaken only when the judge says it is worth it: a stopband, or a DUT
            // that is not connected, reads the floor however often it is asked, and a run of them
            // retaken would double the sweep for nothing. The other reasons are transients.
            bool retakeable = (suspect & ~SweepSuspect.NoTone) != 0
                || ((suspect & SweepSuspect.NoTone) != 0 && tone is { Retake: true });

            if (!retakeable || attempt > RetakesOfADishonestCapture)
            {
                if (suspect != SweepSuspect.None)
                {
                    logger?.LogWarning(
                        "Stepped capture at {FftSize} points was retaken and is still not trustworthy -- kept and flagged: {Reasons} "
                            + "({Delivered} frames delivered against the {Needed} its own flush asked for)",
                        fftSize, SweepSuspect.Describe(suspect), capture.Delivered, capture.Needed);
                }

                return new SteppedCapture(capture.Snapshots, suspect);
            }

            logger?.LogWarning(
                "Stepped capture at {FftSize} points: {Reasons} ({Delivered} frames delivered since the flush, {Needed} "
                    + "needed for the discard plus one record) - retaking the point",
                fftSize, SweepSuspect.Describe(suspect), capture.Delivered, capture.Needed);
        }
    }

    /// <summary>
    /// The warning a run's status carries for the points it kept flagged, or null for none -- the
    /// frequencies and the reasons, in one sentence. A curve stores no per-point flag (a
    /// <c>response_trace</c> row is a whole curve), so this line is where a flagged point is said.
    /// </summary>
    /// <param name="pass">
    /// Which pass the points belong to, for a run that walks the grid more than once -- crosstalk's
    /// "L→R". Without it a Both run's "the point at 1 kHz" names two points and says which of
    /// neither.
    /// </param>
    /// <param name="toneChannel">
    /// The input the tone was judged on, named in the sentence for the points that had none. Those get
    /// a sentence of their own: they were not necessarily retaken, and what they need is a different
    /// action from a spliced record's.
    /// </param>
    public static string? FlaggedPointsWarning(
        IReadOnlyList<(double FreqHz, int Suspect)> flagged, string? pass = null, StreamChannel toneChannel = StreamChannel.Left)
    {
        if (flagged.Count == 0)
            return null;

        var spoiled = flagged
            .Where(f => (f.Suspect & ~SweepSuspect.NoTone) != 0)
            .Select(f => (f.FreqHz, Suspect: f.Suspect & ~SweepSuspect.NoTone))
            .ToList();
        var toneless = flagged.Where(f => (f.Suspect & SweepSuspect.NoTone) != 0).Select(f => f.FreqHz).ToList();

        string? retaken = null;
        if (spoiled.Count > 0)
        {
            int bits = spoiled.Aggregate(0, (acc, f) => acc | f.Suspect);
            string points = spoiled.Count == 1 ? "point at" : "points at";
            string subject = pass is null ? $"The {points}" : $"In the {pass} pass, the {points}";
            retaken = $"{subject} {Where(spoiled.Select(f => f.FreqHz).ToList())} {(spoiled.Count == 1 ? "was" : "were")} retaken and "
                + $"{(spoiled.Count == 1 ? "is" : "are")} still not trustworthy: {SweepSuspect.Describe(bits)}.";
        }

        string? silent = null;
        if (toneless.Count > 0)
        {
            string lead = pass is null ? "No tone" : $"In the {pass} pass, no tone";
            silent = $"{lead} was found above the noise floor on the {InputName(toneChannel)} input at {Where(toneless)}, "
                + $"so {(toneless.Count == 1 ? "that reading is" : "those readings are")} the floor rather than the DUT's output: "
                + "either the DUT is not connected, or its response there is below the floor.";
        }

        return ResponseCaptureSupport.JoinWarnings(retaken, silent);
    }

    /// <summary>Up to six frequencies and a count of the rest, for a warning line.</summary>
    internal static string Where(IReadOnlyList<double> freqsHz)
    {
        string where = string.Join(", ", freqsHz.Take(6).Select(FormatFreq));
        return freqsHz.Count > 6 ? $"{where} and {freqsHz.Count - 6} more" : where;
    }

    private static string FormatFreq(double freqHz) =>
        freqHz >= 1000.0 ? $"{freqHz / 1000.0:0.##} kHz" : $"{freqHz:0.#} Hz";

    private static string InputName(StreamChannel channel) => channel == StreamChannel.Right ? "right" : "left";

    /// <summary>
    /// How far above the floor around it a tone's own bin has to sit to count as there. Ten decibels
    /// is far below any tone a stepped run plays into a connected DUT -- the generator is tens of dB
    /// above any floor -- and far above what a bin of noise reaches over its neighbours' median.
    /// </summary>
    public const double ToneMarginDb = 10.0;

    /// <summary>How many bins either side of the tone's main lobe the floor is the median of.</summary>
    public const int ToneFloorSpanBins = 32;

    /// <summary>How many points with no tone, at the start of a run, stop a run that stops on them.</summary>
    public const int TonelessPointsBeforeStop = 3;

    /// <summary>
    /// Whether the tone a stepped point played is in <paramref name="channel"/>'s spectrum at all:
    /// its bin against the median of the bins around it, outside the window's main lobe, by
    /// <see cref="ToneMarginDb"/>.
    ///
    /// <para>No stepped kind checked this, so with the DUT unplugged a run in Generator voltage mode
    /// drew a smooth, plausible curve of the analyzer's own noise floor -- every point reading
    /// something, and nothing on screen to say it was nothing. A median rather than a mean, so a hum
    /// line or a harmonic inside the span cannot lift the floor; the main lobe excluded, so the tone
    /// is never compared against its own skirt.</para>
    ///
    /// <para>True wherever it cannot judge -- no spectrum for that channel, a bin off the end, too few
    /// bins either side -- a check that cannot be made must not stop a run.</para>
    /// </summary>
    public static bool ToneIsPresent(SpectrumSnapshot[] snapshots, StreamChannel channel, int bin)
    {
        var snapshot = snapshots.FirstOrDefault(s => s.Channel == channel);
        if (snapshot is null || LocalFloorDbv(snapshot, bin) is not { } floorDbv)
            return true;

        double toneDbv = snapshot.Dbv[bin];
        // A tone bin of digital silence is no tone, whatever the floor beside it.
        return double.IsFinite(toneDbv) && toneDbv >= floorDbv + ToneMarginDb;
    }

    /// <summary>
    /// The median level of the bins around <paramref name="bin"/>, outside the window's main lobe,
    /// <see cref="ToneFloorSpanBins"/> either side -- the floor a tone at that bin stands on. Null
    /// where there are not enough bins to call it one.
    /// </summary>
    public static double? LocalFloorDbv(SpectrumSnapshot snapshot, int bin)
    {
        var dbv = snapshot.Dbv;
        if (bin <= 0 || bin >= dbv.Length)
            return null;

        int lobe = PeakFinder.ClaimHalfWidthBins(snapshot.Sums, 1);
        var values = new List<double>(2 * ToneFloorSpanBins);
        for (int k = bin - lobe - ToneFloorSpanBins; k <= bin + lobe + ToneFloorSpanBins; k++)
        {
            // Bin 0 is DC, which on an AC-coupled input is the front end's own offset.
            if (Math.Abs(k - bin) <= lobe || k < 1 || k >= dbv.Length || double.IsNaN(dbv[k]))
                continue;

            values.Add(dbv[k]);
        }

        if (values.Count < 8)
            return null;

        values.Sort();
        int mid = values.Count / 2;
        return values.Count % 2 == 1 ? values[mid] : 0.5 * (values[mid - 1] + values[mid]);
    }

    /// <summary>
    /// The peak a point played at <paramref name="generatorDbv"/> is expected to read, from the last
    /// peak measured and the generator level it was measured <i>at</i> -- which a level probe that
    /// ran out of passes leaves different from the level it returns. The stepped runners predicted
    /// from the bare peak and so offset every point of such a run by the probe's last correction;
    /// <see cref="SweepPointEngine"/> has always carried the difference.
    /// </summary>
    public static double PredictedPeakDbv(double peakDbv, double peakAtGenDbv, double generatorDbv) =>
        peakDbv + (generatorDbv - peakAtGenDbv);

    /// <summary>
    /// How many times a capture that cannot have held its own stimulus is taken again before its
    /// reading is accepted anyway. One: a retake starts from a fresh flush, so a second failure is
    /// not the same transient twice but something structural, and looping on it would turn one bad
    /// point into a sweep that never ends.
    /// </summary>
    private const int RetakesOfADishonestCapture = 1;

    /// <summary>
    /// Whether a capture can have held the stimulus it was taken for: the flush that armed it booked
    /// <paramref name="discardFrames"/> of pre-change audio to throw away, and the window behind it
    /// is <paramref name="fftSize"/> frames long, so that much has to have arrived before any record
    /// can be made of the new stimulus alone.
    ///
    /// <para>A count of delivered frames rather than of analysed ones, because the discarded frames
    /// are exactly the ones no record ever sees and they are the whole of what is being waited for.
    /// Written out here, away from the <c>async</c> body, so the rule itself can be pinned by a
    /// test — the interleaving that breaks it cannot be.</para>
    /// </summary>
    internal static bool CaptureHeldItsOwnStimulus(long framesDeliveredSinceFlush, long discardFrames, int fftSize) =>
        framesDeliveredSinceFlush >= discardFrames + (long)fftSize;

    /// <summary>
    /// One attempt, plus the arithmetic that says whether it can be believed.
    ///
    /// <para><b>Why this is checked at all.</b> The two waits below poll
    /// <see cref="SpectrumPipeline.SingleShotComplete"/>, which means "a record completed" and not
    /// "a record completed since the flush I just made" - so the sequence is correct only as long as
    /// nothing can satisfy a wait with a window that predates the stimulus change. Measured on the
    /// bench on 2026-11-14, a 53-point stepped response on a split analyzer: the point at
    /// 2085.9375 Hz occupied <b>185 ms</b> of the run where its neighbours took ~490 and the
    /// configured capture delay alone is 300, so the record it was handed still held the previous
    /// tone - and reading the new tone's bin out of it returned the noise floor, drawing a -140 dBV
    /// notch into an otherwise flat curve. The recording of that run shows the DAC playing the tone
    /// and the analyzer capturing it at full level, so nothing was wrong with either; the point
    /// simply never waited for it. It happened once in nine sweeps and ~480 points, alongside a
    /// thread-pool stall in the same millisecond, and no reading of the pipeline has yet explained
    /// which interleaving produced it - which is the reason this is a check on the invariant rather
    /// than a repair of a named race.
    /// </para>
    ///
    /// <para><b>Frames, not elapsed time.</b> The honest floor is a count of audio that has to have
    /// physically arrived - the discard the flush booked, plus one record to fill the window - and
    /// <see cref="SpectrumPipeline.FramesSinceFlush"/> answers it exactly. A stopwatch would answer
    /// it only as well as the device paces its blocks, which the simulator and every test double do
    /// not, so a wall-clock check would fire on all of them and on nothing else.</para>
    ///
    /// <para>Deliberately a check on the <i>first</i> wait and not the second: the throwaway is the
    /// one that has to outlast the discard, and once it genuinely has, the <c>Flush(0)</c> below is
    /// safe and the measured record cannot predate the change either.</para>
    /// </summary>
    private static async Task<(SpectrumSnapshot[] Snapshots, bool Honest, bool Broke, long Delivered, long Needed)> CaptureOnceAsync(
        DeviceSessionService session, SpectrumPipeline pipeline, GeneratorConfig generator, int fftSize, TimeSpan timeout,
        CancellationToken ct, ChannelFilterSpec? generatorFilter = null)
    {
        // Strictly before ConfigureGeneratorAsync, which is what flushes. Changing FftSize makes the
        // acquisition thread allocate replacement ring buffers, and doing that after the flush would
        // discard the flush's own state — the buffers it emptied are not the buffers the next record
        // fills.
        if (pipeline.Options.FftSize != fftSize)
            pipeline.Options = pipeline.Options with { FftSize = fftSize };

        // The throwaway is one *record*, not one averaged capture: all it has to do is carry the ring
        // past the samples that still hold the previous tone, and averaging it would pay the whole
        // average count twice per point. Averaging off makes SingleShotComplete fire on the first
        // completed record instead.
        var measurementOptions = pipeline.Options;
        pipeline.Options = measurementOptions with { Averaging = AveragingMode.Off, AverageCount = 1 };

        // Arms the throwaway. Do NOT add a pipeline.Flush(0) straight after this call:
        // SampleRingBuffer.Reset(0) would clear the pending in-flight discard counter, and the step
        // would land back inside the very record the flush existed to protect.
        await session.ConfigureGeneratorAsync(generator, ct, filter: generatorFilter);

        await WaitForCaptureAsync(pipeline, timeout, ct);

        // Both sampled before the Flush(0) below resets them, and together: the discard is what
        // the most recent flush left *owed*, which is the stimulus flush's -- or, when the device's
        // ranger stepped during the throwaway, what that flush left standing of it.
        // LastFlushDiscardFrames was read here and was wrong in exactly that case: a range-step
        // flush zeroes the frame count and keeps the earlier discard part-consumed, so the throwaway
        // looked short and the point was taken twice for nothing.
        var (delivered, discardFrames) = pipeline.CaptureProgress;

        // Restored before the flush, which is what resets the averagers — the measured capture has
        // to start its averaging from empty, and from the settings the run asked for.
        //
        // The two averaging settings only, onto the options as they stand now: the configure above
        // wrote the fields the session owns (the stimulus's single tone, lowest tone, comb), and
        // putting the whole copy back restored the *previous* point's -- so the tone-break check
        // judged every stepped record against the last point's frequency and never saw a break.
        pipeline.Options = pipeline.Options with
        {
            Averaging = measurementOptions.Averaging,
            AverageCount = measurementOptions.AverageCount,
        };

        // Buffers emptied, nothing discarded: the stimulus has not changed since the throwaway
        // above, so there is no pre-change audio left in flight and a non-zero discard would throw
        // away good samples for nothing.
        // The measured record is the one a hole would splice, so the bracket is around it alone.
        var breaksBefore = (session.DroppedRxChunks, session.DroppedBlocks);
        pipeline.Flush(0);
        await WaitForCaptureAsync(pipeline, timeout, ct);
        bool broke = (session.DroppedRxChunks, session.DroppedBlocks) != breaksBefore;

        return (
            pipeline.LatestSnapshots(),
            CaptureHeldItsOwnStimulus(delivered, discardFrames, fftSize),
            broke,
            delivered,
            discardFrames + (long)fftSize);
    }

    /// <summary>Polls for the single-shot capture; <see cref="SweepCaptureSupport.WaitForSingleShotAsync"/> with this measurement's message.</summary>
    public static async Task WaitForCaptureAsync(SpectrumPipeline pipeline, TimeSpan timeout, CancellationToken ct)
    {
        long deadline = Environment.TickCount64 + (long)timeout.TotalMilliseconds;

        while (!pipeline.SingleShotComplete)
        {
            ct.ThrowIfCancellationRequested();

            if (Environment.TickCount64 > deadline)
            {
                throw new TimeoutException(
                    $"A stepped response point did not complete within {timeout.TotalSeconds:0.0} s. The device may have stopped streaming.");
            }

            await Task.Delay(SweepCaptureSupport.CapturePollInterval, ct).ConfigureAwait(false);
        }
    }

    /// <summary>
    /// How long one point may take: the time to refill the FFT window after the flush (including the
    /// discarded in-flight audio), plus the averages, times three for slack. Generous on purpose —
    /// this exists to notice a wedged device, not to police timing.
    /// </summary>
        /// <param name="streamSettleMs">
    /// Samples the device will withhold at the start of this acquisition while its hardware
    /// settles (DeviceSessionService.StreamSettleMs). Added to the budget rather than ignored:
    /// those frames are genuinely not coming, and at 8192 points with one average the budget is
    /// 3.3 s against a 3 s settle, so leaving it out turns a settling card into a TimeoutException.
    /// </param>
    public static TimeSpan CaptureTimeout(int fftSize, double sampleRateHz, int averageCount, double settleSeconds, double streamSettleMs = 0.0) =>
        TimeSpan.FromSeconds((PointSeconds(fftSize, sampleRateHz, averageCount, settleSeconds) * 3.0) + 2.0 + (streamSettleMs / 1000.0));

    /// <summary>
    /// A capture's result is read off the analysis worker, which ticks at the 20 Hz display rate, so
    /// each wait for one costs up to a tick -- the client's <c>ANALYSIS_TICK_SECONDS</c>.
    /// </summary>
    public const double AnalysisTickSeconds = 0.05;

    /// <summary>
    /// How long one point is expected to take: the in-flight audio the flush discards, the throwaway
    /// record that follows the stimulus change (see <see cref="CaptureWithStimulusAsync"/>), then
    /// <c>averageCount</c> averages at <see cref="AverageHopFraction"/> — <c>1 + (n-1)·hop</c>
    /// records, the first of them <i>being</i> the record that refills the window after the flush —
    /// and the two analysis ticks the point waits for, the throwaway's and the averages'.
    /// <para>It counted a separate refill record until 2026-12-05, two before the averages where
    /// there is one, which put a ten-point fixed run at 24.6 s against the 19.1 s it took on the
    /// simulator. The client's <c>steppedPassSeconds</c> is the same arithmetic.</para>
    /// </summary>
    public static double PointSeconds(int fftSize, double sampleRateHz, int averageCount, double settleSeconds)
    {
        // ~65 ms at every sample rate (Qa40xUsbDevice.StimulusLatencyFrames); 100 ms is a
        // deliberately loose stand-in rather than widening DeviceSessionService's surface for it.
        // The settle time is the user's own number (DeviceSessionService.CaptureDelayMs), discarded
        // on top of it at every stimulus change.
        const double StimulusLatencySeconds = 0.1;

        double recordSeconds = fftSize / sampleRateHz;
        double averageSeconds = (1.0 + ((Math.Max(1, averageCount) - 1) * AverageHopFraction)) * recordSeconds;
        return recordSeconds + StimulusLatencySeconds + settleSeconds + averageSeconds + (2.0 * AnalysisTickSeconds);
    }

    /// <summary>What the probe and the sweep report while they run: the phase and the generator level to broadcast.</summary>
    public delegate void ProbeReport(FrequencyResponsePhase phase, int done, int total, double generatorAmpDbv);

    /// <summary>
    /// The generator amplitude an output-referred level asks for, solved by probing at 1 kHz on the
    /// chosen output(s): measure what comes back on <paramref name="measuredChannel"/>, correct the
    /// generator by the shortfall, repeat.
    ///
    /// <para>Reads <b>one</b> channel, named by the caller, unlike <c>ThdSweepRunner</c>'s equivalent
    /// which takes the loudest of the two. On the stepped response the right input is (usually) the
    /// reference, carrying the stimulus at the generator's own level — taking the maximum would lock
    /// the probe onto that reference and solve for the generator level rather than for the DUT's
    /// output, silently turning "1 W into 8 Ω" into "the generator at 2.83 V". A crosstalk run reads
    /// its aggressor channel, whichever that is; its victim is 60–90 dB down and would fail the
    /// silence guard.</para>
    ///
    /// <para>The input range is set from the <b>target</b> before the first probe pass, not after
    /// it. That ordering is load-bearing: the probe measures the DUT's gain from its own captures,
    /// so a leftover range too sensitive for the target clips them, the probe reads the loss as
    /// missing gain and pushes the generator up, which clips harder still — measured on the chirp
    /// path as a 10.7 dB overshoot against a plain loopback.</para>
    /// </summary>
    /// <returns>The solved generator level, the peak the last probe measured (the range predictor's seed) and the generator level that peak was measured at.</returns>
    public static async Task<(double GenDbv, double PeakDbv, double PeakAtGenDbv)> ProbeGeneratorLevelAsync(
        DeviceSessionService session,
        SpectrumPipeline pipeline,
        StreamChannel measuredChannel,
        double wantedOutDbv,
        ThdSweepLevelUnit levelUnit,
        double loadOhms,
        double sampleRateHz,
        int probeFftSize,
        bool generateLeft,
        bool generateRight,
        TimeSpan timeout,
        ProbeReport report,
        CancellationToken ct,
        Action<string>? settledShort = null)
    {
        var probeTone = CoherentFrequency.Nearest(ProbeFrequencyHz, sampleRateHz, probeFftSize);

        var probed = await ProbeLevelCoreAsync(
            session,
            pipeline,
            measuredChannel,
            wantedOutDbv,
            levelUnit,
            loadOhms,
            probeFftSize,
            genDbv => ToneConfig(probeTone.FrequencyHz, genDbv, generateLeft, generateRight),
            snapshots => ResponseCaptureSupport.LevelAt(snapshots, measuredChannel, probeTone.Bin),
            timeout,
            report,
            ct);

        // The three sweep callers want the triple they always wanted. The verified reading used to
        // stop here; a probe that settled short of the target now says so on the run's warning
        // line, the run otherwise going on to measure a whole curve at a level nobody asked for.
        if (settledShort is not null && ProbeShortfall(probed, wantedOutDbv, MaxGeneratorDbvOf(session)) is { } note)
            settledShort(note);

        return (probed.GenDbv, probed.PeakDbv, probed.PeakAtGenDbv);
    }

    /// <summary>
    /// The generator's ceiling as the probe sees it -- the session's, which is the bench's top output
    /// range moved up 6.02 dB on a balanced output. Never the ladder read directly, which is the
    /// single-ended figure.
    /// </summary>
    private static double MaxGeneratorDbvOf(DeviceSessionService session) => session.MaxGeneratorDbv ?? 18.0;

    /// <summary>
    /// The sentence for a level probe that ended without the DUT at the level asked for: it ran out
    /// of passes before measuring the level it returns, or it stopped at the generator's ceiling
    /// with the DUT short of the target but inside <see cref="OutputLevelReach"/>'s 80 %. Null when
    /// the probe verified the target within <see cref="ProbeToleranceDb"/>. Every figure in dBV,
    /// the quantity the probe works in -- the run's own unit is on the settings beside it.
    /// </summary>
    internal static string? ProbeShortfall(ProbedLevel probed, double wantedOutDbv, double maxGenDbv)
    {
        if (probed.MeasuredDbv is not { } measured)
        {
            return $"The level probe ran out of passes before it measured the DUT at the generator level it settled on "
                + $"({probed.GenDbv:0.##} dBV), so the output level asked for ({wantedOutDbv:0.##} dBV) was never verified.";
        }

        double offDb = measured - wantedOutDbv;
        if (Math.Abs(offDb) <= ProbeToleranceDb)
            return null;

        string why = probed.GenDbv >= maxGenDbv - 1e-9 ? " with the generator at its ceiling" : string.Empty;
        return $"The level probe settled{why} with the DUT at {measured:0.##} dBV against the {wantedOutDbv:0.##} dBV asked for "
            + $"({offDb:+0.##;-0.##} dB), and the run measured at that level.";
    }

    /// <summary>
    /// The sentence for a run whose generator clipped at some point -- the session's per-acquisition
    /// flag, read as the run ends. Clipping adds harmonics of the tone to the stimulus itself, and a
    /// curve read through it has nothing else to say so.
    /// </summary>
    internal const string GeneratorClippedNote =
        "The generator clipped at some point during the run: a level above its output range's full scale reached the DAC, "
        + "so some points were measured through a clipped stimulus.";

    /// <summary>
    /// What a level probe settled on.
    /// </summary>
    /// <param name="GenDbv">The stimulus's own total rms the probe settled on.</param>
    /// <param name="PeakDbv">The peak the last probe capture measured — the range predictor's seed.</param>
    /// <param name="PeakAtGenDbv">The generator level that peak was measured at.</param>
    /// <param name="MeasuredDbv">
    /// What the DUT came back at <b>at <paramref name="GenDbv"/></b>, or null where the probe ran
    /// out of iterations and the level it is returning was never actually measured. Null rather
    /// than the stale figure, which would say the DUT reached something nobody verified.
    /// </param>
    public readonly record struct ProbedLevel(
        double GenDbv, double PeakDbv, double PeakAtGenDbv, double? MeasuredDbv);

    /// <summary>
    /// The level-probe loop itself, over whatever stimulus <paramref name="stimulusAt"/> builds and
    /// whatever reading <paramref name="readLevel"/> takes.
    ///
    /// <para>Two entry points share it and the difference between them is exactly these two
    /// delegates. <see cref="ProbeGeneratorLevelAsync"/> plays a 1 kHz tone and reads its bin, which
    /// is what a sweep wants. The FFT screen's <c>StimulusLevelProbe</c> plays the user's own staged
    /// stimulus — scaled by <see cref="StimulusLevel.Offset(ChannelGeneratorConfig, double)"/>, so
    /// its shape, tone spacing and crest factor survive — and reads either the single tone's bin or
    /// the band rms, per <see cref="StimulusLevel.ReadingFor"/>.</para>
    ///
    /// <para><b>Shared rather than copied, deliberately.</b> This arithmetic existed in four places
    /// and had already drifted: three of the four floor refusals named the wrong fault, one of them
    /// the exact opposite one, which is why <see cref="OutputLevelReach"/> exists at all. A fifth
    /// copy for the FFT screen would have been the same mistake one screen along.</para>
    ///
    /// <para><paramref name="genDbv"/> throughout means the <i>stimulus's own total rms in dBV</i>.
    /// For a tone that is its amplitude; for anything else it is
    /// <see cref="StimulusLevel.NominalLevelDbv"/>, which is what lets the ceiling, the floor and
    /// the messages that quote them mean one thing on both paths.</para>
    /// </summary>
    public static async Task<ProbedLevel> ProbeLevelCoreAsync(
        DeviceSessionService session,
        SpectrumPipeline pipeline,
        StreamChannel measuredChannel,
        double wantedOutDbv,
        ThdSweepLevelUnit levelUnit,
        double loadOhms,
        int probeFftSize,
        Func<double, GeneratorConfig> stimulusAt,
        Func<SpectrumSnapshot[], double> readLevel,
        TimeSpan timeout,
        ProbeReport report,
        CancellationToken ct,
        ChannelFilterSpec? generatorFilter = null)
    {
        report(FrequencyResponsePhase.DeterminingLevel, 0, MaxProbeIterations, ProbeStartDbv);

        double maxGenDbv = MaxGeneratorDbvOf(session);

        // The target is the DUT's level on the measured channel; the ladder is the analyzer's.
        if (session.AutoRangeEnabled != false)
            await SetInputRangeForAsync(session, session.ToAnalyzerDbv(wantedOutDbv, measuredChannel), ct);

        double genDbv = ProbeStartDbv;
        string channelName = measuredChannel == StreamChannel.Left ? "left" : "right";

        // Tracked as a pair: the peak, and the generator level it was measured at. The loop can exit
        // having just applied an unmeasured correction, and a peak paired with the wrong generator
        // level is a constant offset on every prediction the run then makes.
        double peakDbv = double.NegativeInfinity;
        double peakAtGenDbv = genDbv;

        // And the reading itself, paired the same way. The loop can exit having applied a
        // correction it never measured (it ran out of iterations), and a reading quoted against the
        // level that was settled on rather than the level it was taken at is a figure that says the
        // DUT reached something nobody verified.
        double measuredAtGenDbv = double.NaN;
        double lastMeasuredDbv = double.NaN;

        for (int i = 0; i < MaxProbeIterations; i++)
        {
            ct.ThrowIfCancellationRequested();
            report(FrequencyResponsePhase.DeterminingLevel, i, MaxProbeIterations, genDbv);

            var snapshots = await CaptureWithStimulusAsync(
                session, pipeline, stimulusAt(genDbv), probeFftSize, timeout, ct, logger: null,
                generatorFilter: generatorFilter);

            peakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
            peakAtGenDbv = genDbv;

            double measuredDbv = readLevel(snapshots);
            if (double.IsNaN(measuredDbv) || measuredDbv < ProbeSilenceDbv)
            {
                throw new InvalidOperationException(
                    $"No signal came back on the {channelName} input at {genDbv:0.##} dBV generator while determining the drive level "
                        + $"— check that the DUT is connected and powered, and that its output reaches the {channelName} input.");
            }

            lastMeasuredDbv = measuredDbv;
            measuredAtGenDbv = genDbv;

            double errorDb = wantedOutDbv - measuredDbv;

            // Measured at the level asked for: genDbv is right and has been verified, not just
            // calculated. Stop here rather than applying one more unmeasured correction.
            if (Math.Abs(errorDb) <= ProbeToleranceDb)
                break;

            // Already at the DAC's ceiling and still short — another pass would only re-clamp. The
            // run stops here when what came back is not within 80 % of the level asked for: at the
            // ceiling there are no corrections left, so the shortfall is a fact about the DUT and
            // every point measured after it would be of something other than what was asked for.
            if (genDbv >= maxGenDbv && errorDb > 0.0)
            {
                if (!OutputLevelReach.Reached(wantedOutDbv, measuredDbv, levelUnit))
                    throw new InvalidOperationException(OutputLevelReach.Message(wantedOutDbv, measuredDbv, levelUnit, loadOhms, maxGenDbv));

                break;
            }

            genDbv += errorDb;

            if (genDbv <= ProbeStartDbv)
            {
                // This named the opposite fault until 2026-11-08 ("check that the DUT is connected
                // and powered"): running out of generator at the *bottom* means the DUT has too much
                // gain, not too little signal. ProbeStartDbv is two-sided here -- where the probe
                // starts and the level it will not go below -- so this floor sits 20 dB above the
                // chirp's and the gain an output-referred target can measure is that much less.
                throw new InvalidOperationException(OutputLevelReach.FloorMessage(
                    wantedOutDbv, levelUnit, loadOhms, ProbeStartDbv,
                    OutputLevelReach.SweepGeneratorModeLabel));
            }

            genDbv = Math.Min(genDbv, maxGenDbv);
        }

        return new ProbedLevel(
            genDbv,
            peakDbv,
            peakAtGenDbv,
            // Null unless the reading really describes the level being returned -- see the pair
            // above. Equality rather than a tolerance: both come from the same local.
            measuredAtGenDbv.Equals(genDbv) ? lastMeasuredDbv : null);
    }

    /// <summary>
    /// Measures the input range this DUT needs before the sweep starts, for the directly-specified
    /// generator level where nothing else has measured it: park on the least sensitive range, play
    /// the probe tone at the real generator level, capture, and pick the range from the peak. Returns
    /// that peak, so it also seeds the per-point predictor; negative infinity when nothing came back
    /// (the range is then left at the widest, which is where a sweep of an unknown DUT should start).
    ///
    /// <para>This is <see cref="FrequencyResponseRunner"/>'s own input-range probe, ported for the
    /// same reason it exists there: without it the run starts on whatever range the previous
    /// measurement left behind and lets the device's own ranger walk to the right one. That works --
    /// an autorange step announces itself in-band and the point re-captures -- but every step costs a
    /// ~110 ms hole and a re-captured record, and with the predictor unseeded the first point cannot
    /// suppress step-down either, so the ranger hunts freely through the start of the sweep. Arriving
    /// on the right range costs one short capture instead.</para>
    ///
    /// <para>Least sensitive range first, and for the same reason as there: an unknown DUT can be
    /// doing anything, and a probe that clips reads a peak that is a property of the range rather
    /// than of the signal -- which would then choose that same range again and stay wrong.</para>
    /// </summary>
    public static async Task<double> ProbeInputRangeAsync(
        DeviceSessionService session,
        SpectrumPipeline pipeline,
        GeneratorConfig probeTone,
        double probeFreqHz,
        double generatorAmpDbv,
        int probeFftSize,
        TimeSpan timeout,
        ILogger logger,
        CancellationToken ct)
    {
        var ranges = session.Capabilities.InputRangesDbv;
        if (ranges.Count == 0)
            return double.NegativeInfinity;

        await ApplyInputRangeAsync(session, ranges.Max(), ct);

        var snapshots = await CaptureWithStimulusAsync(session, pipeline, probeTone, probeFftSize, timeout, ct);

        double peakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
        if (double.IsNegativeInfinity(peakDbv))
        {
            // Nothing came back. Leave the range where the probe parked it -- the widest, which is
            // the safe place to start a sweep of a DUT we know nothing about -- and let the first
            // point seed the predictor the way it used to.
            logger.LogWarning(
                "The input-range probe measured nothing at {FreqHz:0.##} Hz; leaving the range at {RangeDbv:0.#} dBV "
                    + "and letting the first sweep point find it",
                probeFreqHz, session.InputRangeDbv);
            return double.NegativeInfinity;
        }

        double selected = InputRangeSelector.For(ranges, peakDbv);
        logger.LogInformation(
            "Input-range probe measured a peak of {PeakDbv:0.##} dBV at {FreqHz:0.##} Hz / {GenDbv:0.##} dBV generator; "
                + "input range {RangeDbv:0.#} dBV",
            peakDbv, probeFreqHz, generatorAmpDbv, selected);

        await ApplyInputRangeAsync(session, selected, ct);
        return peakDbv;
    }

    /// <summary>
    /// Programs the smallest input range that still leaves <see cref="InputRangeSelector.HeadroomDb"/>
    /// above <paramref name="expectedLevelDbv"/>, out of whatever this device actually offers. One
    /// ladder decides every input range in this app — see <see cref="InputRangeSelector"/>.
    /// </summary>
    public static async Task SetInputRangeForAsync(DeviceSessionService session, double expectedLevelDbv, CancellationToken ct)
    {
        var ranges = session.Capabilities.InputRangesDbv;
        if (ranges.Count == 0)
            return;

        await ApplyInputRangeAsync(session, InputRangeSelector.For(ranges, expectedLevelDbv), ct);
    }

    /// <summary>
    /// Goes through <see cref="DeviceSessionService.SetInputRangeAsync"/> so a mid-stream change is
    /// applied on the transfer pump rather than written to EP1 with EP2 transfers in flight.
    /// </summary>
    public static async Task ApplyInputRangeAsync(DeviceSessionService session, double rangeDbv, CancellationToken ct)
    {
        if (Math.Abs(rangeDbv - session.InputRangeDbv) <= RangeEpsilonDb)
            return;

        await session.SetInputRangeAsync(rangeDbv, ct);
    }

    /// <summary>
    /// One curve of a stepped measurement. Nothing is decimated and nothing is smoothed: every sample
    /// here <i>is</i> a measurement, so the min and the max of a "column" are the same number, and
    /// there is no fractional-octave smoothing to apply to a grid already coarser than the narrowest
    /// smoothing the chirp offers. Coherence is 1.0 for the same reason — one deterministic capture
    /// per point has no cross-record variance to report, and reporting a fabricated figure would be
    /// worse than reporting none.
    ///
    /// <para>With a <paramref name="reference"/> the ±1 dB and −3 dB corners are found against it
    /// (see <see cref="ResponseCaptureSupport.BuildTrace"/> for the two questions they answer). Without
    /// one — a crosstalk trace, where a "bandwidth" means nothing — the corner blocks are zero and the
    /// reference reads as the peak, the same convention the impedance rows use; the peak itself is
    /// still found, since for a crosstalk trace it is the worst case.</para>
    /// </summary>
    /// <param name="firstIndex">
    /// Where the corner and peak searches start, and where they stop. The whole curve is still
    /// stored — <b>the band is a search window, never a slice</b>. A caller that narrowed the band
    /// by trimming the arrays instead would make the narrowing permanent, so re-widening it later
    /// could only invent the points it had thrown away; it is the same trap
    /// <c>SimulationParameters.PcmStartS</c> exists to document on the transient side. Defaulted to
    /// the whole curve, so the two stepped runners that do not pass a band are unchanged.
    /// </param>
    public static FrequencyResponseTrace BuildPointTrace(
        FrequencyResponseTraceKind kind,
        double[] freqHz,
        double[] magnitudeDb,
        double[] phaseDeg,
        BandwidthReferenceSpec? reference,
        int firstIndex = 0,
        int lastIndex = int.MaxValue)
    {
        var peak = BandwidthAnalyzer.FindPeak(magnitudeDb, freqHz, firstIndex, lastIndex);

        BandwidthReading oneDb;
        BandwidthReading threeDb;
        double referenceDb;
        BandwidthReferenceMode referenceMode;
        bool fellBackToPeak;
        if (reference is { } spec)
        {
            var found = BandwidthAnalyzer.FindReference(magnitudeDb, freqHz, spec, firstIndex, lastIndex);
            oneDb = BandwidthReading.From(BandwidthAnalyzer.Find(
                magnitudeDb, freqHz, dropDb: 1.0, found, symmetric: true, firstIndex, lastIndex));
            threeDb = BandwidthReading.From(BandwidthAnalyzer.Find(
                magnitudeDb, freqHz, dropDb: 3.0, found, symmetric: false, firstIndex, lastIndex));
            referenceDb = found.LevelDb;
            referenceMode = found.Mode;
            fellBackToPeak = found.FellBackToPeak;
        }
        else
        {
            oneDb = new BandwidthReading(1.0, true, 0.0, 0.0, 0.0, false, false);
            threeDb = new BandwidthReading(3.0, false, 0.0, 0.0, 0.0, false, false);
            referenceDb = peak.LevelDb;
            referenceMode = BandwidthReferenceMode.Peak;
            fellBackToPeak = false;
        }

        // A stepped sweep removes no delay and its unwrapper starts at the first tone, so the
        // phase already carries the DUT's physical turns: the delays are a plain finite difference
        // on the sweep's own grid and the phase delay takes no anchor -- anchoring it at a passband
        // tone would delete a whole turn's worth of real delay from any DUT slower than half a
        // period there. Valid while the tone spacing keeps each phase step under half a turn.
        var groupDelayS = GroupDelay.FromPhaseOnGrid(phaseDeg, freqHz);
        var phaseDelayS = GroupDelay.PhaseDelayOnGrid(phaseDeg, freqHz, anchorIndex: null);

        int n = freqHz.Length;
        var freq = new float[n];
        var mag = new float[n];
        var phase = new float[n];
        var coherence = new float[n];
        var groupDelay = new float[n];
        var phaseDelay = new float[n];

        for (int i = 0; i < n; i++)
        {
            freq[i] = (float)freqHz[i];
            mag[i] = (float)magnitudeDb[i];
            phase[i] = (float)phaseDeg[i];
            coherence[i] = 1.0f;
            groupDelay[i] = (float)groupDelayS[i];
            phaseDelay[i] = (float)phaseDelayS[i];
        }

        // The same array for min and max: the chart draws the max as the line and the min as a band
        // beneath it, and here there is nothing between them to draw.
        return new FrequencyResponseTrace(
            kind,
            freqHz[0],
            freqHz[^1],
            freq,
            mag,
            (float[])mag.Clone(),
            phase,
            coherence,
            groupDelay,
            phaseDelay,
            oneDb,
            threeDb,
            peak.LevelDb,
            peak.FreqHz,
            referenceDb,
            referenceMode,
            fellBackToPeak);
    }
}

/// <summary>A stepped capture and its <see cref="SweepSuspect"/> bits -- 0 for one that could be trusted.</summary>
internal sealed record SteppedCapture(SpectrumSnapshot[] Snapshots, int Suspect);

/// <summary>Where a stepped point's tone should be, and whether a point with none is worth retaking.</summary>
internal readonly record struct ToneJudge(StreamChannel Channel, int Bin, bool Retake);

/// <summary>
/// The tone check across one pass of a stepped run: which input is judged, whether the next point's
/// missing tone is worth retaking, and whether the run stops.
///
/// <para><b>Retaken once, and not again while it stays missing</b> -- the distortion sweeps' latch
/// (<see cref="SweepPointTrust"/>) brought here: a stopband or an unplugged DUT reads the floor
/// however often it is asked, so a point is retaken only when the one before it had a tone.</para>
///
/// <para><b>Stops once <see cref="SteppedCaptureSupport.TonelessPointsBeforeStop"/> points have had
/// none and they outnumber the points that had one</b>, and only where <paramref name="stopsTheRun"/>.
/// Not "the first three", which is what it was written as: an unplugged input still carries hum, and
/// a test frequency on a mains harmonic -- 100 Hz on a 50 Hz bench, the first point of the impedance
/// screen's default grid -- reads that hum as the tone. One such point kept an unplugged run going
/// to the end. Only the kinds whose judged input is never a filter's output stop: crosstalk's driven
/// channel, the output impedance's loaded output and the impedance fixture's reference side. Not the
/// stepped sine response: there the judged input is the DUT's own output, and a high-pass whose
/// sweep starts in its stopband reads the floor at its first points as legitimately as an unplugged
/// one does. That run names the points and goes on.</para>
/// </summary>
internal sealed class ToneWatch(StreamChannel channel, bool stopsTheRun)
{
    private readonly List<double> _tonelessHz = [];
    private bool _previousToneless;
    private int _pointsWithATone;

    public StreamChannel Channel => channel;

    /// <summary>The judge for a point at <paramref name="bin"/>.</summary>
    public ToneJudge At(int bin) => new(channel, bin, Retake: !_previousToneless);

    /// <summary>
    /// Records a point's outcome. Throws -- with the message the run fails on -- when this watch stops
    /// its run and most of its points have come back with no tone.
    /// </summary>
    public void Record(double freqHz, int suspect)
    {
        bool toneless = (suspect & SweepSuspect.NoTone) != 0;
        _previousToneless = toneless;
        if (!toneless)
        {
            _pointsWithATone++;
            return;
        }

        _tonelessHz.Add(freqHz);
        if (!stopsTheRun || _tonelessHz.Count < SteppedCaptureSupport.TonelessPointsBeforeStop || _tonelessHz.Count <= _pointsWithATone)
            return;

        int points = _tonelessHz.Count + _pointsWithATone;
        string where = string.Join(", ", _tonelessHz.Take(6).Select(f => f >= 1000.0 ? $"{f / 1000.0:0.##} kHz" : $"{f:0.#} Hz"));
        string which = _pointsWithATone == 0 ? $"the first {points} points" : $"{_tonelessHz.Count} of the first {points} points";
        throw new InvalidOperationException(
            $"No tone was found above the noise floor on the {(channel == StreamChannel.Right ? "right" : "left")} input at "
                + $"{which} ({where}). Is the DUT connected and switched on?");
    }
}
