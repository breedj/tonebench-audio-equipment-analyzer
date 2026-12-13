namespace Tonebench.Device;

/// <summary>
/// How the DUT is cabled to the analyzer's generator outputs, and the one factor that separates the
/// two ways.
///
/// <para>A QA40x output is a <b>pair</b>: the <b>+</b> connector carries the signal and the
/// <b>−</b> connector carries the same signal inverted. Every level in this app has always meant the
/// voltage on <b>+</b> alone, which is what a single-ended cable delivers. A DUT driven from both
/// legs sees the difference between them, which is twice that — 6.02 dB more than the level box
/// says, and every figure measured against the generator level (the Gain tile, a sweep's generator
/// axis, a level probe's gain) is 6 dB out with nothing on screen to say so.</para>
///
/// <para>With <see cref="IAnalyzerDevice.OutputBalanced"/> set, every level the app shows or accepts
/// means the voltage <b>between the two legs</b>, and the device plays half of it on each. The factor
/// is applied <b>once, in the device</b>, where volts become DAC counts — the same place the DAC
/// calibration is applied, and for the same reason: everything above the device goes on working in
/// plain volts, which then simply mean the differential voltage. That covers every stimulus kind, a
/// filtered table, an arbitrary waveform and the pass-through with one multiply.</para>
///
/// <para>The factor rests on QuantAsylum's published output span (+18 dBV single-ended, +24 dBV
/// balanced) and their tutorial's balanced wiring. It is a property of the output stage rather than
/// a calibration: the − leg has no calibration figure of its own, so any mismatch between the legs is
/// not corrected here.</para>
/// </summary>
public static class OutputConnection
{
    /// <summary>
    /// The differential voltage between the two output legs, per volt on the <b>+</b> leg. Exactly 2:
    /// the − leg is the + leg inverted.
    /// </summary>
    public const double BalancedGain = 2.0;

    /// <summary><see cref="BalancedGain"/> in dB, i.e. how far a balanced output's ceiling sits above the single-ended one.</summary>
    public static readonly double BalancedGainDb = 20.0 * Math.Log10(BalancedGain);

    /// <summary>
    /// What a level asked for is multiplied by to get the peak one leg has to deliver: 1 single-ended,
    /// 0.5 balanced. The factor every full-scale comparison above the device applies — the range
    /// selector, the clipping flag and a pass-through's clip figure — so a balanced output picks the
    /// rung a half-size peak needs and is only called clipped against the doubled full scale.
    /// </summary>
    public static double LegScale(bool balanced) => balanced ? 1.0 / BalancedGain : 1.0;
}
