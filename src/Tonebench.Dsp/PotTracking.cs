namespace Tonebench.Dsp;

/// <summary>
/// One record of a potentiometer-tracking run: both channels' level at the tone's own bin, and the
/// floor each level has to clear to mean anything. dBV throughout, the level the tone bin reads.
/// </summary>
/// <param name="LeftDbv">The left input's level at the tone bin.</param>
/// <param name="RightDbv">The right input's level at the tone bin.</param>
/// <param name="LeftFloorDbv">What the left input reads at that bin with no tone in it — the larger of the bins beside the tone and the bin itself with the generator off.</param>
/// <param name="RightFloorDbv">The same for the right input.</param>
public readonly record struct PotTrackingPoint(double LeftDbv, double RightDbv, double LeftFloorDbv, double RightFloorDbv);

/// <summary>
/// What each channel reads at 0 dB — full volume, or the pot bypassed, or the generator level when
/// a run takes no reference at all. Attenuation is measured down from these two, so whatever the
/// amplifier and the analyzer contribute to a left/right difference is the same at every position
/// and drops out of the tracking error.
/// </summary>
public readonly record struct PotTrackingReference(double LeftDbv, double RightDbv);

/// <summary>
/// One record read against the reference.
/// </summary>
/// <param name="LeftAttenuationDb">How far the left channel is below its reference, dB (normally negative).</param>
/// <param name="RightAttenuationDb">The same for the right channel.</param>
/// <param name="AttenuationDb">The pot's position as this measurement knows it: the mean of the two. The x axis.</param>
/// <param name="ErrorDb">Left minus right: positive where the left channel is the louder. The y axis.</param>
/// <param name="Valid">Whether both channels cleared their floor by the margin. An invalid reading is kept, and drawn nowhere.</param>
public readonly record struct PotTrackingReading(
    double LeftAttenuationDb, double RightAttenuationDb, double AttenuationDb, double ErrorDb, bool Valid);

/// <summary>
/// The valid readings that landed within half a bin of <see cref="AttenuationDb"/>: their mean error
/// is the curve, their least and greatest the band drawn round it.
/// </summary>
public sealed record PotTrackingBin(double AttenuationDb, double MeanErrorDb, double MinErrorDb, double MaxErrorDb, int Count);

/// <summary>
/// A whole run's readings binned along the attenuation axis.
/// </summary>
/// <param name="Bins">One per bin that holds a valid reading, from 0 dB downwards.</param>
/// <param name="DeepestValidDb">The deepest attenuation any valid reading reached — where the trace stops. Null when nothing was valid.</param>
/// <param name="ValidCount">Readings on the curve.</param>
/// <param name="InvalidCount">Readings under the floor margin, kept out of it.</param>
public sealed record PotTrackingCurve(
    IReadOnlyList<PotTrackingBin> Bins, double? DeepestValidDb, int ValidCount, int InvalidCount);

/// <summary>
/// The potentiometer-tracking measurement's arithmetic: a record's two levels read against the
/// reference, and a run's readings binned into a curve.
///
/// <para><b>The x axis is the mean of the two attenuations, not either one.</b> There is no shaft
/// sensor, so the pot's position is known only by what it does to the signal; taking one channel as
/// the axis would bend the curve by that channel's own share of the error, and the mean splits it
/// evenly. The error is then left minus right, which is the figure a pot's datasheet quotes as gang
/// error.</para>
///
/// <para><b>A reading is valid only when both channels clear their floor by the margin.</b> Near the
/// floor a level reads the tone plus whatever else is in its bin, and the difference of two such
/// levels is noise that looks like tracking error — the one wrong answer this measurement has to
/// refuse. At a 30 dB margin a bin's noise moves a level by about 0.2 dB rms, a fifth of the usual
/// ±1 dB tolerance; at 20 dB it would be 0.6. An invalid reading is not thrown away — the CSV holds
/// every record — but it is never binned.</para>
///
/// <para><b>Binned rather than joined in time order</b>, because the pot is turned by hand and turned
/// more than once: a second stroke over the same range refines the curve instead of drawing a
/// second line over it, and the band round each bin shows how far the strokes disagreed, which is
/// the backlash and the wiper noise a time-ordered trace would scribble.</para>
/// </summary>
public static class PotTracking
{
    /// <summary>The default bin width along the attenuation axis, dB.</summary>
    public const double DefaultBinWidthDb = 0.5;

    /// <summary>How far above its floor each channel must be for a reading to count, dB.</summary>
    public const double DefaultFloorMarginDb = 30.0;

    /// <summary>
    /// One record read against <paramref name="reference"/>. A level that is not a number — the tone
    /// bin of a channel that delivered nothing — is never valid; a floor of minus infinity, which is
    /// digital silence beside the tone, is cleared by any finite level.
    /// </summary>
    public static PotTrackingReading Read(PotTrackingPoint point, PotTrackingReference reference, double floorMarginDb = DefaultFloorMarginDb)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(floorMarginDb);

        double left = point.LeftDbv - reference.LeftDbv;
        double right = point.RightDbv - reference.RightDbv;

        bool valid = Clears(point.LeftDbv, point.LeftFloorDbv, floorMarginDb)
            && Clears(point.RightDbv, point.RightFloorDbv, floorMarginDb)
            && double.IsFinite(reference.LeftDbv)
            && double.IsFinite(reference.RightDbv);

        return new PotTrackingReading(left, right, (left + right) / 2.0, left - right, valid);
    }

    private static bool Clears(double levelDbv, double floorDbv, double marginDb) =>
        double.IsFinite(levelDbv) && !double.IsNaN(floorDbv) && levelDbv >= floorDbv + marginDb;

    /// <summary>
    /// The centre of the bin an attenuation falls in: the nearest multiple of
    /// <paramref name="binWidthDb"/>, so 0 dB is always a bin centre and a run's first readings at
    /// full volume land on it whichever side of zero their noise puts them.
    /// </summary>
    public static double BinCentreDb(double attenuationDb, double binWidthDb = DefaultBinWidthDb)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(binWidthDb);

        // +0.0 turns the -0 that rounding a small negative gives back into the 0 a reader expects.
        return (Math.Round(attenuationDb / binWidthDb, MidpointRounding.AwayFromZero) * binWidthDb) + 0.0;
    }

    /// <summary>
    /// The curve: the valid readings grouped by <see cref="BinCentreDb"/>, from 0 dB downwards.
    /// </summary>
    public static PotTrackingCurve Bin(IEnumerable<PotTrackingReading> readings, double binWidthDb = DefaultBinWidthDb)
    {
        ArgumentNullException.ThrowIfNull(readings);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(binWidthDb);

        var bins = new Dictionary<long, Accumulator>();
        int valid = 0, invalid = 0;
        double? deepest = null;

        foreach (var reading in readings)
        {
            if (!reading.Valid || !double.IsFinite(reading.AttenuationDb) || !double.IsFinite(reading.ErrorDb))
            {
                invalid++;
                continue;
            }

            valid++;
            if (deepest is null || reading.AttenuationDb < deepest)
                deepest = reading.AttenuationDb;

            long key = (long)Math.Round(reading.AttenuationDb / binWidthDb, MidpointRounding.AwayFromZero);
            if (!bins.TryGetValue(key, out var bin))
                bins[key] = bin = new Accumulator();

            bin.Add(reading.ErrorDb);
        }

        var ordered = bins
            .OrderByDescending(pair => pair.Key)
            .Select(pair => new PotTrackingBin(
                (pair.Key * binWidthDb) + 0.0,
                pair.Value.Sum / pair.Value.Count,
                pair.Value.Min,
                pair.Value.Max,
                pair.Value.Count))
            .ToList();

        return new PotTrackingCurve(ordered, deepest, valid, invalid);
    }

    private sealed class Accumulator
    {
        public double Sum;
        public double Min = double.PositiveInfinity;
        public double Max = double.NegativeInfinity;
        public int Count;

        public void Add(double errorDb)
        {
            Sum += errorDb;
            Min = Math.Min(Min, errorDb);
            Max = Math.Max(Max, errorDb);
            Count++;
        }
    }
}
