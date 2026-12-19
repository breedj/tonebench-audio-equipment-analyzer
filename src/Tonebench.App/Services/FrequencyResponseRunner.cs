using System.Numerics;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Services;

/// <summary>
/// Measures a DUT's frequency response with an exponential chirp: play one periodic sweep, capture
/// whole periods of it, and deconvolve.
///
/// <para><b>Why this needs no trigger.</b> The QA403 streams continuously and cannot be told to
/// start a capture at a particular sample. The stimulus is therefore made exactly periodic with a
/// period of <see cref="FrequencyResponseRequest.FftSize"/> frames
/// (<see cref="EchoChirpSettings.RepeatFrames"/>), so every analysis record holds exactly one whole
/// sweep, circularly rotated by an unknown amount — and a circular rotation leaves a magnitude
/// spectrum untouched. The response is correct wherever the record landed. Only phase carries the
/// rotation, and taking it out is the same step that takes out real DUT delay, so it is wanted
/// anyway.</para>
///
/// <para>That also fixes the window: <see cref="WindowType.Rectangular"/>. A record holding a whole
/// number of periods transforms exactly with no taper, and a taper would break the periodicity the
/// whole scheme rests on. This is the one measurement in the app for which Hann is the wrong
/// answer.</para>
///
/// <para>Server-side for the same reasons as <see cref="ThdSweepRunner"/>: a stimulus change carries
/// the flush and in-flight-DAC-discard rules with it, and a run survives a browser reload.</para>
/// </summary>
public sealed class FrequencyResponseRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    SpectrumBroadcastHub hub,
    ILogger<FrequencyResponseRunner> logger) : IMeasurementRun
{
    /// <summary>Columns sent to the chart per trace. Roughly 2x a wide display, per the project's decimation rule.</summary>
    public const int DisplayColumns = 1600;

    /// <summary>Where the output-referred level probe starts. From the previous app; its ceiling is the bench's own, <see cref="FrequencyResponseRequest.GeneratorCeilingDbv"/>.</summary>
    private const double ProbeStartDbv = -40.0;

    private const double MinGeneratorDbv = -60.0;

    /// <summary>How close the probe has to get before it stops correcting.</summary>
    private const double ProbeToleranceDb = 0.5;

    private const int MaxProbeIterations = 4;

    /// <summary>FFT size the probe runs at. Short on purpose: the probe needs one level, not resolution, and at the full size each pass would cost seconds.</summary>
    private const int ProbeFftSize = 16384;

    private static readonly TimeSpan CapturePollInterval = TimeSpan.FromMilliseconds(20);

    /// <summary>Ranges closer than this count as the same one — the ladder is 6 dB apart, so this only absorbs float noise.</summary>

    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();
    private readonly IFftBackend _fft = new FftFlatBackend();

    private CancellationTokenSource? _cts;
    private Task? _runTask;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private bool _continuous;
    private int _passesCompleted;
    private int _averagesTaken;
    private int _averageCount;
    private double _generatorAmpDbv;
    private double _binHz;
    private double _sampleRateHz;
    private int _fftSize;
    private double? _latencySamples;
    private string? _error;

    /// <summary>
    /// Reported so the display panel can drop the Right trace selector for a run whose right input
    /// is a yardstick rather than a measurement. Nothing about this measurement's own behaviour
    /// depends on it — the phase kind stays at its PerTrace default, which is what this runner has
    /// always done.
    /// </summary>
    private bool _rightChannelIsReference;
    private List<FrequencyResponseTrace> _traces = [];
    private FrequencyResponseRequest? _lastRequest;
    private string? _warning;

    // The start's own warning, which every pass's line begins with -- see MeasureOnceAsync's end.
    private string? _floorWarning;

    private readonly ResponseCaptureSupport.WarningBroadcast _warningBroadcast = new();

    /// <summary>
    /// The full-resolution estimates behind <see cref="_traces"/>, kept so the bandwidth reference
    /// can be changed after the run without re-measuring. The corners are found on the
    /// full-resolution smoothed trace <i>before</i> decimation (see
    /// <see cref="ResponseCaptureSupport.BuildTraces"/>), so the decimated traces cannot answer for
    /// a new reference — half a display column at the low end is several hertz. Three arrays of
    /// <c>FftSize/2</c> doubles, replaced per pass and dropped by <see cref="Clear"/>.
    /// </summary>
    private (double GeneratorAmpDbv, FrequencyResponseResult Left, FrequencyResponseResult Right, FrequencyResponseResult? Gain)? _lastResults;

    /// <summary>
    /// A bandwidth reference applied after the run started, which the next pass of a continuous run
    /// builds its traces with — the panel's change would otherwise show for one redraw and be
    /// undone by the pass that followed. Cleared by <see cref="StartAsync"/>, whose request carries
    /// the panel's current value itself.
    /// </summary>
    private BandwidthReferenceSpec? _bandwidthOverride;

    /// <summary>
    /// How much clock drift the run on screen still shows, measured off its own phase — see
    /// <see cref="ResponseCaptureSupport.EstimateDriftResidual"/>. Stored rather than derived from
    /// <see cref="_lastResults"/> on every status read: the status is polled once a second and this
    /// is a least-squares fit over every bin in the band, which has no business running inside
    /// <c>_stateLock</c> that often. Null where the reading could not be made.
    /// </summary>
    private DriftResidualReading? _driftResidual;

    /// <summary>
    /// What the reference input was carrying on the run on screen — see
    /// <see cref="ResponseCaptureSupport.CheckReferenceChannel"/>. Null on a run that measured
    /// against the synthetic stimulus, which has no reference to check.
    /// </summary>
    private ReferenceChannelReading? _reference;

    /// <summary>
    /// The runs of the measurements switched away from, so clicking one away and back does not throw
    /// a chirp away — see <see cref="SwitchOwner"/>, and <see cref="ThdSweepRunner.SwitchOwner"/> for
    /// the whole reasoning. Four, the sweep runners' bound and the retained spectrum's: a parked run
    /// holds <see cref="_lastResults"/>, which is three arrays of <c>FftSize/2</c> doubles, so an
    /// unbounded map would keep every chirp any measurement had ever run.
    /// </summary>
    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    /// <summary>
    /// The request the most recent run used. Saving needs the as-run configuration, not whatever the
    /// panel happens to show by the time Save is pressed.
    /// </summary>
    public FrequencyResponseRequest? LastRequest => _lastRequest;

    /// <summary>
    /// Every phase in which the device is busy on this measurement's behalf. Both probes count:
    /// this is what rejects a second start, keeps STOP enabled, and tells a caller when the run is
    /// over — a probe missing from here reads as "finished" the moment it begins.
    /// </summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingLevel
        or FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Measuring;

    public FrequencyResponseStatus Status
    {
        get
        {
            lock (_stateLock)
            {
                return new FrequencyResponseStatus(
                    Running, _phase, _continuous, _passesCompleted, _averagesTaken, _averageCount,
                    _generatorAmpDbv, _binHz, _sampleRateHz, _fftSize, _latencySamples, _error,
                    [.. _traces], PointsMeasured: 0, PointCount: 0,
                    PhaseKind: ResponsePhaseKind.PerTrace, RightChannelIsReference: _rightChannelIsReference,
                    Warning: _warning, DriftResidual: _driftResidual, Reference: _reference);
            }
        }
    }

    /// <summary>
    /// Validates and starts a run in the background, returning as soon as its shape is known. A run
    /// is several full records long — at 0.37 Hz resolution one record alone is 2.7 s — so it does
    /// not belong inside an HTTP request.
    /// </summary>
    /// <exception cref="InvalidOperationException">A run is already going, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not measurable.</exception>
    public async Task<FrequencyResponseStarted> StartAsync(FrequencyResponseRequest request, CancellationToken ct)
    {
        // The bench's generator ceiling, before Validate() reads it -- see GeneratorCeiling.
        request = request with { MaxGeneratorDbv = session.MaxGeneratorDbv };
        request.Validate();

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        // Synchronously with the caller, so a rate this analyzer does not have is a 409 on this
        // request rather than an exception on the task RunAsync is about to be spawned on. After the
        // Connected check, because Capabilities is only valid once the device has connected. See
        // DeviceSessionService.RequireSupportedSampleRate for why the call there is not enough.
        session.RequireSupportedSampleRate(request.SampleRateHz);

        // And whether its *stimulus* can be played at that rate, which is a different question:
        // a QA403 with the 384 kHz opt-in captures there and cannot drive its generator there at
        // all. Asked at the same moment and for the same reason as the line above -- a refusal
        // the caller can still see, rather than one that arrives on the task RunAsync is about
        // to be spawned on. See DeviceSessionService.RequirePlayableStimulusRate.
        session.RequirePlayableStimulusRate(request.SampleRateHz);

        // Every stimulus this screen offers -- the sweep and all five noise shapes -- carries its own
        // period, so a mixed-family rate pairing refuses the whole measurement. Here rather than
        // waiting for the first ConfigureGeneratorAsync, which happens on the task.
        session.RequirePeriodicStimulusRatePair(request.SampleRateHz);

        // Before the gate and before anything derives from the start frequency: AnalysisLowHz, the
        // stimulus, the time estimate and the saved parameters all read it, so a value clamped later
        // would leave some of them describing a sweep that was never played.
        (double clampedStartHz, string? floorWarning) = StimulusFloor.Clamp(
            request.ChirpStartHz, session.MinStimulusFrequencyHz, sweep: request.Stimulus == ResponseStimulus.Chirp);

        if (floorWarning is not null)
        {
            // Logged before the request is replaced, or "raised from" quotes the raised figure.
            logger.LogInformation(
                "Frequency response: start raised from {Requested:0.#} Hz to the analyzer's floor of {Floor:0.#} Hz",
                request.ChirpStartHz, clampedStartHz);
            request = request with { ChirpStartHz = clampedStartHz };
        }

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A frequency-response measurement is already running.");

            lock (_stateLock)
            {
                _phase = request.SolvesGeneratorLevel
                    ? FrequencyResponsePhase.DeterminingLevel
                    : FrequencyResponsePhase.Measuring;
                _continuous = request.Continuous;
                _passesCompleted = 0;
                _averagesTaken = 0;
                _averageCount = request.AverageCount;
                _generatorAmpDbv = request.SolvesGeneratorLevel ? ProbeStartDbv : request.LevelDbv;
                _binHz = request.BinHz;
                _sampleRateHz = request.SampleRateHz;
                _fftSize = request.FftSize;
                _latencySamples = null;
                _error = null;
                _rightChannelIsReference = request.RightChannelIsReference;
                _traces = [];
                _lastResults = null;
                _bandwidthOverride = null;
                _driftResidual = null;
                _reference = null;
            }

            _lastRequest = request;
            _warning = floorWarning;
            _floorWarning = floorWarning;
            lock (_stateLock)
                _warningBroadcast.Reset();

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, cts.Token), CancellationToken.None);

            return new FrequencyResponseStarted(
                request.SampleRateHz, request.FftSize, request.BinHz, request.AverageCount,
                request.FftSize / request.SampleRateHz, request.Continuous);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Asks a running measurement to stop and waits for it to unwind.</summary>
    public async Task CancelAsync()
    {
        var cts = _cts;
        var task = _runTask;
        if (cts is null)
            return;

        await cts.CancelAsync().ConfigureAwait(false);
        if (task is not null)
        {
            try
            {
                await task.ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                // Expected.
            }
        }
    }

    /// <summary>
    /// Discards the traces on screen and returns the emptied status. Server-side for the same reason
    /// as <see cref="ThdSweepRunner.Clear"/>: the runner is the source of truth and a client-only
    /// clear reappears on the next status poll.
    /// </summary>
    /// <exception cref="InvalidOperationException">A measurement is running.</exception>
    public FrequencyResponseStatus Clear()
    {
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before clearing.");

            _traces = [];
            _lastResults = null;
            _driftResidual = null;
            _reference = null;
            _phase = FrequencyResponsePhase.Idle;
            _continuous = false;
            _passesCompleted = 0;
            _averagesTaken = 0;
            _averageCount = 0;
            _generatorAmpDbv = 0.0;
            _latencySamples = null;
            _error = null;
            // Cleared with the traces it describes: a "records were captured across a break" line
            // left under an empty chart describes a run nobody can see any more.
            _warning = null;
            _floorWarning = null;

            return Status;
        }
    }

    /// <summary>
    /// Points the runner at the measurement now on screen: the run it holds is parked under the
    /// measurement it belongs to, and whatever that one had parked becomes the live run. Returns the
    /// status the caller should now show.
    ///
    /// <para><see cref="ThdSweepRunner.SwitchOwner"/> states the six rules all of these follow, and
    /// this one follows them unchanged — the park is the server's because <b>Save</b> reads
    /// <see cref="Status"/> and <see cref="LastRequest"/> here too, it is posted on arrival at a
    /// chirp screen only, a null snapshot drops the outgoing owner's entry so a Clear is not undone,
    /// an unowned run is adopted rather than parked, and a switch while a run is going is ignored
    /// rather than racing the pass still writing <see cref="_traces"/>.</para>
    ///
    /// <para>What is parked beyond the status: the as-run request (without it a restored run could
    /// be looked at and not saved), <see cref="_lastResults"/> and <see cref="_bandwidthOverride"/>
    /// (without them <see cref="ApplyBandwidthReference"/> would answer for a restored run by
    /// quietly doing nothing), and the warning line, which belongs to the run that earned it.</para>
    /// </summary>
    public FrequencyResponseStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return Status;

            var current = _traces.Count == 0
                ? null
                : new ParkedRun(
                    _phase, _continuous, _passesCompleted, _averagesTaken, _averageCount,
                    _generatorAmpDbv, _binHz, _sampleRateHz, _fftSize, _latencySamples, _error,
                    _rightChannelIsReference, _traces, _lastRequest, _warning, _lastResults,
                    _bandwidthOverride, _driftResidual, _reference);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return Status;

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _continuous = parked.Continuous;
                _passesCompleted = parked.PassesCompleted;
                _averagesTaken = parked.AveragesTaken;
                _averageCount = parked.AverageCount;
                _generatorAmpDbv = parked.GeneratorAmpDbv;
                _binHz = parked.BinHz;
                _sampleRateHz = parked.SampleRateHz;
                _fftSize = parked.FftSize;
                _latencySamples = parked.LatencySamples;
                _error = parked.Error;
                _rightChannelIsReference = parked.RightChannelIsReference;
                _traces = parked.Traces;
                _lastRequest = parked.LastRequest;
                _warning = parked.Warning;
                _lastResults = parked.LastResults;
                _bandwidthOverride = parked.BandwidthOverride;
                _driftResidual = parked.DriftResidual;
                _reference = parked.Reference;
            }
            else if (outcome.Cleared)
            {
                ResetLiveState();
            }

            return Status;
        }
    }

    /// <summary>The measurement the run on hand belongs to, or null — see <see cref="SwitchOwner"/>.</summary>
    public string? Owner
    {
        get { lock (_stateLock) return _parking.Owner; }
    }

    /// <summary>
    /// Drops everything this runner holds for <paramref name="owner"/>, because that measurement
    /// has stopped existing — the trash's permanent delete and Empty trash. See
    /// <see cref="RunParking{TState}.Forget"/> for why the live slot is released too and not just
    /// the parked entry.
    ///
    /// <para>A run still going is left alone, owner and all. Nothing is parked under the live
    /// owner — <see cref="RunParking{TState}.Switch"/> takes the arriving entry out as it installs
    /// it — so there is nothing to drop, and pulling the state out from under the pass still
    /// writing it would be worse than an owner the next switch replaces anyway.</para>
    /// </summary>
    public void ForgetOwner(string owner)
    {
        lock (_stateLock)
        {
            if (Running && _parking.Owner == owner)
                return;

            if (_parking.Forget(owner))
                ResetLiveState();
        }
    }

    /// <summary>
    /// Empties the live slot: what <see cref="SwitchOwner"/> leaves behind for a measurement that
    /// has nothing parked, and what <see cref="ForgetOwner"/> leaves behind for one that has been
    /// destroyed. Everything the park carries is reset, which is a little more than
    /// <see cref="Clear"/> empties — a measurement that has never run must not read back the
    /// previous one's record length on its status line. Call under <c>_stateLock</c>.
    /// </summary>
    private void ResetLiveState()
    {
        // A fresh list, never the parked one emptied: the park holds this very reference.
        // Everything the park carries is reset, which is a little more than Clear() empties
        // — a measurement that has never run must not read back the previous one's record
        // length on its status line.
        _traces = [];
        _lastResults = null;
        _bandwidthOverride = null;
        _driftResidual = null;
        _reference = null;
        _phase = FrequencyResponsePhase.Idle;
        _continuous = false;
        _passesCompleted = 0;
        _averagesTaken = 0;
        _averageCount = 0;
        _generatorAmpDbv = 0.0;
        _binHz = 0.0;
        _sampleRateHz = 0.0;
        _fftSize = 0;
        _latencySamples = null;
        _error = null;
        _warning = null;
        _rightChannelIsReference = false;
        _lastRequest = null;
    }

    /// <summary>Everything a measurement switch has to carry — <see cref="Status"/>'s own fields, the as-run request, and what a post-run bandwidth change reads.</summary>
    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, bool Continuous, int PassesCompleted, int AveragesTaken,
        int AverageCount, double GeneratorAmpDbv, double BinHz, double SampleRateHz, int FftSize,
        double? LatencySamples, string? Error, bool RightChannelIsReference,
        List<FrequencyResponseTrace> Traces, FrequencyResponseRequest? LastRequest, string? Warning,
        (double GeneratorAmpDbv, FrequencyResponseResult Left, FrequencyResponseResult Right, FrequencyResponseResult? Gain)? LastResults,
        BandwidthReferenceSpec? BandwidthOverride,
        DriftResidualReading? DriftResidual,
        ReferenceChannelReading? Reference);

    /// <summary>
    /// Re-finds the bandwidth corners of the traces on screen against a new reference, without
    /// re-measuring, and pushes the rebuilt traces out the way a pass does. What is measured is
    /// untouched: the reference is a reading <i>of</i> the response, not a parameter of the stimulus,
    /// which is why it can move after the fact when the smoothing, say, cannot.
    ///
    /// <para>Also recorded on <see cref="LastRequest"/>, so a result saved afterwards carries the
    /// reference its corners were actually found against. During a continuous run the rebuild is
    /// left to the next pass — it is at most a record away, and racing it for the same traces would
    /// gain nothing.</para>
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">The band is not one a median can be taken over.</exception>
    public FrequencyResponseStatus ApplyBandwidthReference(BandwidthReferenceSpec spec)
    {
        spec.Validate();

        FrequencyResponseRequest? request;
        (double GeneratorAmpDbv, FrequencyResponseResult Left, FrequencyResponseResult Right, FrequencyResponseResult? Gain)? results;
        lock (_stateLock)
        {
            _bandwidthOverride = spec;
            if (_lastRequest is not null)
                _lastRequest = WithBandwidthReference(_lastRequest, spec);
            request = _lastRequest;
            results = Running ? null : _lastResults;
        }

        if (request is null || results is not { } r)
            return Status;

        // Outside the lock: smoothing and corner-finding walk every bin of three traces.
        var traces = ResponseCaptureSupport.BuildTraces(request, r.GeneratorAmpDbv, DisplayColumns, r.Left, r.Right, r.Gain);

        lock (_stateLock)
            _traces = traces;

        foreach (var trace in traces)
            hub.Broadcast(StreamFrame.EncodeFrequencyResponse(trace));

        return Status;
    }

    private static FrequencyResponseRequest WithBandwidthReference(FrequencyResponseRequest request, BandwidthReferenceSpec spec) =>
        request with
        {
            BandwidthReference = spec.Mode,
            BandwidthReferenceLowHz = spec.LowHz,
            BandwidthReferenceHighHz = spec.HighHz,
        };

    /// <summary>The run's request with any reference applied since it started — what a pass builds its traces with.</summary>
    private FrequencyResponseRequest EffectiveRequest(FrequencyResponseRequest request)
    {
        lock (_stateLock)
            return _bandwidthOverride is { } spec ? WithBandwidthReference(request, spec) : request;
    }

    private async Task RunAsync(FrequencyResponseRequest request, CancellationToken ct)
    {
        var savedOptions = pipeline.Options;
        bool startedAcquisition = false;
        bool stepDownSuppressed = false;
        bool ownsInputRange = false;

        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;

        // Read by the cancellation handler below, so it can tell "stopped with a complete
        // measurement on screen" from "abandoned before there was one".
        int passes = 0;

        try
        {
            logger.LogInformation(
                "Frequency response starting: span {SpanHz:0} Hz ({SampleRateHz:0} Hz sample rate), {FftSize} points "
                    + "({BinHz:0.00} Hz per bin, {RecordSeconds:0.000} s per record), {Averages} averages, "
                    + "level {LevelValue:0.###} {LevelUnit} ({LevelMode}), smoothing {Smoothing}, right channel is reference: {RightRef}",
                request.FrequencySpanHz, request.SampleRateHz, request.FftSize, request.BinHz,
                request.FftSize / request.SampleRateHz, request.AverageCount, request.LevelValue,
                request.LevelUnit, request.LevelMode,
                request.SmoothingDenominator == 0 ? "none" : $"1/{request.SmoothingDenominator} octave",
                request.RightChannelIsReference);

            pipeline.Options = BuildOptions(savedOptions, request);

            if (!session.Acquiring)
            {
                await session.StartAcquisitionAsync(new AcquisitionConfig(request.SampleRateHz, 2), ct);
                startedAcquisition = true;
            }

            // Manual range control means manual: with the Auto checkbox off the user has picked a
            // range deliberately, and a measurement quietly reprogramming it would be the same class
            // of surprise autoranging used to be before that checkbox existed.
            ownsInputRange = session.RunnerOwnsInputRange;

            if (ownsInputRange && session.AutoRangeStepDownEnabled is true)
            {
                // Step-down would walk off whichever range is chosen below within a second or two.
                // Step-up stays live throughout as the clip backstop, exactly as the sweep runner
                // does it.
                session.SetAutoRangeStepDownEnabled(false);
                stepDownSuppressed = true;
            }

            // The two drive modes learn the level in opposite orders, so the range work has to sit
            // on opposite sides of the generator-level probe.
            //
            // Output voltage knows what the input stage must accommodate before it knows anything
            // about the generator — the target *is* that level — so the range is predicted from the
            // target and applied first. That ordering is load-bearing rather than tidy: the level
            // probe measures the DUT's gain from its own captures, so a leftover range too sensitive
            // for the target clips them, the probe reads the loss as missing gain and pushes the
            // generator up, which clips harder still. Measured against a plain loopback asking for
            // 6 dBV out: the generator settled at 16.74 dBV, a 10.7 dB overshoot, and the same run
            // from a wide starting range lands on 6.01 dBV.
            //
            // But the target names the DUT's *median* level, and a range predicted from it assumes
            // the DUT's peak sits there too — true of a flat DUT and of nothing else. So the
            // prediction is only where the level probe starts; the range the measurement runs on is
            // measured afterwards, from the widest range, the way input-voltage mode always did it.
            // Measured against the simulator's RIAA stage (+20 dB at 20 Hz over 1 kHz, its median
            // some 27 dB below that again): a 0 dBV target predicted a 6 dBV range, the first pass
            // came back flat-topped at 14 dB, and each continuous pass then re-ranged from a peak
            // that was the range's clip level rather than the signal's — 6, 18, 30, 42 dBV, one step
            // per pass, so the curve took four passes to appear and a SINGLE run never got there.
            double generatorAmpDbv;
            if (request.SolvesGeneratorLevel)
            {
                // The target is the DUT's level on the left input; the ladder is the analyzer's.
                // See ResponseCaptureSupport.SettleOutputReferredAsync, which the impulse response
                // shares: a DUT whose peak needs more range than its median predicted clipped the
                // level probe's own captures, so the level is settled again on the wider range.
                generatorAmpDbv = await ResponseCaptureSupport.SettleOutputReferredAsync(
                    ownsInputRange,
                    InputRangeSelector.For(
                        session.Capabilities.InputRangesDbv, session.ToAnalyzerDbv(request.LevelDbv, StreamChannel.Left)),
                    ProbeStartDbv,
                    ApplyInputRangeAsync,
                    async (startDbv, token) =>
                    {
                        double level = await ResolveGeneratorAmplitudeAsync(request, token, startDbv);
                        SetGeneratorAmpDbv(level);
                        return level;
                    },
                    (level, token) => ProbeInputRangeAsync(request, level, token),
                    logger, ct);
            }
            else
            {
                // Input voltage is the other way round: the generator level is given and nothing is
                // known about what comes back, so it has to be measured — at exactly that level.
                generatorAmpDbv = request.LevelDbv;
                SetGeneratorAmpDbv(generatorAmpDbv);

                if (ownsInputRange)
                    await ApplyInputRangeAsync(await ProbeInputRangeAsync(request, generatorAmpDbv, ct), ct);
            }

            SetPhase(FrequencyResponsePhase.Measuring);

            var reference = ResponseCaptureSupport.BuildReferenceSpectrum(_fft, request, generatorAmpDbv);
            var generator = ResponseCaptureSupport.BuildGenerator(request, generatorAmpDbv);

            // Configured once for the whole run, not once per pass. In continuous mode the stimulus
            // never changes between passes, so re-applying it would flush and discard a queue depth
            // of perfectly good audio on every repeat for nothing.
            bool generatorConfigured = false;

            do
            {
                ct.ThrowIfCancellationRequested();

                var (traces, peakDbv) = await MeasureOnceAsync(request, generatorAmpDbv, reference, generator, generatorConfigured, ct);
                generatorConfigured = true;
                passes++;

                // Re-range from what this pass actually saw, which is the previous app's
                // DetermineAttenuationFromLeftRightSeriesData at the bottom of its continuous loop.
                // Only in continuous mode: a single run has nothing left to spend a new range on,
                // and changing it after the fact would only cost the next measurement a settle.
                //
                // Downwards the peak is trusted: a level that fits inside the range is the signal's.
                // Upwards it is not — a peak that wants a wider range may be the range's own clip
                // level, and stepping from it walks up one rung per pass (see the probe above) when
                // one short capture from the widest range lands on the answer directly. That capture
                // reconfigures the generator, so the next pass re-arms with the throwaway record a
                // stimulus change needs.
                if (request.Continuous && ownsInputRange)
                {
                    if (ResponseCaptureSupport.NextContinuousRange(session.Capabilities.InputRangesDbv, session.InputRangeDbv, peakDbv) is { } rangeDbv)
                    {
                        await ApplyInputRangeAsync(rangeDbv, ct);
                    }
                    else
                    {
                        await ApplyInputRangeAsync(await ProbeInputRangeAsync(request, generatorAmpDbv, ct), ct);
                        SetPhase(FrequencyResponsePhase.Measuring);
                        generatorConfigured = false;
                    }
                }

                lock (_stateLock)
                {
                    _traces = traces;
                    _passesCompleted = passes;
                }

                foreach (var trace in traces)
                    hub.Broadcast(StreamFrame.EncodeFrequencyResponse(trace));

                // Only the first pass is worth a log line in continuous mode; one per second for
                // minutes would bury everything else.
                if (passes == 1)
                {
                    logger.LogInformation(
                        "Frequency response measured: {Averages} records, {Delay}, "
                            + "peak {PeakDb:0.00} dB at {PeakHz:0.0} Hz{Continuing}",
                        request.AverageCount,
                        _latencySamples is { } delaySamples
                            ? $"DUT delay {delaySamples:0.00} samples"
                            : "no measured reference, so no delay",
                        traces.Count > 0 ? traces[0].PeakDb : 0.0,
                        traces.Count > 0 ? traces[0].PeakFreqHz : 0.0,
                        request.Continuous ? " (repeating until stopped)" : "");
                }
            }
            while (request.Continuous && !ct.IsCancellationRequested);

            if (request.Continuous)
                logger.LogInformation("Frequency response stopped after {Passes} passes", passes);

            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            // The phase describes the data on screen, not the manner of stopping. Stopping a
            // continuous run is the ordinary way to end one, and the curves it leaves behind are the
            // last *complete* pass — a whole measurement, not a half-finished one. Only a run
            // cancelled before any pass finished has nothing to show, and that is a real Cancelled.
            terminalPhase = request.Continuous && passes > 0
                ? FrequencyResponsePhase.Finished
                : FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Frequency response failed");
            terminalPhase = FrequencyResponsePhase.Failed;
            terminalError = ex.Message;
        }
        finally
        {
            // Silence the generator first and unconditionally — a run that threw must not leave a
            // sweep playing into someone's amplifier. CancellationToken.None because this has to run
            // especially when the run was cancelled.
            try
            {
                await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Could not silence the generator after the frequency-response run");
            }

            // Before the acquisition stops, and unconditionally: the suppression is scoped to this
            // run, and leaving it set would hand the live view a ranger that can only ever get less
            // sensitive — indistinguishable from a stuck range, and only fixable by a restart.
            if (stepDownSuppressed)
            {
                try
                {
                    session.SetAutoRangeStepDownEnabled(true);
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not restore autorange step-down after the frequency-response run");
                }
            }

            if (startedAcquisition)
            {
                try
                {
                    await session.StopAcquisitionAsync();
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not stop the acquisition the frequency-response run started");
                }
            }

            pipeline.Options = savedOptions;

            // Last, once everything above has unwound: `Running` is derived from the phase, so this
            // is what makes "no longer running" also mean "and has finished cleaning up".
            lock (_stateLock)
                _continuous = false;

            SetPhase(terminalPhase, terminalError);
            BroadcastProgress(_averagesTaken, _averageCount, terminalPhase);
        }
    }

    /// <summary>
    /// One complete measurement: <see cref="FrequencyResponseRequest.AverageCount"/> records folded
    /// into a fresh estimate, then turned into curves.
    ///
    /// <para>The estimators are created per pass rather than reused, which is what makes a continuous
    /// run a sequence of independent measurements instead of an ever-lengthening average. A blend
    /// across minutes would stop responding to the DUT, which is the opposite of what watching a
    /// live trace is for.</para>
    /// </summary>
    private async Task<(List<FrequencyResponseTrace> Traces, double PeakDbv)> MeasureOnceAsync(
        FrequencyResponseRequest request,
        double generatorAmpDbv,
        Complex[] reference,
        GeneratorConfig generator,
        bool generatorAlreadyConfigured,
        CancellationToken ct)
    {
        // Gated, where the stimulus is a sweep: deconvolving one recovers the DUT's harmonic
        // packets alongside its impulse response, and left in they comb the magnitude over whatever
        // part of the band the DUT distorts in. A noise stimulus has no packets to delete and keeps
        // its whole period instead -- see ImpulseGate.ForNoise.
        var gate = request.UsesNoise
            ? ImpulseGate.ForNoise(request.FftSize)
            : ImpulseGate.ForSweep(request.FftSize, request.ChirpStartHz, request.ChirpEndHz);

        var left = new FrequencyResponseEstimator(request.FftSize, _fft, gate, clockDrift: request.ClockDrift);
        var right = new FrequencyResponseEstimator(request.FftSize, _fft, gate, clockDrift: request.ClockDrift);

        // Only when the right input is the reference. Estimating L against R directly, rather than
        // dividing the two synthetic-reference results, is what gives the gain trace its own honest
        // coherence — a ratio of two estimates has no coherence of its own.
        //
        // **No clock-drift correction here, and that is not an omission.** The two estimators above
        // measure a captured channel against the *synthetic* chirp, which is on the playback
        // clock — so the capture's time scaling is in them and has to come out. This one measures
        // one captured channel against another, both from the same record on the same capture
        // clock, so the ramp has already cancelled: correcting it would put one *in*. Measured on
        // the bench 2026-11-11, which is how this was found — the gain trace read 0 µs of group
        // delay uncorrected and −41 to −72 µs corrected, following the sweep's own time map
        // exactly. That cancellation is the same fact as the long-standing advice to use the right
        // input as a reference where phase matters.
        var gain = request.RightChannelIsReference
            ? new FrequencyResponseEstimator(request.FftSize, _fft, gate)
            : null;

        lock (_stateLock)
            _averagesTaken = 0;

        double peakDbv = double.NaN;

        // On two clocks a chirp record has a seam where it starts, so each one is started at the
        // chirp's wrap -- see ChirpRecordAligner. Null on one clock or for noise.
        var aligner = ChirpRecordAligner.For(
            session.BenchClocks is not null, !request.UsesNoise, request.FftSize, request.SampleRateHz, _fft);

        // The record armed by the stimulus change is thrown away rather than measured, and that
        // costs one record per run. ConfigureGeneratorAsync discards the audio already queued for
        // the DAC (StimulusLatencyFrames), but that is the *play* latency, not the round trip back
        // through the DUT and the ADC, so some pre-change audio still reaches the front of the first
        // record. Every other measurement in the app tolerates that; this one cannot, because it
        // analyses with a Rectangular window on the premise that the record holds exactly one period
        // of the stimulus. A record that is part old chirp and part new one is not a period of
        // anything, and rectangular leakage spreads the error across the whole spectrum instead of
        // degrading gracefully.
        //
        // The residue is a fixed number of frames, so the damage scales as 1/FftSize — which is how
        // it was found: at 0.37 Hz/bin (2.73 s records) nothing is visible, while at 1.46 Hz
        // (0.68 s) SINGLE produced a wrecked trace and RUN produced one wrecked pass followed by
        // clean ones, the second pass being the first armed by a bare Flush(0). Waiting a whole
        // record is the only bound available here that does not depend on a latency figure the app
        // does not measure.
        if (!generatorAlreadyConfigured)
        {
            await session.ConfigureGeneratorAsync(generator, ct);
            BroadcastProgress(0, request.AverageCount, FrequencyResponsePhase.Measuring);
            await WaitForCaptureAsync(request, request.FftSize, ct);

            // The throwaway still says where the chirp wraps, which saves the first measured record
            // a retake.
            ResponseCaptureSupport.LocateChirpWrap(aligner, pipeline, reference, request.FftSize);
        }

        var brokenRecords = new List<int>();
        bool recordRetaken = false;
        bool alignmentRetaken = false;

        for (int record = 0; record < request.AverageCount; record++)
        {
            ct.ThrowIfCancellationRequested();

            // A record a hole in the stream spliced is taken again, once, rather than reaching the
            // estimator -- see ResponseCaptureSupport.FlushAndCaptureAsync.
            bool broke = await ResponseCaptureSupport.FlushAndCaptureAsync(
                session, pipeline, () => WaitForCaptureAsync(request, request.FftSize, ct), aligner);
            if (broke && !recordRetaken)
            {
                recordRetaken = true;
                logger.LogWarning("Record {Record} was captured across a break in the audio stream - retaking it", record + 1);
                record--;
                continue;
            }

            if (broke)
                brokenRecords.Add(record + 1);
            recordRetaken = false;

            var snapshots = pipeline.LatestSnapshots();
            peakDbv = ResponseCaptureSupport.PeakDbv(snapshots);
            var (leftSpectrum, rightSpectrum) = ResponseCaptureSupport.RequireBothChannels(snapshots, request.FftSize, "frequency-response");

            if (!ResponseCaptureSupport.RecordStartsAtChirpWrap(aligner, pipeline, reference, leftSpectrum, rightSpectrum, record + 1, ref alignmentRetaken, logger))
            {
                record--;
                continue;
            }

            // Discarded: against the synthesised chirp what comes back is the record's arbitrary
            // start point in the periodic stimulus, not a delay. Only the gain estimator's is real,
            // because both of its spectra come from the same capture and the rotation cancels.
            left.Add(reference, leftSpectrum);
            right.Add(reference, rightSpectrum);
            double? delaySamples = gain?.Add(rightSpectrum, leftSpectrum);

            lock (_stateLock)
            {
                _averagesTaken = record + 1;
                _latencySamples = delaySamples;
            }

            BroadcastProgress(record + 1, request.AverageCount, FrequencyResponsePhase.Measuring);
        }

        var results = (generatorAmpDbv, left.Complete(), right.Complete(), gain?.Complete());
        var effective = EffectiveRequest(request);
        var traces = ResponseCaptureSupport.BuildTraces(
            effective, results.Item1, DisplayColumns, results.Item2, results.Item3, results.Item4);

        // Was the reference input carrying anything at all? Before the residual, which is gated on
        // it: a reading taken off an unconnected input is the way that measurement goes wrong.
        // Named for what it is rather than "reference": the chirp's own reference spectrum is a
        // local in this method already, and the two are nothing to do with each other.
        var referenceCheck = ResponseCaptureSupport.CheckReferenceChannel(effective, results.Item3);
        ResponseCaptureSupport.LogReferenceChannel(logger, referenceCheck);

        // Read off the finished estimates, once per pass. It is a reading *of* the measurement, not
        // a parameter of it, so it does not belong in BuildTraces -- which ApplyBandwidthReference
        // calls again on the same results, where re-fitting would spend the work for an answer that
        // cannot have changed.
        var residual = ResponseCaptureSupport.EstimateDriftResidual(effective, results.Item2, results.Item3, referenceCheck, logger);
        ResponseCaptureSupport.LogDriftResidual(logger, residual);

        lock (_stateLock)
        {
            _lastResults = results;
            _driftResidual = residual;
            _reference = referenceCheck;
        }

        // The warning line describes the pass on screen, so it is rebuilt every pass: the floor
        // warning the run started with, and this pass's records that broke twice.
        lock (_stateLock)
            _warning = ResponseCaptureSupport.JoinWarnings(_floorWarning, ResponseCaptureSupport.BrokenRecordsWarning(brokenRecords, request.AverageCount));

        return (traces, peakDbv);
    }

    /// <summary>
    /// Measures the input range this DUT needs, for the input-voltage mode where nothing is known
    /// about what comes back: park on the least sensitive range, play the chirp at the real
    /// generator level, capture once, and pick the range from the peak. This is the previous app's
    /// <c>DetermineAttenuationForGeneratorVoltageWithChirp</c>, which starts at
    /// <c>MAXIMUM_DEVICE_ATTENUATION</c> for the same reason — guessing low on an unknown DUT clips,
    /// and a clipped probe reads a peak that is a property of the range rather than of the signal.
    ///
    /// <para>Why this exists at all: without it the run starts at whatever range the previous
    /// measurement left behind and lets the device's own ranger walk there. That works, but every
    /// step it takes mid-record punches a ~110 ms hole in the sample stream (quiesce plus relay
    /// settle) and forces the record to be re-captured. Arriving on the right range costs one short
    /// capture instead.</para>
    /// </summary>
    private async Task<double> ProbeInputRangeAsync(
        FrequencyResponseRequest request, double generatorAmpDbv, CancellationToken ct)
    {
        var ranges = session.Capabilities.InputRangesDbv;

        SetPhase(FrequencyResponsePhase.DeterminingRange);
        BroadcastProgress(0, 1, FrequencyResponsePhase.DeterminingRange);

        int probeFftSize = Math.Min(ProbeFftSize, request.FftSize);

        // Least sensitive range first. An unknown DUT can be doing anything, and a probe that clips
        // reads a peak that is a property of the range rather than of the signal — which would then
        // choose that same range again and stay wrong.
        await ApplyInputRangeAsync(ranges.Max(), ct);

        pipeline.Options = pipeline.Options with { FftSize = probeFftSize };
        await ResponseCaptureSupport.ConfigureAndCaptureProbeAsync(
            session, pipeline, ResponseCaptureSupport.BuildGenerator(request, generatorAmpDbv, probeFftSize),
            () => WaitForCaptureAsync(request, probeFftSize, ct), ct);

        double peakDbv = ResponseCaptureSupport.PeakDbv(pipeline.LatestSnapshots());

        pipeline.Options = pipeline.Options with { FftSize = request.FftSize };

        double selected = InputRangeSelector.For(ranges, peakDbv);
        logger.LogInformation(
            "Input-range probe measured a peak of {PeakDbv:0.##} dBV at {GenDbv:0.##} dBV generator; input range {RangeDbv:0.#} dBV",
            peakDbv, generatorAmpDbv, selected);

        return selected;
    }

    private async Task ApplyInputRangeAsync(double rangeDbv, CancellationToken ct)
    {
        if (Math.Abs(rangeDbv - session.InputRangeDbv) <= ResponseCaptureSupport.RangeEpsilonDb)
            return;

        await session.SetInputRangeAsync(rangeDbv, ct);
    }

    /// <summary>
    /// Pipeline settings for a chirp capture. Three of these differ from every other measurement in
    /// the app and each is load-bearing — see the type remarks for the window, and
    /// <see cref="SpectrumPipelineOptions.RetainComplexSpectrum"/> for the phase.
    /// </summary>
    private static SpectrumPipelineOptions BuildOptions(SpectrumPipelineOptions current, FrequencyResponseRequest request) =>
        current with
        {
            FftSize = request.FftSize,

            // Exact for a stimulus that is periodic in the record; anything else is wrong here.
            Window = WindowType.Rectangular,

            // The runner averages the records itself, in the complex domain and after removing each
            // one's own rotation. The pipeline's averager works on magnitudes, which would throw
            // away the phase this measurement is built on -- and averaging magnitudes across records
            // would also make the coherence figure meaningless, since it needs the cross-spectra.
            Averaging = AveragingMode.Off,
            AverageCount = 1,
            AverageHopFraction = 0.0,

            // Both channels always: the right one is either the reference or a trace in its own
            // right, and the two must come from the same instant either way.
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

            // Nothing here reads a preview, and at this FFT size it is not free.
            CapturePreview = false,
        };

    /// <summary>
    /// The generator level to measure at. For <see cref="ThdSweepLevelMode.GeneratorVoltage"/>
    /// ("Input voltage" in the UI) the entered level is the answer. For
    /// <see cref="ThdSweepLevelMode.OutputVoltage"/> it is solved by probing, exactly as the previous
    /// app did (<c>QaLibrary.DetermineGenAmplitudeByOutputAmplitudeWithChirp</c>): play a chirp,
    /// read the peak that comes back, correct the generator by the shortfall in dB, repeat.
    /// </summary>
    private async Task<double> ResolveGeneratorAmplitudeAsync(
        FrequencyResponseRequest request, CancellationToken ct, double startDbv = ProbeStartDbv)
    {
        if (!request.SolvesGeneratorLevel)
            return request.LevelDbv;

        SetPhase(FrequencyResponsePhase.DeterminingLevel);

        double target = request.LevelDbv;
        double amplitude = startDbv;

        // A short record: the probe wants a peak level, not resolution, and at the full size each
        // pass would cost seconds.
        int probeFftSize = Math.Min(ProbeFftSize, request.FftSize);

        bool ceilingAsked = false;

        for (int pass = 0; pass < MaxProbeIterations; pass++)
        {
            ct.ThrowIfCancellationRequested();
            SetGeneratorAmpDbv(amplitude);
            BroadcastProgress(pass, MaxProbeIterations, FrequencyResponsePhase.DeterminingLevel);

            pipeline.Options = pipeline.Options with { FftSize = probeFftSize };
            await ResponseCaptureSupport.ConfigureAndCaptureProbeAsync(
                session, pipeline, ResponseCaptureSupport.BuildGenerator(request, amplitude, probeFftSize),
                () => WaitForCaptureAsync(request, probeFftSize, ct), ct);

            var probeReference = ResponseCaptureSupport.BuildReferenceSpectrum(_fft, request, amplitude, probeFftSize);
            var (probeLeft, _) = ResponseCaptureSupport.RequireBothChannels(pipeline.LatestSnapshots(), probeFftSize, "frequency-response");

            // The DUT's level at the bandwidth reference -- the passband median by default, the peak
            // under that mode -- so the target names the level where the corners are measured from.
            double gainDb = ResponseCaptureSupport.ProbeGainDb(probeReference, probeLeft, probeFftSize, request, out bool fellBack);
            if (double.IsNaN(gainDb))
                throw new InvalidOperationException("The level probe measured no signal — check the DUT is connected and powered.");

            if (fellBack && pass == 0)
            {
                logger.LogWarning(
                    "The reference band {LowHz:0}-{HighHz:0} Hz holds no bin of the level probe's record; "
                        + "the output level is being set against the whole-band median instead",
                    request.BandwidthReferenceLowHz, request.BandwidthReferenceHighHz);
            }

            // What a sine at the generator's level would produce at the DUT's output. Deconvolving
            // is what makes this a *level* rather than a bin: a chirp spreads its energy over
            // thousands of bins, so any single bin of the raw spectrum sits far below the sweep's
            // own amplitude. Reading one and correcting toward the target drives the generator up
            // by that whole difference -- measured here as 14 dB too high before this changed.
            // (The previous app read a peak bin and was right to, because the level it read came
            // back from the QA40x application already deconvolved.)
            double measuredDbv = amplitude + gainDb;

            logger.LogInformation(
                "Level probe iteration {Pass}: generator {Amplitude:0.##} dBV, gain at the {Reference} {GainDb:0.##} dB, "
                    + "measured {MeasuredDbv:0.##} dBV against a target of {Target:0.##} dBV",
                pass, amplitude, DescribeReference(request), gainDb, measuredDbv, target);

            double shortfall = target - measuredDbv;
            if (Math.Abs(shortfall) <= ProbeToleranceDb)
                break;

            // A demand for more level than the generator has is not acted on the first time it
            // appears -- one capture that read as silence used to end the probe here, clamping to the
            // maximum and running the whole measurement at full output off a single bad record. See
            // ResponseCaptureSupport.CorrectProbeAmplitude.
            var (corrected, outcome) = ResponseCaptureSupport.CorrectProbeAmplitude(
                amplitude, shortfall, ceilingAsked, request.GeneratorCeilingDbv, MinGeneratorDbv);
            amplitude = corrected;

            if (outcome == ResponseCaptureSupport.ProbeCorrection.BelowFloor)
            {
                // The floor rather than the ceiling, so the fault is a DUT with too much gain for an
                // output-referred target -- a preamp asked for a few millivolts out. One message for
                // all four probes, which is also what fixes it naming no lever; see
                // OutputLevelReach.FloorMessage.
                throw new InvalidOperationException(OutputLevelReach.FloorMessage(
                    target, request.LevelUnit, request.LoadOhms, MinGeneratorDbv,
                    OutputLevelReach.ResponseGeneratorModeLabel));
            }

            if (outcome == ResponseCaptureSupport.ProbeCorrection.AcceptCeiling)
            {
                // At the ceiling with nothing left to correct with, so the shortfall is a fact
                // about the DUT: short of 80 % of what was asked for, the run stops rather than
                // measuring something other than the level requested. See OutputLevelReach.
                if (!OutputLevelReach.Reached(target, measuredDbv, request.LevelUnit))
                {
                    throw new InvalidOperationException(
                        OutputLevelReach.Message(target, measuredDbv, request.LevelUnit, request.LoadOhms, request.GeneratorCeilingDbv));
                }

                logger.LogWarning(
                    "The requested output level of {Target:0.##} dBV needs more than the {Max:0.##} dBV the generator can produce; "
                        + "measuring at {Max:0.##} dBV instead",
                    target, request.GeneratorCeilingDbv, request.GeneratorCeilingDbv);
                break;
            }

            // Set only when the ceiling was asked for, so a reading that comes back in range clears
            // it and a later, genuine ceiling still gets its own confirmation.
            ceilingAsked = outcome == ResponseCaptureSupport.ProbeCorrection.ConfirmCeiling;
        }

        // Back to the measurement size before the caller arms its first real record.
        pipeline.Options = pipeline.Options with { FftSize = request.FftSize };
        return amplitude;
    }

    private static string DescribeReference(FrequencyResponseRequest request) =>
        request.BandwidthReference == BandwidthReferenceMode.Peak
            ? "peak"
            : $"{request.BandwidthReferenceLowHz:0}-{request.BandwidthReferenceHighHz:0} Hz median";

    private async Task WaitForCaptureAsync(FrequencyResponseRequest request, int fftSize, CancellationToken ct)
    {
        var timeout = ResponseCaptureSupport.CaptureTimeout(request.SampleRateHz, fftSize, session.CaptureDelayMs, session.StreamSettleMs);
        long deadline = Environment.TickCount64 + (long)timeout.TotalMilliseconds;

        while (!pipeline.SingleShotComplete)
        {
            ct.ThrowIfCancellationRequested();

            if (Environment.TickCount64 > deadline)
            {
                throw new TimeoutException(
                    $"A frequency-response record did not complete within {timeout.TotalSeconds:0.0} s. "
                        + "The device may have stopped streaming.");
            }

            await Task.Delay(CapturePollInterval, ct).ConfigureAwait(false);
        }
    }

    private void BroadcastProgress(int taken, int total, FrequencyResponsePhase phase)
    {
        double generatorAmpDbv;
        bool warningChanged;
        lock (_stateLock)
        {
            generatorAmpDbv = _generatorAmpDbv;
            warningChanged = _warningBroadcast.Changed(_warning);
        }

        hub.Broadcast(StreamFrame.EncodeFrequencyResponseProgress(
            taken, total, phase, generatorAmpDbv, warningChanged: warningChanged));
    }

    private void SetPhase(FrequencyResponsePhase phase, string? error = null)
    {
        lock (_stateLock)
        {
            _phase = phase;
            _error = error;
        }
    }

    private void SetGeneratorAmpDbv(double dbv)
    {
        lock (_stateLock)
            _generatorAmpDbv = dbv;
    }
}
