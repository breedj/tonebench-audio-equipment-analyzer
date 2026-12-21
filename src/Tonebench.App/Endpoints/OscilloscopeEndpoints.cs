using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

/// <summary>
/// The oscilloscope's REST surface — the same verbs and status codes as every other measurement,
/// plus <c>/record</c>, which is this one's own.
///
/// <para>The record is fetched rather than streamed in full for the reason
/// <see cref="ScopeFrameBuilder"/> gives: a one-second stereo capture is 1.5 MB, and the broadcast
/// hub's per-client channel is 64 frames deep. <b>Nothing of this measurement goes over the
/// socket</b> — the binary scope-record frames the wire format defines are encoded by nothing but
/// their own tests — and what comes back through here is the slice the client asked for, which is
/// how a tight zoom reaches real samples. A running scope asks through <c>/poll</c>, which is
/// held until there is a newer record; a stopped one asks <c>/record</c> once.</para>
/// </summary>
public static class OscilloscopeEndpoints
{
    public static void MapOscilloscopeEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/oscilloscope");

        group.MapPost("/start", async (OscilloscopeStartRequest request, OscilloscopeRunner runner, CancellationToken ct) =>
        {
            if (!TryParseEnums(request, out var mode, out var triggerKind, out var source, out var slope, out var accumulation, out var enumError))
                return Results.BadRequest(enumError);

            GeneratorConfig? generator = null;
            ChannelFilterSpec? generatorFilter = null;
            if (request.GeneratorLeft is not null && request.GeneratorRight is not null)
            {
                if (!GeneratorEndpoints.TryMapChannel(request.GeneratorLeft, "Left", out var left, out var leftError))
                    return Results.BadRequest(leftError);
                if (!GeneratorEndpoints.TryMapChannel(request.GeneratorRight, "Right", out var right, out var rightError))
                    return Results.BadRequest(rightError);

                // The chain rides on the channels this request already carries, rather than on two
                // fields of its own: `GeneratorChannelRequest.Filter` is where every other caller
                // puts it, so the client sends one shape and a chain cannot be attached to a
                // channel that is not there. Refused by name, as the generator endpoint refuses
                // one -- a block the analyzer cannot build must not be silently dropped into
                // playing the unfiltered stimulus instead.
                if (!GeneratorEndpoints.TryMapFilter(request.GeneratorLeft.Filter, "Left channel", out var leftFilter, out string filterError)
                    || !GeneratorEndpoints.TryMapFilter(request.GeneratorRight.Filter, "Right channel", out var rightFilter, out filterError))
                    return Results.BadRequest(filterError);

                generator = new GeneratorConfig(left, right) { SnapToBin = request.SnapToBin ?? false };
                generatorFilter = leftFilter is null && rightFilter is null
                    ? null
                    : new ChannelFilterSpec(leftFilter, rightFilter);
            }

            var measurement = request.ToMeasurement(mode, triggerKind, source, slope, accumulation, generator, generatorFilter);

            try
            {
                return Results.Ok(await runner.StartAsync(measurement, ct));
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        }).AddEndpointFilter<MeasurementRunGuard>();

        // Deliberately not behind MeasurementRunGuard, and that is the whole point of it: the
        // guard refuses a /start while this very runner holds the session, which is right for a
        // start and wrong for a change to the capture already running. A scope's controls take
        // effect as they are turned -- dragging the trigger line IS how a level is set -- so
        // "stop or cancel it first" is the one answer this route must never give.
        group.MapPost("/retune", (OscilloscopeStartRequest request, OscilloscopeRunner runner) =>
        {
            if (!TryParseEnums(request, out var mode, out var triggerKind, out var source, out var slope, out var accumulation, out var enumError))
                return Results.BadRequest(enumError);

            // Refused rather than ignored. Reconfiguring the generator books a stimulus-latency and
            // capture-delay discard, so it cannot ride on a control that moves per pointer move --
            // and a field accepted and silently dropped is how a setting comes to look applied
            // when it is not.
            if (request.GeneratorLeft is not null || request.GeneratorRight is not null)
                return Results.BadRequest("The generator is not part of a retune.");

            try
            {
                return Results.Ok(runner.Retune(
                    request.ToMeasurement(mode, triggerKind, source, slope, accumulation, generator: null, generatorFilter: null)));
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // A record now, without waiting for a trigger. Beside /retune and outside the guard for
        // the same reason: it is something done *to* the run this runner is holding. The answer is
        // the status, as every other verb here gives; whether the request was taken shows in it a
        // block later, when a record flagged Forced arrives.
        group.MapPost("/force", (OscilloscopeRunner runner) =>
        {
            try
            {
                runner.ForceTrigger();
                return Results.Ok(runner.Status);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        group.MapPost("/cancel", async (OscilloscopeRunner runner) =>
        {
            await runner.CancelAsync();
            return Results.Ok(runner.Status);
        });

        group.MapGet("/status", (OscilloscopeRunner runner) => Results.Ok(runner.Status));

        group.MapPost("/clear", (OscilloscopeRunner runner) =>
        {
            try
            {
                runner.Clear();
                return Results.Ok(runner.Status);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        group.MapPost("/owner", (RunOwnerRequest request, OscilloscopeRunner runner) =>
            Results.Ok(runner.SwitchOwner(request.Normalized)));

        group.MapPost("/save", async (
            SaveFrequencyResponseRequest request, OscilloscopeRunner runner, MeasurementSaveService saves, CancellationToken ct) =>
        {
            // The record and the request are read here rather than inside the save service, which
            // takes them as arguments: the service has no business reaching into a runner, and this
            // way the save is testable against a record that was never streamed.
            if (runner.Record is not { } record || runner.LastRequest is not { } measurement)
                return Results.Conflict("No oscilloscope record has been captured yet.");

            try
            {
                long id = await saves.SaveOscilloscopeAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, record, measurement, request.ChartAnnotations, ct);
                return Results.Ok(new IdResponse(id));
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // The slice the chart is looking at. No window gives the overview the zoom strip draws;
        // a window tight enough to hold few enough samples comes back as the waveform itself
        // rather than as a summary of it.
        group.MapGet("/record", (
            OscilloscopeRunner runner,
            double? fromS,
            double? toS,
            double? gateFromS,
            double? gateToS,
            bool? residual,
            string? math1,
            string? math2,
            bool? xy,
            bool? eye,
            int? maxColumns,
            int? marginSamples) =>
        {
            if (runner.Record is not { } raw)
                return Results.NoContent();

            if (!TryReadQuery(fromS, toS, gateFromS, gateToS, residual, math1, math2, xy, eye, maxColumns, marginSamples, out var query, out var queryError))
                return Results.BadRequest(queryError);

            return Results.Ok(BuildRecordResponse(runner.DisplayOf(raw), runner.LastRequest, query));
        });

        // The same slice, asked for by a client that says what it already holds and is willing to
        // wait for something newer. See ScopePollResponse for what comes back and why this is one
        // request rather than the status poll and the record fetch it replaces.
        //
        // Not behind MeasurementRunGuard, like /status and /record: it changes nothing.
        group.MapGet("/poll", async (
            OscilloscopeRunner runner,
            CancellationToken ct,
            long? after,
            int? afterTaken,
            long? have,
            int? waitMs,
            bool? overview,
            double? fromS,
            double? toS,
            double? gateFromS,
            double? gateToS,
            bool? residual,
            string? math1,
            string? math2,
            bool? xy,
            bool? eye,
            int? maxColumns,
            int? marginSamples) =>
        {
            if (!TryReadQuery(fromS, toS, gateFromS, gateToS, residual, math1, math2, xy, eye, maxColumns, marginSamples, out var query, out var queryError))
                return Results.BadRequest(queryError);

            // No `after` is a client with nothing to compare against -- its first request, or one
            // whose window or gate has just changed -- and it is answered at once.
            bool changed = true;
            if (after is { } afterStamp)
            {
                try
                {
                    changed = await runner.WaitForChangeAsync(
                        afterStamp,
                        afterTaken ?? -1,
                        TimeSpan.FromMilliseconds(Math.Clamp(waitMs ?? 0, 0, MaxPollWaitMs)),
                        ct);
                }
                catch (OperationCanceledException)
                {
                    // The client let go of a parked request, which it does every time a control
                    // moves: it wants an answer for the new window rather than the old one. Nothing
                    // is listening for this response, and it is not a fault to log as one.
                    return Results.NoContent();
                }
            }

            // Without the record first. In Roll, reading it builds a window, and the two answers
            // that carry none -- nothing changed, or the client already holds this record -- must
            // not pay for one.
            var snapshot = runner.Read(withRecord: false);
            bool send = changed
                && snapshot.Status.HasRecord
                && (snapshot.RecordStamp is null || snapshot.RecordStamp != have);

            if (send)
                snapshot = runner.Read(withRecord: true);

            if (!send || snapshot.Record is not { } raw)
                return Results.Ok(new ScopePollResponse(snapshot.Stamp, snapshot.RecordStamp, changed, snapshot.Status, null, null));

            var display = runner.DisplayOf(raw);
            var record = BuildRecordResponse(display, runner.LastRequest, query);

            // The whole record for the zoom strip, in the same answer as the window and therefore
            // of the same record -- it was a second request, made after the first had returned,
            // and in Roll that was always a different window. Only where there is a window to be
            // the overview of; unzoomed, the record above already is the whole of it.
            var whole = overview == true && query.FromS is not null && query.ToS is not null
                ? BuildRecordResponse(display, runner.LastRequest, RecordQuery.Overview(query.Columns))
                : null;

            return Results.Ok(new ScopePollResponse(snapshot.Stamp, snapshot.RecordStamp, changed, snapshot.Status, record, whole));
        });
    }

    /// <summary>
    /// The longest a <c>/poll</c> is held. A second: long enough that an idle scope costs one
    /// request a second if a client asks for that, short enough that a connection nobody is
    /// reading cannot be parked indefinitely.
    /// </summary>
    private const int MaxPollWaitMs = 1000;

    /// <summary>What one fetch asks for, parsed and bounded.</summary>
    internal readonly record struct RecordQuery(
        double? FromS,
        double? ToS,
        double? GateFromS,
        double? GateToS,
        bool Residual,
        MathSpec? Math1,
        MathSpec? Math2,
        bool Xy,
        bool Eye,
        int Columns,
        int Margin)
    {
        /// <summary>
        /// The whole record and nothing else: no gate, no residual, no math. It is what the zoom
        /// strip draws, and the strip draws the waveform -- the residual alone is a least-squares
        /// sine fit per channel that nothing there would read.
        /// </summary>
        public static RecordQuery Overview(int columns) =>
            new(null, null, null, null, false, null, null, false, false, columns, 0);
    }

    private static bool TryReadQuery(
        double? fromS, double? toS, double? gateFromS, double? gateToS, bool? residual,
        string? math1, string? math2, bool? xy, bool? eye, int? maxColumns, int? marginSamples,
        out RecordQuery query, out string? error)
    {
        query = default;

        // Asked for by name rather than always computed, like the residual: a math trace costs
        // a pass over the window per fetch, and Off is both the default and the commonest
        // state. An unknown name is a bad request rather than a silent Off -- a trace quietly
        // absent is exactly how a display setting comes to look broken.
        //
        // Two channels, each one parameter: `operation:sourceA:sourceB`. One token rather than
        // three parameters apiece so that off is still *absent* -- a scope with no math on puts
        // nothing at all on the query, as it did when there was one channel and no sources.
        if (!TryParseMath(math1, 1, out var spec1, out error))
            return false;
        if (!TryParseMath(math2, 2, out var spec2, out error))
            return false;

        int columns = Math.Clamp(maxColumns ?? ScopeFrameBuilder.DefaultMaxColumns, 1, 4096);

        // Context for the client's sin(x)/x kernel, asked for only by the one drawing mode that
        // reconstructs -- see ScopeFrameSlice.LeadSamples. Bounded well above the kernel's own
        // reach so a client cannot ask for a slice's worth of margin by typing a large number.
        int margin = Math.Clamp(marginSamples ?? 0, 0, 256);

        query = new RecordQuery(
            fromS, toS, gateFromS, gateToS, residual == true, spec1, spec2, xy == true, eye == true, columns, margin);
        return true;
    }

    /// <summary>
    /// One answer to "the slice for this window": every captured channel cut to it, with whatever
    /// the query asked to ride along.
    ///
    /// <para><paramref name="record"/> is the <b>display-path</b> record
    /// (<see cref="OscilloscopeRunner.DisplayOf"/>), applied once to the whole record: everything
    /// here works from it, so the picture, the readings, the math channel and the X-Y figure cannot
    /// disagree about which trace they are of.</para>
    ///
    /// <para>A function rather than the body of a route since 2026-12-01, when a second route
    /// needed the same answer twice in one response; it is also the first form of this that a test
    /// can call.</para>
    /// </summary>
    /// <summary>
    /// What the display path took off this channel, or 0 for a record that has not been through
    /// it. Never NaN on the wire: a record of non-finite samples has a non-finite mean, and
    /// <c>System.Text.Json</c> stops part way through a response rather than write one.
    /// </summary>
    internal static double RemovedMeanOf(ScopeRecord record, int channel)
    {
        if (record.RemovedMeanV is not { } removed || channel < 0 || channel >= removed.Length)
            return 0.0;

        double mean = removed[channel];
        return double.IsFinite(mean) ? mean : 0.0;
    }

    internal static ScopeRecordResponse BuildRecordResponse(
        ScopeRecord record, OscilloscopeRequest? lastRequest, in RecordQuery q)
    {
        int columns = q.Columns;
        int margin = q.Margin;

        var channels = new List<ScopeChannelSlice>(record.ChannelCount);
        ScopeFrameSlice? geometry = null;
        // Which channel that geometry belongs to, for the eye diagram: it is drawn for one
        // input, and the readings under it are that input's.
        int? drawnChannel = null;
        for (int ch = 0; ch < record.ChannelCount; ch++)
        {
            if (!WasCaptured(lastRequest, ch))
                continue;

            var slice = q.FromS is { } from && q.ToS is { } to
                ? ScopeFrameBuilder.Window(record, ch, from, to, columns, margin)
                : ScopeFrameBuilder.Overview(record, ch, columns, margin);
            geometry ??= slice;
            drawnChannel ??= ch;

            // The gate rides on the same fetch as the picture it qualifies, which is the
            // point of it being a parameter here rather than a second route: two round trips
            // could answer for two different records, and a panel heading saying "between the
            // cursors" over the previous capture's figures is a plausible wrong answer.
            var gated = q.GateFromS is { } gateFrom && q.GateToS is { } gateTo
                ? ScopeFrameBuilder.Measure(record, ch, gateFrom, gateTo)
                : null;

            // On the same geometry as the slice above, which is why it is built from it
            // rather than from the record: the two traces share one x array.
            var left = q.Residual ? ScopeFrameBuilder.Residual(record, ch, slice, columns) : null;

            channels.Add(new ScopeChannelSlice(
                ch,
                slice.X0,
                slice.Dx,
                slice.IsRaw,
                slice.Samples,
                slice.Columns?.Select(c => (float)c.Min).ToArray(),
                slice.Columns?.Select(c => (float)c.Max).ToArray(),
                slice.Measurements,
                gated,
                left is null
                    ? null
                    : new ScopeResidualSlice(
                        left.Samples,
                        left.Columns?.Select(c => (float)c.Min).ToArray(),
                        left.Columns?.Select(c => (float)c.Max).ToArray(),
                        left.FitFrequencyHz,
                        left.FitAmplitudeVpk,
                        left.FitOffsetV,
                        left.ResidualRmsV,
                        left.ResidualPercent),
                slice.LeadSamples,
                slice.TrailSamples,
                RemovedMeanOf(record, ch)));
        }

        // A math trace is not a channel -- it combines them -- so there is one list of them
        // rather than one per channel. Each is built off the first drawn slice's geometry,
        // which is every slice's (the server cuts them all from one window), so every derived
        // trace shares the x array the waveforms are drawn against.
        var mathSlices = new List<ScopeMathSlice>(2);
        foreach (var spec in new[] { q.Math1, q.Math2 })
        {
            if (spec is not { } m || geometry is not { } reference)
                continue;

            // Per operand and per source: an operation that does not read B is not refused for
            // a B pointing at an input this run is not capturing.
            bool haveA = !WaveformMath.NeedsA(m.Operation) || m.ConstantA is not null || WasCaptured(lastRequest, m.SourceA);
            bool haveB = !WaveformMath.NeedsB(m.Operation) || m.ConstantB is not null || WasCaptured(lastRequest, m.SourceB);
            if (!haveA || !haveB)
                continue;

            var built = ScopeFrameBuilder.MathTrace(
                record, reference, m.Slot, m.Operation, m.SourceA, m.SourceB, columns, m.ConstantA, m.ConstantB);
            if (built is null)
                continue;

            mathSlices.Add(new ScopeMathSlice(
                built.Slot,
                built.Operation.ToString(),
                built.SourceA,
                built.SourceB,
                built.Unit.ToString(),
                built.Samples,
                built.Columns?.Select(c => (float)c.Min).ToArray(),
                built.Columns?.Select(c => (float)c.Max).ToArray(),
                built.Measurements,
                q.GateFromS is { } mathGateFrom && q.GateToS is { } mathGateTo
                    ? ScopeFrameBuilder.MathGate(
                        record, m.Operation, m.SourceA, m.SourceB, mathGateFrom, mathGateTo, m.ConstantA, m.ConstantB)
                    : null,
                built.ClampedSamples,
                built.ConstantA,
                built.ConstantB));
        }

        // The X-Y figure, when the chart is in that view. Asked for by name like the two
        // above, and for a reason of its own: it is the one slice that cannot be summarised,
        // so it is the one that costs real bytes -- see ScopeFrameBuilder.MaxXyPoints.
        ScopeXySlice? xySlice = null;
        if (q.Xy && geometry is { } xyReference)
        {
            bool both = WasCaptured(lastRequest, 0) && WasCaptured(lastRequest, 1);
            var figure = both ? ScopeFrameBuilder.XyFigure(record, xyReference) : null;
            if (figure is not null)
            {
                xySlice = new ScopeXySlice(
                    figure.X,
                    figure.Y,
                    figure.FrameCount,
                    figure.WindowFrameCount,
                    figure.FrameCount / record.SampleRateHz,
                    figure.Correlation,
                    figure.PhaseDeg,
                    figure.AmplitudeRatio);
            }
        }

        // The eye diagram, when the chart is in that view. Asked for by name like the three
        // above, and the most expensive of them: it is folds of samples rather than one
        // trace, so see ScopeFrameBuilder.MaxEyeFolds for what bounds it.
        //
        // <para>On the FIRST drawn channel rather than on both. Two eyes over each other is
        // not two readings -- the whole picture is a band, and two bands at different levels
        // are a wash -- and the readings are per channel, so a pair of them would have to be
        // reported separately and read separately. The rail says which channel it is.</para>
        ScopeEyeSlice? eyeSlice = null;
        if (q.Eye && geometry is { } eyeReference && drawnChannel is { } eyeChannel)
        {
            var figure = ScopeFrameBuilder.EyeFigure(record, eyeChannel, eyeReference);
            if (figure is not null)
            {
                eyeSlice = new ScopeEyeSlice(
                    eyeChannel,
                    figure.Folds,
                    figure.FoldFrameCount,
                    figure.FoldSeconds,
                    figure.PeriodHz,
                    figure.Folds.Length,
                    figure.WindowFoldCount,
                    figure.MaxSpreadV,
                    figure.SpreadAtS,
                    figure.MeanSpreadV,
                    figure.JitterS);
            }
        }

        return new ScopeRecordResponse(
            record.SampleRateHz,
            record.FrameCount,
            record.TriggerOffsetS,
            record.Span.FromS,
            record.Span.ToS,
            record.Spliced,
            record.Forced,
            channels,
            mathSlices,
            xySlice,
            eyeSlice,
            record.Rolled,
            record.IsEnvelope,
            record.AveragesTaken);
    }

    /// <summary>One math channel, as the query names it.</summary>
    internal readonly record struct MathSpec(
        int Slot, WaveformOperation Operation, int SourceA, int SourceB, double? ConstantA = null, double? ConstantB = null);

    /// <summary>
    /// Reads one math channel's query token — <c>operation:sourceA:sourceB</c>.
    ///
    /// <para><b>Absent is off and so is the literal "Off"</b>, which keeps the commonest state off
    /// the query entirely; anything else that will not parse is a 400 rather than a silent Off,
    /// because a trace quietly absent is how a display setting comes to look broken. The sources
    /// are optional and default to the left and right inputs, which is what the operation names
    /// meant before they could be chosen.</para>
    /// </summary>
    internal static bool TryParseMath(string? value, int slot, out MathSpec? spec, out string? error)
    {
        spec = null;
        error = null;
        if (string.IsNullOrWhiteSpace(value) || value.Equals("Off", StringComparison.OrdinalIgnoreCase))
            return true;

        var parts = value.Split(':');
        if (!EnumParsing.TryParse(parts[0], WaveformOperation.AMinusB, out var operation, out error))
            return false;

        int sourceA = 0;
        int sourceB = 1;
        double? constantA = null;
        double? constantB = null;
        if (parts.Length > 1 && !TryParseMathSource(parts[1], out sourceA, out constantA, out error))
            return false;
        if (parts.Length > 2 && !TryParseMathSource(parts[2], out sourceB, out constantB, out error))
            return false;

        // Refused rather than drawn as a flat line, the trace that would come back being nothing
        // the reader asked for.
        if ((constantA is not null || constantB is not null) && !WaveformMath.TakesConstant(operation))
        {
            error = $"{operation} reads one input, so neither operand can be a number.";
            return false;
        }
        if (constantA is not null && constantB is not null)
        {
            error = "Only one operand of a math channel can be a number.";
            return false;
        }

        spec = new MathSpec(slot, operation, sourceA, sourceB, constantA, constantB);
        return true;
    }

    /// <summary>
    /// A source — <c>ch0</c> or <c>ch1</c> as a record channel index, or <c>k</c> and a number for
    /// an operand that is that number instead of an input (<c>k0.5</c>, <c>k-2</c>, <c>k1e-3</c>),
    /// written in the invariant culture.
    /// </summary>
    private static bool TryParseMathSource(string value, out int channel, out double? constant, out string? error)
    {
        error = null;
        constant = null;
        var trimmed = value.Trim();
        if (trimmed.Length > 1 && (trimmed[0] == 'k' || trimmed[0] == 'K'))
        {
            channel = 0;
            if (double.TryParse(
                    trimmed.AsSpan(1),
                    System.Globalization.NumberStyles.Float,
                    System.Globalization.CultureInfo.InvariantCulture,
                    out double parsed)
                && double.IsFinite(parsed))
            {
                constant = parsed;
                return true;
            }

            error = $"'{value}' is not a number. Write it as k and a number, such as k0.5.";
            return false;
        }

        switch (trimmed.ToLowerInvariant())
        {
            case "ch0":
                channel = 0;
                return true;
            case "ch1":
                channel = 1;
                return true;
            default:
                channel = 0;
                error = $"'{value}' is not a math source. Use ch0, ch1 or k and a number.";
                return false;
        }
    }

    /// <summary>
    /// Whether the measurement asked for this channel — the Acquisition panel's Left and Right
    /// boxes, which are a scope's CH1/CH2 buttons.
    ///
    /// <para><b>Filtered here rather than at the capture.</b> The record keeps both inputs: the
    /// buffer holds them, the trigger may watch either, and what is <c>capture.pcm</c> is what the
    /// analyzer saw — a CSV column headed <c>right_volt</c> has to be the right input, which a
    /// record cut down to one unlabelled channel could not promise. What the <i>screen</i> is
    /// about is this request, and drawing an input the measurement does not capture is how an
    /// orange trace came to sit under a left-only capture (reported 2026-11-17). Whether a captured
    /// channel is <i>drawn</i> is a display matter and lives in the display rail.</para>
    ///
    /// <para>No request — a record parked by a measurement this runner has since been handed away
    /// from — answers for every channel, since nothing here knows better.</para>
    /// </summary>
    internal static bool WasCaptured(OscilloscopeRequest? request, int channel) => request switch
    {
        null => true,
        { ProcessLeft: false, ProcessRight: false } => true,
        _ => channel == 1 ? request.ProcessRight : request.ProcessLeft,
    };

    /// <summary>
    /// The four enums a start or a retune carries, parsed once. Shared rather than copied because
    /// the two routes must agree about what a mode or a slope is called, and a second copy is how
    /// they come to disagree.
    /// </summary>
    private static bool TryParseEnums(
        OscilloscopeStartRequest request,
        out ScopeRunMode mode,
        out TriggerKind triggerKind,
        out TriggerSource source,
        out TriggerSlope slope,
        out RecordAccumulation accumulation,
        out string? error)
    {
        triggerKind = TriggerKind.Edge;
        source = TriggerSource.ChannelA;
        slope = TriggerSlope.Rising;
        accumulation = RecordAccumulation.Normal;

        if (!EnumParsing.TryParse(request.Mode, ScopeRunMode.Single, out mode, out error))
            return false;
        if (!EnumParsing.TryParse(request.TriggerKind, TriggerKind.Edge, out triggerKind, out error))
            return false;
        if (!EnumParsing.TryParse(request.TriggerSource, TriggerSource.ChannelA, out source, out error))
            return false;
        if (!EnumParsing.TryParse(request.TriggerSlope, TriggerSlope.Rising, out slope, out error))
            return false;
        if (!EnumParsing.TryParse(request.Accumulation, RecordAccumulation.Normal, out accumulation, out error))
            return false;

        return true;
    }
}

/// <summary>
/// One channel of a record as the client draws it. Either <see cref="Samples"/> or the
/// <see cref="Min"/>/<see cref="Max"/> pair is set — and <b>both</b> of those are sent, never a
/// mean, because a mean flattens anything narrower than a column into the trace around it.
/// </summary>
/// <param name="Channel">0 for left, 1 for right.</param>
/// <param name="X0">Time of the first column or sample, relative to the trigger.</param>
/// <param name="Dx">Column width, or the sample period when raw.</param>
/// <param name="Raw">True when this is the waveform rather than a summary of it.</param>
/// <param name="Measurements">
/// Every reading of this window, measured on the samples themselves — see
/// <see cref="ScopeSliceMeasurements"/>. They travel beside the picture because they cannot be
/// taken from it.
/// </param>
/// <param name="Gated">
/// The same readings over the gate the request asked for — the cursor pair — or null when it asked
/// for none, or when the window it named holds no samples of this record. Never a fallback to
/// <see cref="Measurements"/>: a gated figure that is quietly the whole window's is the one answer
/// worse than no figure.
/// </param>
/// <param name="Residual">
/// This window with its fundamental removed, when the request asked for it — see
/// <see cref="ScopeFrameBuilder.Residual"/>. Null when it did not, and null when the window has no
/// fundamental to remove, which is the honest answer on noise, on DC and on anything with one
/// settled level.
/// </param>
/// <param name="LeadSamples">
/// Real samples immediately before this window, never drawn — context for the client's sin(x)/x
/// reconstruction, so a zoomed window's left-hand end is reconstructed from the signal that really
/// continues there rather than from a kernel that has run out of array. Null unless the request
/// asked for a margin, and null at the record's own start. See
/// <see cref="ScopeFrameSlice.LeadSamples"/> for why it is a field of its own.
/// </param>
/// <param name="TrailSamples">The same, immediately after.</param>
/// <param name="RemovedMeanV">
/// The volts the display path subtracted from this channel — the <b>whole record's</b> mean, so it
/// is the same figure whatever window was asked for. What a client adds to a level read off this
/// picture to get the level the trigger compares, and subtracts from a trigger level to draw it
/// against this trace: the scanner reads the samples as delivered, and these are not those. See
/// <see cref="ScopeRecord.RemovedMeanV"/>.
/// </param>
public sealed record ScopeChannelSlice(
    int Channel,
    double X0,
    double Dx,
    bool Raw,
    float[]? Samples,
    float[]? Min,
    float[]? Max,
    ScopeSliceMeasurements Measurements,
    ScopeSliceMeasurements? Gated = null,
    ScopeResidualSlice? Residual = null,
    float[]? LeadSamples = null,
    float[]? TrailSamples = null,
    double RemovedMeanV = 0.0);

/// <summary>
/// The residual as the client draws it: the same <c>X0</c>, <c>Dx</c> and raw-or-columns shape as
/// the slice that carries it, so the two traces share one x array.
/// </summary>
/// <param name="Samples">The residual itself, or null when the window is decimated.</param>
/// <param name="Min">Both extremes of every column, as the waveform's own are sent.</param>
/// <param name="Max">The other one.</param>
/// <param name="FitFrequencyHz">The fitted fundamental, refined rather than taken.</param>
/// <param name="FitAmplitudeVpk">Its peak amplitude.</param>
/// <param name="FitOffsetV">Its DC term.</param>
/// <param name="ResidualRmsV">RMS of what is left, over the whole window.</param>
/// <param name="ResidualPercent">That against the fundamental's RMS — a THD+N figure over this window.</param>
public sealed record ScopeResidualSlice(
    float[]? Samples,
    float[]? Min,
    float[]? Max,
    double FitFrequencyHz,
    double FitAmplitudeVpk,
    double FitOffsetV,
    double ResidualRmsV,
    double? ResidualPercent);

/// <summary>
/// What <c>GET /api/oscilloscope/poll</c> answers: the run's status, and the record if the client
/// does not already hold it.
///
/// <para><b>One request where there were two, and held until there is news.</b> The screen used to
/// ask for the status every 120 ms and, when its record counter had moved, make a second request
/// for the picture — so it updated at most eight times a second however fast the analyzer was
/// capturing, a record could be fetched under one counter and counted under the next, and a fetch
/// slower than the poll interval was overtaken by the next one and thrown away. Here the client
/// says what it holds (<c>after</c>, <c>have</c>) and how long it will wait; the answer comes the
/// moment a record is published, and the next request is sent when this one has been drawn.</para>
/// </summary>
/// <param name="Stamp">Hand this back as <c>after</c>. It counts every change and never restarts, unlike the status's own counters.</param>
/// <param name="RecordStamp">
/// Which record this is; hand it back as <c>have</c> so an answer that only carries news about the
/// status does not carry the picture again. Null while a Roll run is going, where every window is
/// a new one and there is nothing to hold.
/// </param>
/// <param name="Changed">False when the wait ran out with nothing new: the status is current and there is no record in the answer.</param>
/// <param name="Status">The run's status, read at the same moment as the record.</param>
/// <param name="Record">The slice asked for, or null — nothing captured, nothing new, or the client already holds it.</param>
/// <param name="Overview">The whole record, when the request was for a window and asked for it. Only ever beside <paramref name="Record"/>, and of the same record.</param>
public sealed record ScopePollResponse(
    long Stamp,
    long? RecordStamp,
    bool Changed,
    OscilloscopeStatus Status,
    ScopeRecordResponse? Record,
    ScopeRecordResponse? Overview);

/// <summary>A record, as the chart fetches it.</summary>
/// <param name="SampleRateHz">The rate the samples are on.</param>
/// <param name="FrameCount">The whole record's length, whatever slice came back.</param>
/// <param name="TriggerOffsetS">Seconds from the start of the record to the trigger.</param>
/// <param name="FromS">The record's own span, relative to the trigger — what the zoom strip's axis is.</param>
/// <param name="ToS">The other end of it.</param>
/// <param name="Spliced">The record spans a dropped chunk or block.</param>
/// <param name="Forced">Auto's timeout took it; nothing crossed the level.</param>
/// <param name="Channels">One slice per captured channel.</param>
/// <param name="Math">
/// The math channel, when the request asked for one — a waveform derived from the two captured
/// ones, on the same geometry as the slices above. Null when it asked for none, and null when the
/// operation needs a channel this measurement does not capture, which the screen says in words
/// rather than drawing a trace against nothing.
/// </param>
/// <param name="Xy">
/// The X–Y figure, when the request asked for one. Null when it did not, and null when the
/// measurement captures one input — there is no second axis to plot against.
/// </param>
public sealed record ScopeRecordResponse(
    double SampleRateHz,
    int FrameCount,
    double TriggerOffsetS,
    double FromS,
    double ToS,
    bool Spliced,
    bool Forced,
    IReadOnlyList<ScopeChannelSlice> Channels,
    IReadOnlyList<ScopeMathSlice>? Maths = null,
    ScopeXySlice? Xy = null,
    ScopeEyeSlice? Eye = null,
    bool Rolled = false,
    bool Envelope = false,
    int AveragesTaken = 1);

/// <summary>
/// <summary>
/// The math channel as the client draws it: the same raw-or-columns shape as the slices beside it,
/// so every trace on the chart shares one x array.
///
/// <para><b>Its numbers are not necessarily volts</b>, which is why the unit travels with it. Every
/// field of <see cref="ScopeSliceMeasurements"/> is named <c>...V</c> and for A − B that is right;
/// for A × B, A / B, a derivative or an integral it is not, and a figure labelled volts on a scale
/// that is not volts is the plausible wrong answer this app's rules exist to prevent.</para>
/// </summary>
/// <param name="Slot">Which of the two math channels, 1 or 2 — what the client pairs it up by.</param>
/// <param name="Operation">Which operation, as its enum name.</param>
/// <param name="SourceA">The record channel operand A read, and <paramref name="SourceB"/> B's.</param>
/// <param name="Unit">What the numbers are in, as <see cref="WaveformMathUnit"/> spells it.</param>
/// <param name="Samples">The derived waveform, or null when the window is decimated.</param>
/// <param name="Min">Both extremes of every column, as the waveforms own are sent.</param>
/// <param name="Max">The other one.</param>
/// <param name="Measurements">Every reading of it, measured on the derived samples at full resolution.</param>
/// <param name="Gated">The same over the cursor gate, or null when none was asked for or it named nothing.</param>
/// <param name="ClampedSamples">How many samples A / B railed on; zero for every other operation.</param>
/// <param name="ConstantA">The number operand A is instead of an input, or null; <paramref name="ConstantB"/> B's.</param>
public sealed record ScopeMathSlice(
    int Slot,
    string Operation,
    int SourceA,
    int SourceB,
    string Unit,
    float[]? Samples,
    float[]? Min,
    float[]? Max,
    ScopeSliceMeasurements Measurements,
    ScopeSliceMeasurements? Gated,
    int ClampedSamples,
    double? ConstantA = null,
    double? ConstantB = null);

/// <summary>
/// The X–Y figure as the client draws it: one channel against the other, with time thrown away.
///
/// <para><b>Pairs of samples, never columns</b> — see <see cref="ScopeXy"/>. A min/max per column
/// throws away which value of A went with which value of B, which is the whole of what this
/// picture is.</para>
/// </summary>
/// <param name="X">Channel A's samples — the horizontal axis.</param>
/// <param name="Y">Channel B's — the vertical one.</param>
/// <param name="FrameCount">How many pairs are here.</param>
/// <param name="WindowFrameCount">How many the window held; more than <paramref name="FrameCount"/> when it was truncated.</param>
/// <param name="SpanS">What the pairs drawn cover, in seconds.</param>
/// <param name="Correlation">Pearson's r over them — the stereo meter's own reading, and the one figure here that is always meaningful.</param>
/// <param name="PhaseDeg">How far B lags A, signed, or null where no single number is this figure's phase.</param>
/// <param name="AmplitudeRatio">B's AC RMS over A's.</param>
public sealed record ScopeXySlice(
    float[] X,
    float[] Y,
    int FrameCount,
    int WindowFrameCount,
    double SpanS,
    double Correlation,
    double? PhaseDeg,
    double? AmplitudeRatio);

/// <summary>
/// The eye diagram as the client draws it: the window folded on the signal’s own period, every
/// cycle over every other.
///
/// <para><b>Folds of samples, never columns</b> — see <see cref="ScopeEye"/>. A min/max per column
/// has already collapsed the folds into the band this picture exists to resolve.</para>
///
/// <para>Null when the request did not ask for one, and null when there is nothing to fold on: no
/// measured frequency, fewer than two whole periods in the window, or a period that is not a usable
/// fold. A picture folded on an invented period is a band of noise that looks exactly like a
/// jittery signal, so absent is the only honest answer.</para>
/// </summary>
/// <param name="Channel">Which input this is the eye of — the first one drawn.</param>
/// <param name="Folds">One array per cycle, all of <paramref name="FoldFrameCount"/> samples.</param>
/// <param name="FoldFrameCount">Samples in one fold, after any stride.</param>
/// <param name="FoldSeconds">What one fold covers, which is the picture’s x span.</param>
/// <param name="PeriodHz">The frequency it was folded on.</param>
/// <param name="FoldCount">How many folds are here.</param>
/// <param name="WindowFoldCount">How many whole folds the window held; more when truncated.</param>
/// <param name="MaxSpreadV">The widest the band gets anywhere across the fold, peak to peak.</param>
/// <param name="SpreadAtS">Where in the fold that worst spread sits.</param>
/// <param name="MeanSpreadV">The band’s average width over the fold.</param>
/// <param name="JitterS">The standard deviation of the folds’ own crossings, or null where too few cross.</param>
public sealed record ScopeEyeSlice(
    int Channel,
    float[][] Folds,
    int FoldFrameCount,
    double FoldSeconds,
    double PeriodHz,
    int FoldCount,
    int WindowFoldCount,
    double MaxSpreadV,
    double SpreadAtS,
    double MeanSpreadV,
    double? JitterS);


/// <summary>
/// The wire shape of a start. Mapped into <see cref="OscilloscopeRequest"/> field by field in
/// <see cref="ToMeasurement"/> rather than bound straight onto it, which is the rule a missing
/// field here has already cost this project once: an unmapped parameter is not an error, it is a
/// default, and the run then succeeds and returns a perfectly plausible measurement of settings
/// the user did not ask for.
/// </summary>
public sealed record OscilloscopeStartRequest(
    double SampleRateHz,
    double RecordSeconds,
    double PreTriggerFraction,
    string? Mode,
    string? TriggerKind,
    string? TriggerSource,
    string? TriggerSlope,
    double TriggerLevelV,
    double? TriggerHysteresisV,
    double? HoldoffSeconds,
    double? TriggerLevelLowV,
    double? PulseWidthLoSeconds,
    double? PulseWidthHiSeconds,
    double? DropoutSeconds,
    double? AutoTimeoutSeconds,
    string? Accumulation,
    int? AverageCount,
    bool? ProcessLeft,
    bool? ProcessRight,
    GeneratorChannelRequest? GeneratorLeft,
    GeneratorChannelRequest? GeneratorRight,
    bool? SnapToBin,

    /// <summary>
    /// The trigger coupling. Four fields rather than a nested object, so an absent one reads as
    /// "off" and "the default corner" by the same rule every other optional field on this record
    /// follows.
    /// </summary>
    bool? TriggerLfReject = null,
    double? TriggerLfRejectHz = null,
    bool? TriggerHfReject = null,
    double? TriggerHfRejectHz = null)
{
    public OscilloscopeRequest ToMeasurement(
        ScopeRunMode mode,
        TriggerKind triggerKind,
        TriggerSource triggerSource,
        TriggerSlope triggerSlope,
        RecordAccumulation accumulation,
        GeneratorConfig? generator,
        ChannelFilterSpec? generatorFilter) =>
        new(
            SampleRateHz,
            RecordSeconds,
            PreTriggerFraction,
            mode,
            triggerKind,
            triggerSource,
            triggerSlope,
            TriggerLevelV,
            TriggerHysteresisV ?? 0.0,
            HoldoffSeconds ?? 0.0,
            TriggerLevelLowV ?? 0.0,
            PulseWidthLoSeconds ?? 0.0,

            // Carried through as a null, not defaulted: null is the upper bound being absent, which
            // is a condition of its own ("longer than T") rather than a missing figure.
            PulseWidthHiSeconds,
            DropoutSeconds ?? 0.0,
            AutoTimeoutSeconds ?? 0.5,
            accumulation,
            AverageCount ?? 16,
            ProcessLeft ?? true,
            ProcessRight ?? true,
            generator,
            generatorFilter,
            new ScopeTriggerReject(
                TriggerLfReject ?? false,
                TriggerLfRejectHz ?? ScopeTriggerReject.DefaultLfHz,
                TriggerHfReject ?? false,
                TriggerHfRejectHz ?? ScopeTriggerReject.DefaultHfHz));
}
