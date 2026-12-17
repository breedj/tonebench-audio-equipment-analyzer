using System.Diagnostics;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// One record of a potentiometer-tracking run as it was taken: when, and what the two inputs read
/// at the tone's bin and beside it. Everything else is derived from these and the reference.
/// </summary>
public readonly record struct PotTrackingSample(double ElapsedSeconds, PotTrackingPoint Point);

/// <summary>Everything a save of the run on hand needs, read under one lock.</summary>
public sealed record PotTrackingRunRecord(
    PotTrackingRequest Request,
    PotTrackingReferenceReading Reference,
    IReadOnlyList<PotTrackingSample> Samples,
    double GeneratorAmpDbv,
    double? InputRangeDbv,
    int DiscardedRecords,
    string? Warning);

/// <summary>
/// Measures how well the two gangs of a stereo volume control track each other while a hand turns
/// it: one tone on both outputs, both inputs read at the tone's own bin record after record, and
/// every record read as left minus right against how far down the pot is. Forum request #90.
///
/// <para><b>It runs until it is stopped</b>, like the oscilloscope and unlike every other runner
/// here: the pot is the sweep, and only the person turning it knows when it has been turned enough.
/// So the client long-polls it (<see cref="WaitForChangeAsync"/>) rather than reading a progress
/// frame — every bit of the stream's flag word is taken — and a stop is how a run ends: as
/// <see cref="FrequencyResponsePhase.Finished"/> when anything valid was measured.</para>
///
/// <para><b>Four steps before the first point</b>, all while the pot sits wherever the run found it:
/// the input range probed from the widest rung and then <b>held</b> (step-down suppressed for the
/// run, step-up left as the clip backstop), because a range step mid-run is a relay and a flushed
/// record; one record with the generator <b>off</b>, whose reading at the tone's own bin is a floor
/// the bins beside the tone cannot show — a hum harmonic sitting exactly on 1 kHz; and, in
/// <see cref="PotTrackingReferenceMode.AtStart"/>, four records averaged at full volume as the
/// reference.</para>
///
/// <para><b>A record is never retaken</b>, which every stepped runner does: by the time a retake
/// could be taken the pot has moved on, so a record across a stream break or a range step is thrown
/// away and counted. Both channels of a record are one capture under one window, so a pot turning
/// inside a record smears where the point sits on the axis and leaves the difference between the
/// channels, which is the measurement, as it was.</para>
/// </summary>
public sealed class PotTrackingRunner(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    ILogger<PotTrackingRunner> logger,
    MicrophoneSetting? microphones = null) : IMeasurementRun
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly object _stateLock = new();

    private CancellationTokenSource? _cts;
    private Task? _runTask;

    private FrequencyResponsePhase _phase = FrequencyResponsePhase.Idle;
    private string? _error;
    private string? _warning;
    private PotTrackingRequest? _lastRequest;
    private PotTrackingReferenceReading? _reference;
    private List<PotTrackingSample> _samples = [];
    private List<PotTrackingReading> _readings = [];
    private PotTrackingCurve _curve = EmptyCurve;
    private PotTrackingLiveReading? _live;
    private double _generatorAmpDbv;
    private double? _inputRangeDbv;
    private int _discarded;
    private bool _referenceOnly;

    // The long poll -- see OscilloscopeRunner.WaitForChangeAsync, which this follows.
    private long _changeStamp;
    private TaskCompletionSource _changed = NewChangeSignal();

    /// <summary>The runs of the measurements switched away from — see <see cref="ThdSweepRunner.SwitchOwner"/>.</summary>
    private readonly RunParking<ParkedRun> _parking = new(capacity: 4);

    private static readonly PotTrackingCurve EmptyCurve = new([], null, 0, 0);

    private static TaskCompletionSource NewChangeSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>Every phase in which the device is busy on this measurement's behalf.</summary>
    public bool Running => _phase
        is FrequencyResponsePhase.DeterminingRange
        or FrequencyResponsePhase.Sweeping;

    /// <summary>The request the most recent run used.</summary>
    public PotTrackingRequest? LastRequest
    {
        get { lock (_stateLock) return _lastRequest; }
    }

    public PotTrackingStatus Status
    {
        get { lock (_stateLock) return StatusLocked(); }
    }

    private PotTrackingStatus StatusLocked()
    {
        var request = _lastRequest;
        return new PotTrackingStatus(
            Running, _phase, _error, _warning,
            request?.Tone.FrequencyHz ?? 0.0,
            request?.EffectiveSampleRateHz ?? 0.0,
            request?.FftSize ?? 0,
            _generatorAmpDbv,
            _inputRangeDbv,
            request?.ReferenceMode ?? PotTrackingReferenceMode.AtStart,
            _reference,
            _live,
            _curve.Bins,
            _curve.DeepestValidDb,
            _samples.Count,
            _curve.ValidCount,
            _curve.InvalidCount,
            _discarded,
            request?.BinWidthDb ?? PotTracking.DefaultBinWidthDb);
    }

    /// <summary>The run on hand, for a save; null when there is nothing measured to save.</summary>
    public PotTrackingRunRecord? RunRecord
    {
        get
        {
            lock (_stateLock)
            {
                if (_lastRequest is not { } request || _reference is not { } reference || _samples.Count == 0)
                    return null;

                return new PotTrackingRunRecord(request, reference, [.. _samples], _generatorAmpDbv, _inputRangeDbv, _discarded, _warning);
            }
        }
    }

    /// <summary>The change stamp and the status as of it, read together.</summary>
    public PotTrackingPollResponse Read()
    {
        lock (_stateLock)
            return new PotTrackingPollResponse(_changeStamp, StatusLocked());
    }

    /// <summary>
    /// Returns once the state has moved past <paramref name="afterStamp"/>, or after
    /// <paramref name="wait"/> with false. A timeout is the ordinary answer and is not an exception.
    /// </summary>
    public async Task<bool> WaitForChangeAsync(long afterStamp, TimeSpan wait, CancellationToken ct)
    {
        Task signal;
        lock (_stateLock)
        {
            if (_changeStamp != afterStamp)
                return true;

            signal = _changed.Task;
        }

        var pause = Task.Delay(wait, ct);
        var first = await Task.WhenAny(signal, pause).ConfigureAwait(false);
        ct.ThrowIfCancellationRequested();
        return first == signal;
    }

    /// <summary>Call under <c>_stateLock</c>.</summary>
    private void NoteChangeLocked()
    {
        _changeStamp++;

        // Null on an instance built without its initializers -- see OscilloscopeRunner.NoteChangeLocked.
        var done = _changed;
        _changed = NewChangeSignal();
        done?.TrySetResult();
    }

    /// <exception cref="InvalidOperationException">A run is already going, or no device is connected.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The request is not something that can be measured.</exception>
    public Task<PotTrackingStarted> StartAsync(PotTrackingRequest request, CancellationToken ct) =>
        StartCoreAsync(request, referenceOnly: false, ct);

    private async Task<PotTrackingStarted> StartCoreAsync(PotTrackingRequest request, bool referenceOnly, CancellationToken ct)
    {
        // The bench's ladder and ceiling before Validate(), which reads both -- see CrosstalkRunner.StartAsync.
        request = (request with { AvailableSampleRatesHz = session.SweepSampleRatesHz, MaxGeneratorDbv = session.MaxGeneratorDbv }).ResolveFixedAnalysis();

        request.Validate();

        if (!session.Connected)
            throw new InvalidOperationException("No device is connected.");

        // Synchronously with the caller, so a rate this bench cannot capture -- or cannot play its
        // stimulus at -- is a 409 on this request rather than a failed run. See CrosstalkRunner.StartAsync.
        session.RequireSupportedSampleRate(request.EffectiveSampleRateHz);
        session.RequirePlayableStimulusRate(request.EffectiveSampleRateHz);

        await _gate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (Running)
                throw new InvalidOperationException("A potentiometer-tracking measurement is already running.");

            lock (_stateLock)
            {
                _phase = FrequencyResponsePhase.DeterminingRange;
                _error = null;
                // Without a reference the tracking error is left less right, so a microphone
                // correction that differs between the inputs is in it. A reference taken through the
                // same corrections cancels them at the run's one tone, so only None is warned about.
                _warning = request.ReferenceMode == PotTrackingReferenceMode.None
                    ? MicrophoneWarnings.Mismatched(microphones, "the tracking error", "the left input's level less the right's")
                    : null;
                _lastRequest = request;
                _reference = null;
                _samples = [];
                _readings = [];
                _curve = EmptyCurve;
                _live = null;
                _generatorAmpDbv = request.LevelDbv;
                _inputRangeDbv = null;
                _discarded = 0;
                _referenceOnly = referenceOnly;
                NoteChangeLocked();
            }

            var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            _cts = cts;
            _runTask = Task.Run(() => RunAsync(request, referenceOnly, cts.Token), CancellationToken.None);

            return new PotTrackingStarted(
                request.Tone.FrequencyHz, request.EffectiveSampleRateHz, request.FftSize, request.FftSize / request.EffectiveSampleRateHz);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Runs the steps a run takes before its first point — range, floor, reference — and stops
    /// there, answering with each channel's gain re the generator: what a panel stores as the
    /// reference for <see cref="PotTrackingReferenceMode.Stored"/>. Taken with the pot bypassed or at
    /// full volume.
    /// </summary>
    public async Task<PotTrackingStoredReference> CaptureReferenceAsync(PotTrackingRequest request, CancellationToken ct)
    {
        await StartCoreAsync(request with { ReferenceMode = PotTrackingReferenceMode.AtStart, StoredReference = null }, referenceOnly: true, ct);

        var task = _runTask;
        if (task is not null)
            await task.ConfigureAwait(false);

        lock (_stateLock)
        {
            if (_reference is { Mode: PotTrackingReferenceMode.AtStart } reference && _phase == FrequencyResponsePhase.Finished)
                return new PotTrackingStoredReference(reference.LeftGainDb, reference.RightGainDb);

            throw new InvalidOperationException(_error ?? "The reference was not captured.");
        }
    }

    /// <summary>Stops a running measurement and waits for it to unwind. What was measured is kept.</summary>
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

    /// <exception cref="InvalidOperationException">A measurement is running.</exception>
    public PotTrackingStatus Clear()
    {
        lock (_stateLock)
        {
            if (Running)
                throw new InvalidOperationException("Stop the measurement before clearing it.");

            ResetLiveStateLocked(keepRequest: true);
            NoteChangeLocked();
            return StatusLocked();
        }
    }

    /// <summary>
    /// Points the runner at the measurement now on screen — <see cref="ThdSweepRunner.SwitchOwner"/>'s
    /// rules unchanged. The samples and the reference are parked with the status, the save reading
    /// both.
    /// </summary>
    public PotTrackingStatus SwitchOwner(string? owner)
    {
        lock (_stateLock)
        {
            if (Running)
                return StatusLocked();

            var current = _samples.Count == 0 && _reference is null
                ? null
                : new ParkedRun(
                    _phase, _error, _warning, _lastRequest, _reference, _samples, _readings, _curve, _live,
                    _generatorAmpDbv, _inputRangeDbv, _discarded);

            var outcome = _parking.Switch(owner, current);
            if (!outcome.Changed)
                return StatusLocked();

            if (outcome.Adopted is { } parked)
            {
                _phase = parked.Phase;
                _error = parked.Error;
                _warning = parked.Warning;
                _lastRequest = parked.LastRequest;
                _reference = parked.Reference;
                _samples = parked.Samples;
                _readings = parked.Readings;
                _curve = parked.Curve;
                _live = parked.Live;
                _generatorAmpDbv = parked.GeneratorAmpDbv;
                _inputRangeDbv = parked.InputRangeDbv;
                _discarded = parked.Discarded;
            }
            else if (outcome.Cleared)
            {
                ResetLiveStateLocked(keepRequest: false);
            }

            NoteChangeLocked();
            return StatusLocked();
        }
    }

    /// <summary>The measurement the run on hand belongs to, or null — see <see cref="SwitchOwner"/>.</summary>
    public string? Owner
    {
        get { lock (_stateLock) return _parking.Owner; }
    }

    /// <summary>Drops everything held for a measurement that has stopped existing — see <see cref="CrosstalkRunner.ForgetOwner"/>.</summary>
    public void ForgetOwner(string owner)
    {
        lock (_stateLock)
        {
            if (Running && _parking.Owner == owner)
                return;

            if (_parking.Forget(owner))
            {
                ResetLiveStateLocked(keepRequest: false);
                NoteChangeLocked();
            }
        }
    }

    /// <summary>Call under <c>_stateLock</c>. Fresh collections, never the parked ones emptied: the park holds these very references.</summary>
    private void ResetLiveStateLocked(bool keepRequest)
    {
        _phase = FrequencyResponsePhase.Idle;
        _error = null;
        _warning = null;
        _reference = null;
        _samples = [];
        _readings = [];
        _curve = EmptyCurve;
        _live = null;
        _generatorAmpDbv = 0.0;
        _inputRangeDbv = null;
        _discarded = 0;
        if (!keepRequest)
            _lastRequest = null;
    }

    private sealed record ParkedRun(
        FrequencyResponsePhase Phase, string? Error, string? Warning, PotTrackingRequest? LastRequest,
        PotTrackingReferenceReading? Reference, List<PotTrackingSample> Samples, List<PotTrackingReading> Readings,
        PotTrackingCurve Curve, PotTrackingLiveReading? Live, double GeneratorAmpDbv, double? InputRangeDbv, int Discarded);

    private async Task RunAsync(PotTrackingRequest request, bool referenceOnly, CancellationToken ct)
    {
        var engine = new SteppedPointEngine(
            session, pipeline, logger, "potentiometer tracking", request.EffectiveSampleRateHz, averageCount: 1,
            SetPhase, static (_, _, _) => { }, static _ => { });

        var tone = request.Tone;
        var stimulus = SteppedCaptureSupport.ToneConfig(tone.FrequencyHz, request.LevelDbv, left: true, right: true);
        var terminalPhase = FrequencyResponsePhase.Failed;
        string? terminalError = null;

        try
        {
            logger.LogInformation(
                "Potentiometer tracking starting: {FreqHz:0.##} Hz at {LevelDbv:0.##} dBV on both outputs, {SampleRateHz:0} Hz, "
                    + "{FftSize} points ({RecordMs:0} ms a record), reference {Reference}, floor margin {MarginDb:0.#} dB{ReferenceOnly}",
                tone.FrequencyHz, request.LevelDbv, request.EffectiveSampleRateHz, request.FftSize,
                1000.0 * request.FftSize / request.EffectiveSampleRateHz, request.ReferenceMode, request.FloorMarginDb,
                referenceOnly ? " -- reference only" : "");

            await engine.BeginAsync(
                SteppedCaptureSupport.BuildSteppedOptions(
                    pipeline.Options, request.FftSize, WindowType.Hann, averageCount: 1, tone.FrequencyHz, request.EffectiveSampleRateHz),
                ct);

            var timeout = engine.CaptureTimeout(request.FftSize);

            // 1. The range, probed at the level the run will play and then held. Step-down is
            // suppressed whether or not this run owns the range: a range walking down as the pot
            // turns down is exactly the relay and the flushed record this measurement cannot have.
            if (engine.OwnsInputRange)
            {
                await SteppedCaptureSupport.ProbeInputRangeAsync(
                    session, pipeline, stimulus, tone.FrequencyHz, request.LevelDbv, request.FftSize, timeout, logger, ct);
            }

            engine.SuppressStepDown();
            double heldRangeDbv = session.InputRangeDbv;
            SetInputRange(heldRangeDbv);

            // 2. The floor at the tone's own bin, with nothing playing.
            var silent = await SteppedCaptureSupport.CaptureWithStimulusCheckedAsync(
                session, pipeline, GeneratorConfig.Off, request.FftSize, timeout, ct, logger);
            var residual = (
                Left: ResponseCaptureSupport.LevelAt(silent.Snapshots, StreamChannel.Left, tone.Bin),
                Right: ResponseCaptureSupport.LevelAt(silent.Snapshots, StreamChannel.Right, tone.Bin));
            logger.LogInformation(
                "Potentiometer tracking: with the generator off the tone's bin reads {LeftDbv:0.#} dBV left and {RightDbv:0.#} dBV right "
                    + "at the {RangeDbv:0.#} dBV input range",
                residual.Left, residual.Right, heldRangeDbv);

            // 3. The reference.
            var reference = await MeasureReferenceAsync(request, stimulus, tone, timeout, ct);
            lock (_stateLock)
            {
                _reference = reference;
                NoteChangeLocked();
            }

            if (referenceOnly)
            {
                terminalPhase = FrequencyResponsePhase.Finished;
                return;
            }

            // 4. Tracking, until stopped.
            SetPhase(FrequencyResponsePhase.Sweeping);
            await TrackAsync(request, reference, tone, residual, heldRangeDbv, timeout, ct);
            terminalPhase = FrequencyResponsePhase.Finished;
        }
        catch (OperationCanceledException)
        {
            // A stop is how a tracking run ends: what it measured is the result.
            lock (_stateLock)
                terminalPhase = !referenceOnly && _curve.ValidCount > 0 ? FrequencyResponsePhase.Finished : FrequencyResponsePhase.Cancelled;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Potentiometer tracking failed");
            terminalPhase = FrequencyResponsePhase.Failed;
            terminalError = ex.Message;
        }
        finally
        {
            await engine.EndAsync();

            if (session.OutputClippedDuringAcquisition)
                AddWarning(SteppedCaptureSupport.GeneratorClippedNote);

            lock (_stateLock)
            {
                logger.LogInformation(
                    "Potentiometer tracking ended {Phase}: {Points} records, {Valid} on the curve, {Discarded} discarded, deepest {DeepestDb} dB",
                    terminalPhase, _samples.Count, _curve.ValidCount, _discarded,
                    _curve.DeepestValidDb is { } deepest ? deepest.ToString("0.#") : "none");
            }

            SetPhase(terminalPhase, terminalError);
        }
    }

    private async Task<PotTrackingReferenceReading> MeasureReferenceAsync(
        PotTrackingRequest request, GeneratorConfig stimulus, CoherentTone tone, TimeSpan timeout, CancellationToken ct)
    {
        double genDbv = request.LevelDbv;

        switch (request.ReferenceMode)
        {
            case PotTrackingReferenceMode.AtStart:
            {
                // Averaged, so the reference's own noise is half a point's. The throwaway inside the
                // capture is a single record whatever this says -- see SteppedCaptureSupport.CaptureOnceAsync.
                var tracking = pipeline.Options;
                pipeline.Options = tracking with { Averaging = AveragingMode.Linear, AverageCount = PotTrackingRequest.ReferenceAverages };
                SteppedCapture captured;
                try
                {
                    captured = await SteppedCaptureSupport.CaptureWithStimulusCheckedAsync(
                        session, pipeline, stimulus, request.FftSize,
                        timeout + TimeSpan.FromSeconds(PotTrackingRequest.ReferenceAverages * request.FftSize / request.EffectiveSampleRateHz),
                        ct, logger);
                }
                finally
                {
                    pipeline.Options = tracking;
                }

                foreach (var channel in new[] { StreamChannel.Left, StreamChannel.Right })
                {
                    if (!SteppedCaptureSupport.ToneIsPresent(captured.Snapshots, channel, tone.Bin))
                    {
                        string name = channel == StreamChannel.Left ? "left" : "right";
                        throw new InvalidOperationException(
                            $"No {tone.FrequencyHz:0.#} Hz tone came back on the {name} input when the reference was taken. "
                                + "Check that both channels are connected and that the pot is at full volume (or bypassed) when Run is pressed.");
                    }
                }

                if ((captured.Suspect & ~SweepSuspect.NoTone) != 0)
                    AddWarning($"The reference was captured across a break in the audio stream ({SweepSuspect.Describe(captured.Suspect)}); it may be off by the break.");

                double left = ResponseCaptureSupport.LevelAt(captured.Snapshots, StreamChannel.Left, tone.Bin);
                double right = ResponseCaptureSupport.LevelAt(captured.Snapshots, StreamChannel.Right, tone.Bin);
                logger.LogInformation(
                    "Potentiometer tracking reference: {LeftDbv:0.###} dBV left, {RightDbv:0.###} dBV right ({MismatchDb:+0.###;-0.###} dB left re right)",
                    left, right, left - right);
                return new PotTrackingReferenceReading(PotTrackingReferenceMode.AtStart, left, right, left - genDbv, right - genDbv);
            }

            case PotTrackingReferenceMode.Stored:
            {
                var stored = request.StoredReference!;
                return new PotTrackingReferenceReading(
                    PotTrackingReferenceMode.Stored, genDbv + stored.LeftGainDb, genDbv + stored.RightGainDb, stored.LeftGainDb, stored.RightGainDb);
            }

            case PotTrackingReferenceMode.None:
                // The generator stimulus is still to be switched on: the reference capture above is
                // what does it in the other mode, and a run with no reference needs it on too.
                await session.ConfigureGeneratorAsync(stimulus, ct).ConfigureAwait(false);
                return new PotTrackingReferenceReading(PotTrackingReferenceMode.None, genDbv, genDbv, 0.0, 0.0);

            default:
                throw new InvalidOperationException($"Unknown reference mode {request.ReferenceMode}.");
        }
    }

    private async Task TrackAsync(
        PotTrackingRequest request, PotTrackingReferenceReading reference, CoherentTone tone,
        (double Left, double Right) residual, double heldRangeDbv, TimeSpan timeout, CancellationToken ct)
    {
        // Stored, the generator has not been switched on yet: the reference was not measured.
        if (request.ReferenceMode == PotTrackingReferenceMode.Stored)
            await session.ConfigureGeneratorAsync(SteppedCaptureSupport.ToneConfig(tone.FrequencyHz, request.LevelDbv, true, true), ct).ConfigureAwait(false);

        var dspReference = new PotTrackingReference(reference.LeftDbv, reference.RightDbv);
        var clock = Stopwatch.StartNew();
        bool residualValid = true;

        // Where the stimulus was just switched on (no reference measured), the first record has that
        // change's own settle discard to wait through and must not be flushed again. After a
        // measured reference the window already holds the reference's own record, which is not a
        // point, so the first wait flushes like every other.
        bool first = request.ReferenceMode != PotTrackingReferenceMode.AtStart;

        while (true)
        {
            ct.ThrowIfCancellationRequested();

            double rangeBefore = session.InputRangeDbv;
            bool broke;
            if (first)
            {
                await SteppedCaptureSupport.WaitForCaptureAsync(pipeline, timeout, ct);
                broke = false;
                first = false;
            }
            else
            {
                broke = await ResponseCaptureSupport.FlushAndCaptureAsync(
                    session, pipeline, () => SteppedCaptureSupport.WaitForCaptureAsync(pipeline, timeout, ct));
            }

            double rangeAfter = session.InputRangeDbv;
            if (Math.Abs(rangeAfter - heldRangeDbv) > SteppedCaptureSupport.RangeEpsilonDb || Math.Abs(rangeAfter - rangeBefore) > SteppedCaptureSupport.RangeEpsilonDb)
            {
                // Step-up, the clip backstop: the pot was turned up past where the run started. The
                // record spans the step and the residual floor was measured on the old range.
                logger.LogInformation(
                    "Potentiometer tracking: the input range stepped {FromDbv:0.#} -> {ToDbv:0.#} dBV; the record is discarded",
                    heldRangeDbv, rangeAfter);
                heldRangeDbv = rangeAfter;
                if (residualValid)
                {
                    residualValid = false;
                    AddWarning(
                        $"The input range stepped up to {rangeAfter:0.#} dBV during the run -- the pot was turned louder than it was when the "
                            + "run started -- so the floor at the tone's own bin, measured on the old range, is no longer used; the floor beside the tone still is.");
                }

                SetInputRange(rangeAfter);
                CountDiscarded();
                continue;
            }

            if (broke)
            {
                CountDiscarded();
                continue;
            }

            var snapshots = pipeline.LatestSnapshots();
            var point = new PotTrackingPoint(
                ResponseCaptureSupport.LevelAt(snapshots, StreamChannel.Left, tone.Bin),
                ResponseCaptureSupport.LevelAt(snapshots, StreamChannel.Right, tone.Bin),
                FloorAt(snapshots, StreamChannel.Left, tone.Bin, residualValid ? residual.Left : double.NegativeInfinity),
                FloorAt(snapshots, StreamChannel.Right, tone.Bin, residualValid ? residual.Right : double.NegativeInfinity));

            if (AddSample(new PotTrackingSample(clock.Elapsed.TotalSeconds, point), dspReference, request))
                return;
        }
    }

    /// <summary>
    /// The floor one channel's tone has to clear: the larger of the bins beside it and what its own
    /// bin read with nothing playing. Minus infinity where neither can be judged — digital silence,
    /// which any level clears.
    /// </summary>
    internal static double FloorAt(SpectrumSnapshot[] snapshots, StreamChannel channel, int bin, double residualDbv)
    {
        var snapshot = snapshots.FirstOrDefault(s => s.Channel == channel);
        double beside = snapshot is not null && SteppedCaptureSupport.LocalFloorDbv(snapshot, bin) is { } floor ? floor : double.NegativeInfinity;
        double own = double.IsNaN(residualDbv) ? double.NegativeInfinity : residualDbv;
        return Math.Max(beside, own);
    }

    /// <summary>Adds one record and recomputes the curve. True once the run has reached its cap and should end.</summary>
    private bool AddSample(PotTrackingSample sample, PotTrackingReference reference, PotTrackingRequest request)
    {
        var reading = PotTracking.Read(sample.Point, reference, request.FloorMarginDb);

        lock (_stateLock)
        {
            _samples.Add(sample);
            _readings.Add(reading);
            _curve = PotTracking.Bin(_readings, request.BinWidthDb);
            _live = LiveOf(sample, reading);
            NoteChangeLocked();

            if (_samples.Count < PotTrackingRequest.MaxPoints)
                return false;
        }

        AddWarning($"The run ended itself at {PotTrackingRequest.MaxPoints} records, the most one measurement keeps.");
        return true;
    }

    /// <summary>The live readout of a record: attenuations null where a level was not a number, which JSON cannot carry.</summary>
    internal static PotTrackingLiveReading LiveOf(PotTrackingSample sample, PotTrackingReading reading)
    {
        static double? Finite(double value) => double.IsFinite(value) ? value : null;

        return new PotTrackingLiveReading(
            sample.ElapsedSeconds,
            double.IsFinite(sample.Point.LeftDbv) ? sample.Point.LeftDbv : PotTrackingSilenceDbv,
            double.IsFinite(sample.Point.RightDbv) ? sample.Point.RightDbv : PotTrackingSilenceDbv,
            Finite(reading.LeftAttenuationDb),
            Finite(reading.RightAttenuationDb),
            Finite(reading.AttenuationDb),
            Finite(reading.ErrorDb),
            reading.Valid);
    }

    /// <summary>What a level of digital silence is reported as on the status: lower than any converter reads, and a number.</summary>
    public const double PotTrackingSilenceDbv = -400.0;

    private void CountDiscarded()
    {
        lock (_stateLock)
        {
            _discarded++;
            NoteChangeLocked();
        }
    }

    private void SetInputRange(double rangeDbv)
    {
        lock (_stateLock)
        {
            _inputRangeDbv = rangeDbv;
            NoteChangeLocked();
        }
    }

    private void SetPhase(FrequencyResponsePhase phase) => SetPhase(phase, null);

    private void SetPhase(FrequencyResponsePhase phase, string? error)
    {
        lock (_stateLock)
        {
            _phase = phase;
            _error = error;
            NoteChangeLocked();
        }
    }

    private void AddWarning(string note)
    {
        lock (_stateLock)
        {
            _warning = ResponseCaptureSupport.JoinWarnings(_warning, note);
            NoteChangeLocked();
        }
    }
}
