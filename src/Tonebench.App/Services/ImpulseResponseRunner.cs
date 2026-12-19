using System.Numerics;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Device;
using Tonebench.Dsp;
using Tonebench.Dsp.Fft;

namespace Tonebench.App.Services;

/// <summary>
/// Measures a DUT's impulse response with an exponential chirp, and reads the things only an
/// impulse response can give: a gated (reflection-free) magnitude and phase, and the DUT's harmonic
/// distortion against frequency.
///
/// <para><b>It is the same acquisition as <see cref="FrequencyResponseRunner"/>.</b> Same periodic
/// sweep, same rectangular window, same level and range probes — everything shared and pure lives in
/// <see cref="ResponseCaptureSupport"/>. What differs is what happens to the estimate afterwards:
/// the frequency-response run reads magnitude and phase off H and throws the impulse response away,
/// while this one keeps it, gates it to a user-chosen span, and mines the stretch of record the
/// other measurement deliberately discards.</para>
///
/// <para><b>Two gates, and they are not the same gate.</b>
/// <see cref="ImpulseResponseRequest.SweepGate"/> is fixed by the sweep geometry and exists to
/// delete the harmonic packets; <see cref="ImpulseResponseRequest.GatePreMs"/> and
/// <see cref="ImpulseResponseRequest.GatePostMs"/> are the user's, and are about reflections and
/// frequency resolution. The second is always a subset of the first, which
/// <see cref="ImpulseResponseRequest.Validate"/> enforces. See <see cref="ImpulseWindow"/>.</para>
///
/// <para>The control flow below — and in particular the <c>finally</c> — is a deliberate copy of
/// <see cref="FrequencyResponseRunner"/>'s rather than a shared base, for the reasons set out in
/// <see cref="ResponseCaptureSupport"/>.</para>
/// </summary>
public sealed class ImpulseResponseRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    ILoopbackReferenceStore referenceStore,
    ILogger<ImpulseResponseRunner> logger) : IMeasurementRun
{
    /// <summary>Columns per magnitude/phase trace — the same as the frequency response's, because they are the same curves.</summary>
    public const int DisplayColumns = 1600;

    /// <summary>
    /// Columns per impulse trace. More than a spectrum gets: an impulse response is a waveform whose
    /// point is its single-sample excursions, and it is drawn on a linear axis where every column is
    /// the same width.
    /// </summary>
    public const int ImpulseDisplayColumns = 2000;

    /// <summary>Where the output-referred level probe starts. From the previous app; its ceiling is the bench's own, <see cref="ImpulseResponseRequest.GeneratorCeilingDbv"/>.</summary>
    private const double ProbeStartDbv = -40.0;

    private const double MinGeneratorDbv = -60.0;

    /// <summary>How close the probe has to get before it stops correcting.</summary>
    private const double ProbeToleranceDb = 0.5;

    private const int MaxProbeIterations = 4;

    /// <summary>FFT size the probe runs at. Short on purpose: the probe needs one level, not resolution.</summary>
    private const int ProbeFftSize = 16384;

    private static readonly TimeSpan CapturePollInterval = TimeSpan.FromMilliseconds(20);


    /// <summary>How far a loopback calibration's median in-band gain may sit from unity before it is refused.</summary>
    private const double ReferenceUnityToleranceDb = 3.0;

    /// <summary>And how coherent it has to be. A calibration is a straight wire; anything less is a mistake worth catching.</summary>
    private const double ReferenceMinCoherence = 0.99;

    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    /// <summary>For the reference spectra and the estimators, all at the analysis size.</summary>
    private readonly IFftBackend _fft = new FftFlatBackend();

    /// <summary>
    /// Its own backend for the packet extractor, which transforms at several shorter lengths. Both
    /// implementations cache one scratch array sized to the last call, so sharing would reallocate
    /// on every switch.
    /// </summary>
    private readonly IFftBackend _packetFft = new FftFlatBackend();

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
    private string? _warning;

    // The start's own warning, which every pass's line begins with -- the frequency response's
    // field of the same name. Until 2026-12-05 a raised start was only logged here.
    private string? _floorWarning;
    private ImpulseReferenceMode _referenceMode;
    private string? _referenceName;
    private double _gatePreMs;
    private double _gatePostMs;
    private double _gateResolutionHz;

    private List<FrequencyResponseTrace> _traces = [];
    private List<ImpulseTrace> _impulses = [];
    private List<HarmonicCurve> _harmonics = [];
    private ImpulseResponseRequest? _lastRequest;

    /// <summary>
    /// The finished left-channel estimate and impulse response of the most recent pass, kept for the
    /// save path and for the loopback capture's sanity check. Not part of the status — the full
    /// arrays are up to a megabyte and are not a thing to poll.
    /// </summary>
    private FrequencyResponseResult? _lastLeftResult;

    private ImpulseResponseResult? _lastLeftImpulse;

    /// <summary>
    /// How much clock drift the run on screen still shows — see
    /// <see cref="ResponseCaptureSupport.EstimateDriftResidual"/>, and
    /// <see cref="FrequencyResponseRunner"/>'s own field for why it is stored rather than derived
    /// on every status read.
    /// </summary>
    private DriftResidualReading? _driftResidual;

    /// <summary>What the reference input was carrying — <see cref="FrequencyResponseRunner"/>'s own field.</summary>
    private ReferenceChannelReading? _reference;

    /// <summary>
    /// The runs of the measurements switched away from — see <see cref="SwitchOwner"/>, and
    /// <see cref="ThdSweepRunner.SwitchOwner"/> for the whole reasoning. Four, and the bound matters
    /// most here: a parked run holds a whole impulse response, which is an <c>FftSize</c> array of
    /// doubles and up to a megabyte on its own.
    /// </summary>
    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    /// <summary>The request the most recent run used. Saving needs the as-run configuration, not whatever the panel shows now.</summary>
    public ImpulseResponseRequest? LastRequest => _lastRequest;

    /// <summary>The most recent pass's gated left impulse response, or null if nothing has been measured.</summary>
    public ImpulseResponseResult? LastImpulse => _lastLeftImpulse;

    /// <summary>
    /// A cumulative spectral decay read off the impulse response currently on screen.
    ///
    /// <para><b>Computed on demand rather than with the measurement</b>, and that is what makes the
    /// two decay views usable at all: every one of their settings is an analysis choice, not an
    /// acquisition one, so changing a transform length or a block count has to redraw from the
    /// record already captured instead of asking for another sweep. The same record answers as many
    /// different questions as are put to it.</para>
    /// </summary>
    /// <exception cref="InvalidOperationException">Nothing has been measured yet.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The settings do not describe a surface this record can support.</exception>
    public Task<DecaySurface> ComputeCumulativeSpectralDecayAsync(CsdSettings settings, CancellationToken ct)
    {
        var (impulse, request) = RequireLastImpulse();

        // Off the request thread: a long transform times a hundred blocks is not instant, and a
        // status poll has to stay answerable while it runs. Its own FFT backend for the same reason
        // — the backends cache one scratch array sized to the last call, so sharing `_fft` with a
        // measurement running concurrently would have the two overwrite each other's.
        return Task.Run(
            () => CumulativeSpectralDecay.Compute(
                impulse.Gated, impulse.PeakIndex, request.SampleRateHz,
                AvailablePostSamples(request), settings, new FftFlatBackend(),
                AvailablePreSamples(request)),
            ct);
    }

    /// <summary>
    /// A burst decay read off the impulse response currently on screen. See
    /// <see cref="ComputeCumulativeSpectralDecayAsync"/> for why this is computed on demand.
    /// </summary>
    /// <exception cref="InvalidOperationException">Nothing has been measured yet.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The settings do not describe a surface this record can support.</exception>
    public Task<DecaySurface> ComputeBurstDecayAsync(BurstDecaySettings settings, CancellationToken ct)
    {
        var (impulse, request) = RequireLastImpulse();

        // Rather more than not instant: a two-period wavelet at the bottom of the band is tens of
        // thousands of taps, and there is one convolution per analysis frequency. It parallelises
        // inside, which is the other reason it must not run on the request thread.
        return Task.Run(
            () => BurstDecay.Compute(
                impulse.Gated, impulse.PeakIndex, request.SampleRateHz,
                AvailablePostSamples(request), settings),
            ct);
    }

    /// <summary>
    /// The step response of the impulse on screen, with its rise, overshoot and settling — computed on
    /// demand from the full-resolution sweep-gated impulse, for the reason the decay surfaces are: the
    /// client holds only the drawn columns, and a running sum of those would be the sum of a picture.
    /// </summary>
    /// <exception cref="InvalidOperationException">Nothing has been measured yet.</exception>
    public Task<StepResponseResult> ComputeStepResponseAsync(CancellationToken ct)
    {
        var (impulse, request) = RequireLastImpulse();
        var (lowHz, _) = StimulusBand(request);
        return Task.Run(
            () => StepResponse.Compute(
                impulse.Gated, impulse.PeakIndex, request.SampleRateHz,
                AvailablePreSamples(request), AvailablePostSamples(request), lowHz),
            ct);
    }

    /// <summary>
    /// Reverberation time, clarity and definition of the impulse on screen, broadband and per octave
    /// — see <see cref="EnergyDecay"/>. On demand, from the sweep-gated impulse, like the step.
    /// </summary>
    /// <exception cref="InvalidOperationException">Nothing has been measured yet.</exception>
    public Task<EnergyDecayResult> ComputeEnergyDecayAsync(CancellationToken ct)
    {
        var (impulse, request) = RequireLastImpulse();
        var (lowHz, highHz) = StimulusBand(request);
        return Task.Run(
            () => EnergyDecay.Compute(
                impulse.Gated, impulse.PeakIndex, request.SampleRateHz,
                AvailablePreSamples(request), AvailablePostSamples(request), lowHz, highHz, new FftFlatBackend()),
            ct);
    }

    /// <summary>
    /// The band the stimulus reached, which is the band a step or a decay can say anything about: the
    /// chirp's start and end, or a noise sequence's cut-off and the analysed top.
    /// </summary>
    private static (double LowHz, double HighHz) StimulusBand(ImpulseResponseRequest request) =>
        request.Stimulus == ResponseStimulus.Chirp
            ? (request.ChirpStartHz, request.ChirpEndHz)
            : (request.NoiseCutoffHz, 0.45 * request.SampleRateHz);

    /// <summary>The same band for a stored result, from the run settings it stores.</summary>
    public static (double LowHz, double HighHz) StoredStimulusBand(ImpulseResponseParameters parameters, double sampleRateHz)
    {
        bool chirp = parameters.Stimulus is null
            || string.Equals(parameters.Stimulus, nameof(ResponseStimulus.Chirp), StringComparison.Ordinal);
        return chirp
            ? (parameters.ChirpStartHz, FrequencyResponseRequest.ChirpEndFor(sampleRateHz, parameters.GeneratorSampleRateHz ?? 0.0))
            : (parameters.NoiseCutoffHz ?? 5.0, 0.45 * sampleRateHz);
    }

    /// <summary>
    /// How far past the impulse a <i>stored</i> record is the DUT rather than an edge — the same bound
    /// <see cref="AvailablePostSamples"/> applies to the live one, rebuilt from the run settings the
    /// result stores (the sweep gate is fixed by the sweep geometry, which those settings name), and
    /// further bounded by what was stored: the row keeps a window centred on the peak, and past its
    /// end there is nothing, which a decay analysis would read as a perfect decay.
    /// </summary>
    public static int StoredAvailablePostSamples(StoredImpulseTrace stored, ImpulseResponseParameters parameters)
    {
        var gate = StoredSweepGate(parameters);
        int fromGate = Math.Max(0, gate.PostSamples - gate.TaperSamples);
        int fromRow = Math.Max(0, stored.Ir.Length - stored.PeakIndex - 1);
        return Math.Min(fromGate, fromRow);
    }

    /// <summary>
    /// The same bound in front of the impulse — see <see cref="AvailablePreSamples"/>, and bounded
    /// by the stored row as well, which keeps only a window either side of the peak.
    /// </summary>
    public static int StoredAvailablePreSamples(StoredImpulseTrace stored, ImpulseResponseParameters parameters)
    {
        var gate = StoredSweepGate(parameters);
        return Math.Min(Math.Max(0, gate.PreSamples - gate.TaperSamples), Math.Max(0, stored.PeakIndex));
    }

    internal static ImpulseGate StoredSweepGate(ImpulseResponseParameters parameters)
    {
        double sampleRateHz = parameters.FrequencySpanHz * 2.0;
        int fftSize = (int)Math.Round(sampleRateHz / FrequencyResponseRequest.BaseBinHz) * Math.Max(1, parameters.ResolutionMultiplier);

        // A noise stimulus keeps the whole period, where a sweep's gate stops short of the harmonic
        // packets -- the same branch ImpulseResponseRequest.SweepGate takes.
        if (!string.Equals(parameters.Stimulus, nameof(ResponseStimulus.Chirp), StringComparison.Ordinal)
            && parameters.Stimulus is not null)
        {
            return ImpulseGate.ForNoise(fftSize);
        }

        // Through the split bench's ceiling, as the run's own gate was: on a bench whose generator
        // is the slower half the sweep ended lower, which moves the harmonic packets and so the gate.
        double chirpEndHz = FrequencyResponseRequest.ChirpEndFor(sampleRateHz, parameters.GeneratorSampleRateHz ?? 0.0);
        return ImpulseGate.ForSweep(fftSize, Math.Max(parameters.ChirpStartHz, 0.1), chirpEndHz);
    }

    /// <summary>The measured impulse and the settings that produced it, or a message saying there is none.</summary>
    private (ImpulseResponseResult Impulse, ImpulseResponseRequest Request) RequireLastImpulse()
    {
        ImpulseResponseResult? impulse;
        lock (_stateLock)
            impulse = _lastLeftImpulse;

        var request = _lastRequest;
        if (impulse is null || request is null)
            throw new InvalidOperationException("Nothing has been measured yet — run an impulse response first.");

        return (impulse, request);
    }

    /// <summary>
    /// How far past the impulse the record is the DUT rather than the sweep gate's own edge. The
    /// taper is excluded, not just the cut: a decay analysis reading across a raised-cosine edge
    /// measures the edge.
    /// </summary>
    private static int AvailablePostSamples(ImpulseResponseRequest request)
    {
        var gate = request.SweepGate;
        return Math.Max(0, gate.PostSamples - gate.TaperSamples);
    }

    /// <summary>
    /// And how much of it is the DUT <i>before</i> the impulse, which is what bounds a cumulative
    /// spectral decay's head start. The taper is excluded for the same reason, and on a sweep this
    /// is the stretch between the impulse and the gate's leading edge — half way back to the
    /// second-harmonic packet, so a few milliseconds at any ordinary setting and tens of them at a
    /// long record.
    /// </summary>
    private static int AvailablePreSamples(ImpulseResponseRequest request)
    {
        var gate = request.SweepGate;
        return Math.Max(0, gate.PreSamples - gate.TaperSamples);
    }

    /// <summary>
    /// Every phase in which this measurement is busy. <see cref="FrequencyResponsePhase.Analyzing"/>
    /// belongs here and in neither of the other runners' equivalents: the rule is that every phase a
    /// runner can <i>enter</i> must be in its own <c>Running</c>, or the run reads as finished the
    /// moment it begins. <c>RunnerPhaseCoverageTests</c> checks that mechanically.
    /// </summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingLevel
        or FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Measuring
        or FrequencyResponsePhase.Analyzing;

    public ImpulseResponseStatus Status
    {
        get
        {
            lock (_stateLock)
            {
                return new ImpulseResponseStatus(
                    Running, _phase, _continuous, _passesCompleted, _averagesTaken, _averageCount,
                    _generatorAmpDbv, _binHz, _sampleRateHz, _fftSize, _latencySamples, _error,
                    [.. _traces], [.. _impulses], [.. _harmonics],
                    _referenceMode, _referenceName, _gateResolutionHz, _gatePreMs, _gatePostMs,
                    _lastRequest?.Stimulus, _driftResidual, _reference, _warning);
            }
        }
    }

    /// <summary>
    /// Validates and starts a run in the background, returning as soon as its shape is known.
    /// </summary>
    /// <exception cref="InvalidOperationException">A run is already going, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not measurable.</exception>
    public Task<ImpulseResponseStarted> StartAsync(ImpulseResponseRequest request, CancellationToken ct) =>
        StartCoreAsync(request, loopbackReference: false, ct);

    /// <summary>
    /// <see cref="StartAsync"/>, and whether this run is a loopback reference capture. A reference
    /// is a measurement of the <i>analyzer</i>, which every later impulse measurement is divided by,
    /// so it is taken without the microphone correction: captured through one, it would carry the
    /// microphone's curve and cancel the correction on every measurement corrected with it.
    /// </summary>
    private async Task<ImpulseResponseStarted> StartCoreAsync(
        ImpulseResponseRequest request, bool loopbackReference, CancellationToken ct)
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

        // Raised to the analyzer's own floor if it has one -- see StimulusFloor. Before anything
        // derives from the start frequency, so the gate, the stimulus and the saved parameters all
        // describe the sweep that was actually played.
        (double clampedStartHz, string? floorWarning) = StimulusFloor.Clamp(
            request.ChirpStartHz, session.MinStimulusFrequencyHz, sweep: request.Stimulus == ResponseStimulus.Chirp);

        if (floorWarning is not null)
        {
            logger.LogInformation(
                "{Measurement}: start raised from {Requested:0.#} Hz to the analyzer's floor of {Floor:0.#} Hz",
                "Impulse response", request.ChirpStartHz, clampedStartHz);
            request = request with { ChirpStartHz = clampedStartHz };
        }

        // Resolved before anything is started, so a missing or mismatched calibration is a 400 on the
        // start request rather than a run that fails a minute in.
        LoopbackReference? loopback = null;
        string? loopbackName = null;
        if (request.ReferenceMode == ImpulseReferenceMode.StoredLoopback)
        {
            long id = request.ReferenceCalibrationId!.Value;
            var stored = await referenceStore.GetAsync(id, ct)
                ?? throw new ArgumentOutOfRangeException(
                    nameof(request), $"No loopback reference with id {id} exists.");

            stored.Reference.EnsureUsableAt(request.SampleRateHz);
            loopback = stored.Reference;
            loopbackName = stored.Info.Name;
        }

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("An impulse-response measurement is already running.");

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
                _warning = floorWarning;
                _floorWarning = floorWarning;
                _referenceMode = request.ReferenceMode;
                _referenceName = loopbackName;
                _gatePreMs = request.GatePreMs;
                _gatePostMs = request.GatePostMs;
                _gateResolutionHz = request.GateResolutionHz;
                _traces = [];
                _impulses = [];
                _harmonics = [];
                _lastLeftResult = null;
                _lastLeftImpulse = null;
                _driftResidual = null;
                _reference = null;
            }

            _lastRequest = request;

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, loopback, loopbackReference, cts.Token), CancellationToken.None);

            return new ImpulseResponseStarted(
                request.SampleRateHz, request.FftSize, request.BinHz, request.AverageCount,
                request.FftSize / request.SampleRateHz, request.Continuous, request.GateResolutionHz);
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

    /// <summary>Discards what is on screen and returns the emptied status.</summary>
    /// <exception cref="InvalidOperationException">A measurement is running.</exception>
    public ImpulseResponseStatus Clear()
    {
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Wait for the measurement to finish (or cancel it) before clearing.");

            _traces = [];
            _impulses = [];
            _harmonics = [];
            _lastLeftResult = null;
            _lastLeftImpulse = null;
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
            _warning = null;
            _floorWarning = null;

            return Status;
        }
    }

    /// <summary>
    /// Points the runner at the measurement now on screen — the impulse screen's counterpart of
    /// <see cref="FrequencyResponseRunner.SwitchOwner"/>, following
    /// <see cref="ThdSweepRunner.SwitchOwner"/>'s six rules unchanged.
    ///
    /// <para>The gated impulse goes with the traces, and it is the half that is easy to miss:
    /// <see cref="MeasurementSaveService.SaveImpulseResponseAsync"/> reads
    /// <see cref="LastImpulse"/> beside the status, and both decay surfaces are computed from it on
    /// demand — so a restored run without it would draw its curves and then refuse to save or to
    /// analyse, which is worse than the empty chart this replaces.</para>
    /// </summary>
    public ImpulseResponseStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return Status;

            var outcome = _parking.Switch(owner, SnapshotLiveState());
            if (!outcome.Changed)
                return Status;

            if (outcome.Adopted is { } parked)
                InstallLiveState(parked);
            else if (outcome.Cleared)
                ResetLiveState();

            return Status;
        }
    }

    /// <summary>
    /// The live slot as a <see cref="ParkedRun"/>, or null when nothing is on screen — the half of
    /// <see cref="SwitchOwner"/> that parks, shared with <see cref="CaptureReferenceAsync"/>. Call
    /// under <c>_stateLock</c>.
    /// </summary>
    private ParkedRun? SnapshotLiveState() =>
        _traces.Count == 0 && _impulses.Count == 0
            ? null
            : new ParkedRun(
                _phase, _continuous, _passesCompleted, _averagesTaken, _averageCount,
                _generatorAmpDbv, _binHz, _sampleRateHz, _fftSize, _latencySamples, _error,
                _referenceMode, _referenceName, _gatePreMs, _gatePostMs, _gateResolutionHz,
                _traces, _impulses, _harmonics, _lastLeftResult, _lastLeftImpulse, _lastRequest,
                _driftResidual, _reference, _warning);

    /// <summary>
    /// Puts a parked run back in the live slot — the half of <see cref="SwitchOwner"/> that adopts.
    /// Call under <c>_stateLock</c>.
    /// </summary>
    private void InstallLiveState(ParkedRun parked)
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
        _warning = parked.Warning;
        _referenceMode = parked.ReferenceMode;
        _referenceName = parked.ReferenceName;
        _gatePreMs = parked.GatePreMs;
        _gatePostMs = parked.GatePostMs;
        _gateResolutionHz = parked.GateResolutionHz;
        _traces = parked.Traces;
        _impulses = parked.Impulses;
        _harmonics = parked.Harmonics;
        _lastLeftResult = parked.LastLeftResult;
        _lastLeftImpulse = parked.LastLeftImpulse;
        _lastRequest = parked.LastRequest;
        _driftResidual = parked.DriftResidual;
        _reference = parked.Reference;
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
        // Fresh lists, never the parked ones emptied: the park holds these very references.
        _traces = [];
        _impulses = [];
        _harmonics = [];
        _lastLeftResult = null;
        _lastLeftImpulse = null;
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
        _referenceMode = ImpulseReferenceMode.None;
        _referenceName = null;
        _gatePreMs = 0.0;
        _gatePostMs = 0.0;
        _gateResolutionHz = 0.0;
        _lastRequest = null;
    }

    /// <summary>Everything a measurement switch has to carry — <see cref="Status"/>'s own fields, the as-run request, and the impulse the save path and both decay surfaces read.</summary>
    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, bool Continuous, int PassesCompleted, int AveragesTaken,
        int AverageCount, double GeneratorAmpDbv, double BinHz, double SampleRateHz, int FftSize,
        double? LatencySamples, string? Error, ImpulseReferenceMode ReferenceMode,
        string? ReferenceName, double GatePreMs, double GatePostMs, double GateResolutionHz,
        List<FrequencyResponseTrace> Traces, List<ImpulseTrace> Impulses,
        List<HarmonicCurve> Harmonics, FrequencyResponseResult? LastLeftResult,
        ImpulseResponseResult? LastLeftImpulse, ImpulseResponseRequest? LastRequest,
        DriftResidualReading? DriftResidual, ReferenceChannelReading? Reference, string? Warning);

    /// <summary>
    /// Captures the analyzer's own impulse response, for later division out of a measurement.
    ///
    /// <para>Its own entry point rather than a mode of <see cref="StartAsync"/>: it must not replace
    /// the traces on screen, it is a calibration rather than a result, and it is the only path with
    /// a physical precondition — the generator output has to be patched straight back to the
    /// analyzer input. That precondition is also why it sanity-checks what it captured before
    /// storing it: a calibration taken by accident through the DUT would divide the DUT out of every
    /// subsequent measurement, silently and plausibly.</para>
    ///
    /// <para><b>It runs through <see cref="StartAsync"/> all the same, which empties the live slot
    /// and writes its own traces, impulse and as-run request into it</b> — so the run on screen is
    /// snapshotted first and put back afterwards, whether the capture succeeded, was refused or
    /// was cancelled. Until 2026-12-05 it was not: the chart then showed the loopback in place of
    /// the measurement, and Save stored the calibration as that measurement's result.</para>
    /// </summary>
    public async Task<LoopbackReferenceInfo> CaptureReferenceAsync(
        ImpulseReferenceCaptureRequest request, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (string.IsNullOrWhiteSpace(request.Name))
            throw new ArgumentOutOfRangeException(nameof(request), "A loopback reference needs a name.");

        // The floor matters more here than on an ordinary run: a reference captured below it has the
        // analyzer's own high-pass in it, and that then divides into every measurement corrected
        // with it -- silently, and as though it were the DUT's.
        (double referenceStartHz, _) =
            StimulusFloor.Clamp(request.ChirpStartHz, session.MinStimulusFrequencyHz);

        var measurement = new ImpulseResponseRequest(
            request.FrequencySpanHz,
            request.ResolutionMultiplier,
            ThdSweepLevelMode.GeneratorVoltage,
            request.GeneratorLevelDbv,
            ThdSweepLevelUnit.Dbv,
            SmoothingDenominator: 0,
            AverageCount: Math.Max(ImpulseReferenceCaptureRequest.MinAverageCount, request.AverageCount),
            ReferenceMode: ImpulseReferenceMode.None,
            ReferenceCalibrationId: null,
            GatePreMs: ImpulseResponseRequest.DefaultGatePreMs,
            GatePostMs: ImpulseResponseRequest.DefaultGatePostMs,
            GateWindow: WindowType.Hann,
            ExtractHarmonics: false,
            MaxHarmonicOrder: ImpulseResponseRequest.DefaultMaxHarmonicOrder,
            Continuous: false,
            ChirpStartHz: referenceStartHz);

        ParkedRun? onScreen;
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("A measurement is already running.");

            onScreen = SnapshotLiveState();
        }

        FrequencyResponseResult? result;
        ImpulseResponseResult? impulse;
        FrequencyResponsePhase phase;
        string? error;

        // Set only once StartAsync has accepted the capture: a start refused because another run
        // got in first has replaced nothing, and restoring then would write over that run's slot.
        bool started = false;
        try
        {
            await StartCoreAsync(measurement, loopbackReference: true, ct);
            started = true;

            var runTask = _runTask;
            if (runTask is not null)
                await runTask.ConfigureAwait(false);
        }
        finally
        {
            lock (_stateLock)
            {
                result = _lastLeftResult;
                impulse = _lastLeftImpulse;
                phase = _phase;
                error = _error;

                if (started && !Running)
                {
                    if (onScreen is not null)
                        InstallLiveState(onScreen);
                    else
                        ResetLiveState();
                }
            }
        }

        if (phase != FrequencyResponsePhase.Finished || result is null || impulse is null)
            throw new InvalidOperationException(error ?? "The loopback capture did not complete.");

        VerifyLooksLikeALoopback(measurement, result);

        var reference = LoopbackReference.Capture(impulse, measurement.SampleRateHz);

        logger.LogInformation(
            "Loopback reference '{Name}' captured at {SampleRateHz:0} Hz: {Samples} samples, "
                + "analyzer round trip {Delay:0.0} samples",
            request.Name, measurement.SampleRateHz, reference.Ir.Length, reference.RemovedDelaySamples);

        return await referenceStore.SaveAsync(
            request.Name,
            reference,
            measurement.ChirpStartHz,
            measurement.ChirpEndHz,
            measurement.FftSize,
            session.Info?.SerialNumber,
            session.Info?.IsSimulated ?? false,
            ct);
    }

    /// <summary>
    /// Refuses a calibration that is not a straight wire. The two checks catch the two ways this
    /// goes wrong in practice: a DUT still in the path (gain nowhere near unity) and nothing in the
    /// path at all or a bad connection (no coherence).
    /// </summary>
    private static void VerifyLooksLikeALoopback(ImpulseResponseRequest request, FrequencyResponseResult result)
    {
        double binHz = request.BinHz;
        int firstBin = Math.Max(1, (int)Math.Ceiling(request.AnalysisLowHz / binHz));
        int lastBin = Math.Min(result.Magnitude.Length - 1, (int)Math.Floor(request.AnalysisHighHz / binHz));

        if (lastBin <= firstBin)
            throw new InvalidOperationException("The loopback capture measured no usable band.");

        var gains = new List<double>(lastBin - firstBin + 1);
        double worstCoherence = 1.0;
        for (int k = firstBin; k <= lastBin; k++)
        {
            gains.Add(FrequencyResponseEstimator.ToDb(result.Magnitude[k]));
            worstCoherence = Math.Min(worstCoherence, result.Coherence[k]);
        }

        gains.Sort();
        double medianDb = gains[gains.Count / 2];

        if (Math.Abs(medianDb) > ReferenceUnityToleranceDb)
        {
            throw new InvalidOperationException(
                $"That does not look like a loopback: the median gain was {medianDb:0.0} dB, not unity. "
                    + "Patch the generator output straight to the analyzer input, with the DUT out of the path.");
        }

        if (worstCoherence < ReferenceMinCoherence)
        {
            throw new InvalidOperationException(
                $"The loopback capture was too noisy to use as a calibration (coherence fell to {worstCoherence:0.000}). "
                    + "Check the connection and try again.");
        }
    }

    private async Task RunAsync(
        ImpulseResponseRequest request, LoopbackReference? loopback, bool loopbackReference, CancellationToken ct)
    {
        var acquisition = request.AsAcquisition();
        var savedOptions = pipeline.Options;
        bool startedAcquisition = false;
        bool stepDownSuppressed = false;
        bool ownsInputRange = false;

        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;

        int passes = 0;

        try
        {
            logger.LogInformation(
                "Impulse response starting: span {SpanHz:0} Hz ({SampleRateHz:0} Hz sample rate), {FftSize} points "
                    + "({BinHz:0.00} Hz per bin, {RecordSeconds:0.000} s per record), {Averages} averages, "
                    + "level {LevelValue:0.###} {LevelUnit} ({LevelMode}), reference {ReferenceMode}, "
                    + "gate -{GatePre:0.##}/+{GatePost:0.##} ms ({GateHz:0.#} Hz limit)",
                request.FrequencySpanHz, request.SampleRateHz, request.FftSize, request.BinHz,
                request.FftSize / request.SampleRateHz, request.AverageCount, request.LevelValue,
                request.LevelUnit, request.LevelMode, request.ReferenceMode,
                request.GatePreMs, request.GatePostMs, request.GateResolutionHz);

            pipeline.Options = BuildOptions(savedOptions, request, loopbackReference);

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
                // Step-up stays live throughout as the clip backstop.
                session.SetAutoRangeStepDownEnabled(false);
                stepDownSuppressed = true;
            }

            // Output-referred modes range from the target before probing the level, and measure the
            // range afterwards; input-referred modes only measure it. The frequency response's order
            // exactly, through the one copy of it -- this runner predicted the range and never
            // measured it, so a DUT whose peak sits above its passband level (a phono stage) ran
            // its first pass clipped. See ResponseCaptureSupport.SettleOutputReferredAsync.
            double generatorAmpDbv;
            if (request.SolvesGeneratorLevel)
            {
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
                generatorAmpDbv = request.LevelDbv;
                SetGeneratorAmpDbv(generatorAmpDbv);
                if (ownsInputRange)
                    await ApplyInputRangeAsync(await ProbeInputRangeAsync(request, generatorAmpDbv, ct), ct);
            }

            SetPhase(FrequencyResponsePhase.Measuring);

            var reference = ResponseCaptureSupport.BuildReferenceSpectrum(_fft, acquisition, generatorAmpDbv);

            // The calibration is folded into the *reference* rather than divided out of the response
            // afterwards. Three things follow from that and all of them are wanted: H1 then yields
            // H_dut directly, the estimator's own regulariser bounds the corrected reference's
            // near-zero bins (a later division would need a second one), and the anti-distortion gate
            // is applied to an already-corrected impulse response rather than to one still carrying
            // the analyzer's response.
            if (loopback is not null)
            {
                var href = loopback.SpectrumFor(request.FftSize, _fft);
                for (int k = 0; k < reference.Length; k++)
                    reference[k] *= href[k];
            }

            var generator = ResponseCaptureSupport.BuildGenerator(acquisition, generatorAmpDbv);

            // Configured once for the whole run, not once per pass: in continuous mode the stimulus
            // never changes between passes, so re-applying it would flush and discard a queue depth
            // of good audio on every repeat for nothing.
            bool generatorConfigured = false;

            do
            {
                ct.ThrowIfCancellationRequested();

                var pass = await MeasureOnceAsync(request, generatorAmpDbv, reference, generator, generatorConfigured, ct);
                generatorConfigured = true;
                passes++;

                // Down on the pass's own peak, up only by probing again -- see
                // ResponseCaptureSupport.NextContinuousRange. Stepping up from a clipped peak walked
                // one rung per pass.
                if (request.Continuous && ownsInputRange)
                {
                    if (ResponseCaptureSupport.NextContinuousRange(session.Capabilities.InputRangesDbv, session.InputRangeDbv, pass.PeakDbv) is { } rangeDbv)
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
                    _traces = pass.Traces;
                    _impulses = pass.Impulses;
                    _harmonics = pass.Harmonics;
                    _lastLeftResult = pass.LeftResult;
                    _lastLeftImpulse = pass.LeftImpulse;
                    _driftResidual = pass.DriftResidual;
                    _reference = pass.Reference;
                    _passesCompleted = passes;
                }

                if (passes == 1)
                {
                    logger.LogInformation(
                        "Impulse response measured: {Averages} records, {Delay}, gate keeps {Samples} samples "
                            + "({GateHz:0.#} Hz resolution limit), {Harmonics} harmonic curves{Continuing}",
                        request.AverageCount,
                        _latencySamples is { } delaySamples
                            ? $"DUT delay {delaySamples:0.00} samples"
                            : "no measured reference, so no delay",
                        pass.Impulses.Count > 0 ? pass.Impulses[0].FullSampleCount : 0,
                        request.GateResolutionHz,
                        pass.Harmonics.Count,
                        request.Continuous ? " (repeating until stopped)" : "");
                }
            }
            while (request.Continuous && !ct.IsCancellationRequested);

            if (request.Continuous)
                logger.LogInformation("Impulse response stopped after {Passes} passes", passes);

            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            // The phase describes the data on screen, not the manner of stopping: a stopped
            // continuous run leaves the last *complete* pass behind, which is a whole measurement.
            terminalPhase = request.Continuous && passes > 0
                ? FrequencyResponsePhase.Finished
                : FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Impulse response failed");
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
                logger.LogWarning(ex, "Could not silence the generator after the impulse-response run");
            }

            // Before the acquisition stops, and unconditionally: the suppression is scoped to this
            // run, and leaving it set would hand the live view a ranger that can only ever get less
            // sensitive.
            if (stepDownSuppressed)
            {
                try
                {
                    session.SetAutoRangeStepDownEnabled(true);
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not restore autorange step-down after the impulse-response run");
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
                    logger.LogWarning(ex, "Could not stop the acquisition the impulse-response run started");
                }
            }

            pipeline.Options = savedOptions;

            // Last, once everything above has unwound: `Running` is derived from the phase, so this
            // is what makes "no longer running" also mean "and has finished cleaning up".
            lock (_stateLock)
                _continuous = false;

            SetPhase(terminalPhase, terminalError);
        }
    }

    /// <summary>One complete measurement: fold <c>AverageCount</c> records into a fresh estimate, then analyse it.</summary>
    private sealed record PassResult(
        List<FrequencyResponseTrace> Traces,
        List<ImpulseTrace> Impulses,
        List<HarmonicCurve> Harmonics,
        double PeakDbv,
        FrequencyResponseResult LeftResult,
        ImpulseResponseResult LeftImpulse,
        DriftResidualReading? DriftResidual,
        ReferenceChannelReading? Reference);

    private async Task<PassResult> MeasureOnceAsync(
        ImpulseResponseRequest request,
        double generatorAmpDbv,
        Complex[] reference,
        GeneratorConfig generator,
        bool generatorAlreadyConfigured,
        CancellationToken ct)
    {
        var acquisition = request.AsAcquisition();
        var gate = request.SweepGate;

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
        var gain = request.ReferenceMode == ImpulseReferenceMode.RightChannel
            ? new FrequencyResponseEstimator(request.FftSize, _fft, gate)
            : null;

        lock (_stateLock)
            _averagesTaken = 0;

        double peakDbv = double.NaN;

        // On two clocks a chirp record has a seam where it starts, so each one is started at the
        // chirp's wrap -- see ChirpRecordAligner. Null on one clock or for noise.
        var aligner = ChirpRecordAligner.For(
            session.BenchClocks is not null, request.Stimulus == ResponseStimulus.Chirp,
            request.FftSize, request.SampleRateHz, _fft);

        // The record armed by the stimulus change is thrown away rather than measured, and that
        // costs one record per run. ConfigureGeneratorAsync discards the audio already queued for
        // the DAC (StimulusLatencyFrames), but that is the *play* latency, not the round trip back
        // through the DUT and the ADC, so some pre-change audio still reaches the front of the first
        // record. This measurement cannot tolerate that: it analyses with a Rectangular window on
        // the premise that the record holds exactly one period of the stimulus, and a record that is
        // part old chirp and part new one is a period of nothing.
        if (!generatorAlreadyConfigured)
        {
            await session.ConfigureGeneratorAsync(generator, ct);
            await WaitForCaptureAsync(request, request.FftSize, ct);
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
            var (leftSpectrum, rightSpectrum) =
                ResponseCaptureSupport.RequireBothChannels(snapshots, request.FftSize, "impulse-response");

            if (!ResponseCaptureSupport.RecordStartsAtChirpWrap(aligner, pipeline, reference, leftSpectrum, rightSpectrum, record + 1, ref alignmentRetaken, logger))
            {
                record--;
                continue;
            }

            // Discarded for left and right: against the synthesised chirp what comes back is the
            // record's arbitrary start point in the periodic stimulus, not a delay. Only the gain
            // estimator's is real, because both of its spectra come from the same capture.
            left.Add(reference, leftSpectrum);
            right.Add(reference, rightSpectrum);
            double? delaySamples = gain?.Add(rightSpectrum, leftSpectrum);

            lock (_stateLock)
            {
                _averagesTaken = record + 1;
                _latencySamples = delaySamples;
            }
        }

        // Rebuilt every pass, the line describing the pass on screen.
        lock (_stateLock)
        {
            _warning = ResponseCaptureSupport.JoinWarnings(
                _floorWarning, ResponseCaptureSupport.BrokenRecordsWarning(brokenRecords, request.AverageCount));
        }

        SetPhase(FrequencyResponsePhase.Analyzing);

        // Off the polling thread: gating, three transforms and up to four packet extractions at the
        // full analysis size is not instant, and the status endpoint has to stay answerable.
        return await Task.Run(() => Analyze(request, acquisition, generatorAmpDbv, left, right, gain, peakDbv), ct);
    }

    private PassResult Analyze(
        ImpulseResponseRequest request,
        FrequencyResponseRequest acquisition,
        double generatorAmpDbv,
        FrequencyResponseEstimator left,
        FrequencyResponseEstimator right,
        FrequencyResponseEstimator? gain,
        double peakDbv)
    {
        // Before Complete(), which gates its own working spectrum in place. CompleteImpulse is
        // immune to that by construction, but taking the impulse first keeps the dependency invisible
        // rather than load-bearing.
        var leftImpulse = left.CompleteImpulse();
        var gainImpulse = gain?.CompleteImpulse();

        // Completed exactly once each, here, and the results passed on. Complete() gates its working
        // spectrum in place and is not idempotent, so this measurement — which needs both the curves
        // and the left channel's magnitudes, as the denominator of every dBc figure — has to hold the
        // results rather than hand the estimators to two different consumers.
        var leftResult = left.Complete();

        // Held rather than completed inline into BuildTraces: the drift-residual reading is taken
        // off the reference channel's own estimate where there is one, which is the trace the clock
        // ramp is on with no DUT in it. See ResponseCaptureSupport.EstimateDriftResidual.
        var rightResult = right.Complete();
        var traces = ResponseCaptureSupport.BuildTraces(
            acquisition, generatorAmpDbv, DisplayColumns, leftResult, rightResult, gain?.Complete());

        var reference = ResponseCaptureSupport.CheckReferenceChannel(acquisition, rightResult);
        ResponseCaptureSupport.LogReferenceChannel(logger, reference);

        var residual = ResponseCaptureSupport.EstimateDriftResidual(acquisition, leftResult, rightResult, reference, logger);
        ResponseCaptureSupport.LogDriftResidual(logger, residual);

        var impulses = new List<ImpulseTrace>
        {
            BuildImpulseTrace(request, FrequencyResponseTraceKind.Left, leftImpulse),
        };

        if (gainImpulse is not null)
            impulses.Add(BuildImpulseTrace(request, FrequencyResponseTraceKind.Gain, gainImpulse));

        var harmonics = new List<HarmonicCurve>();
        if (request.ExtractsHarmonics)
        {
            var extractor = new HarmonicPacketExtractor(
                request.FftSize, request.SampleRateHz, request.ChirpStartHz, request.ChirpEndHz, _packetFft);

            foreach (var packet in extractor.Extract(
                leftImpulse.Ungated, leftImpulse.PeakIndex, leftResult.Magnitude, request.MaxHarmonicOrder))
            {
                harmonics.Add(BuildHarmonicCurve(packet));
            }
        }

        return new PassResult(traces, impulses, harmonics, peakDbv, leftResult, leftImpulse, residual, reference);
    }

    private static ImpulseTrace BuildImpulseTrace(
        ImpulseResponseRequest request, FrequencyResponseTraceKind kind, ImpulseResponseResult impulse) =>
        BuildImpulseTrace(
            kind, impulse.Gated, impulse.PeakIndex,
            request.GatePreMs, request.GatePostMs, request.SampleRateHz, request.GateWindow);

    /// <summary>
    /// The display trace of an impulse response: gated about the peak with the user's window, then
    /// min/max decimated. Public and free of the runner's state so a <i>stored</i> result — which keeps
    /// the raw peak-centred IR, not this trace — is drawn back through exactly this code (see
    /// <c>GET /api/measurements/{id}/impulse-trace</c>), rather than a client-side imitation of the
    /// half-window gate.
    /// </summary>
    public static ImpulseTrace BuildImpulseTrace(
        FrequencyResponseTraceKind kind, ReadOnlySpan<double> ir, int peakIndex,
        double gatePreMs, double gatePostMs, double sampleRateHz, WindowType gateWindow)
    {
        var gated = ImpulseWindow.WindowIr(ir, peakIndex, gatePreMs, gatePostMs, sampleRateHz, gateWindow);

        int columns = Math.Min(ImpulseDisplayColumns, gated.Samples.Length);
        var minMax = new MinMax[columns];

        // Linear, not log: the x axis here is time, and log columns would crush the whole decay tail
        // into the last few pixels. Min/max rather than a mean for the usual reason, and it matters
        // more here than anywhere — a reflection can be one sample wide.
        SpectrumDecimator.DecimateLinear(gated.Samples, minMax);

        var timeS = new float[columns];
        var minVolts = new float[columns];
        var maxVolts = new float[columns];

        double peakVolts = 0.0;
        foreach (double sample in gated.Samples)
            peakVolts = Math.Max(peakVolts, Math.Abs(sample));

        for (int c = 0; c < columns; c++)
        {
            double centreSample = (c + 0.5) * gated.Samples.Length / columns;
            timeS[c] = (float)(gated.FirstSampleTimeS + (centreSample / sampleRateHz));
            minVolts[c] = (float)minMax[c].Min;
            maxVolts[c] = (float)minMax[c].Max;
        }

        return new ImpulseTrace(
            kind, timeS, minVolts, maxVolts, peakVolts, sampleRateHz,
            gated.Samples.Length, gatePreMs, gatePostMs, gated.ResolutionLimitHz);
    }

    /// <summary>
    /// One harmonic curve, thinned to something a chart can draw. The packet's own grid is linear in
    /// frequency while the chart's axis is logarithmic, so the columns are picked log-spaced across
    /// the curve's band and each carries the min and max of the source points that fell in it.
    /// </summary>
    private static HarmonicCurve BuildHarmonicCurve(HarmonicPacket packet)
    {
        int count = packet.FundamentalHz.Length;
        if (count == 0)
            return new HarmonicCurve(packet.Order, [], [], packet.UpperValidHz);

        int columns = Math.Min(DisplayColumns, count);

        var fundamentalHz = new float[columns];
        var levelDbc = new float[columns];

        double lowHz = packet.FundamentalHz[0];
        double highHz = packet.FundamentalHz[count - 1];
        double logLow = Math.Log(lowHz);
        double logSpan = Math.Log(highHz) - logLow;

        int source = 0;
        for (int c = 0; c < columns; c++)
        {
            double edgeHz = logSpan > 0.0
                ? Math.Exp(logLow + (logSpan * (c + 1) / columns))
                : highHz;

            int start = source;
            while (source < count - 1 && packet.FundamentalHz[source] < edgeHz)
                source++;

            // Never an empty column: at the sparse (low-frequency) end several columns can want the
            // same source point, and a column with nothing in it would draw as a gap.
            int end = Math.Max(source, start);

            double peak = packet.LevelDbc[start];
            for (int i = start; i <= end && i < count; i++)
                peak = Math.Max(peak, packet.LevelDbc[i]);

            int centre = Math.Min((start + end) / 2, count - 1);
            fundamentalHz[c] = (float)packet.FundamentalHz[centre];
            levelDbc[c] = (float)peak;
        }

        return new HarmonicCurve(packet.Order, fundamentalHz, levelDbc, packet.UpperValidHz);
    }

    /// <summary>
    /// Measures the input range this DUT needs, for the input-voltage mode where nothing is known
    /// about what comes back: park on the least sensitive range, play the chirp at the real
    /// generator level, capture once, and pick the range from the peak.
    /// </summary>
    private async Task<double> ProbeInputRangeAsync(
        ImpulseResponseRequest request, double generatorAmpDbv, CancellationToken ct)
    {
        var acquisition = request.AsAcquisition();
        var ranges = session.Capabilities.InputRangesDbv;

        SetPhase(FrequencyResponsePhase.DeterminingRange);

        int probeFftSize = Math.Min(ProbeFftSize, request.FftSize);

        // Least sensitive range first. An unknown DUT can be doing anything, and a probe that clips
        // reads a peak that is a property of the range rather than of the signal — which would then
        // choose that same range again and stay wrong.
        await ApplyInputRangeAsync(ranges.Max(), ct);

        pipeline.Options = pipeline.Options with { FftSize = probeFftSize };
        await ResponseCaptureSupport.ConfigureAndCaptureProbeAsync(
            session, pipeline, ResponseCaptureSupport.BuildGenerator(acquisition, generatorAmpDbv, probeFftSize),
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
    /// Pipeline settings for a chirp capture. Deliberately its own copy of
    /// <c>FrequencyResponseRunner.BuildOptions</c> rather than a shared one: it is identical today
    /// and must be free to stop being so without acquiring a boolean that reads as a mode switch.
    /// </summary>
    private static SpectrumPipelineOptions BuildOptions(
        SpectrumPipelineOptions current, ImpulseResponseRequest request, bool loopbackReference) =>
        current with
        {
            // A loopback reference measures the analyzer, never a microphone -- see StartCoreAsync.
            IgnoreMicrophone = loopbackReference,

            FftSize = request.FftSize,

            // Exact for a stimulus that is periodic in the record; anything else is wrong here.
            Window = WindowType.Rectangular,

            // The runner averages the records itself, in the complex domain and after removing each
            // one's own rotation. The pipeline's averager works on magnitudes, which would throw away
            // the phase this measurement is built on.
            Averaging = AveragingMode.Off,
            AverageCount = 1,
            AverageHopFraction = 0.0,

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

    /// <summary>The generator level to measure at — identical in intent and arithmetic to the frequency response's.</summary>
    private async Task<double> ResolveGeneratorAmplitudeAsync(
        ImpulseResponseRequest request, CancellationToken ct, double startDbv = ProbeStartDbv)
    {
        if (!request.SolvesGeneratorLevel)
            return request.LevelDbv;

        var acquisition = request.AsAcquisition();

        SetPhase(FrequencyResponsePhase.DeterminingLevel);

        double target = request.LevelDbv;
        double amplitude = startDbv;

        int probeFftSize = Math.Min(ProbeFftSize, request.FftSize);

        bool ceilingAsked = false;

        for (int pass = 0; pass < MaxProbeIterations; pass++)
        {
            ct.ThrowIfCancellationRequested();
            SetGeneratorAmpDbv(amplitude);

            pipeline.Options = pipeline.Options with { FftSize = probeFftSize };
            await ResponseCaptureSupport.ConfigureAndCaptureProbeAsync(
                session, pipeline, ResponseCaptureSupport.BuildGenerator(acquisition, amplitude, probeFftSize),
                () => WaitForCaptureAsync(request, probeFftSize, ct), ct);

            var probeReference = ResponseCaptureSupport.BuildReferenceSpectrum(_fft, acquisition, amplitude, probeFftSize);
            var (probeLeft, _) = ResponseCaptureSupport.RequireBothChannels(
                pipeline.LatestSnapshots(), probeFftSize, "impulse-response");

            // At the acquisition's bandwidth reference, which for an impulse request is the default
            // passband (200 Hz - 2 kHz): "0 dBV out" means 0 dBV there, not the whole-band median.
            double gainDb = ResponseCaptureSupport.ProbeGainDb(probeReference, probeLeft, probeFftSize, acquisition, out _);
            if (double.IsNaN(gainDb))
                throw new InvalidOperationException("The level probe measured no signal — check the DUT is connected and powered.");

            // Deconvolved, not read off a bin: a chirp spreads its energy over thousands of bins, so
            // any single bin sits far below the sweep's own amplitude and correcting toward the
            // target from one drives the generator up by that whole difference.
            double measuredDbv = amplitude + gainDb;

            // Per iteration, because how the probe converged is otherwise invisible: it reports only
            // the level it settled on, so a run that reached the generator's ceiling gives no clue
            // whether the DUT really is that quiet or one capture read as silence.
            logger.LogInformation(
                "Level probe iteration {Pass}: generator {Amplitude:0.##} dBV, passband gain {GainDb:0.##} dB, "
                    + "measured {MeasuredDbv:0.##} dBV against a target of {Target:0.##} dBV",
                pass, amplitude, gainDb, measuredDbv, target);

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
                // Shared with the chirp's identical refusal rather than a second copy of it -- see
                // OutputLevelReach.FloorMessage for what the four copies had drifted into.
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

        pipeline.Options = pipeline.Options with { FftSize = request.FftSize };
        return amplitude;
    }

    private async Task WaitForCaptureAsync(ImpulseResponseRequest request, int fftSize, CancellationToken ct)
    {
        var timeout = ResponseCaptureSupport.CaptureTimeout(request.SampleRateHz, fftSize, session.CaptureDelayMs, session.StreamSettleMs);
        long deadline = Environment.TickCount64 + (long)timeout.TotalMilliseconds;

        while (!pipeline.SingleShotComplete)
        {
            ct.ThrowIfCancellationRequested();

            if (Environment.TickCount64 > deadline)
            {
                throw new TimeoutException(
                    $"An impulse-response record did not complete within {timeout.TotalSeconds:0.0} s. "
                        + "The device may have stopped streaming.");
            }

            await Task.Delay(CapturePollInterval, ct).ConfigureAwait(false);
        }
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
