namespace Tonebench.Device.Simulation;

/// <summary>
/// What is plugged into the simulated analyzer's input instead of its own generator — the knob that
/// makes <see cref="GeneratorKind.Passthrough"/> testable without hardware.
/// </summary>
public enum SimulatedExternalSourceModel
{
    /// <summary>Nothing. The input carries what the simulated generator played, as it always has.</summary>
    None,

    /// <summary>A 1 kHz sine at <see cref="SimulatedExternalSource.LevelDbv"/>.</summary>
    Tone,

    /// <summary>Pink noise at the same level, which is the better stimulus for looking at a filter's shape.</summary>
    PinkNoise,

    /// <summary>
    /// A tape deck or turntable playing a 3150 Hz test tone with a known speed error, wow and
    /// flutter -- what the wow and flutter measurement reads. See <see cref="SimulatedExternalSource.TapeSpeedError"/>.
    /// </summary>
    TapeTransport,
}

/// <summary>
/// A stand-in for a CD player wired to the analyzer's input: one source, two channels, fixed level.
///
/// <para><b>Why the simulator needs one at all.</b> A pass-through under <c>--simulate</c> would
/// otherwise see only the simulated DUT's hum and noise, which is a weak test of a filter — and the
/// filter's effect on it would be hard to tell from the floor moving. A known tone or a known pink
/// spectrum going in makes the whole path checkable: what comes out of the DAC should be that signal
/// through the chain, to a fraction of a decibel.</para>
///
/// <para><b>It replaces the generator's contribution at the input rather than adding to it, and that
/// is what removes the feedback loop.</b> The simulator wires its generator to its own input — that
/// is what the simulated DUT <i>is</i> — so a pass-through there is an insert with its output
/// patched back to its input: positive feedback, unity loop gain, and a signal that grows every lap
/// until the soft clip bounds it. Correct as a simulation of a loopback-wired insert, and useless as
/// a test. Replacing instead models the bench the feature is for: a source into the input, and the
/// output going to an amplifier that is not wired back. The DUT, the output stage and the crosstalk
/// still sit between this and the ADC, so a simulated DUT can still colour what the pass-through
/// sees.</para>
///
/// <para>Stateful for the pink kind (one shaper per channel, like
/// <c>SignalSynthesizer</c>'s), so it is built per stream rather than being a static function.</para>
/// </summary>
public sealed class SimulatedExternalSource
{
    /// <summary>
    /// The source's level, dBV rms, both kinds.
    ///
    /// <para>−20 dBV: comfortably inside every input range the simulator offers, and far enough
    /// below full scale that a chain with 12 dB of boost still has somewhere to go — which is the
    /// case a pass-through's derived output range exists for and so the one worth being able to
    /// reach.</para>
    /// </summary>
    public const double LevelDbv = -20.0;

    /// <summary>The tone's frequency. 1 kHz, the figure every other check in this project reads.</summary>
    public const double ToneHz = 1000.0;

    /// <summary>The tape transport's nominal test tone, Hz: IEC 60386's 3150.</summary>
    public const double TapeCarrierHz = 3150.0;

    /// <summary>The transport's speed error: it runs 0.3 % fast, so the tone's mean is 3159.45 Hz.</summary>
    public const double TapeSpeedError = 0.003;

    /// <summary>Its wow: 0.10 % peak, once per revolution of a 33⅓ rpm platter (0.5556 Hz).</summary>
    public const double TapeWowDepth = 0.001, TapeWowHz = 100.0 / 180.0;

    /// <summary>Its flutter: 0.05 % peak at 9.6 Hz, a capstan or belt.</summary>
    public const double TapeFlutterDepth = 0.0005, TapeFlutterHz = 9.6;

    private readonly SimulatedExternalSourceModel _model;
    private readonly double _sampleRateHz;
    private readonly double _peakVolts;
    private readonly PinkNoiseShaper?[] _shapers;

    public SimulatedExternalSource(SimulatedExternalSourceModel model, double sampleRateHz)
    {
        _model = model;
        _sampleRateHz = sampleRateHz;
        _peakVolts = Math.Sqrt(2.0) * Math.Pow(10.0, LevelDbv / 20.0);
        _shapers = new PinkNoiseShaper?[2];
    }

    /// <summary>Whether this source contributes anything, i.e. whether a caller should substitute it.</summary>
    public bool IsOn => _model != SimulatedExternalSourceModel.None;

    /// <summary>
    /// One sample in volts at the analyzer's input terminals.
    ///
    /// <para>The two channels carry <b>the same</b> tone and <b>independent</b> noise, which is the
    /// pair of conventions the rest of this project already uses: a measurement stimulus has to be
    /// identical on both channels for any ratio to mean anything, while independent noise is what
    /// makes a two-channel noise measurement a measurement rather than a copy.</para>
    /// </summary>
    public double Sample(long frameIndex, int channelIndex)
    {
        switch (_model)
        {
            case SimulatedExternalSourceModel.Tone:
                return _peakVolts * Math.Sin(2.0 * Math.PI * ToneHz * frameIndex / _sampleRateHz);

            case SimulatedExternalSourceModel.TapeTransport:
                return _peakVolts * Math.Sin(2.0 * Math.PI * TapeCycles(frameIndex / _sampleRateHz));

            case SimulatedExternalSourceModel.PinkNoise:
                int slot = Math.Clamp(channelIndex, 0, _shapers.Length - 1);
                var shaper = _shapers[slot] ??= new PinkNoiseShaper(_sampleRateHz);

                // Rms-normalised by the shaper, so the level means the same thing as the tone's --
                // and the white draw is per channel and per frame, hence the hash of both.
                return _peakVolts / Math.Sqrt(2.0)
                    * shaper.Next(PinkNoiseShaper.WhiteAt((frameIndex * 2) + slot));

            default:
                return 0.0;
        }
    }

    /// <summary>
    /// The tape tone's phase at <paramref name="t"/> seconds, in cycles reduced to [0, 1): the
    /// integral of <c>f(t) = f_mean (1 + wow sin(2π f_w t) + flutter sin(2π f_f t))</c>, in closed
    /// form so a ten-minute run drifts by nothing. The modulation depths are of the <i>mean</i>
    /// frequency, which is what wow and flutter are quoted against, so the readings are exactly
    /// these figures rather than these figures over 1.003.
    /// </summary>
    public static double TapeCycles(double t)
    {
        double mean = TapeCarrierHz * (1.0 + TapeSpeedError);
        double cycles = (mean * t)
            - (mean * TapeWowDepth / (2.0 * Math.PI * TapeWowHz) * (Math.Cos(2.0 * Math.PI * TapeWowHz * t) - 1.0))
            - (mean * TapeFlutterDepth / (2.0 * Math.PI * TapeFlutterHz) * (Math.Cos(2.0 * Math.PI * TapeFlutterHz * t) - 1.0));
        return cycles - Math.Floor(cycles);
    }
}
