using Tonebench.App.Services;
using Tonebench.App.Streaming;
using Tonebench.Device;
using Tonebench.Dsp;

namespace Tonebench.App.Endpoints;

public static class AcquisitionEndpoints
{
    /// <summary>
    /// A rate to <b>validate</b> an impulse response at, which is not the rate it will run at.
    ///
    /// <para>All this has to be is a rate the file can be read for, because what the check answers
    /// is "does this file load" — the kernel that is actually used is built at the rate in force
    /// when it runs, in <c>SpectrumPipeline</c>. A bench with nothing attached yet has no rate at
    /// all, hence the fallback.</para>
    /// </summary>
    private static double ValidationRateHz(DeviceSessionService session) =>
        session.GeneratorSampleRateHz > 0.0 ? session.GeneratorSampleRateHz : 48000.0;

    public static void MapAcquisitionEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/acquisition");

        group.MapPost("/start", async (AcquisitionStartRequest request, DeviceSessionService session, SpectrumPipeline pipeline, CancellationToken ct) =>
        {
            try
            {
                // Backs both Run and Single: SingleShot is a one-off capture mode, not a sticky
                // setting, so it is whatever this start asks for — Run always free-runs even if a
                // previous Single left the pipeline holding. Set *before* the start, because the
                // start's own flushes (Start()'s bare one, then the capture delay's) are what arm
                // the capture: they clear the held flags and the averagers, and the settle discard
                // is the last flush to land. Single used to be armed by a separate call after this
                // one that did a bare Flush(), and SampleRingBuffer.Reset(0) zeroed the settle
                // discard that had just been booked — so a Single's first record started at the
                // tone step while Run's started a capture delay later, which on a tube amp's
                // 12 Hz high-pass ringing read as a bump around 50 Hz that no averaging removed.
                pipeline.Options = OptionsForStart(pipeline.Options, request.SingleShot ?? false);

                var config = new AcquisitionConfig(request.SampleRateHz, request.ChannelCount, request.BlockFrameCount ?? 4096);
                await session.StartAcquisitionAsync(config, ct);
                return Results.Ok(session.GetStatus());
            }
            catch (InvalidOperationException ex)
            {
                return Results.Conflict(ex.Message);
            }
            catch (ArgumentOutOfRangeException ex)
            {
                return Results.BadRequest(ex.Message);
            }
        });

        group.MapPost("/stop", async (DeviceSessionService session) =>
        {
            await session.StopAcquisitionAsync();
            return Results.Ok(session.GetStatus());
        });

        // Every running measurement, cancelled and unwound, before whatever the client does next --
        // switching measurements, most of all. A sweep left running restarts the generator and the
        // stream for its next point right after a plain /stop, and collides with the measurement the
        // user has moved on to (see IMeasurementRun). The session's own acquisition is left to /stop.
        group.MapPost("/cancel-runs", async (DeviceSessionService session, IEnumerable<IMeasurementRun> runs) =>
        {
            foreach (var run in runs)
            {
                if (!ReferenceEquals(run, session) && run.Running)
                    await run.CancelAsync();
            }

            return Results.Ok(session.GetStatus());
        });

        group.MapPost("/spectrum-config", ApplySpectrumConfigAsync);

        group.MapGet("/spectrum-config", (SpectrumPipeline pipeline) => Results.Ok(pipeline.Options));

        // The weighting in effect as a curve, for the chart's "Weighting curve" overlay. Sampled here
        // rather than ported to the client: the curves and the user tables live server-side, and one
        // source of truth is the whole point of a curve drawn next to the trace it weights.
        group.MapGet("/weighting-curve", (
            SpectrumPipeline pipeline, UserWeightingSetting userWeighting, double? loHz, double? hiHz, int? points) =>
        {
            double lo = loHz ?? WeightingCurveResponse.DefaultLoHz;
            double hi = hiHz ?? WeightingCurveResponse.DefaultHiHz;
            int count = Math.Clamp(points ?? WeightingCurveResponse.DefaultPoints, 2, 4096);
            if (!(lo > 0.0) || !(hi > lo))
                return Results.BadRequest("loHz must be positive and hiHz greater than loHz.");

            return Results.Ok(WeightingCurveResponse.Sample(pipeline.Options.Weighting, userWeighting, lo, hi, count));
        });

        // Backs the "Clear" button next to Save measurement result: discards the retained (stopped)
        // spectrum so the chart goes back to "Waiting for data..." and Save measurement result has
        // nothing stale left to save. Meaningful only while stopped -- the client disables the
        // button while acquiring, same as Save measurement result itself.
        group.MapPost("/clear", (SpectrumPipeline pipeline) =>
        {
            pipeline.Flush();
            return Results.Ok();
        });

        // Which measurement the retained snapshot belongs to -- see
        // SpectrumPipeline.SwitchRetentionOwner for the whole reasoning. The client posts this on
        // every measurement switch, whatever the kinds involved, because every kind's run writes
        // that one snapshot. Not refused while a measurement runs: a switch stops everything first
        // (ProjectSessionService refuses one that cannot), and refusing it would leave the snapshot
        // pointing at a measurement that is no longer on screen, which is the fault it prevents.
        group.MapPost("/retention-owner", (SpectrumRetentionOwnerRequest request, SpectrumPipeline pipeline) =>
        {
            pipeline.SwitchRetentionOwner(string.IsNullOrWhiteSpace(request.Owner) ? null : request.Owner);
            // Whether the measurement now named has a capture here, which is what the client needs
            // to decide about a display nothing owns -- a fresh page, where the snapshot sent on
            // connect belongs to whichever measurement was open before the reload. Selecting *that*
            // one adopts it (and this says so); selecting any other must clear it, or its trace
            // sits on a screen whose Save would correctly refuse it.
            return Results.Ok(new SpectrumRetentionOwnerResponse(pipeline.LatestSnapshots().Length > 0));
        });
    }

    /// <summary>
    /// <c>POST /api/acquisition/spectrum-config</c>: the FFT screen's analysis settings, applied live.
    ///
    /// <para><b>Refused while a measurement runner runs</b> (2026-12-02), which it was not. Every
    /// runner sets the pipeline options for itself when it starts -- the analysis chain and the
    /// weighting off, its own FFT size -- and this builds its answer from <i>those</i> options and
    /// writes it back, so a write from a second window landed on the sweep: an analysis chain put back
    /// in force measured every later point through a filter, which breaks the rule that no
    /// measurement is ever filtered; an FFT size change re-snapped the generator mid-sweep; and when the
    /// run ended it restored the options it had saved, so the edit was then silently lost as well.
    /// One window cannot reach it -- every control that writes this is on the FFT screen, and a
    /// measurement switch is refused while a run goes -- which is how it went unnoticed. The FFT
    /// screen's own Run is the session's acquisition, not a runner, and is not refused.</para>
    /// </summary>
    /// <summary>
    /// How far apart the FFT screen's SINGLE takes its averages, as a fraction of a record: half a
    /// record of fresh signal between two, the textbook Welch overlap. web/src/measurements/
    /// singleCapture.ts mirrors it to say how long a SINGLE will take.
    ///
    /// <para>It was 0, so SINGLE averaged once per display tick: at 65536 points and 48 kHz a record
    /// is 1.37 s and a tick 50 ms, so eight "averages" spanned about 1.6 records of independent
    /// signal -- a noise floor barely smoother than one record's, for eight averages' worth of
    /// waiting on the counter. Every runner already paced its averages this way; the FFT screen's
    /// SINGLE was the one user of the averager that did not. It now takes
    /// <c>(1 + (N-1)/2)</c> records, 4.5 for eight.</para>
    /// </summary>
    internal const double SingleHopFraction = 0.5;

    /// <summary>
    /// The options a start runs with: SingleShot as asked, and the averaging hop that goes with it --
    /// <see cref="SingleHopFraction"/> for SINGLE, 0 for RUN, whose redraw is paced by the display
    /// tick and <c>SpectrumPipeline.DisplayHopFloor</c> instead. Set on every start, so a RUN after a
    /// SINGLE is not left pacing a free-running display by half a record.
    /// </summary>
    internal static SpectrumPipelineOptions OptionsForStart(SpectrumPipelineOptions current, bool singleShot) =>
        current with { SingleShot = singleShot, AverageHopFraction = singleShot ? SingleHopFraction : 0.0 };

    internal static async Task<IResult> ApplySpectrumConfigAsync(
        SpectrumConfigRequest request,
        SpectrumPipeline pipeline,
        DeviceSessionService session,
        MainsFrequencySetting mainsFrequency,
        IEnumerable<IMeasurementRun> runs,
        CancellationToken ct)
    {
        if (MeasurementRunGuard.AnotherRunIsActive(session, runs))
            return Results.Conflict(MeasurementRunGuard.Message);

        var current = pipeline.Options;

        int fftSize = request.FftSize ?? current.FftSize;
        if (fftSize <= 0 || (fftSize & (fftSize - 1)) != 0)
            return Results.BadRequest("FftSize must be a power of two.");
        if (fftSize < SpectrumConfigBounds.MinFftSize || fftSize > SpectrumConfigBounds.MaxFftSize)
            return Results.BadRequest($"FftSize must be between {SpectrumConfigBounds.MinFftSize} and {SpectrumConfigBounds.MaxFftSize}.");

        int averageCount = request.AverageCount ?? current.AverageCount;
        if (averageCount < 1 || averageCount > SpectrumConfigBounds.MaxAverageCount)
            return Results.BadRequest($"AverageCount must be between 1 and {SpectrumConfigBounds.MaxAverageCount}.");

        int frameRateHz = request.TargetFrameRateHz ?? current.TargetFrameRateHz;
        if (frameRateHz < 1 || frameRateHz > SpectrumConfigBounds.MaxFrameRateHz)
            return Results.BadRequest($"TargetFrameRateHz must be between 1 and {SpectrumConfigBounds.MaxFrameRateHz}.");

        int otherPeaksCount = request.OtherPeaksCount ?? current.OtherPeaksCount;
        if (otherPeaksCount < 0 || otherPeaksCount > SpectrumConfigBounds.MaxOtherPeaks)
            return Results.BadRequest($"OtherPeaksCount must be between 0 and {SpectrumConfigBounds.MaxOtherPeaks}.");

        if (!EnumParsing.TryParse<WindowType>(request.Window, current.Window, out var window, out var windowError))
            return Results.BadRequest(windowError);

        if (!EnumParsing.TryParse<AveragingMode>(request.Averaging, current.Averaging, out var averaging, out var averagingError))
            return Results.BadRequest(averagingError);

        double measurementLoHz = request.MeasurementLoFreqHz ?? current.MeasurementLoFreqHz;
        double measurementHiHz = request.MeasurementHiFreqHz ?? current.MeasurementHiFreqHz;
        if (measurementLoHz < 0.0 || measurementHiHz <= measurementLoHz)
            return Results.BadRequest("MeasurementHiFreqHz must be greater than MeasurementLoFreqHz, and neither may be negative.");

        // Null leaves the IMD spec alone (patch semantics like every other field); Enabled=false clears it.
        IntermodulationSpec? intermodulation = current.Intermodulation;
        if (request.Intermodulation is { } imd)
        {
            if (!imd.Enabled)
            {
                intermodulation = null;
            }
            else
            {
                if (!EnumParsing.TryParse<IntermodulationMethod>(imd.Method, IntermodulationMethod.Smpte, out var method, out var methodError))
                    return Results.BadRequest(methodError);
                int maxOrder = imd.MaxOrder ?? IntermodulationPresets.DefaultMaxOrder(method);
                if (maxOrder < 2 || maxOrder > 12)
                    return Results.BadRequest("Intermodulation MaxOrder must be between 2 and 12.");
                if (!(imd.ToneLowHz > 0.0) || !(imd.ToneHighHz > imd.ToneLowHz))
                    return Results.BadRequest("Intermodulation tones must satisfy 0 < ToneLowHz < ToneHighHz.");
                if (imd.MaxProductFreqHz is { } maxProduct && !(maxProduct > 0.0))
                    return Results.BadRequest("Intermodulation MaxProductFreqHz must be positive when given.");

                intermodulation = new IntermodulationSpec(imd.ToneLowHz, imd.ToneHighHz, method, maxOrder, imd.MaxProductFreqHz);
            }
        }

        if (!TryMergeWeighting(current.Weighting, request.Weighting, out var weighting, out var weightingError))
            return Results.BadRequest(weightingError);

        // The analysis chains, validated the same way the generator's are and refused with the
        // same messages -- one mapping, so a block the generator would refuse cannot be
        // accepted here. An absent `analysisFilter` leaves the chain alone, like every other
        // field on this request; an explicitly empty one clears it, which is how the editor
        // switches a chain off.
        var analysis = current.InputFilter;
        if (request.AnalysisFilter is { } requested)
        {
            if (!GeneratorEndpoints.TryMapFilter(requested.Left, "Analysis left channel", out var analysisLeft, out string analysisError)
                || !GeneratorEndpoints.TryMapFilter(requested.Right, "Analysis right channel", out var analysisRight, out analysisError))
            {
                return Results.BadRequest(analysisError);
            }

            analysis = analysisLeft is null && analysisRight is null
                ? null
                : new ChannelFilterSpec(analysisLeft, analysisRight);

            // An impulse response's path goes to its stored form and its file is read once, so
            // a chain naming a file that cannot be read is refused to the person who just chose
            // it. The rate here is only one the file has to be readable AT -- the kernel that
            // is used is built at the rate in force, in the pipeline. See Prepare.
            try
            {
                analysis = ImpulseKernelLoader.Prepare(
                    analysis, ValidationRateHz(session), session.ProjectFilePath);
            }
            catch (WaveFileException ex)
            {
                return Results.BadRequest(ex.Message);
            }
        }

        pipeline.Options = current with
        {
            Intermodulation = intermodulation,
            Weighting = weighting,
            MeasurementLoFreqHz = measurementLoHz,
            MeasurementHiFreqHz = measurementHiHz,
            FftSize = fftSize,
            Window = window,
            Averaging = averaging,
            AverageCount = averageCount,
            TargetFrameRateHz = frameRateHz,
            OtherPeaksCount = otherPeaksCount,
            ProcessLeft = request.ProcessLeft ?? current.ProcessLeft,
            ProcessRight = request.ProcessRight ?? current.ProcessRight,
            ScopeResidual = request.ScopeResidual ?? current.ScopeResidual,
            InputFilter = analysis,
            MainsExclusion = MergeMainsExclusion(current.MainsExclusion, request.ExcludeMains, mainsFrequency.Hz),
            // The Ripple tab's lines, always read on the FFT screen and always at the bench's grid.
            MainsLinesHz = mainsFrequency.Hz,
        };

        // A stopped capture's figures were computed under the options it was analysed with, so
        // without this a weighting, a bandwidth or the mains notch changed while stopped took
        // effect and showed nothing -- not the tiles, not even the qualifier naming which of
        // them applied. No-op while running, where the next tick does it anyway. Unconditional
        // rather than gated on which fields moved: every field above feeds either the analysis
        // or the frame, and a list of "the ones that matter" is a list that goes stale.
        pipeline.ReanalyseRetained();

        // Which frequency is coherent depends on the FFT size, so a size change has to re-snap
        // the generator or the tone silently drifts back off-bin.
        if (fftSize != current.FftSize)
            await session.ReapplyGeneratorAsync(ct);

        return Results.Ok(pipeline.Options);
    }


    /// <summary>
    /// Patch semantics for the weighting, like every other field of the config request: a null
    /// <paramref name="patch"/> keeps <paramref name="current"/>, and within it a null member keeps
    /// that member. Static and internal so a test can pin it without an HTTP round trip.
    /// </summary>
    internal static bool TryMergeWeighting(WeightingSpec current, WeightingConfigRequest? patch, out WeightingSpec merged, out string error)
    {
        merged = current;
        error = "";
        if (patch is null)
            return true;

        if (!EnumParsing.TryParse<WeightingStandard>(patch.Standard, current.Standard, out var standard, out error))
            return false;

        merged = new WeightingSpec(standard, patch.User1 ?? current.User1, patch.User2 ?? current.User2);
        return true;
    }

    /// <summary>
    /// Patch semantics for the mains exclusion: a null <paramref name="excludeMains"/> keeps
    /// whatever is in force, including the frequency it was in force at.
    ///
    /// <para><b>Only the switch comes from the client; the frequency is read here</b> from
    /// <paramref name="benchFrequencyHz"/>. That is the whole reason this is a merge rather than an
    /// assignment: the two halves of <see cref="MainsExclusionSpec"/> have different owners, and a
    /// request that carried a frequency would let one measurement claim a grid this bench is not
    /// on. Null (the off state) rather than <c>MainsExclusionSpec.None</c> so an unnotched session's
    /// options are identical to one built before any of this existed.</para>
    ///
    /// <para>Static and internal so a test can pin it without an HTTP round trip.</para>
    /// </summary>
    internal static MainsExclusionSpec? MergeMainsExclusion(
        MainsExclusionSpec? current, bool? excludeMains, double benchFrequencyHz) =>
        excludeMains switch
        {
            null => current,
            false => null,
            true => new MainsExclusionSpec(true, benchFrequencyHz),
        };
}

/// <summary>
/// What <c>/spectrum-config</c> accepts. The FFT sizes are every size any screen offers (the
/// simulation import's 1024 at the bottom, the FFT screen's 1 M at the top); 0 averages is an
/// averager with nothing to hold and a frame rate of 0 a worker that never ticks. The upper limits
/// on the other three are far past anything a screen sends and only keep a typed figure sane.
/// </summary>
public static class SpectrumConfigBounds
{
    public const int MinFftSize = 1024;
    public const int MaxFftSize = 1 << 20;
    public const int MaxAverageCount = 10_000;
    public const int MaxFrameRateHz = 60;
    public const int MaxOtherPeaks = 100;
}

/// <summary>
/// The measurement whose retained capture the pipeline should hold -- the client's own
/// <c>"projectId:typeId"</c> key (measurements/liveOwner.ts), or null/empty for "no measurement
/// open". Opaque to the server, which only ever compares it.
/// </summary>
public sealed record SpectrumRetentionOwnerRequest(string? Owner);

/// <param name="HasCapture">Whether the retained slot now in use holds a spectrum.</param>
public sealed record SpectrumRetentionOwnerResponse(bool HasCapture);

/// <param name="SingleShot">
/// True for the FFT screen's Single button: capture the configured averages, then hold (see
/// <see cref="SpectrumPipelineOptions.SingleShot"/>). Null or false free-runs.
/// </param>
public sealed record AcquisitionStartRequest(double SampleRateHz, int ChannelCount, int? BlockFrameCount, bool? SingleShot = null);

public sealed record SpectrumConfigRequest(
    int? FftSize, string? Window, string? Averaging, int? AverageCount, int? TargetFrameRateHz, int? OtherPeaksCount,
    bool? ProcessLeft, bool? ProcessRight,
    /// <summary>Measurement bandwidth for THD+N/SNR/noise — see <see cref="SpectrumPipelineOptions.MeasurementLoFreqHz"/>.</summary>
    double? MeasurementLoFreqHz = null, double? MeasurementHiFreqHz = null,
    /// <summary>Null leaves the current IMD spec alone; see <see cref="IntermodulationConfigRequest"/>.</summary>
    IntermodulationConfigRequest? Intermodulation = null,
    /// <summary>Null leaves the weighting alone; see <see cref="WeightingConfigRequest"/>.</summary>
    WeightingConfigRequest? Weighting = null,
    /// <summary>Send the scope tail with its fundamental removed as well — see <see cref="SpectrumPipelineOptions.ScopeResidual"/>. Null leaves it alone.</summary>
    bool? ScopeResidual = null,
    /// <summary>
    /// The analysis filter chains, applied to the capture before the FFT — see
    /// <see cref="SpectrumPipelineOptions.InputFilter"/>. Null leaves them alone; a pair whose two
    /// chains are both absent clears them, which is how the editor switches one off.
    /// </summary>
    AnalysisFilterRequest? AnalysisFilter = null,
    /// <summary>
    /// Whether to leave mains hum out of the noise figures — see
    /// <see cref="SpectrumPipelineOptions.MainsExclusion"/>. Null leaves it alone. Only the switch
    /// travels: the frequency is this bench's and the endpoint reads it from
    /// <see cref="MainsFrequencySetting"/>, so a browser cannot put one measurement on a grid the
    /// bench is not on.
    /// </summary>
    bool? ExcludeMains = null);

/// <summary>The analysis filter's two chains. Mirrors <see cref="ChannelFilterSpec"/> on the wire.</summary>
public sealed record AnalysisFilterRequest(FilterChainRequest? Left = null, FilterChainRequest? Right = null);

/// <summary>
/// The combined weighting curve, log-spaced from <see cref="DefaultLoHz"/> to <see cref="DefaultHiHz"/>
/// by default. <paramref name="Weighted"/> false means nothing is selected (or only empty user slots)
/// and the arrays are empty. A gain of minus infinity (A, C and 468 at DC) is clamped to
/// <see cref="FloorDb"/> so the document stays JSON.
/// </summary>
public sealed record WeightingCurveResponse(bool Weighted, double[] FreqHz, double[] GainDb)
{
    public const double DefaultLoHz = 5.0;
    public const double DefaultHiHz = 100_000.0;
    public const int DefaultPoints = 400;
    public const double FloorDb = -200.0;

    public static WeightingCurveResponse Sample(WeightingSpec spec, UserWeightingSetting? userWeighting, double loHz, double hiHz, int points)
    {
        var curve = SpectrumPipeline.BuildCurve(spec, userWeighting);
        if (curve is null)
            return new WeightingCurveResponse(false, [], []);

        var freqHz = new double[points];
        var gainDb = new double[points];
        double logLo = Math.Log10(loHz);
        double step = (Math.Log10(hiHz) - logLo) / (points - 1);
        for (int i = 0; i < points; i++)
        {
            freqHz[i] = Math.Pow(10.0, logLo + (i * step));
            double db = curve.GainDb(freqHz[i]);
            gainDb[i] = double.IsFinite(db) ? Math.Max(db, FloorDb) : FloorDb;
        }

        return new WeightingCurveResponse(true, freqHz, gainDb);
    }
}

/// <summary>
/// The noise weighting patch — see <see cref="SpectrumPipelineOptions.Weighting"/>. Every member is
/// optional and a null one keeps the current value: <paramref name="Standard"/> is a
/// <see cref="WeightingStandard"/> name, <paramref name="User1"/>/<paramref name="User2"/> whether
/// the user tables are in effect.
/// </summary>
public sealed record WeightingConfigRequest(string? Standard = null, bool? User1 = null, bool? User2 = null);

/// <summary>
/// The two-tone intermodulation spec the FFT screen derives from its staged stimulus — see
/// <see cref="SpectrumPipelineOptions.Intermodulation"/>. <paramref name="Enabled"/> false clears
/// the spec (the other fields are then ignored); <paramref name="Method"/> is an
/// <see cref="IntermodulationMethod"/> name, <paramref name="MaxOrder"/> defaults to the method's
/// own, and a null <paramref name="MaxProductFreqHz"/> means the measurement band's upper edge.
/// </summary>
public sealed record IntermodulationConfigRequest(
    bool Enabled, double ToneLowHz = 0.0, double ToneHighHz = 0.0, string? Method = null, int? MaxOrder = null, double? MaxProductFreqHz = null);
