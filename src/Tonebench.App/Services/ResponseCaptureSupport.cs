using System.Numerics;
using Microsoft.Extensions.Logging;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Services;

/// <summary>
/// The pure parts of a chirp measurement, shared by <see cref="FrequencyResponseRunner"/> and
/// <see cref="ImpulseResponseRunner"/>.
///
/// <para><b>What is here and what is deliberately not.</b> Everything in this file is a pure
/// function of its arguments: build the stimulus, build the reference spectrum it is divided by,
/// read a peak, turn a finished estimate into chart columns. Those genuinely must not diverge
/// between the two measurements — the impulse-response run stores its gated magnitude and phase in
/// the same <c>response_trace</c> rows, and the browser draws them with the same chart, so two
/// copies of the decimation and corner-finding would be two answers to one question.</para>
///
/// <para><b>The runners' control flow is not here, and that is on purpose.</b> Each runner keeps its
/// own <c>RunAsync</c>, its own phase sequence and — above all — its own <c>finally</c>. That block
/// silences the generator, restores autorange step-down, stops the acquisition it started and puts
/// the pipeline options back, in an order this project has documented at length; sharing it would
/// mean one measurement's edit could silence a different measurement's generator. Each also keeps
/// its own <c>BuildOptions</c>, which looks identical today and must be free to stop being so
/// without acquiring a boolean that reads as a mode switch.</para>
///
/// <para>The one exception is the order the input range is decided in
/// (<see cref="SettleOutputReferredAsync"/>, <see cref="NextContinuousRange"/>): an order rather
/// than a body, taking each runner's own probes as delegates. It is here because the frequency
/// response had it right and the impulse response and the impedance did not -- each copy of a rule
/// like that is one that can be left behind.</para>
/// </summary>
internal static class ResponseCaptureSupport
{
    /// <summary>Two input ranges this close are the same rung.</summary>
    public const double RangeEpsilonDb = 0.01;

    /// <summary>
    /// The input range and generator level for an output-referred run, in the order that gets
    /// both right on the first pass. Returns the settled generator level.
    ///
    /// <para><b>Predict, settle, measure, and settle again only if the measurement says so.</b>
    /// The range is predicted from the target and applied before the level probe, because a range
    /// left too sensitive clips the probe's own captures, the probe reads that as missing gain and
    /// drives the generator up -- measured, a 10.7 dB overshoot against a plain loopback. But the
    /// target names the DUT's level at the bandwidth reference, and a range predicted from it
    /// assumes the DUT's <i>peak</i> sits there too, which is true of a flat DUT and nothing else:
    /// so the range the run uses is measured afterwards from the widest rung, and where that lands
    /// wider than the prediction the probe's own captures were clipped and the level is settled
    /// again. Against the simulator's RIAA stage the prediction alone took four continuous passes
    /// to reach the right range and a SINGLE run never got there.</para>
    ///
    /// <para>Without the range (<paramref name="ownsInputRange"/> false: Manual ranging, or a
    /// device that ranges itself) only the level is settled.</para>
    /// </summary>
    public static async Task<double> SettleOutputReferredAsync(
        bool ownsInputRange,
        double predictedRangeDbv,
        double probeStartDbv,
        Func<double, CancellationToken, Task> applyRangeAsync,
        Func<double, CancellationToken, Task<double>> resolveLevelAsync,
        Func<double, CancellationToken, Task<double>> probeRangeAsync,
        ILogger logger,
        CancellationToken ct)
    {
        if (!ownsInputRange)
            return await resolveLevelAsync(probeStartDbv, ct).ConfigureAwait(false);

        await applyRangeAsync(predictedRangeDbv, ct).ConfigureAwait(false);
        double levelDbv = await resolveLevelAsync(probeStartDbv, ct).ConfigureAwait(false);
        double measuredRangeDbv = await probeRangeAsync(levelDbv, ct).ConfigureAwait(false);

        // A flat DUT never enters here, so it costs the common case nothing.
        if (measuredRangeDbv > predictedRangeDbv + RangeEpsilonDb)
        {
            logger.LogInformation(
                "The DUT's peak needs a {Measured:0.#} dBV input range where its level predicted {Predicted:0.#} dBV; "
                    + "settling the generator level again on the wider range",
                measuredRangeDbv, predictedRangeDbv);

            await applyRangeAsync(measuredRangeDbv, ct).ConfigureAwait(false);
            levelDbv = await resolveLevelAsync(levelDbv, ct).ConfigureAwait(false);
            measuredRangeDbv = await probeRangeAsync(levelDbv, ct).ConfigureAwait(false);
        }

        await applyRangeAsync(measuredRangeDbv, ct).ConfigureAwait(false);
        return levelDbv;
    }

    /// <summary>
    /// What a continuous run does with its input range between passes, from the peak the pass
    /// just saw. Null means "probe again from the widest rung"; otherwise the range to apply.
    ///
    /// <para><b>Downwards the peak is trusted, upwards it is not.</b> A level that fits inside the
    /// range is the signal's; a peak that wants a wider range may be the range's own clip level,
    /// and stepping from it walks up one rung per pass, where one short capture from the widest
    /// range lands on the answer directly. The probe reconfigures the generator, so the caller
    /// re-arms the next pass with the throwaway record a stimulus change needs.</para>
    /// </summary>
    public static double? NextContinuousRange(IReadOnlyList<double> rangesDbv, double currentRangeDbv, double peakDbv)
    {
        double wantedDbv = InputRangeSelector.For(rangesDbv, peakDbv);
        return wantedDbv > currentRangeDbv + RangeEpsilonDb ? null : wantedDbv;
    }

    /// <summary>
    /// Empties the window, waits for the next record and says whether audio was lost while it
    /// filled: a dropped RX chunk or assembled block, the two holes nothing flushes.
    ///
    /// <para>A chirp or periodic-noise record is analysed with a Rectangular window on the premise
    /// that it holds one whole period of the stimulus, so a splice does not degrade it gracefully --
    /// it spreads across the whole spectrum, and with one average the coherence trace cannot show
    /// it. The caller takes such a record again rather than letting it reach its estimator; see
    /// <see cref="BrokenRecordsWarning"/> for one that broke twice.</para>
    /// </summary>
    public static Task<bool> FlushAndCaptureAsync(DeviceSessionService session, SpectrumPipeline pipeline, Func<Task> waitForCapture) =>
        FlushAndCaptureAsync(session, pipeline, waitForCapture, aligner: null);

    /// <summary>
    /// <see cref="FlushAndCaptureAsync(DeviceSessionService, SpectrumPipeline, Func{Task})"/>, with
    /// the record armed at the chirp's wrap where <paramref name="aligner"/> is given -- a chirp on
    /// two clocks, see <see cref="ChirpRecordAligner"/>.
    /// </summary>
    public static async Task<bool> FlushAndCaptureAsync(
        DeviceSessionService session, SpectrumPipeline pipeline, Func<Task> waitForCapture, ChirpRecordAligner? aligner)
    {
        var before = (session.DroppedRxChunks, session.DroppedBlocks);

        // Buffers emptied, nothing discarded for the stimulus: it has not changed since the
        // throwaway record, so a non-zero discard would throw away good samples for nothing. The
        // aligner's own wait, up to one period, is for where the record starts, not for settling.
        if (aligner is null)
            pipeline.Flush(0);
        else
            aligner.Arm(pipeline);

        await waitForCapture().ConfigureAwait(false);

        return (session.DroppedRxChunks, session.DroppedBlocks) != before;
    }

    /// <summary>
    /// A probe's record: plays <paramref name="stimulus"/>, waits for the record that change armed,
    /// and takes it once more through <see cref="FlushAndCaptureAsync"/> if audio was lost while it
    /// filled.
    ///
    /// <para>A level or range probe reads one short record, and a splice in it is not noise: it is a
    /// wrong peak, or a wrong passband gain that the probe then corrects the generator by. The
    /// measured records have had this check since 2026-12-03; the probes that decide the level and
    /// the range they are measured at had not. One retake, as for a measured record -- the probe
    /// loop's own next pass, or the range's clip backstop, is what covers a second break.</para>
    /// </summary>
    public static async Task ConfigureAndCaptureProbeAsync(
        DeviceSessionService session, SpectrumPipeline pipeline, GeneratorConfig stimulus, Func<Task> waitForCapture, CancellationToken ct)
    {
        var before = (session.DroppedRxChunks, session.DroppedBlocks);

        await session.ConfigureGeneratorAsync(stimulus, ct).ConfigureAwait(false);
        await waitForCapture().ConfigureAwait(false);

        if ((session.DroppedRxChunks, session.DroppedBlocks) != before)
            await FlushAndCaptureAsync(session, pipeline, waitForCapture).ConfigureAwait(false);
    }

    /// <summary>
    /// The warning line for records that broke on their retake too and were used anyway -- "record 3
    /// of 8". Null for none. A curve stores no per-record flag, so this is where it is said.
    /// </summary>
    public static string? BrokenRecordsWarning(IReadOnlyList<int> records, int averageCount)
    {
        if (records.Count == 0)
            return null;

        string which = string.Join(", ", records);
        return records.Count == 1
            ? $"Record {which} of {averageCount} was captured across a break in the audio stream, and so was its retake; the curve includes it."
            : $"Records {which} of {averageCount} were captured across a break in the audio stream, and so were their retakes; the curve includes them.";
    }

    /// <summary>
    /// Two warning lines as one, either of which may be absent or blank. The one copy: the impedance
    /// runner and <see cref="StimulusFloor"/> each had their own until 2026-12-05.
    /// </summary>
    public static string? JoinWarnings(string? first, string? second)
    {
        if (string.IsNullOrWhiteSpace(first))
            return string.IsNullOrWhiteSpace(second) ? null : second;

        return string.IsNullOrWhiteSpace(second) ? first : $"{first} {second}";
    }

    /// <summary>
    /// Whether a progress frame should say the run's warning line changed since the last one it
    /// sent -- the client then reads it from the status, so a warning a continuous run raises is on
    /// screen while it runs rather than after STOP. Call under the runner's state lock.
    /// </summary>
    public sealed class WarningBroadcast
    {
        private string? _sent;

        /// <summary>True once per change, and the first time a non-null line appears.</summary>
        public bool Changed(string? current)
        {
            if (string.Equals(current, _sent, StringComparison.Ordinal))
                return false;

            _sent = current;
            return true;
        }

        /// <summary>A new run starts from nothing sent.</summary>
        public void Reset() => _sent = null;
    }

    /// <summary>What the level probe should do with one iteration's correction.</summary>
    public enum ProbeCorrection
    {
        /// <summary>In range. Keep probing at the corrected amplitude.</summary>
        Continue,

        /// <summary>
        /// The correction asks for more than the generator has, for the first time. Clamp to the
        /// ceiling and <b>measure again</b> before believing it.
        /// </summary>
        ConfirmCeiling,

        /// <summary>The ceiling has been asked for twice running. Accept it and stop.</summary>
        AcceptCeiling,

        /// <summary>The correction asks for less than the generator's floor — the DUT's gain is too high to measure this way.</summary>
        BelowFloor,
    }

    /// <summary>
    /// One step of the output-referred level probe: where to move the generator, and whether the
    /// answer can be trusted yet.
    ///
    /// <para><b>Why a demand for the ceiling has to be confirmed.</b> The probe models the DUT as
    /// <c>measured = amplitude + gain</c> and corrects by the shortfall, so a capture that reads as
    /// silence produces an enormous shortfall and asks for far more level than the generator has.
    /// Acting on that reading once used to end the probe: it clamped to the maximum and broke out,
    /// so a <i>single</i> bad record decided the drive level for the whole measurement and the run
    /// went ahead playing full output into the DUT. That is the same class of fault as the 10.7 dB
    /// overshoot this probe's ordering already exists to prevent, and worse — it is the generator's
    /// ceiling rather than a few dB.</para>
    ///
    /// <para>Requiring the ceiling twice running costs one extra probe capture (~85 ms) and settles
    /// it with a measurement rather than a heuristic: a DUT that really is that quiet asks again and
    /// is believed, while a spurious reading is corrected back down by the very next iteration. The
    /// confirmation capture does play full output for its own duration, which is the price — but
    /// against an entire measurement at full output, which is what happened before.</para>
    ///
    /// <para>Step <i>size</i> is deliberately not what this checks. The probe starts at −40 dBV and
    /// a legitimate first correction toward an 18 dBV target is 58 dB, so a large jump is normal and
    /// a size limit would reject good readings. What is never legitimate is asking for more than the
    /// hardware has.</para>
    ///
    /// <para>The floor is not confirmed the same way, and does not need to be: it aborts the run
    /// with a message rather than driving the DUT, so a spurious reading there fails safe.</para>
    /// </summary>
    /// <param name="ceilingAlreadyAsked">Whether the previous iteration already demanded the ceiling.</param>
    public static (double Amplitude, ProbeCorrection Outcome) CorrectProbeAmplitude(
        double amplitude, double shortfall, bool ceilingAlreadyAsked, double maxDbv, double minDbv)
    {
        double corrected = amplitude + shortfall;

        if (corrected > maxDbv)
            return (maxDbv, ceilingAlreadyAsked ? ProbeCorrection.AcceptCeiling : ProbeCorrection.ConfirmCeiling);

        if (corrected < minDbv)
            return (corrected, ProbeCorrection.BelowFloor);

        return (corrected, ProbeCorrection.Continue);
    }

    /// <summary>
    /// The highest time-domain peak either channel saw, in dBV, or NaN when neither reported one.
    ///
    /// <para>A peak, not an RMS and not a spectral bin: an input range has to accommodate the
    /// largest instantaneous sample, and a chirp's crest factor is nothing like a sine's.
    /// <see cref="SpectrumMeters.PeakDbv"/> is already RMS-referenced (<c>peak/√2</c>), which is the
    /// convention <see cref="InputRangeSelector"/> and the device's own ranger both expect — see
    /// that type's remarks on why the reference app's raw-peak convention is not used here.</para>
    /// </summary>
    public static double PeakDbv(SpectrumSnapshot[] snapshots)
    {
        // The analyzer's peak, with any external input gain put back -- this only ever feeds
        // InputRangeSelector, whose ladder is in the analyzer's dBV. See SweepCaptureSupport.MeasuredPeakDbv.
        double peak = double.NaN;
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Meters is not { } meters)
                continue;

            peak = double.IsNaN(peak) ? meters.AnalyzerPeakDbv : Math.Max(peak, meters.AnalyzerPeakDbv);
        }

        return peak;
    }

    /// <summary>
    /// Places the chirp's wrap from the record just captured -- the throwaway, typically -- without
    /// judging it. Does nothing without an aligner or without both channels' spectra.
    /// </summary>
    public static void LocateChirpWrap(ChirpRecordAligner? aligner, SpectrumPipeline pipeline, Complex[] reference, int fftSize)
    {
        if (aligner is null || pipeline.RetainedRecordStartFrame is not { } start)
            return;

        int expected = (fftSize / 2) + 1;
        Complex[]? left = null, right = null;
        foreach (var snapshot in pipeline.LatestSnapshots())
        {
            if (snapshot.Complex is null || snapshot.Complex.Length != expected)
                continue;
            if (snapshot.Channel == StreamChannel.Left)
                left = snapshot.Complex;
            else if (snapshot.Channel == StreamChannel.Right)
                right = snapshot.Complex;
        }

        if (left is not null && right is not null)
            aligner.Observe(start, reference, left, right);
    }

    /// <summary>
    /// Whether the record just captured may be used: always without an aligner, and with one when it
    /// started at the chirp's wrap. False means "take it again, placed from this one" and is answered
    /// once per record; a record that misses twice is used, and said so in the log.
    /// </summary>
    public static bool RecordStartsAtChirpWrap(
        ChirpRecordAligner? aligner, SpectrumPipeline pipeline, Complex[] reference,
        Complex[] leftSpectrum, Complex[] rightSpectrum, int recordNumber, ref bool retaken, ILogger logger)
    {
        if (aligner is null)
            return true;

        bool aligned = pipeline.RetainedRecordStartFrame is { } start
            && aligner.Observe(start, reference, leftSpectrum, rightSpectrum);

        if (aligned)
        {
            retaken = false;
            return true;
        }

        if (!retaken)
        {
            retaken = true;
            logger.LogDebug("Record {Record} did not start at the chirp's wrap - taking it again, started there", recordNumber);
            return false;
        }

        retaken = false;
        logger.LogWarning(
            "Record {Record} could not be started at the chirp's wrap on its retake either; it is used, and on two clocks it may carry a narrow dip at the frequency the chirp had where it started",
            recordNumber);
        return true;
    }

    /// <summary>
    /// Both channels' complex spectra from one capture.
    ///
    /// <para>They must come from the same tick, which <see cref="SpectrumPipeline"/> guarantees by
    /// snapshotting every channel under one lock — the gain trace is a ratio between them, so a
    /// left record taken even one block before the right would report that offset as DUT phase.</para>
    /// </summary>
    public static (Complex[] Left, Complex[] Right) RequireBothChannels(
        SpectrumSnapshot[] snapshots, int fftSize, string measurementName)
    {
        int expected = (fftSize / 2) + 1;

        Complex[]? left = null;
        Complex[]? right = null;

        foreach (var snapshot in snapshots)
        {
            if (snapshot.Complex is null || snapshot.Complex.Length != expected)
                continue;

            if (snapshot.Channel == StreamChannel.Left)
                left = snapshot.Complex;
            else if (snapshot.Channel == StreamChannel.Right)
                right = snapshot.Complex;
        }

        if (left is null || right is null)
        {
            throw new InvalidOperationException(
                $"A {measurementName} capture needs both channels' spectra. The pipeline returned "
                    + $"{(left is null ? "no left" : "left")} and {(right is null ? "no right" : "right")}.");
        }

        return (left, right);
    }

    /// <summary>
    /// One channel's averaged level at one bin, in dBV, or NaN when that channel produced no
    /// spectrum. <c>Dbv</c> is the amplitude spectrum in the peak/root-two convention every dBV in
    /// this app uses, so for a tone that is coherent in the record the centre bin carries the whole
    /// amplitude and reading it is exact rather than approximate.
    /// </summary>
    public static double LevelAt(SpectrumSnapshot[] snapshots, StreamChannel channel, int bin)
    {
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Channel != channel)
                continue;

            return bin >= 0 && bin < snapshot.Dbv.Length ? snapshot.Dbv[bin] : double.NaN;
        }

        return double.NaN;
    }

    /// <summary>
    /// One channel's raw complex coefficient at one bin, or null when the spectrum was not retained
    /// (<see cref="SpectrumPipelineOptions.RetainComplexSpectrum"/>).
    ///
    /// <para>The last record's rather than an average: the pipeline's averager works on magnitudes
    /// and would discard the phase entirely. Both channels of one call come from the same tick, which
    /// <see cref="SpectrumPipeline"/> guarantees by snapshotting every channel under one lock, so a
    /// ratio between them is a real relationship and the analysis window cancels.</para>
    /// </summary>
    public static Complex? ComplexAt(SpectrumSnapshot[] snapshots, StreamChannel channel, int bin)
    {
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Channel != channel || snapshot.Complex is not { } complex)
                continue;

            return bin >= 0 && bin < complex.Length ? complex[bin] : null;
        }

        return null;
    }

    /// <summary>
    /// How long one record may take: the time to refill the window after the flush, plus the
    /// in-flight audio the flush discards and the settle time the session discards after it
    /// (<see cref="DeviceSessionService.CaptureDelayMs"/>), times three for slack. Loose on purpose —
    /// this exists to notice a wedged device, not to police timing.
    /// </summary>
        /// <param name="streamSettleMs">
    /// Samples the device will withhold at the start of this acquisition while its hardware
    /// settles (DeviceSessionService.StreamSettleMs). Added to the budget rather than ignored:
    /// those frames are genuinely not coming, and at 8192 points with one average the budget is
    /// 3.3 s against a 3 s settle, so leaving it out turns a settling card into a TimeoutException.
    /// </param>
    public static TimeSpan CaptureTimeout(double sampleRateHz, int fftSize, double captureDelayMs, double streamSettleMs = 0.0)
    {
        const double StimulusLatencySeconds = 0.1;

        double recordSeconds = fftSize / sampleRateHz;
        return TimeSpan.FromSeconds(((recordSeconds + StimulusLatencySeconds + (captureDelayMs / 1000.0)) * 3.0) + 2.0 + (streamSettleMs / 1000.0));
    }

    /// <summary>
    /// The stimulus on both channels. Both, always: with the right input as the reference it needs
    /// the same stimulus fed straight back to it, and without it the right channel is a trace of its
    /// own.
    /// </summary>
    public static GeneratorConfig BuildGenerator(
        FrequencyResponseRequest request, double amplitudeDbv, int? repeatFrames = null)
    {
        // **The period is converted to the generator's own frames here, and nowhere else.** Every
        // caller passes the size it will *analyse* at -- the run's, or a probe's own shorter one --
        // and on a bench whose halves run at one rate that is what the generator gets, unchanged. On
        // a split it is scaled by the rate ratio, which is the same number of seconds: the sweep and
        // both noise sequences express themselves as a function of seconds into the period and
        // derive that period from their own frame count and their own rate.
        int period = request.GeneratorFramesFor(repeatFrames ?? request.FftSize);

        return request.UsesNoise
            ? BuildNoiseGenerator(amplitudeDbv, period, request.NoiseCutoffHz, request.NoiseShape)
            : BuildChirpGenerator(amplitudeDbv, request.ChirpStartHz, request.ChirpEndHz, period);
    }

    /// <summary>
    /// The same chirp stated in its own terms rather than a frequency-response request's, so the
    /// impedance measurement can build the identical stimulus without borrowing that request type.
    /// </summary>
    public static GeneratorConfig BuildChirpGenerator(
        double amplitudeDbv, double startFreqHz, double endFreqHz, int repeatFrames)
    {
        var chirp = new EchoChirpSettings
        {
            AmplitudeDbv = amplitudeDbv,
            StartFrequencyHz = startFreqHz,
            EndFrequencyHz = endFreqHz,
            Smoothing = SmoothingOctaves.None,

            // The whole measurement rests on this matching the analysis size exactly.
            RepeatFrames = repeatFrames,
        };

        var channel = new ChannelGeneratorConfig(Enabled: true, Tones: [])
        {
            Kind = GeneratorKind.EchoChirp,
            Chirp = chirp,
        };

        // Bin snapping is for tones; a chirp has no single frequency to snap and the period is what
        // makes it coherent instead.
        return new GeneratorConfig(channel, channel) { SnapToBin = false };
    }

    /// <summary>
    /// Periodic pink noise at a broadband RMS, on both channels — the impedance measurement's third
    /// stimulus, and ARTA's "PN Pink".
    ///
    /// <para><b>One whole period per record</b>, which is the chirp's arrangement applied to a noise:
    /// <paramref name="periodFrames"/> is the analysis length, so every record is excited by the same
    /// deterministic amplitude at every bin and the analysis window is <b>Rectangular</b> — see
    /// <c>ImpedanceRunner.BuildOptions</c>. It used to be a continuous random stream, on the
    /// reasoning that a measurement against a <i>measured</i> reference channel only needs energy in
    /// every bin and not a whole period of anything. True, and not enough: a random stream's bins are
    /// Rayleigh distributed about their mean, so one in ten lands 8.8 dB down in any given record and
    /// one in a hundred 19 dB down, and on a divider — where the DUT channel sits 40 dB below the
    /// reference — those are the bins that read wrong. Measured on a real fixture 2026-10-21, the
    /// bins that lost coherence were the ones carrying external interference, and the curve spiked
    /// wherever a momentarily weak stimulus bin met one.</para>
    /// </summary>
    /// <param name="periodFrames">The analysis record length, so the record holds exactly one period.</param>
    /// <param name="cutoffHz">Where the sequence stops being pink: flat below, −3 dB per octave above.</param>
    public static GeneratorConfig BuildPinkNoiseGenerator(double levelDbv, int periodFrames, double cutoffHz) =>
        BuildNoiseGenerator(levelDbv, periodFrames, cutoffHz, PeriodicNoiseShape.Pink);

    /// <summary>
    /// The same sequence at any of its shapes — ARTA's PN list. See
    /// <see cref="BuildPinkNoiseGenerator"/> for why it is periodic over the record, which is the
    /// half that matters and is true of every shape alike.
    /// </summary>
    public static GeneratorConfig BuildNoiseGenerator(
        double levelDbv, int periodFrames, double cutoffHz, PeriodicNoiseShape shape)
    {
        var channel = new ChannelGeneratorConfig(Enabled: true, Tones: [])
        {
            Kind = GeneratorKind.PinkNoise,
            Noise = new WhiteNoiseSettings
            {
                LevelDbv = levelDbv,
                PeriodFrames = periodFrames,
                CutoffHz = cutoffHz,
                Shape = shape,
            },
        };

        // Nothing to snap: bin snapping moves a tone onto a coherent bin, and noise has no tone.
        return new GeneratorConfig(channel, channel) { SnapToBin = false };
    }

    /// <summary>
    /// The stimulus spectrum the response is divided by: one period of whatever the DAC is playing,
    /// transformed the same way the capture is.
    ///
    /// <para>Every stimulus here is a pure function of the frame index with a period of exactly one
    /// record, which is what makes this possible at all — the sweep comes from
    /// <see cref="ExponentialChirp"/> and the noises from <see cref="PeriodicNoise"/>, and in both
    /// cases <c>Tonebench.Device</c> builds the played audio from the same code. A drift between the
    /// two would be reported as DUT response and nothing would complain, which is why
    /// <c>ChirpFormulaAgreementTests</c> pins the sweep sample for sample and why the noise is read
    /// from <see cref="PeriodicNoise"/> here rather than rebuilt.</para>
    ///
    /// <para>Note the two amplitude conventions, which are the generator's own: the sweep's level is
    /// a <i>peak</i> and a noise's is a broadband <i>RMS</i>. Both arrive here as the dBV figure the
    /// generator was configured with, so the reference carries the same scale as the stimulus either
    /// way — and the level probe measures the DUT rather than trusting either number.</para>
    /// </summary>
    public static Complex[] BuildReferenceSpectrum(
        IFftBackend fft, FrequencyResponseRequest request, double amplitudeDbv, int? fftSize = null)
    {
        int size = fftSize ?? request.FftSize;

        // **Built at the rate it is played at, then expressed on the analysis grid.** The two
        // periods are the same number of seconds, so the bin widths are identical --
        // fsOut/sizeOut == fsIn/size -- and bin k is bin k: this is a zero-pad (or, for a faster
        // generator, a truncation), never a resample. That is item 6 of the split plan, which
        // measured the reconstruction a quarter-rate DAC hands a full-rate ADC as 87 dB below the
        // signal, the residue being the sweep's own energy above the generator's Nyquist.
        int playedSize = request.GeneratorFramesFor(size);

        var period = new double[playedSize];
        if (request.UsesNoise)
        {
            var noise = PeriodicNoise.For(playedSize, request.GeneratorRateHz, request.NoiseCutoffHz, request.NoiseShape);
            double rms = Math.Pow(10.0, amplitudeDbv / 20.0);
            for (int i = 0; i < playedSize; i++)
                period[i] = rms * noise.Sample(i);
        }
        else
        {
            ExponentialChirp.Fill(
                period,
                request.ChirpStartHz,
                request.ChirpEndHz,
                request.GeneratorRateHz,
                ExponentialChirp.PeakVoltsFromDbv(amplitudeDbv));
        }

        var played = new Complex[(playedSize / 2) + 1];
        fft.Forward(period, played);

        if (playedSize == size)
            return played;

        // **The scale is not free, and getting it wrong is a level error rather than a shape one.**
        // An unscaled DFT bin sums its samples, so one period of a waveform sampled at two rates
        // differs by the sample count: a 1:4 ratio would read 12 dB out, and the output-referred
        // level probe would drive the DUT by that much. Bins above the generator's Nyquist stay
        // zero, which is what the estimator's regularisation already bounds for the chirp's
        // out-of-band decades.
        double scale = (double)size / playedSize;
        var spectrum = new Complex[(size / 2) + 1];
        int shared = Math.Min(spectrum.Length, played.Length);
        for (int bin = 0; bin < shared; bin++)
            spectrum[bin] = played[bin] * scale;

        return spectrum;
    }

    /// <summary>
    /// The DUT's gain, in dB, as the <b>median</b> of the deconvolved response across the analysed
    /// band.
    ///
    /// <para>Median rather than mean: a mean in dB is pulled down hard by any null, and a mean of
    /// magnitudes is pulled up by any resonance, so either would make the probe converge to a level
    /// that is wrong by the shape of the DUT's own response.</para>
    ///
    /// <para>This is the whole-band figure; the level probe reads <see cref="ProbeGainDb"/>, which
    /// takes the same median over the bandwidth reference band instead. Over the whole band the
    /// median is weighted by linear bins toward the top of the span, so for a shaped DUT it lands
    /// wherever the span happens to end — for a phono stage at a 96 kHz span, near 48 kHz, some
    /// 27 dB below 1 kHz — and "0 dBV out" then names a level no one can point to on the curve.</para>
    /// </summary>
    public static double MedianGainDb(
        ReadOnlySpan<Complex> reference,
        ReadOnlySpan<Complex> response,
        int fftSize,
        FrequencyResponseRequest request)
    {
        var gains = GainsPerBin(reference, response, fftSize, request);
        return Median(gains.Select(g => g.GainDb));
    }

    /// <summary>
    /// The gain the output-referred level probe corrects against: the DUT's level <b>at the
    /// bandwidth reference</b>, so that "0 dBV out" means 0 dBV where the corners are measured
    /// from — the passband by default, which is where every datasheet quotes a level, or the peak
    /// under <see cref="BandwidthReferenceMode.Peak"/>. Before this the probe took the median over
    /// the whole analysed band (<see cref="MedianGainDb"/>), and against the simulator's RIAA stage
    /// two runs with reference bands of 50-100 Hz and 5-10 kHz drove the DUT identically — both to
    /// the generator's 18 dBV ceiling, since the whole-band median sat 27 dB below 1 kHz.
    ///
    /// <para>The probe's record is short (a 16384-point chirp is 11.7 Hz per bin at 192 kHz), so a
    /// narrow reference band may hold only a handful of bins; a median of a few bins is still the
    /// right figure. A band with <b>no</b> bins inside the analysed range falls back to the
    /// whole-band median and says so through <paramref name="fellBackToWholeBand"/>, the same way
    /// the corner search falls back to the peak — rather than quoting a level against a band it
    /// never measured.</para>
    /// </summary>
    public static double ProbeGainDb(
        ReadOnlySpan<Complex> reference,
        ReadOnlySpan<Complex> response,
        int fftSize,
        FrequencyResponseRequest request,
        out bool fellBackToWholeBand)
    {
        fellBackToWholeBand = false;
        var gains = GainsPerBin(reference, response, fftSize, request);
        if (gains.Count == 0)
            return double.NaN;

        var spec = request.BandwidthReferenceSpec;
        if (spec.Mode == BandwidthReferenceMode.Peak)
            return gains.Max(g => g.GainDb);

        double binHz = request.SampleRateHz / fftSize;
        var inBand = gains.Where(g => g.Bin * binHz >= spec.LowHz && g.Bin * binHz <= spec.HighHz).Select(g => g.GainDb).ToList();
        if (inBand.Count > 0)
            return Median(inBand);

        fellBackToWholeBand = true;
        return Median(gains.Select(g => g.GainDb));
    }

    /// <summary>
    /// The deconvolved gain at every analysed bin the sweep put energy into — the one H1 estimate
    /// both probe figures are read from.
    /// </summary>
    private static List<(int Bin, double GainDb)> GainsPerBin(
        ReadOnlySpan<Complex> reference,
        ReadOnlySpan<Complex> response,
        int fftSize,
        FrequencyResponseRequest request)
    {
        var gains = new List<(int Bin, double GainDb)>();

        double binHz = request.SampleRateHz / fftSize;
        int firstBin = Math.Max(1, (int)Math.Ceiling(request.AnalysisLowHz / binHz));
        int lastBin = Math.Min(reference.Length - 1, (int)Math.Floor(request.AnalysisHighHz / binHz));
        if (lastBin <= firstBin)
            return gains;

        double maxPower = 0.0;
        for (int k = firstBin; k <= lastBin; k++)
            maxPower = Math.Max(maxPower, (reference[k] * Complex.Conjugate(reference[k])).Real);

        if (maxPower <= 0.0)
            return gains;

        double lambda = FrequencyResponseEstimator.RegularisationFraction * maxPower;

        gains.Capacity = lastBin - firstBin + 1;
        for (int k = firstBin; k <= lastBin; k++)
        {
            double xx = (reference[k] * Complex.Conjugate(reference[k])).Real;

            // Only where the sweep actually has energy. Elsewhere the ratio is noise over nothing,
            // and including it would drag the median toward the noise floor.
            if (xx < 1e-6 * maxPower)
                continue;

            gains.Add((k, FrequencyResponseEstimator.ToDb((response[k] * Complex.Conjugate(reference[k]) / (xx + lambda)).Magnitude)));
        }

        return gains;
    }

    /// <summary>
    /// The value at <paramref name="fraction"/> of the way up the sorted values, nearest-rank, or
    /// NaN for an empty set — <see cref="Median"/> with the rank chosen by the caller.
    /// </summary>
    private static double Percentile(IEnumerable<double> values, double fraction)
    {
        var sorted = values.ToList();
        if (sorted.Count == 0)
            return double.NaN;

        sorted.Sort();
        return sorted[Math.Clamp((int)(fraction * (sorted.Count - 1)), 0, sorted.Count - 1)];
    }

    private static double Median(IEnumerable<double> values)
    {
        var sorted = values.ToList();
        if (sorted.Count == 0)
            return double.NaN;

        sorted.Sort();
        return sorted[sorted.Count / 2];
    }

    /// <summary>
    /// How far under a usable reference a channel has to read before the run is warned about it.
    ///
    /// <para>Measured rather than chosen. <see cref="TransferFunctionSnr"/> recovers a known
    /// signal-to-noise ratio to within about three decibels and saturates near zero, so the figure
    /// has to sit clear of both ends: 20 dB is ten above where the estimate stops meaning anything
    /// and far below the 60 dB and better a real reference tap reads. What is on the other side of
    /// it is not a <i>marginal</i> reference but no reference — a 20 dB channel contributes a tenth
    /// of its own amplitude as noise to every ratio it is divided into, and the latency estimate
    /// and the gain trace are built on exactly that division.</para>
    /// </summary>
    public const double MinReferenceSnrDb = 20.0;

    /// <summary>
    /// Whether the reference input was carrying anything, on a run that said it had one.
    ///
    /// <para><b>The gap this closes.</b> <c>Right channel is reference</c> is ticked by default and
    /// nothing anywhere checked that the right input was fed. On a bench with one channel wired
    /// that produced a complete, plausible measurement built on dividing by noise — the gain trace,
    /// its phase, its group delay and the latency reading all of it — with nothing on screen saying
    /// so. Reported from the bench 2026-11-11, where it first surfaced as the clock-drift residual
    /// claiming a figure was stale that three independent measurements agreed on to 0.3 ppm.</para>
    ///
    /// <para><b>Why the test is phase roughness.</b> Coherence is identically 1 for a single record
    /// and one record is the default; level cannot be thresholded on a bench whose reference may be
    /// through a divider and whose DUT may have 60 dB of gain; and the deconvolution reproduces the
    /// captured spectrum bin for bin, so there is no residual to measure. A transfer function is
    /// smooth from bin to bin whatever shape it has and noise is not, which is the one difference
    /// that survives all three. <see cref="TransferFunctionSnr"/> carries the measurements.</para>
    ///
    /// <para><b>What it cannot catch</b>, stated here because the warning must not be read as more
    /// than it is: a reference input carrying a loud clean signal that is not the stimulus — an
    /// unrelated source, or heavy crosstalk from the other channel — passes this. It bounds the
    /// noise on that channel; it does not establish that the channel is fed from the generator.</para>
    /// </summary>
    public static ReferenceChannelReading? CheckReferenceChannel(
        FrequencyResponseRequest request, FrequencyResponseResult rightResult)
    {
        if (!request.RightChannelIsReference) return null;

        double binHz = request.BinHz;
        int binCount = rightResult.Magnitude.Length;
        if (binCount < 4 || binHz <= 0) return null;

        int firstBin = Math.Max(1, (int)Math.Ceiling(request.AnalysisLowHz / binHz));
        int lastBin = Math.Min(binCount - 1, (int)Math.Floor(request.AnalysisHighHz / binHz));
        if (lastBin - firstBin + 1 < TransferFunctionSnr.MinBins) return null;

        if (TransferFunctionSnr.FromPhaseRoughness(
                rightResult.PhaseDeg, MeasuredPhaseBins(rightResult.Magnitude, firstBin, lastBin),
                firstBin, lastBin)
            is not { } snrDb) return null;

        if (!double.IsFinite(snrDb)) return null;

        return new ReferenceChannelReading(snrDb, snrDb >= MinReferenceSnrDb);
    }

    /// <summary>
    /// Puts the reference check in the log, at Warning when it failed.
    ///
    /// <para>The wording the user reads is the client's (<c>measurements/referenceChannel.ts</c>),
    /// deliberately not duplicated here — but a log line is the half that survives the process, and
    /// a run whose gain trace was a division by noise has to be identifiable in a log sent in
    /// afterwards. That is exactly how this fault was reported, and it took a conversation to
    /// establish rather than one line.</para>
    /// </summary>
    public static void LogReferenceChannel(ILogger logger, ReferenceChannelReading? reading)
    {
        if (reading is null) return;

        if (reading.Usable)
        {
            logger.LogInformation(
                "Reference channel: carrying about {Snr:0} dB over its own noise", reading.SnrDb);
            return;
        }

        logger.LogWarning(
            "Reference channel: almost nothing is arriving on the right input ({Snr:0} dB, against " +
            "{Min:0} dB needed). The gain trace, its phase and group delay, and the latency reading " +
            "are a division by noise for this run",
            reading.SnrDb, MinReferenceSnrDb);
    }

    /// <summary>
    /// 1 where a bin's phase is a measurement and 0 where it was <i>held</i>.
    /// <see cref="FrequencyResponseEstimator.PhaseFloorRelative"/> holds the phase constant below
    /// the trace's own magnitude floor, and a constant has a second difference of exactly zero — so
    /// a stretch of held bins would read as a perfect channel, which is the one way this estimate
    /// can be made to lie. The floor is read from the estimator rather than restated, so the two
    /// cannot disagree about which bins were measured.
    /// </summary>
    private static double[] MeasuredPhaseBins(double[] magnitude, int firstBin, int lastBin)
    {
        double peak = 0.0;
        for (int k = 0; k < magnitude.Length; k++)
            peak = Math.Max(peak, magnitude[k]);

        double floor = peak * FrequencyResponseEstimator.PhaseFloorRelative;
        var weight = new double[magnitude.Length];

        for (int k = firstBin; k <= lastBin; k++)
        {
            if (double.IsFinite(magnitude[k]) && magnitude[k] > floor)
                weight[k] = 1.0;
        }

        return weight;
    }

    /// <summary>
    /// How much clock drift the finished estimates still carry, or null where the question cannot
    /// honestly be asked — see <see cref="DriftResidualReading"/> for why it is worth asking.
    ///
    /// <para><b>It reads the reference channel and nothing else, and that restriction is the whole
    /// design.</b> A run with the right input as the reference — the frequency-response panel's own
    /// default — feeds that input the stimulus rather than the DUT's output, so its response against
    /// the <i>synthetic</i> chirp holds the clock ramp and no DUT at all. Without a measured
    /// reference there is only the DUT's own channel, and <b>that is not good enough</b>: measured
    /// against synthetic phase curves, a bare one-pole low-pass at 2 kHz reads as <b>133 ppm</b> of
    /// drift and a 200 Hz pole as 51 ppm, against the 104 ppm this project's bench actually has. The
    /// reason is not numerical: over three decades <c>f</c> and <c>f·ln f</c> are similar enough that
    /// a saturating phase curve really is well described by a large ramp plus a large offsetting
    /// delay. So a reading off a DUT-bearing trace could not be told from a stale figure, and the
    /// honest answer is to make none. A realistic analyzer path — linear-phase converter filters, a
    /// gentle analog reconstruction pole, DC coupling — biases this by about <b>2.5 ppm</b>, which is
    /// what makes the reference case worth having.</para>
    ///
    /// <para><b>Never the gain trace</b>, which is the same rule the correction itself follows and
    /// for the same reason: L/R is two captured channels on one clock, so the ramp has already
    /// cancelled out of it and it carries no information about ε in either direction.</para>
    ///
    /// <para><b>The band is gated on flatness, not on a noise floor</b>, and
    /// <see cref="ResidualFlatnessDb"/>'s effect is measured rather than assumed. A path's phase
    /// curvature travels with its magnitude roll-off, so dropping the bins where the magnitude has
    /// left the band's own middle drops exactly the region that would contaminate the fit — on a
    /// 2 kHz pole that takes the reading from 133 ppm to 47, and on a 200 Hz pole from 51 to 5. It
    /// cannot rescue a <i>brickwall</i>, whose phase curves far below a magnitude that is still flat,
    /// which is the residual risk this method carries and the reason the 2.5 ppm above is a
    /// measurement rather than a bound. The gate also subsumes a noise floor: a bin the stimulus
    /// never reached is nowhere near the middle of the band.</para>
    ///
    /// <para><b>The weighting is uniform over what survives</b>, deliberately unlike
    /// <see cref="FractionalOctaveSmoother.SmoothUnwrappedPhaseDeg"/>'s magnitude weighting. What is
    /// being fitted is a shape <i>across</i> the band, so leverage should come from spanning it
    /// rather than from the loudest part of it. Weighting by 1/f, by 1/f² and by magnitude were each
    /// measured against the same phase curves, and every one of them was worse.</para>
    ///
    /// <para><b>UNVERIFIED, AND THE KNOWN HOLE IS THE REFERENCE CHANNEL ITSELF.</b> Reported from
    /// the bench 2026-11-11: a two-card run corrected by a figure measured an hour earlier read
    /// <b>+20.8 ppm</b> left over, which would say the stored figure was a fifth out — on a bench
    /// whose last three independent drift measurements agreed to 0.3 ppm. The cause was that the
    /// bench has <i>one</i> channel wired: <c>RightChannelIsReference</c> was ticked, as it is by
    /// default, while nothing was connected to the right input at all. So the reading was fitted to
    /// whatever leaks into a disconnected input, and it is worthless.</para>
    ///
    /// <para>Nothing here, and nothing anywhere else in this runner, checks that the reference
    /// input is actually being fed — which is a gap in the <i>measurement</i> before it is a gap in
    /// this reading, since a gain trace against a disconnected reference is equally meaningless and
    /// equally silent about it. <b>Until that guard exists this reading must not be believed on a
    /// bench whose right input may be unconnected</b>, and the first thing to settle is what a real
    /// fed reference reads: the figure to beat is a residual near zero on a freshly measured
    /// figure. The log line <c>Clock drift residual: …</c> carries the fitted band and the fit's
    /// own miss in degrees, which is what to read when that is next on the bench.</para>
    /// </summary>
    public static DriftResidualReading? EstimateDriftResidual(
        FrequencyResponseRequest request,
        FrequencyResponseResult leftResult,
        FrequencyResponseResult rightResult,
        ReferenceChannelReading? reference,
        ILogger? logger = null)
    {
        // Chirp only: the ramp lives on the sweep's own frequency-to-time map, and a periodic-noise
        // stimulus has none -- the same restriction the correction itself carries.
        if (request.Stimulus != ResponseStimulus.Chirp) return null;

        // The reference channel or nothing. See the remarks: a DUT in the path can manufacture more
        // fake drift than this bench has real drift.
        if (!request.RightChannelIsReference) return null;

        // And a reference channel that is actually carrying something. Without this the reading is
        // taken off whatever leaks into an unconnected input, which is how it first went wrong --
        // see CheckReferenceChannel.
        if (reference is not { Usable: true }) return null;

        if (ChirpTimeMap.For(request.SampleRateHz, request.FftSize, request.ChirpStartHz, request.ChirpEndHz)
            is not { } map) return null;

        double binHz = request.BinHz;
        int binCount = rightResult.Magnitude.Length;
        if (binCount < 4 || binHz <= 0) return null;

        int firstBin = Math.Max(1, (int)Math.Ceiling(request.AnalysisLowHz / binHz));
        int lastBin = Math.Min(binCount - 1, (int)Math.Floor(request.AnalysisHighHz / binHz));
        if (lastBin - firstBin + 1 < ChirpDriftResidual.MinBins) return null;

        var (weight, fitFrom, fitTo) = FlatBand(rightResult.Magnitude, firstBin, lastBin);
        if (weight is null) return null;

        if (ChirpDriftResidual.Fit(rightResult.PhaseDeg, weight, binHz, map, fitFrom, fitTo)
            is not { } fit) return null;

        // The NaN-truncates-the-whole-response trap: System.Text.Json refuses to write one part way
        // through serializing, and the client discards the entire status rather than one field. A
        // reading that cannot be reported is reported as absent.
        if (!double.IsFinite(fit.ResidualPpm) || !double.IsFinite(fit.SigmaPpm) || !double.IsFinite(fit.FitRmsDeg))
            return null;

        // **A fit that does not fit reports nothing.** The model is one drift ramp plus a bulk
        // delay plus a constant; where the phase is really that, the residual after fitting is a
        // fraction of a degree. Anything far above that means the phase is being shaped by
        // something this model cannot express, and the ppm that comes out is then a projection of
        // that something onto the ramp -- a confident number about a quantity it did not measure.
        //
        // Measured on a real two-card bench 2026-11-12 (MOTU M4 in, Topping D50 III out, WASAPI
        // exclusive, reference genuinely fed and reading 64-69 dB throughout). Every reading was
        // wrong and the misfit said so:
        //
        //   band top / Nyquist   0.53    0.80    0.89    0.93    0.94    0.95
        //   fit miss, deg rms    14.8    19.6    27.8    37.4    42.3    40-42
        //   residual, ppm        +34    -159    -239    -202    -179    -286/-693
        //
        // against a true residual of ~0 (the bench's own +83.18 ppm had just been applied). Three
        // *identical* runs at one span disagreed by 273 ppm. The relationship with the band's top
        // is the whole story: a converter's anti-alias and reconstruction filters are flat in
        // magnitude almost to their corner and then cliff, so FlatBand -- which reads the
        // magnitude -- keeps bins whose phase left the ramp long before. Raising the chirp's start
        // to 200 Hz changed nothing, so it is the top of the band and not the AC coupling.
        //
        // So this refusal is the honest floor, not a fix: it converts every one of those readings
        // into no reading. Making the detector *work* on such a bench needs the fitted band chosen
        // by where the phase is linear rather than by where the magnitude is flat, which is a
        // design change and not a threshold.
        //
        // Logged on the way out rather than silently dropped: a refusal is the most interesting
        // thing this estimator can say, and a log that goes quiet cannot be told from one where
        // the measurement never ran. At Debug, which is on by default (see DiagnosticLoggingSetting).
        if (fit.FitRmsDeg > ChirpDriftResidual.MaxFitRmsDeg)
        {
            logger?.LogDebug(
                "Clock drift residual not reported: the fit missed by {Rms:0.0} deg rms over " +
                "{Bins} bins from {From:0} to {To:0} Hz, past the {Max:0.0} deg this model is " +
                "worth anything at. It would have read {Residual:+0.00;-0.00;0.00} ppm.",
                fit.FitRmsDeg, fit.Bins, fitFrom * binHz, fitTo * binHz,
                ChirpDriftResidual.MaxFitRmsDeg, fit.ResidualPpm);
            return null;
        }

        double applied = request.ClockDrift is not null ? request.ClockDriftPpm : 0.0;
        if (!double.IsFinite(applied)) applied = 0.0;

        // The slip in samples is exactly |ppm| * 1e-6 * FftSize -- the sample rate cancels -- which
        // is why the record length is the only other figure the wording needs.
        return new DriftResidualReading(
            fit.ResidualPpm, applied, fit.SigmaPpm, fit.FitRmsDeg, fit.Bins,
            fitFrom * binHz, fitTo * binHz,
            Math.Abs(fit.ResidualPpm) * 1e-6 * request.FftSize,
            request.FftSize / request.SampleRateHz,
            reference.SnrDb);
    }

    /// <summary>
    /// How far from the band's strong part a bin's magnitude may sit and still be fitted. Loose
    /// enough that a healthy reference path keeps its whole band — the figure is not about accuracy
    /// of level, it is about staying out of a roll-off's phase.
    /// </summary>
    private const double ResidualFlatnessDb = 3.0;

    /// <summary>
    /// Which magnitude the gate is measured from. <b>Not the median</b>, which was the first attempt
    /// and is wrong in exactly the case the gate exists for: bins are uniform in frequency, so on a
    /// path that rolls off the median bin is part way <i>down the slope</i> and a window around it
    /// selects the slope rather than the passband — measured, a one-pole at 2.4 kHz kept 8 to
    /// 16 kHz, which is all roll-off and no flat band at all. The ninetieth percentile sits in the
    /// strong part of any response whose passband is most of a decade wide, and on a flat path it is
    /// indistinguishable from the median. Not the <i>maximum</i> either: one noisy bin would then
    /// decide the whole band.
    /// </summary>
    private const double ResidualFlatnessPercentile = 0.90;

    /// <summary>
    /// The flat part of the band: 1 where a bin is worth fitting and 0 where it is not, plus the
    /// first and last surviving bin. The weights are null when too few survive.
    /// </summary>
    private static (double[]? Weight, int First, int Last) FlatBand(
        double[] magnitude, int firstBin, int lastBin)
    {
        double strong = Percentile(
            Enumerable.Range(firstBin, lastBin - firstBin + 1).Select(k => magnitude[k]),
            ResidualFlatnessPercentile);
        if (!double.IsFinite(strong) || strong <= 0) return (null, 0, 0);

        double lo = strong * Math.Pow(10.0, -ResidualFlatnessDb / 20.0);
        double hi = strong * Math.Pow(10.0, ResidualFlatnessDb / 20.0);

        var weight = new double[magnitude.Length];
        int usable = 0, first = int.MaxValue, last = -1;

        for (int k = firstBin; k <= lastBin; k++)
        {
            double m = magnitude[k];
            if (!double.IsFinite(m) || m < lo || m > hi) continue;

            weight[k] = 1.0;
            usable++;
            first = Math.Min(first, k);
            last = k;
        }

        return usable >= ChirpDriftResidual.MinBins ? (weight, first, last) : (null, 0, 0);
    }

    /// <summary>
    /// Puts the reading in the log, which is the half of it that survives the process.
    ///
    /// <para>A figure that only ever reaches a panel cannot answer for a measurement sent in
    /// afterwards, and "the phase looks wrong" is exactly how a stale drift figure is reported. One
    /// line per pass, at Information: it names what the run corrected by, what is left, and the two
    /// figures that say how much the second one is worth.</para>
    /// </summary>
    public static void LogDriftResidual(ILogger logger, DriftResidualReading? reading)
    {
        if (reading is null) return;

        logger.LogInformation(
            "Clock drift residual: {Residual:+0.00;-0.00;0.00} ppm left after correcting " +
            "{Applied:+0.00;-0.00;0.00} ppm ({Slip:0.00} samples over a {Record:0.00} s record), " +
            "from {Bins} reference-channel bins over {From:0}-{To:0} Hz at {RefSnr:0} dB, fit " +
            "missed by {Rms:0.00} deg rms (+/-{Sigma:0.000} ppm)",
            reading.ResidualPpm, reading.AppliedPpm, reading.SlipSamples, reading.RecordSeconds,
            reading.Bins, reading.FromHz, reading.ToHz, reading.ReferenceSnrDb, reading.FitRmsDeg,
            reading.SigmaPpm);
    }

    /// <summary>
    /// Turns the accumulated estimates into the curves the chart draws. Order matters: smooth the
    /// linear magnitudes, convert to dB, then find corners on the full-resolution smoothed trace,
    /// and only then decimate for display.
    /// </summary>
    /// <remarks>
    /// Takes finished results rather than the estimators that produced them, and that is not a
    /// stylistic choice: <see cref="FrequencyResponseEstimator.Complete"/> gates its working
    /// spectrum <b>in place</b> and is therefore not idempotent, so a caller that also wants the
    /// numbers behind the curves must call it exactly once and pass the result around. Taking
    /// estimators here made it easy to call it a second time and gate twice.
    /// </remarks>
    public static List<FrequencyResponseTrace> BuildTraces(
        FrequencyResponseRequest request,
        double generatorAmpDbv,
        int displayColumns,
        FrequencyResponseResult leftResult,
        FrequencyResponseResult rightResult,
        FrequencyResponseResult? gainResult)
    {
        List<FrequencyResponseTrace> traces =
        [
            // A channel's own response is reported as the level it would produce, in dBV, if driven
            // by a sine at the generator's amplitude -- which is what makes the "FR (dBV)" view read
            // in the same units as the FFT screen rather than as a bare ratio.
            //
            // No delay is put back on either: against the synthesised chirp the rotation the
            // estimator removed was the record's arbitrary start point in the periodic stimulus,
            // not a delay, so these carry excess delay only.
            BuildTrace(request, displayColumns, FrequencyResponseTraceKind.Left, leftResult, generatorAmpDbv, addBackDelayS: 0.0),
            BuildTrace(request, displayColumns, FrequencyResponseTraceKind.Right, rightResult, generatorAmpDbv, addBackDelayS: 0.0),
        ];

        // With the right input as the reference, gain is the true L/R transfer function. Without it,
        // there is nothing to compare against but the stimulus, so gain is the left channel's own
        // response as a ratio -- the same curve as the dBV one, shifted by the drive level.
        //
        // Only the gain estimator's LatencySamples is a real delay -- both of its spectra come from
        // one capture, so the rotation cancels and what it removed is the DUT's -- and that is the
        // one case where the delay curves get it back and read as physical delay.
        double gainDelayS = gainResult is null ? 0.0 : gainResult.LatencySamples / request.SampleRateHz;
        traces.Add(BuildTrace(request, displayColumns, FrequencyResponseTraceKind.Gain, gainResult ?? leftResult, offsetDb: 0.0, gainDelayS));

        return traces;
    }

    /// <param name="addBackDelayS">
    /// Added to every group- and phase-delay sample inside the analysed band: the delay the
    /// estimator removed from <paramref name="result"/>'s phase, when — and only when — that
    /// removal was of a real delay rather than of the record's arbitrary rotation.
    /// </param>
    public static FrequencyResponseTrace BuildTrace(
        FrequencyResponseRequest request,
        int displayColumns,
        FrequencyResponseTraceKind kind,
        FrequencyResponseResult result,
        double offsetDb,
        double addBackDelayS)
    {
        double binHz = request.BinHz;
        int binCount = result.Magnitude.Length;

        // Corners are searched only where the stimulus actually put energy. Outside that the
        // estimate is a ratio of two near-zero numbers and would end every search on its first step
        // — and a smoothing band reaching past the top of it lifts the last columns toward that same
        // nothing, which is why this is computed before the smoothing rather than after.
        int firstBin = Math.Max(1, (int)Math.Ceiling(request.AnalysisLowHz / binHz));
        int lastBin = Math.Min(binCount - 1, (int)Math.Floor(request.AnalysisHighHz / binHz));
        if (lastBin <= firstBin)
            lastBin = Math.Min(binCount - 1, firstBin + 1);

        var band = new FractionalOctaveSmoother.Band(firstBin, lastBin);
        var smoothed = FractionalOctaveSmoother.Smooth(result.Magnitude, binHz, request.SmoothingDenominator, band);

        var traceDb = new double[binCount];
        for (int k = 0; k < binCount; k++)
            traceDb[k] = FrequencyResponseEstimator.ToDb(smoothed[k]) + offsetDb;

        var peak = BandwidthAnalyzer.FindPeak(traceDb, binHz, firstBin, lastBin);

        // One reference for both readings — see BandwidthAnalyzer.FindReference. The ±1 dB row is a
        // flatness figure and the −3 dB row a roll-off one, which is the whole reason they are not
        // the same search at two thresholds: against a passband reference a downward-only 1 dB
        // search walks straight up through an output transformer's leakage resonance without
        // stopping.
        var reference = BandwidthAnalyzer.FindReference(traceDb, binHz, request.BandwidthReferenceSpec, firstBin, lastBin);
        var oneDb = BandwidthAnalyzer.Find(traceDb, binHz, dropDb: 1.0, reference, symmetric: true, firstBin, lastBin);
        var threeDb = BandwidthAnalyzer.Find(traceDb, binHz, dropDb: 3.0, reference, symmetric: false, firstBin, lastBin);

        // Both delay curves at full resolution, before decimation, for the same reason the corners
        // are: a derivative of the column-sampled phase is aliased wherever columns are finer than
        // bins. The group delay's regression window is the smoothing setting's, clamped to the
        // analysed band; the phase delay's arbitrary whole turns (the unwrapper starts at DC and
        // walks through the sub-band junk) are anchored at the bandwidth reference *before* the
        // measured delay is put back -- anchoring after would be ambiguous by construction, since
        // a delayed DUT's physical phase runs through many turns in the passband.
        var groupDelayS = GroupDelay.FromUniformPhase(result.PhaseDeg, binHz, request.SmoothingDenominator, firstBin, lastBin);
        var phaseDelayS = GroupDelay.PhaseDelayUniform(result.PhaseDeg, binHz, firstBin, lastBin, anchorBin: reference.Index);

        // The phase column over the same bands the magnitude is smoothed over, weighted by magnitude
        // -- see FractionalOctaveSmoother.SmoothUnwrappedPhaseDeg, and note it is a weighted mean
        // rather than the vector mean the impedance chart's phase takes: this one is unwrapped, and
        // the turns it carries are what the anchor below and the client's restore-delay checkbox act
        // on. Both delay curves are read off the *unsmoothed* phase above, which is deliberate: the
        // group delay runs its own least-squares regression over this very window, and smoothing its
        // input first would apply that window twice.

        // The phase curve is anchored at the same bin, for the reason the phase delay is: the
        // unwrapper starts at bin 0 and walks the sub-band junk, so what it hands out carries an
        // arbitrary whole number of turns -- a constant that says nothing about the DUT and that
        // the ±180° axis cannot show. Measured on a real amplifier (QA403 1077527945, 1 W into
        // 8 Ohm, chirp from 2 Hz): a response flat to a decibel read −467° at 10 Hz and −562° at
        // 90 kHz, i.e. a curve with 95° of real shape in it, sitting a turn and a half off the
        // bottom of the plot with nothing drawn anywhere. Anchored, the same capture reads −107°
        // to −202° about an inverting amplifier's own −180°.
        //
        // Before the add-back, never after: the delay is restored on the client, and a DUT with a
        // real delay runs through many turns in its passband, which is exactly what anchoring must
        // not delete. Group delay is a derivative and so is immune either way.
        var smoothedPhaseDeg = FractionalOctaveSmoother.SmoothUnwrappedPhaseDeg(
            result.PhaseDeg, result.Magnitude, binHz, request.SmoothingDenominator, band);

        // Taken from the smoothed curve, because that is the curve the anchor has to land in
        // (-180, 180]; whole turns, so the two agree except within a degree of a turn boundary.
        double anchorTurnsDeg = GroupDelay.WholeTurnsDeg(smoothedPhaseDeg[reference.Index]);
        for (int k = firstBin; k <= lastBin; k++)
        {
            groupDelayS[k] += addBackDelayS;
            phaseDelayS[k] += addBackDelayS;
        }

        int columns = Math.Min(displayColumns, lastBin - firstBin + 1);
        var minMax = new MinMax[columns];
        var centerBins = new double[columns];
        SpectrumDecimator.DecimateLogWithCenters(traceDb.AsSpan(0, lastBin + 1), minMax, centerBins, firstBin);

        var freqHz = new float[columns];
        var magMin = new float[columns];
        var magMax = new float[columns];
        var phaseDeg = new float[columns];
        var coherence = new float[columns];
        var groupDelay = new float[columns];
        var phaseDelay = new float[columns];

        for (int c = 0; c < columns; c++)
        {
            freqHz[c] = (float)(centerBins[c] * binHz);
            magMin[c] = (float)minMax[c].Min;
            magMax[c] = (float)minMax[c].Max;

            // Phase, coherence and the delays are sampled at the column's centre rather than
            // min/max'd: the min/max rule exists so a single-bin spike survives decimation, and none
            // of these has spikes worth preserving -- a min/max band on an unwrapped phase would just
            // be the column's slope drawn as noise, and the group delay has already been integrated
            // over its window.
            int centre = Math.Clamp((int)Math.Round(centerBins[c]), 0, result.PhaseDeg.Length - 1);
            phaseDeg[c] = (float)(smoothedPhaseDeg[centre] - anchorTurnsDeg);
            coherence[c] = (float)result.Coherence[centre];
            groupDelay[c] = (float)groupDelayS[centre];
            phaseDelay[c] = (float)phaseDelayS[centre];
        }

        return new FrequencyResponseTrace(
            kind,
            firstBin * binHz,
            lastBin * binHz,
            freqHz,
            magMin,
            magMax,
            phaseDeg,
            coherence,
            groupDelay,
            phaseDelay,
            BandwidthReading.From(oneDb),
            BandwidthReading.From(threeDb),
            peak.LevelDb,
            peak.FreqHz,
            reference.LevelDb,
            reference.Mode,
            reference.FellBackToPeak);
    }
}
