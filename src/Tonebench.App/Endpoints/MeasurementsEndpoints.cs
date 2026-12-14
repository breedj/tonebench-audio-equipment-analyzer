using Tonebench.App.Services;
using System.Text.Json;
using Tonebench.App.Streaming;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

public static class MeasurementsEndpoints
{
    public static void MapMeasurementsEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/measurements");

        group.MapPost("", async (
            SaveMeasurementRequest request, MeasurementSaveService saveService, MeasurementRepository repo, SpectrumPipeline pipeline, CancellationToken ct) =>
        {
            try
            {
                long resultId = await saveService.SaveAsync(
                    request.MeasurementTypeId, request.Name, request.Notes, request.ChartAnnotations, ct);
                var detail = await BuildDetailResponseAsync(resultId, repo, pipeline, ct);
                return Results.Ok(detail);
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
        });

        // The query parameter names ARE the wire contract, and getting one wrong fails open rather
        // than loudly: minimal APIs bind by name and silently ignore a parameter they do not
        // recognise, so a misspelled filter yields an unfiltered list rather than a 400. A caller
        // that then acts on every row -- deleting them, say -- does so believing it was scoped to
        // one measurement type. So these match the names used everywhere else in the API
        // (`measurementTypeId`, as on every save request) rather than a shorter local spelling.
        group.MapGet("", async (
            long? projectId, long? measurementTypeId, DateTimeOffset? from, DateTimeOffset? to, int? skip, int? take,
            MeasurementRepository repo, CancellationToken ct) =>
        {
            var filter = new MeasurementFilter(projectId, measurementTypeId, from, to, skip ?? 0, take ?? 100);
            var items = await repo.ListResultsAsync(filter, ct);
            return Results.Ok(new MeasurementListResponse(items.Select(ToSummaryResponse).ToArray()));
        });

        group.MapGet("/{id:long}", async (long id, MeasurementRepository repo, SpectrumPipeline pipeline, CancellationToken ct) =>
        {
            var response = await BuildDetailResponseAsync(id, repo, pipeline, ct);
            return response is null ? Results.NotFound() : Results.Ok(response);
        });

        // A saved trace's columns on their own, optionally re-decimated over a zoom window. The
        // detail route above gives the same columns over the whole span, together with the metrics
        // and parameters — none of which change when the chart is zoomed, which is the whole reason
        // this is its own route: a drag asks for it repeatedly.
        //
        // Omit either bound and it is the whole span, i.e. exactly what the detail route returns.
        group.MapGet("/{id:long}/spectrum", async (
            long id, double? loHz, double? hiHz, MeasurementRepository repo, SpectrumPipeline pipeline,
            CancellationToken ct) =>
        {
            var detail = await repo.GetResultAsync(id, ct);
            if (detail is null)
                return Results.NotFound();

            // Silently the whole span rather than a 400: the window comes from a chart's axis, so a
            // degenerate one means a zoom that has not settled, and the honest answer to "show me
            // this nonsense range" is the overview the client already knows how to draw.
            SpectrumViewport? window = null;
            if (loHz is { } lo && hiHz is { } hi && double.IsFinite(lo) && double.IsFinite(hi) && hi > lo && lo >= 0.0)
                window = new SpectrumViewport(lo, hi);

            var options = pipeline.Options;
            var channels = new List<MeasurementChannelResponse>();
            foreach (int channel in detail.AvailableChannels)
            {
                var spectrum = await repo.GetSpectrumAsync(detail.CaptureId, channel, ct);
                if (spectrum is null)
                    continue;

                var columns = DecimateForDisplay(spectrum, options.DisplayLoFreqHz, options.DisplayColumns, window);
                var metrics = detail.MetricsByChannel.TryGetValue(channel, out var m) ? m : new Dictionary<string, double>();
                channels.Add(new MeasurementChannelResponse(channel, columns, metrics, spectrum.EnbwHz));
            }

            return Results.Ok(new MeasurementSpectrumResponse(channels.ToArray()));
        });

        group.MapPut("/{id:long}", async (
            long id,
            UpdateMeasurementRequest request,
            MeasurementRepository repo,
            MeasurementSaveService saveService,
            CancellationToken ct) =>
        {
            bool updated = await repo.UpdateResultAsync(id, request.Name, request.Notes, ct);
            if (!updated) return Results.NotFound();

            // Null means leave them alone (see the request record) -- so the dialog's plain
            // name/notes save, and every caller written before annotations existed, cannot wipe a
            // result's notes by omission.
            if (request.ChartAnnotations is not null)
            {
                try
                {
                    await saveService.SetResultAnnotationsAsync(id, request.ChartAnnotations, ct);
                }
                catch (KeyNotFoundException)
                {
                    return Results.NotFound();
                }
                catch (InvalidOperationException ex)
                {
                    return Results.Conflict(ex.Message);
                }
            }

            return Results.Ok();
        });

        // The annotations alone. Its own route rather than a field of the PUT above, whose Name is
        // required: the display rail writes a shown result's notes as they are edited, so routing a
        // label keystroke through that request would rewrite the result's name and notes as a side
        // effect of adding a note about it. Nothing here is optional -- an empty list clears them,
        // which is what a Remove all on a stored result means.
        group.MapPut("/{id:long}/annotations", async (
            long id,
            SetMeasurementAnnotationsRequest request,
            MeasurementSaveService saveService,
            CancellationToken ct) =>
        {
            try
            {
                await saveService.SetResultAnnotationsAsync(id, request.ChartAnnotations, ct);
            }
            catch (KeyNotFoundException)
            {
                return Results.NotFound();
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }

            return Results.Ok();
        });

        // Moves the result to the trash — see MeasurementRepository.TrashResultAsync, and
        // TrashEndpoints for what lists and restores it. Nothing is destroyed here; the permanent
        // delete is DELETE /api/trash/measurements/{id}, and the retention purge.
        group.MapDelete("/{id:long}", async (long id, MeasurementRepository repo, CancellationToken ct) =>
        {
            bool trashed = await repo.TrashResultAsync(id, ct);
            return trashed ? Results.NoContent() : Results.NotFound();
        });

        // `part` is read by exactly one kind — an impulse response, whose result holds three grids
        // that cannot share a table (see CsvExporter.ExportImpulse). Every other kind ignores it
        // rather than rejecting it: a stray query string must not turn a working download into a
        // 400, and there is nothing for it to mean there.
        // A stored oscilloscope capture, sliced exactly as the live one is -- which is the whole
        // point of it answering in the same shape. A reference trace is then not a second kind of
        // object the chart has to learn: it is a record, drawn by the code that draws the record.
        //
        // <para>The window is the caller's, so a reference is cut from the same stretch of time as
        // the live trace; the display path is not a setting any more, so both go through the same
        // one by construction -- see ScopeSignalPath. A reference read a different way would be a
        // comparison of two different things.</para>
        group.MapGet("/{id:long}/scope-record", async (
            long id,
            MeasurementRepository repo,
            double? fromS,
            double? toS,
            int? maxColumns,
            CancellationToken ct) =>
        {
            var detail = await repo.GetResultAsync(id, ct);
            if (detail is null)
                return Results.NotFound();
            if (!MeasurementSaveService.IsOscilloscopeKind(detail.Kind))
                return Results.BadRequest("That measurement is not an oscilloscope capture.");

            var pcm = await repo.GetCapturePcmAsync(detail.CaptureId, ct);
            if (pcm is null || pcm.Channels.Length == 0 || pcm.Channels[0].Length == 0)
                return Results.NoContent();

            // Read once, used four times -- and the one read is what decides where t = 0 is, so
            // the reference and the live trace cannot disagree about it.
            var facts = ReadStoredWaveformFacts(detail.ParamsJson);
            double triggerOffsetS = WaveformTriggerOffsetS(facts, pcm);
            var raw = new ScopeRecord(
                pcm.Channels,
                pcm.SampleRateHz,
                FirstIndex: 0,
                TriggerPosition: triggerOffsetS * pcm.SampleRateHz,
                Epoch: 0,
                Spliced: facts.Spliced,
                Forced: facts.Forced,
                Rolled: facts.Rolled);

            var record = ScopeSignalPath.Apply(raw);
            int columns = Math.Clamp(maxColumns ?? ScopeFrameBuilder.DefaultMaxColumns, 1, 4096);

            var channels = new List<ScopeChannelSlice>(record.ChannelCount);
            for (int ch = 0; ch < record.ChannelCount; ch++)
            {
                // The channels the stored measurement asked for, not the ones the blob holds: a
                // capture.pcm carries both inputs whatever the measurement captured, because what
                // is stored is what the analyzer saw.
                if (!facts.Captures(ch))
                    continue;

                var slice = fromS is { } from && toS is { } to
                    ? ScopeFrameBuilder.Window(record, ch, from, to, columns)
                    : ScopeFrameBuilder.Overview(record, ch, columns);

                channels.Add(new ScopeChannelSlice(
                    ch,
                    slice.X0,
                    slice.Dx,
                    slice.IsRaw,
                    slice.Samples,
                    slice.Columns?.Select(c => (float)c.Min).ToArray(),
                    slice.Columns?.Select(c => (float)c.Max).ToArray(),
                    slice.Measurements,
                    // Carried for a stored capture as for a live one, so the two responses stay
                    // one shape with one meaning; nothing places a trigger level against a
                    // reference today.
                    RemovedMeanV: OscilloscopeEndpoints.RemovedMeanOf(record, ch)));
            }

            return Results.Ok(new ScopeRecordResponse(
                record.SampleRateHz,
                record.FrameCount,
                record.TriggerOffsetS,
                record.Span.FromS,
                record.Span.ToS,
                record.Spliced,
                record.Forced,
                channels,
                Maths: null,
                Xy: null));
        });

        group.MapGet("/{id:long}/export.csv", async (
            long id, string? part, MeasurementRepository repo,
            Microsoft.Extensions.Options.IOptions<Microsoft.AspNetCore.Http.Json.JsonOptions> jsonOptions, CancellationToken ct) =>
        {
            var detail = await repo.GetResultAsync(id, ct);
            if (detail is null)
                return Results.NotFound();

            // A sweep result stores metrics only, no spectrum rows, so it exports through its own
            // renderer -- one row per frequency. Branching on the stored kind rather than on
            // "found no spectra" keeps a genuinely empty FFT result a 404 instead of a 0-row CSV.
            string csv;
            string suffix = string.Empty;
            if (ExportShapeFor(detail.Kind) == CsvExportShape.Impulse)
            {
                // Before the response branch, although an impulse result's magnitude and phase are
                // response_trace rows: its *own* grid — the impulse samples, the one full-resolution
                // thing it stores — is the default, and the response rows are one part of three.
                // Without this arm the kind matched nothing, fell through to the spectrum branch,
                // found no spectrum rows and answered 404 to a CSV button the history panel renders
                // on every row.
                if (ImpulsePart(part) is not { } resolved)
                    return Results.BadRequest(ImpulsePartMessage);

                if (resolved == ImpulseCsvPart.Curves)
                {
                    var impulseTraces = await repo.GetResponseTracesAsync(detail.ResultId, ct);
                    if (impulseTraces.Count == 0)
                        return Results.NotFound();

                    csv = CsvExporter.ExportResponse(detail, impulseTraces);
                    suffix = "-curves";
                }
                else
                {
                    var impulse = await repo.GetImpulseResultAsync(detail.ResultId, ct);

                    // A 404 rather than an empty file. Harmonic extraction is a checkbox on the
                    // measurement, so a result with no curves was asked not to have any, and an
                    // impulse result with no impulse is one no build of this app can write.
                    if (resolved == ImpulseCsvPart.Harmonics)
                    {
                        if (impulse is null || impulse.Harmonics.Count == 0)
                            return Results.NotFound();

                        csv = CsvExporter.ExportImpulseHarmonics(detail, impulse);
                        suffix = "-harmonics";
                    }
                    else
                    {
                        if (impulse is null || impulse.Impulses.Count == 0)
                            return Results.NotFound();

                        csv = CsvExporter.ExportImpulse(detail, impulse);
                    }
                }
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.Waveform)
            {
                var pcm = await repo.GetCapturePcmAsync(detail.CaptureId, ct);
                if (pcm is null || pcm.Channels.Length == 0)
                    return Results.NotFound();

                csv = CsvExporter.ExportWaveform(detail, pcm, WaveformTriggerOffsetS(ReadStoredWaveformFacts(detail.ParamsJson), pcm));
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.Impedance)
            {
                var traces = await repo.GetResponseTracesAsync(detail.ResultId, ct);
                if (traces.Count == 0)
                    return Results.NotFound();

                csv = CsvExporter.ExportImpedance(detail, traces);
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.Response)
            {
                var traces = await repo.GetResponseTracesAsync(detail.ResultId, ct);
                if (traces.Count == 0)
                    return Results.NotFound();

                csv = CsvExporter.ExportResponse(detail, traces);
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.PotTracking)
            {
                var stored = await PotTrackingEndpoints.ReadStoredAsync(detail.ResultId, repo, jsonOptions.Value.SerializerOptions, ct);
                if (stored is not { } run)
                    return Results.NotFound();

                csv = CsvExporter.ExportPotTracking(
                    detail, run.Rows,
                    new PotTrackingReference(run.Result.Reference.LeftDbv, run.Result.Reference.RightDbv),
                    run.Result.FloorMarginDb, run.Result.BinWidthDb);
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.InputNoise)
            {
                var curves = await repo.GetInputNoiseCurvesAsync(detail.ResultId, ct);
                if (curves is null)
                    return Results.NotFound();

                csv = CsvExporter.ExportInputNoise(detail, curves);
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.Cmrr)
            {
                var curves = await repo.GetCmrrCurvesAsync(detail.ResultId, ct);
                if (curves is null)
                    return Results.NotFound();

                csv = CsvExporter.ExportCmrr(detail, curves);
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.WowFlutter)
            {
                if (await WowFlutterEndpoints.LoadAsync(detail.ResultId, repo, jsonOptions.Value.SerializerOptions, ct) is not { } loaded)
                    return Results.NotFound();

                csv = CsvExporter.ExportWowFlutter(
                    detail, loaded.Pcm, loaded.Parameters?.CarrierHz ?? WowFlutterRequest.DefaultCarrierHz,
                    WowFlutterEndpoints.ChannelNames(loaded.Parameters, loaded.Pcm.Channels.Length));
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.Monitor)
            {
                var points = await repo.GetMonitorPointsAsync(detail.ResultId, ct);
                if (points.Count == 0)
                    return Results.NotFound();

                csv = CsvExporter.ExportMonitor(detail, points);
            }
            else if (ExportShapeFor(detail.Kind) == CsvExportShape.Sweep)
            {
                var points = await repo.GetSweepPointsAsync(detail.ResultId, ct);
                if (points.Count == 0)
                    return Results.NotFound();

                csv = CsvExporter.ExportSweep(detail, points);
            }
            else
            {
                var spectra = new List<StoredSpectrum>();
                foreach (int channel in detail.AvailableChannels)
                {
                    var spectrum = await repo.GetSpectrumAsync(detail.CaptureId, channel, ct);
                    if (spectrum is not null)
                        spectra.Add(spectrum);
                }

                if (spectra.Count == 0)
                    return Results.NotFound();

                csv = CsvExporter.Export(detail, spectra);
            }

            byte[] bytes = System.Text.Encoding.UTF8.GetBytes(csv);

            // The suffix is what keeps an impulse response's three parts from overwriting each other
            // in a downloads folder; it is empty for every other kind, so their file names are
            // unchanged.
            return Results.File(bytes, "text/csv", $"{SanitizeFileName(detail.Name)}{suffix}.csv");
        });
    }

    /// <summary>
    /// Which renderer a stored kind exports through, i.e. which tables its result actually wrote.
    ///
    /// <para>A kind missing an arm here does not fail — it falls to <see cref="Spectrum"/>, finds no
    /// <c>spectrum</c> rows and answers 404 to a CSV button the history panel renders on every row.
    /// That is what <c>ImpulseResponse</c> did. Hence <see cref="MeasurementsEndpoints.ExportShapeFor"/>
    /// and the coverage test over every kind constant.</para>
    /// </summary>
    internal enum CsvExportShape
    {
        /// <summary>Full-resolution <c>spectrum</c> blobs, one row per bin. Also the fallback, which is why a new kind must be added above.</summary>
        Spectrum,

        /// <summary><c>metric</c> rows per capture, one row per sweep point.</summary>
        Sweep,

        /// <summary><c>response_trace</c> rows in plain dB.</summary>
        Response,

        /// <summary>The same rows read as ohms.</summary>
        Impedance,

        /// <summary>Three grids that cannot share a table — see <see cref="ImpulseCsvPart"/>.</summary>
        Impulse,

        /// <summary>
        /// The time-domain samples of a captured waveform, out of <c>capture.pcm</c>. Its own shape
        /// because a scope result stores no spectrum and no trace rows at all — fell through to
        /// <see cref="Spectrum"/> it would find nothing and answer 404 to a CSV link the history
        /// panel renders on every row.
        /// </summary>
        Waveform,

        /// <summary>
        /// A potentiometer-tracking run's records, one row per record in time order, out of
        /// <c>capture_preview</c>. Not a curve against frequency, so neither response renderer
        /// has anything to read.
        /// </summary>
        PotTracking,

        /// <summary>A monitor run's readings, one row per reading in time order, out of <c>capture_preview</c>.</summary>
        Monitor,

        /// <summary>A wow and flutter run's deviation signal, one row per sample, re-analysed from <c>capture.pcm</c>.</summary>
        WowFlutter,

        /// <summary>One row per density column: each input's gain there and its output, input-referred and floor densities.</summary>
        InputNoise,

        /// <summary>One row per frequency: each input's differential and common-mode gains, their difference and whether it is a lower bound.</summary>
        Cmrr,
    }

    /// <summary>Which of an impulse result's three grids the caller asked for.</summary>
    internal enum ImpulseCsvPart
    {
        /// <summary>The impulse samples against time: the one full-resolution thing the result stores, and the default.</summary>
        Impulse,

        /// <summary>The gated magnitude, phase and coherence against frequency — <c>response_trace</c> rows, rendered like any other response.</summary>
        Curves,

        /// <summary>The harmonic-distortion curves against fundamental frequency, long format.</summary>
        Harmonics,
    }

    internal const string ImpulsePartMessage =
        "An impulse response exports as part=impulse (the samples, the default), "
            + "part=curves (the gated magnitude and phase) or part=harmonics.";

    /// <summary>
    /// The four things a reader of a <i>stored</i> oscilloscope capture needs out of its
    /// <c>params_json</c>: where the trigger sits, which inputs the measurement asked for, and the
    /// two facts the capture recorded about itself.
    ///
    /// <para>Read with <see cref="ReadStoredWaveformFacts"/> rather than inferred from the samples,
    /// because nothing in a waveform says any of them: a splice is two pieces of the stream side by
    /// side and looks like a waveform, a forced record looks triggered, and a
    /// <c>capture.pcm</c> carries both inputs whatever the measurement captured — what is stored is
    /// what the analyzer saw.</para>
    /// </summary>
    internal readonly record struct StoredWaveformFacts(
        double PreTriggerFraction,
        bool ProcessLeft,
        bool ProcessRight,
        bool Spliced,
        bool Forced,
        bool Rolled)
    {
        /// <summary>
        /// What a document this build cannot read is taken to mean: the trigger at the first
        /// sample, both inputs drawn, neither flag set.
        ///
        /// <para>Both inputs rather than neither, because a reference that draws a channel the
        /// measurement did not capture is a trace too many, where one that draws nothing is a
        /// history item that silently does not appear.</para>
        /// </summary>
        public static StoredWaveformFacts Unknown { get; } = new(0.0, true, true, false, false, false);

        /// <summary>
        /// Whether the stored measurement asked for this channel — the live route's
        /// <c>WasCaptured</c>, answered from a stored document instead of a live request.
        ///
        /// <para>A document that asked for <i>neither</i> input is one this build cannot make sense
        /// of, so both are drawn: those two booleans are the measurement's own and one of them is
        /// always true on a capture that happened.</para>
        /// </summary>
        public bool Captures(int channel)
        {
            if (!ProcessLeft && !ProcessRight)
                return true;
            return channel == 1 ? ProcessRight : ProcessLeft;
        }
    }

    /// <summary>
    /// Reads those four facts straight out of the stored document, field by field.
    ///
    /// <para><b>A <see cref="JsonDocument"/> and not
    /// <c>Deserialize&lt;OscilloscopeParameters&gt;</c>, and that is a correctness decision rather
    /// than a cheaper one.</b> A reader that needs four scalars should not have to bind thirty
    /// members, every one of which is a way for it to fail — and it did fail: the record carries a
    /// <c>GeneratorConfig</c>, whose <c>Kind</c>, noise <c>Shape</c> and chirp <c>Smoothing</c> are
    /// <i>enums written as strings</i> by the app's source-generated converter, which a bare
    /// <see cref="JsonSerializerDefaults.Web"/> options instance has no converter for. So every
    /// stored scope capture — the one kind that stores a generator — threw
    /// <see cref="JsonException"/> and silently fell back to the defaults: a trace drawn with its
    /// trigger at sample 0 and both channels shown, with nothing on screen or in the log saying so.
    /// Field by field, a member added later of a type these options cannot bind cannot reach
    /// these four.</para>
    ///
    /// <para>Each name is tried in camelCase and then in PascalCase, because the app writes the
    /// first and a hand-edited or older document may hold the second.</para>
    /// </summary>
    internal static StoredWaveformFacts ReadStoredWaveformFacts(string paramsJson)
    {
        try
        {
            using var document = JsonDocument.Parse(paramsJson);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
                return StoredWaveformFacts.Unknown;

            return new StoredWaveformFacts(
                StoredNumber(root, "preTriggerFraction", 0.0),
                StoredFlag(root, "processLeft", true),
                StoredFlag(root, "processRight", true),
                StoredFlag(root, "spliced", false),
                StoredFlag(root, "forced", false),
                StoredFlag(root, "rolled", false));
        }
        catch (JsonException)
        {
            return StoredWaveformFacts.Unknown;
        }
    }

    /// <summary>One stored member, by either spelling, or null where the document has neither.</summary>
    private static JsonElement? StoredMember(JsonElement root, string camelCase)
    {
        if (root.TryGetProperty(camelCase, out var found))
            return found;

        string pascalCase = char.ToUpperInvariant(camelCase[0]) + camelCase[1..];
        return root.TryGetProperty(pascalCase, out found) ? found : null;
    }

    private static double StoredNumber(JsonElement root, string name, double fallback) =>
        StoredMember(root, name) is { ValueKind: JsonValueKind.Number } member && member.TryGetDouble(out double value)
            ? value
            : fallback;

    private static bool StoredFlag(JsonElement root, string name, bool fallback) =>
        StoredMember(root, name) switch
        {
            { ValueKind: JsonValueKind.True } => true,
            { ValueKind: JsonValueKind.False } => false,
            _ => fallback,
        };

    /// <summary>
    /// Where the trigger sits in a stored waveform, in seconds from its first sample.
    ///
    /// <para>Derived from the pre-trigger <i>fraction</i> the result stored rather than kept as a
    /// time, because the fraction is what the measurement was configured with and means the same
    /// thing at any rate. Zero for a document that cannot be read — a CSV whose time column starts
    /// at zero is wrong about where t = 0 is, which is better than refusing to export at all.</para>
    /// </summary>
    internal static double WaveformTriggerOffsetS(StoredWaveformFacts facts, StoredPcm pcm) =>
        pcm.SampleRateHz > 0.0
            ? Math.Round(facts.PreTriggerFraction * pcm.Channels[0].Length) / pcm.SampleRateHz
            : 0.0;

    /// <summary>
    /// The one place a stored kind is mapped to its exporter, so the route's branches and any test
    /// of them cannot disagree about it.
    ///
    /// <para><b>The order is the rule.</b> Impulse is asked first although its magnitude and phase
    /// are <c>response_trace</c> rows, because its <i>own</i> grid is the default part. Impedance is
    /// asked before response for the same reason the other way round: it stores its curves in those
    /// same rows but in different units all the way down, so the response renderer would write
    /// ohms-in-dB into a column headed <c>_db</c> — true and useless. An output-impedance result is
    /// a Zout curve in those units plus two gain rows in plain dB, which the impedance renderer
    /// writes as <c>_db</c> columns. Crosstalk rows <i>are</i> response rows in plain dB, so the
    /// generic per-kind columns (<c>xtalk_l2r_min_db</c>, …) are exactly right for them.</para>
    /// </summary>
    internal static CsvExportShape ExportShapeFor(string kind)
    {
        if (MeasurementSaveService.IsImpulseResponseKind(kind))
            return CsvExportShape.Impulse;

        if (MeasurementSaveService.IsImpedanceKind(kind) || MeasurementSaveService.IsOutputImpedanceKind(kind))
            return CsvExportShape.Impedance;

        if (MeasurementSaveService.IsFrequencyResponseKind(kind) || MeasurementSaveService.IsCrosstalkKind(kind))
            return CsvExportShape.Response;

        if (MeasurementSaveService.IsSweepKind(kind))
            return CsvExportShape.Sweep;

        if (MeasurementSaveService.IsOscilloscopeKind(kind))
            return CsvExportShape.Waveform;

        if (MeasurementSaveService.IsPotTrackingKind(kind))
            return CsvExportShape.PotTracking;

        if (MeasurementSaveService.IsMonitorKind(kind))
            return CsvExportShape.Monitor;

        if (MeasurementSaveService.IsInputNoiseKind(kind))
            return CsvExportShape.InputNoise;

        if (MeasurementSaveService.IsCmrrKind(kind))
            return CsvExportShape.Cmrr;

        if (MeasurementSaveService.IsWowFlutterKind(kind))
            return CsvExportShape.WowFlutter;

        return CsvExportShape.Spectrum;
    }

    /// <summary>
    /// The requested part, or null when the name is not one of the three.
    ///
    /// <para>An absent or empty <c>part</c> is the default rather than an error: that is the plain
    /// link the history panel renders, and the query string only exists because one kind needs it.
    /// Case-insensitive, because this arrives typed into a URL as often as clicked.</para>
    /// </summary>
    internal static ImpulseCsvPart? ImpulsePart(string? part) => part?.ToLowerInvariant() switch
    {
        null or "" or "impulse" => ImpulseCsvPart.Impulse,
        "curves" => ImpulseCsvPart.Curves,
        "harmonics" => ImpulseCsvPart.Harmonics,
        _ => null,
    };

    private static string SanitizeFileName(string name)

    {
        var invalid = Path.GetInvalidFileNameChars();
        return string.Concat(name.Select(c => invalid.Contains(c) ? '_' : c));
    }

    /// <summary>
    /// Internal so a test can pin the mapping rather than only the record's shape: adding a field
    /// to <see cref="MeasurementDetailResponse"/> and leaving this constructor call passing none
    /// of it compiles cleanly and answers null on the wire.
    /// </summary>
    internal static async Task<MeasurementDetailResponse?> BuildDetailResponseAsync(
        long resultId, MeasurementRepository repo, SpectrumPipeline pipeline, CancellationToken ct)
    {
        var detail = await repo.GetResultAsync(resultId, ct);
        if (detail is null)
            return null;

        var options = pipeline.Options;
        var channels = new List<MeasurementChannelResponse>();
        foreach (int channel in detail.AvailableChannels)
        {
            var spectrum = await repo.GetSpectrumAsync(detail.CaptureId, channel, ct);
            if (spectrum is null)
                continue;

            var columns = DecimateForDisplay(spectrum, options.DisplayLoFreqHz, options.DisplayColumns);
            var metrics = detail.MetricsByChannel.TryGetValue(channel, out var m) ? m : new Dictionary<string, double>();
            channels.Add(new MeasurementChannelResponse(channel, columns, metrics, spectrum.EnbwHz));
        }

        return new MeasurementDetailResponse(
            detail.ResultId, detail.MeasurementTypeId, detail.ProjectName, detail.MeasurementTypeName,
            detail.Kind,
            detail.Name, detail.Notes, detail.TimestampUtc, detail.ParamsJson,
            detail.SampleRateHz, detail.FftSize, detail.Channels,
            detail.InRangeDbv, detail.OutRangeDbv, detail.GenJson, channels.ToArray(),
            detail.Source, detail.PcmSampleRateHz);
    }

    /// <summary>
    /// Server-side min/max decimation of a stored full-resolution trace, to the same column budget
    /// and low-frequency edge the live chart uses. Reusing <see cref="SpectrumDecimator"/> is what
    /// makes a stored trace's columns come out built exactly the way the pipeline's own display
    /// frames are, so the chart's existing column-handling code works unchanged on stored traces.
    ///
    /// <para><paramref name="window"/> narrows it to a zoom: the span is sliced at the window's
    /// top bin and the decimator spreads the same column budget across what is left, so a shorter
    /// span is a denser one — the identical trick <c>SpectrumPipeline.BuildSpectrumFrame</c> plays
    /// for the live chart, and the reason a saved trace can sharpen on zoom at all. Every bin is
    /// in the database (<c>SpectrumCodec</c>, 2 bytes each); it is only this step that was
    /// throwing the detail away, once, over the whole span. Null is the whole span, and must stay
    /// byte-for-byte what it always produced — the detail endpoint still calls it that way.</para>
    ///
    /// <para>Note this min/maxes dBV where the pipeline min/maxes power and converts afterwards.
    /// Equivalent, because the conversion is monotone; worth knowing before anyone "aligns" them.
    /// <b>The per-column mean is exactly where that equivalence stops</b>, which is why it is
    /// computed on a linear copy below rather than from the dBV the min and max come from: the mean
    /// of a column's decibels is not the decibels of its mean power, and the figure a reader wants
    /// is the latter. That copy is one <c>Math.Pow</c> per bin, on a path that already reads a blob
    /// out of SQLite and decodes it — not the per-tick path, where the pipeline has the linear
    /// power in hand anyway.</para>
    /// </summary>
    internal static MeasurementColumnResponse[] DecimateForDisplay(
        StoredSpectrum spectrum, double displayLoFreqHz, int displayColumns, SpectrumViewport? window = null)
    {
        int specLen = spectrum.Dbv.Length;
        if (specLen < 3)
            return [];

        int overviewLoBin = Math.Clamp((int)Math.Round(displayLoFreqHz / spectrum.BinSizeHz), 1, specLen - 2);

        int loBin = overviewLoBin;
        int hiBin = specLen - 1;
        if (window is not null)
        {
            loBin = Math.Clamp((int)Math.Floor(window.LoFreqHz / spectrum.BinSizeHz), overviewLoBin, specLen - 2);
            hiBin = Math.Clamp((int)Math.Ceiling(window.HiFreqHz / spectrum.BinSizeHz), loBin + 1, specLen - 1);
        }

        // Never more columns than there are bins to put in them — past that point extra columns
        // repeat single bins. This is also the floor a tight zoom reaches: one bin per column, no
        // min/max band left, the raw FFT.
        int columnCount = Math.Clamp(hiBin - loBin + 1, 1, displayColumns);

        var columns = new MinMax[columnCount];
        var centerBins = new double[columnCount];
        SpectrumDecimator.DecimateLogWithCenters(spectrum.Dbv.AsSpan(0, hiBin + 1), columns, centerBins, loBin);

        // The mean, from a linear copy -- see the remarks. The min/max above stay on the dBV they
        // have always been taken from, so a stored trace's existing two values are unchanged to the
        // last bit by this addition.
        var linear = new double[hiBin + 1];
        for (int k = 0; k <= hiBin; k++)
            linear[k] = Math.Pow(10.0, spectrum.Dbv[k] / 10.0);

        var meanColumns = new MinMax[columnCount];
        var meanCenters = new double[columnCount];
        var means = new double[columnCount];
        SpectrumDecimator.DecimateLogWithCenters(linear, meanColumns, meanCenters, loBin, means);

        var result = new MeasurementColumnResponse[columnCount];
        for (int i = 0; i < columnCount; i++)
        {
            result[i] = new MeasurementColumnResponse(
                (float)(centerBins[i] * spectrum.BinSizeHz),
                (float)columns[i].Min,
                (float)columns[i].Max,
                (float)(10.0 * Math.Log10(Math.Max(means[i], double.Epsilon))));
        }

        return result;
    }

    /// <summary>
    /// The history list's row, field by field -- which is exactly how a field gets lost: one
    /// threaded through the repository and left out here is a silent default rather than an error.
    /// <c>Suspect</c> was, for a day, so the suspect chip it was added for could never light.
    /// <c>MeasurementSummaryResponseTests</c> compares the two records by name.
    /// </summary>
    internal static MeasurementSummaryResponse ToSummaryResponse(MeasurementSummary summary) => new(
        summary.ResultId, summary.ProjectName, summary.MeasurementTypeName, summary.Name, summary.Notes,
        summary.TimestampUtc, summary.SampleRateHz, summary.FftSize, summary.Channels, summary.ChannelHeadlines,
        summary.Source, summary.AnnotationCount, summary.Suspect);
}

/// <param name="ChartAnnotations">
/// The notes on the chart at the moment of the save, which the result keeps as its own copy.
/// <b>Null means none were sent</b>, in which case the result takes whatever its measurement
/// type has stored -- see <c>MeasurementSaveService.SaveAsync</c> for why this one
/// client-staged field travels with the save rather than only being read back from the type.
/// </param>
public sealed record SaveMeasurementRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    IReadOnlyList<JsonElement>? ChartAnnotations = null);

/// <param name="ChartAnnotations">
/// This result's own annotations. <b>Null means do not touch them</b> and an <b>empty list
/// means cleared</b>: the Edit measurement dialog saves a name and notes for every kind, and a
/// request that simply does not carry this field must not wipe what a result was saved with.
/// Accepted on every kind -- a stored result of any kind can be given its own notes after the
/// fact, which is the one way to reach them once it is saved.
/// </param>
public sealed record UpdateMeasurementRequest(
    string Name,
    string? Notes,
    IReadOnlyList<JsonElement>? ChartAnnotations = null);

/// <param name="ChartAnnotations">
/// What this result's annotations become. <b>Not optional and not nullable</b>, unlike
/// <see cref="UpdateMeasurementRequest.ChartAnnotations"/>: this route exists only to set them, so
/// an empty list is the honest way to say "none" and there is no second field for an absent one to
/// leave alone.
/// </param>
public sealed record SetMeasurementAnnotationsRequest(IReadOnlyList<JsonElement> ChartAnnotations);

public sealed record MeasurementListResponse(MeasurementSummaryResponse[] Items);

public sealed record MeasurementSummaryResponse(
    long ResultId, string ProjectName, string MeasurementTypeName, string Name, string? Notes,
    DateTimeOffset TimestampUtc, double SampleRateHz, int FftSize, int Channels,
    IReadOnlyDictionary<int, ChannelHeadline> ChannelHeadlines,
    /// <summary>
    /// <c>measurement_result.source</c>: null for a measured run, <c>'simulation'</c> for an
    /// imported one. <b>On the response record and not only on the domain record</b> -- threading
    /// a field through the repository and forgetting the endpoint's own DTO is a silent default
    /// rather than an error, and it showed up as every imported simulation rendering in the
    /// history list as though it had been measured.
    /// </summary>
    string? Source = null,
    /// <summary>
    /// How many annotations this result carries — see
    /// <see cref="Tonebench.Data.MeasurementSummary.AnnotationCount"/>. On the summary so the
    /// history list can dim the rows with nothing to show without a fetch per row, and
    /// <b>on this DTO as well as the domain record</b> for the reason <see cref="Source"/> gives.
    /// </summary>
    long AnnotationCount = 0,
    /// <summary>
    /// The result's <c>SweepSuspect</c> bits -- see <see cref="Tonebench.Data.MeasurementSummary.Suspect"/>.
    /// On this DTO for the reason <see cref="Source"/> gives, and that reason is not hypothetical:
    /// it was left off for a day and the history list's suspect chip never lit.
    /// </summary>
    int Suspect = 0);

public sealed record MeasurementDetailResponse(
    long ResultId, long MeasurementTypeId, string ProjectName, string MeasurementTypeName,
    /// <summary>The owning type's kind. A 'ThdVsFrequency' result has no ChannelsData -- its points come from /sweep-points instead.</summary>
    string Kind,
    string Name, string? Notes, DateTimeOffset TimestampUtc, string ParamsJson,
    double SampleRateHz, int FftSize, int Channels,
    double? InRangeDbv, double? OutRangeDbv, string? GenJson,
    MeasurementChannelResponse[] ChannelsData,
    /// <summary>See <see cref="MeasurementSummaryResponse.Source"/>.</summary>
    string? Source = null,
    /// <summary>
    /// The rate of this capture's stored samples, when it has any. Non-null is what says the result
    /// can be re-analysed at a different window or FFT size without the source file.
    /// </summary>
    double? PcmSampleRateHz = null);

/// <param name="EnbwHz">The stored window's equivalent noise bandwidth at the capture's sample rate and FFT size — what converts the columns' dBV to dBV/√Hz on the client, per result, since an overlay's window need not match the live one's.</param>
public sealed record MeasurementChannelResponse(int Channel, MeasurementColumnResponse[] Columns, IReadOnlyDictionary<string, double> Metrics, double EnbwHz = 0.0);

/// <summary>
/// A saved measurement's decimated columns on their own, for a chart that has been zoomed. A
/// wrapper rather than a bare array so one AppJsonContext entry covers it — a collection return
/// type needs its own registration there, and a missing one fails only in the trimmed publish.
/// </summary>
public sealed record MeasurementSpectrumResponse(MeasurementChannelResponse[] ChannelsData);

/// <param name="MeanDbv">
/// The column's bins averaged in power and converted back — the level a noise floor in this column
/// really sits at, where <paramref name="MaxDbv"/> (what the solid line is drawn from) sits above
/// it. Present on every column; a client that does not draw the mean simply ignores it.
/// </param>
public sealed record MeasurementColumnResponse(float FreqHz, float MinDbv, float MaxDbv, float MeanDbv = 0.0f);
