using Tonebench.Dsp;

namespace Tonebench.App.Services;

/// <summary>
/// The start and end of a level sweep specified at the DUT's <b>output</b> -- "10 mW to 2 W into
/// 8 ohm" -- rather than at the generator. Shared by the THD and IMD level sweeps, which take the
/// same three level modes the frequency sweep does (<see cref="ThdSweepLevelMode"/>).
///
/// <para>The ladder is built in the target's <b>own quantity</b>: per octave of watts for a power,
/// per octave of volts for a voltage. A doubling of power is 3 dB and a doubling of voltage 6 dB, so
/// "5 steps per octave" means what it says in the unit the user typed, which is how a datasheet's
/// THD-vs-power curve is spaced. A voltage typed in dBV is converted to volts first, so the same
/// ladder comes out whichever voltage unit it was typed in.</para>
/// </summary>
internal static class OutputLevelRange
{
    /// <summary>Throws <see cref="ArgumentOutOfRangeException"/> for an output-referred range the runner cannot act on.</summary>
    public static void Validate(ThdSweepLevelMode mode, ThdSweepLevelUnit unit, double start, double end, double loadOhms)
    {
        if (mode == ThdSweepLevelMode.GeneratorVoltage)
            return;

        if (mode == ThdSweepLevelMode.OutputPower && !unit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(unit), unit, "The output-power level mode needs its levels in watts or milliwatts.");
        if (mode != ThdSweepLevelMode.OutputPower && unit.IsPower())
            throw new ArgumentOutOfRangeException(nameof(unit), unit, "Watts only make sense for the output-power level mode.");
        if (!(loadOhms > 0.0))
            throw new ArgumentOutOfRangeException(nameof(loadOhms), loadOhms, "An output-referred level needs a load above 0 ohm.");
        if (!double.IsFinite(start) || !double.IsFinite(end))
            throw new ArgumentOutOfRangeException(nameof(start), start, "The start and end levels must be numbers.");
        if (unit != ThdSweepLevelUnit.Dbv && !(start > 0.0))
            throw new ArgumentOutOfRangeException(nameof(start), start, $"The start level must be above 0 {unit.Label()}.");
        if (!(end > start))
            throw new ArgumentOutOfRangeException(nameof(end), end, "The end level must be above the start level.");
    }

    /// <summary>
    /// The targets, in dBV at the DUT's output, log-spaced per octave of the unit's own quantity and
    /// de-duplicated (<see cref="SweepPoints.LevelLadder"/>).
    /// </summary>
    public static double[] LadderDbv(ThdSweepLevelUnit unit, double start, double end, int stepsPerOctave, double loadOhms)
    {
        double[] quantities = SweepPoints.LevelLadder(Quantity(unit, start), Quantity(unit, end), stepsPerOctave);
        return [.. quantities.Select(q => unit.IsPower()
            ? SweepCaptureSupport.VoltToDbv(Math.Sqrt(q * loadOhms))
            : SweepCaptureSupport.VoltToDbv(q))];
    }

    /// <summary>The longest rest between points a request may ask for: ten minutes, which no amplifier needs and a typo could.</summary>
    public const double MaxRestSeconds = 600.0;

    /// <summary>
    /// Throws for a stop-threshold floor or a rest the runner cannot act on. The floor is in the
    /// ladder's own quantity -- generator volts in generator mode -- so it must be above 0 unless it
    /// is in dBV.
    /// </summary>
    public static void ValidateStopFromAndRest(ThdSweepLevelMode mode, ThdSweepLevelUnit unit, double? stopFromLevel, double restSeconds)
    {
        if (stopFromLevel is { } floor)
        {
            bool inDbv = mode != ThdSweepLevelMode.GeneratorVoltage && unit == ThdSweepLevelUnit.Dbv;
            if (!double.IsFinite(floor) || (!inDbv && !(floor > 0.0)))
                throw new ArgumentOutOfRangeException(nameof(stopFromLevel), floor, "The level the stop threshold applies from must be above 0.");
        }

        if (!double.IsFinite(restSeconds) || restSeconds < 0.0 || restSeconds > MaxRestSeconds)
        {
            throw new ArgumentOutOfRangeException(
                nameof(restSeconds), restSeconds, $"The rest between points must be between 0 and {MaxRestSeconds:0} s.");
        }
    }

    /// <summary>
    /// A stop-threshold floor as a level in dBV, comparable with the ladder's own: the generator's
    /// (volts) in generator mode, the target at the DUT's output otherwise. Null for no floor.
    /// </summary>
    public static double? StopFromLevelDbv(ThdSweepLevelMode mode, ThdSweepLevelUnit unit, double? stopFromLevel, double loadOhms) =>
        stopFromLevel is not { } floor ? null
        : mode == ThdSweepLevelMode.GeneratorVoltage ? SweepCaptureSupport.VoltToDbv(floor)
        : unit.ToDbv(floor, loadOhms);

    /// <summary>
    /// Whether the stop threshold is tested at a point whose ladder level is <paramref name="ladderDbv"/>.
    /// At or above the floor counts, with a hair of slack so a floor typed as one of the ladder's own
    /// rungs arms on that rung rather than the next.
    /// </summary>
    public static bool StopArmedAt(double ladderDbv, double? stopFromLevelDbv) =>
        stopFromLevelDbv is not { } floorDbv || ladderDbv >= floorDbv - 1e-6;

    /// <summary>A level as the quantity its ladder is spaced in: watts for a power unit, volts for every voltage unit.</summary>
    public static double Quantity(ThdSweepLevelUnit unit, double value) => unit switch
    {
        ThdSweepLevelUnit.Dbv => Math.Pow(10.0, value / 20.0),
        ThdSweepLevelUnit.Volt => value,
        ThdSweepLevelUnit.MilliVolt => value / 1000.0,
        ThdSweepLevelUnit.Watt => value,
        ThdSweepLevelUnit.MilliWatt => value / 1000.0,
        _ => throw new ArgumentOutOfRangeException(nameof(unit), unit, "Unknown level unit."),
    };

    /// <summary>A dBV level written in <paramref name="unit"/>, for a log line or a progress label: "1.26 W", "-3.5 dBV".</summary>
    public static string Describe(double dbv, ThdSweepLevelUnit unit, double loadOhms)
    {
        double value = OutputLevelReach.FromDbv(dbv, unit, loadOhms);
        string figure = unit == ThdSweepLevelUnit.Dbv ? value.ToString("0.##") : value.ToString("0.####");
        return $"{figure} {unit.Label()}";
    }
}

/// <summary>
/// What a level search aims at: a level at the DUT's output, in dBV, and the unit and load it was
/// asked for in -- the unit decides how far short counts as having reached it
/// (<see cref="OutputLevelReach"/>) and how every message quotes it.
/// </summary>
internal readonly record struct OutputLevelTarget(double TargetDbv, ThdSweepLevelUnit Unit, double LoadOhms);

/// <summary>How a point's level search ended -- see <see cref="SweepPointEngine.MeasureAtOutputLevelAsync"/>.</summary>
internal enum OutputLevelOutcome
{
    /// <summary>Measured within the tolerance of the target.</summary>
    Reached,

    /// <summary>Out of passes, outside the tolerance but not at the ceiling; kept, the x value being the measured one anyway.</summary>
    Settled,

    /// <summary>The generator is at its ceiling and the DUT came back short but within 80 % -- kept, and the sweep ends after it.</summary>
    AtCeiling,

    /// <summary>The generator is at its ceiling and the DUT came back short of 80 % -- not kept; the sweep ends with the reach message.</summary>
    Unreachable,

    /// <summary>
    /// At the ceiling again, where the previous point already was: a repeat of that point at the same
    /// generator level, so not kept -- the save keys a level sweep's points on their generator level
    /// -- and the sweep ends on the ceiling message.
    /// </summary>
    AtCeilingAgain,

    /// <summary>No measured channel gave a level to correct on; kept as whatever the capture made of it.</summary>
    NoReading,
}

/// <summary>One point measured at an output-referred level: the capture, the generator level it was taken at, and what came back.</summary>
internal sealed record LevelledPoint(PointCapture Point, double GeneratorDbv, double MeasuredDbv, OutputLevelOutcome Outcome, string? StopReason)
{
    /// <summary>Whether the point is stored. The two that are not are the two that are not the level asked for.</summary>
    public bool Kept => Outcome is not (OutputLevelOutcome.Unreachable or OutputLevelOutcome.AtCeilingAgain);

    /// <summary>Whether the sweep ends with this point, kept or not.</summary>
    public bool EndsTheSweep => StopReason is not null;
}
