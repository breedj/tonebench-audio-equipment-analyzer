using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// The point loop the three distortion sweeps share -- THD vs frequency, THD vs amplitude and IMD vs
/// amplitude -- one instance per run.
///
/// <para>It owns everything about a run that is not the stimulus or the reading: taking the
/// pipeline and the acquisition for the run and handing them back, the per-point input-range
/// prediction and its ratchet, the hand-over of autorange step-down, the trusted capture
/// (<see cref="SweepPointTrust"/>), the clip-backstop log, the per-range noise floor
/// (<see cref="RangeNoiseFloors"/>), the stop threshold (<see cref="StopThresholdTracker"/>), and the
/// teardown in its one safe order. A runner says what to play, how to judge a channel, and what point
/// a reading makes.</para>
///
/// <para>Why it exists: until 2026-12-04 <see cref="ImdSweepRunner"/> was a copy of the level half of
/// <see cref="ThdSweepRunner"/>, and every change to that flow had to be made twice -- which is how the
/// IMD runner's busy state came to miss a phase the THD one had. The THD runner's two axes already
/// shared one loop, so this is that loop, not a third.</para>
/// </summary>
internal sealed class SweepPointEngine
{
    /// <summary>How close two input ranges have to be to count as the same one -- a float guard, the rungs being 6 dB apart.</summary>
    private const double RangeEpsilonDb = 0.01;

    private readonly DeviceSessionService _session;
    private readonly SpectrumPipeline _pipeline;
    private readonly ILogger _logger;
    private readonly string _name;
    private readonly bool _ratchetRange;
    private readonly bool _measureNoiseFloor;
    private readonly Func<SweepPointTrust, int, double?, CancellationToken, Task<double[]>> _measureNoiseFloorAsync;
    private readonly Action _resumeSweeping;

    private SpectrumPipelineOptions? _savedOptions;
    private bool _startedAcquisition;
    private bool _stepDownSuppressed;

    // The predictor: the peak the last measured point came back at, and the generator level it was
    // measured at. Kept as a pair, because a peak paired with the wrong generator level is a
    // constant offset on every prediction the sweep then makes.
    private double _predictorPeakDbv = double.NegativeInfinity;
    private double _predictorGenDbv;

    // Never a more sensitive range than one already used -- see ApplyPredictedInputRangeAsync.
    private double _rangeRatchetDbv = double.NegativeInfinity;

    /// <param name="name">How the log names this run: "sweep" or "IMD sweep".</param>
    /// <param name="ratchetRange">
    /// Whether the predicted range only ever moves up -- right for an ascending level ladder, wrong
    /// for a frequency sweep, whose gain is not monotone. See <see cref="ApplyPredictedInputRangeAsync"/>.
    /// </param>
    /// <param name="measureNoiseFloorAsync">
    /// The runner's generator-off capture for the point with that index, through this run's trust
    /// check, silent at the output range it is handed (null: whatever silence derives); it sets its
    /// own phase.
    /// </param>
    /// <param name="resumeSweeping">Puts the runner back into its sweeping phase after a noise floor taken mid-run.</param>
    public SweepPointEngine(
        DeviceSessionService session,
        SpectrumPipeline pipeline,
        ILogger logger,
        string name,
        bool ratchetRange,
        bool measureNoiseFloor,
        Func<SweepPointTrust, int, double?, CancellationToken, Task<double[]>> measureNoiseFloorAsync,
        Action resumeSweeping)
    {
        _session = session;
        _pipeline = pipeline;
        _logger = logger;
        _name = name;
        _ratchetRange = ratchetRange;
        _measureNoiseFloor = measureNoiseFloor;
        _measureNoiseFloorAsync = measureNoiseFloorAsync;
        _resumeSweeping = resumeSweeping;

        Trust = new SweepPointTrust(session, pipeline, logger);

        // Manual range control means manual: with the Auto checkbox off the user has picked a range
        // deliberately, and a sweep quietly reprogramming it would be the same class of surprise
        // autoranging used to be before that checkbox existed.
        PredictionOwnsRange = session.RunnerOwnsInputRange;
    }

    /// <summary>
    /// The run's point checks. One per run: it carries the per-channel latch that keeps a channel
    /// with a standing fault from costing a retake on every point.
    /// </summary>
    public SweepPointTrust Trust { get; }

    /// <summary>The noise floor of each pair of input and output range the run has used.</summary>
    public RangeNoiseFloors Floors { get; } = new();

    /// <summary>Whether this run may program the input range at all -- false under manual ranging.</summary>
    public bool PredictionOwnsRange { get; }

    private StopThresholdTracker StopTracker { get; } = new();

    /// <summary>
    /// Takes the pipeline for the run and starts the acquisition if nothing else has. The options and
    /// the acquisition config are the runner's, so the rate it validated is the rate it names here.
    /// </summary>
    public async Task BeginAsync(SpectrumPipelineOptions options, AcquisitionConfig acquisition, CancellationToken ct)
    {
        _savedOptions = _pipeline.Options;
        _pipeline.Options = options;

        if (!_session.Acquiring)
        {
            await _session.StartAcquisitionAsync(acquisition, ct);
            _startedAcquisition = true;
        }
    }

    /// <summary>
    /// Hands autorange step-down to this run, so a programmed range stays programmed. Deferred until
    /// there is something to predict from, so a sweep with no probe still gets a freely-ranging first
    /// point to seed itself off instead of being pinned to whatever range the last measurement left.
    /// </summary>
    public void TakeOverRangingFromStepDown()
    {
        if (_stepDownSuppressed || !PredictionOwnsRange || _session.AutoRangeStepDownEnabled is not true)
            return;

        _session.SetAutoRangeStepDownEnabled(false);
        _stepDownSuppressed = true;
        _logger.LogInformation(
            "Input range is now predicted per point from the measured level; autorange step-down "
                + "suppressed for the rest of the sweep (step-up stays live as the clip backstop)");
    }

    /// <summary>
    /// Seeds the range predictor from a measurement taken before the first point -- the THD sweep's
    /// output-referred probe. A seed that measured nothing changes nothing.
    /// </summary>
    public void SeedPredictor(double peakDbv, double atGeneratorDbv)
    {
        _predictorGenDbv = atGeneratorDbv;
        if (double.IsNegativeInfinity(peakDbv))
            return;

        _predictorPeakDbv = peakDbv;
        TakeOverRangingFromStepDown();
    }

    /// <summary>
    /// The one noise floor taken before the first point, where the device can no longer walk the
    /// range down. A ranger with step-down live answers silence by stepping to its most sensitive
    /// rung, which is a floor no point then runs at, so there each range's floor is taken after the
    /// first point that lands on it instead -- see <see cref="MeasurePointAsync"/>.
    /// </summary>
    public async Task MeasureFloorBeforeTheSweepAsync(CancellationToken ct)
    {
        if (_measureNoiseFloor && !RangeNoiseFloors.RangeCanWalkDown(_session))
        {
            // Keyed to the output range the silence left in force, read after the capture: the
            // smallest rung under Auto, the user's under Manual. A point that plays on it reuses this
            // floor; one that plays louder gets its own after it -- see MeasurePointAsync.
            var floor = await _measureNoiseFloorAsync(Trust, 0, null, ct);
            Floors.Set(_session.InputRangeDbv, _session.OutputRangeDbv, floor);
        }
    }

    /// <summary>
    /// Measures one point: programs the range predicted for it, captures through the trust check,
    /// learns from what came back, and returns the capture with the noise floor of the range it was
    /// taken on (zeros where that floor cannot be measured yet -- never another range's).
    /// </summary>
    /// <param name="index">The point's index, from 0.</param>
    /// <param name="levelDbv">The generator level this point plays at -- what the predictor steps from.</param>
    /// <param name="captureOnce">The runner's own capture: configure the stimulus, wait, return the snapshots.</param>
    /// <param name="judge">How a channel's reading is judged; see <see cref="SweepPointTrust.CaptureAsync"/>.</param>
    /// <param name="description">How a log line names the point: its frequency or its level.</param>
    public async Task<PointCapture> MeasurePointAsync(
        int index,
        int total,
        double levelDbv,
        Func<CancellationToken, Task<SpectrumSnapshot[]>> captureOnce,
        int fftSize,
        int averages,
        double hopFraction,
        bool[] processed,
        Func<SpectrumSnapshot, ChannelReading> judge,
        string description,
        CancellationToken ct)
    {
        // Feed-forward ranging. What this point will measure is already known well enough to range
        // for: the previous point measured this DUT's output, and while it is linear a generator step
        // of x dB moves that output by x dB. Programming the range from that *here* puts the change
        // between points, where it rides along with the generator change's own flush and costs
        // nothing -- rather than leaving it to be discovered mid-record by the ranger, which costs a
        // ~110 ms hole and a re-captured point.
        //
        // Where linearity fails it fails safe: past clipping the real output is lower than predicted,
        // so the range is coarser than ideal -- a slightly higher floor, never a clipped record. The
        // opposite direction (a DUT louder than predicted -- a gain peak between two frequencies, an
        // amp going unstable) is what the ranger's step-up half is still there for.
        if (PredictionOwnsRange && !double.IsNegativeInfinity(_predictorPeakDbv))
            await ApplyPredictedInputRangeAsync(_predictorPeakDbv + (levelDbv - _predictorGenDbv), ct);

        // An autorange step during the capture is *handled*, not suspect: it announces itself in-band
        // on the first block after the step and the session answers with a flush, so the point
        // re-captures from scratch at the new range. It is logged because it costs a record of time
        // and moves the analyzer's own residual, which is worth being able to attribute afterwards.
        double inputRangeBefore = _session.InputRangeDbv;

        // Through the trust check rather than straight to the capture: a hole in the stream while the
        // record filled, a capture shorter than its own stimulus, or a reading of some other tone is
        // retaken once and then kept and flagged -- see SweepPointTrust.
        var captured = await Trust.CaptureAsync(
            captureOnce, fftSize, averages, hopFraction, processed, judge,
            $"point {index + 1}/{total} at {description}", ct);
        var snapshots = captured.Snapshots;

        // The predictor is the measured peak, not the fundamental: it is the same
        // peak-to-RMS-equivalent "Pk dBV" quantity Qa40xAutoRanger evaluates, so prediction and the
        // backstop that catches its mistakes agree on what "too hot" means.
        double pointPeakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
        if (!double.IsNegativeInfinity(pointPeakDbv))
        {
            _predictorPeakDbv = pointPeakDbv;
            _predictorGenDbv = levelDbv;
            TakeOverRangingFromStepDown();
        }

        double inputRangeAfter = _session.InputRangeDbv;
        if (Math.Abs(inputRangeAfter - inputRangeBefore) > RangeEpsilonDb)
        {
            _logger.LogInformation(
                "{Name} point {Index}/{Total} at {Description}: autoranging stepped the input range "
                    + "{FromDbv:0.#} -> {ToDbv:0.#} dBV during the capture, so the point was re-measured at "
                    + "the new range, and its noise floor is that range's",
                Capitalised(_name), index + 1, total, description, inputRangeBefore, inputRangeAfter);

            // With prediction running this is the backstop firing, i.e. the hardware saying the
            // prediction was low. The ratchet has to learn from it, or the next point predicts its
            // way straight back down onto a range this DUT has already overrun.
            if (_ratchetRange)
                _rangeRatchetDbv = Math.Max(_rangeRatchetDbv, inputRangeAfter);
        }

        // The floor of the range this point was captured on, measured now if this is the first point
        // on it -- after the capture rather than before, because only then is the range known (the
        // clip backstop included) and already in force, so the generator-off capture needs no range
        // write and no relay release. Absent (a gap in the noise trace) where it cannot be measured
        // yet, never another range's floor.
        //
        // The output range is part of the key, the DAC's noise reaching the input too, and the
        // capture holds the point's own rung: silence alone would drop to the smallest one, whose
        // floor is up to 12 dB lower than the 18 dBV rung's.
        double pointRangeDbv = _session.InputRangeDbv;
        double pointOutputRangeDbv = _session.OutputRangeDbv;
        if (_measureNoiseFloor && !Floors.Has(pointRangeDbv, pointOutputRangeDbv) && !RangeNoiseFloors.RangeCanWalkDown(_session)
            && snapshots.Any(s => s.Meters is not null))
        {
            _logger.LogInformation(
                "Measuring the noise floor of the {RangeDbv:0.#} dBV input range on the {OutputRangeDbv:0.#} dBV "
                    + "output range, first used by point {Index}/{Total}",
                pointRangeDbv, pointOutputRangeDbv, index + 1, total);
            Floors.Set(pointRangeDbv, pointOutputRangeDbv, await _measureNoiseFloorAsync(Trust, index, pointOutputRangeDbv, ct));
            _resumeSweeping();
        }

        return new PointCapture(captured, Floors.For(pointRangeDbv, pointOutputRangeDbv));
    }

    /// <summary>
    /// Feeds one point's channels to the stop threshold and says whether the sweep ends here, and on
    /// which point. A flagged point is kept apart: its figure may be the splice or the stale tone
    /// talking rather than the DUT, and one alone does not stop the sweep -- see
    /// <see cref="StopThresholdTracker"/>. Of the unflagged points over the threshold, the worst is
    /// the one named.
    /// </summary>
    /// <param name="armed">
    /// False below the stop threshold's floor (<see cref="ThdSweepRequest.StopFromLevel"/>): the point
    /// is not tested, and it ends a run of flagged points the way a clean point does.
    /// </param>
    public (StopDecision Decision, TPoint? StopPoint) ObserveStop<TPoint>(
        IEnumerable<TPoint> points, Func<TPoint, double> figure, Func<TPoint, int> suspect, double? threshold, bool armed = true)
        where TPoint : class
    {
        TPoint? overThreshold = null;
        TPoint? flaggedOverThreshold = null;

        if (armed && threshold is { } limit)
        {
            foreach (var point in points)
            {
                double value = figure(point);
                if (!double.IsFinite(value) || value <= limit)
                    continue;

                if (suspect(point) != SweepSuspect.None)
                    flaggedOverThreshold ??= point;
                else if (overThreshold is null || value > figure(overThreshold))
                    overThreshold = point;
            }
        }

        var decision = StopTracker.Observe(overThreshold is not null, flaggedOverThreshold is not null);
        return (decision, decision == StopDecision.Continue ? null : overThreshold ?? flaggedOverThreshold);
    }

    /// <summary>
    /// Silences the generator for <paramref name="restSeconds"/> before a point, so an amplifier and
    /// its load cool between levels -- a no-op at 0. Silence rather than a held tone is the point of
    /// it. Nothing else is touched: the next point's configure is a stimulus change like any other,
    /// so the stimulus latency and the capture delay are discarded after it as always; and the range
    /// cannot walk down meanwhile, step-down being this run's from the first point on.
    /// </summary>
    public async Task RestAsync(double restSeconds, Action enterResting, CancellationToken ct)
    {
        if (!(restSeconds > 0.0))
            return;

        enterResting();
        await _session.ConfigureGeneratorAsync(GeneratorConfig.Off, ct);
        await Task.Delay(TimeSpan.FromSeconds(restSeconds), ct);
        _resumeSweeping();
    }

    /// <summary>
    /// The highest generator level this bench can play -- the top output range, 18 dBV where the
    /// device names none -- less <see cref="GeneratorHeadroomDb"/>.
    /// </summary>
    public double MaxGeneratorDbv => (_session.MaxGeneratorDbv ?? 18.0) - GeneratorHeadroomDb;

    /// <summary>
    /// How far under the top output range this run's stimulus has to stay, in the ladder's own level:
    /// 0 for a tone or a pair, whose summed amplitudes are their peak; the DIM comb's 4.81 dB, the
    /// range being chosen from the tones' summed amplitudes with their phases unseen
    /// (<see cref="DimStimulus.AmplitudeSumFactor"/>).
    /// </summary>
    public double GeneratorHeadroomDb { get; init; }

    /// <summary>
    /// Solves the generator level an output-referred target needs, before the first point, and seeds
    /// both predictors from it: the range predictor with the probe's peak, and the per-point level
    /// loop (<see cref="MeasureAtOutputLevelAsync"/>) with the gain the probe measured. Returns the
    /// generator level it settled on.
    ///
    /// <para>The two halves sit in this order for the reason <see cref="FrequencyResponseRunner"/>'s
    /// do, and the ordering is load-bearing rather than tidy. An output-referred target <i>is</i> the
    /// level the input stage must accommodate, so the range can be predicted from it and applied
    /// before the first tone is voiced; without that the level probe fights its own clipping, reading
    /// a compressed tone as missing gain. But the prediction is only where the probe <em>starts</em>:
    /// the range the sweep runs on is <see cref="ProbeInputRangeAsync"/>'s, measured from the least
    /// sensitive range, because a prediction assumes the DUT's peak sits at its tone level and that
    /// is true of a flat DUT and of nothing else. A probe that measures wider than the prediction is
    /// saying the level probe's own captures were clipped, so the level is settled again on the range
    /// the DUT actually needs and ranged once more -- a flat DUT never enters that branch and pays
    /// nothing for it.</para>
    ///
    /// <para>Step-down is handed over before the first probe rather than after, because both probes
    /// program a range of their own and the ranger would walk straight back off it. Measured on a
    /// QA403 in loopback, 0 dBV target: with step-down live the level probe's climb from -40 dBV
    /// dragged the range 0 -> 6 -> 12 -> 18 while the prediction said 6.</para>
    ///
    /// <para>Moved here from <see cref="ThdSweepRunner"/> on 2026-12-04, when the level sweeps gained
    /// output-referred targets and the IMD sweep needed the same probe.</para>
    /// </summary>
    /// <param name="captureProbeAt">The runner's capture of its probe stimulus at a generator level.</param>
    /// <param name="readLevelDbv">The DUT's level in what came back, in the target's quantity's dBV; negative infinity when nothing did.</param>
    /// <param name="enterPhase">Sets and announces the runner's probing phase.</param>
    /// <param name="reportGenerator">Reports the generator level the probe has moved to.</param>
    public async Task<double> ResolveOutputLevelAsync(
        OutputLevelTarget target,
        Func<double, CancellationToken, Task<SpectrumSnapshot[]>> captureProbeAt,
        Func<SpectrumSnapshot[], double> readLevelDbv,
        Action<ThdSweepPhase> enterPhase,
        Action<double> reportGenerator,
        CancellationToken ct)
    {
        // The target is the DUT's level; the range ladder is the analyzer's, so an external input
        // gain is put back first. No single measured channel here, so the wider of the two decides.
        double predictedRangeDbv = InputRangeSelector.For(
            _session.Capabilities.InputRangesDbv, _session.ToAnalyzerDbv(target.TargetDbv));

        if (PredictionOwnsRange)
        {
            TakeOverRangingFromStepDown();
            await ApplyInputRangeAsync(predictedRangeDbv, ct);
        }

        var settled = await SettleOutputLevelAsync(target, ProbeStartDbv, captureProbeAt, readLevelDbv, enterPhase, reportGenerator, ct);
        SeedOutputGain(target, settled);

        // Manual range control means manual: neither the prediction nor the probe may reprogram it.
        if (!PredictionOwnsRange)
        {
            SeedPredictor(settled.PeakDbv, settled.PeakAtGenDbv);
            return settled.GenDbv;
        }

        var probe = await ProbeInputRangeAsync(settled.GenDbv, captureProbeAt, enterPhase, ct);

        // Nothing readable at the least sensitive range, so there is no measured peak to range from.
        // The prediction is then the honest answer -- it is the range the level the probe just
        // settled on was measured at -- and InputRangeSelector would otherwise read an infinitely
        // quiet peak as "the most sensitive rung will do".
        if (double.IsNegativeInfinity(probe.PeakDbv))
        {
            _logger.LogWarning(
                "The input-range probe measured no signal at the {WidestDbv:0.#} dBV range; keeping the {Predicted:0.#} dBV "
                    + "range predicted from the target level",
                _session.Capabilities.InputRangesDbv.Max(), predictedRangeDbv);

            await ApplyInputRangeAsync(predictedRangeDbv, ct);
            SeedPredictor(settled.PeakDbv, settled.PeakAtGenDbv);
            return settled.GenDbv;
        }

        if (probe.RangeDbv > predictedRangeDbv + RangeEpsilonDb)
        {
            _logger.LogInformation(
                "The DUT's peak needs a {Measured:0.#} dBV input range where its target level predicted {Predicted:0.#} dBV; "
                    + "settling the generator level again on the wider range",
                probe.RangeDbv, predictedRangeDbv);

            await ApplyInputRangeAsync(probe.RangeDbv, ct);
            settled = await SettleOutputLevelAsync(target, settled.GenDbv, captureProbeAt, readLevelDbv, enterPhase, reportGenerator, ct);
            SeedOutputGain(target, settled);
            probe = await ProbeInputRangeAsync(settled.GenDbv, captureProbeAt, enterPhase, ct);
        }

        await ApplyInputRangeAsync(probe.RangeDbv, ct);

        // The seed is the *probe's* peak, not the level probe's last one: it was measured on the
        // least sensitive range, so it is a property of the signal rather than of whatever range
        // happened to be in force, and the generator level it was measured at is known exactly
        // rather than being the level a loop that ran out of iterations returned.
        SeedPredictor(probe.PeakDbv, settled.GenDbv);
        return settled.GenDbv;
    }

    /// <summary>
    /// Measures one point of an output-referred level sweep: predicts the generator level from the
    /// gain the previous pass measured, captures, reads what the DUT came back at off that same
    /// capture, and corrects with the gain just measured when it is outside
    /// <see cref="LevelToleranceDb"/> -- at most <see cref="MaxLevelPasses"/> captures.
    ///
    /// <para>A closed loop on the measured output rather than a probe per point. Each pass is a full
    /// averaged capture through <see cref="MeasurePointAsync"/>, so the trust check, the range
    /// prediction and the per-range noise floor apply to every pass exactly as to a generator-referred
    /// point. While the DUT is linear the prediction lands and one pass is all a point costs; near
    /// clipping the gain compresses, the prediction undershoots and the correction does the work --
    /// which is the region the sweep exists for, and where a generator-referred ladder bunches its
    /// points.</para>
    ///
    /// <para><b>The tolerance only decides how evenly the points are spaced</b>: the x value a point
    /// is plotted at is the measured one anyway. 0.2 dB, against the probes' 0.5, because here a miss
    /// is a visibly uneven ladder rather than a slightly wrong drive.</para>
    ///
    /// <para><b>The stop is <see cref="OutputLevelReach"/>'s, unchanged</b>: judged only with the
    /// generator at its ceiling, where there are no corrections left. Short of 80 % of the target
    /// there, the point is not the level asked for and is not kept; within it, the point is kept and
    /// the sweep ends after it, since every higher target would be measured at the same ceiling --
    /// and the save refuses two points at one generator level.</para>
    /// </summary>
    public async Task<LevelledPoint> MeasureAtOutputLevelAsync(
        int index,
        int total,
        OutputLevelTarget target,
        Func<double, CancellationToken, Task<SpectrumSnapshot[]>> captureAt,
        Func<SpectrumSnapshot[], double> readLevelDbv,
        int fftSize,
        int averages,
        double hopFraction,
        bool[] processed,
        Func<SpectrumSnapshot, ChannelReading> judge,
        Action<double> reportGenerator,
        CancellationToken ct)
    {
        double maxGenDbv = MaxGeneratorDbv;
        string targetText = OutputLevelRange.Describe(target.TargetDbv, target.Unit, target.LoadOhms);

        // Unseeded only when nothing has measured this DUT yet, which ResolveOutputLevelAsync is
        // there to prevent; unity is then the least surprising guess and the loop corrects it.
        double genDbv = target.TargetDbv - (_outputGainDb ?? 0.0);
        genDbv = Math.Min(genDbv, maxGenDbv);
        if (genDbv < MinGeneratorDbv)
            throw new InvalidOperationException(FloorMessage(target));

        // The previous pass of this point, for the slope the next correction divides by.
        double? previousGenDbv = null;
        double previousMeasuredDbv = double.NaN;

        for (int pass = 0; ; pass++)
        {
            ct.ThrowIfCancellationRequested();
            reportGenerator(genDbv);

            double playedDbv = genDbv;
            var point = await MeasurePointAsync(
                index, total, playedDbv, token => captureAt(playedDbv, token),
                fftSize, averages, hopFraction, processed, judge,
                pass == 0 ? targetText : $"{targetText} (pass {pass + 1})", ct);

            double measuredDbv = readLevelDbv(point.Snapshots);
            if (!double.IsFinite(measuredDbv))
                return Kept(new LevelledPoint(point, playedDbv, measuredDbv, OutputLevelOutcome.NoReading, null));

            _outputGainDb = measuredDbv - playedDbv;
            double errorDb = target.TargetDbv - measuredDbv;

            if (Math.Abs(errorDb) <= LevelToleranceDb)
                return Kept(new LevelledPoint(point, playedDbv, measuredDbv, OutputLevelOutcome.Reached, null));

            // At the ceiling and still short: no corrections left, so the shortfall is a fact about
            // the DUT.
            if (playedDbv >= maxGenDbv - 1e-9 && errorDb > 0.0)
            {
                string got = OutputLevelRange.Describe(measuredDbv, target.Unit, target.LoadOhms);
                if (!OutputLevelReach.Reached(target.TargetDbv, measuredDbv, target.Unit))
                {
                    return new LevelledPoint(
                        point, playedDbv, measuredDbv, OutputLevelOutcome.Unreachable,
                        OutputLevelReach.Message(target.TargetDbv, measuredDbv, target.Unit, target.LoadOhms, maxGenDbv));
                }

                string reason = $"Stopped at {got}: the generator reached its {maxGenDbv:0.##} dBV ceiling short of the {targetText} asked for.";

                // The previous point was already played at the ceiling, so this one is a repeat of it
                // at a target it cannot reach either -- not a point of its own.
                if (_lastKeptGenDbv is { } previous && Math.Abs(previous - playedDbv) < 1e-9)
                    return new LevelledPoint(point, playedDbv, measuredDbv, OutputLevelOutcome.AtCeilingAgain, reason);

                return Kept(new LevelledPoint(point, playedDbv, measuredDbv, OutputLevelOutcome.AtCeiling, reason));
            }

            if (pass + 1 >= MaxLevelPasses)
            {
                _logger.LogInformation(
                    "Point {Index}/{Total}: the DUT came back at {Measured}, {ErrorDb:+0.00;-0.00} dB from the {Target} asked for, "
                        + "after {Passes} passes; keeping it, its x value being the level measured",
                    index + 1, total, OutputLevelRange.Describe(measuredDbv, target.Unit, target.LoadOhms), -errorDb, targetText, MaxLevelPasses);
                return Kept(new LevelledPoint(point, playedDbv, measuredDbv, OutputLevelOutcome.Settled, null));
            }

            // Corrected by the slope this point has shown, not by one dB per dB: past the knee a
            // generator step buys a fraction of itself at the output, and a gain-based correction
            // then spends every pass creeping up a slope it could have measured. The first
            // correction has no second reading to measure it from and assumes the DUT is linear.
            // A slope under the floor means the DUT is saturated, and the step then reaches the
            // ceiling, where the reach rule judges it.
            double slope = 1.0;
            if (previousGenDbv is { } previousGen && Math.Abs(playedDbv - previousGen) > 0.01)
            {
                double measuredSlope = (measuredDbv - previousMeasuredDbv) / (playedDbv - previousGen);
                slope = double.IsFinite(measuredSlope) ? Math.Clamp(measuredSlope, MinCorrectionSlope, MaxCorrectionSlope) : 1.0;
            }

            previousGenDbv = playedDbv;
            previousMeasuredDbv = measuredDbv;

            double nextDbv = playedDbv + (errorDb / slope);
            if (nextDbv < MinGeneratorDbv)
                throw new InvalidOperationException(FloorMessage(target));

            _logger.LogInformation(
                "Point {Index}/{Total}: the DUT came back {ErrorDb:+0.00;-0.00} dB from the {Target} asked for at {GenDbv:0.##} dBV generator; "
                    + "measuring again at {NextDbv:0.##} dBV",
                index + 1, total, -errorDb, targetText, playedDbv, Math.Min(nextDbv, maxGenDbv));

            genDbv = Math.Min(nextDbv, maxGenDbv);
        }
    }

    /// <summary>Where the level probe starts, and the level below which it gives up. Both from the previous app.</summary>
    public const double ProbeStartDbv = -40.0;

    /// <summary>
    /// Most passes the probe will make. Each is a full capture, so this is a real time cost -- but
    /// it exits as soon as it is within <see cref="ProbeToleranceDb"/>, and for a roughly-linear DUT
    /// that is the second pass.
    /// </summary>
    private const int MaxProbeIterations = 5;

    /// <summary>
    /// How close to the requested level the probe has to get before it stops.
    ///
    /// <para>Convergence with an early exit, rather than a fixed number of corrections, is what makes
    /// the result trustworthy: the loop used to apply its last correction and return without ever
    /// measuring the outcome, so one bad reading on the final pass -- a record that happened to span
    /// the stimulus change -- became the amplitude the whole sweep then ran at, with nothing to catch
    /// it. Now a bad reading only costs another pass.</para>
    /// </summary>
    private const double ProbeToleranceDb = 0.5;

    /// <summary>How close to its target a point of an output-referred level sweep has to land -- see <see cref="MeasureAtOutputLevelAsync"/>.</summary>
    public const double LevelToleranceDb = 0.2;

    /// <summary>Most captures a point of an output-referred level sweep takes -- the first plus two corrections.</summary>
    public const int MaxLevelPasses = 3;

    /// <summary>
    /// The bounds on the output-per-generator slope a correction divides by. The floor is where a
    /// DUT counts as saturated -- a tenth of a dB out per dB in -- so a shortfall there sends the
    /// generator to its ceiling rather than ten passes up the flat; the ceiling keeps a noisy pair of
    /// readings from reading as a DUT that expands and shrinking the step to nothing.
    /// </summary>
    private const double MinCorrectionSlope = 0.1;

    private const double MaxCorrectionSlope = 2.0;

    /// <summary>
    /// The lowest generator level a point of an output-referred level sweep will play: the generator
    /// mode's own lowest start, 1 mV. Below it the DUT has more gain than the target can measure, and
    /// the run says so with <see cref="OutputLevelReach.FloorMessage"/> rather than playing a level
    /// nobody could have typed.
    /// </summary>
    public static double MinGeneratorDbv => SweepCaptureSupport.VoltToDbv(ThdSweepRequest.MinAmplitudeVolt);

    // The gain the last pass of an output-referred point measured: the DUT's output less the
    // generator level it was played at. Null until something has measured it.
    private double? _outputGainDb;

    // The generator level the last kept output-referred point was played at.
    private double? _lastKeptGenDbv;

    private LevelledPoint Kept(LevelledPoint levelled)
    {
        _lastKeptGenDbv = levelled.GeneratorDbv;
        return levelled;
    }

    private static string FloorMessage(OutputLevelTarget target) =>
        OutputLevelReach.FloorMessage(
            target.TargetDbv, target.Unit, target.LoadOhms, MinGeneratorDbv, OutputLevelReach.SweepGeneratorModeLabel);

    /// <summary>
    /// Seeds the per-point level loop with the gain the probe measured, where it measured one at the
    /// level it settled on; otherwise with the gain the target implies, which is within the probe's
    /// tolerance of it.
    /// </summary>
    private void SeedOutputGain(OutputLevelTarget target, SettledLevel settled) =>
        _outputGainDb = settled.MeasuredDbv is { } measured
            ? measured - settled.GenDbv
            : target.TargetDbv - settled.GenDbv;

    /// <summary>
    /// Corrects the generator level toward the output-referred target, from
    /// <paramref name="startDbv"/>, and returns the level it settled on together with the peak that
    /// level was measured at.
    /// </summary>
    private async Task<SettledLevel> SettleOutputLevelAsync(
        OutputLevelTarget target,
        double startDbv,
        Func<double, CancellationToken, Task<SpectrumSnapshot[]>> captureProbeAt,
        Func<SpectrumSnapshot[], double> readLevelDbv,
        Action<ThdSweepPhase> enterPhase,
        Action<double> reportGenerator,
        CancellationToken ct)
    {
        enterPhase(ThdSweepPhase.DeterminingLevel);

        double wantedOutDbv = target.TargetDbv;
        double maxGenDbv = MaxGeneratorDbv;

        double genDbv = startDbv;

        // Tracked as a pair: the peak, and the generator level it was measured at. The loop can exit
        // having just applied an unmeasured correction, and a peak paired with the wrong generator
        // level is a constant offset on every prediction the sweep then makes. The reading likewise.
        double peakDbv = double.NegativeInfinity;
        double peakAtGenDbv = genDbv;
        double? measuredAtGenDbv = null;

        for (int i = 0; i < MaxProbeIterations; i++)
        {
            ct.ThrowIfCancellationRequested();

            var snapshots = await captureProbeAt(genDbv, ct);

            peakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
            peakAtGenDbv = genDbv;

            double measuredDbv = readLevelDbv(snapshots);
            if (double.IsNegativeInfinity(measuredDbv) || double.IsNaN(measuredDbv))
            {
                throw new InvalidOperationException(
                    "No signal came back from the DUT while determining the drive level -- check that it is connected and powered.");
            }

            measuredAtGenDbv = measuredDbv;
            double errorDb = wantedOutDbv - measuredDbv;

            // Measured at the level asked for: genDbv is right and has been verified, not just
            // calculated. Stop here rather than applying one more unmeasured correction.
            if (Math.Abs(errorDb) <= ProbeToleranceDb)
                break;

            // Already at the DAC's ceiling and still short -- another pass would only re-clamp. The
            // sweep stops here when what came back is not within 80 % of the level asked for: at
            // the ceiling there are no corrections left, so the shortfall is a fact about the DUT
            // and every point after it would be measured at something other than the level set.
            // See OutputLevelReach.
            if (genDbv >= maxGenDbv && errorDb > 0.0)
            {
                if (!OutputLevelReach.Reached(wantedOutDbv, measuredDbv, target.Unit))
                    throw new InvalidOperationException(OutputLevelReach.Message(wantedOutDbv, measuredDbv, target.Unit, target.LoadOhms, maxGenDbv));

                break;
            }

            genDbv += errorDb;

            if (genDbv <= ProbeStartDbv)
            {
                // Through the shared message: a hand-written string per probe is exactly how the
                // four copies of this drifted apart.
                throw new InvalidOperationException(OutputLevelReach.FloorMessage(
                    wantedOutDbv, target.Unit, target.LoadOhms, ProbeStartDbv,
                    OutputLevelReach.SweepGeneratorModeLabel));
            }

            genDbv = Math.Min(genDbv, maxGenDbv);
            measuredAtGenDbv = null;
            reportGenerator(genDbv);
        }

        return new SettledLevel(genDbv, peakDbv, peakAtGenDbv, measuredAtGenDbv);
    }

    /// <summary>
    /// Measures the input range this DUT's output needs, at a generator level already settled on,
    /// and returns it with the peak it was measured from.
    ///
    /// <para><b>Least sensitive range first</b>, which is the whole reason this exists rather than
    /// trusting the prediction: a probe that clips reads a peak that is a property of the range
    /// rather than of the signal, and would then choose that same range again and stay wrong -- one
    /// rung per pass, which is how the frequency-response runner's RIAA case took four passes to
    /// draw a curve. Starting at the top cannot clip, so one capture lands on the answer.</para>
    ///
    /// <para>Reuses the level probe's own capture rather than taking a short record of its own: a
    /// peak needs no resolution, but this way the capture is the same one more iteration of the probe
    /// loop would have cost and the ring buffers are not resized twice for it.</para>
    /// </summary>
    private async Task<(double RangeDbv, double PeakDbv)> ProbeInputRangeAsync(
        double generatorAmpDbv,
        Func<double, CancellationToken, Task<SpectrumSnapshot[]>> captureProbeAt,
        Action<ThdSweepPhase> enterPhase,
        CancellationToken ct)
    {
        var ranges = _session.Capabilities.InputRangesDbv;

        enterPhase(ThdSweepPhase.DeterminingRange);

        await ApplyInputRangeAsync(ranges.Max(), ct);

        var snapshots = await captureProbeAt(generatorAmpDbv, ct);

        double peakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
        double selected = double.IsNegativeInfinity(peakDbv) ? ranges.Max() : InputRangeSelector.For(ranges, peakDbv);

        _logger.LogInformation(
            "Input-range probe measured a peak of {PeakDbv:0.##} dBV at {GenDbv:0.##} dBV generator; input range {RangeDbv:0.#} dBV",
            peakDbv, generatorAmpDbv, selected);

        return (selected, peakDbv);
    }

    /// <summary>
    /// Programs <paramref name="rangeDbv"/> through <see cref="DeviceSessionService.SetInputRangeAsync"/>,
    /// so a mid-stream change is applied on the transfer pump rather than written to EP1 with EP2
    /// transfers in flight. A no-op when the range is already there, because a write that changes
    /// nothing still quiesces the pump and punches a ~110 ms hole in the stream.
    /// </summary>
    private async Task ApplyInputRangeAsync(double rangeDbv, CancellationToken ct)
    {
        if (Math.Abs(rangeDbv - _session.InputRangeDbv) <= RangeEpsilonDb)
            return;

        await _session.SetInputRangeAsync(rangeDbv, ct);
    }

    /// <summary>What the level probe settled on; <see cref="MeasuredDbv"/> is null unless it was measured at <see cref="GenDbv"/>.</summary>
    private readonly record struct SettledLevel(double GenDbv, double PeakDbv, double PeakAtGenDbv, double? MeasuredDbv);

    /// <summary>
    /// Hands everything back, in the one safe order: silence first (with
    /// <see cref="CancellationToken.None"/> -- this must run when cancelled, and a sweep that threw
    /// must not leave a tone playing into someone's amplifier), restore the ranger, stop what this
    /// run started, return the pipeline options. The caller announces the terminal phase after this,
    /// so "no longer running" means "and finished cleaning up".
    /// </summary>
    public async Task TearDownAsync()
    {
        try
        {
            await _session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not silence the generator after the {Name}", _name);
        }

        // Before the acquisition stops, and unconditionally: the suppression is scoped to this run,
        // and leaving it set would hand the live view a ranger that can only ever get less sensitive
        // -- indistinguishable from a stuck range, and only fixable by a restart.
        if (_stepDownSuppressed)
        {
            try
            {
                _session.SetAutoRangeStepDownEnabled(true);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not restore autorange step-down after the {Name}", _name);
            }
        }

        if (_startedAcquisition)
        {
            try
            {
                await _session.StopAcquisitionAsync();
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not stop the acquisition the {Name} started", _name);
            }
        }

        if (_savedOptions is not null)
            _pipeline.Options = _savedOptions;
    }

    /// <summary>
    /// Programs the range for a level this sweep has predicted rather than measured.
    ///
    /// <para>With <c>ratchetRange</c> the selection is monotone -- never a more sensitive range than
    /// one already used in this sweep, which is the previous WinForms app's
    /// <c>newAttenuation = Math.Max(predicted, newAttenuation)</c>. An ascending level ladder needs the
    /// range to move one way only, and pinning that removes the last source of hunting: without it a
    /// point that reads low (a compressing DUT, a mis-seeded predictor) drops the range, and the next
    /// point's step-up backstop puts it straight back, at the cost of a hole in the stream each
    /// way.</para>
    ///
    /// <para>Deliberately not applied on the frequency axis. Gain there is not monotone -- a
    /// transformer resonance or an HF peak is a bump in the middle of the sweep -- so a ratchet would
    /// hold every later point at the range one peak needed and give away sensitivity across the rest
    /// of the response.</para>
    /// </summary>
    private async Task ApplyPredictedInputRangeAsync(double predictedPeakDbv, CancellationToken ct)
    {
        var ranges = _session.Capabilities.InputRangesDbv;
        if (ranges.Count == 0)
            return;

        double selected = InputRangeSelector.For(ranges, predictedPeakDbv);

        if (_ratchetRange)
        {
            selected = Math.Max(selected, _rangeRatchetDbv);
            _rangeRatchetDbv = selected;
        }

        if (Math.Abs(selected - _session.InputRangeDbv) > RangeEpsilonDb)
        {
            _logger.LogDebug(
                "Predicted peak {PredictedDbv:0.##} dBV for the next point -- input range {FromDbv:0.#} -> {ToDbv:0.#} dBV",
                predictedPeakDbv, _session.InputRangeDbv, selected);

            await _session.SetInputRangeAsync(selected, ct);
        }
    }

    private static string Capitalised(string name) => name.Length == 0 ? name : char.ToUpperInvariant(name[0]) + name[1..];
}

/// <summary>One measured point: the trusted capture, and the noise floor of the input range it was taken on.</summary>
internal sealed record PointCapture(TrustedCapture Captured, double[] NoiseVrms)
{
    public SpectrumSnapshot[] Snapshots => Captured.Snapshots;
}
