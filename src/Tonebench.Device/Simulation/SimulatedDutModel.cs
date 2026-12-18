namespace Tonebench.Device.Simulation;

/// <summary>
/// Which device under test the simulator pretends is patched between the generator and the
/// analyzer input.
///
/// <para>Everything else in <see cref="SimulatedSignalProfile"/> shapes the signal
/// <em>additively</em> — a harmonic stack, hum, a noise floor — which is enough to exercise a
/// spectrum but leaves the simulated DUT with a perfectly flat response and no memory at all. That
/// makes it useless for the measurements whose whole subject is what a DUT does over
/// <i>time</i>: an impulse response is a single spike, its gated magnitude is a straight line, and
/// both decay surfaces show the null case. These models supply the missing half — a frequency
/// response with poles that ring, and in one case a reflection.</para>
///
/// <para><b>A DUT is on the left channel only</b>, which is how you would wire the bench: left
/// measures the DUT's output, right taps the generator directly as a reference. Filtering both
/// would make the impulse response's <c>RightChannel</c> reference mode divide the DUT straight
/// back out and report a flat line. <b>An impedance fixture is on the right channel only</b>, for
/// the same reason read the other way round — see <see cref="SimulatedDutModelExtensions.MeasuredChannel"/>.</para>
///
/// <para><b>Every DUT model is normalised to unity in its passband</b>, so switching one on changes
/// the shape of what comes back and not its level. A DUT with gain would be more realistic and would
/// silently clip the simulated ADC on every screen that is not expecting it — the simulator has no
/// autoranging to save it (see <see cref="SimulatedDevice.AutoRangeEnabled"/>). <see cref="PhonoRiaa"/>
/// is the one DUT allowed to break this, and its own remarks say why.</para>
///
/// <para><b>The four nonlinear models — <see cref="TriodeSingleEnded"/> through
/// <see cref="TransformerCoreSaturation"/> — carry their own distortion</b>, and selecting one
/// switches off the additive harmonic stack the synthesizer otherwise puts on the generator
/// (<see cref="SimulatedSignalProfile.HarmonicDbc"/>). That stack is level-independent by
/// construction, so under it a THD-vs-amplitude sweep is a flat line whatever the DUT; with it out
/// of the way the right channel is a clean generator tap, as on a real bench, and the left carries
/// only what the model does to the signal.</para>
///
/// <para><b>The <c>Impedance*</c> entries are the documented exception, because they are not
/// DUTs at all — they are <i>fixtures</i>.</b> Each one stands for a reference resistor with a load
/// hanging off it, and what the left channel carries is the junction between the two. A voltage
/// divider is never unity by construction, so these attenuate: the 8 ohm load reads 22.6 dB down on
/// the generator. That is safe in the one direction that matters here — a divider only ever
/// attenuates, so no amount of it can clip an input the way a model with gain would. They are wired
/// the way a bench fixture is: the <b>left</b> input taps the generator side of the reference resistor
/// and the <b>right</b> input the junction with the load, so the impedance screen's default —
/// reference channel Left — is right for the simulator too. (They used to sit on the left like every
/// other model, which put the measured node on the reference input; every simulated impedance then
/// needed the reference flipped to Right, and forgetting it read the 8 ohm fixture as −108 ohms.)
/// The resistor they assume is <see cref="SimulatedImpedanceFixture.ReferenceOhms"/>, and entering a
/// different one on the impedance screen scales every reading by the ratio.</para>
/// </summary>
public enum SimulatedDutModel
{
    /// <summary>No DUT: the generator's output reaches the input unaltered. The default, and what the simulator has always done.</summary>
    StraightWire = 0,

    /// <summary>
    /// A push-pull valve amplifier with an output transformer: rolled off at both ends, with the
    /// transformer's own resonance just above the audio band and a gentle low-frequency lift where
    /// the primary inductance and the feedback loop meet.
    ///
    /// <para>Most of its high-frequency character sits above 24 kHz, so it is only visible when the
    /// span is set to 96 kHz — which is exactly the argument for measuring an amplifier at 192 kHz,
    /// and worth being able to demonstrate.</para>
    /// </summary>
    TubeAmplifier = 1,

    /// <summary>
    /// A two-way loudspeaker in a room: a bass alignment, a cabinet panel resonance that rings for
    /// a long time, a cone breakup peak, a tweeter roll-off — and a wall reflection three
    /// milliseconds behind the direct sound.
    ///
    /// <para>The model to reach for when demonstrating the impulse-response screen. The reflection
    /// is what the display gate exists to remove, and the two resonances are what the decay
    /// surfaces exist to show.</para>
    /// </summary>
    Loudspeaker = 2,

    /// <summary>
    /// A single second-order band-pass at 1 kHz with a Q of 20 — 50 Hz wide, unity at the centre,
    /// 6 dB per octave away either side.
    ///
    /// <para><b>The one model whose answer you can work out on paper</b>, and the reason it is here
    /// rather than as a fourth plausible picture. A second-order resonance's envelope decays as
    /// <c>e^(-w0 t / 2Q)</c>, which over one period of its own centre frequency is exactly
    /// <c>e^(-pi/Q)</c> — <c>27.29 / Q</c> dB, or 1.36 dB per period here, at every Q and every
    /// frequency. Point a burst decay at it and that is the slope it must draw. A cumulative spectral
    /// decay reads the same ring against milliseconds instead, which here happens to be the same
    /// number — 1.36 dB per millisecond — only because a period of 1 kHz <i>is</i> a millisecond.
    /// It is a check on the analysis rather than a demonstration of a DUT.</para>
    ///
    /// <para>Nothing else is in the path: no roll-off at the ends, no reflection, no second
    /// resonance to interfere with the first. That is what makes the number exact — see the
    /// loudspeaker's cabinet panel, which reads +4.99 dB rather than the +4.0 in its coefficients
    /// because the reflection's comb sits on top of it.</para>
    /// </summary>
    BandpassFilter = 3,

    /// <summary>
    /// An amplifier whose feedback loop has almost run out of phase margin: flat, with one very
    /// high-Q resonance at 1 kHz that rings for about a third of a second.
    ///
    /// <para>Nothing here is unstable — every pole is inside the unit circle and the output is a
    /// response to the input like any other DUT. What it demonstrates is what <i>nearly</i> unstable
    /// looks like on the decay surfaces: at Q 500 a resonance loses 27.29/Q = 0.055 dB per period,
    /// so a thirty-period burst decay falls barely 1.6 dB and the ridge simply refuses to die. On a
    /// magnitude plot it is a peak like any other; on a decay chart it is unmistakable, which is the
    /// argument for having decay charts at all.</para>
    /// </summary>
    MarginallyStable = 4,

    /// <summary>
    /// An amplifier that has gone the rest of the way and is oscillating: a resonator whose poles sit
    /// <i>outside</i> the unit circle, clipping against its own supply rail.
    ///
    /// <para><b>The rail is not a detail, it is what makes this a model rather than an overflow.</b>
    /// An unstable pole grows without bound, and in <c>double</c> that reaches infinity in about a
    /// minute and a half at this pole radius — after which the first subtraction produces a NaN and
    /// it spreads into the FFT, the metrics and anything saved. A real amplifier that sings clips at
    /// its rail and settles into a limit cycle, so the clamp lives <i>inside</i> the feedback path
    /// (see <see cref="SimulatedDut.Process"/>): the state that is fed back is the clamped output,
    /// which bounds the loop by construction rather than by hoping.</para>
    ///
    /// <para><b>It is the only DUT here whose output is not a response to its input</b>, and that is
    /// the point of it. Every measurement in this app assumes otherwise: sweep deconvolution smears
    /// a free-running tone across the whole record, coherence collapses, the output-level probe
    /// chases a signal the generator is not producing, and the input ranger steps on something that
    /// was never asked for. A reproducible case of that is worth having — a good half of the rules
    /// in CLAUDE.md are about a probe being fooled by something it did not expect.</para>
    ///
    /// <para>It starts from a small seed rather than from silence and takes a second or so to reach
    /// the rail, which is both what a real oscillator does and what stops the model being silent for
    /// ever: with the generator off, an exactly-zero input into an exactly-zero state stays zero.</para>
    ///
    /// <para>The pole is placed at 1 kHz and the limit cycle lands near <b>1010 Hz</b>, about 1%
    /// above it. That is not sloppiness — clipping drops the loop gain to exactly what sustains
    /// oscillation, and the frequency moves to where the phase still closes. An oscillator whose
    /// frequency depends on its amplitude is the real behaviour; see
    /// <see cref="SimulatedDut.OscillationExcess"/> for how it is kept to the same 1% at every
    /// sample rate.</para>
    /// </summary>
    Oscillating = 5,

    /// <summary>
    /// An impedance fixture with a plain <b>8 ohm resistor</b> across its terminals: a
    /// <see cref="SimulatedImpedanceFixture.ReferenceOhms"/> reference resistor in series, and the left
    /// channel on the junction.
    ///
    /// <para><b>The impedance measurement's calibration target</b>, and here for the same reason
    /// <see cref="BandpassFilter"/> is: it is the one whose answer needs no modelling to predict. A
    /// resistor has the same impedance at every frequency and no reactance whatever, so a correct
    /// measurement reads <b>8.000 ohms at 0.00 degrees</b> from end to end of the sweep — a flat line
    /// through a chain that involves a chirp, a two-channel ratio, an open calibration and a divider
    /// inversion. Anything that bends it is a bug in one of those, not a property of the load.</para>
    ///
    /// <para>There is no filter in the path at all: a resistive divider is a frequency-independent
    /// gain, so this model is a single <see cref="Biquad.Gain"/> section with no memory.</para>
    /// </summary>
    ImpedanceResistive = 6,

    /// <summary>
    /// The same fixture with a <b>6 ohm resistor in series with 1 mH</b> — the simplest load that has
    /// a phase angle, so it is what says the measurement recovers reactance and not just magnitude.
    ///
    /// <para>Its impedance rises from 6.0 ohms at DC through 45 degrees at about 955 Hz and on up at
    /// 6 dB per octave, which is a straight line on a log-log |Z| plot and a monotonic climb on the
    /// phase axis. Reading a rising magnitude with a <i>flat</i> phase is the classic symptom of the
    /// two channels being taken from different records, so this model catches that too.</para>
    /// </summary>
    ImpedanceReactive = 7,

    /// <summary>
    /// The same fixture with a loudspeaker on it: <b>6.4 ohms</b> of voice-coil resistance with a
    /// motional resonance at <b>45 Hz</b> peaking at <b>60 ohms</b>.
    ///
    /// <para>The shape an impedance sweep is normally run to see, and still exactly predictable: the
    /// voice coil in series with a parallel RLC makes the divider a single second-order section, so
    /// the peak really is <c>Re + Rres</c> at the resonance and <c>Re</c> at DC, with nothing else in
    /// the path to comb it. Deliberately without the voice coil's own inductance, which would make
    /// the impedance a ratio of cubics and cost exactly the property that makes this checkable.</para>
    /// </summary>
    ImpedanceLoudspeaker = 8,

    /// <summary>
    /// A single-ended triode stage: flat, with a soft asymmetric transfer curve
    /// <c>y = x + k2 x^2 - k3 x^3</c> whose second harmonic grows in proportion to the drive.
    ///
    /// <para><b>The first model whose distortion depends on level</b>, and therefore the first that
    /// gives a THD-vs-amplitude sweep anything to draw. Every linear DUT above reads the same THD at
    /// every level, because the only distortion in the simulator until now was the fixed harmonic
    /// stack added to the <i>generator</i> — the same -46 dBc H2 at 1 mV and at 1 V. Selecting any
    /// of the nonlinear models switches that stack off, so what is measured is the DUT's own.</para>
    ///
    /// <para>And an answer you can work out: for a polynomial <c>H2/H1 = k2 A / 2</c> and
    /// <c>H3/H1 = k3 A^2 / 4</c> with <c>A</c> the peak drive, so H2 is 0.5% at 1 V peak and climbs
    /// exactly 1 dB per dB of level. The input is limited at <see cref="SimulatedDut.TriodeRailVolts"/>
    /// first, which keeps the polynomial monotonic and stands in for the stage running out of swing.</para>
    /// </summary>
    TriodeSingleEnded = 9,

    /// <summary>
    /// A class-AB output stage biased a little cold: a gain notch around zero,
    /// <c>y = x (1 - a e^(-x^2 / 2w^2))</c>, that every half-cycle passes through twice.
    ///
    /// <para>The signature is that <b>distortion rises as the level falls</b> — the opposite of every
    /// other amplifier — because the notch is a fixed width and a smaller signal spends more of its
    /// cycle inside it. On a THD-vs-amplitude sweep that is a hump peaking near -33 dBV; below that
    /// the whole signal sits inside the notch, where the stage is merely linear at reduced gain, and
    /// THD falls again. Odd symmetric, so odd harmonics only.</para>
    /// </summary>
    ClassAbCrossover = 10,

    /// <summary>
    /// A solid-state amplifier: flat and nearly distortionless (a cubic term at about -100 dBc at
    /// 1 V) until it meets its supply rail at <see cref="SimulatedDut.ClipRailVolts"/> peak, where it
    /// clips with a short soft knee.
    ///
    /// <para>The classic "THD versus power" knee, placed so the default 1 mV–1 V amplitude sweep
    /// reaches it right at its top: a flat floor and then a wall.</para>
    /// </summary>
    SolidStateClipping = 11,

    /// <summary>
    /// An output transformer whose core saturates: the linear response is flat, but the flux —
    /// the signal integrated below <see cref="SimulatedDut.CoreCornerHz"/> — is limited with a
    /// <c>tanh</c>, so third-harmonic distortion rises 18 dB per octave towards the bottom of the
    /// band and is absent above a couple of hundred hertz.
    ///
    /// <para>The model for a THD-vs-<i>frequency</i> sweep, and the one every transformer-coupled
    /// amplifier draws in real life. Bounded by construction, and computable: with the flux
    /// amplitude <c>A_f = A |LP(f)|</c> the small-signal third harmonic is
    /// <c>A_f^3 / (12 Phi^2)</c> relative to <c>A</c>, about 3% at 20 Hz for 1 V peak.</para>
    /// </summary>
    TransformerCoreSaturation = 12,

    /// <summary>
    /// A phono preamplifier: the RIAA playback curve, unity at 1 kHz, +19.3 dB at 20 Hz and -19.6 dB
    /// at 20 kHz, as one bilinear-mapped section of the three time constants (3180, 318, 75 us).
    ///
    /// <para><b>The one DUT model that is not unity across its passband</b>, deliberately: the
    /// curve is only recognisable referenced to 1 kHz, which is how every phono stage is specified.
    /// It is safe by default — the frequency-response runner ranges from the widest input range, and
    /// the spectrum screen's default tone is at 1 kHz — but a loud tone at the bottom of the band
    /// comes back nearly ten times larger than it went in, and will meet the simulated ADC's clip on
    /// the default 12 dBV range.</para>
    /// </summary>
    PhonoRiaa = 13,

    /// <summary>
    /// A digital processor: a fourth-order Butterworth low-pass at 20 kHz and
    /// <see cref="SimulatedDut.ProcessorLatencyMs"/> of pure latency.
    ///
    /// <para>The only model with a delay. Everything else here answers within a sample, so the
    /// frequency-response screen's "removed N sample delay" readout was never more than the chirp's
    /// arbitrary rotation, and the impulse response's peak was always at zero. This one puts the
    /// impulse 12 ms in — 576 samples at 48 kHz — and gives the latency readout a real number.</para>
    /// </summary>
    DigitalProcessor = 14,

    /// <summary>
    /// The impedance fixture with a <b>47 uF capacitor</b> and 0.3 ohms of ESR across it: |Z| falling
    /// 6 dB per octave from 68 ohms at 50 Hz to 0.4 ohms at 10 kHz, at a phase heading for -90 degrees.
    ///
    /// <para>The mirror of <see cref="ImpedanceReactive"/>, and the test that the phase axis has its
    /// sign right: an inductor and a capacitor read the same climb on a log-magnitude plot in opposite
    /// directions, and only the phase says which is which.</para>
    /// </summary>
    ImpedanceCapacitive = 15,

    /// <summary>
    /// The fixture with its leads <b>shorted</b>: 0.12 ohms and 0.6 uH, which is what a real pair of
    /// leads measured on the bench. Here so the short-calibration step can be run against the
    /// simulator — the open standard is <see cref="ImpedanceOpen"/>, or a straight wire.
    /// </summary>
    ImpedanceShort = 16,

    /// <summary>
    /// The fixture with nothing across it but 100 pF of stray capacitance. A straight wire is also an
    /// open, and works as the open standard; this one exists because a straight wire's divider ratio
    /// is <i>exactly</i> one, and <c>Z = R H / (1 - H)</c> of exactly one is a division by zero on a
    /// noise-free measurement. 100 pF puts the ratio 0.07 degrees off unity at 20 kHz, which reads as
    /// open on every plot and is finite everywhere.
    /// </summary>
    ImpedanceOpen = 17,

    /// <summary>
    /// A fifth-order <b>Butterworth</b> low-pass at <see cref="SimulatedDut.FilterCornerHz"/>:
    /// maximally flat, −3.01 dB at the corner, then 100 dB per decade. The reference the other three
    /// filters are read against — see <see cref="FilterPrototype"/> for the four side by side.
    /// </summary>
    ButterworthLowPass = 18,

    /// <summary>
    /// A fifth-order <b>Chebyshev</b> (type I) low-pass, 1 dB ripple: five ripple extrema between
    /// 0 and −1 dB across the passband, −1 dB at the corner, and a transition twice as steep as the
    /// Butterworth's just above it. The model for seeing what the ripple costs on a step and what
    /// it buys in the stopband.
    /// </summary>
    ChebyshevLowPass = 19,

    /// <summary>
    /// A fifth-order <b>Bessel</b> low-pass, normalised to −3.01 dB at the corner: the flattest
    /// group delay of the four — 193 µs, constant across the passband — and the gentlest roll-off.
    /// The model for the group-delay column, which reads a flat line here and a peak at the corner
    /// on the Chebyshev and the elliptic.
    /// </summary>
    BesselLowPass = 20,

    /// <summary>
    /// A fifth-order <b>elliptic</b> (Cauer) low-pass, 1 dB passband ripple, 60 dB stopband: the
    /// only one with zeros, two notches in the stopband at 1.74 and 2.65 times the corner, between
    /// which the response climbs back to −60 dB and stays there. The steepest transition of the
    /// four, and a stopband that does not keep falling — which is what the zeros cost.
    /// </summary>
    EllipticLowPass = 21,

    /// <summary>
    /// A <b>first-order</b> low-pass at <see cref="SimulatedDut.FilterCornerHz"/>: one real pole,
    /// −3.01 dB at the corner, 20 dB per decade, phase approaching −90°.
    ///
    /// <para>Here because it is the simplest DUT with a response at all, and because the pole-zero
    /// map and the fitted H(s) have no simpler thing to be right about: a fit of this must come back
    /// with <b>one pole, no zeros</b> and a residual at the noise floor, at the frequency it was
    /// asked for. The four fifth-order alignments cannot make that check — an order-5 fit has enough
    /// freedom to track a curve it has misunderstood — so when the s-plane views disagree with a
    /// measurement, this is the model to point them at first.</para>
    /// </summary>
    FirstOrderLowPass = 22,

    /// <summary>
    /// A <b>second-order</b> Butterworth low-pass at <see cref="SimulatedDut.FilterCornerHz"/>: one
    /// conjugate pole pair at <c>Q = 1/√2</c> (ζ = 0.7071), −3.01 dB at the corner, 40 dB per decade,
    /// phase through −90° at the corner to −180°.
    ///
    /// <para>The companion to <see cref="FirstOrderLowPass"/>, and the one place a Q reading can be
    /// checked against a number that was <i>chosen</i> rather than measured: the pole-zero panel must
    /// report 0.707, the s-plane map must put the pair on the 45° line, and a two-pole fit must have
    /// nothing left over. It is also the smallest model that rings at all, so it is where a group
    /// delay that peaks at the corner can be seen without a fifth-order filter's four other poles
    /// contributing to it.</para>
    /// </summary>
    SecondOrderLowPass = 23,

    /// <summary>
    /// A stage that cannot follow a fast edge: its output moves at most
    /// <see cref="SimulatedDut.SlewRateVoltsPerMicrosecond"/>, whatever its input does.
    ///
    /// <para><b>The mirror of <see cref="TransformerCoreSaturation"/>, and the second model for a
    /// THD-vs-<i>frequency</i> sweep.</b> The core's distortion rises towards the bottom of the band
    /// and is gone by a couple of hundred hertz; this one is nothing at the bottom and rises towards
    /// the top, because what it limits is the <i>slope</i> — <c>2πfA</c> for a sine, so it depends on
    /// the frequency and the amplitude together and on neither alone. At 1 V peak the onset is
    /// <b>1.99 kHz</b>, which leaves a 20 Hz–20 kHz sweep 3.3 octaves of rise, the same span the
    /// core model falls over from the other end.</para>
    ///
    /// <para><b>Exactly unity below the onset</b>, and not approximately: the limit is a clamp on
    /// the step between samples, so while the signal's own slope stays under it the clamp never
    /// binds and the output is the input sample for sample. Above it the sine's steep parts become
    /// straight ramps — the triangle every slew-limited stage draws on a scope.</para>
    ///
    /// <para><b>What it is for is a procedure this analyzer documents and could not demonstrate.</b>
    /// A square wave cannot measure slew rate here: the QA403's DAC rolls off near 86 kHz, so the
    /// fastest edge it can produce rises in about 4 µs against a 5.2 µs sample interval, and a rate
    /// read off one is the analyzer's rather than the DUT's. The honest measurement is the power
    /// bandwidth — a THD-vs-frequency sweep at constant amplitude, where slew limiting reads as
    /// distortion climbing steeply from the frequency it takes off at, which bounds the rate at
    /// <c>2πfA</c>. This model is that curve with a known answer behind it.</para>
    /// </summary>
    SlewRateLimited = 24,

    /// <summary>
    /// A <see cref="SimulatedDut.QuantiserBits"/>-bit converter with no dither: the signal rounded
    /// to the nearest step of <see cref="SimulatedDut.QuantiserStepVolts"/> and clipped at
    /// <see cref="SimulatedDut.QuantiserFullScaleVolts"/>.
    ///
    /// <para><b>The one model whose distortion gets better as the level rises, and the only one
    /// whose THD-vs-amplitude curve is a straight line falling 1 dB per dB.</b> Quantisation error
    /// is bounded by half a step whatever the signal is doing, so it is a fixed quantity in volts —
    /// and a fixed quantity under a rising signal is a ratio that falls exactly as fast as the
    /// signal climbs. Every other nonlinear model here gets worse with level
    /// (<see cref="TriodeSingleEnded"/>, <see cref="SolidStateClipping"/>) or has a hump
    /// (<see cref="ClassAbCrossover"/>); this one is the straight line those are read against.</para>
    ///
    /// <para><b>Undithered, which is the whole of what makes it worth having.</b> With no dither the
    /// error is not noise: it is a deterministic function of the signal, so on a coherent tone it
    /// lands as <i>harmonics</i> rather than as a floor — and the lower the level, the fewer the
    /// codes and the louder those harmonics. At the bottom of a 1 mV–1 V sweep the tone spans about
    /// three steps and the spectrum is a comb; at the top it spans two thousand and the error is
    /// close enough to white to read as a floor. The simulator's own noise is added <b>after</b> the
    /// DUT, so it dithers nothing — which is why the harmonics survive to be seen.</para>
    ///
    /// <para>Full scale is the same ±1 V rail <see cref="SolidStateClipping"/> clips at, so the two
    /// can be compared directly: the same drive, one running out of voltage and the other out of
    /// resolution.</para>
    /// </summary>
    QuantisedOutput = 25,

    /// <summary>
    /// A <see cref="SimulatedDut.CompressorRatio"/>:1 compressor above
    /// <see cref="SimulatedDut.CompressorThresholdDbv"/> dBV, with an RMS detector and the usual
    /// attack and release.
    ///
    /// <para><b>The only model here whose gain depends on the level, and the only one whose output
    /// depends on how long the signal has been there.</b> Those are two different things and it is
    /// the one model that demonstrates either. Every other DUT in this list answers a steady tone
    /// the same way whether it arrived a millisecond ago or an hour ago; this one needs
    /// <see cref="SimulatedDut.CompressorAttackMs"/> ms to pull the gain down and
    /// <see cref="SimulatedDut.CompressorReleaseMs"/> ms to let it back up, so a tone burst reads
    /// differently from a sine and the oscilloscope is where you see it.</para>
    ///
    /// <para><b>The compression law is exact</b>, which is what makes it checkable: in decibels the
    /// output is <c>T + (in − T)/ratio</c> above the threshold and the input below it, so a
    /// THD-vs-amplitude sweep's <i>gain</i> trace is flat to the knee at −20 dBV and then climbs at
    /// exactly a quarter of a dB per dB. That slope is exact whatever the detector settles to, since
    /// the whole stage is homogeneous of degree <c>1/ratio</c> in the signal; measured end to end it
    /// holds to 0.02 dB over 24 dB of drive. 0 dBV in comes out at −15 dBV.</para>
    ///
    /// <para><b>Its distortion is envelope ripple, and it falls 12 dB per octave</b> — two poles,
    /// the detector's and the gain smoother's — where
    /// <see cref="TransformerCoreSaturation"/>'s falls 18. So the two are a distinguishable pair on
    /// one THD-vs-frequency screen rather than two pictures of the same thing: 0.71 % at 20 Hz,
    /// 0.028 % at 100 Hz, nothing by 1 kHz, third harmonic only, and <b>exactly nothing below the
    /// threshold at any frequency</b>.</para>
    ///
    /// <para><b>And it is the one model that makes the two IMD standards disagree.</b> What the
    /// detector follows is the envelope, so a test whose two tones beat <i>slowly</i> modulates the
    /// gain and a test whose tones beat quickly does not: measured at 0 dBV, SMPTE (60 Hz + 7 kHz,
    /// whose envelope moves at 60 Hz) reads <b>0.095 %</b> while CCIF (19 + 20 kHz, beating at
    /// 1 kHz, far above the detector) reads <b>0.000 %</b>. That is a real compressor's own
    /// signature, and the clearest demonstration in the simulator of why there is more than one
    /// intermodulation standard.</para>
    /// </summary>
    Compressor = 26,

    /// <summary>
    /// A sample-and-hold at <see cref="SimulatedDut.SampleHoldRateHz"/>, with no anti-alias filter
    /// on either side of it — a deliberately bad digital link, or a track-and-hold in front of a
    /// converter.
    ///
    /// <para><b>The only model here that is not a nonlinearity, and the only one that produces
    /// frequencies that are not harmonics.</b> It is perfectly <i>linear</i> — double the input and
    /// the output doubles exactly — and yet it has no transfer function at all, because it is
    /// linear <i>time-varying</i>: holding each sample for N of them folds every image of the
    /// signal back into the band. A tone at 1 kHz comes back with company at 8.6 and 10.6 kHz,
    /// which are not multiples of anything.</para>
    ///
    /// <para><b>So THD and THD+N disagree completely, and that disagreement is the
    /// measurement.</b> Measured at 1 kHz: the harmonic bins hold <b>0.000 %</b> while
    /// <b>18.7 %</b> of the output is not the tone. No other model in this list can separate those
    /// two readings, and nothing else explains as plainly what the difference between them is.
    /// The total RMS is <i>exactly</i> unchanged — holding a sample moves energy about, it does
    /// not add or remove any — so the level reads right while the signal is wrecked.</para>
    ///
    /// <para><b>Whether it reads as harmonics or as junk depends on the tone</b>, which is the
    /// same class of fact as <see cref="QuantisedOutput"/>'s lock against the sample rate, one step
    /// along: where the tone <i>divides</i> the hold rate the images land on its own harmonics
    /// after all, so 1200 Hz (9600/8) reads THD <b>22.6 %</b> — the whole of the same error, moved
    /// onto the bins a THD reading looks at. 1 kHz does not divide 9.6 kHz, and that is why the
    /// hold rate is 9.6 kHz: see <see cref="SimulatedDut.SampleHoldRateHz"/>.</para>
    ///
    /// <para>Two things about it are closed form and are what the tests assert: below the hold's
    /// Nyquist the tone is attenuated by the hold's own Dirichlet kernel (−0.15 dB at 1 kHz,
    /// −1.39 at 3 kHz), and the whole stage delays by <c>(N−1)/2</c> samples.</para>
    ///
    /// <para><b>At the hold's Nyquist itself the answer depends on the tone's phase</b>, which
    /// nothing else here does and which is the sharpest statement that this stage has no frequency
    /// response at all. The first image lands on the tone, so the two either add in full or cancel
    /// in full: latched on the tone's peaks the output is <c>2 × K</c>, i.e. <b>+2.24 dB, louder
    /// than it went in</b>; latched on its zero crossings, silence.</para>
    /// </summary>
    SampleAndHold = 27,

    /// <summary>
    /// A <b>stereo volume control</b> on both channels, turning itself down and back up on the
    /// schedule <see cref="SimulatedSignalProfile.Potentiometer"/> describes — see
    /// <see cref="SimulatedPotentiometer"/>, where the law lives.
    ///
    /// <para><b>The one model applied to both inputs</b>, and a second exception to unity gain beside
    /// the impedance fixtures: every other model sits on one input so that a ratio of the two can
    /// divide it back out, and here the ratio of the two is the measurement. It is not a
    /// <see cref="SimulatedDut"/> at all — <see cref="SimulatedDut.For"/> returns null for it — but a
    /// gain per channel that <see cref="SimulatedDevice"/> applies where a DUT would be.</para>
    ///
    /// <para>Here for the potentiometer-tracking measurement, which otherwise could only be checked
    /// with a pot and a hand: the schedule gives every point of the curve a known answer, a 0.3 dB
    /// mismatch for the reference to remove, and a tracking error that passes 1 dB at −50 dB.</para>
    /// </summary>
    StereoPotentiometer = 28,

    /// <summary>
    /// An amplifier <b>warming up</b>: its gain starts a decibel low and its second harmonic ten times
    /// its settled figure, and both close on their final values with a one-minute time constant from
    /// the moment the stream starts — see <see cref="SimulatedWarmUp"/>, where the law lives.
    ///
    /// <para>Here for the Monitor measurement, whose readings — drift, and the time to settle within
    /// a tolerance — then have answers in closed form. Like the stereo pot it is not a
    /// <see cref="SimulatedDut"/> (<see cref="SimulatedDut.For"/> returns null) but a function of the
    /// stream's clock that <see cref="SimulatedDevice"/> applies where a DUT would be, on the left.</para>
    /// </summary>
    WarmingAmplifier = 29,

    /// <summary>
    /// A balanced input <b>with its hot and cold tied together</b>: what comes out of a good
    /// differential stage when both its inputs are driven with the same signal. 70 dB down at low
    /// frequencies, and rising 6 dB per octave above <see cref="SimulatedDut.CommonModeZeroHz"/> --
    /// the shape a real input's CMRR has, its rejection falling with frequency as the stray
    /// capacitances that balance it stop matching.
    ///
    /// <para>Here for the CMRR measurement, which needs the DUT re-cabled between its two passes, and
    /// the simulator cannot see a cable: the differential pass is run on
    /// <see cref="StraightWire"/> (a balanced input with unity differential gain) and this model is
    /// selected in the pause, as the cables would be moved. The CMRR the run reads is then
    /// <c>-20 log10 |H(f)|</c> of this one section, exactly -- see
    /// <see cref="SimulatedDut.CommonModeGain"/>.</para>
    /// </summary>
    BalancedInputCommonMode = 30,

    /// <summary>
    /// An amplifier on a <b>rectified supply</b>, with a probe on its supply rail: the left input is
    /// its output, carrying the rail's ripple through the stage's own rejection, and the right input
    /// is the rail through a 10:1 probe -- see <see cref="SimulatedSupplyRipple"/>, where the law lives.
    ///
    /// <para>Here for the FFT screen's Ripple tab, whose power-supply rejection is then
    /// <c>-20 log10</c> of <see cref="SimulatedSupplyRipple.CouplingGain"/> at every ripple line, in
    /// closed form. Like the warming amplifier it is not a <see cref="SimulatedDut"/>
    /// (<see cref="SimulatedDut.For"/> returns null): the generator still reaches the left input at
    /// unity, and the right input is the probe rather than the generator tap.</para>
    /// </summary>
    SupplyRipple = 31,

    /// <summary>
    /// An <b>inverting</b> stage: gain -1 in its passband, behind a first-order input coupling at
    /// <see cref="SimulatedDut.InvertingCouplingHz"/>, on the left input. Otherwise a straight wire.
    ///
    /// <para>Here for the impulse screen's polarity reading, which on this model must read
    /// <i>Inverted</i>: its impulse is one negative spike with a small positive tail, so the verdict is
    /// not a close call. Every other model here is non-inverting, so without it the reading could only
    /// ever be checked in one direction.</para>
    /// </summary>
    InvertingStage = 32,
}

public static class SimulatedDutModelExtensions
{
    /// <summary>The <c>Impedance*</c> family: a reference resistor with a load hanging off it, rather than a device with a response.</summary>
    public static bool IsImpedanceFixture(this SimulatedDutModel model) => model
        is SimulatedDutModel.ImpedanceResistive
        or SimulatedDutModel.ImpedanceReactive
        or SimulatedDutModel.ImpedanceLoudspeaker
        or SimulatedDutModel.ImpedanceCapacitive
        or SimulatedDutModel.ImpedanceShort
        or SimulatedDutModel.ImpedanceOpen;

    /// <summary>
    /// The input channel a model is applied to: 0 (left) for a DUT, 1 (right) for an impedance
    /// fixture. Both follow the bench. A DUT's output is measured on the left with the generator
    /// tapped on the right as the reference; a series-resistor fixture has its generator side on
    /// the left — the impedance screen's default reference — and the junction with the load on the
    /// right. One channel each, never both: filtering both cancels the model out of any ratio.
    /// </summary>
    public static int MeasuredChannel(this SimulatedDutModel model) => model.IsImpedanceFixture() ? 1 : 0;

    /// <summary>
    /// The one model that is applied to <b>both</b> inputs — a gain per channel rather than a
    /// <see cref="SimulatedDut"/> on one of them. See <see cref="SimulatedDutModel.StereoPotentiometer"/>.
    /// </summary>
    public static bool IsStereoPotentiometer(this SimulatedDutModel model) => model == SimulatedDutModel.StereoPotentiometer;

    /// <summary>The amplifier that warms up — a law of the stream's clock rather than a filter. See <see cref="SimulatedDutModel.WarmingAmplifier"/>.</summary>
    public static bool IsWarmingAmplifier(this SimulatedDutModel model) => model == SimulatedDutModel.WarmingAmplifier;

    /// <summary>The amplifier on a rectified supply with a probe on its rail. See <see cref="SimulatedDutModel.SupplyRipple"/>.</summary>
    public static bool IsSupplyRipple(this SimulatedDutModel model) => model == SimulatedDutModel.SupplyRipple;

    /// <summary>
    /// The linear gain of <see cref="SimulatedDutModel.BalancedInputCommonMode"/> at a frequency: the
    /// oracle a CMRR run against the simulator is read against. Here, public, because the section it
    /// reads lives in the internal <see cref="SimulatedDut"/>.
    /// </summary>
    public static double CommonModeGain(double freqHz, double sampleRateHz) => SimulatedDut.CommonModeGain(freqHz, sampleRateHz);

    /// <summary>The four textbook low-pass alignments, all at <see cref="SimulatedDut.FilterCornerHz"/> — see <see cref="FilterPrototype"/>.</summary>
    public static bool IsClassicFilter(this SimulatedDutModel model) => model
        is SimulatedDutModel.ButterworthLowPass
        or SimulatedDutModel.ChebyshevLowPass
        or SimulatedDutModel.BesselLowPass
        or SimulatedDutModel.EllipticLowPass;

    /// <summary>
    /// Every low-pass built from a <see cref="FilterPrototype"/>: the four classic alignments plus
    /// the first- and second-order pair. Separate from <see cref="IsClassicFilter"/>, which still
    /// means the four alignments a reader compares against each other — the two new ones are not
    /// alignments, they are the orders a fit can be checked against.
    /// </summary>
    public static bool IsPrototypeFilter(this SimulatedDutModel model) => model.IsClassicFilter()
        || model is SimulatedDutModel.FirstOrderLowPass or SimulatedDutModel.SecondOrderLowPass;
}
