namespace Tonebench.Device.Simulation;

/// <summary>
/// The simulator's stereo volume control, selected with <see cref="SimulatedDutModel.StereoPotentiometer"/>:
/// a dual-gang pot that turns <b>itself</b> down and back up on a fixed schedule, with a known
/// tracking error between its two gangs. What the potentiometer-tracking measurement measures
/// against <c>--simulate</c>.
///
/// <para><b>A function of time, not of anything the user does.</b> The real measurement is made
/// while a hand turns the shaft, and the simulator has no hand; a schedule is the next best thing
/// and has the advantage that every point of it is known. The time is the stream's own — frames
/// since the acquisition started, over the rate — so every acquisition starts at full volume with
/// <see cref="HoldTopSeconds"/> in hand for the reference a run takes there.</para>
///
/// <para><b>Both channels</b>, unlike every DUT model, which sits on one input so that a ratio of
/// the two can divide it back out. Here the ratio of the two <i>is</i> the measurement: the left
/// gang follows the schedule, the right one follows it with <see cref="MismatchDb"/> on top
/// everywhere and <see cref="TrackingErrorDb"/> taken off. So a run referenced at full volume reads
/// exactly <see cref="TrackingErrorDb"/> as left minus right, and a run with no reference reads that
/// less the mismatch — which is the case a reference exists to remove.</para>
///
/// <para><b>Not unity gain, by definition</b> — a volume control's whole job is to attenuate — and so
/// a second exception to the DUT rule beside the impedance fixtures, and safe for the same reason:
/// it only ever attenuates, so it cannot clip the input. A gain of exactly zero is never reached;
/// the end stop is <see cref="EndStopDb"/>, below which the simulator's own noise floor is what a
/// measurement reads.</para>
///
/// <para>Immutable and stateless, so it lives on the <see cref="SimulatedSignalProfile"/> and a test
/// can run a faster schedule than the default's 56 s without waiting for one.</para>
/// </summary>
public sealed record SimulatedPotentiometer
{
    /// <summary>The schedule the status bar's model selects.</summary>
    public static SimulatedPotentiometer Default { get; } = new();

    /// <summary>
    /// How long the pot rests at full volume at the start of every cycle — and so at the start of
    /// every acquisition, which is where a run measures its reference.
    /// </summary>
    public double HoldTopSeconds { get; init; } = 6.0;

    /// <summary>How fast the shaft turns, in dB of the left gang's attenuation per second, both ways.</summary>
    public double RateDbPerSecond { get; init; } = 4.0;

    /// <summary>
    /// The left gang's attenuation at the bottom of its travel, dB (negative). Deeper than the
    /// simulator's noise floor lets a −20 dBV tone be followed, so a run shows where the trace stops
    /// rather than ending on the end stop.
    /// </summary>
    public double EndStopDb { get; init; } = -96.0;

    /// <summary>How long the pot rests at the end stop before turning back up.</summary>
    public double HoldBottomSeconds { get; init; } = 2.0;

    /// <summary>
    /// How much louder the right channel is than the left at every position, dB — standing in for
    /// the mismatch of the amplifier and the analyzer around the pot, which is constant and is what
    /// a reference taken at full volume removes.
    /// </summary>
    public double MismatchDb { get; init; } = 0.3;

    /// <summary>
    /// The left gang's attenuation at which the tracking error reaches 1 dB, dB (negative). −50 dB,
    /// so the default tolerance of ±1 dB down to −60 dB is exceeded and a run reads Fail.
    /// </summary>
    public double ErrorOnsetDb { get; init; } = -50.0;

    /// <summary>The time one stroke down takes, and one stroke back up.</summary>
    public double StrokeSeconds => -EndStopDb / RateDbPerSecond;

    /// <summary>One whole cycle: rest at the top, down, rest at the bottom, up.</summary>
    public double PeriodSeconds => HoldTopSeconds + StrokeSeconds + HoldBottomSeconds + StrokeSeconds;

    /// <summary>The left gang's attenuation at <paramref name="seconds"/> into the acquisition, dB (0 or negative).</summary>
    public double LeftAttenuationDbAt(double seconds)
    {
        if (RateDbPerSecond <= 0.0 || EndStopDb >= 0.0 || HoldTopSeconds < 0.0 || HoldBottomSeconds < 0.0)
            throw new InvalidOperationException("A simulated potentiometer needs a positive rate, a negative end stop and holds that are not negative.");

        double t = Math.Max(0.0, seconds) % PeriodSeconds;
        double stroke = StrokeSeconds;

        if (t < HoldTopSeconds)
            return 0.0;
        t -= HoldTopSeconds;

        if (t < stroke)
            return -RateDbPerSecond * t;
        t -= stroke;

        if (t < HoldBottomSeconds)
            return EndStopDb;
        t -= HoldBottomSeconds;

        return EndStopDb + (RateDbPerSecond * t);
    }

    /// <summary>
    /// The tracking error at a left-gang attenuation: how much quieter the right gang is than the
    /// left, once <see cref="MismatchDb"/> is taken away — i.e. left minus right as a measurement
    /// referenced at full volume reads it. Zero at the top and growing as the cube of the depth, so
    /// it is under 0.1 dB to −23 dB, 1 dB at <see cref="ErrorOnsetDb"/> and 7.1 dB at −96 dB: the
    /// shape of a carbon track whose two halves were laid down a little differently.
    /// </summary>
    public double TrackingErrorDb(double leftAttenuationDb)
    {
        double depth = Math.Min(0.0, leftAttenuationDb) / ErrorOnsetDb;
        return depth * depth * depth;
    }

    /// <summary>The right gang's attenuation for a left-gang attenuation, dB, mismatch included.</summary>
    public double RightAttenuationDb(double leftAttenuationDb) =>
        leftAttenuationDb + MismatchDb - TrackingErrorDb(leftAttenuationDb);

    /// <summary>Both gangs' linear gains at <paramref name="seconds"/> into the acquisition.</summary>
    public (double Left, double Right) GainsAt(double seconds)
    {
        double left = LeftAttenuationDbAt(seconds);
        return (DbToGain(left), DbToGain(RightAttenuationDb(left)));
    }

    private static double DbToGain(double db) => Math.Pow(10.0, db / 20.0);
}
