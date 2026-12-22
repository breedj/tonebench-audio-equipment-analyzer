using System.Buffers;
using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Threading.Channels;
using Microsoft.Extensions.Logging;
using Tonebench.Device.Hardware;

namespace Tonebench.Device.SoundCard;

/// <summary>Thrown when the configured card is not there — the analyzer's <c>Qa40xDeviceNotFoundException</c>.</summary>
public sealed class SoundCardNotFoundException(string message) : Exception(message);

/// <summary>
/// A sound card as a calibrated analyzer, over PortAudio.
///
/// <para>Three things about it differ from the QA403 and all three are visible from outside.
/// It has <b>one input range and one output range</b> — the card's own full scale, as
/// <see cref="SoundCardCalibration"/> measured it — so <see cref="HasInputAutoRanging"/> is false
/// and no runner tries to range it. It declares a <b>minimum stimulus frequency</b>, because a
/// card is AC-coupled at both ends and below that corner a sweep reports the card's own high-pass
/// as DUT response. And its <b>sample rates are probed</b>, not assumed: only those of
/// 48/96/192 kHz the hardware actually accepts are offered.</para>
///
/// <para>Everything native happens on <see cref="StaDispatcher"/>'s thread, which on Windows is a
/// single-threaded apartment. That is not tidiness — ASIO is COM, and from an MTA thread PortAudio
/// enumerates no ASIO devices at all. It also gives the streaming loop the dedicated thread the
/// project's rules ask for, off the thread pool entirely.</para>
/// </summary>
public sealed class SoundCardDevice : IAnalyzerDevice, IDisposable
{
    /// <summary>
    /// Frames per PortAudio transfer. Small enough that the read paces the loop tightly, large
    /// enough not to spend the thread in transfer overhead — the same tradeoff as the QA403's
    /// 512-frame chunks, one step larger because a sound card's own buffer is coarser.
    /// </summary>
    private const int TransferFrames = 1024;

    /// <summary>
    /// How much audio PortAudio is asked to buffer each way, <b>in seconds</b>.
    ///
    /// <para>A time and not a frame count, for the reason the QA403's <c>TargetInFlightSeconds</c>
    /// is one: a buffer fixed in frames holds half as long at twice the rate. Inheriting the
    /// device's own <c>defaultLowInputLatency</c> — which an ASIO driver reports as its buffer
    /// size, a frame count — did exactly that, and it was measurable. Starting a stream on a
    /// MOTU M4 and leaving it running, the dropped-chunk count settled at <b>0 at 48 kHz, 3 at
    /// 96 kHz and 7 at 192 kHz</b> and then never moved again: a fixed ~35 ms of audio accumulating
    /// while the stream starts, against a ring that was 2.73 s at 48 kHz and a quarter of that at
    /// 192 kHz. Reported as "a lot of dropped when using the soundcard, especially after I change
    /// the sample rate" — a rate change opens a new stream, so it brings a fresh batch.</para>
    ///
    /// <para>It is the <i>output</i> side of this that <see cref="StimulusLatencyFrames"/> reads,
    /// so raising it lengthens the discard after every stimulus change by the same amount. That is
    /// the correct trade and not a cost worth minimising: a discard is exact, and a hole in the
    /// stream is not. Measured, so the trade is a number rather than an assertion: a 73-point
    /// THD-vs-frequency sweep at 192 kHz went from 273.8 s to 281 s, <b>+2.6 %</b>, with every
    /// point still on its own grid frequency and the loopback still reading 0.005 % THD and 76 dB
    /// SNR — i.e. the longer discard is spent waiting, not on stale audio.</para>
    /// </summary>
    private const double TargetBufferedSeconds = 0.128;

    /// <summary>
    /// How much audio is kept queued ahead of the DAC, as a time budget rather than a transfer
    /// count, for the reason <c>Qa40xUsbDevice.QueueDepthFor</c> gives: a fixed count shrinks the
    /// buffered time as the rate rises, which is exactly how DAC dropouts came to be "worse at
    /// higher sample rate".
    ///
    /// <para>This is what <see cref="StimulusLatencyFrames"/> reports, and it is ours to choose:
    /// PortAudio's own buffer is only a capacity, and a duplex stream is paced by its reads, so the
    /// queue sits wherever it was primed.</para>
    /// </summary>
    private const double TargetInFlightSeconds = 0.064;

    /// <summary>
    /// How much of PortAudio's output ring the priming may occupy. The rest is the room the next
    /// blocking <c>Pa_WriteStream</c> needs: fill the ring and the write waits for the DAC to free
    /// a transfer's worth, which on a stream that is already late is how a hiccup becomes the
    /// "Wait timed out" that kills it.
    /// </summary>
    private const double OutputRingFraction = 0.6;

    /// <summary>
    /// How many whole transfers of stimulus to hold ahead of the DAC, given the ring PortAudio
    /// actually allocated. One place, because two things need the same answer and must not drift:
    /// the pump, which does the priming, and <see cref="StimulusLatencyFrames"/>, which has to say
    /// how much committed audio a stimulus change must outrun. They disagreed — the pump primed
    /// this, while the latency reported the ring's whole <i>capacity</i>, which is the figure that
    /// method's own remarks say it is not. Harmless while the two were close; a 4x discard on
    /// every tone of every sweep once the ring is asked for in time, and 2.7 s a tone on WASAPI
    /// exclusive, which reports 131072 frames whatever is asked of it.
    /// </summary>
    private static int PrimeTransfersFor(double outputLatencyS, double sampleRateHz)
    {
        int ringFrames = (int)(outputLatencyS * sampleRateHz);
        double primeSeconds = Math.Min(
            TargetInFlightSeconds, ringFrames * OutputRingFraction / sampleRateHz);
        return Math.Max(1, (int)(primeSeconds * sampleRateHz / TransferFrames));
    }

    private readonly IPortAudio _portAudio;
    private readonly ILogger<SoundCardDevice> _logger;
    private readonly Lock _stateGate = new();

    private SoundCardSettings _settings;
    private SoundCardCalibration _calibration;
    private DeviceCapabilities _capabilities = DeviceCapabilities.Qa403;
    private GeneratorConfig _generator = new(ChannelGeneratorConfig.Off, ChannelGeneratorConfig.Off);

    private volatile bool _connected;
    private volatile int _stimulusLatencyFrames;
    /// <inheritdoc />
    public int StreamStartSettleFrames(double sampleRateHz) => SettleFramesFor(_settings, sampleRateHz);

    private static int SettleFramesFor(SoundCardSettings settings, double sampleRateHz) =>
        (int)Math.Round(Math.Max(0.0, settings.StreamStartSettleMs) / 1000.0 * sampleRateHz);

    /// <summary>The rate the last stream was opened at, so a reopen at the same rate costs nothing. 0 until one has been.</summary>
    private double _lastOpenedSampleRateHz;

    private long _droppedRxChunks;
    private long _droppedBlocks;

    /// <summary>
    /// Backs <see cref="StimulusDiscontinuities"/>: one per output underflow or timed-out write,
    /// i.e. per hole this card has put in what it is playing. Written on the transfer thread and
    /// read on another, so every touch goes through <see cref="Interlocked"/>.
    /// </summary>
    private long _stimulusDiscontinuities;

    private volatile bool _stopRequested;

    /// <summary>
    /// Where each output block is copied while the stream recorder is armed, or null. Volatile and
    /// read per block, so arming takes effect on a running stream -- see <see cref="IStimulusTap"/>.
    /// </summary>
    private volatile IStimulusTap? _stimulusTap;

    /// <summary>Where a pass-through's samples come from, or null -- read per block for the tap's reason. See <see cref="IStimulusSource"/>.</summary>
    private volatile IStimulusSource? _stimulusSource;

    /// <summary>
    /// A transfer-loop thread of this device's own, or null to share the library's one.
    ///
    /// <para><b>Null is a one-card bench, and it is the default because it is the behaviour every
    /// measurement in this app was taken with.</b> The loop <i>occupies</i> the thread it is posted
    /// to for the stream's whole life, so two devices sharing one dispatcher means the second one's
    /// pump queues behind the first and never runs -- no exception and no log line, just an
    /// acquisition that produces nothing. That is why a card on both halves of a split used to be
    /// refused outright.</para>
    ///
    /// <para>Given one of these, two cards can stream at once, each paced by its own clock, which
    /// is the whole point: a single loop blocking on both directions couples the two clocks exactly
    /// as one duplex stream across two devices does, and accumulates the difference at the ppm rate
    /// until the ring slips.</para>
    /// </summary>
    private readonly StaDispatcher? _ownLoopDispatcher;

    public SoundCardDevice(
        SoundCardSettings settings,
        SoundCardCalibration calibration,
        ILogger<SoundCardDevice> logger,
        bool ownStreamThread = false)
        : this(settings, calibration, logger, PortAudioNative.Shared, ownStreamThread)
    {
    }

    /// <summary>The seam the tests use: a fake PortAudio, so everything above the interop runs without a card.</summary>
    internal SoundCardDevice(
        SoundCardSettings settings,
        SoundCardCalibration calibration,
        ILogger<SoundCardDevice> logger,
        IPortAudio portAudio,
        bool ownStreamThread = false)
    {
        _settings = settings;
        _calibration = calibration;
        _logger = logger;
        _portAudio = portAudio;

        if (ownStreamThread)
        {
            // Named after the direction rather than the card: the name reaches a crash dump, and
            // on a two-card bench "which half was this" is the question being asked of it.
            _ownLoopDispatcher = new StaDispatcher(
                $"PortAudio pump ({settings.Direction})");
        }
    }

    /// <summary>
    /// The thread this device's transfer loop runs on, and the one its stream's reads and writes
    /// are issued from. Its own where it was given one, otherwise the library's.
    /// </summary>
    private StaDispatcher LoopDispatcher => _ownLoopDispatcher ?? _portAudio.Dispatcher;

    public DeviceCapabilities Capabilities => _capabilities;

    /// <inheritdoc />
    /// <remarks>One fixed range, so there is nothing to step and no runner should try.</remarks>
    public bool HasInputAutoRanging => false;

    /// <inheritdoc />
    public IStimulusTap? StimulusTap
    {
        get => _stimulusTap;
        set => _stimulusTap = value;
    }

    /// <inheritdoc />
    public IStimulusSource? StimulusSource
    {
        get => _stimulusSource;
        set => _stimulusSource = value;
    }

    /// <inheritdoc />
    public bool SupportsPassthrough => true;

    /// <inheritdoc />
    /// <remarks>Declared per card, because a front-end changes where the corner is.</remarks>
    public double MinStimulusFrequencyHz => _settings.MinStimulusFrequencyHz;

    public double InputRangeDbv => _calibration.InputRangeDbv;

    /// <inheritdoc />
    public double InputFullScaleDbv(double rangeDbv, int channel) => _calibration.InputFullScaleDbv(channel);

    public bool AutoRangeEnabled { get => false; set { } }

    public double AutoRangeStepDownDelayMs { get; set; } = Qa40xAutoRanger.DefaultStepDownDelayMs;

    public bool AutoRangeStepDownEnabled { get; set; } = true;

    public long DroppedRxChunks => Interlocked.Read(ref _droppedRxChunks);

    public long DroppedBlocks => Interlocked.Read(ref _droppedBlocks);

    /// <inheritdoc />
    public long StimulusDiscontinuities => Interlocked.Read(ref _stimulusDiscontinuities);

    /// <summary>Never raised by polling: a card that disappears surfaces as a failed transfer in the stream.</summary>
    public event EventHandler? DeviceLost;

    /// <inheritdoc />
    /// <remarks>
    /// The audio already queued ahead of the DAC when a stimulus change returns. It is the queue
    /// this device primes and holds, not PortAudio's reported latency — that figure is the buffer's
    /// capacity, and on WASAPI exclusive it is 131072 frames whatever is asked for.
    /// </remarks>
    public int StimulusLatencyFrames(double sampleRateHz)
    {
        int running = _stimulusLatencyFrames;
        return running > 0 ? running : QueueFramesFor(sampleRateHz) + TransferFrames;
    }

    public Task<DeviceInfo> ConnectAsync(CancellationToken ct)
    {
        // IsUsable, not IsConfigured: one direction is enough to open a stream, which is what a
        // capture-only ADC and a playback-only DAC each need. A bench with only one of the two is
        // half an analyzer and the caller above decides what to do about that; refusing it here
        // made the device unopenable at all.
        if (!_settings.IsUsable)
            throw new SoundCardNotFoundException("No sound card has been chosen yet. Pick one in the sound-card settings.");

        var enumerator = new SoundCardEnumerator(_portAudio);

        SoundCardDeviceDescriptor? input = null;
        if (_settings.HasInput)
        {
            input = enumerator.Find(_settings.InputHostApi, _settings.InputDeviceName)
                ?? throw new SoundCardNotFoundException(
                    $"The input '{_settings.InputDeviceName}' ({_settings.InputHostApi}) is not there. Plug the card in, or pick another in the sound-card settings.");

            // The picker no longer offers one, but a document written before it stopped still names
            // one -- and opening it is the worst failure available here: WASAPI hands out loopback
            // data only while something is rendering to that endpoint, so an idle one delivers no
            // first buffer, the pump waits for it as it would for a driver spinning up, and the
            // acquisition runs for ever with nothing arriving and nothing said.
            if (SoundCardEnumerator.IsRenderLoopback(input.Name))
            {
                throw new SoundCardNotFoundException(
                    $"'{input.Name}' is not a recording device: Windows offers it beside every "
                    + "playback device so an app can capture what is being played to it, after the "
                    + "mixer and before the converter. There is no analog input in it, so it cannot "
                    + "hear what the analyzer plays. Pick the card's own input in the sound-card "
                    + "settings.");
            }
        }

        SoundCardDeviceDescriptor? output = null;
        if (_settings.HasOutput)
        {
            output = enumerator.Find(_settings.OutputHostApi, _settings.OutputDeviceName)
                ?? throw new SoundCardNotFoundException(
                    $"The output '{_settings.OutputDeviceName}' ({_settings.OutputHostApi}) is not there. Plug the card in, or pick another in the sound-card settings.");
        }

        RequireChannels(input, output);

        // Ahead of the rate probe, which cannot tell "this pairing is refused outright" from
        // "this card does not do 192 kHz" -- both arrive as an empty list.
        if (SoundCardEnumerator.DuplexCombinationProblem(input, output) is { } combinationProblem)
            throw new SoundCardNotFoundException(combinationProblem);

        // A sound card is one interface. Refused here rather than where the bench is chosen,
        // because this is the one place every path reaches -- the picker, a restored document and a
        // split half alike -- and because a split half has one direction masked off, so it carries
        // a null side and this says nothing about it. The migration (config 006) is what stops an
        // existing two-card bench ever arriving here; this is the backstop under it.
        if (SoundCardEnumerator.OneInterfaceProblem(input, output) is { } narrowing)
            throw new SoundCardNotFoundException(narrowing);

        var rates = enumerator.SupportedRatesHz(
            input, output, exclusive: true, InputChannelCount, OutputChannelCount);

        if (rates.Count == 0)
        {
            // Whichever side exists -- on a one-direction stream the other is not a device at all,
            // so naming it would print an empty string.
            string named = (input ?? output)!.Name;

            // Derived from the candidate list rather than written out. It read "48, 96 or 192 kHz"
            // for as long as those were the only three, and went stale unnoticed twice -- when
            // 384 and 768 kHz were added on 2026-11-13 and the 44.1 kHz family on 2026-11-14 --
            // naming a shorter list than the card had actually been asked about.
            string offered = string.Join(
                ", ", SoundCardEnumerator.CandidateRatesHz.Select(rate => $"{rate / 1000.0:0.###}"));
            throw new SoundCardNotFoundException(
                $"'{named}' accepts none of the rates this analyzer measures at ({offered} kHz).");
        }

        lock (_stateGate)
        {
            _capabilities = new DeviceCapabilities(
                SampleRatesHz: rates,
                InputRangesDbv: [_calibration.InputRangeDbv],
                OutputRangesDbv: [_calibration.OutputRangeDbv],
                MaxChannelCount: 2);
        }

        _connected = true;

        // Only a bench holding both directions has a pairing to doubt. A one-direction stream is
        // one device and therefore one clock; the clock question does not disappear, it moves up a
        // level, to whatever supplies the other half of the bench — and that is where the warning
        // belongs, because this device cannot see it.
        if (input is not null && output is not null
            && SoundCardEnumerator.Pairing(input, output) == SoundCardPairing.Unknown)
        {
            _logger.LogWarning(
                "Sound card input '{Input}' and output '{Output}' may not be the same interface. Two clocks drift, and the drift is reported as DUT response.",
                input.Name, output.Name);
        }

        // Which directions this stream will carry, said once and plainly. A log that named an
        // input and an output unconditionally would invent a device on a one-direction bench, and
        // which half is missing is the first thing a report of "it measures nothing" needs.
        // Which rate families those rates fall in, because that is what decides whether this card
        // can be the generating half of a split against a given capture rate: a stimulus carrying
        // its own period needs the two rates to be an integer ratio, which holds within a family
        // and provably never across one (SoundCardEnumerator.CandidateRatesHz has the arithmetic).
        // A log file sent in is the only durable record of why such a pairing was refused.
        string families = string.Join(
            "+",
            rates.Select(SoundCardEnumerator.FamilyBaseHz)
                .Where(baseHz => baseHz is not null)
                .Distinct()
                .OrderBy(baseHz => baseHz)
                .Select(baseHz => $"{baseHz!.Value / 1000.0:0.###}"));

        _logger.LogInformation(
            "Sound card connected: {HostApi} / {Devices} ({Direction}), rates {Rates} kHz "
                + "(family {Families}), input full scale {InputDbv:0.00} dBV{Calibrated}",
            (input ?? output)!.HostApiName,
            DescribeDevices(input, output),
            _settings.Direction,
            string.Join("/", rates.Select(r => r / 1000)),
            families,
            _calibration.InputRangeDbv,
            _calibration.IsInputCalibrated && _calibration.IsOutputCalibrated ? string.Empty : " (UNCALIBRATED — levels are dBFS)");

        // **Every figure that turns this card's samples into volts, in one line, on its own.**
        // The line above says which card and whether it is calibrated; it cannot be read backwards
        // into a level. These three full-scale figures and the two front-end gains are the whole
        // of the volts conversion, so a reported level that is wrong by 20 dB, or by the
        // 0.05 dB the two channels differ by, is answered here and nowhere else — the alternative
        // is asking the user to screenshot a dialog. The channel offsets are here because a
        // calibration measured on inputs 3/4 and applied to 1/2 reads as a wrong card, and the
        // settle because it is the one setting that decides whether the first record of a run is
        // the card's transient (see SoundCardStreamSettle).
        _logger.LogInformation(
            "Sound card calibration: output full scale {OutMv} mV peak ({OutDbv} dBV), input full scale "
                + "{InLeftMv} / {InRightMv} mV peak (L/R, {ChannelDiff} dB apart), front-end gain "
                + "{GainLeft:0.##} / {GainRight:0.##} dB, input channels {InOffset}+{InOffset2}, output channels "
                + "{OutOffset}+{OutOffset2}, settle {SettleMs:0} ms, stimulus floor {MinHz:0.##} Hz",
            Mv(_calibration.OutputFullScalePeakV), Dbv(_calibration.OutputFullScalePeakV),
            Mv(_calibration.InputFullScalePeakVLeft), Mv(_calibration.InputFullScalePeakVRight),
            _calibration.InputChannelDifferenceDb is { } diff ? diff.ToString("0.000") : "n/a",
            _settings.FrontEndGainLeftDb, _settings.FrontEndGainRightDb,
            _settings.InputChannelOffset + 1, _settings.InputChannelOffset + 2,
            _settings.OutputChannelOffset + 1, _settings.OutputChannelOffset + 2,
            _settings.StreamStartSettleMs, _settings.MinStimulusFrequencyHz);

        // Null is "that step has never been run", which is not 0 mV and not a number at all --
        // printing it as 0 would read as a measured figure of zero. See SoundCardConfig's remarks.
        static string Mv(double? peakV) => peakV is { } v ? (v * 1000.0).ToString("0.0") : "not measured";
        static string Dbv(double? peakV) =>
            peakV is > 0.0 ? SoundCardCalibration.PeakVoltsToDbv(peakV.Value).ToString("0.00") : "n/a";

        return Task.FromResult(new DeviceInfo(
            ProductName: $"{DescribeDevices(input, output)} ({(input ?? output)!.HostApiName})",
            SerialNumber: "—",
            FirmwareVersion: _portAudio.VersionText,
            IsSimulated: false));
    }

    /// <summary>There is nothing to poll: a card that goes away shows up as a failed transfer in the stream.</summary>
    public Task<bool> PingAsync(CancellationToken ct) => Task.FromResult(_connected);

    /// <summary>
    /// One rung, so this only ever confirms the one value — but it still validates, because a
    /// caller asking for a range this card does not have has miscalculated something.
    /// </summary>
    public Task SetInputRangeAsync(double dbv, CancellationToken ct)
    {
        RequireSupportedRange(_capabilities.InputRangesDbv, dbv);
        return Task.CompletedTask;
    }

    public Task SetOutputRangeAsync(double dbv, CancellationToken ct)
    {
        RequireSupportedRange(_capabilities.OutputRangesDbv, dbv);
        return Task.CompletedTask;
    }

    /// <summary>
    /// Publishes the new stimulus. The pump reads it once at the top of each transfer, so a change
    /// landing mid-transfer is in the next one — which is what <see cref="StimulusLatencyFrames"/>
    /// describes, and why it counts the queue as well.
    /// </summary>
    public Task ConfigureGeneratorAsync(GeneratorConfig config, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(config);
        lock (_stateGate)
        {
            _generator = config;
        }

        return Task.CompletedTask;
    }

    public async IAsyncEnumerable<PcmBlock> StreamAsync(
        AcquisitionConfig config, [EnumeratorCancellation] CancellationToken ct)
    {
        if (!_connected)
            throw new InvalidOperationException("Connect the sound card before streaming from it.");

        if (!_capabilities.SampleRatesHz.Contains(config.SampleRateHz))
        {
            throw new ArgumentOutOfRangeException(
                nameof(config), config.SampleRateHz,
                $"This card accepts {string.Join(", ", _capabilities.SampleRatesHz)} Hz.");
        }

        // Per-acquisition, zeroed here rather than at connect: the only question these numbers are
        // ever asked is whether the measurement on screen can be trusted, and a running total
        // cannot answer it.
        Interlocked.Exchange(ref _droppedRxChunks, 0);
        Interlocked.Exchange(ref _droppedBlocks, 0);
        _stopRequested = false;

        // **One pair for the life of the stream.** The stream is opened for the channel counts these
        // settings ask for and its buffers are rented to match, so the loop must go on reading the
        // same pair it was opened with: Apply can swap both fields while it runs, and a loop that
        // re-read them per sample would index a buffer sized for the old channel offset with the
        // new one. The calibration is latched with it because the two are replaced together, and a
        // record scaled half by one full scale and half by another is not a measurement of anything.
        StreamSetup setup;
        lock (_stateGate)
        {
            setup = new StreamSetup(_settings, _calibration);
        }

        SoundCardSettings settings = setup.Settings;

        var enumerator = new SoundCardEnumerator(_portAudio);

        SoundCardDeviceDescriptor? input = null;
        if (settings.HasInput)
        {
            input = enumerator.Find(settings.InputHostApi, settings.InputDeviceName)
                ?? throw new SoundCardNotFoundException("The input device is no longer there.");
        }

        SoundCardDeviceDescriptor? output = null;
        if (settings.HasOutput)
        {
            output = enumerator.Find(settings.OutputHostApi, settings.OutputDeviceName)
                ?? throw new SoundCardNotFoundException("The output device is no longer there.");
        }

        var request = new SoundCardStreamRequest(
            input?.Index ?? 0, setup.InputChannelCount, output?.Index ?? 0, setup.OutputChannelCount,
            config.SampleRateHz, Exclusive: true)
        {
            Direction = settings.Direction,
            // **The rings are asked for in time, and this field is what makes TargetBufferedSeconds
            // real rather than documentation.** Left null, PortAudio sizes both from the driver's
            // own defaultLow*Latency, which an ASIO driver reports as a frame count: on a MOTU M4
            // that is 43 ms in and 30 ms out at 192 kHz, and half of each at 384. See the glitch
            // measurements on TargetBufferedSeconds for why a frame count is the wrong unit here.
            SuggestedLatencyS = TargetBufferedSeconds,
        };

        // Drop-oldest, so a slow consumer never stalls acquisition -- the same contract the QA403's
        // block channel has, and the reason DroppedBlocks exists to report it.
        var blocks = Channel.CreateBounded<PcmBlock>(
            new BoundedChannelOptions(BlockQueueCapacityFor(config.SampleRateHz))
            {
                FullMode = BoundedChannelFullMode.DropOldest,
                SingleReader = true,
                SingleWriter = true,
            },
            dropped =>
            {
                Interlocked.Increment(ref _droppedBlocks);
                dropped.Dispose();
            });

        bool reclocked = ReclockIfNeeded(request, config.SampleRateHz);

        // **The re-clock settle is discarded here, inside the device, and nowhere else.**
        // It used to be a Flush booked by DeviceSessionService.StartAcquisitionCoreAsync, which
        // could not hold: every later Flush *overwrites* the pending discard rather than extending
        // it, so the first tone a runner configured replaced the 3 s settle with the 300 ms capture
        // delay and the transient landed in the measurement. Measured on a MOTU M4 in loopback,
        // entering each run from a different sample rate, 100 % reproducible: a THD-vs-frequency
        // point 1 of THD 4.3 % / SNR 20 dB against 0.0006 % / 85 dB from point 2 on; a THD-vs-
        // amplitude point 1 of THD+N 1.93 % / SNR 34 dB against 72.7 dB; and a frequency-response
        // trace spread over **91 dB with coherence 0.17**, against 0.51 dB and 1.0000 on the very
        // next identical run — the chirp averages the bad record in, so the whole curve goes, not
        // one point. Frames the device never hands out cannot be un-discarded by anything
        // downstream, which is the whole reason it lives here.
        //
        // Only after a re-clock. A same-rate reopen has nothing to settle — measured, and it is
        // also why STOP then RUN at one rate was always clean — so an unconditional settle would
        // charge every run three seconds for nothing.
        int settleFrames = reclocked ? SettleFramesFor(settings, config.SampleRateHz) : 0;

        IPortAudioStream stream = OpenAndStart(request, config.SampleRateHz);
        // The stream's own lifecycle, at Debug: a reopened stream and a reused one behave
        // differently and nothing else in the log distinguishes them.
        // Information, not Debug: these two figures are the size of PortAudio's own ring buffers,
        // which is what decides how much jitter the lockstep read/write loop can absorb before it
        // glitches. A glitch report that does not say what the margin was cannot be acted on.
        _logger.LogInformation(
            "Sound card stream opened at {Rate:0} Hz, input latency {In:0.000} s ({InFrames:0} frames), output latency {Out:0.000} s ({OutFrames:0} frames), transfer {Transfer} frames",
            config.SampleRateHz,
            stream.InputLatencyS, stream.InputLatencyS * config.SampleRateHz,
            stream.OutputLatencyS, stream.OutputLatencyS * config.SampleRateHz,
            TransferFrames);
        var pumpFinished = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        // What the stream actually holds: the queue the pump is about to prime, plus the transfer
        // it will have in hand on top of it. Not PortAudio's reported latency — that is the ring's
        // capacity, and the pump deliberately fills only OutputRingFraction of it.
        _stimulusLatencyFrames =
            (PrimeTransfersFor(stream.OutputLatencyS, config.SampleRateHz) + 1) * TransferFrames;

        // The loop runs on a dispatcher thread -- the apartment ASIO needs, and a dedicated thread
        // rather than the pool, which is what the DAC-gap rule asks for. Which dispatcher is
        // LoopDispatcher's business: the library's on a one-card bench, this device's own when it
        // is one half of a two-card one.
        LoopDispatcher.Post(() =>
        {
            try
            {
                Pump(stream, blocks.Writer, config, settleFrames, request.Direction, setup, ct);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "The sound card's transfer loop stopped.");
                _connected = false;
                DeviceLost?.Invoke(this, EventArgs.Empty);
            }
            finally
            {
                _logger.LogDebug("Sound card transfer loop finished at {Rate:0} Hz", config.SampleRateHz);
                blocks.Writer.TryComplete();
                pumpFinished.TrySetResult();
            }
        });

        try
        {
            await foreach (PcmBlock block in blocks.Reader.ReadAllAsync(ct).ConfigureAwait(false))
                yield return block;
        }
        finally
        {
            // In a finally, and this is the rule the whole type hangs on: consumers routinely break
            // out of the await foreach, and disposal runs finally handlers and nothing else. A
            // stream left open holds the card -- with ASIO, exclusively -- which reads to the user
            // as hardware that needs a power cycle.
            _stopRequested = true;
            await pumpFinished.Task.WaitAsync(TimeSpan.FromSeconds(2)).ConfigureAwait(false);
            stream.Dispose();
            _stimulusLatencyFrames = 0;

            while (blocks.Reader.TryRead(out PcmBlock? leftover))
                leftover.Dispose();
        }
    }

    public Task StopAsync()
    {
        _stopRequested = true;
        return Task.CompletedTask;
    }

    public void Dispose()
    {
        // Asked to stop before the thread is joined, in that order: Dispose on the dispatcher
        // completes its queue and waits for whatever is on it, and what is on it may be a transfer
        // loop that only returns once it sees this flag.
        _stopRequested = true;
        _ownLoopDispatcher?.Dispose();
    }

    /// <summary>
    /// Read, convert, hand on, synthesize, write — in that order, every iteration.
    ///
    /// <para>The read paces the loop: it blocks until the card has a transfer's worth, which is the
    /// device's own clock. Reading before writing is also the documented way not to deadlock a
    /// duplex stream.</para>
    /// </summary>
    private void Pump(
        IPortAudioStream stream, ChannelWriter<PcmBlock> writer, AcquisitionConfig config,
        int settleFrames, SoundCardStreamDirection direction, StreamSetup setup, CancellationToken ct)
    {
        // The pair this stream was opened with -- see StreamAsync, which latches it. Nothing below
        // reads _settings or _calibration, and that is the point.
        SoundCardCalibration calibration = setup.Calibration;
        int inputChannelCount = setup.InputChannelCount;
        int inputChannelOffset = setup.Settings.InputChannelOffset;

        // **Which half of the loop runs, and what paces it.** On a duplex stream the blocking read
        // is the clock and the write rides on it, which is the shape every comment below was
        // written for. A one-direction stream has only one blocking call, so that call is the
        // clock instead: output-only is paced by Write filling the ring, input-only by Read as
        // before. Output-only also yields no blocks at all -- there is nothing to measure -- so it
        // is a generator that happens to be an IAnalyzerDevice, which is exactly what the split
        // device needs of it.
        bool carriesInput = direction != SoundCardStreamDirection.OutputOnly;
        bool carriesOutput = direction != SoundCardStreamDirection.InputOnly;

        int frames = TransferFrames;
        var waveform = new Qa40xGeneratorWaveform(new Random(), config.SampleRateHz);

        float[] inBuffer = ArrayPool<float>.Shared.Rent(frames * inputChannelCount);
        float[] outBuffer = ArrayPool<float>.Shared.Rent(frames * setup.OutputChannelCount);

        // Synthesize's per-channel scratch, in volts. Allocated once for the stream rather than
        // rented: two small arrays that live exactly as long as this loop does.
        double[] leftVolts = new double[frames];
        double[] rightVolts = new double[frames];

        long frameIndex = 0;
        long sequence = 0;
        bool discontinuity = false;
        int settleRemaining = settleFrames;

        // Diagnosis of a glitch, and the only thing that can tell its four causes apart. The pump
        // sets one flag -- PcmBlock.StartsAfterDiscontinuity -- and DeviceSessionService logs that
        // flag with the QA403's wording ("input range stepped by autoranging"), which on a card
        // with no ranger at all names the one cause it cannot be. Read timeout, input overflow,
        // output underflow and write timeout are four different faults with four different fixes,
        // so each is counted and the first few of each are named.
        var sinceLast = Stopwatch.StartNew();
        int readTimeouts = 0, inputOverflows = 0, outputUnderflows = 0, writeTimeouts = 0;

        // **Attribution, and the reason it is here rather than inferred afterwards.** Every one of
        // the four causes above is the *symptom* of the same thing — this thread was not running
        // when the hardware needed it — and a log that says only which ring emptied cannot say
        // whether to raise a priority, enlarge a buffer or stop allocating. So each iteration
        // records how long it ran, read return to read return (nominally one transfer: 5.3 ms at
        // 192 kHz), how much of that the runtime spent with every managed thread suspended, and
        // which of the loop's three segments held it. The same question TransferPumpDiagnostics
        // answers for the QA403, and the same two answers to begin with: a stall with GC flat in it
        // is scheduling, which priority and buffering address; a stall that *is* the GC pause is not
        // something thread priority can help with at all, because a blocking collection suspends an
        // AboveNormal thread exactly as readily as any other. The segment split is what the second
        // of those needed next — see SoundCardLoopTiming, which also says why the frame counts are
        // the discriminator and thread CPU time is not.
        var timing = new SoundCardLoopTiming(frames * 1000.0 / config.SampleRateHz);

        // Out here rather than beside the priming loop, because the margin line in the finally
        // has to report what actually went in -- including when the stream died before it was
        // full, which is exactly the run whose margin someone will want to read.
        int primed = 0;

        // Skipped while sequence is 0: the first iterations are the stream spinning up, where a
        // read waits hundreds of milliseconds for the driver's first buffer and would stand as the
        // worst case for ever. Nothing was at risk then -- there is no audio to lose before the
        // first block, which is the same judgement the startup read timeouts get.
        void NoteIteration()
        {
            if (!timing.ReadReturned(sequence) || sequence == 0)
                return;

            // Only for a window that already ran long: two native calls, on the thread that has to
            // get back to the next transfer, are affordable once in a while and not every 5.3 ms.
            timing.NoteQueue(stream.FramesAvailableToRead(), stream.FramesAvailableToWrite());
        }

        void Glitch(string cause, int count)
        {
            // Every one for the first handful, then only at Debug: a card glitching steadily must
            // not turn the log into the glitch's own biggest cost.
            double ms = sinceLast.Elapsed.TotalMilliseconds;
            sinceLast.Restart();

            // The window that has just closed, for both glitches of one stall: an input overflow is
            // noticed by the read that returned late, an output underflow by the write a few hundred
            // microseconds after it, and quoting the same window is what lets the two lines be read
            // together. The segments tile it, so whichever of the three carries the time is the one
            // to chase -- and the queue reading, when there is one, says whether the data had been
            // waiting for us or had only just been produced.
            SoundCardLoopWindow w = timing.Last;
            if (count <= GlitchesLoggedPerCause)
            {
                _logger.LogInformation(
                    "Sound card stream glitch: {Cause} at block {Sequence}, {Ms:0.0} ms since the previous glitch ({Count} so far this acquisition); "
                        + "this iteration took {LoopMs:0.0} ms — read wait {ReadWaitMs:0.0}, our work {WorkMs:0.0}, write wait {WriteWaitMs:0.0}, "
                        + "of which {GcMs:0.0} ms was GC{Queued}",
                    cause, sequence, ms, count,
                    w.TotalMs, w.ReadWaitMs, w.WorkMs, w.WriteWaitMs, w.GcMs, w.DescribeQueue());
            }
            else
            {
                _logger.LogDebug(
                    "Sound card stream glitch: {Cause} at block {Sequence}, {Ms:0.0} ms since the previous ({Count}); "
                        + "iteration {LoopMs:0.0} ms (read wait {ReadWaitMs:0.0}, work {WorkMs:0.0}, write wait {WriteWaitMs:0.0}), GC {GcMs:0.0} ms",
                    cause, sequence, ms, count,
                    w.TotalMs, w.ReadWaitMs, w.WorkMs, w.WriteWaitMs, w.GcMs);
            }
        }

        try
        {
            // The stream arrives started — see OpenAndStart, which owns that because a failed
            // Pa_StartStream has to be answered by closing and reopening, and this method is given
            // a stream it does not own the lifetime of.

            // Priming: as much audio ahead of the DAC as the ring PortAudio actually allocated will
            // hold, in whole transfers.
            //
            // A duplex blocking stream has to be read and written in lockstep: both directions are
            // serviced by one callback, so writing several transfers ahead without reading backs the
            // input up until the callback stalls and the write times out. Measured on a MOTU M4 over
            // ASIO, priming a 64 ms queue killed the stream about a second in with
            // "Wait timed out" from Pa_WriteStream -- **because 64 ms does not fit**: the ring is
            // sized from the device's own defaultLowOutputLatency, and on that card at 192 kHz it is
            // 5943 frames, i.e. 31 ms. A blocking write waits for room that only frees at the DAC's
            // own rate, so asking for twice the ring waits for ever. That measurement was read as
            // "lockstep allows only one transfer", and it does not: it allows anything the ring
            // holds with a transfer's room to spare.
            //
            // One transfer was 5.3 ms at 192 kHz -- less than a scheduler quantum, against a ring
            // that could hold six times it -- so any stall at all emptied the DAC. Bounded by
            // OutputRingFraction so the next Write never blocks on a full ring, and by the queue
            // this device would choose for itself; see the glitch measurements in StaDispatcher.
            int ringFrames = (int)(stream.OutputLatencyS * config.SampleRateHz);
            int primeTransfers = PrimeTransfersFor(stream.OutputLatencyS, config.SampleRateHz);

            // **A priming write may time out, and that must not be fatal.** This call was the one
            // write in the pump with no timeout handling, which was survivable only while it was
            // made once; asking for three turned a latent fault into a reproducible one. Right
            // after `ReclockIfNeeded` has opened and closed a throwaway stream, the driver is not
            // yet consuming, so `Pa_WriteStream` blocks on a ring that nothing is draining and
            // comes back `paTimedOut` — measured twice on a MOTU M4 on a 48 → 96 and a 96 → 192 kHz
            // change, ~230 ms after the priming began, and the escaping exception took the whole
            // device with it: "The sound card's transfer loop stopped", then DeviceLost, then every
            // later measurement silently running against a session with no device. Nothing else in
            // the log said the stream never opened.
            //
            // **Only one transfer fits before the first read, and the rest go in after it.**
            // Measured with a stopwatch around each write, across a 48 → 96 and a 96 → 192 kHz
            // change: write 0 returns in 0.0–0.8 ms, write 1 then blocks for the stream's whole
            // write timeout (95.5 ms at 96 kHz, 49.7 at 192) and is refused — there is no room
            // because nothing is draining the ring yet. After one read has returned, which is proof
            // the driver is running, the remaining writes return in **0.0 ms**. So the priming is
            // split in two, and a refusal before the first read must not be taken as final: taking
            // it as final leaves every stream that follows a rate change on the 5.3 ms margin this
            // whole change exists to end, which is exactly what an adaptive sweep arranges for
            // itself at every resolution step.
            bool primingFinished = false;

            // Writes until the queue is as deep as asked for, or until the ring refuses more.
            // Called twice: once before the first read, and once after it — see below.
            void Prime(bool running)
            {
                while (!primingFinished && primed < primeTransfers)
                {
                    Synthesize(outBuffer, frames, waveform, frameIndex, config.SampleRateHz, leftVolts, rightVolts, setup);
                    frameIndex += frames;

                    try
                    {
                        stream.Write(outBuffer, frames);
                    }
                    catch (PortAudioException ex) when (ex.ErrorCode == PaError.TimedOut)
                    {
                        // A refusal *before* the first read says only that the driver is not
                        // consuming yet -- there is no room because nothing has drained -- so the
                        // top-up after the first read gets its turn. A refusal once the stream is
                        // demonstrably running is the ring genuinely full, and that is the end of it.
                        primingFinished = running;
                        return;
                    }

                    primed++;
                }

                primingFinished = true;
            }

            if (carriesOutput)
                Prime(running: false);

            // How deep the queue ended up, after the top-up below has had its turn. Logged once,
            // reporting what went in rather than what was asked for, so it can never overstate the
            // margin the stream actually has -- and it is the margin a glitch report has to quote.
            bool marginReported = false;

            int consecutiveTimeouts = 0;

            while (!_stopRequested && !ct.IsCancellationRequested)
            {
                bool overflowed = false;

                // The read is the duplex clock and the input-only clock alike; an output-only
                // stream has no read at all, and asking for one would block for ever on a
                // device that has no capture side to deliver from.
                if (carriesInput)
                {
                    try
                    {
                        overflowed = stream.Read(inBuffer, frames);
                        // Measured here, as the read returns, and not at the top of the loop: that is
                        // the far end of the window a stall lives in. Both glitches this has to
                        // explain are then describing the same window -- an input overflow is noticed
                        // by the read that has just returned late, and an output underflow by the
                        // write a few hundred microseconds after it.
                        NoteIteration();
                        consecutiveTimeouts = 0;
                    }
                    catch (PortAudioException ex) when (ex.ErrorCode == PaError.TimedOut)
                    {
                        NoteIteration();
                        // The device is still there and the next transfer usually succeeds. Tearing the
                        // session down over one would be worse than the hiccup -- the same judgement the
                        // QA403's liveness ping makes about a timeout or a short read. Only a run of
                        // them means the card has actually stopped.
                        if (++consecutiveTimeouts > MaxConsecutiveTimeouts)
                            throw;

                        // **A timeout before the first block has arrived is not a drop**, and counting
                        // it as one was reported as "a lot of dropped when using the soundcard,
                        // especially after I change the sample rate". An ASIO stream takes a few
                        // hundred milliseconds to deliver its first buffer, and every read until then
                        // times out: measured on a MOTU M4, 3 timeouts at 96 kHz and 7 at 192 kHz, all
                        // before block 0, with not a single one afterwards. The count scaled with the
                        // sample rate only because the stream's own read timeout is shorter there --
                        // ~90 ms against ~47 ms -- so more of them fit into the same wait.
                        //
                        // Nothing was lost: there were no samples yet to lose. DroppedRxChunks means a
                        // *hole* in the stream, which per its own rule invalidates a noise measurement,
                        // so reporting a startup wait as one is worse than useless -- it is the number
                        // a user checks to decide whether to believe the screen.
                        if (sequence == 0)
                        {
                            _logger.LogDebug("Waiting for the sound card's first buffer.");
                            continue;
                        }

                        Interlocked.Increment(ref _droppedRxChunks);
                        Glitch("read timed out", ++readTimeouts);
                        discontinuity = true;
                        continue;
                    }
                }

                if (overflowed)
                {
                    // Samples the driver discarded before this transfer: a hole in the stream, not
                    // a skipped display frame. The next block must say so, or a record spanning the
                    // splice reads as a tone smeared into a skirt with the whole floor lifted.
                    Interlocked.Increment(ref _droppedRxChunks);
                    Glitch("input overflowed", ++inputOverflows);
                    discontinuity = true;
                }

                // **The top-up, and it is where the priming usually happens after a rate change.**
                // A read that returned is proof the driver is running and draining the output ring;
                // before that it may be doing neither, which is why the priming ahead of the first
                // read can be refused outright. Measured on a MOTU M4 immediately after
                // ReclockIfNeeded: 1 of 2 transfers accepted at 96 kHz and 1 of 3 at 192 kHz, i.e.
                // exactly the 5.3 ms margin the glitch fix exists to end, reappearing on every
                // stream that follows a rate change -- which an adaptive sweep makes on its own.
                // Writing the shortfall here costs one iteration and nothing afterwards: Prime()
                // stops for good at the first refusal, so a ring that is simply full is asked once.
                if (carriesOutput && !primingFinished)
                    Prime(running: true);

                if (carriesOutput && !marginReported)
                {
                    marginReported = true;
                    _logger.LogInformation(
                        "Primed the sound card's output with {Transfers} transfers ({Frames} frames, {Ms:0.0} ms) of a {RingFrames}-frame ring",
                        primed, primed * frames,
                        primed * frames * 1000.0 / config.SampleRateHz, ringFrames);
                }

                // **The re-clock settle: these frames are thrown away here and never handed out.**
                // The driver is still bringing the hardware to the new rate, and what it returns
                // meanwhile is partly repeated and partly silence -- the analyzer reads it as a
                // chopped tone, which is where THD 4.3 % and a coherence of 0.17 came from. Still
                // read, so the stream stays paced by the device clock; still written to, so the
                // stimulus is playing throughout and the DUT settles on it rather than on the
                // first measured record; counted against *frames*, not the clock, so it is exact.
                //
                // Not a dropped chunk and not a glitch: nothing was lost, because nothing here was
                // ever going to be measured -- the same judgement as the startup read timeouts
                // above, and for the same reason, since DroppedRxChunks is the number a user
                // checks to decide whether to believe the screen.
                if (settleRemaining > 0)
                {
                    settleRemaining -= frames;
                    discontinuity = true;

                    if (carriesOutput)
                    {
                        Synthesize(outBuffer, frames, waveform, frameIndex, config.SampleRateHz, leftVolts, rightVolts, setup);
                        frameIndex += frames;

                        timing.WorkDone();
                        try
                        {
                            stream.Write(outBuffer, frames);
                        }
                        catch (PortAudioException ex) when (ex.ErrorCode == PaError.TimedOut)
                        {
                            if (++consecutiveTimeouts > MaxConsecutiveTimeouts)
                                throw;
                        }
                        finally
                        {
                            timing.WriteDone();
                        }
                    }

                    if (settleRemaining <= 0)
                    {
                        _logger.LogInformation(
                            "Discarded {Ms:0} ms of the sound card's re-clock settle at {Rate:0} Hz; measuring from here",
                            settleFrames * 1000.0 / config.SampleRateHz, config.SampleRateHz);
                    }

                    continue;
                }

                // **An output-only stream produces no blocks, and that is the whole of what it
                // is for.** Nothing was captured, so there is nothing to hand to the consumer, and
                // the enumeration simply yields nothing until it is cancelled -- a generator
                // wearing an IAnalyzerDevice's interface. Note the consequence for the loop
                // timing: `sequence` never advances, so NoteIteration stays silent. That is
                // deliberate rather than an oversight -- its three segments (read wait, our work,
                // write wait) describe a *duplex* iteration, and on a write-paced loop there is no
                // read wait to attribute, so arming it would report a window it cannot explain.
                if (carriesInput)
                {
                    float[] blockBuffer = ArrayPool<float>.Shared.Rent(frames * 2);
                    for (int f = 0; f < frames; f++)
                    {
                        int src = (f * inputChannelCount) + inputChannelOffset;
                        blockBuffer[f * 2] = (float)calibration.SampleToVolts(inBuffer[src], 0);
                        blockBuffer[(f * 2) + 1] = (float)calibration.SampleToVolts(inBuffer[src + 1], 1);
                    }

                    var block = new PcmBlock(
                        blockBuffer, frames * 2, config.SampleRateHz, 2, sequence++,
                        Stopwatch.GetTimestamp(), discontinuity);
                    discontinuity = false;

                    if (!writer.TryWrite(block))
                    {
                        block.Dispose();
                        Interlocked.Increment(ref _droppedBlocks);
                    }
                }

                if (!carriesOutput)
                    continue;

                Synthesize(outBuffer, frames, waveform, frameIndex, config.SampleRateHz, leftVolts, rightVolts, setup);
                frameIndex += frames;

                // Everything from the read returning to here is "our work": the calibration loop,
                // the block hand-off and the synthesis -- and the glitch logging above, which is
                // deliberately inside it, since a log sink that blocks is exactly the kind of thing
                // this split exists to catch.
                timing.WorkDone();
                try
                {
                    // The bool was discarded here, and it is the DAC's own gap: paOutputUnderflowed
                    // says the callback found the ring empty and played silence. That is an audible
                    // hole in the stimulus and a splice in what comes back, and it was invisible --
                    // not counted, not flagged, not logged.
                    if (stream.Write(outBuffer, frames))
                    {
                        Glitch("output underflowed", ++outputUnderflows);
                        discontinuity = true;

                        // Also counted where another device can see it. `discontinuity` rides out on
                        // the next *input* block, which an output-only stream never produces -- so
                        // on a split bench the capturing half would be told nothing at all. See
                        // IAnalyzerDevice.StimulusDiscontinuities.
                        Interlocked.Increment(ref _stimulusDiscontinuities);
                    }
                }
                catch (PortAudioException ex) when (ex.ErrorCode == PaError.TimedOut)
                {
                    // As above, and the more common of the two: the output side is the one that
                    // backs up. The audio for this transfer is lost, which is a gap in the stimulus,
                    // so the next block says the stream broke.
                    if (++consecutiveTimeouts > MaxConsecutiveTimeouts)
                        throw;

                    Glitch("write timed out", ++writeTimeouts);
                    discontinuity = true;
                    Interlocked.Increment(ref _stimulusDiscontinuities);
                }
                finally
                {
                    // In a finally, or a timed-out write's own duration folds into the next read
                    // wait and blames the driver for time this loop spent waiting on the ring.
                    timing.WriteDone();
                }
            }
        }
        finally
        {
            stream.Stop();
            ArrayPool<float>.Shared.Return(inBuffer);
            ArrayPool<float>.Shared.Return(outBuffer);

            // Logged whether or not anything went wrong, because the worst iteration is the
            // number that says how close the stream came -- and a clean run that came within a
            // millisecond of the margin is a report worth having before the next one does not.
            double primeMs = primed * frames * 1000.0 / config.SampleRateHz;

            if (!carriesInput)
            {
                // **A playback-only stream has no per-iteration timing, so it must not print a line
                // of zeros.** NoteIteration is armed on the capture path only -- deliberately, for
                // the reason given where the blocks are built: the three segments describe a *duplex*
                // iteration, and on a write-paced loop there is no read wait to attribute. What that
                // left behind was "margin over 0 blocks ... worst iteration 0.0 ms -- read wait 0.0,
                // our work 0.0, write wait 0.0 ... and 0.0 ms of input ring", which reads as a
                // measurement that failed rather than one that was never taken, and breaks this
                // project's own "absent rather than wrong" rule.
                //
                // Seen in the field 2026-11-28 on a split bench whose generating half was a sound
                // card: the one place a reader would go looking for output-side margin printed
                // nothing but zeros, while that DAC really was glitching. So say what is known --
                // what was primed ahead of the DAC, and which counters carry the answer here.
                _logger.LogInformation(
                    "Sound card stream margin at {Rate:0} Hz: playback only, so the loop is write-paced and "
                        + "there is no per-iteration breakdown to report. {PrimeMs:0.0} ms primed ahead of the DAC; "
                        + "output underflows and write timeouts are the figures that say whether it held",
                    config.SampleRateHz, primeMs);
            }
            else
            {
                SoundCardLoopWindow worst = timing.Worst;
                _logger.LogInformation(
                    "Sound card stream margin over {Blocks} blocks at {Rate:0} Hz: worst iteration {WorstMs:0.0} ms "
                        + "— read wait {ReadWaitMs:0.0}, our work {WorkMs:0.0}, write wait {WriteWaitMs:0.0}, of which "
                        + "{WorstGcMs:0.0} ms was GC — at block {WorstBlock}, against {PrimeMs:0.0} ms primed ahead of the DAC "
                        + "and {InputMs:0.0} ms of input ring{Queued}",
                    sequence, config.SampleRateHz,
                    worst.TotalMs, worst.ReadWaitMs, worst.WorkMs, worst.WriteWaitMs, worst.GcMs, worst.Block,
                    primeMs,
                    stream.InputLatencyS * 1000.0,
                    worst.DescribeQueue());
            }

            if (readTimeouts + inputOverflows + outputUnderflows + writeTimeouts > 0)
            {
                _logger.LogInformation(
                    "Sound card stream summary over {Blocks} blocks at {Rate:0} Hz: {ReadTimeouts} read timeouts, "
                        + "{InputOverflows} input overflows, {OutputUnderflows} output underflows, {WriteTimeouts} write timeouts",
                    sequence, config.SampleRateHz, readTimeouts, inputOverflows, outputUnderflows, writeTimeouts);
            }
        }
    }

    /// <summary>How many of each glitch cause are logged at Information before the rest drop to Debug.</summary>
    private const int GlitchesLoggedPerCause = 10;

    /// <summary>
    /// Fills one transfer from <see cref="Qa40xGeneratorWaveform"/> — reused rather than
    /// reimplemented so the played chirp stays pinned to <c>Tonebench.Dsp.ExponentialChirp</c> by
    /// <c>ChirpFormulaAgreementTests</c>.
    ///
    /// <para><paramref name="frameIndex"/> is monotonic for the life of the stream and never reset:
    /// the chirp wraps by integer modulo on it, and a per-transfer reset would put a phase step at
    /// every seam. The config is read once per transfer, as the simulator reads its profile once
    /// per block and for the same reason. No L/R swap — that is a QA403 DAC quirk.</para>
    /// </summary>
    /// <param name="leftVolts">Scratch for one transfer of the left generator channel, in volts; at least <paramref name="frames"/> long. Owned by the loop, so nothing is rented per transfer.</param>
    /// <param name="rightVolts">The same for the right channel.</param>
    /// <param name="setup">The settings and calibration the stream was opened with; never the live fields.</param>
    private void Synthesize(
        float[] buffer, int frames, Qa40xGeneratorWaveform waveform, long frameIndex, double sampleRateHz,
        double[] leftVolts, double[] rightVolts, StreamSetup setup)
    {
        SoundCardCalibration calibration = setup.Calibration;
        int outputChannelCount = setup.OutputChannelCount;
        int outputChannelOffset = setup.Settings.OutputChannelOffset;

        GeneratorConfig generator;
        lock (_stateGate)
        {
            generator = _generator;
        }

        Array.Clear(buffer, 0, frames * outputChannelCount);

        // Null unless the stream recorder is armed. Rented per block for the reason the QA403's
        // pump rents per chunk: this is a diagnostic that is normally off, and it must not cost a
        // live buffer for the life of every stream.
        var tap = _stimulusTap;
        float[]? tapVolts = tap is null ? null : ArrayPool<float>.Shared.Rent(frames * 2);

        // Filled once per transfer, above the loop, for the reason the QA403's pump does it there:
        // one virtual call and a copy rather than two per sample. No L/R swap -- the source hands out
        // logical order and this device's slots are already in it.
        var source = _stimulusSource;
        bool leftLive = LiveStimulus.IsLive(generator.Left);
        bool rightLive = LiveStimulus.IsLive(generator.Right);
        float[]? liveVolts = source is not null && (leftLive || rightLive)
            ? ArrayPool<float>.Shared.Rent(frames * 2)
            : null;
        if (liveVolts is not null)
        {
            source!.Fill(liveVolts.AsSpan(0, frames * 2), channelCount: 2, sampleRateHz, frameIndex);
        }
        else
        {
            leftLive = false;
            rightLive = false;
        }

        // A whole transfer per channel rather than a sample at a time, for the reason the QA403's
        // pump does it: Qa40xGeneratorWaveform.Fill takes a tone's constants once per call, and this
        // loop is the one the card's DAC is fed from. Same values, bit for bit.
        Span<double> left = leftVolts.AsSpan(0, frames);
        Span<double> right = rightVolts.AsSpan(0, frames);
        if (!leftLive && !rightLive && Qa40xGeneratorWaveform.PlayTheSameTones(generator.Left, generator.Right))
        {
            // One list of tones on both channels is one waveform -- synthesized once.
            waveform.Fill(generator.Left, frameIndex, left, channelIndex: 0);
            left.CopyTo(right);
        }
        else
        {
            if (!leftLive)
                waveform.Fill(generator.Left, frameIndex, left, channelIndex: 0);
            if (!rightLive)
                waveform.Fill(generator.Right, frameIndex, right, channelIndex: 1);
        }

        for (int f = 0; f < frames; f++)
        {
            int dst = (f * outputChannelCount) + outputChannelOffset;
            buffer[dst] = calibration.VoltsToSample(leftLive ? liveVolts![f * 2] : left[f]);
            buffer[dst + 1] = calibration.VoltsToSample(rightLive ? liveVolts![(f * 2) + 1] : right[f]);

            if (tapVolts is null)
                continue;

            // From the samples, not from the volts, so the clamp in VoltsToSample -- the card's own
            // clipping -- is in the recording. OutputFullScaleV is its exact inverse.
            tapVolts[f * 2] = (float)(buffer[dst] * calibration.OutputFullScaleV);
            tapVolts[(f * 2) + 1] = (float)(buffer[dst + 1] * calibration.OutputFullScaleV);
        }

        if (liveVolts is not null)
            ArrayPool<float>.Shared.Return(liveVolts);

        if (tap is not null && tapVolts is not null)
        {
            tap.WriteStimulus(tapVolts.AsSpan(0, frames * 2), channelCount: 2, sampleRateHz, frameIndex);
            ArrayPool<float>.Shared.Return(tapVolts);
        }
    }

    /// <summary>
    /// Updates the card and its calibration. The session reconnects afterwards, because the two
    /// ranges are derived from the calibration.
    ///
    /// <para>A stream that is already running keeps the pair it was opened with -- see
    /// <see cref="StreamSetup"/> -- so this takes effect at the next stream, never part way through
    /// a record.</para>
    /// </summary>
    public void Apply(SoundCardSettings settings, SoundCardCalibration calibration)
    {
        lock (_stateGate)
        {
            _settings = settings;
            _calibration = calibration;
        }
    }

    /// <summary>
    /// The settings and calibration one stream runs on, taken together under the state gate when
    /// the stream is opened and read by nothing but that stream's loop.
    /// </summary>
    private sealed record StreamSetup(SoundCardSettings Settings, SoundCardCalibration Calibration)
    {
        public int InputChannelCount => Settings.InputChannelOffset + 2;

        public int OutputChannelCount => Settings.OutputChannelOffset + 2;
    }

    private int InputChannelCount => _settings.InputChannelOffset + 2;

    private int OutputChannelCount => _settings.OutputChannelOffset + 2;

    private static int QueueFramesFor(double sampleRateHz)
    {
        int frames = (int)Math.Round(TargetInFlightSeconds * sampleRateHz / TransferFrames) * TransferFrames;
        return Math.Max(TransferFrames * 2, frames);
    }

    /// <summary>
    /// How long the consumer may stay away before a captured block is lost, <b>in seconds</b>.
    ///
    /// <para>A time, for the reason every other queue on this path is one. It was 64 blocks, which
    /// is 1.37 s at 48 kHz, 341 ms at 192 kHz, 171 ms at 384 kHz and <b>85 ms at 768 kHz</b> -- and
    /// block delivery to the consumer has been measured at up to 65 ms on a MOTU M4 with every core
    /// busy, so the top rate had 20 ms between an ordinary busy machine and a hole in the record.
    /// One second is what the QA403's block assembler keeps (see <c>BlockAssembler</c>), so the two
    /// analyzers now forgive the same stall.</para>
    ///
    /// <para>What it costs is pooled memory, and only while the consumer is actually behind: a full
    /// queue at 768 kHz is 750 blocks of 2048 floats, about 6 MB. An empty one costs nothing.</para>
    /// </summary>
    private const double BlockQueueSeconds = 1.0;

    /// <summary>
    /// The least the block queue ever holds. It is what the queue was at every rate before it became
    /// a time, so no rate has less room than it had: at 44.1 and 48 kHz one second is fewer than 64
    /// blocks, and those two keep their 1.4 s.
    /// </summary>
    private const int MinBlockQueueBlocks = 64;

    /// <summary>How many blocks the capture queue holds at a rate: <see cref="BlockQueueSeconds"/> of them, and never fewer than <see cref="MinBlockQueueBlocks"/>.</summary>
    internal static int BlockQueueCapacityFor(double sampleRateHz) =>
        Math.Max(MinBlockQueueBlocks, (int)Math.Ceiling(BlockQueueSeconds * sampleRateHz / TransferFrames));

    /// <summary>
    /// How many transfers in a row may time out before the card is treated as gone. One is a
    /// hiccup; a run of them is a device that has stopped answering.
    /// </summary>
    private const int MaxConsecutiveTimeouts = 20;

    /// <summary>
    /// Checks each direction that is present. A null side is a direction this stream does not
    /// carry, not a device with no channels — which is why this takes nullables rather than being
    /// handed a zeroed descriptor.
    /// </summary>
    private void RequireChannels(SoundCardDeviceDescriptor? input, SoundCardDeviceDescriptor? output)
    {
        if (input is not null && input.MaxInputChannels < InputChannelCount)
        {
            throw new SoundCardNotFoundException(
                $"'{input.Name}' has {input.MaxInputChannels} input channels, and the analyzer was asked for channels {_settings.InputChannelOffset + 1}–{_settings.InputChannelOffset + 2}.");
        }

        if (output is not null && output.MaxOutputChannels < OutputChannelCount)
        {
            throw new SoundCardNotFoundException(
                $"'{output.Name}' has {output.MaxOutputChannels} output channels, and the analyzer was asked for channels {_settings.OutputChannelOffset + 1}–{_settings.OutputChannelOffset + 2}.");
        }
    }

    /// <summary>
    /// How a bench is named in a log line and on the status pill: one name for a full-duplex
    /// device or a one-direction stream, both names for two devices. The direction is reported
    /// beside it rather than inferred from the shape of this string.
    /// </summary>
    private static string DescribeDevices(
        SoundCardDeviceDescriptor? input, SoundCardDeviceDescriptor? output)
    {
        if (input is null)
            return output!.Name;

        if (output is null)
            return input.Name;

        return SoundCardEnumerator.Pairing(input, output) == SoundCardPairing.FullDuplexDevice
            ? input.Name
            : $"{input.Name} + {output.Name}";
    }

    /// <summary>
    /// A millidecibel, which is the tolerance a rung is matched to.
    ///
    /// <para>Not bit equality, which is what this was and which produced a 400 on the bench:
    /// "the only range is 16.278229126255518 dBV, actual value was 16.278233778585854" — five
    /// <i>micro</i>decibels apart, because the caller's ladder had been derived from a
    /// calibration a few tenths of a millivolt different from the current one. The rungs of a
    /// real ladder are six decibels apart and a sound card has exactly one, so nothing within a
    /// millidecibel of a rung can be anything but that rung; a caller that is further out than
    /// this is holding a genuinely stale ladder and should be told so.</para>
    /// </summary>
    private const double RangeMatchToleranceDb = 1e-3;

    /// <summary>
    /// Opens the stream once and throws it away before opening the one that will be used, whenever
    /// the sample rate has changed since the last open.
    ///
    /// <para><b>This is a workaround for the driver, and it is doing real work.</b> An ASIO driver
    /// re-clocks the hardware when a stream asks for a rate it is not already running at, and the
    /// MOTU M4's does not have the new rate ready by the time that first stream starts: the reads
    /// come back <i>partially filled</i>, and the unfilled part is handed to the analyzer as audio.
    /// Measured 2026-10-01 from the diagnostic recorder's held-constant detector, 96 → 48 kHz while
    /// running: <b>64 frozen runs of exactly 512 frames, 50.0 % of a 65536-point record</b> — every
    /// 1024-frame read half real and half repeated. The analyzer measured a 1 kHz tone chopped to a
    /// 50 % duty cycle: THD 2.32 %, SNR 7.6 dB, and a "fundamental" of 952.9 Hz against the 999.76 Hz
    /// actually playing. At 96 kHz the same fault was ~3.3 % of the record and still ruinous.</para>
    ///
    /// <para>It persisted for the life of the stream and cleared only on a stop/start — because a
    /// stop/start at the same rate <i>reuses</i> the stream rather than reopening it, which is what
    /// made it read as "the first run after a rate change always fails". The first open is what
    /// re-clocks the card; the second finds it already there.</para>
    ///
    /// <para>Only when the rate has actually changed, so an ordinary RUN pays nothing. Any failure
    /// is swallowed: this is a warm-up, and the open that matters is the next one, which reports
    /// its own errors.</para>
    /// </summary>
    private bool ReclockIfNeeded(SoundCardStreamRequest request, double sampleRateHz)
    {
        if (_lastOpenedSampleRateHz == sampleRateHz)
            return false;

        try
        {
            // On this device's own loop thread like the stream that follows it, although this one
            // is never read or written: the warm-up is opened, started, stopped and thrown away,
            // and all four of those run on the control thread regardless. Naming it anyway keeps
            // "which thread would this stream transfer on" answerable for every open a device
            // makes, rather than only for the ones that go on to pump.
            using (IPortAudioStream warmUp = _portAudio.OpenStream(request, TransferFrames, LoopDispatcher))
            {
                // Started, not merely opened: opening negotiates the rate, starting is what makes
                // the driver actually run at it, and it is the running that has to settle.
                warmUp.Start();
                Thread.Sleep(ReclockSettle);
                warmUp.Stop();
            }

            // Closing is not releasing — see DeviceReleaseSettle. Without this the real open
            // followed about 60 ms later and its Start was refused by the driver every time.
            Thread.Sleep(DeviceReleaseSettle);

            _logger.LogDebug(
                "Sound card re-clocked to {Rate:0} Hz with a throwaway stream before opening the real one.",
                sampleRateHz);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "The sound card's re-clocking open failed; opening the real stream anyway.");
        }

        _lastOpenedSampleRateHz = sampleRateHz;
        return true;
    }

    /// <summary>How long the throwaway stream is left running for the driver to settle on the new rate.</summary>
    private static readonly TimeSpan ReclockSettle = TimeSpan.FromMilliseconds(300);

    /// <summary>
    /// How long to leave the device alone after closing a stream on it, before opening the next.
    ///
    /// <para>Closing is not releasing. Under WASAPI <b>exclusive</b> the device belongs to one
    /// client, and the audio engine hands it back some time after that client lets go — measured
    /// 2026-11-12 on a MOTU M4 / Topping D50 III pair, 60 ms was not enough. This is the gap
    /// between the throwaway re-clock stream and the real one, and it exists so the first attempt
    /// below normally succeeds; the retry is the backstop, not the mechanism.</para>
    /// </summary>
    private static readonly TimeSpan DeviceReleaseSettle = TimeSpan.FromMilliseconds(250);

    /// <summary>
    /// Waits between attempts at opening and starting the stream. Four attempts, ~1.5 s in all,
    /// which is small against the 2 s re-clock settle a rate change is already paying for.
    /// </summary>
    private static readonly TimeSpan[] OpenRetryDelays =
    [
        TimeSpan.FromMilliseconds(150),
        TimeSpan.FromMilliseconds(400),
        TimeSpan.FromMilliseconds(900),
    ];

    /// <summary>
    /// Opens the stream <b>and starts it</b>, retrying the pair when the device is not ready.
    ///
    /// <para><b>The two have to be one step, and that is the whole point.</b> PortAudio's contract
    /// after a failed <c>Pa_StartStream</c> is to close the stream — the handle is open but the
    /// stream is not running, and there is no supported way to start it a second time — so a retry
    /// that only re-called Start would be retrying on a handle that has to go. Hence open, start,
    /// and on failure dispose and begin again.</para>
    ///
    /// <para><b>Measured, 2026-11-12</b>, MOTU M4 in / Topping D50 III out, WASAPI exclusive,
    /// 100 % reproducible: <i>every</i> sample-rate change lost the device.
    /// <c>Pa_OpenStream</c> succeeded and <c>Pa_StartStream</c> returned
    /// <c>paUnanticipatedHostError</c> 5 ms later — and this after the throwaway re-clock stream
    /// had itself opened and started at that same rate moments before, which is what rules out the
    /// rate and points at the handover. A same-rate reopen was always fine, and so was the first
    /// open after a reconnect; what failed was the third stream in quick succession. The rate
    /// probe cannot see any of it, <c>Pa_IsFormatSupported</c> being a question about a format
    /// rather than an open.</para>
    ///
    /// <para>Each attempt is logged at Debug and the last failure is rethrown, so a device that is
    /// genuinely gone still fails — and says how many times it was asked.</para>
    /// </summary>
    private IPortAudioStream OpenAndStart(SoundCardStreamRequest request, double sampleRateHz)
    {
        for (int attempt = 0; ; attempt++)
        {
            IPortAudioStream? stream = null;
            try
            {
                stream = _portAudio.OpenStream(request, TransferFrames, LoopDispatcher);
                stream.Start();
                if (attempt > 0)
                {
                    _logger.LogDebug(
                        "Sound card stream opened at {Rate:0} Hz on attempt {Attempt}.",
                        sampleRateHz, attempt + 1);
                }

                return stream;
            }
            catch (Exception ex) when (attempt < OpenRetryDelays.Length)
            {
                // Dispose before waiting, not after: the point of the wait is to give the device
                // back, and it cannot be given back while this handle is still holding it.
                stream?.Dispose();

                _logger.LogDebug(
                    ex,
                    "Opening the sound card stream at {Rate:0} Hz failed (attempt {Attempt} of {Total}); waiting {Delay:0} ms for the device to be released.",
                    sampleRateHz, attempt + 1, OpenRetryDelays.Length + 1,
                    OpenRetryDelays[attempt].TotalMilliseconds);

                Thread.Sleep(OpenRetryDelays[attempt]);
            }
            catch
            {
                stream?.Dispose();
                throw;
            }
        }
    }

    private static void RequireSupportedRange(IReadOnlyList<double> ranges, double dbv)
    {
        foreach (double supported in ranges)
        {
            if (Math.Abs(supported - dbv) < RangeMatchToleranceDb)
                return;
        }

        throw new ArgumentOutOfRangeException(
            nameof(dbv), dbv,
            $"This card's only range is {string.Join(", ", ranges)} dBV. If that is not what you were offered, the card has been recalibrated since — reload the page.");
    }
}
