namespace Tonebench.App.Services;

/// <summary>
/// The highest level this bench's generator can play, and the one refusal of a level above it.
///
/// <para>The ceiling is the analyzer's widest output range (<see cref="DeviceSessionService.MaxGeneratorDbv"/>):
/// 18 dBV on a QA403, a sound card's own full scale elsewhere. The response runners hard-coded
/// the QA403's figure until 2026-12-05, so on a card whose top range is lower a generator-voltage
/// level above it was accepted and played clipped, and an output-referred probe climbed to a
/// ceiling the card does not have. A request carries the figure as an init-only property stamped
/// by its runner before <c>Validate()</c>, the shape <see cref="ThdSweepRequest.MaxGeneratorDbv"/>
/// already has, so the records' constructor parameter lists -- which the wire-mapping tests count --
/// are untouched.</para>
///
/// <para><b>Refused, not clamped</b>: playing a level other than the one asked for, with the
/// measurement labelled as the one asked for, is the wrong answer this project keeps refusing.
/// Null means not known (a test, a request replayed outside a runner) and refuses nothing.</para>
/// </summary>
public static class GeneratorCeiling
{
    /// <summary>A QA403's widest output range -- the figure used where the bench's own is not known.</summary>
    public const double DefaultDbv = 18.0;

    /// <summary>Absorbs a level typed in volts at the ceiling itself, which comes back a hair above it in dBV.</summary>
    public const double ToleranceDb = 0.01;

    /// <summary>The ceiling a probe may climb to: the bench's own, else <see cref="DefaultDbv"/>.</summary>
    public static double Of(double? maxGeneratorDbv) => maxGeneratorDbv ?? DefaultDbv;

    /// <summary>
    /// Refuses <paramref name="levelDbv"/> where it is above a known ceiling.
    /// </summary>
    /// <param name="what">What the level is, as the sentence's subject: "The generator level".</param>
    public static void Require(double levelDbv, double? maxGeneratorDbv, string paramName, string what)
    {
        if (maxGeneratorDbv is not { } max || !(levelDbv > max + ToleranceDb))
            return;

        throw new ArgumentOutOfRangeException(
            paramName, levelDbv,
            $"{what} of {levelDbv:0.##} dBV ({Math.Pow(10.0, levelDbv / 20.0):0.###} V) is above the "
                + $"{max:0.##} dBV ({Math.Pow(10.0, max / 20.0):0.###} V) this bench's generator can play "
                + "-- the ceiling of its widest output range.");
    }
}
