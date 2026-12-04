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
    private readonly Func<SweepPointTrust, int, CancellationToken, Task<double[]>> _measureNoiseFloorAsync;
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
    /// check; it sets its own phase.
    /// </param>
    /// <param name="resumeSweeping">Puts the runner back into its sweeping phase after a noise floor taken mid-run.</param>
    public SweepPointEngine(
        DeviceSessionService session,
        SpectrumPipeline pipeline,
        ILogger logger,
        string name,
        bool ratchetRange,
        bool measureNoiseFloor,
        Func<SweepPointTrust, int, CancellationToken, Task<double[]>> measureNoiseFloorAsync,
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

    /// <summary>The noise floor of each input range the run has used.</summary>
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
            Floors.Set(_session.InputRangeDbv, await _measureNoiseFloorAsync(Trust, 0, ct));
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
        double pointRangeDbv = _session.InputRangeDbv;
        if (_measureNoiseFloor && !Floors.Has(pointRangeDbv) && !RangeNoiseFloors.RangeCanWalkDown(_session)
            && snapshots.Any(s => s.Meters is not null))
        {
            _logger.LogInformation(
                "Measuring the noise floor of the {RangeDbv:0.#} dBV input range, first used by point {Index}/{Total}",
                pointRangeDbv, index + 1, total);
            Floors.Set(pointRangeDbv, await _measureNoiseFloorAsync(Trust, index, ct));
            _resumeSweeping();
        }

        return new PointCapture(captured, Floors.For(pointRangeDbv));
    }

    /// <summary>
    /// Feeds one point's channels to the stop threshold and says whether the sweep ends here, and on
    /// which point. A flagged point is kept apart: its figure may be the splice or the stale tone
    /// talking rather than the DUT, and one alone does not stop the sweep -- see
    /// <see cref="StopThresholdTracker"/>. Of the unflagged points over the threshold, the worst is
    /// the one named.
    /// </summary>
    public (StopDecision Decision, TPoint? StopPoint) ObserveStop<TPoint>(
        IEnumerable<TPoint> points, Func<TPoint, double> figure, Func<TPoint, int> suspect, double? threshold)
        where TPoint : class
    {
        TPoint? overThreshold = null;
        TPoint? flaggedOverThreshold = null;

        if (threshold is { } limit)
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
