using Microsoft.Extensions.Logging;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// What the FFT screen asks for when it presses <b>Set level</b>: the staged stimulus, the channel
/// the DUT's output arrives on, and the target.
/// </summary>
/// <param name="Staged">
/// The stimulus as the panel has it staged — the same config an ordinary <c>POST /api/generator</c>
/// would write. It is played at trial levels by <see cref="StimulusLevel.Offset(GeneratorConfig, double)"/>,
/// so its shape, its tone spacing, its duty and its crest factor are what the probe measures through.
/// </param>
/// <param name="MeasuredChannel">Which analyzer input the DUT's output is on.</param>
/// <param name="BandLoHz">
/// The band a non-tone stimulus's RMS is read over, or null for the session's own measurement band.
/// The FFT screen passes nothing, its band being a control on that screen; the oscilloscope has no
/// band of its own and passes the whole band it captures (2026-12-21), so a square's level is read
/// the way its RMS reading on the scope is -- not through a band set on another screen.
/// </param>
/// <param name="BandHiHz">The top of that band, likewise.</param>
/// <param name="GeneratorFilter">
/// The stimulus chain in force, or null. Carried because it changes what the DAC plays: see
/// <see cref="SteppedCaptureSupport.CaptureWithStimulusAsync"/>'s own parameter.
/// </param>
public sealed record StimulusLevelRequest(
    GeneratorConfig Staged,
    StreamChannel MeasuredChannel,
    ThdSweepLevelMode LevelMode,
    double LevelValue,
    ThdSweepLevelUnit LevelUnit,
    double LoadOhms,
    double SampleRateHz,
    ChannelFilterSpec? GeneratorFilter = null,
    double? BandLoHz = null,
    double? BandHiHz = null);

/// <summary>
/// What the probe settled on. <see cref="Settled"/> is the stimulus to play and to stage back into
/// the panel; the rest is what the panel reports, so nothing about the figure is a silent claim.
/// </summary>
public sealed record StimulusLevelResult(
    GeneratorConfig Settled,
    double OffsetDb,
    double StimulusLevelDbv,
    double? MeasuredDbv,
    StimulusLevelReading Reading);

/// <summary>
/// The FFT screen's output-referred level probe: play the user's own staged stimulus, read what the
/// DUT puts out, correct the stimulus by the shortfall, repeat.
///
/// <para><b>Why this is a one-shot action and not part of RUN.</b> Every other kind that carries a
/// level mode has a runner that owns the generator from the start of the run to the end, so it can
/// probe inside it. This screen has none — <see cref="DeviceSessionService"/> is its
/// <see cref="IMeasurementRun"/>, its generator is written live on every control change, and RUN
/// only starts acquisition. So the level mode here never changes what is played: it arms this probe,
/// and the probe writes the settled levels back into the panel. The live generator path goes on
/// carrying plain dBV, which is what the wire format deliberately has
/// (<c>GeneratorToneRequest</c> has no unit and no mode), and the panel always shows what is
/// actually playing.</para>
///
/// <para><b>It is an <see cref="IMeasurementRun"/>, and that is what makes it safe.</b> While it
/// runs, <c>POST /api/device/input-range</c> and <c>POST /api/acquisition/spectrum-config</c> answer
/// 409 and no sweep can start — the probe owns the input range and the pipeline options for its
/// duration exactly as a runner does, and the browser's own live ranger is gated on the same flag.
/// It refuses to start while the session is acquiring, which is the other half: that is what lets it
/// take the options over without landing a flush inside a record somebody is reading.</para>
/// </summary>
public sealed class StimulusLevelProbe(
    DeviceSessionService session,
    SpectrumPipeline pipeline,
    ILogger<StimulusLevelProbe> logger) : IMeasurementRun
{
    private readonly object _stateLock = new();
    private CancellationTokenSource? _cts;
    private bool _running;

    public bool Running
    {
        get
        {
            lock (_stateLock)
                return _running;
        }
    }

    public async Task CancelAsync()
    {
        CancellationTokenSource? cts;
        lock (_stateLock)
            cts = _cts;

        if (cts is null)
            return;

        await cts.CancelAsync();
    }

    /// <summary>
    /// Solves the staged stimulus's level for the request's target and returns it; throws
    /// <see cref="InvalidOperationException"/> for every refusal, which every caller already turns
    /// into a 409 carrying the message.
    /// </summary>
    public async Task<StimulusLevelResult> SettleAsync(StimulusLevelRequest request, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(request);

        var (drive, reading, baselineDbv) = Validate(request);

        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct);
        lock (_stateLock)
        {
            if (_running)
                throw new InvalidOperationException("A level probe is already running.");

            _running = true;
            _cts = linked;
        }

        var savedOptions = pipeline.Options;
        bool startedAcquisition = false;
        bool stepDownSuppressed = false;

        try
        {
            double wantedOutDbv = request.LevelUnit.ToDbv(request.LevelValue, request.LoadOhms);

            // Capped, unlike the measurement's own size: five captures at a million points is half a
            // minute of waiting for a figure a short record answers just as well. The reading is the
            // located fundamental rather than a bare bin (see ReadLevel), so a shorter record costs
            // the probe nothing in accuracy and does not need the tone re-snapped to it.
            int probeFftSize = Math.Min(savedOptions.FftSize, SteppedCaptureSupport.MaxProbeFftSize);

            double bandLoHz = request.BandLoHz ?? savedOptions.MeasurementLoFreqHz;
            double bandHiHz = request.BandHiHz ?? savedOptions.MeasurementHiFreqHz;

            double searchFloorHz = reading == StimulusLevelReading.Fundamental && drive.Tones.Count == 1
                ? drive.Tones[0].FrequencyHz
                : bandLoHz;

            logger.LogInformation(
                "Level probe starting: {Kind} on {Channel}, target {LevelValue:0.###} {LevelUnit} ({LevelMode}), "
                    + "read as {Reading}, stimulus at {BaselineDbv:0.##} dBV, {FftSize} points, {SampleRateHz:0} Hz, "
                    + "load {LoadOhms:0.##} ohm{Filtered}",
                drive.Kind, request.MeasuredChannel, request.LevelValue, request.LevelUnit, request.LevelMode,
                reading, baselineDbv, probeFftSize, request.SampleRateHz, request.LoadOhms,
                request.GeneratorFilter is null ? string.Empty : ", through the stimulus chain");

            pipeline.Options = SteppedCaptureSupport.BuildSteppedOptions(
                savedOptions, probeFftSize, savedOptions.Window, averageCount: 1,
                startFreqHz: searchFloorHz, sampleRateHz: request.SampleRateHz) with
            {
                MeasurementLoFreqHz = bandLoHz,
                MeasurementHiFreqHz = bandHiHz,
            };

            if (!session.Acquiring)
            {
                await session.StartAcquisitionAsync(new AcquisitionConfig(request.SampleRateHz, 2), linked.Token);
                startedAcquisition = true;
            }

            // Before the first probe, not after it: both the range prediction and the probe program a
            // range, and the device's own step-down walks straight back off it — measured on a QA403
            // in loopback, a level probe's climb dragged the range 0 -> 6 -> 12 -> 18 while the
            // prediction said 6. Step-up stays live as the clip backstop.
            if (session.RunnerOwnsInputRange && session.AutoRangeStepDownEnabled is true)
            {
                session.SetAutoRangeStepDownEnabled(false);
                stepDownSuppressed = true;
            }

            var timeout = SteppedCaptureSupport.CaptureTimeout(
                probeFftSize, request.SampleRateHz, averageCount: 1,
                session.CaptureDelayMs / 1000.0, session.StreamSettleMs);

            var probed = await SteppedCaptureSupport.ProbeLevelCoreAsync(
                session,
                pipeline,
                request.MeasuredChannel,
                wantedOutDbv,
                request.LevelUnit,
                request.LoadOhms,
                probeFftSize,
                genDbv => StimulusLevel.Offset(request.Staged, genDbv - baselineDbv),
                snapshots => ReadLevel(snapshots, request.MeasuredChannel, reading),
                timeout,
                static (_, _, _, _) => { },
                linked.Token,
                request.GeneratorFilter);

            double settledDbv = probed.GenDbv;
            double offsetDb = settledDbv - baselineDbv;
            var settled = StimulusLevel.Offset(request.Staged, offsetDb);

            // The probe's own verified reading, which is null where it ran out of iterations and
            // the level being returned was never measured. Measured rather than derived from the
            // arithmetic, which would agree with the target by construction and so could never show
            // a DUT that only nearly got there.
            double? measuredDbv = probed.MeasuredDbv;

            logger.LogInformation(
                "Level probe settled: stimulus {SettledDbv:0.##} dBV ({OffsetDb:+0.##;-0.##;0} dB), "
                    + "DUT read {MeasuredDbv} against {WantedDbv:0.##} dBV asked for",
                settledDbv, offsetDb,
                measuredDbv is { } m ? $"{m:0.##} dBV" : "(not verified at this level)",
                wantedOutDbv);

            return new StimulusLevelResult(settled, offsetDb, settledDbv, measuredDbv, reading);
        }
        finally
        {
            // The runners' own unwind, in their order and for their reasons: silence first, restore
            // step-down, stop what this probe started, then the options.
            try
            {
                await session.ConfigureGeneratorAsync(GeneratorConfig.Off, CancellationToken.None);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Could not silence the generator after the level probe");
            }

            if (stepDownSuppressed)
            {
                try
                {
                    session.SetAutoRangeStepDownEnabled(true);
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Could not restore autorange step-down after the level probe");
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
                    logger.LogWarning(ex, "Could not stop the acquisition the level probe started");
                }
            }

            pipeline.Options = savedOptions;

            lock (_stateLock)
            {
                _running = false;
                _cts = null;
            }
        }
    }

    /// <summary>
    /// The DUT's output level from one capture, by the reading its stimulus asks for.
    ///
    /// <para><see cref="StimulusLevelReading.Fundamental"/> reads the <i>located</i> fundamental
    /// rather than a named bin, unlike every sweep's probe. That is deliberate: the sweeps play a
    /// tone they snapped themselves, so its bin is exact, where this probe plays whatever the panel
    /// staged — possibly with Snap to bin off — and a bare bin read of a tone sitting between bins
    /// is low by the window's own leakage. The located figure is skirt-summed, so it is right either
    /// way, and it is the same number the Freq/Level tiles on that very screen are showing.</para>
    /// </summary>
    private static double ReadLevel(
        SpectrumSnapshot[] snapshots, StreamChannel channel, StimulusLevelReading reading)
    {
        foreach (var snapshot in snapshots)
        {
            if (snapshot.Channel != channel)
                continue;

            return reading switch
            {
                StimulusLevelReading.Fundamental => snapshot.Meters is { } meters
                    ? meters.FundamentalDbv
                    : double.NaN,

                // Present even where Meters is null, since neither of its two figures needs a
                // fundamental — which is exactly why this reading works for a stimulus that has no
                // single line to read.
                StimulusLevelReading.BandRms => snapshot.Noise is { } noise
                    ? noise.BandRmsDbv
                    : double.NaN,

                _ => double.NaN,
            };
        }

        return double.NaN;
    }

    /// <summary>
    /// Every refusal, before anything is played. Returns the channel whose stimulus is driving the
    /// DUT, the reading that stimulus asks for, and the level it is currently playing at.
    /// </summary>
    private (ChannelGeneratorConfig Drive, StimulusLevelReading Reading, double BaselineDbv) Validate(
        StimulusLevelRequest request)
    {
        if (request.LevelMode == ThdSweepLevelMode.GeneratorVoltage)
        {
            throw new InvalidOperationException(
                "The generator level is already given, so there is nothing to probe for. Choose a DUT "
                    + "output level mode first.");
        }

        if (!request.LevelUnit.IsPower() && request.LevelMode == ThdSweepLevelMode.OutputPower)
            throw new InvalidOperationException("A DUT output power target needs a power unit (W or mW).");

        if (request.LevelUnit.IsPower() && request.LevelMode != ThdSweepLevelMode.OutputPower)
            throw new InvalidOperationException("A power unit only means something for a DUT output power target.");

        if (request.LevelMode == ThdSweepLevelMode.OutputPower && request.LevelValue <= 0.0)
            throw new InvalidOperationException("A DUT output power must be greater than zero.");

        if (request.LoadOhms <= 0.0)
            throw new InvalidOperationException("The load must be greater than zero to set a level at the DUT's output.");

        if (!double.IsFinite(request.SampleRateHz) || request.SampleRateHz <= 0.0)
            throw new InvalidOperationException("The sample rate must be positive.");

        // Both ends or neither: half a band would read one end off this request and the other off
        // a screen the reader is not looking at.
        if ((request.BandLoHz is null) != (request.BandHiHz is null))
            throw new InvalidOperationException("A band to read the level over needs both ends.");

        if (request.BandLoHz is { } lo && request.BandHiHz is { } hi
            && (!double.IsFinite(lo) || !double.IsFinite(hi) || lo <= 0.0 || hi <= lo || hi > request.SampleRateHz / 2.0))
        {
            throw new InvalidOperationException(
                $"The band to read the level over must run upwards from above 0 Hz to at most {request.SampleRateHz / 2.0:0} Hz.");
        }

        // Refused rather than silently probing around it: taking the options and the input range
        // over would flush the record on screen, and the user would watch a measurement they were
        // reading restart for reasons nothing told them.
        if (session.Acquiring)
        {
            throw new InvalidOperationException(
                "Stop the measurement first — setting the level plays its own stimulus and takes the "
                    + "input range over.");
        }

        // Each enabled channel, so a DC or pass-through stimulus on the channel that is not driving
        // is refused too: the probe scales both channels by one offset to keep their balance, and a
        // kind with no level to scale would be left behind at its old one.
        foreach (var (channel, name) in new[] { (request.Staged.Left, "left"), (request.Staged.Right, "right") })
        {
            if (!channel.Enabled || channel.Kind == GeneratorKind.Off)
                continue;

            if (!StimulusLevel.HasMeasurableLevel(channel))
            {
                throw new InvalidOperationException(
                    $"The {name} channel's {Describe(channel.Kind)} cannot be set from the DUT's output level. "
                        + ReasonFor(channel.Kind));
            }
        }

        var preferred = request.MeasuredChannel == StreamChannel.Left ? request.Staged.Left : request.Staged.Right;
        var other = request.MeasuredChannel == StreamChannel.Left ? request.Staged.Right : request.Staged.Left;

        // The channel matching the input being measured, which is the loopback case and so the usual
        // one; the other enabled channel when only it is playing, since a DUT driven from one output
        // and read on the opposite input is a legitimate bench.
        var drive = preferred is { Enabled: true } && preferred.Kind != GeneratorKind.Off
            ? preferred
            : other;

        if (!drive.Enabled || drive.Kind == GeneratorKind.Off)
            throw new InvalidOperationException("No generator channel is playing, so there is no level to set.");

        var reading = StimulusLevel.ReadingFor(drive)
            ?? throw new InvalidOperationException(
                $"A {Describe(drive.Kind)} has no output level to measure. " + ReasonFor(drive.Kind));

        double baselineDbv = StimulusLevel.NominalLevelDbv(drive)
            ?? throw new InvalidOperationException(
                $"The {Describe(drive.Kind)} does not say what level it is playing, so it cannot be corrected.");

        return (drive, reading, baselineDbv);
    }

    private static string Describe(GeneratorKind kind) => kind switch
    {
        GeneratorKind.DcLevel => "DC level",
        GeneratorKind.Passthrough => "pass-through",
        GeneratorKind.Off => "silence",
        _ => kind.ToString(),
    };

    private static string ReasonFor(GeneratorKind kind) => kind switch
    {
        GeneratorKind.DcLevel =>
            "Both analyzer inputs are AC-coupled, so a DC reading is the analyzer's own offset rather "
                + "than the DUT's.",
        GeneratorKind.Passthrough =>
            "A pass-through plays no stimulus of its own — what comes out is what went in.",
        _ => "Choose a stimulus with a level, or set the generator level directly.",
    };
}
