namespace Tonebench.Device.Simulation;

/// <summary>
/// The simulator's warming amplifier, selected with <see cref="SimulatedDutModel.WarmingAmplifier"/>:
/// a DUT whose gain and second-harmonic distortion approach their final values exponentially from
/// the moment its stream starts, the way a valve amplifier's do as its cathodes and bias settle.
///
/// <para><b>Here for the Monitor measurement</b>, which otherwise could only be checked with a cold
/// amplifier and an hour: every reading has a known answer. The gain starts
/// <see cref="InitialGainDb"/> low and the second harmonic at <see cref="InitialH2Percent"/>, and
/// both close on their final values with one time constant, so the time a monitor says the DUT took
/// to settle within a tolerance is <c>τ·ln(initial error / tolerance)</c> in closed form.</para>
///
/// <para>A function of the stream's own clock, like <see cref="SimulatedPotentiometer"/>: it needs no
/// state between blocks, and "switched on" is the stream starting. The distortion is a square term,
/// <c>x + k·x²</c>, sized so the second harmonic is the stated percentage at
/// <see cref="ReferenceLevelDbv"/> and rises one-for-one with level above it, as a single-ended stage's
/// does. Applied on the left input, where every DUT is.</para>
/// </summary>
public sealed record SimulatedWarmUp
{
    public static SimulatedWarmUp Default { get; } = new();

    /// <summary>One minute: a warm-up a monitor run of a few minutes sees from end to end.</summary>
    public double TimeConstantS { get; init; } = 60.0;

    /// <summary>How far below its final gain the stage starts, dB.</summary>
    public double InitialGainDb { get; init; } = -1.0;

    /// <summary>The second harmonic when cold, percent of the fundamental at the reference level.</summary>
    public double InitialH2Percent { get; init; } = 2.0;

    /// <summary>And once settled.</summary>
    public double FinalH2Percent { get; init; } = 0.2;

    /// <summary>The level the H2 percentages are stated at: −20 dBV, the monitor's default tone.</summary>
    public double ReferenceLevelDbv { get; init; } = -20.0;

    /// <summary>The fraction of the initial departure still left at <paramref name="t"/> seconds.</summary>
    public double Remaining(double t) => t <= 0.0 ? 1.0 : Math.Exp(-t / TimeConstantS);

    /// <summary>The gain at <paramref name="t"/>, dB re the settled gain.</summary>
    public double GainDbAt(double t) => InitialGainDb * Remaining(t);

    /// <summary>The second harmonic at <paramref name="t"/>, percent of the fundamental at the reference level.</summary>
    public double H2PercentAt(double t) => FinalH2Percent + ((InitialH2Percent - FinalH2Percent) * Remaining(t));

    /// <summary>
    /// The stage's output for one input sample at time <paramref name="t"/>. For a tone of peak
    /// <c>A</c> the square term's second harmonic is <c>k·A²/2</c>, so a ratio of <c>p</c> at the
    /// reference peak <c>A₀</c> needs <c>k = 2p / A₀</c>.
    /// </summary>
    public double Process(double x, double t)
    {
        double referencePeak = Math.Sqrt(2.0) * Math.Pow(10.0, ReferenceLevelDbv / 20.0);
        double k = 2.0 * (H2PercentAt(t) / 100.0) / referencePeak;
        double gain = Math.Pow(10.0, GainDbAt(t) / 20.0);
        return gain * (x + (k * x * x));
    }
}
