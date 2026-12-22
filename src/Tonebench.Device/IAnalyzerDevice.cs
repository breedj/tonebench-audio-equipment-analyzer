namespace Tonebench.Device;

/// <summary>
/// Abstraction over a QA403-class audio analyzer: connect, configure input/output ranges and
/// the generator, then stream calibrated PCM. Implementations apply calibration (raw ADC
/// counts -> volts) internally, exactly once — every <see cref="PcmBlock"/> handed to a caller
/// is already in volts. <c>Tonebench.Dsp</c> must never see a raw count or a gain constant.
/// </summary>
public interface IAnalyzerDevice
{
    Task<DeviceInfo> ConnectAsync(CancellationToken ct);

    /// <summary>
    /// Whether the device is still reachable, checked cheaply enough to run on a UI status poll.
    /// Returns false once it is gone, having raised <see cref="DeviceLost"/> and released whatever
    /// the dead handle still held.
    ///
    /// <para>Exists because nothing else notices an unplug while the app is idle: every other
    /// operation is user-driven, so without a ping the status bar kept claiming "connected" until
    /// something was pressed, and then failed from deep inside a register write. Implementations
    /// that are already watching the device continuously (a running stream) should answer true
    /// without adding traffic of their own.</para>
    ///
    /// <para>Also where <see cref="Telemetry"/> is refreshed, on implementations that have any —
    /// this is the one exchange that already runs on an idle device at a throttled rate.</para>
    /// </summary>
    Task<bool> PingAsync(CancellationToken ct);

    /// <summary>Sample rates and gain ranges the device supports. Valid only after <see cref="ConnectAsync"/> has completed.</summary>
    DeviceCapabilities Capabilities { get; }

    /// <summary>
    /// The analyzer's own housekeeping sensors (USB rail, temperature), or null on a device that
    /// has none — which is the default, so only real hardware implements this.
    ///
    /// <para>A cached <i>last reading</i>, never a live read: taking one costs three register
    /// exchanges on the control endpoint, and a register exchange with data transfers in flight is
    /// the documented way to wedge this device's USB stack. So it is refreshed exactly where the
    /// liveness check already runs — inside <see cref="PingAsync"/>, which is throttled and skipped
    /// while a stream is running — and a reading therefore goes stale for the length of an
    /// acquisition. Callers display it; nothing measures with it.</para>
    /// </summary>
    DeviceTelemetry? Telemetry => null;

    /// <summary>
    /// Whether this device steps its own input range while streaming. False on anything whose range
    /// is chosen for it: the simulator, whose range the browser's own peak watcher steps, and any
    /// device with a single fixed range.
    ///
    /// <para>This exists so <see cref="Tonebench.App"/>'s session can stop asking a device-shaped
    /// question by naming one device — three properties there decided "no hardware ranger" with
    /// <c>_device is SimulatedDevice</c>, and a third analyzer falls on the wrong side of all
    /// three.</para>
    ///
    /// <para><b>The default is true, and that is load-bearing.</b> The app's test doubles wrap a
    /// <see cref="Simulation.SimulatedDevice"/> while carrying their own
    /// <see cref="AutoRangeEnabled"/> = true — they stand in for hardware with a ranger, and they
    /// are not <c>SimulatedDevice</c>, so they already bypassed those type tests. Inheriting this
    /// default keeps them doing exactly that. A device that genuinely has no ranger says so
    /// explicitly, the same way <see cref="Telemetry"/> works the other way round.</para>
    /// </summary>
    bool HasInputAutoRanging => true;

    /// <summary>
    /// Whether this device reads <see cref="StimulusSource"/> — i.e. whether its DAC can play audio
    /// handed in from outside rather than a stimulus it synthesizes from the frame index.
    ///
    /// <para><b>The default is false, which is the opposite of <see cref="HasInputAutoRanging"/>'s,
    /// and for the opposite reason.</b> A missing ranger is a thing the app can work around (the
    /// session rangers it itself); a missing stimulus source is not: the generator config would ask
    /// for a pass-through, the device's kind switch would make nothing of it, and the DUT would be
    /// driven with silence while every reading on screen looked healthy. So this one has to be opted
    /// into, and the thirteen test doubles inherit "no" rather than a claim they cannot honour.</para>
    ///
    /// <para>Checked by <c>DeviceSessionService</c> before a pass-through is accepted, so the refusal
    /// names the device instead of the measurement coming back quiet.</para>
    /// </summary>
    bool SupportsPassthrough => false;

    /// <summary>
    /// Whether this device honours <see cref="OutputBalanced"/> — i.e. whether its outputs are a
    /// +/− pair whose − leg carries the + leg inverted. See <see cref="OutputConnection"/>.
    ///
    /// <para><b>False by default, for <see cref="SupportsPassthrough"/>'s reason.</b> A device that
    /// silently ignored the setting would play every level 6 dB hot into a balanced DUT while the
    /// level box claimed otherwise, so the session reads an unsupported device as unbalanced and the
    /// status bar offers no control for it. A sound card is unsupported: its output full scale is
    /// calibrated at whatever connection the user measured it with.</para>
    /// </summary>
    bool SupportsBalancedOutput => false;

    /// <summary>
    /// Whether the DUT is driven from both output legs, so every generator level means the voltage
    /// between them and the device plays half of it on each — see <see cref="OutputConnection"/>.
    /// Written by the session only while nothing plays, a flip under a voiced generator being a 6 dB
    /// step into the DUT. An inert default for the devices that do not support it.
    /// </summary>
    bool OutputBalanced
    {
        get => false;
        set { }
    }

    /// <summary>
    /// The lowest frequency this analyzer can actually excite, in Hz. 0 means no floor, which is the
    /// default and is the QA403's answer — it is DC-coupled, so the 2 Hz chirp starts used for
    /// transformer work all reach the DUT.
    ///
    /// <para>A sound card is AC-coupled at <b>both</b> ends, and below its corner nothing fails: the
    /// deconvolution divides by the stimulus it meant to play, so the card's own high-pass lands on
    /// the trace as the DUT's roll-off with normal coherence. A DC-coupled front-end fixes only the
    /// input side, because the card's output coupling still limits the stimulus — which is why this
    /// belongs to the device rather than to the wiring.</para>
    /// </summary>
    double MinStimulusFrequencyHz => 0.0;

    /// <summary>
    /// Raised when the transport detects the physical device is gone (e.g. unplugged mid-stream).
    /// Implementations must never throw this condition into <see cref="StreamAsync"/>'s
    /// <c>await foreach</c> — they end the enumeration cleanly and raise this event instead, so
    /// callers can surface a device-lost state to the UI. <see cref="Simulation.SimulatedDevice"/>
    /// never raises it; real hardware has no equivalent for the simulator.
    /// </summary>
    event EventHandler? DeviceLost;

    /// <summary>
    /// The input range the hardware is actually on right now. Read this rather than remembering
    /// whatever was last passed to <see cref="SetInputRangeAsync"/>: autoranging moves the range on
    /// its own, and a caller-side cache silently becomes a lie the moment it does — which is exactly
    /// how the UI came to report a range the device was not using.
    /// </summary>
    double InputRangeDbv { get; }

    /// <summary>
    /// The level at which an input's converter runs out of codes on <paramref name="rangeDbv"/>: the
    /// RMS of the largest sine it can take, analyzer volts. What 0 dBFS is on the level meters.
    ///
    /// <para>The range's own label by default. The QA40x answers from its calibration page, which
    /// puts it about half a decibel over the label, and a sound card per input, its range being the
    /// lower of the two.</para>
    /// </summary>
    double InputFullScaleDbv(double rangeDbv, int channel) => rangeDbv;

    /// <summary>
    /// Whether the device may step <see cref="InputRangeDbv"/> on its own. Settable while connected;
    /// <c>false</c> means an explicit <see cref="SetInputRangeAsync"/> stays put. Always false (and
    /// ignored) on devices with no autoranging of their own, e.g. the simulator.
    /// </summary>
    bool AutoRangeEnabled { get; set; }

    /// <summary>
    /// How long, in milliseconds, a peak must stay continuously under-range before autoranging
    /// steps to a more sensitive range. Settable while connected; ignored (but harmlessly stored)
    /// on devices with no autoranging of their own, e.g. the simulator. See
    /// <see cref="Hardware.Qa40xAutoRanger.StepDownDelayMs"/> for why this is time-based.
    /// </summary>
    double AutoRangeStepDownDelayMs { get; set; }

    /// <summary>
    /// Whether autoranging may step to a *more sensitive* range on its own. Clearing this while
    /// <see cref="AutoRangeEnabled"/> stays set leaves clip protection live but makes an explicit
    /// <see cref="SetInputRangeAsync"/> stick — what a caller that predicts the range itself needs,
    /// since with step-down live any range set above the signal is walked back down. Settable while
    /// connected; ignored (but harmlessly stored) on devices with no autoranging of their own.
    /// See <see cref="Hardware.Qa40xAutoRanger.StepDownEnabled"/>.
    /// </summary>
    bool AutoRangeStepDownEnabled { get; set; }

    /// <summary>
    /// RX chunks discarded because the consumer could not keep up, <b>for the current acquisition</b>
    /// — the count starts again with every stream. Not a cosmetic statistic: a dropped chunk is a
    /// hole in the sample stream, so the next FFT record is spliced — which smears tones into skirts
    /// and lifts the broadband noise floor. Any non-zero value means measured noise numbers are
    /// suspect. Always 0 for the simulator.
    ///
    /// <para>Per-acquisition rather than cumulative because that is the only question these numbers
    /// are ever asked: whether the measurement on screen can be trusted. A running total cannot say —
    /// a stale count from an earlier run is indistinguishable from one that just happened, and the
    /// only way to tell was to note the number, run again, and subtract.</para>
    ///
    /// <para>It counts holes in the captured stream wherever they were made, not only the ones a
    /// host-side queue overflowed for: a sound card adds the transfers its driver reported an input
    /// overflow on, and a QA40x adds the transfers during which its own transfer loop was slower
    /// than the analyzer, so the analyzer had nowhere to deliver its input
    /// (<c>TransferPumpDiagnostics.OverrunIterations</c>). The device's log says which.</para>
    /// </summary>
    long DroppedRxChunks { get; }

    /// <summary>
    /// Assembled PCM blocks discarded because whoever consumes <see cref="StreamAsync"/> could not
    /// keep up with calibration, <b>for the current acquisition</b> — reset with every stream, on the
    /// same terms as <see cref="DroppedRxChunks"/>. Always 0 for the simulator.
    ///
    /// <para>Deliberately separate from <see cref="DroppedRxChunks"/> rather than summed into it:
    /// the two name different halves of the pipeline. RX chunks drop when the *assembler* fell
    /// behind the transfer pump; blocks drop when the *consumer* fell behind the assembler. One
    /// combined number says "something fell behind" and leaves the next person to guess which.</para>
    ///
    /// <para>Separate, but it must still be <i>reported</i>. This existed and was logged for weeks
    /// while only <see cref="DroppedRxChunks"/> reached the status endpoint, so the UI and the API
    /// both said 0 through runs that dropped 14, 74 and even 439 blocks — 439 being 1.8 million
    /// frames, over 9 seconds of audio missing from a single run. A hole this size splices every FFT
    /// record spanning it, and two separate investigations were sent down the wrong path by a status
    /// field that read clean. A counter that is not surfaced is not instrumentation.</para>
    /// </summary>
    long DroppedBlocks { get; }

    /// <summary>
    /// Frames of audio that are already committed to the hardware when a stimulus change
    /// (<see cref="ConfigureGeneratorAsync"/>, <see cref="SetInputRangeAsync"/>,
    /// <see cref="SetOutputRangeAsync"/>) returns, and which therefore still carry the *old*
    /// stimulus when they arrive on <see cref="StreamAsync"/>.
    ///
    /// <para>Anything that empties a buffer in response to such a change has to discard this many
    /// frames as well, or it re-fills with pre-change audio and the discontinuity ends up inside the
    /// very record the flush existed to protect. Measured on a QA403 at 48/96/192 kHz: 3200/6272/12416
    /// frames, i.e. the DAC's committed-but-unplayed TX queue and nothing else — flat in *time* at
    /// every rate, by design, which is the whole point of <c>Qa40xUsbDevice.TargetInFlightSeconds</c>
    /// being a budget rather than a transfer count. Those figures are the 65 ms budget of the day they
    /// were taken; it is 128 ms now, so the same arithmetic gives 138.7/133.3/130.7/129.3 ms at
    /// 48/96/192/384 kHz (the queue plus <c>StimulusLatencySlackFrames</c>, which is a fixed chunk and
    /// so shrinks in time as the rate rises).</para>
    ///
    /// <para>One block for the simulator: it synthesizes each block from the configuration as it
    /// stood when the block started, so the block in progress when a change returns is still the
    /// old stimulus. It claimed zero until 2026-09-11, and a THD sweep whose records were one block
    /// long read the previous point's tone about one time in five.</para>
    /// </summary>
    int StimulusLatencyFrames(double sampleRateHz);

    /// <summary>
    /// How many frames to throw away after a stream has been <b>opened</b>, before anything is
    /// analysed — the device's own settling, as distinct from the DUT's (the capture delay) and
    /// from audio already committed to the DAC (<see cref="StimulusLatencyFrames"/>).
    ///
    /// <para><b>Zero by default, and that is right for everything with a fixed clock.</b> A QA403
    /// is running at its rate the moment the interface is claimed. A sound card is not: an ASIO
    /// driver re-clocks the hardware for a rate it is not already running at, and it is audibly
    /// unsettled afterwards — a card shared with Windows playback takes that playback down with it.
    /// Measured on a MOTU M4 (2026-10-01), the first records after an open read THD 45–90 % before
    /// settling at 0.0004 %.</para>
    ///
    /// <para>Only on an <i>open</i>: a start that reuses a running stream has nothing to settle, and
    /// paying this on every RUN would be two seconds of nothing for no reason.</para>
    /// </summary>
    int StreamStartSettleFrames(double sampleRateHz) => 0;

    /// <summary>
    /// How many holes this device has put in the <i>stimulus</i> since the stream was opened — a
    /// monotonically increasing count, zero for a device whose output cannot gap.
    ///
    /// <para><b>It exists because a hole in what is played is a splice in what comes back, and on a
    /// split bench nothing else can say so.</b> A duplex device answers for both directions at once:
    /// a sound card that underflows its output flags the <i>next input block</i> it produces, and
    /// the pipeline throws the record away. An output-only card produces no input blocks at all —
    /// "a generator wearing an IAnalyzerDevice's interface" — so that flag has nowhere to ride, and
    /// the capturing half is a different device that knows nothing about it. Reported from a
    /// DAC-Q5 → QA402 bench on 2026-11-27; the counters there were zero, so this is the gap the
    /// report exposed rather than its cause.</para>
    ///
    /// <para>A count rather than an event, so the reader polls it per block with no subscription to
    /// unwind and no ordering to get wrong; and <see cref="System.Threading.Interlocked"/>-updated,
    /// since it is written on the transfer thread and read on the consumer's. Only
    /// <c>SplitAnalyzerDevice</c> reads it — a duplex device must <b>not</b>, or its own
    /// <c>StartsAfterDiscontinuity</c> and this would flush the same gap twice.</para>
    /// </summary>
    long StimulusDiscontinuities => 0;

    /// <summary>
    /// The highest sample rate at which this analyzer's <i>generator</i> may be driven, when that is
    /// lower than the highest rate it can <i>capture</i> at. <see cref="double.PositiveInfinity"/>
    /// means no such limit, which is true of every implementation but the QA403.
    ///
    /// <para>A default member, like <see cref="Telemetry"/> and
    /// <see cref="StreamStartSettleFrames"/>, so that only the one implementation with the
    /// limitation has to mention it and the test doubles need no edit.</para>
    ///
    /// <para><b>Why this exists.</b> The QA403 captures correctly at 384 kHz and emits garbage from
    /// its DAC there — see <see cref="DeviceCapabilities.Qa403Experimental"/> for the measurements.
    /// That garbage carries enough near-DC content to cycle the device's own output protection relay,
    /// and a <c>StreamingStop</c> did not clear it, so the limit is a hardware-protection rule rather
    /// than a measurement-quality one. A caller must refuse to configure a live generator above this
    /// rate; it is deliberately not silently clamped, because quietly playing a different stimulus
    /// than the one asked for is its own class of wrong answer.</para>
    /// </summary>
    double MaxGeneratorSampleRateHz => double.PositiveInfinity;

    /// <summary>
    /// The rate this analyzer's <i>generator</i> is being driven at, when that is not the rate
    /// <see cref="StreamAsync"/> was asked for. Null -- the default -- means "the stream's own
    /// rate", which is true of every device with one clock.
    ///
    /// <para>Only a composite analyzer answers this: there the DAC and the ADC are two devices with
    /// two crystals, and nothing makes them run at one rate. A deliberate benefit rather than a
    /// compromise -- a DAC under test wants its own rate, ultrasonic residue wants a fast ADC and
    /// only a slow DAC, and the QA403's 384 kHz input is only usable at all when the stimulus comes
    /// from somewhere other than its own DAC.</para>
    ///
    /// <para><b>A default member, and <c>double?</c> rather than a sentinel</b>, for the two reasons
    /// the members above it are: only the one implementation that has the property mentions it, so
    /// the app's test doubles need no edit; and a non-finite double cannot be serialized --
    /// <c>System.Text.Json</c> refuses one and finds out part way through, truncating the response
    /// behind a 200 OK, which is why <c>DeviceSessionService.MaxGeneratorSampleRateHz</c> maps
    /// infinity to null on its way to the wire.</para>
    ///
    /// <para>It is a <i>report</i>, not a setting: the composite is told its generator rate when it
    /// is built, and every rate-dependent generator quantity -- the chirp's period, a square's
    /// quantised frame count, the periodic-noise crest factor -- is read from here rather than from
    /// the analysis rate. Tone <i>snapping</i> deliberately is not: it snaps to analysis bins, which
    /// is the whole reason tones survive two clocks.</para>
    /// </summary>
    double? GeneratorSampleRateHz => null;

    /// <summary>
    /// Where this device copies the samples it hands its DAC, or null -- the default -- for no
    /// copying at all. Set by the session while the stream recorder is armed, cleared when it is
    /// not; see <see cref="IStimulusTap"/> for what the recording can and cannot answer, and for why
    /// an implementation may do nothing but copy the span.
    ///
    /// <para>A default member with an inert setter, the way <see cref="Telemetry"/> is a default
    /// getter: a device that synthesizes nothing (and every test double that wraps one) needs no
    /// edit, and a device that does implements the property for real. Assigning to one that has not
    /// is silently a no-op, which is the correct behaviour for a diagnostic -- a recording of a
    /// device that cannot be recorded is an empty output file, not a failed acquisition.</para>
    /// </summary>
    IStimulusTap? StimulusTap
    {
        get => null;
        set { }
    }

    /// <summary>
    /// Where this device's DAC samples come from instead of being synthesized, or null -- the
    /// default -- for the ordinary case where every sample is a pure function of the frame index.
    /// Set by the session while a pass-through is configured; see <see cref="IStimulusSource"/> for
    /// the contract, which is <see cref="StimulusTap"/>'s mirror.
    ///
    /// <para>Read <b>once per chunk</b>, above the per-channel kind switch rather than inside it: a
    /// source fills a frame pair at a time, so the transfer loop pays one virtual call and a copy
    /// per chunk instead of two per sample.</para>
    ///
    /// <para>A default member with an inert setter like the tap's, so none of the test doubles needs
    /// an edit -- but unlike the tap, <b>a setter that silently does nothing is not harmless here</b>:
    /// a recording of a device that cannot be recorded is an empty file, where a pass-through on a
    /// device that ignores this plays whatever the kind switch makes of a stimulus it does not know,
    /// which is silence at best. So the session refuses the kind outright unless
    /// <see cref="SupportsPassthrough"/> says the device implements it, and this default exists for
    /// the doubles rather than as a fallback.</para>
    /// </summary>
    IStimulusSource? StimulusSource
    {
        get => null;
        set { }
    }

    /// <summary><paramref name="dbv"/> must be one of <see cref="DeviceCapabilities.InputRangesDbv"/>.</summary>
    Task SetInputRangeAsync(double dbv, CancellationToken ct);

    /// <summary><paramref name="dbv"/> must be one of <see cref="DeviceCapabilities.OutputRangesDbv"/>.</summary>
    Task SetOutputRangeAsync(double dbv, CancellationToken ct);

    Task ConfigureGeneratorAsync(GeneratorConfig config, CancellationToken ct);

    /// <summary>
    /// Streams calibrated PCM blocks at real-time cadence for the configured sample rate,
    /// until <paramref name="ct"/> is cancelled or <see cref="StopAsync"/> is called. Each
    /// yielded <see cref="PcmBlock"/> is owned by the caller — see its XML doc for the
    /// disposal contract.
    /// </summary>
    IAsyncEnumerable<PcmBlock> StreamAsync(AcquisitionConfig config, CancellationToken ct);

    Task StopAsync();
}
