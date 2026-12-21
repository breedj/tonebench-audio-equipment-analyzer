using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

public static class GeneratorEndpoints
{
    /// <summary>
    /// The widest cut or boost a <see cref="FilterKind.Gain"/> block is accepted at.
    ///
    /// <para>60 dB, the same bound a peaking block's gain already has, and a thousandfold either
    /// way — far past anything a blend wants. <b>The editor is tighter</b>: both its slider and its
    /// box stop at ±24 dB, which covers every blend worth making (a branch 24 dB down is 6 % of
    /// the sum) and keeps the slider's own 0 dB detent in the middle of its travel, where an
    /// asymmetric range would move it. So this is the wire's bound rather than the editor's — it
    /// keeps a hand-written <c>params_json</c> legal and refuses a figure that is not a level at
    /// all.</para>
    /// </summary>
    public const double MaxGainBlockDb = 60.0;

    public static void MapGeneratorEndpoints(this WebApplication app)
    {
        app.MapPost("/api/generator", async (
            GeneratorRequest request,
            DeviceSessionService session,
            IEnumerable<IMeasurementRun> runs,
            CancellationToken ct) =>
        {
            if (!TryMapChannel(request.Left, "Left", out var left, out var error)
                || !TryMapChannel(request.Right, "Right", out var right, out error))
            {
                return Results.BadRequest(error);
            }

            // **Only a pass-through is refused while a runner is going, and nothing else here is.**
            // An ordinary generator write during a sweep is legitimate and always has been -- it is
            // how the editor pushes a chain edit, and every runner configures its own stimulus per
            // point anyway, so whatever this writes is replaced within the point. A pass-through is
            // different in kind: it attaches a live source to the DAC and takes the input ranger
            // over, and the runner's very next ConfigureGeneratorAsync would detach both again --
            // so the music would stop with nothing on screen saying why, and the sweep would carry
            // on measuring through a bench the user believes is an insert. Refused rather than
            // silently losing one of the two.
            if ((left.Kind == GeneratorKind.Passthrough && left.Enabled)
                || (right.Kind == GeneratorKind.Passthrough && right.Enabled))
            {
                if (MeasurementRunGuard.AnotherRunIsActive(session, runs))
                    return Results.Conflict(MeasurementRunGuard.Message);
            }

            // Only meaningful if this call needs to bring the underlying USB stream up on its own (no
            // acquisition running yet) — see ConfigureGeneratorAsync's doc comment. The UI sends its
            // current (possibly not-yet-started) Acquisition panel fields here so a generator-only
            // stream runs at the sample rate the user actually selected.
            AcquisitionConfig? streamConfigHint = request.SampleRateHz is { } sampleRateHz
                ? new AcquisitionConfig(sampleRateHz, request.ChannelCount ?? 2, request.BlockFrameCount ?? 4096)
                : null;

            if (!TryMapFilter(request.Left.Filter, "Left channel", out var leftFilter, out error)
                || !TryMapFilter(request.Right.Filter, "Right channel", out var rightFilter, out error)
                || !TryMapFilter(
                    request.PassthroughFilter?.Left, "Pass-through left", out var passLeft, out error)
                || !TryMapFilter(
                    request.PassthroughFilter?.Right, "Pass-through right", out var passRight, out error))
            {
                return Results.BadRequest(error);
            }

            var config = new GeneratorConfig(left, right) { SnapToBin = request.SnapToBin ?? true };

            // Null rather than an empty pair when neither channel is filtered, so an unfiltered
            // request takes the same path it took before any of this existed.
            var filter = leftFilter is null && rightFilter is null
                ? null
                : new ChannelFilterSpec(leftFilter, rightFilter);

            // Its own pair, because it is its own position: the chain between the ADC and the DAC is
            // not the chain on the stimulus, and a measurement stores them apart. It rides on this
            // request rather than on a route of its own so that a pass-through's kind, its gain and
            // its chain arrive together -- all three decide what comes out of the DAC, and applying
            // one of them a round trip after the others would play the wrong thing in between.
            var passthroughFilter = passLeft is null && passRight is null
                ? null
                : new ChannelFilterSpec(passLeft, passRight);

            try
            {
                await session.ConfigureGeneratorAsync(
                    config, ct, streamConfigHint, filter, passthroughFilter,
                    request.PassthroughLowLatency);
            }
            catch (InvalidOperationException ex)
            {
                // Asking for output with no device attached — the app starts without one, so this is
                // a state the UI can reach. 409 with the message, same as /acquisition/start, rather
                // than a 500 from a register write three levels down.
                return Results.Conflict(ex.Message);
            }

            return Results.Ok(session.GetStatus());
        });

        // The FFT screen's Set level button -- see StimulusLevelProbe for why this screen solves an
        // output-referred level with a deliberate press where every sweep solves it inside its run.
        //
        // Guarded by MeasurementRunGuard like every /start, so it cannot run under a sweep and a
        // sweep cannot start under it; the probe itself refuses while the session is acquiring.
        app.MapPost("/api/generator/settle-level", async (
            StimulusLevelStartRequest request,
            StimulusLevelProbe probe,
            CancellationToken ct) =>
        {
            if (!TryMapChannel(request.Left, "Left", out var left, out var error)
                || !TryMapChannel(request.Right, "Right", out var right, out error))
            {
                return Results.BadRequest(error);
            }

            if (!EnumParsing.TryParse(request.MeasuredChannel, StreamChannel.Left, out StreamChannel measured, out error)
                || !EnumParsing.TryParse(request.LevelMode, ThdSweepLevelMode.OutputVoltage, out ThdSweepLevelMode levelMode, out error)
                || !EnumParsing.TryParse(request.LevelUnit, ThdSweepLevelUnit.Dbv, out ThdSweepLevelUnit levelUnit, out error))
            {
                return Results.BadRequest(error);
            }

            if (!TryMapFilter(request.Left.Filter, "Left channel", out var leftFilter, out error)
                || !TryMapFilter(request.Right.Filter, "Right channel", out var rightFilter, out error))
            {
                return Results.BadRequest(error);
            }

            // Null rather than an empty pair when neither channel is filtered, exactly as the
            // generator write above does, so an unfiltered probe takes the unfiltered path.
            var filter = leftFilter is null && rightFilter is null
                ? null
                : new ChannelFilterSpec(leftFilter, rightFilter);

            var staged = new GeneratorConfig(left, right) { SnapToBin = request.SnapToBin ?? true };

            try
            {
                var result = await probe.SettleAsync(
                    new StimulusLevelRequest(
                        staged,
                        measured,
                        levelMode,
                        request.LevelValue,
                        levelUnit,
                        request.LoadOhms,
                        request.SampleRateHz ?? 0.0,
                        filter,
                        request.BandLoHz,
                        request.BandHiHz),
                    ct);

                return Results.Ok(new StimulusLevelResponse(
                    result.OffsetDb,
                    result.StimulusLevelDbv,
                    result.MeasuredDbv,
                    result.Reading.ToString()));
            }
            catch (InvalidOperationException ex)
            {
                // Every refusal the probe makes -- a stimulus with no level, a target the DUT cannot
                // reach at either end, a measurement still running -- arrives here carrying the
                // message the panel prints. OutputLevelReach's ceiling and floor text is in this set.
                return Results.Conflict(ex.Message);
            }
            catch (TimeoutException ex)
            {
                return Results.Conflict(ex.Message);
            }
        }).AddEndpointFilter<MeasurementRunGuard>();
    }

    /// <summary>
    /// Maps one channel's filter chain, refusing a block this build cannot realise.
    ///
    /// <para><b>Every bound here is checked although the arithmetic would survive without it</b>,
    /// because what it would produce is a filter rather than an error: a Q of zero divides by zero
    /// and fills the coefficients with NaN, which reaches the DAC as silence, and an order of zero
    /// gives a cascade with no sections, which is unity — a block that is on screen, listed in the
    /// chain, and doing nothing. Both read as "the filter is broken" rather than as "that setting
    /// is not a filter".</para>
    ///
    /// <para>The one bound that is <em>not</em> here is the corner frequency's ceiling, which is
    /// 0.45 of the sample rate and so cannot be judged without knowing the rate — a request may
    /// carry no rate hint at all. <see cref="StimulusFilter"/> refuses that one, where the rate is
    /// known.</para>
    /// </summary>
    /// <remarks>Public so the mapping and its validation can be unit-tested without the host.</remarks>
    /// <param name="subject">
    /// What the chain belongs to, named as the refusal should read it — <c>"Left channel"</c>,
    /// <c>"Analysis right channel"</c>, <c>"Saved chain"</c>.
    ///
    /// <para><b>The whole subject rather than a channel name this appends "channel" to</b>, which
    /// is what it was until 2026-11-26: the library's save route has no channel, and a refusal
    /// reading <i>"Saved channel, filter block 1: an impulse response needs a file"</i> names a
    /// thing that does not exist and sends the reader looking for a control that is not there.
    /// Every caller now spells its own, which also lets a position say which end it is.</para>
    /// </param>
    public static bool TryMapFilter(
        FilterChainRequest? request, string subject, out FilterChainSpec? chain, out string error)
    {
        chain = null;
        error = string.Empty;

        if (request?.Blocks is not { Count: > 0 } blocks)
            return true;

        var specs = new List<FilterBlockSpec>(blocks.Count);
        for (int i = 0; i < blocks.Count; i++)
        {
            var block = blocks[i];
            string where = $"{subject}, filter block {i + 1}";

            if (!EnumParsing.TryParse(block.Kind, FilterKind.LowPass, out FilterKind kind, out error))
            {
                error = $"{where}: {error}";
                return false;
            }

            // The two kinds that carry no corner of their own are mapped and validated apart, and
            // the frequency check below does not apply to them: both leave it unset, which that
            // check reads as a block nobody filled in.
            if (kind == FilterKind.GraphicEq)
            {
                if (!TryMapEqualiser(block.Equaliser, where, out var equaliser, out error))
                    return false;

                specs.Add(new FilterBlockSpec(
                    kind, 0.0, Bypassed: block.Bypassed ?? false, Equaliser: equaliser));
                continue;
            }

            if (kind == FilterKind.Response)
            {
                if (!TryMapResponse(block.Response, where, out var response, out error))
                    return false;

                specs.Add(new FilterBlockSpec(
                    kind, 0.0, Bypassed: block.Bypassed ?? false, Response: response));
                continue;
            }

            if (kind == FilterKind.Convolution)
            {
                if (!TryMapConvolution(block.Convolution, where, out var convolution, out error))
                    return false;

                specs.Add(new FilterBlockSpec(
                    kind, 0.0, Bypassed: block.Bypassed ?? false, Convolution: convolution));
                continue;
            }

            if (kind == FilterKind.Gain)
            {
                double level = block.GainDb ?? 0.0;
                if (!double.IsFinite(level) || Math.Abs(level) > MaxGainBlockDb)
                {
                    error = $"{where}: level must be between -{MaxGainBlockDb:0} and " +
                        $"+{MaxGainBlockDb:0} dB.";
                    return false;
                }

                // A level of exactly 0 dB that does not invert is allowed and is unity -- a block
                // somebody has turned back to flat, the same state a flat equaliser band is in.
                // There is nothing to refuse: unlike an unrealisable corner, it is what was asked
                // for.
                specs.Add(new FilterBlockSpec(
                    kind,
                    0.0,
                    GainDb: level,
                    Bypassed: block.Bypassed ?? false,
                    Invert: block.Invert ?? false));
                continue;
            }

            if (kind == FilterKind.Delay)
            {
                double delay = block.DelaySeconds ?? 0.0;

                // A non-positive delay is refused rather than read as unity, which is the
                // frequency check's own rule one field along: a delay of zero is indistinguishable
                // from a field nobody filled in, and what either produces is a block sitting in the
                // patch doing nothing. The client's own minimum is one sample period.
                if (!double.IsFinite(delay) || delay <= 0.0)
                {
                    error = $"{where}: delay must be a positive number of seconds.";
                    return false;
                }

                if (delay > DelayStage.MaxDelaySeconds)
                {
                    error = $"{where}: the longest delay is " +
                        $"{DelayStage.MaxDelaySeconds * 1000.0:0.#} ms.";
                    return false;
                }

                specs.Add(new FilterBlockSpec(
                    kind, 0.0, Bypassed: block.Bypassed ?? false, DelaySeconds: delay));
                continue;
            }

            if (!double.IsFinite(block.FrequencyHz) || block.FrequencyHz <= 0.0)
            {
                error = $"{where}: frequency must be a positive number of hertz.";
                return false;
            }

            double q = block.Q ?? 0.707;
            if (!double.IsFinite(q) || q <= 0.0 || q > 100.0)
            {
                error = $"{where}: Q must be between 0 and 100.";
                return false;
            }

            // The same wire bound a level block has, through the same constant: two literals for one
            // limit is how the two come to disagree.
            double gainDb = block.GainDb ?? 0.0;
            if (!double.IsFinite(gainDb) || Math.Abs(gainDb) > MaxGainBlockDb)
            {
                error = $"{where}: gain must be between -{MaxGainBlockDb:0} and {MaxGainBlockDb:0} dB.";
                return false;
            }

            int order = block.Order ?? 2;
            if (order is < 1 or > 8)
            {
                error = $"{where}: order must be between 1 and 8.";
                return false;
            }

            specs.Add(new FilterBlockSpec(kind, block.FrequencyHz, q, gainDb, order, block.Bypassed ?? false));
        }

        // Absent edges mean a cascade in list order and an EMPTY list means a patch with nothing
        // wired, so the two must not be collapsed -- see FilterChainSpec.IsGraph, which is the one
        // place that distinction is made. The canvas always sends a list; the editor that predated
        // it sent none, and both still read as what they meant.
        List<FilterEdge>? edges = null;
        if (request.Edges is { } wires)
        {
            edges = new List<FilterEdge>(wires.Count);
            foreach (var wire in wires)
            {
                if (wire.From is not { } from || wire.To is not { } to)
                {
                    error = $"{subject}: a wire is missing one of its two ends.";
                    return false;
                }

                edges.Add(new FilterEdge(from, to));
            }
        }

        // A missing position is not refused -- the node lands at the origin and is dragged, which
        // is what a chain stored before the canvas existed gets anyway.
        List<FilterNodeLayout>? layout = null;
        if (request.Layout is { } positions)
        {
            layout = new List<FilterNodeLayout>(positions.Count);
            foreach (var at in positions)
                layout.Add(new FilterNodeLayout(
                    double.IsFinite(at.X ?? 0.0) ? at.X ?? 0.0 : 0.0,
                    double.IsFinite(at.Y ?? 0.0) ? at.Y ?? 0.0 : 0.0));
        }

        // The two terminals, on the layout's own terms: a non-finite coordinate reads as the
        // origin rather than refusing, since a position is not part of the filter and a patch that
        // would not open because a node was somewhere silly would be the worse answer.
        static FilterNodeLayout? TerminalAt(FilterNodeLayoutRequest? at) =>
            at is null
                ? null
                : new FilterNodeLayout(
                    double.IsFinite(at.X ?? 0.0) ? at.X ?? 0.0 : 0.0,
                    double.IsFinite(at.Y ?? 0.0) ? at.Y ?? 0.0 : 0.0);

        // Blank reads as "composed here" rather than as an entry called nothing, and the length is
        // checked against the library's own limit so a name that cannot be saved cannot be carried
        // either. It is refused rather than truncated: a measurement claiming provenance from a
        // name that is not quite the entry's would be worse than being told to shorten it.
        string? name = string.IsNullOrWhiteSpace(request.Name) ? null : request.Name.Trim();
        if (name is { Length: > FilterChainSpec.MaxNameLength })
        {
            error = $"{subject}: a filter chain's name cannot be longer than "
                + $"{FilterChainSpec.MaxNameLength} characters.";
            return false;
        }

        var mapped = new FilterChainSpec(
            specs,
            request.Bypassed ?? false,
            edges,
            layout,
            TerminalAt(request.SourceAt),
            TerminalAt(request.SinkAt),
            name);

        // The patch's own refusals -- a loop, a duplicate wire, a wire naming a block that is not
        // there. Here rather than deeper down because this is the seam a client crosses, and
        // because what an unvalidated patch produces is a filter rather than an error: a loop
        // reads as unity, so the block would sit on the canvas doing nothing.
        if (mapped.Validate() is { } problem)
        {
            error = $"{subject}: {problem}";
            return false;
        }

        chain = mapped;
        return true;
    }

    /// <summary>
    /// A loaded impulse response's settings.
    ///
    /// <para><b>Whether the <i>file</i> reads is not decided here</b>, and that is the one thing
    /// worth noticing about this method: it checks the bounds and nothing else, because reading a
    /// file needs the open project and a sample rate, neither of which this mapping has.
    /// <c>ImpulseKernelLoader.Prepare</c> is the step that reads it, run by each endpoint once the
    /// whole chain has mapped.</para>
    /// </summary>
    private static bool TryMapConvolution(
        ConvolutionRequest? request, string where, out ConvolutionSettings? convolution, out string error)
    {
        convolution = null;
        error = string.Empty;

        if (request is null || string.IsNullOrWhiteSpace(request.Path))
        {
            error = $"{where}: an impulse response block needs a file.";
            return false;
        }

        if (!EnumParsing.TryParse(
                request.Channel, ConvolutionChannel.Left, out ConvolutionChannel channel, out error))
        {
            error = $"{where}: {error}";
            return false;
        }

        int maxTaps = request.MaxTaps ?? ConvolutionSettings.DefaultMaxTaps;
        if (maxTaps < ConvolutionSettings.MinTapsLimit || maxTaps > ConvolutionSettings.MaxTapsLimit)
        {
            error = $"{where}: the tap limit must be between {ConvolutionSettings.MinTapsLimit} and "
                + $"{ConvolutionSettings.MaxTapsLimit}.";
            return false;
        }

        convolution = new ConvolutionSettings(
            request.Path, channel, maxTaps, request.Normalise ?? true);
        return true;
    }

    /// <summary>
    /// A graphic equaliser's bands. The count of its gains is the band count, so an empty list is
    /// refused rather than read as a block that does nothing.
    /// </summary>
    private static bool TryMapEqualiser(
        GraphicEqRequest? request, string where, out GraphicEqSettings? equaliser, out string error)
    {
        equaliser = null;
        error = string.Empty;

        if (request?.GainsDb is not { Count: > 0 } gains)
        {
            error = $"{where}: a graphic equaliser needs at least one band.";
            return false;
        }

        if (gains.Count > 64)
        {
            error = $"{where}: a graphic equaliser carries at most 64 bands.";
            return false;
        }

        foreach (double gain in gains)
        {
            if (!double.IsFinite(gain) || Math.Abs(gain) > GraphicEqSettings.MaxGainDb)
            {
                error = $"{where}: every band must be between -{GraphicEqSettings.MaxGainDb:0.#} " +
                        $"and {GraphicEqSettings.MaxGainDb:0.#} dB.";
                return false;
            }
        }

        double startHz = request.StartHz ?? GraphicEqSettings.DefaultStartHz;
        if (!double.IsFinite(startHz) || startHz <= 0.0 || startHz > 100000.0)
        {
            error = $"{where}: the lowest band's centre must be a positive number of hertz.";
            return false;
        }

        int bandsPerOctave = request.BandsPerOctave ?? 1;
        if (!GraphicEqSettings.IsBandSpacing(bandsPerOctave))
        {
            error = $"{where}: bands per octave must be 1 or 3.";
            return false;
        }

        equaliser = new GraphicEqSettings([.. gains], startHz, bandsPerOctave);
        return true;
    }

    /// <summary>
    /// A wanted response. The points have to <b>rise</b> in frequency rather than being sorted here:
    /// a list that does not is one the editor did not write, and sorting it would answer for a
    /// filter nobody composed.
    /// </summary>
    private static bool TryMapResponse(
        ResponseFilterRequest? request, string where, out ResponseFilterSettings? response, out string error)
    {
        response = null;
        error = string.Empty;

        if (request?.Points is not { Count: > 0 } points)
        {
            error = $"{where}: a response filter needs at least one point.";
            return false;
        }

        if (points.Count > 32)
        {
            error = $"{where}: a response filter carries at most 32 points.";
            return false;
        }

        var mapped = new List<ResponsePoint>(points.Count);
        double previousHz = 0.0;
        foreach (var point in points)
        {
            if (point.FreqHz is not { } freqHz || !double.IsFinite(freqHz) || freqHz <= 0.0)
            {
                error = $"{where}: every point needs a positive frequency.";
                return false;
            }

            if (freqHz <= previousHz)
            {
                error = $"{where}: the points must rise in frequency.";
                return false;
            }

            double gainDb = point.GainDb ?? 0.0;
            if (!double.IsFinite(gainDb) || Math.Abs(gainDb) > 60.0)
            {
                error = $"{where}: every point must be between -60 and 60 dB.";
                return false;
            }

            mapped.Add(new ResponsePoint(freqHz, gainDb));
            previousHz = freqHz;
        }

        int taps = request.Taps ?? ResponseFilterSettings.DefaultTaps;
        if (taps < FirDesign.MinTaps || taps > FirDesign.MaxTaps)
        {
            error = $"{where}: the kernel must be between {FirDesign.MinTaps} and {FirDesign.MaxTaps} taps.";
            return false;
        }

        response = new ResponseFilterSettings(mapped, taps);
        return true;
    }

    /// <summary>
    /// Maps one channel's request onto the domain config. Absent blocks fall back to the settings
    /// records' own defaults, so a client only has to send the kind it actually selected. For
    /// <see cref="GeneratorKind.Multitone"/> the comb is derived here rather than in the device, so
    /// the device status reports the tones that are really playing.
    /// </summary>
    /// <remarks>Public so the mapping and its validation can be unit-tested without spinning up the host.</remarks>
    public static bool TryMapChannel(
        GeneratorChannelRequest request, string channelName, out ChannelGeneratorConfig config, out string error)
    {
        config = ChannelGeneratorConfig.Off;

        if (!EnumParsing.TryParse(request.Kind, GeneratorKind.Tones, out GeneratorKind kind, out error))
        {
            error = $"{channelName} channel: {error}";
            return false;
        }

        var multitone = ToMultitone(request.Multitone);
        var noise = ToNoise(request.Noise);
        if (!TryToWave(request.Wave, kind, channelName, out var wave, out error))
            return false;
        if (!TryToChirp(request.Chirp, out var chirp, out error))
        {
            error = $"{channelName} channel: {error}";
            return false;
        }

        if (!TryToBurst(request.Burst, kind, channelName, out var burst, out error))
            return false;
        if (!TryToDc(request.Dc, kind, channelName, out var dc, out error))
            return false;
        if (!TryToArbitrary(request.Arbitrary, kind, channelName, out var arbitrary, out error))
            return false;
        if (!TryToPassthrough(request.Passthrough, kind, channelName, out var passthrough, out error))
            return false;

        IReadOnlyList<GeneratorTone> tones = request.Tones is { } requested
            ? requested.Select(t => new GeneratorTone(t.FreqHz, t.AmpDbv, t.PhaseRad)).ToArray()
            : [];

        if (kind == GeneratorKind.Multitone)
        {
            try
            {
                tones = MultitoneGenerator.Build(multitone);
            }
            catch (ArgumentOutOfRangeException ex)
            {
                error = $"{channelName} channel: {ex.Message}";
                return false;
            }
        }

        config = new ChannelGeneratorConfig(request.Enabled, tones)
        {
            Kind = kind,
            Multitone = multitone,
            Noise = noise,
            Chirp = chirp,
            Wave = wave,
            Burst = burst,
            Dc = dc,
            Arbitrary = arbitrary,
            Passthrough = passthrough,
        };

        return true;
    }

    /// <summary>
    /// The pass-through block. Only the gain is checked, and only for the kind that reads it: that
    /// the device can play a pass-through at all, and that the two rates allow one, are questions
    /// this endpoint cannot answer -- the session does, where the device and the rates are known.
    ///
    /// <para>Bounded by <see cref="MaxGainBlockDb"/>, the same figure a gain block carries, and for
    /// the same reason: it is the wire's bound rather than the panel's, so a hand-written
    /// <c>params_json</c> stays legal while a figure that is not a level is refused. A non-finite
    /// one would reach the DAC as silence or as full scale depending on its sign, which reads as a
    /// broken analyzer rather than a bad setting.</para>
    /// </summary>
    private static bool TryToPassthrough(
        PassthroughRequest? request, GeneratorKind kind, string channelName,
        out PassthroughSettings settings, out string error)
    {
        var defaults = new PassthroughSettings();
        settings = defaults;
        error = "";

        if (request is null)
            return true;

        settings = defaults with { GainDb = request.GainDb ?? defaults.GainDb };

        if (kind != GeneratorKind.Passthrough)
            return true;

        if (!double.IsFinite(settings.GainDb) || Math.Abs(settings.GainDb) > MaxGainBlockDb)
        {
            error = $"{channelName} channel: Passthrough GainDb must be between "
                + $"{-MaxGainBlockDb:0.#} and {MaxGainBlockDb:0.#} dB (got {settings.GainDb}).";
            return false;
        }

        return true;
    }

    /// <summary>
    /// The square/triangle block. Validated only for the kinds that read it — an untouched default
    /// must never block a stimulus that never looks at it, the rule the impedance request's two
    /// settings groups already follow.
    ///
    /// <para>Only the frequency is checked, and only against zero. The <i>upper</i> limit is
    /// <c>fs/4</c> and the sample rate is not known here (this endpoint's rate is a hint that may be
    /// absent), so a frequency above it is clamped by <see cref="PeriodicWave.PeriodFrames"/> and
    /// reported back through the effective tone list rather than refused — which is also what
    /// happens to one that is merely quantised, and the two are the same thing by degree.</para>
    /// </summary>
    private static bool TryToWave(
        PeriodicWaveRequest? request, GeneratorKind kind, string channelName,
        out PeriodicWaveSettings settings, out string error)
    {
        var defaults = new PeriodicWaveSettings();
        settings = defaults;
        error = "";

        if (request is null)
            return true;

        settings = defaults with
        {
            FrequencyHz = request.FreqHz ?? defaults.FrequencyHz,
            LevelDbv = request.LevelDbv ?? defaults.LevelDbv,
            DutyPercent = request.DutyPercent ?? defaults.DutyPercent,
        };

        if (PeriodicWave.IsWaveKind(kind) && !(settings.FrequencyHz > 0.0))
        {
            error = $"{channelName} channel: {kind} FreqHz must be greater than 0 (got {settings.FrequencyHz}).";
            return false;
        }

        // The duty is refused rather than clamped, unlike the frequency above, and the difference is
        // what the two limits are: the frequency's ceiling is fs/4 and the rate is not known here,
        // so clamping is the only honest answer. A duty outside 1..99 % needs no rate to be wrong,
        // and a control that silently accepted 150 % would be a control nobody could trust.
        if (kind == GeneratorKind.Pulse
            && !(settings.DutyPercent >= PeriodicWave.MinDutyPercent
                && settings.DutyPercent <= PeriodicWave.MaxDutyPercent))
        {
            error = $"{channelName} channel: Pulse DutyPercent must be between "
                + $"{PeriodicWave.MinDutyPercent} and {PeriodicWave.MaxDutyPercent} (got {settings.DutyPercent}).";
            return false;
        }

        return true;
    }

    /// <summary>
    /// The tone-burst block, validated only for its own kind on the rule above.
    ///
    /// <para>Both cycle counts are refused rather than clamped: they are whole cycles a user typed,
    /// so there is nothing a rate could change about them, and a burst of zero cycles is silence
    /// with a frequency printed beside it. Zero <i>off</i> is legal and is the continuous tone a
    /// reader compares the burst against — see <see cref="ToneBurst.MinCyclesOff"/>.</para>
    /// </summary>
    private static bool TryToBurst(
        ToneBurstRequest? request, GeneratorKind kind, string channelName,
        out ToneBurstSettings settings, out string error)
    {
        var defaults = new ToneBurstSettings();
        settings = defaults;
        error = "";

        if (request is null)
            return true;

        settings = defaults with
        {
            FrequencyHz = request.FreqHz ?? defaults.FrequencyHz,
            LevelDbv = request.LevelDbv ?? defaults.LevelDbv,
            CyclesOn = request.CyclesOn ?? defaults.CyclesOn,
            CyclesOff = request.CyclesOff ?? defaults.CyclesOff,
        };

        if (kind != GeneratorKind.ToneBurst)
            return true;

        if (!(settings.FrequencyHz > 0.0))
        {
            error = $"{channelName} channel: ToneBurst FreqHz must be greater than 0 (got {settings.FrequencyHz}).";
            return false;
        }

        if (settings.CyclesOn < ToneBurst.MinCyclesOn || settings.CyclesOn > ToneBurst.MaxCycles)
        {
            error = $"{channelName} channel: ToneBurst CyclesOn must be between "
                + $"{ToneBurst.MinCyclesOn} and {ToneBurst.MaxCycles} (got {settings.CyclesOn}).";
            return false;
        }

        if (settings.CyclesOff < ToneBurst.MinCyclesOff || settings.CyclesOff > ToneBurst.MaxCycles)
        {
            error = $"{channelName} channel: ToneBurst CyclesOff must be between "
                + $"{ToneBurst.MinCyclesOff} and {ToneBurst.MaxCycles} (got {settings.CyclesOff}).";
            return false;
        }

        return true;
    }

    /// <summary>
    /// The DC block. Only finiteness is checked: a level too big for the DAC is what the output
    /// range is for, and <see cref="OutputRangeSelector.Clips"/> already says so out loud. Nothing
    /// here refuses a device whose output cannot pass DC either — see
    /// <see cref="GeneratorKind.DcLevel"/>, which explains why that is reported where the user is
    /// rather than refused where they are not.
    /// </summary>
    private static bool TryToDc(
        DcLevelRequest? request, GeneratorKind kind, string channelName,
        out DcLevelSettings settings, out string error)
    {
        var defaults = new DcLevelSettings();
        settings = defaults;
        error = "";

        if (request is null)
            return true;

        settings = defaults with { Volts = request.Volts ?? defaults.Volts };

        if (kind == GeneratorKind.DcLevel && !double.IsFinite(settings.Volts))
        {
            error = $"{channelName} channel: DcLevel Volts must be a number (got {settings.Volts}).";
            return false;
        }

        return true;
    }

    /// <summary>
    /// The arbitrary block. Only the path and the channel name are checked here; whether the file
    /// can actually be played is not knowable without the sample rate, so it is answered where the
    /// generator is configured — see <c>ArbitraryWaveformLoader</c>, whose refusals name the file.
    /// </summary>
    private static bool TryToArbitrary(
        ArbitraryRequest? request, GeneratorKind kind, string channelName,
        out ArbitrarySettings settings, out string error)
    {
        var defaults = new ArbitrarySettings();
        settings = defaults;
        error = "";

        if (request is null)
            return true;

        if (!EnumParsing.TryParse(request.Channel, defaults.Channel, out ArbitraryChannel channel, out error))
        {
            error = $"{channelName} channel: {error}";
            return false;
        }

        settings = defaults with
        {
            Path = string.IsNullOrWhiteSpace(request.Path) ? null : request.Path,
            Channel = channel,
            LevelDbv = request.LevelDbv ?? defaults.LevelDbv,
        };

        if (kind == GeneratorKind.Arbitrary && settings.Path is null)
        {
            error = $"{channelName} channel: Arbitrary needs a .wav file to play.";
            return false;
        }

        return true;
    }

    private static MultitoneSettings ToMultitone(MultitoneRequest? request)
    {
        var defaults = new MultitoneSettings();
        if (request is null)
            return defaults;

        return defaults with
        {
            TonesPerOctave = request.TonesPerOctave ?? defaults.TonesPerOctave,
            TotalRmsDbv = request.TotalRmsDbv ?? defaults.TotalRmsDbv,
            RolloffDbPerOctave = request.RolloffDbPerOctave ?? defaults.RolloffDbPerOctave,
        };
    }

    private static WhiteNoiseSettings ToNoise(WhiteNoiseRequest? request)
    {
        var defaults = new WhiteNoiseSettings();
        return request is null ? defaults : defaults with { LevelDbv = request.LevelDbv ?? defaults.LevelDbv };
    }

    private static bool TryToChirp(EchoChirpRequest? request, out EchoChirpSettings settings, out string error)
    {
        var defaults = new EchoChirpSettings();
        settings = defaults;
        error = "";

        if (request is null)
            return true;

        if (!EnumParsing.TryParse(request.Smoothing, defaults.Smoothing, out SmoothingOctaves smoothing, out error))
            return false;

        double startFreqHz = request.StartFreqHz ?? defaults.StartFrequencyHz;
        double endFreqHz = request.EndFreqHz ?? defaults.EndFrequencyHz;

        // An exponential sweep is only defined for 0 < f1 < f2 (its phase integral divides by
        // ln(f2/f1)), so reject the degenerate cases here instead of letting the simulator go silent.
        if (startFreqHz <= 0.0)
        {
            error = $"EchoChirp StartFreqHz must be greater than 0 (got {startFreqHz}).";
            return false;
        }

        if (endFreqHz <= startFreqHz)
        {
            error = $"EchoChirp EndFreqHz must be greater than StartFreqHz (got {endFreqHz} <= {startFreqHz}).";
            return false;
        }

        settings = defaults with
        {
            AmplitudeDbv = request.AmplitudeDbv ?? defaults.AmplitudeDbv,
            StartFrequencyHz = startFreqHz,
            EndFrequencyHz = endFreqHz,
            Smoothing = smoothing,
        };

        return true;
    }
}

/// <summary>
/// One staged tone. <paramref name="PhaseRad"/> defaults to 0, which is what every stimulus
/// composed of plain tones wants; the DIM test sets it to −pi/2 on each of its square's harmonics,
/// without which the same amplitudes play a spike train. See <see cref="GeneratorTone.PhaseRad"/>.
/// </summary>
public sealed record GeneratorToneRequest(double FreqHz, double AmpDbv, double PhaseRad = 0.0);

public sealed record MultitoneRequest(int? TonesPerOctave, double? TotalRmsDbv, double? RolloffDbPerOctave);

public sealed record WhiteNoiseRequest(double? LevelDbv);

public sealed record EchoChirpRequest(double? AmplitudeDbv, double? StartFreqHz, double? EndFreqHz, string? Smoothing);

/// <summary>
/// Shape parameters, shared by square, triangle, sawtooth and pulse — see
/// <see cref="PeriodicWaveSettings"/>. <c>LevelDbv</c> is the waveform's total rms, not its peak;
/// <c>DutyPercent</c> is read by the pulse alone.
/// </summary>
public sealed record PeriodicWaveRequest(double? FreqHz, double? LevelDbv, double? DutyPercent = null);

/// <summary>Tone-burst parameters — see <see cref="ToneBurstSettings"/>. <c>LevelDbv</c> is the carrier's rms while it plays.</summary>
public sealed record ToneBurstRequest(double? FreqHz, double? LevelDbv, int? CyclesOn, int? CyclesOff);

/// <summary>DC parameters — see <see cref="DcLevelSettings"/>. In volts, signed, because a DC level has a sign and dBV cannot carry one.</summary>
public sealed record DcLevelRequest(double? Volts);

/// <summary>
/// Pass-through parameters — see <see cref="PassthroughSettings"/>. One field, and deliberately not
/// a level: what comes out is what went in, so the only thing left to say is how much louder.
/// </summary>
public sealed record PassthroughRequest(double? GainDb);

/// <summary>
/// Arbitrary-waveform parameters — see <see cref="ArbitrarySettings"/>. <c>Path</c> is a file on
/// the machine the analyzer runs on, not an upload: the browser cannot read one, and a stimulus
/// that had to be posted would be megabytes on every reconfigure.
/// </summary>
public sealed record ArbitraryRequest(string? Path, string? Channel, double? LevelDbv);

/// <summary>
/// One channel's generator request. <c>Kind</c> and the per-kind blocks are optional so the
/// original body shape (<c>{ enabled, tones }</c>) still means a plain sine tone list.
/// </summary>
public sealed record GeneratorChannelRequest(
    bool Enabled,
    IReadOnlyList<GeneratorToneRequest>? Tones,
    string? Kind = null,
    MultitoneRequest? Multitone = null,
    WhiteNoiseRequest? Noise = null,
    EchoChirpRequest? Chirp = null,
    PeriodicWaveRequest? Wave = null,
    ToneBurstRequest? Burst = null,
    DcLevelRequest? Dc = null,
    ArbitraryRequest? Arbitrary = null,
    /// <summary>
    /// This channel's filter chain, applied to the stimulus before it reaches the DAC. Absent or
    /// empty is unfiltered, which is what every caller but the generator panel sends.
    /// </summary>
    FilterChainRequest? Filter = null,
    /// <summary>Pass-through parameters, read by <see cref="GeneratorKind.Passthrough"/> alone.</summary>
    PassthroughRequest? Passthrough = null);

/// <summary>
/// The filter chain between the input and the output, per channel — the pass-through position.
///
/// <para>A pair in one object rather than a field on each channel, unlike
/// <see cref="GeneratorChannelRequest.Filter"/>: the two generator chains belong to two stimuli that
/// are configured independently, while these two are one insert with two channels and are read
/// together. It also keeps the position's own shape visible in the request, which is what the
/// client's three position groups mean.</para>
/// </summary>
public sealed record PassthroughFilterRequest(FilterChainRequest? Left, FilterChainRequest? Right);

/// <summary>A graphic equaliser's bands. Mirrors <see cref="GraphicEqSettings"/>.</summary>
public sealed record GraphicEqRequest(
    IReadOnlyList<double>? GainsDb = null,
    double? StartHz = null,
    int? BandsPerOctave = null);

/// <summary>One point of a wanted response. Mirrors <see cref="ResponsePoint"/>.</summary>
public sealed record ResponsePointRequest(double? FreqHz = null, double? GainDb = null);

/// <summary>A wanted response and its kernel length. Mirrors <see cref="ResponseFilterSettings"/>.</summary>
public sealed record ResponseFilterRequest(
    IReadOnlyList<ResponsePointRequest>? Points = null,
    int? Taps = null);

/// <summary>
/// One block of a generator filter chain. See <see cref="FilterBlockSpec"/>.
///
/// <para><paramref name="FrequencyHz"/> is unread by the two kinds that carry no corner of their
/// own, which send their settings in <paramref name="Equaliser"/> or <paramref name="Response"/>
/// instead.</para>
/// </summary>
public sealed record FilterBlockRequest(
    string Kind,
    double FrequencyHz,
    double? Q = null,
    double? GainDb = null,
    int? Order = null,
    bool? Bypassed = null,
    GraphicEqRequest? Equaliser = null,
    ResponseFilterRequest? Response = null,
    ConvolutionRequest? Convolution = null,
    bool? Invert = null,
    double? DelaySeconds = null);

/// <summary>
/// One wire of a patch. Mirrors <see cref="FilterEdge"/> on the wire, with both ends nullable so a
/// client that omits one is told so rather than having it read as block 0 — which is a valid index,
/// so the omission would arrive as a self-wire and be refused by a message about a loop.
/// </summary>
public sealed record FilterEdgeRequest(int? From = null, int? To = null);

/// <summary>Where a node sits. Mirrors <see cref="FilterNodeLayout"/>.</summary>
public sealed record FilterNodeLayoutRequest(double? X = null, double? Y = null);

/// <summary>
/// A generator filter chain or patch. See <see cref="FilterChainSpec"/>, whose two forms this
/// mirrors: <paramref name="Edges"/> absent is a cascade in <paramref name="Blocks"/> order, and
/// present — empty included — is a wired patch.
/// </summary>
/// <summary>
/// A loaded impulse response, on the wire. See <see cref="ConvolutionSettings"/>, which this maps
/// onto; the taps are never on the wire in this direction — the server reads the file.
/// </summary>
public sealed record ConvolutionRequest(
    string? Path = null,
    string? Channel = null,
    int? MaxTaps = null,
    bool? Normalise = null);

public sealed record FilterChainRequest(
    IReadOnlyList<FilterBlockRequest>? Blocks = null,
    bool? Bypassed = null,
    IReadOnlyList<FilterEdgeRequest>? Edges = null,
    IReadOnlyList<FilterNodeLayoutRequest>? Layout = null,
    /// <summary>Where the source terminal was dragged to, or null to derive it. See <see cref="FilterChainSpec.SourceAt"/>.</summary>
    FilterNodeLayoutRequest? SourceAt = null,
    /// <summary>Where the sink terminal was dragged to, or null to derive it.</summary>
    FilterNodeLayoutRequest? SinkAt = null,
    /// <summary>
    /// Which library entry this patch came from, or null for one composed here. Provenance only --
    /// the blocks above are what is applied, and nothing looks this up. See
    /// <c>NamedFilterChain</c>.
    /// </summary>
    string? Name = null);

/// <summary>
/// <c>SampleRateHz</c>/<c>ChannelCount</c>/<c>BlockFrameCount</c> are only a hint for starting a
/// generator-only stream when no acquisition is running yet — see
/// <see cref="DeviceSessionService.ConfigureGeneratorAsync"/>. Omit them to leave the current stream
/// state (running or not) untouched.
/// </summary>
public sealed record GeneratorRequest(
    GeneratorChannelRequest Left, GeneratorChannelRequest Right,
    double? SampleRateHz = null, int? ChannelCount = null, int? BlockFrameCount = null,
    /// <summary>Snap tone frequencies to the nearest coherent FFT bin. Defaults to on — see <see cref="GeneratorConfig.SnapToBin"/>.</summary>
    bool? SnapToBin = null,
    /// <summary>The chain between the ADC and the DAC — see <see cref="PassthroughFilterRequest"/>.</summary>
    PassthroughFilterRequest? PassthroughFilter = null,
    /// <summary>
    /// Shortens the DAC queue while a pass-through plays — see
    /// <see cref="DeviceSessionService.LowLatencyTxQueueSeconds"/>. Absent leaves the choice as it
    /// was, so a runner's own generator writes carry no opinion about it.
    /// </summary>
    bool? PassthroughLowLatency = null);

/// <summary>
/// <c>POST /api/generator/settle-level</c> — the Set level press on the FFT screen and, since
/// 2026-12-21, the oscilloscope's.
///
/// <para>Carries the staged stimulus (the same two channel blocks an ordinary generator write
/// carries, filter chains included, so what the probe plays is what the measurement will play) plus
/// the target. The enums arrive as strings and are parsed with the allowed set named in the 400, as
/// every sweep's start request does.</para>
/// </summary>
/// <param name="MeasuredChannel">Which analyzer input the DUT's output is on. "Left" when absent.</param>
/// <param name="LoadOhms">Only read for a power target, but validated whenever the mode is output-referred.</param>
/// <param name="BandLoHz">
/// The band a non-tone stimulus is read over, both ends or neither — see
/// <see cref="StimulusLevelRequest"/>. The oscilloscope sends its whole captured band; the FFT
/// screen sends nothing and gets its own measurement band.
/// </param>
/// <param name="BandHiHz">The top of that band.</param>
public sealed record StimulusLevelStartRequest(
    GeneratorChannelRequest Left, GeneratorChannelRequest Right,
    double LevelValue, double LoadOhms,
    double? SampleRateHz = null,
    bool? SnapToBin = null,
    string? MeasuredChannel = null,
    string? LevelMode = null,
    string? LevelUnit = null,
    double? BandLoHz = null,
    double? BandHiHz = null);

/// <summary>
/// What the probe settled on.
///
/// <para><b><see cref="OffsetDb"/> is the contract</b>: shift every level of the staged stimulus by
/// this many dB. The settled stimulus itself is deliberately not sent back — the panel holds the
/// staged form already and knows which of its own level boxes is live, where a server-built copy
/// would have to be mapped back into that form field by field, and a field missed in that mapping
/// is a default rather than an error.</para>
/// </summary>
/// <param name="StimulusLevelDbv">The stimulus's own total rms at the settled level, for the panel to report.</param>
/// <param name="MeasuredDbv">What the DUT actually came back at, so the figure is never a silent claim.</param>
/// <param name="Reading">Which reading answered — see <see cref="Tonebench.Device.StimulusLevelReading"/>.</param>
public sealed record StimulusLevelResponse(
    double OffsetDb, double StimulusLevelDbv, double? MeasuredDbv, string Reading);
