using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// What a potentiometer-tracking run measures its attenuation down from.
/// </summary>
public enum PotTrackingReferenceMode
{
    /// <summary>
    /// Both channels' levels when the run starts, with the pot at full volume: whatever the
    /// amplifier and the analyzer contribute to a left/right difference is in that reading and drops
    /// out of every point after it. The default.
    /// </summary>
    AtStart = 0,

    /// <summary>
    /// A reference captured earlier — normally with the pot bypassed — and stored with the
    /// measurement as each channel's gain re the generator, so a level change since does not
    /// invalidate it. A run can then start with the pot anywhere.
    /// </summary>
    Stored = 1,

    /// <summary>No reference: both channels against the generator's own level, mismatch and all.</summary>
    None = 2,
}

/// <summary>
/// A reference kept with the measurement: each channel's level re the generator level, dB. The
/// signal path's own gain, so it holds at any generator level.
/// </summary>
public sealed record PotTrackingStoredReference(double LeftGainDb, double RightGainDb);

/// <summary>
/// A potentiometer-tracking run: one tone on both outputs, both inputs read at the tone's own bin
/// record after record while the pot is turned by hand, and every record read as left minus right
/// against attenuation — see <see cref="PotTrackingRunner"/>.
///
/// <para>No level mode, no averaging and no sweep grid, on purpose: the pot is the sweep and a hand
/// turns it, so each record is one point and an averaged one would be smeared across positions.</para>
/// </summary>
public sealed record PotTrackingRequest(
    double FrequencyHz,
    double LevelValue,
    ThdSweepLevelUnit LevelUnit,
    int FftSize,
    double SampleRateHz,
    PotTrackingReferenceMode ReferenceMode,
    PotTrackingStoredReference? StoredReference,
    double FloorMarginDb,
    double BinWidthDb,
    double ToleranceDb,
    double ToleranceDownToDb)
{
    public const double DefaultFrequencyHz = 1000.0;

    /// <summary>−20 dBV: a line level with 38 dB of room to the QA403's widest output range, and the tone a volume control is normally judged at.</summary>
    public const double DefaultLevelDbv = -20.0;

    /// <summary>8192 points at 48 kHz: a record every 0.17 s, about five points a second while the pot turns.</summary>
    public const int DefaultFftSize = 8192;

    public const double DefaultSampleRateHz = 48_000.0;

    public const int MinFftSize = 2048;

    public const int MaxFftSize = 65536;

    public const double MinFrequencyHz = 20.0;

    public const double MaxFrequencyHz = 20_000.0;

    /// <summary>The quietest generator level a run accepts. Every dB below this is a dB of tracking depth lost to the floor.</summary>
    public const double MinLevelDbv = -60.0;

    /// <summary>The tolerance a run is judged against by default, ±dB, and how far down it applies.</summary>
    public const double DefaultToleranceDb = 1.0;

    public const double DefaultToleranceDownToDb = -60.0;

    public const double MinFloorMarginDb = 6.0;

    public const double MaxFloorMarginDb = 60.0;

    public const double MinBinWidthDb = 0.1;

    public const double MaxBinWidthDb = 5.0;

    /// <summary>How many records the reference averages: four, so its own noise is half a single record's and it is still taken in well under a second.</summary>
    public const int ReferenceAverages = 4;

    /// <summary>
    /// How many points a run keeps before it ends itself: an hour of turning at the default speed,
    /// and a bound on what a run left going overnight holds and saves.
    /// </summary>
    public const int MaxPoints = 20_000;

    /// <summary>The rates this run may choose among — stamped by the runner, see <see cref="CrosstalkRequest.AvailableSampleRatesHz"/>.</summary>
    public IReadOnlyList<double>? AvailableSampleRatesHz { get; init; }

    /// <summary>The bench's generator ceiling in dBV, stamped by the runner — see <see cref="GeneratorCeiling"/>.</summary>
    public double? MaxGeneratorDbv { get; init; }

    /// <summary>The generator level in dBV. Volts and dBV only; a power has no load to be one into here.</summary>
    public double LevelDbv => LevelUnit.ToDbv(LevelValue, 8.0);

    /// <summary>
    /// This request at a rate the bench has, keeping the bin width — see
    /// <see cref="SweepResolution.FixedAnalysisFor"/>. Called by the runner once the ladder is stamped.
    /// </summary>
    public PotTrackingRequest ResolveFixedAnalysis()
    {
        var (rateHz, fftSize) = SweepResolution.FixedAnalysisFor(SampleRateHz, FftSize, AvailableSampleRatesHz);
        return rateHz == SampleRateHz && fftSize == FftSize ? this : this with { SampleRateHz = rateHz, FftSize = fftSize };
    }

    public double EffectiveSampleRateHz => SampleRateHz;

    /// <summary>The tone as played and read: snapped onto a bin, so its level is the whole of one bin.</summary>
    public CoherentTone Tone => CoherentFrequency.Nearest(FrequencyHz, SampleRateHz, FftSize);

    /// <exception cref="ArgumentOutOfRangeException">Something about the request cannot be measured.</exception>
    public void Validate()
    {
        if (!double.IsFinite(FrequencyHz) || FrequencyHz < MinFrequencyHz || FrequencyHz > MaxFrequencyHz)
            throw new ArgumentOutOfRangeException(nameof(FrequencyHz), FrequencyHz, $"The tone must be between {MinFrequencyHz:0} Hz and {MaxFrequencyHz / 1000.0:0} kHz.");

        if (!double.IsFinite(SampleRateHz) || SampleRateHz <= 0.0)
            throw new ArgumentOutOfRangeException(nameof(SampleRateHz), SampleRateHz, "The sample rate must be positive.");

        if (FrequencyHz > 0.45 * SampleRateHz)
            throw new ArgumentOutOfRangeException(nameof(FrequencyHz), FrequencyHz, $"A {FrequencyHz:0} Hz tone is too close to the Nyquist frequency of {SampleRateHz / 2.0:0} Hz.");

        if (FftSize < MinFftSize || FftSize > MaxFftSize || (FftSize & (FftSize - 1)) != 0)
            throw new ArgumentOutOfRangeException(nameof(FftSize), FftSize, $"The record length must be a power of two between {MinFftSize} and {MaxFftSize} points.");

        if (Tone.Bin < SteppedResponseRequest.MinFundamentalBins)
            throw new ArgumentOutOfRangeException(nameof(FrequencyHz), FrequencyHz, $"A {FrequencyHz:0} Hz tone is too low to read at {FftSize} points; use a longer record or a higher tone.");

        if (LevelUnit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(LevelUnit), LevelUnit, "The level is a generator voltage: dBV, V or mV.");

        if (!double.IsFinite(LevelDbv) || LevelDbv < MinLevelDbv)
            throw new ArgumentOutOfRangeException(nameof(LevelValue), LevelValue, $"The generator level must be at least {MinLevelDbv:0} dBV.");

        GeneratorCeiling.Require(LevelDbv, MaxGeneratorDbv, nameof(LevelValue), "The generator level");

        if (!double.IsFinite(FloorMarginDb) || FloorMarginDb < MinFloorMarginDb || FloorMarginDb > MaxFloorMarginDb)
            throw new ArgumentOutOfRangeException(nameof(FloorMarginDb), FloorMarginDb, $"The floor margin must be between {MinFloorMarginDb:0} and {MaxFloorMarginDb:0} dB.");

        if (!double.IsFinite(BinWidthDb) || BinWidthDb < MinBinWidthDb || BinWidthDb > MaxBinWidthDb)
            throw new ArgumentOutOfRangeException(nameof(BinWidthDb), BinWidthDb, $"The bin width must be between {MinBinWidthDb:0.0} and {MaxBinWidthDb:0} dB.");

        if (!double.IsFinite(ToleranceDb) || ToleranceDb <= 0.0 || ToleranceDb > 20.0)
            throw new ArgumentOutOfRangeException(nameof(ToleranceDb), ToleranceDb, "The tolerance must be more than 0 and at most 20 dB.");

        if (!double.IsFinite(ToleranceDownToDb) || ToleranceDownToDb >= 0.0 || ToleranceDownToDb < -120.0)
            throw new ArgumentOutOfRangeException(nameof(ToleranceDownToDb), ToleranceDownToDb, "The tolerance applies down to an attenuation between −120 and 0 dB.");

        if (ReferenceMode == PotTrackingReferenceMode.Stored
            && (StoredReference is null || !double.IsFinite(StoredReference.LeftGainDb) || !double.IsFinite(StoredReference.RightGainDb)))
        {
            throw new ArgumentOutOfRangeException(
                nameof(StoredReference), StoredReference,
                "Reference mode Stored needs a stored reference: press Capture reference first, with the pot bypassed or at full volume.");
        }
    }
}

/// <summary>What <c>POST /api/pot-tracking/start</c> answers with.</summary>
public sealed record PotTrackingStarted(double FrequencyHz, double SampleRateHz, int FftSize, double RecordSeconds);

/// <summary>
/// The reference a run is reading against, both ways it can be said: the levels it divides by, and
/// each channel's gain re the generator, which is what the panel stores.
/// </summary>
public sealed record PotTrackingReferenceReading(
    PotTrackingReferenceMode Mode, double LeftDbv, double RightDbv, double LeftGainDb, double RightGainDb);

/// <summary>The newest record, as the live readout shows it. Null attenuations where a channel read nothing.</summary>
public sealed record PotTrackingLiveReading(
    double ElapsedSeconds,
    double LeftDbv,
    double RightDbv,
    double? LeftAttenuationDb,
    double? RightAttenuationDb,
    double? AttenuationDb,
    double? ErrorDb,
    bool Valid);

/// <summary>
/// The potentiometer-tracking runner's state. <b>Absent is null, never NaN</b>: a NaN on a status
/// record truncates the whole HTTP response part way through writing it.
/// </summary>
public sealed record PotTrackingStatus(
    bool Running,
    FrequencyResponsePhase Phase,
    string? Error,
    string? Warning,
    double FrequencyHz,
    double SampleRateHz,
    int FftSize,
    double GeneratorAmpDbv,
    double? InputRangeDbv,
    PotTrackingReferenceMode ReferenceMode,
    PotTrackingReferenceReading? Reference,
    PotTrackingLiveReading? Live,
    IReadOnlyList<PotTrackingBin> Bins,
    double? DeepestValidDb,
    int PointCount,
    int ValidCount,
    int InvalidCount,
    int DiscardedRecords,
    double BinWidthDb);

/// <summary>What <c>GET /api/pot-tracking/poll</c> answers with: the change stamp to send next time, and the status as of it.</summary>
public sealed record PotTrackingPollResponse(long Stamp, PotTrackingStatus Status);

/// <summary>
/// A stored potentiometer-tracking result read back: its records binned again with the reference,
/// margin and bin width it was measured with. The curve is never stored, only the records.
/// </summary>
public sealed record PotTrackingStoredResult(
    PotTrackingReferenceReading Reference,
    double FloorMarginDb,
    double BinWidthDb,
    double ToleranceDb,
    double ToleranceDownToDb,
    IReadOnlyList<PotTrackingBin> Bins,
    double? DeepestValidDb,
    int PointCount,
    int ValidCount,
    int InvalidCount);

/// <summary>Reading a stored result's parameters and records back into what the screen and the CSV show.</summary>
public static class PotTrackingResults
{
    /// <summary>
    /// The reference a stored result's attenuations are measured from, or null for parameters that
    /// do not carry one -- which no build that saved this kind writes, and which is refused rather
    /// than read against a guess.
    /// </summary>
    public static PotTrackingReferenceReading? ReferenceOf(Tonebench.Data.PotTrackingParameters parameters)
    {
        if (parameters.ReferenceLeftDbv is not { } left || parameters.ReferenceRightDbv is not { } right)
            return null;

        var mode = Enum.TryParse<PotTrackingReferenceMode>(parameters.ReferenceMode, ignoreCase: true, out var parsed)
            ? parsed
            : PotTrackingReferenceMode.AtStart;
        return new PotTrackingReferenceReading(
            mode, left, right, parameters.ReferenceLeftGainDb ?? 0.0, parameters.ReferenceRightGainDb ?? 0.0);
    }

    public static PotTrackingReading Read(Tonebench.Data.PotTrackingSampleRow row, PotTrackingReferenceReading reference, double floorMarginDb) =>
        PotTracking.Read(
            new PotTrackingPoint(row.LeftDbv, row.RightDbv, row.LeftFloorDbv, row.RightFloorDbv),
            new PotTrackingReference(reference.LeftDbv, reference.RightDbv),
            floorMarginDb);

    /// <summary>The stored result as the screen draws it, or null when its parameters carry no reference.</summary>
    public static PotTrackingStoredResult? From(Tonebench.Data.PotTrackingParameters parameters, IReadOnlyList<Tonebench.Data.PotTrackingSampleRow> rows)
    {
        if (ReferenceOf(parameters) is not { } reference)
            return null;

        var curve = PotTracking.Bin(rows.Select(r => Read(r, reference, parameters.FloorMarginDb)), parameters.BinWidthDb);
        return new PotTrackingStoredResult(
            reference, parameters.FloorMarginDb, parameters.BinWidthDb, parameters.ToleranceDb, parameters.ToleranceDownToDb,
            curve.Bins, curve.DeepestValidDb, rows.Count, curve.ValidCount, curve.InvalidCount);
    }
}
