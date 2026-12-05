using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// What a stepped run's probes need to know about its request: the band they are clamped into, the
/// record length at a frequency, and the level to solve for. The stepped response, crosstalk and
/// output impedance requests all carry these fields under the same names.
/// </summary>
internal readonly record struct SteppedProbePlan(
    double StartFreqHz,
    double EndFreqHz,
    double MaxFrequencyHz,
    Func<double, int> FftSizeAt,
    bool SolvesGeneratorLevel,
    double LevelDbv,
    ThdSweepLevelUnit LevelUnit,
    double LoadOhms);

/// <summary>One stepped point as measured: the checked capture and the input range either side of it.</summary>
internal readonly record struct SteppedPointCapture(SteppedCapture Captured, double RangeBeforeDbv, double RangeAfterDbv)
{
    public SpectrumSnapshot[] Snapshots => Captured.Snapshots;

    public int Suspect => Captured.Suspect;

    /// <summary>Whether the clip backstop moved the range while the point was captured -- the point was re-measured on the new one.</summary>
    public bool RangeMoved => Math.Abs(RangeAfterDbv - RangeBeforeDbv) > SteppedCaptureSupport.RangeEpsilonDb;
}

/// <summary>
/// The loop the four stepped kinds share -- the stepped sine response, crosstalk, output impedance
/// and the stepped impedance -- one instance per run. The distortion sweeps' counterpart is
/// <see cref="SweepPointEngine"/>; this is its stepped sibling, for runs that read a tone's bin at each
/// point rather than a whole distortion analysis.
///
/// <para>It owns what the four loops had each copied: taking the pipeline and the acquisition for the
/// run and handing them back; the output-referred level probe and the input-range probe, with their
/// phases and their progress; the per-point range prediction and its ratchet; the hand-over of
/// autorange step-down; the checked capture of a point and the range either side of it; and the
/// teardown in its one safe order. A runner keeps what is its own: crosstalk's roles and per-pass
/// ratchet reset, the output impedance's held range and its pause, the impedance's per-record
/// cross-spectrum and calibration branch, the stepped response's previews and bandwidth reference.</para>
///
/// <para>Why it exists: until 2026-12-05 each of the four carried its own copy of this, and the
/// copies had already drifted -- the generator-ceiling, tone-check, warning and probe-cost changes of
/// that week each had to be made three or four times. The device sequence it drives is pinned
/// runner by runner by <c>SteppedDriveSequenceTests</c>, recorded before the move.</para>
/// </summary>
internal sealed class SteppedPointEngine
{
    private readonly DeviceSessionService _session;
    private readonly SpectrumPipeline _pipeline;
    private readonly ILogger _logger;
    private readonly string _runName;
    private readonly double _sampleRateHz;
    private readonly int _averageCount;
    private readonly Action<FrequencyResponsePhase> _setPhase;
    private readonly Action<int, int, FrequencyResponsePhase> _broadcast;
    private readonly Action<double> _setGeneratorAmpDbv;

    private SpectrumPipelineOptions? _savedOptions;
    private bool _startedAcquisition;
    private bool _stepDownSuppressed;

    // The predictor: the peak the last measured point came back at and the generator level it was
    // measured at, kept as a pair -- a peak paired with the wrong generator level is a constant offset
    // on every prediction the run then makes.
    private double _predictorPeakDbv = double.NegativeInfinity;
    private double _predictorGenDbv;

    // Never a more sensitive range than one already used in this pass -- see ProgramPredictedRangeAsync.
    private double _rangeRatchetDbv = double.NegativeInfinity;

    /// <param name="runName">How the teardown's log lines name the run: "stepped response", "crosstalk", ...</param>
    /// <param name="setPhase">The runner's own phase setter.</param>
    /// <param name="broadcast">The runner's progress frame: done, total, phase.</param>
    /// <param name="setGeneratorAmpDbv">The runner's generator-level readout, which a level probe moves as it goes.</param>
    public SteppedPointEngine(
        DeviceSessionService session,
        SpectrumPipeline pipeline,
        ILogger logger,
        string runName,
        double sampleRateHz,
        int averageCount,
        Action<FrequencyResponsePhase> setPhase,
        Action<int, int, FrequencyResponsePhase> broadcast,
        Action<double> setGeneratorAmpDbv)
    {
        _session = session;
        _pipeline = pipeline;
        _logger = logger;
        _runName = runName;
        _sampleRateHz = sampleRateHz;
        _averageCount = averageCount;
        _setPhase = setPhase;
        _broadcast = broadcast;
        _setGeneratorAmpDbv = setGeneratorAmpDbv;
    }

    /// <summary>
    /// Whether this run may program the input range at all -- false under manual ranging, where the
    /// user has picked a range deliberately and a run quietly reprogramming it would be a surprise.
    /// Read once, when the run begins.
    /// </summary>
    public bool OwnsInputRange { get; private set; }

    /// <summary>The predictor's last reading and the generator level it was taken at, for the run's closing log line.</summary>
    public (double PeakDbv, double AtGeneratorDbv) Predictor => (_predictorPeakDbv, _predictorGenDbv);

    /// <summary>Whether the predictor has measured anything yet.</summary>
    public bool HasPrediction => !double.IsNegativeInfinity(_predictorPeakDbv);

    /// <summary>
    /// Takes the pipeline for the run and starts a two-channel acquisition if nothing else has. The
    /// options are the runner's, built for its own record and window.
    /// </summary>
    public async Task BeginAsync(SpectrumPipelineOptions options, CancellationToken ct)
    {
        _savedOptions = _pipeline.Options;
        _pipeline.Options = options;

        if (!_session.Acquiring)
        {
            await _session.StartAcquisitionAsync(new AcquisitionConfig(_sampleRateHz, 2), ct);
            _startedAcquisition = true;
        }

        OwnsInputRange = _session.RunnerOwnsInputRange;
    }

    /// <summary>How long one capture of this run may take -- see <see cref="SteppedCaptureSupport.CaptureTimeout"/>.</summary>
    public TimeSpan CaptureTimeout(int fftSize) =>
        SteppedCaptureSupport.CaptureTimeout(fftSize, _sampleRateHz, _averageCount, _session.CaptureDelayMs / 1000.0, _session.StreamSettleMs);

    /// <summary>
    /// The generator amplitude to measure at. Direct when the level is given at the generator; for
    /// the output-referred modes it is solved by probing at 1 kHz on <paramref name="measuredChannel"/>
    /// -- the DUT's output, never the reference: the right input usually carries the stimulus at the
    /// generator's own level, and solving against it would turn "1 W into 8 Ω" into "the generator at
    /// 2.83 V". Returns the probe's last peak and the generator level it was read at with it, which
    /// seed the range predictor; a level given directly measured nothing and returns −∞.
    /// </summary>
    public async Task<(double GenDbv, double PeakDbv, double PeakAtGenDbv)> ResolveLevelAsync(
        SteppedProbePlan plan, StreamChannel measuredChannel, bool generateLeft, bool generateRight,
        Action<string> settledShort, CancellationToken ct)
    {
        if (!plan.SolvesGeneratorLevel)
            return (plan.LevelDbv, double.NegativeInfinity, plan.LevelDbv);

        _setPhase(FrequencyResponsePhase.DeterminingLevel);

        // Capped like the range probe: a level is one tone's bin, which 16384 points resolve at every
        // rate, and the fixed mode's 131072 at 192 kHz made each of the probe's passes two 0.68 s
        // records for nothing.
        int probeFftSize = Math.Min(plan.FftSizeAt(SteppedCaptureSupport.ProbeFrequencyHz), SteppedCaptureSupport.MaxProbeFftSize);
        var result = await SteppedCaptureSupport.ProbeGeneratorLevelAsync(
            _session, _pipeline, measuredChannel, plan.LevelDbv, plan.LevelUnit, plan.LoadOhms, _sampleRateHz, probeFftSize,
            generateLeft, generateRight, CaptureTimeout(probeFftSize),
            (phase, done, total, genDbv) =>
            {
                _setGeneratorAmpDbv(genDbv);
                _broadcast(done, total, phase);
            },
            ct,
            settledShort);

        _setGeneratorAmpDbv(result.GenDbv);
        return result;
    }

    /// <summary>
    /// Measures the input range the DUT needs before the first point, where nothing else has measured
    /// it -- see <see cref="SteppedCaptureSupport.ProbeInputRangeAsync"/>. The probe tone is 1 kHz
    /// <b>clamped into the swept band</b>: ranging at a frequency the run never visits would range for
    /// a level it never sees. Returns the measured peak, −∞ on a bench with one range.
    /// </summary>
    public async Task<double> ProbeRangeAsync(
        SteppedProbePlan plan, double generatorAmpDbv, bool generateLeft, bool generateRight, CancellationToken ct)
    {
        if (_session.Capabilities.InputRangesDbv.Count == 0)
            return double.NegativeInfinity;

        _setPhase(FrequencyResponsePhase.DeterminingRange);
        _broadcast(0, 1, FrequencyResponsePhase.DeterminingRange);

        double probeFreqHz = Math.Clamp(
            SteppedCaptureSupport.ProbeFrequencyHz, plan.StartFreqHz, Math.Min(plan.EndFreqHz, plan.MaxFrequencyHz));
        int probeFftSize = Math.Min(plan.FftSizeAt(probeFreqHz), SteppedCaptureSupport.MaxProbeFftSize);
        var probeTone = CoherentFrequency.Nearest(probeFreqHz, _sampleRateHz, probeFftSize);

        return await SteppedCaptureSupport.ProbeInputRangeAsync(
            _session, _pipeline,
            SteppedCaptureSupport.ToneConfig(probeTone.FrequencyHz, generatorAmpDbv, generateLeft, generateRight),
            probeTone.FrequencyHz, generatorAmpDbv, probeFftSize, CaptureTimeout(probeFftSize), _logger, ct);
    }

    /// <summary>
    /// Turns autorange step-down off for the rest of the run, so a range this run programs stays
    /// programmed. Restored by <see cref="EndAsync"/>, unconditionally. Silent: the caller logs what
    /// it is doing with the range.
    /// </summary>
    public void SuppressStepDown()
    {
        if (_stepDownSuppressed || _session.AutoRangeStepDownEnabled is not true)
            return;

        _session.SetAutoRangeStepDownEnabled(false);
        _stepDownSuppressed = true;
    }

    /// <summary>
    /// Hands autorange step-down to the predictor. Deferred until there is something to predict
    /// <i>from</i>, so a run with no probe still gets a freely-ranging first point to seed itself off
    /// instead of being pinned to a leftover range.
    /// </summary>
    private void TakeOverRangingFromStepDown()
    {
        if (_stepDownSuppressed || !OwnsInputRange || _session.AutoRangeStepDownEnabled is not true)
            return;

        SuppressStepDown();
        _logger.LogInformation(
            "Input range is now predicted per point from the measured level; autorange step-down "
                + "suppressed for the rest of the run (step-up stays live as the clip backstop)");
    }

    /// <summary>
    /// Starts a pass of predicted ranging from a probe's reading -- the level probe's last peak, or
    /// the range probe's -- at the generator level it was read at. A seed that measured nothing leaves
    /// the predictor empty, and the pass's first point then seeds it. The ratchet starts again at the
    /// range in force, so a pass driving a different channel ranges for its own level.
    /// </summary>
    public void StartPass(double peakDbv, double peakAtGenDbv)
    {
        _predictorPeakDbv = peakDbv;
        _predictorGenDbv = peakAtGenDbv;

        if (HasPrediction)
            TakeOverRangingFromStepDown();

        // Never more sensitive than a range already used in this pass. Seeded from whatever a probe
        // settled on, so the sweep starts at the range that was measured for and can only leave it
        // upward.
        _rangeRatchetDbv = OwnsInputRange && HasPrediction ? _session.InputRangeDbv : double.NegativeInfinity;
    }

    /// <summary>
    /// Programs the range predicted for the next point, never below one already used in this pass.
    ///
    /// <para>Feed-forward: the previous point measured this DUT's output, and while it is linear the
    /// level at the next frequency is close to it. Programming the range here puts the change between
    /// points, where it rides along with the generator change's own flush, rather than leaving it to
    /// be discovered mid-record by the ranger -- a ~110 ms hole and a re-captured point.</para>
    ///
    /// <para><b>Monotone</b>, unlike the THD sweep's frequency axis, and deliberately. That sweep
    /// measures harmonics 80-100 dB down, so a range one step too coarse costs real resolution. This
    /// measures the tone, 20-30 dB above any floor, and compares levels <i>across frequency</i>: a
    /// range change mid-sweep writes the attenuator's range-to-range calibration error into the curve
    /// as a step at exactly the frequency it happened. A slightly higher floor everywhere is the far
    /// better trade. It is also the last thing that could lower the range, the device's own step-down
    /// being suppressed.</para>
    /// </summary>
    public async Task ProgramPredictedRangeAsync(double generatorAmpDbv, CancellationToken ct)
    {
        if (!OwnsInputRange || !HasPrediction)
            return;

        double predicted = InputRangeSelector.For(
            _session.Capabilities.InputRangesDbv,
            SteppedCaptureSupport.PredictedPeakDbv(_predictorPeakDbv, _predictorGenDbv, generatorAmpDbv));
        _rangeRatchetDbv = Math.Max(predicted, _rangeRatchetDbv);
        await SteppedCaptureSupport.ApplyInputRangeAsync(_session, _rangeRatchetDbv, ct);
    }

    /// <summary>
    /// Captures one point through the checked capture -- a short throwaway or a hole in the stream
    /// while the measured record filled is retaken once, then kept and flagged; a missing tone is
    /// judged by <paramref name="tone"/> -- and reads the input range either side of it.
    ///
    /// <para>An autorange step during the capture is <i>handled</i>: it announces itself in band and
    /// the session answers with a flush, so the point re-captures at the new range. When it happens the
    /// ratchet learns it -- the clip backstop firing is the hardware saying the prediction was low, and
    /// a ratchet that did not learn would predict its way straight back onto a range this DUT has
    /// already overrun. The log line is the runner's, each kind reading the event differently.</para>
    /// </summary>
    public async Task<SteppedPointCapture> MeasurePointAsync(GeneratorConfig stimulus, SteppedStepPlan step, ToneJudge tone, CancellationToken ct)
    {
        double before = _session.InputRangeDbv;
        var captured = await SteppedCaptureSupport.CaptureWithStimulusCheckedAsync(
            _session, _pipeline, stimulus, step.FftSize, CaptureTimeout(step.FftSize), ct, _logger, tone: tone);
        double after = _session.InputRangeDbv;

        var point = new SteppedPointCapture(captured, before, after);
        if (point.RangeMoved)
            _rangeRatchetDbv = Math.Max(_rangeRatchetDbv, after);

        return point;
    }

    /// <summary>
    /// Learns the point's peak as the next prediction. The predictor is the measured peak, not the
    /// level: it is the same peak-to-RMS-equivalent quantity the device's ranger evaluates, so the
    /// prediction and the backstop that catches its mistakes agree on what "too hot" means. Both
    /// channels, because one input range serves both and the louder one decides.
    /// </summary>
    public void LearnFrom(SpectrumSnapshot[] snapshots, double generatorAmpDbv)
    {
        double peakDbv = SweepCaptureSupport.MeasuredPeakDbv(snapshots);
        if (double.IsNegativeInfinity(peakDbv))
            return;

        _predictorPeakDbv = peakDbv;
        _predictorGenDbv = generatorAmpDbv;
        TakeOverRangingFromStepDown();
    }

    /// <summary>
    /// Hands everything back, in the one safe order: silence first -- a run that threw must not leave
    /// a tone playing into someone's amplifier; restore step-down -- leaving it off would hand the
    /// live view a ranger that can only get less sensitive, indistinguishable from a stuck range;
    /// stop the acquisition this run started; restore the options. Never throws. The runner sets its
    /// terminal phase after this returns, so "no longer running" also means "finished cleaning up".
    /// </summary>
    public async Task EndAsync()
    {
        try
        {
            await _session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not silence the generator after the {Run} run", _runName);
        }

        if (_stepDownSuppressed)
        {
            try
            {
                _session.SetAutoRangeStepDownEnabled(true);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not restore autorange step-down after the {Run} run", _runName);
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
                _logger.LogWarning(ex, "Could not stop the acquisition the {Run} run started", _runName);
            }
        }

        if (_savedOptions is { } saved)
            _pipeline.Options = saved;
    }
}
