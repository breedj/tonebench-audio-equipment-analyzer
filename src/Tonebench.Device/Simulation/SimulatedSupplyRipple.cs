namespace Tonebench.Device.Simulation;

/// <summary>
/// The simulator's supply-ripple bench, selected with <see cref="SimulatedDutModel.SupplyRipple"/>:
/// an amplifier fed from a full-wave rectified supply, with its output on the left input and its
/// supply rail on the right through a 10:1 probe.
///
/// <para><b>Here for the FFT screen's Ripple tab</b>, which reads the power-supply rejection as the
/// ratio of the rail's ripple lines to the output's -- and otherwise could only be checked with an
/// amplifier and a probe on its B+. Every figure has a closed-form answer: the rail carries a
/// sawtooth at twice the mains frequency (a reservoir capacitor charged at each peak and discharged
/// linearly between them), whose k-th line is <c>Vpp / (pi k)</c> peak, and the output carries that
/// rail through <see cref="CouplingGain"/> -- a flat <see cref="RejectionDb"/> rolled off by one
/// first-order section at <see cref="DecouplingCornerHz"/>, the RC decoupling a valve stage's anode
/// supply has. The PSRR the tab reads at each line is <c>-20 log10 CouplingGain(f)</c>, exactly.</para>
///
/// <para>The sawtooth is a sum of its first <see cref="LineCount"/> lines rather than a ramp and a
/// reset, so it is band-limited at every sample rate and nothing folds back onto a line the tab
/// reads. The ripple frequency follows the simulator's own hum fundamental, so the mains frequency
/// the bench is set to and the simulator's ripple agree. Like the warming amplifier this is not a
/// <see cref="SimulatedDut"/>: <see cref="SimulatedDevice"/> applies it where a DUT would be, adding
/// the coupled ripple to the left input and <b>replacing</b> the right input with the probed rail,
/// which is what a probe on the rail would read whatever the generator's right output did.</para>
/// </summary>
public sealed class SimulatedSupplyRipple
{
    /// <summary>The rail's ripple, peak to peak, at the reservoir capacitor: 2 V, a modest valve supply under load.</summary>
    public const double RailRipplePeakToPeakV = 2.0;

    /// <summary>The probe's division ratio: the right input reads the rail a tenth as large.</summary>
    public const double ProbeRatio = 10.0;

    /// <summary>How far down the rail's ripple reaches the output below the decoupling corner, dB.</summary>
    public const double RejectionDb = -30.0;

    /// <summary>The decoupling RC's corner: above it the rejection improves 6 dB per octave.</summary>
    public const double DecouplingCornerHz = 20.0;

    /// <summary>How many lines of the sawtooth are synthesized: to 2 kHz on a 50 Hz bench.</summary>
    public const int LineCount = 20;

    private readonly double _sampleRateHz;
    private readonly Biquad _section;
    private double _s1;
    private double _s2;

    public SimulatedSupplyRipple(double mainsHz, double sampleRateHz)
    {
        MainsHz = mainsHz;
        _sampleRateHz = sampleRateHz;
        _section = CouplingSection(sampleRateHz);
    }

    /// <summary>The mains frequency this instance was built for; the ripple is at twice it.</summary>
    public double MainsHz { get; }

    /// <summary>The ripple's fundamental: full-wave rectification charges the reservoir twice a mains cycle.</summary>
    public double RippleHz => 2.0 * MainsHz;

    /// <summary>
    /// The k-th line of the rail's ripple at the rail, dBV (RMS): <c>Vpp / (pi k)</c> peak. The right
    /// input reads it <see cref="ProbeRatio"/> lower.
    /// </summary>
    public static double RailLineDbv(int k) =>
        20.0 * Math.Log10(RailRipplePeakToPeakV / (Math.PI * k) / Math.Sqrt(2.0));

    /// <summary>
    /// The rail and the output's ripple at one frame: <c>Rail</c> is the rail itself, before the
    /// probe, and <c>Coupled</c> what reaches the amplifier's output.
    /// </summary>
    public (double Rail, double Coupled) Next(long absoluteFrame)
    {
        double t = absoluteFrame / _sampleRateHz;
        double rail = 0.0;
        double peak = RailRipplePeakToPeakV / Math.PI;
        for (int k = 1; k <= LineCount; k++)
        {
            double freqHz = k * RippleHz;
            if (freqHz >= 0.45 * _sampleRateHz)
                break;
            rail += peak / k * Math.Sin(2.0 * Math.PI * freqHz * t);
        }

        double y = (_section.B0 * rail) + _s1;
        _s1 = (_section.B1 * rail) - (_section.A1 * y) + _s2;
        _s2 = (_section.B2 * rail) - (_section.A2 * y);
        return (rail, y);
    }

    /// <summary>
    /// The exact linear gain from the rail to the output at <paramref name="freqHz"/>: the sampled
    /// section's own response, which is what the Ripple tab recovers. Its PSRR is minus this in dB.
    /// </summary>
    public static double CouplingGain(double freqHz, double sampleRateHz) =>
        CouplingSection(sampleRateHz).ResponseAt(2.0 * Math.PI * freqHz / sampleRateHz).Magnitude;

    /// <summary><c>k / (1 + s/wc)</c>, prewarped at its corner so the roll-off starts where it is said to.</summary>
    private static Biquad CouplingSection(double sampleRateHz)
    {
        double k = Math.Pow(10.0, RejectionDb / 20.0);
        double wc = 2.0 * Math.PI * DecouplingCornerHz;
        return Biquad.FromAnalog(0.0, 0.0, k, 0.0, 1.0 / wc, 1.0, sampleRateHz, DecouplingCornerHz);
    }
}
