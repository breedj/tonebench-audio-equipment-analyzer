// The glossary's entries and its filtering, kept out of the page component so both can be tested —
// nothing in a .vue file is reachable under the node environment vitest runs in.
//
// Definitions are written for *this* app: where a term has a house convention (which reference a
// bandwidth corner is measured from, what the CCIF IMD figure is divided by, how group delay is
// derived), the entry says so rather than quoting the textbook and leaving the reader to find out
// the hard way that the number on screen was answering a slightly different question.
//
// `see` holds manual page ids; glossary.test.ts fails if one of them stops existing, which is the
// only thing that would otherwise let a renamed page rot into a dead cross-reference here.

export interface GlossaryEntry {
  /** The headword, as it is alphabetised and shown. */
  term: string
  /** Other names for the same thing — searched, not shown. On-screen labels and abbreviations. */
  aliases?: string[]
  /** One to three sentences. Plain text: the page renders it as prose. */
  definition: string
  /** An optional formula, rendered as code under the definition. */
  formula?: string
  /** Manual page ids that go further. */
  see?: string[]
}

export const GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Aliasing',
    definition:
      'Anything above half the sample rate that reaches a converter comes back mirrored into the measured band, at a lower frequency, and is then indistinguishable from a real tone there. The analyzer filters ahead of its ADC, so what you normally see instead is a measurement simply stopping at the Nyquist frequency; raising the sample rate moves that limit up.',
    aliases: ['fold', 'folding'],
    see: ['settings'],
  },
  {
    term: 'Attenuator',
    aliases: ['relay', 'range relay'],
    definition:
      'The switched analog gain in front of the ADC and behind the DAC. Both are stepped in relays rather than continuously, which is why input and output ranges come in fixed rungs, and both set a noise floor: the wider the range, the more of the converter’s span is spent on headroom you are not using.',
    see: ['settings'],
  },
  {
    term: 'Autoranging',
    definition:
      'Letting the analyzer pick the input range from what it is actually receiving, stepping up when a capture clips and down when it is far too quiet. Every range is chosen by one ladder — the measured peak plus 5 dB of headroom, rounded up to the next available rung — so a sweep and the hardware never disagree about which range is right.',
    see: ['settings'],
  },
  {
    term: 'Averaging',
    aliases: ['Averages', 'average count'],
    definition:
      'Analysing several successive records and averaging them bin by bin, in power. What it removes is the scatter, not the noise: the floor settles onto its true level instead of flickering several dB either side of it, so a weak tone that was lost in the flicker becomes readable. The floor itself does not come down, and distortion does not either — it is as repeatable as the tone that causes it. A count of 1 means no averaging at all.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Bandwidth',
    aliases: ['−3 dB', '-3 dB', '±1 dB', 'corner', 'cutoff'],
    definition:
      'The span over which a DUT keeps its level, quoted between two corner frequencies. The −3 dB row is one-sided — it asks where the response has fallen 3 dB below the reference — while the ±1 dB row is symmetric, because a response that rises 1 dB above the reference is just as far from flat as one that falls 1 dB below it.',
    see: ['frequency-response', 'stepped-response'],
  },
  {
    term: 'Bandwidth reference',
    aliases: ['reference level', 'passband median', 'peak reference'],
    definition:
      'The level the bandwidth corners are measured down from. By default it is the median of the response over a reference band you choose — a stretch where the DUT is flat — and not the trace’s maximum, because an output transformer’s leakage resonance routinely sits several dB above the passband and would put both “corners” on its own skirts. Peak referencing is still offered, and is the right choice for something whose response is a peak: a bandpass, a tweeter, a driver’s impedance rise.',
    see: ['frequency-response'],
  },
  {
    term: 'Bin',
    aliases: ['FFT bin', 'resolution', 'bin size'],
    definition:
      'One output of the FFT: the level in a narrow slice of frequency. The slices are evenly spaced by the bin size, the sample rate divided by the FFT size, so a longer record buys finer frequency detail and costs time in exactly the same proportion.',
    formula: 'bin size (Hz) = sample rate / FFT size',
    see: ['fft-spectrum'],
  },
  {
    term: 'Bin snapping',
    aliases: ['coherent', 'coherent tone'],
    definition:
      'Nudging a requested tone frequency to the nearest exact bin centre, so that the record holds a whole number of cycles. A snapped tone leaks almost nothing into its neighbours, which is what makes its level and its harmonics readable to a hundredth of a dB. It is why a generator asked for 1000 Hz reports a frequency a fraction of a hertz away from it, and why that fraction changes with the FFT size.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Biquad',
    aliases: ['IIR', 'second-order section', 'cascade'],
    definition:
      'The two-pole, two-zero section every kind on the filter canvas but Response and Impulse is built from, and the unit a filter’s order is counted in: an 8th-order low-pass is four of them in series. It is recursive, so it carries state and costs the same handful of multiplies per sample whatever its corner — which is why a patch of them is free to run where a long kernel is not.',
    see: ['filter-chain'],
  },
  {
    term: 'BNC',
    definition:
      'The bayonet coaxial connectors on the analyzer’s front panel — four in and four out, a + and a − for each channel. Both halves of a pair are live inputs, so a − input left unterminated picks up hum; short it to ground with a plug when you are only using the +.',
    see: ['wiring-basics'],
  },
  {
    term: 'Bode plot',
    definition:
      'The ordinary way to draw a frequency response: magnitude in dB and phase in degrees, both against a logarithmic frequency axis. Two curves, frequency along the bottom — as against the Nyquist and Nichols views, which fold the same data into one curve with no frequency axis at all.',
    see: ['frequency-response', 'view-nyquist'],
  },
  {
    term: 'Burst decay',
    definition:
      'A decay surface that normalises every frequency to its own starting level and counts time in periods of that frequency. That deliberately throws away the frequency response, so what is left is how long each frequency rings relative to its own cycle: ten cycles of ringing is the same defect at 40 Hz and at 4 kHz.',
    see: ['impulse-response'],
  },
  {
    term: 'Butterworth',
    aliases: ['maximally flat'],
    definition:
      'The low-pass and high-pass alignment the filter canvas uses, and the one most crossovers and anti-aliasing filters are: as flat as a filter of its order can be in the passband, 6 dB an octave per order beyond the corner, and −3 dB at the corner at every order. Its sections’ Qs are fixed by the alignment, which is why those blocks offer an order and no Q — n/2 identical 0.707 sections is a different filter, not an nth-order Butterworth.',
    see: ['filter-chain', 'sim-butterworth'],
  },
  {
    term: 'Calibration standards',
    aliases: ['open', 'short', 'open/short'],
    definition:
      'Two captures of the impedance fixture with nothing in it: an open, which measures the two input channels against each other plus the fixture’s stray capacitance, and a short, which measures the leads’ own resistance and inductance. Applied to a later measurement they remove the fixture and leave the part. They are captured once and then trusted, so a mislabelled one quietly spoils everything measured afterwards.',
    see: ['impedance', 'wiring-impedance'],
  },
  {
    term: 'Capture delay',
    aliases: ['settle time'],
    definition:
      'A settling time the analyzer waits out after every change of stimulus, discarding that much audio before it analyses anything. It is the DUT’s time constant, not the analyzer’s: coupling capacitors and transformers ring for tens of milliseconds after a tone steps, and without the wait that ringing lands at the front of the first record of every sweep point.',
    see: ['settings'],
  },
  {
    term: 'Chirp',
    aliases: ['log sweep', 'sweep', 'exponential sweep'],
    definition:
      'A tone that glides from the bottom of the band to the top, spending equal time in each octave, used as the stimulus for frequency response, impulse response and impedance. Here it is made exactly periodic over the analysis record, so every record holds one whole sweep however the capture happened to start — which is what lets the measurement work with no trigger at all.',
    see: ['frequency-response'],
  },
  {
    term: 'Coherence',
    definition:
      'How much of what came back is genuinely a response to what was sent, from 0 to 1, computed across several averages. It falls where noise, distortion, a drifting DUT or a DUT that is oscillating on its own contribute to the output, so it is the honest companion of the gain curve: 0.999 over the band and a dip in one place says the dip is real; a collapse says the curve there means nothing. With a single average it cannot say anything, being 1 by construction.',
    see: ['frequency-response'],
  },
  {
    term: 'Convolution',
    aliases: ['convolved', 'overlap-save'],
    definition:
      'Filtering by multiplying a signal against a stored impulse response sample by sample and summing — what the Response and Impulse blocks do, and what deconvolving a chirp undoes. It can realise any response at all, including ones no arrangement of biquads can; the price is that the cost grows with the length of what it is filtering against.',
    see: ['filter-chain', 'impulse-response'],
  },
  {
    term: 'Crest factor',
    definition:
      'The ratio of a signal’s peak to its RMS, in dB. A sine is 3.01 dB, white or pink noise about 12 dB, and a multitone comb whose tones add in phase can be far higher. It matters because converters clip on peaks while measurements are quoted in RMS, so two stimuli of the same RMS can be a long way apart in how hard they drive a DUT.',
    formula: 'crest factor (dB) = 20·log10(peak / RMS)',
  },
  {
    term: 'Crosstalk',
    definition:
      'How much of one channel leaks into the other, in dB, against frequency. One channel is driven, the other is read, and the point is the difference between them — so −90 dB means the idle channel carries a thirty-thousandth of the driven one’s voltage.',
    see: ['crosstalk', 'wiring-crosstalk'],
  },
  {
    term: 'Cumulative spectral decay',
    aliases: ['CSD', 'waterfall decay'],
    definition:
      'A decay surface built by sliding a window along the impulse response and taking a spectrum at each step, all referenced to one level. Because the reference is shared, the front slice still carries the DUT’s frequency response, and a resonance shows up as a ridge that is both tall and slow to fall.',
    see: ['impulse-response'],
  },
  {
    term: 'Damping factor',
    aliases: ['DF'],
    definition:
      'An amplifier’s nominal load divided by the magnitude of its output impedance — a unitless restatement of the same measurement. A damping factor of 8 into 8 Ω is an output impedance of 1 Ω.',
    formula: 'DF = nominal load (Ω) / |Zout| (Ω)',
    see: ['output-impedance'],
  },
  {
    term: 'Clock drift',
    definition:
      'How far the input device’s sample clock runs from the output device’s, in parts per million. Zero when one card does both directions, since there is then one clock; tens to a couple of hundred ppm when they are two cards, which is two ordinary crystals and normal. Two devices can also agree to well under a ppm without sharing a clock — a USB DAC against a QA403 does — and such a figure is still corrected. Tone measurements are untouched by it, but anything measured from a chirp reads it as a delay that grows with frequency — i.e. as the DUT’s own phase and group delay. Measured by Split (two devices) ▸ Measure the drift.',
  },
  {
    term: 'ppm',
    definition:
      'Parts per million: one ppm is a millionth, so 100 ppm is 0.01 %. Used here for clock drift, where the quantities are far too small to read comfortably as a percentage — 100 ppm on a 1 kHz tone is a tenth of a hertz.',
  },
  {
    term: 'dBc',
    definition:
      'Decibels relative to the carrier — here, relative to the fundamental tone in the same record. A harmonic at −60 dBc is a thousandth of the fundamental’s voltage, whatever that fundamental’s absolute level happens to be.',
  },
  {
    term: 'dBFS',
    definition:
      'Decibels relative to full scale: 0 dBFS is the largest signal the converter can represent on the range it is currently set to. It is a relative unit, so the same dBFS reading means different volts on different ranges.',
  },
  {
    term: 'dBr',
    definition:
      'Decibels relative to the reference the measurement is using — normally the fundamental, so a THD+N of −80 dBr is 80 dB below the tone. The dBV version of the same readout gives the absolute level instead.',
  },
  {
    term: 'dBu',
    definition:
      'Decibels relative to 0.775 V RMS, the voltage that dissipates 1 mW in 600 Ω. Common in professional audio, where a nominal line level of +4 dBu is 1.23 V; 0 dBu is −2.22 dBV.',
    formula: 'dBu = dBV + 2.2185',
  },
  {
    term: 'dBV',
    definition:
      'Decibels relative to 1 volt RMS — the analyzer’s native level unit. 0 dBV is 1 V RMS, −20 dBV is 100 mV, +20 dBV is 10 V.',
    formula: 'dBV = 20·log10(Vrms / 1 V)',
  },
  {
    term: 'dBV/√Hz',
    aliases: ['noise density', 'spectral density', 'nV/√Hz'],
    definition:
      'Noise expressed per unit of bandwidth, so that the number does not change when you change the FFT size. A bin’s level is converted by subtracting the equivalent noise bandwidth of that record; the input-referred version subtracts the DUT’s gain as well, giving the noise of the thing being measured rather than of the analyzer’s output.',
    formula: 'dBV/√Hz = dBV − 10·log10(ENBW in Hz)',
    see: ['fft-spectrum'],
  },
  {
    term: 'DC gain',
    definition:
      'The gain a fitted pole–zero model predicts at zero frequency. No sweep ever goes there, so it is always an extrapolation: trustworthy when every fitted root lies above the measured band, and merely arithmetic when a root sits below it, where the model is bending through a corner the measurement never reached.',
    see: ['view-pole-zero'],
  },
  {
    term: 'Decade',
    definition: 'A factor of ten in frequency: 20 Hz to 200 Hz, 200 Hz to 2 kHz. The audio band is a little over three decades.',
  },
  {
    term: 'Decimation',
    aliases: ['min/max'],
    definition:
      'Reducing a spectrum of many thousands of bins to about two points per screen pixel before sending it to the browser. Each column keeps the highest and the lowest bin it covers, never the average — an average would flatten the noise floor and could erase a harmonic entirely — and the chart draws both, the maxima as the trace and the minima as the band below it.',
    see: ['charts'],
  },
  {
    term: 'Deconvolution',
    definition:
      'Recovering a DUT’s response from a sweep by dividing what came back by what was sent, bin by bin. It is what turns a chirp capture into a frequency response, and its by-product is the impulse response: the same division, transformed back into time.',
    see: ['frequency-response', 'impulse-response'],
  },
  {
    term: 'Dissipation factor',
    aliases: ['D', 'tan δ', 'loss tangent'],
    definition:
      'For a capacitor, the ratio of its loss to its reactance at the measured frequency — the cotangent of the impedance phase angle. Small is good: a film capacitor is thousandths, an aged electrolytic can be tenths.',
    formula: 'D = ESR / |X|',
    see: ['impedance'],
  },
  {
    term: 'Dropped blocks',
    aliases: ['dropped RX chunks', 'drops'],
    definition:
      'Samples the app failed to collect from the USB stream, counted afresh for each acquisition and shown in the status bar. A non-zero count is a hole spliced out of the waveform, not a skipped screen update: it smears tones into skirts and lifts the broadband floor, so any noise or distortion figure from a run that dropped anything should be measured again.',
    see: ['settings'],
  },
  {
    term: 'DUT',
    aliases: ['device under test'],
    definition: 'The device under test — whatever is wired between the analyzer’s outputs and its inputs.',
    see: ['wiring-basics'],
  },
  {
    term: 'ENBW',
    aliases: ['equivalent noise bandwidth', 'noise bandwidth'],
    definition:
      'How wide a bin really is once the window’s shape is taken into account: the width of the ideal rectangular filter that would pass the same noise power. A rectangular window gives 1.0 bins, Hann 1.5. It is what converts a bin level into a noise density, and it is recorded with every stored spectrum.',
    formula: 'ENBW = sample rate · S2 / S1²',
    see: ['fft-spectrum'],
  },
  {
    term: 'ESL',
    aliases: ['equivalent series inductance'],
    definition:
      'A capacitor’s own series inductance — its leads and windings — which is what makes its impedance stop falling and start rising again above the self-resonant frequency.',
    see: ['impedance'],
  },
  {
    term: 'ESR',
    aliases: ['equivalent series resistance'],
    definition:
      'The resistive part of a capacitor’s impedance: the floor its |Z| curve flattens out onto near resonance, and the part that turns ripple current into heat.',
    see: ['impedance'],
  },
  {
    term: 'Excess delay',
    definition:
      'The delay a response still shows after a bulk delay has been removed from it — the part that belongs to the DUT’s own filtering rather than to the fixed propagation time. A curve measured against the synthetic stimulus carries only excess delay; one measured against a reference channel carries the physical delay too.',
    see: ['frequency-response'],
  },
  {
    term: 'External input gain',
    definition:
      'A figure you tell the analyzer about a divider, probe or preamp ahead of its inputs, in dB — a 10:1 divider is −20. Everything the screens report is then the DUT’s own level rather than the level at the BNC, while the range ladder keeps working in the analyzer’s volts, where it belongs.',
    see: ['settings', 'wiring-power-amp'],
  },
  {
    term: 'FFT',
    aliases: ['fast Fourier transform', 'spectrum'],
    definition:
      'The transform that turns a record of samples into a spectrum: how much of the signal sits at each frequency. Everything on the spectrum screen, and every level, distortion and noise figure beside it, comes from one FFT of one record.',
    see: ['fft-spectrum'],
  },
  {
    term: 'FFT size',
    aliases: ['N', 'record length', 'points'],
    definition:
      'How many samples go into one transform, always a power of two. It fixes both halves of the trade: the bin size is the sample rate divided by it, and the time one record takes is it divided by the sample rate. 32768 points at 48 kHz is 1.46 Hz bins and 0.68 s per record.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Flat-top window',
    definition:
      'A window whose main lobe is deliberately wide and flat, so that a tone lands at the right level even when it falls between bins. The price is frequency detail — it is the wrong choice for separating things that are close together, and unnecessary for a snapped tone.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Fractional-octave smoothing',
    aliases: ['1/3 octave', '1/12 octave', '1/24 octave', 'smoothing'],
    definition:
      'Replacing each point of a response with the RMS of everything within a band a fixed fraction of an octave wide — the same proportional width everywhere, so it smooths the bass no harder than the treble. It removes ripple and it also removes real narrow features, so a resonance that vanishes at 1/3 octave and reappears at 1/24 was never noise.',
    see: ['frequency-response'],
  },
  {
    term: 'Full scale',
    definition:
      'The largest signal a converter can carry at its current range setting, so the level at which a capture clips. The status bar reports it in volts; anything above it is not measured, it is truncated, and the distortion figures from such a capture describe the analyzer rather than the DUT.',
    see: ['settings'],
  },
  {
    term: 'Fundamental',
    definition:
      'The tone a single-tone analysis locks onto — the loudest thing in the record above 200 Hz — and the reference that THD, THD+N, SNR and the harmonic table are all quoted against. Play more than one tone and those figures stop meaning anything, which is why they read n/a on a two-tone or multitone stimulus.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Gain',
    definition:
      'How much bigger a DUT makes a signal, as a ratio in dB. Positive is amplification, negative is loss, and 0 dB is a straight wire. A gain curve is that ratio against frequency.',
    formula: 'gain (dB) = output (dBV) − input (dBV)',
    see: ['frequency-response'],
  },
  {
    term: 'Gain margin',
    definition:
      'How much more gain a feedback loop could have before it becomes unstable: the distance in dB from the loop gain to 0 dB, measured where the phase passes −180°. Together with the phase margin it is what the Nyquist and Nichols views are drawn to show.',
    see: ['view-nichols', 'view-nyquist'],
  },
  {
    term: 'Gating',
    aliases: ['gate', 'window (impulse)'],
    definition:
      'Cutting a section out of an impulse response and analysing only that. It is how a room is removed from a loudspeaker measurement — keep the direct sound, discard the reflections that arrive later — and the cost is resolution: a shorter gate can only resolve wider features, so the low end goes first.',
    see: ['impulse-response'],
  },
  {
    term: 'Group delay',
    definition:
      'How long a whole band of frequencies takes to get through the DUT: the slope of the phase against frequency, in seconds. It is flat where a filter passes a signal’s shape intact and peaks near a sharp filter’s corner. Here it is a least-squares slope taken over the smoothing window rather than a difference between neighbouring bins, because a hundredth of a degree of phase noise on fine bins is tens of microseconds.',
    formula: 'group delay = −dφ/dω',
    see: ['frequency-response', 'sim-bessel'],
  },
  {
    term: 'Harmonic',
    aliases: ['H2', 'H3', 'D2', 'D3', 'D6+'],
    definition:
      'A component at an exact integer multiple of the fundamental, produced by a nonlinearity rather than present in the stimulus. The second harmonic (D2) is an octave up, the third (D3) an octave and a fifth. D6+ collects the sixth and everything above it into one figure.',
    see: ['fft-spectrum', 'thd-vs-frequency'],
  },
  {
    term: 'Headroom',
    definition:
      'The gap between a signal’s peak and the point where something clips, in dB. Ranges here are chosen to leave 5 dB of it, which is enough to absorb a transient without spending the whole range on air.',
    see: ['settings'],
  },
  {
    term: 'Hann window',
    definition:
      'The default window: a raised cosine taper that keeps a tone’s skirts narrow and low, which is what makes harmonics and noise readable around it. Its ENBW is 1.5 bins, so it costs half a bin of frequency resolution.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Impedance',
    aliases: ['|Z|', 'Z'],
    definition:
      'The ratio of voltage to current at a given frequency, as a magnitude in ohms and a phase in degrees. Positive phase means the current lags — inductive; negative means capacitive; zero means resistive. Measured here by putting a known reference resistor in series and reading both ends of it.',
    formula: 'Z = R · H / (1 − H)',
    see: ['impedance', 'wiring-impedance'],
  },
  {
    term: 'Impulse response',
    definition:
      'What the DUT does to an infinitely short click, in the time domain — the inverse transform of its frequency response, and mathematically the same information. It is where arrival times live, so it is where a room’s reflections, a DSP’s latency and a sweep’s own distortion products are visible as separate events.',
    see: ['impulse-response'],
  },
  {
    term: 'Input range',
    definition:
      'The analog attenuation in front of the ADC, in dBV, naming the largest signal that range can accept. It sets the clip point and the noise floor together: too wide wastes resolution and raises the measured floor, too narrow clips.',
    see: ['settings'],
  },
  {
    term: 'Intermodulation distortion',
    aliases: ['IMD', 'IM2', 'IM3', 'SMPTE', 'DIN', 'CCIF'],
    definition:
      'What a nonlinearity makes of two tones played together: sums and differences of their frequencies, which unlike harmonics can land anywhere, including well below both tones. The presets differ in which pair they use and what the result is referenced to — SMPTE and DIN use a low tone and a high one at 4:1 and reference the carrier, CCIF uses two close high tones and references the RMS sum of both.',
    see: ['imd-vs-amplitude'],
  },
  {
    term: 'Kernel',
    aliases: ['taps', 'tap', 'filter length', 'FIR'],
    definition:
      'The stored impulse response a convolution block filters with; its length in samples is its tap count. Longer follows a wanted curve more closely and reaches lower in frequency, and costs proportionally more — the card prints the count and what it delays by.',
    see: ['filter-chain'],
  },
  {
    term: 'Leakage',
    aliases: ['spectral leakage', 'skirt'],
    definition:
      'The spread of a tone into the bins around it, which happens whenever the record does not hold a whole number of cycles of it. The window controls how far it spreads; bin snapping avoids it altogether. Leakage is why a noise floor measured beside a strong unsnapped tone reads far too high.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Linear phase',
    aliases: ['constant group delay'],
    definition:
      'A filter whose phase falls as a straight line against frequency, which is to say it delays every frequency by the same time, so it changes a waveform’s shape only by what its magnitude does. Only a symmetric kernel can manage it, and the Response block is the one kind on the filter canvas that is linear phase. The delay is half the kernel’s length, which is real latency rather than a free lunch.',
    see: ['filter-chain'],
  },
  {
    term: 'Loopback',
    definition:
      'The analyzer’s output wired straight back to its input, with no DUT. It measures the instrument itself, and it is the first thing to do when a result looks wrong: whatever a loopback shows is the floor everything else is measured on top of.',
    see: ['wiring-loopback'],
  },
  {
    term: 'Minimum phase',
    definition:
      'A filter whose phase is the least any causal filter of that magnitude could have, which is what a biquad and any cascade of them is. Its phase is therefore not a free choice: the magnitude decides it, so two minimum-phase filters that measure the same magnitude measure the same phase. A loudspeaker or an amplifier is close to minimum phase over most of its band, which is what makes a pole-zero fit of one mean anything.',
    see: ['filter-chain', 'frequency-response'],
  },
  {
    term: 'Multitone',
    aliases: ['comb', 'TD+N'],
    definition:
      'A stimulus of many tones at once, spread over the band, which tests the whole spectrum in the time one record takes. Distortion and noise show up in the gaps between the tones; TD+N is the power sum over all the resolved gaps, relative to the comb’s total level.',
    see: ['fft-spectrum'],
  },
  {
    term: 'N+D and N−D',
    aliases: ['noise plus distortion', 'noise minus distortion'],
    definition:
      'Two readings of the same record with the fundamental notched out. N+D is everything else there is — noise and distortion together, the same quantity THD+N reports as a ratio. N−D excludes the harmonics as well, leaving the noise alone.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Nichols chart',
    definition:
      'A response drawn as gain in dB against phase in degrees, with frequency walking along the curve. Both stability margins are plain distances on it: how far the curve passes from the point at 0 dB and −180°.',
    see: ['view-nichols'],
  },
  {
    term: 'Noise floor',
    definition:
      'The broadband level a spectrum settles onto between its tones. It is not a single property of the DUT: it moves with the FFT size, the window, the averaging and both attenuator ranges, so two floors are only comparable when those match — or when both are quoted as a density in dBV/√Hz.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Normalized THD',
    aliases: ['nTHD', 'frequency-normalized', 'Temme'],
    definition:
      'A THD figure that references each harmonic to the fundamental level the DUT would have produced at that harmonic’s own frequency, instead of at the fundamental’s. On a DUT whose response rolls off it separates real distortion from the roll-off that is attenuating the harmonics, which is why a conventional THD sweep appears to improve towards the top of the band.',
    see: ['thd-vs-frequency'],
  },
  {
    term: 'Nyquist frequency',
    definition:
      'Half the sample rate — the highest frequency a sampled signal can represent, and where every measurement stops. At 48 kHz it is 24 kHz; at 192 kHz, 96 kHz. Not to be confused with the Nyquist plot, which is a different idea by the same person.',
    formula: 'Nyquist frequency = sample rate / 2',
    see: ['settings'],
  },
  {
    term: 'Nyquist plot',
    definition:
      'A response drawn as one curve in the complex plane — real part across, imaginary part up — with frequency as the parameter that walks along it rather than an axis. What it shows is how close the curve passes to the point −1, which is where a feedback loop would oscillate.',
    see: ['view-nyquist'],
  },
  {
    term: 'Octave',
    definition: 'A factor of two in frequency. The audio band, 20 Hz to 20 kHz, is just under ten octaves.',
  },
  {
    term: 'Output impedance',
    aliases: ['Zout', 'source impedance'],
    definition:
      'The impedance an amplifier presents looking back into its output — the reason its voltage sags when a load is connected. It is measured here by a load step: the same sweep into two different loads, with the impedance solved from the difference in gain.',
    see: ['output-impedance', 'wiring-output-impedance'],
  },
  {
    term: 'Output range',
    definition:
      'The analog attenuation behind the DAC. It is derived from the generator level rather than chosen, because it sets the generator’s own noise floor: parking on the widest range for a quiet tone puts 30 dB of unnecessary noise into every measurement made with it.',
    see: ['settings'],
  },
  {
    term: 'Overlay',
    definition:
      'A stored result drawn behind the live one on the same chart, for comparison. It changes nothing that is measured, and the stored curve keeps whatever settings it was made with — so an overlay is a comparison of two measurements, not of two DUTs, unless those settings matched.',
    see: ['saving'],
  },
  {
    term: 'Peak',
    aliases: ['Pk', 'peak level'],
    definition:
      'The largest instantaneous excursion in the record, as against its RMS. Converters clip on peaks, so this is the number that decides whether a range is wide enough; the readouts report it referenced to an equivalent sine, which is 3.01 dB below the raw peak.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Phase',
    definition:
      'How far a frequency is shifted in time by the DUT, expressed as an angle. It is always relative to something: either the synthetic stimulus, or — with the right channel as reference — the signal on the other input, which is the only way to get a phase that includes the DUT’s real delay.',
    see: ['frequency-response'],
  },
  {
    term: 'Phase delay',
    definition:
      'How long one frequency’s own waveform is delayed, as distinct from the group delay of a band around it: the phase divided by the frequency. For a pure delay the two are equal; for anything with a filter in it they are not.',
    formula: 'phase delay = −φ / ω',
    see: ['frequency-response'],
  },
  {
    term: 'Phase margin',
    definition:
      'How much more phase shift a feedback loop could take before it becomes unstable: the distance from −180°, measured where the loop gain passes 0 dB.',
    see: ['view-nichols', 'view-nyquist'],
  },
  {
    term: 'Pink noise',
    definition:
      'Noise with equal power in every octave, so its spectrum falls 3 dB per octave. It puts more energy at the bottom of the band than white noise does, which suits a measurement whose frequency axis is logarithmic.',
    see: ['impedance'],
  },
  {
    term: 'Pole',
    definition:
      'In a fitted model, a frequency where the response turns downwards — a roll-off, or, when a pole pair is lightly damped, a resonance. Each pole contributes 6 dB per octave of slope and up to 90° of phase. Poles in the right half of the plane mean an unstable model, which in practice usually means the fit was given too high an order.',
    see: ['view-pole-zero'],
  },
  {
    term: 'PSD',
    aliases: ['power spectral density'],
    definition:
      'Power per unit bandwidth, in V²/Hz — the normalisation used for anything spread over frequency, such as noise, as opposed to the amplitude normalisation used for tones. Every stored trace records which of the two produced it, because they are not interchangeable.',
    formula: 'S(f) = 2|X|² / (fs·S2)',
  },
  {
    term: 'Q',
    aliases: ['quality factor', 'damping ratio', 'zeta'],
    definition:
      'How sharp a resonance is: its centre frequency divided by its −3 dB width. High Q is a narrow peak that rings for a long time; Q below about 0.7 does not peak at all. The damping ratio is the same thing inverted.',
    formula: 'Q = f0 / bandwidth = 1 / (2ζ)',
    see: ['view-pole-zero', 'sim-bandpass'],
  },
  {
    term: 'Record',
    aliases: ['block', 'capture'],
    definition:
      'One run of samples of the FFT size, analysed as a unit. Every level, spectrum and distortion figure on screen belongs to one record — or to an average of several — and the time it covers is the FFT size divided by the sample rate.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Reference channel',
    aliases: ['right channel is reference'],
    definition:
      'Measuring the DUT as the ratio of the two inputs — output on the left, the signal actually going in tapped on the right — instead of against the synthetic stimulus. It cancels anything common to both, gives a genuine complex transfer function, and is what the Nyquist, Nichols and pole–zero views need before they can appear at all.',
    see: ['frequency-response', 'wiring-line-level'],
  },
  {
    term: 'Residual',
    aliases: ['THD residual'],
    definition:
      'The waveform with its fundamental subtracted out, drawn on the oscilloscope beside the raw one. A sine is fitted to the whole record and removed, so what is left is the distortion and noise as a shape in time — where crossover notches, clipping flats and hum are immediately recognisable and a spectrum only implies them.',
    see: ['fft-spectrum'],
  },
  {
    term: 'RMS',
    aliases: ['root mean square', 'Vrms'],
    definition:
      'The equivalent steady value of a varying signal — the one that carries the same power. Levels here are RMS unless they say peak, and for a sine the RMS is the peak divided by √2.',
    formula: 'Vrms = Vpeak / √2 (sine)',
  },
  {
    term: 'Sample rate',
    aliases: ['fs'],
    definition:
      'How many samples per second the converters run at: 48, 96, 192, 384 or 768 kHz, of which a QA403 reaches 384 for capture only and a sound card whichever its driver accepts. It sets the measurable band (up to the Nyquist frequency), and with the FFT size it sets both the bin size and how long a record takes.',
    see: ['settings'],
  },
  {
    term: 'Self-resonant frequency',
    aliases: ['SRF'],
    definition:
      'Where a component stops behaving like the component it is: a capacitor’s reactance meets its own series inductance, or an inductor’s meets its winding capacitance, and the impedance turns around. Above it a capacitor is an inductor and an inductor is a capacitor.',
    see: ['impedance'],
  },
  {
    term: 'Single shot',
    aliases: ['SINGLE'],
    definition:
      'Take one record — or one set of averages — and hold it, instead of running continuously. The held capture is what a save stores, and it is the right mode for anything you intend to keep.',
    see: ['getting-started'],
  },
  {
    term: 'SNR',
    aliases: ['signal-to-noise ratio'],
    definition:
      'The fundamental’s level over the noise in the measurement band, in dB, with the fundamental itself notched out of the noise. Like every noise figure it depends on the bandwidth it was taken over and on any weighting applied, so the two have to be quoted with it.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Spectrogram',
    aliases: ['waterfall'],
    definition:
      'Successive spectra stacked in time, newest at the front, so that changes show up as streaks and a steady tone as a ridge. It is a live view of history rather than a measurement of its own. Called a waterfall elsewhere, and still the name the impulse-response screen’s decay surface uses for its own stacked-curve projections.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Stepped sine',
    definition:
      'Measuring a response one tone at a time, moving up the band in steps, instead of sweeping continuously. It is much slower than a chirp and much more literal: every point is its own capture at its own frequency, so nothing is deconvolved and nothing is assumed.',
    see: ['stepped-response'],
  },
  {
    term: 'Stimulus',
    definition:
      'Whatever the generator is playing — one tone, two, a comb, a chirp or noise. The analysis on screen follows from it, which is why the distortion and noise readouts change what they are willing to report when it changes.',
    see: ['fft-spectrum'],
  },
  {
    term: 'THD',
    aliases: ['total harmonic distortion'],
    definition:
      'The harmonics, summed in power, as a fraction of the fundamental — in per cent or in dB. It counts only the harmonics, so it is blind to hum, noise and anything else that is not an integer multiple, and it is only as meaningful as the number of harmonics the measurement band contains.',
    formula: 'THD = √(V2² + V3² + …) / V1',
    see: ['fft-spectrum', 'thd-vs-frequency'],
  },
  {
    term: 'THD+N',
    definition:
      'Everything in the band except the fundamental, as a fraction of the fundamental: harmonics, noise, hum and any spurious tone. It is the stricter figure and the more honest one, and it is dominated by noise at low levels, which is why a THD+N-versus-amplitude curve falls as the drive rises until distortion takes over.',
    see: ['fft-spectrum', 'thd-vs-amplitude'],
  },
  {
    term: 'Thiele–Small parameters',
    aliases: ['fs', 'Re', 'Zmax', 'Qms', 'Qes', 'Qts', 'Mms', 'Cms', 'Vas', 'Bl', 'Sd', 'added mass'],
    definition:
      'The small set of figures that describe a loudspeaker driver’s low-frequency behaviour. One impedance sweep reads the free-air resonance fs, its height Zmax, the voice-coil resistance Re, and the mechanical, electrical and total Q at resonance; a second sweep with a known mass added to the cone gives the moving mass Mms, the suspension compliance Cms, the equivalent air volume Vas and the force factor Bl. They assume one resonance, so a ported box — which has two — does not get them.',
    see: ['impedance'],
  },
  {
    term: 'Tracking error',
    aliases: ['gang tracking', 'potentiometer tracking', 'pot tracking', 'channel balance'],
    definition:
      'How far the two gangs of a stereo volume control disagree at one setting, in dB — here, left minus right, so a positive figure is the left channel louder. Plotted against the attenuation rather than the shaft angle, since the attenuation is what the measurement can read; each point is the mean of the records at that depth, judged against a tolerance down to a depth, ±1 dB to −60 dB by default.',
    see: ['pot-tracking', 'sim-stereo-pot'],
  },
  {
    term: 'Transfer function',
    aliases: ['H(f)', 'H'],
    definition:
      'The complex ratio of output to input at each frequency — magnitude and phase in one number. A gain curve and a phase curve are its two halves, and the Nyquist, Nichols and pole–zero views are three other ways of drawing the same thing.',
    see: ['frequency-response'],
  },
  {
    term: 'Unwrapping',
    aliases: ['phase unwrap'],
    definition:
      'Undoing the 360° jumps that appear when a measured phase runs off the end of its range, so that a response that has turned through several revolutions reads as continuous. It needs a trustworthy phase at every step, which is why bins far below the trace’s peak — where there is no real phase to read — are held rather than unwrapped.',
    see: ['frequency-response'],
  },
  {
    term: 'Weighting',
    aliases: ['A-weighting', 'C-weighting', 'ITU-R 468', 'CCIR', 'ARM', 'RIAA weighting'],
    definition:
      'A filter applied to the noise figures so that a number matches what is audible rather than what is present. A-weighting discounts the extremes of the band heavily, ITU-R 468 follows the ear’s response to noise more closely and peaks near 6.3 kHz, and every curve passes 0 dB at 1 kHz. It changes only the noise-integrated figures — THD, the harmonics and IMD stay unweighted — and a weighted number must always be quoted as such.',
    see: ['fft-spectrum'],
  },
  {
    term: 'White noise',
    definition:
      'Noise with equal power in every hertz, so its spectrum is flat and it sounds bright. Its crest factor is about 12 dB, so its peaks reach far above its RMS.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Window',
    aliases: ['taper', 'Hamming', 'Blackman-Harris', 'Rectangular', 'Kaiser', 'Kaiser 5', 'Kaiser 7'],
    definition:
      'A taper applied to a record before the FFT, so that its two ends meet and a tone does not smear across the whole spectrum. Every window trades the width of a tone’s main lobe against how quickly its skirts fall away; rectangular means no taper at all, which is exactly right when the record already holds a whole number of cycles — as a periodic chirp does — and wrong otherwise. The Kaiser windows are named by their α (β = πα), so Kaiser 5 and Kaiser 7 push the skirts to −120 and −171 dB at 2.28 and 2.68 bins of noise bandwidth — two rungs beyond Blackman-Harris.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Zero',
    definition:
      'In a fitted model, a frequency where the response turns upwards, the counterpart of a pole: 6 dB per octave of rise and up to 90° of phase each. A pole and a zero close together cancel — if the pair changes the response by less than a decibel across the measured band, the fit has spent two roots saying nothing.',
    see: ['view-pole-zero'],
  },
]

/** The letter an entry is filed under in the A–Z listing. */
export function glossaryLetter(entry: GlossaryEntry): string {
  return entry.term.charAt(0).toUpperCase()
}

/** Alphabetical by term, case- and accent-insensitively. */
export function sortedGlossary(entries: GlossaryEntry[] = GLOSSARY): GlossaryEntry[] {
  return [...entries].sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }))
}

/**
 * Whether `entry` answers `query`. Every whitespace-separated word must appear somewhere in the
 * entry — term, aliases, definition or formula — so "phase delay" narrows rather than widening the
 * way an any-word match would, and a search for a term nobody spells out ("nthd", "enbw") still
 * lands on the entry whose definition explains it.
 */
export function glossaryMatches(entry: GlossaryEntry, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = [entry.term, ...(entry.aliases ?? []), entry.definition, entry.formula ?? '']
    .join(' ')
    .toLowerCase()
  return words.every((w) => haystack.includes(w))
}

/** The entries matching `query`, in alphabetical order. An empty query is everything. */
export function filterGlossary(query: string, entries: GlossaryEntry[] = GLOSSARY): GlossaryEntry[] {
  return sortedGlossary(entries).filter((e) => glossaryMatches(e, query))
}

/** The filtered entries grouped under their initial letter, for the A–Z listing. */
export function groupGlossary(query = '', entries: GlossaryEntry[] = GLOSSARY): { letter: string; entries: GlossaryEntry[] }[] {
  const groups: { letter: string; entries: GlossaryEntry[] }[] = []
  for (const entry of filterGlossary(query, entries)) {
    const letter = glossaryLetter(entry)
    const last = groups[groups.length - 1]
    if (last && last.letter === letter) last.entries.push(entry)
    else groups.push({ letter, entries: [entry] })
  }
  return groups
}
