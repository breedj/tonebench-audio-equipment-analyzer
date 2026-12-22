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
    term: 'AC-coupled',
    aliases: ['AC coupling', 'DC offset'],
    definition:
      'An input that blocks steady (DC) voltage and passes only changing voltage. Both QA403 inputs are AC-coupled. So a DC reading is the analyzer’s own offset and never the DUT’s.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Aggressor',
    definition:
      'In a crosstalk measurement, the channel that you drive with the generator. The other channel, the victim, stays undriven. You measure the leak into it.',
    see: ['crosstalk', 'wiring-crosstalk'],
  },
  {
    term: 'Aliasing',
    aliases: ['fold', 'folding'],
    definition:
      'A signal above half the sample rate that reaches a converter folds back down. It shows up at a lower frequency, where it looks like a real tone. The analyzer filters ahead of its ADC. So you normally see something else: the measurement simply stops at the Nyquist frequency. Raise the sample rate to move that limit up.',
    see: ['settings'],
  },
  {
    term: 'Analyzer',
    definition:
      'The thing that plays and records the signal. It is a QA40x, a sound card, two devices together or the simulator.',
    see: ['settings'],
  },
  {
    term: 'Analyzer floor',
    aliases: ['floor'],
    definition:
      'The smallest signal the analyzer can measure. Its own noise and distortion set it. You cannot measure a DUT that is quieter than this floor. A loopback shows it.',
    see: ['wiring-loopback', 'input-noise'],
  },
  {
    term: 'Annotation',
    definition: 'A note that you draw on a chart. The app saves it with the measurement.',
    see: ['charts'],
  },
  {
    term: 'Attenuator',
    aliases: ['relay', 'range relay'],
    definition:
      'The switched analog gain in front of the ADC and behind the DAC. Relays step it, so input and output ranges come in fixed rungs. Both attenuators set a noise floor. The wider the range, the more of the converter’s span goes on headroom you are not using.',
    see: ['settings'],
  },
  {
    term: 'Autoranging',
    definition:
      'The analyzer picks the input range from what it receives. It steps up when a capture clips. It steps down when the signal is far too quiet. One ladder chooses every range: the measured peak plus 5 dB of headroom, rounded up to the next rung. So a sweep and the hardware never disagree about the right range.',
    see: ['settings'],
  },
  {
    term: 'Averaging',
    aliases: ['Averages', 'average count', 'average'],
    definition:
      'The analyzer analyses several records in a row and averages them, bin by bin, in power. It removes the scatter, not the noise. The floor settles onto its true level instead of flickering several dB either side. A weak tone lost in the flicker becomes readable. The floor itself does not come down. Distortion does not either, because it repeats as steadily as the tone that causes it. A count of 1 means no averaging.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Backups',
    aliases: ['Automatic backups', 'Restore'],
    definition:
      'The copies the app makes of a project file each time it is opened, if the file changed. The newest ten of each project are kept in the app’s own folder; Project ▸ Backups… restores one as a new file.',
    see: ['projects'],
  },
  {
    term: 'Balanced',
    aliases: ['balanced input'],
    definition:
      'A connection that uses both the + and the − connector. The signal is the difference between them. Interference that reaches both wires equally cancels out. A balanced input has two signal wires, hot and cold.',
    see: ['wiring-basics', 'cmrr'],
  },
  {
    term: 'Bandwidth',
    aliases: ['−3 dB', '-3 dB', '±1 dB', 'corner', 'cutoff'],
    definition:
      'The span over which a DUT keeps its level, quoted between two corner frequencies. The −3 dB row is one-sided. It asks where the response has fallen 3 dB below the reference. The ±1 dB row is symmetric. A response 1 dB above the reference is as far from flat as one 1 dB below it.',
    see: ['frequency-response', 'stepped-response'],
  },
  {
    term: 'Bandwidth reference',
    aliases: ['reference level', 'passband median', 'peak reference'],
    definition:
      'The level that the bandwidth corners are measured down from. By default it is the median of the response over a reference band that you choose. Choose a stretch where the DUT is flat. It is not the trace’s maximum. An output transformer’s leakage resonance often sits several dB above the passband. It would put both corners on its own skirts. Peak referencing is still offered. Use it for a DUT whose response is a peak. Examples are a bandpass, a tweeter and a driver’s impedance rise.',
    see: ['frequency-response'],
  },
  {
    term: 'Bin',
    aliases: ['FFT bin', 'resolution', 'bin size'],
    definition:
      'One output of the FFT: the level in a narrow slice of frequency. The bin size spaces the slices evenly. It is the sample rate divided by the FFT size. A longer record gives finer detail and costs time in the same proportion.',
    formula: 'bin size (Hz) = sample rate / FFT size',
    see: ['fft-spectrum'],
  },
  {
    term: 'Bin snapping',
    aliases: ['coherent', 'coherent tone'],
    definition:
      'The generator nudges a requested tone to the nearest exact bin centre. The record then holds a whole number of cycles. A snapped tone leaks almost nothing into its neighbours. That makes its level and its harmonics readable to a hundredth of a dB. It is why a generator asked for 1000 Hz reports a frequency a fraction of a hertz away. That fraction changes with the FFT size.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Biquad',
    aliases: ['IIR', 'second-order section', 'cascade'],
    definition:
      'The two-pole, two-zero section that most blocks on the filter canvas are built from. Only the Response and Impulse blocks are not. A filter’s order is counted in biquads: an 8th-order low-pass is four of them in series. A biquad is recursive, so it carries state. It costs the same few multiplies per sample at any corner. A patch of them is therefore cheap to run, where a long kernel is not.',
    see: ['filter-chain'],
  },
  {
    term: 'BNC',
    definition:
      'The bayonet coaxial connectors on the analyzer’s front panel: four in and four out. Each channel has a + and a −. Both halves of a pair are live inputs. A − input left unterminated picks up hum. Short it to ground with a plug when you use only the +.',
    see: ['wiring-basics'],
  },
  {
    term: 'Bode plot',
    definition:
      'The usual way to draw a frequency response. It plots magnitude in dB and phase in degrees, both against a logarithmic frequency axis. You get two curves with frequency along the bottom. The Nyquist and Nichols views fold the same data into one curve with no frequency axis.',
    see: ['frequency-response', 'view-nyquist'],
  },
  {
    term: 'Bridged (BTL)',
    aliases: ['floating', 'floating output', 'BTL'],
    definition:
      'An amplifier output that drives both speaker terminals. Neither terminal is at ground. The same is true of any floating output, where neither leg is at ground.',
    see: ['wiring-power-amp', 'wiring-line-level'],
  },
  {
    term: 'Burst decay',
    definition:
      'A decay surface that sets every frequency to its own starting level. It counts time in periods of that frequency. This deliberately throws away the frequency response. What is left is how long each frequency rings against its own cycle. Ten cycles of ringing is the same defect at 40 Hz and at 4 kHz.',
    see: ['impulse-response'],
  },
  {
    term: 'Butterworth',
    aliases: ['maximally flat'],
    definition:
      'The low-pass and high-pass alignment used on the filter canvas. Most crossovers and anti-aliasing filters use it too. It is as flat as a filter of its order can be in the passband. It falls 6 dB an octave per order beyond the corner. It is −3 dB at the corner at every order. The alignment fixes the Qs of its sections. So those blocks offer an order and no Q. n/2 identical 0.707 sections make a different filter. It is not an nth-order Butterworth.',
    see: ['filter-chain', 'sim-butterworth'],
  },
  {
    term: 'Calibration standards',
    aliases: ['open', 'short', 'open/short', 'standard', 'open standard', 'short standard'],
    definition:
      'Two captures of the impedance fixture with nothing in it. An open measures the two input channels against each other, plus the fixture’s stray capacitance. A short measures the leads’ own resistance and inductance. Applied to a later measurement, they remove the fixture and leave the part. You capture them once and then trust them. A mislabelled one quietly spoils everything measured afterwards.',
    see: ['impedance', 'wiring-impedance'],
  },
  {
    term: 'Capacitive coupling',
    definition:
      'Leakage through the tiny capacitance between neighbouring wires and tracks. It grows with frequency. It is one cause of crosstalk.',
    see: ['crosstalk'],
  },
  {
    term: 'Capture delay',
    aliases: ['settle time'],
    definition:
      'A settling time. The analyzer waits it out after every change of stimulus and discards that much audio before it analyses anything. It is the DUT’s time constant, not the analyzer’s. Coupling capacitors and transformers ring for tens of milliseconds after a tone steps. Without the wait, that ringing lands at the front of the first record of every sweep point.',
    see: ['settings'],
  },
  {
    term: 'Carrier',
    definition:
      'In an SMPTE or DIN intermodulation pair, the high, small tone f2. The low tone modulates it. The IMD figure is quoted against the carrier.',
    see: ['imd-vs-amplitude'],
  },
  {
    term: 'Chart lines',
    aliases: ['Line colours', 'Line colour', 'Line style'],
    definition:
      'The colour and style each chart line is drawn in. The bench’s own are set in Configuration ▸ Chart lines; one measurement can change a line for itself from the sample on its chart’s legend.',
    see: ['settings', 'fft-spectrum', 'thd-vs-frequency', 'frequency-response', 'impedance', 'cmrr', 'impulse-response', 'oscilloscope'],
  },
  {
    term: 'Checkpoint',
    definition:
      'A final tidy-up that writes all pending changes into the one project file. Export does it for you.',
    see: ['projects'],
  },
  {
    term: 'Chip',
    definition: 'A small rounded box that shows one reading or one switch.',
    see: ['user-interface'],
  },
  {
    term: 'Chirp',
    aliases: ['log sweep', 'sweep', 'exponential sweep'],
    definition:
      'A tone that glides from the bottom of the band to the top. It spends equal time in each octave. It is the stimulus for frequency response, impulse response and impedance. Here it is exactly periodic over the analysis record. So every record holds one whole sweep, however the capture started. That is why the measurement needs no trigger.',
    see: ['frequency-response'],
  },
  {
    term: 'Chunk',
    definition:
      'A small piece of the sample stream. The analyzer sends chunks over USB. The app joins them into blocks and analyses them.',
    see: ['settings'],
  },
  {
    term: 'Clipping',
    definition:
      'A signal that is too big for its range. The top of the wave is cut off, which adds distortion.',
    see: ['settings'],
  },
  {
    term: 'CMRR',
    aliases: ['common-mode rejection ratio'],
    definition:
      'Common-mode rejection ratio. It says, in dB, how much better an input passes differential signals than common-mode ones. Higher is better.',
    see: ['cmrr', 'wiring-cmrr'],
  },
  {
    term: 'Coherence',
    definition:
      'How much of what came back is a real response to what was sent. It runs from 0 to 1 and is computed across several averages. It falls where noise, distortion, a drifting DUT or a DUT that oscillates on its own add to the output. It is the honest companion of the gain curve. A value of 0.999 over the band with a dip in one place says the dip is real. A collapse says the curve there means nothing. With a single average it says nothing, because it is 1 by construction.',
    see: ['frequency-response'],
  },
  {
    term: 'Common mode',
    definition:
      'A signal that drives hot and cold the same way. A good balanced input rejects it.',
    see: ['cmrr', 'wiring-cmrr'],
  },
  {
    term: 'Complex plane',
    definition:
      'A flat map. The real part (Re) runs across it and the imaginary part (Im) runs up it. A complex number is one point on it.',
    see: ['view-nyquist'],
  },
  {
    term: 'Conjugate pair',
    definition:
      'Two roots that mirror each other across the horizontal axis. Real circuits make roots in pairs.',
    see: ['view-pole-zero'],
  },
  {
    term: 'Contour',
    definition:
      'A line joining points of equal level, like a height line on a walking map.',
    see: ['view-s-plane'],
  },
  {
    term: 'Convolution',
    aliases: ['convolved', 'overlap-save'],
    definition:
      'Filtering by multiplying a signal against a stored impulse response, sample by sample, and summing. The Response and Impulse blocks do this. Deconvolving a chirp undoes it. It can realise any response, including ones that no arrangement of biquads can. The price is that the cost grows with the length of the stored response.',
    see: ['filter-chain', 'impulse-response'],
  },
  {
    term: 'Crest factor',
    definition:
      'The ratio of a signal’s peak to its RMS, in dB. A sine is 3.01 dB. White or pink noise is about 12 dB. A multitone comb whose tones add in phase can be far higher. It matters because converters clip on peaks while measurements are quoted in RMS. Two stimuli with the same RMS can drive a DUT very differently.',
    formula: 'crest factor (dB) = 20·log10(peak / RMS)',
  },
  {
    term: 'Critical point',
    definition:
      'The spot where a feedback loop oscillates: gain 0 dB and phase −180°. A phase of −540° or −900° is the same spot, one or more turns on. On the Nyquist plot it is the point −1.',
    see: ['view-nyquist', 'view-nichols'],
  },
  {
    term: 'Crosstalk',
    definition:
      'How much of one channel leaks into the other, in dB, against frequency. You drive one channel and read the other. The point is the difference between them. −90 dB means the idle channel carries a thirty-thousandth of the driven channel’s voltage.',
    see: ['crosstalk', 'wiring-crosstalk'],
  },
  {
    term: 'Cumulative spectral decay',
    aliases: ['CSD', 'waterfall decay'],
    definition:
      'A decay surface built by sliding a window along the impulse response and taking a spectrum at each step. All slices share one reference level. So the front slice still carries the DUT’s frequency response. A resonance shows up as a ridge that is both tall and slow to fall.',
    see: ['impulse-response'],
  },
  {
    term: 'Damping factor',
    aliases: ['DF'],
    definition:
      'An amplifier’s nominal load divided by the size of its output impedance. It restates the same measurement without units. A damping factor of 8 into 8 Ω is an output impedance of 1 Ω.',
    formula: 'DF = nominal load (Ω) / |Zout| (Ω)',
    see: ['output-impedance'],
  },
  {
    term: 'Damping ratio',
    aliases: ['zeta', 'ζ'],
    definition:
      'How quickly a mode dies away. It is the root’s angle from the vertical axis. With ζ = 0 it never dies away. With ζ = 1 it does not ring. It is the other face of Q.',
    formula: 'Q = 1 / (2ζ)',
    see: ['view-pole-zero', 'view-s-plane'],
  },
  {
    term: 'Clock drift',
    definition:
      'How far the input device’s sample clock runs from the output device’s, in parts per million. It is zero when one card does both directions, because there is then one clock. With two cards it is tens to a couple of hundred ppm, which is normal for two ordinary crystals. Two devices can also agree to well under a ppm without sharing a clock. A USB DAC against a QA403 does. The app still corrects such a figure. Tone measurements ignore drift. Anything measured from a chirp reads it as a delay that grows with frequency. That looks like the DUT’s own phase and group delay. It also leaves a join where a chirp record starts, which would read as a narrow dip; the app starts each chirp record at the start of the sweep so the join falls in the silent fade. Measure it with Split (two devices) ▸ Measure the drift.',
    see: ['clock-drift'],
  },
  {
    term: 'ppm',
    definition:
      'Parts per million. One ppm is a millionth, so 100 ppm is 0.01 %. The app uses it for clock drift, where the quantities are too small to read as a percentage. 100 ppm on a 1 kHz tone is a tenth of a hertz.',
  },
  {
    term: 'dB',
    aliases: ['decibel'],
    definition:
      'A decibel is a ratio on a logarithmic scale. +20 dB is a voltage ratio of 10. −20 dB is a ratio of 0.1. The units dBV, dBu, dBc and dBFS are decibels against a stated reference.',
    see: ['guide-decibels'],
  },
  {
    term: 'dBc',
    definition:
      'Decibels relative to the carrier. Here the carrier is the fundamental tone in the same record. A harmonic at −60 dBc is a thousandth of the fundamental’s voltage. The fundamental’s own level does not matter.',
  },
  {
    term: 'dBFS',
    definition:
      'Decibels relative to full scale. 0 dBFS is the largest signal the converter can represent on its current range. It is a relative unit. The same dBFS reading means different volts on different ranges.',
  },
  {
    term: 'dBr',
    definition:
      'Decibels relative to the reference that the measurement uses, normally the fundamental. A THD+N of −80 dBr is 80 dB below the tone. The dBV version of the same readout gives the absolute level instead.',
  },
  {
    term: 'dBu',
    definition:
      'Decibels relative to 0.775 V RMS, the voltage that dissipates 1 mW in 600 Ω. Professional audio uses it. A nominal line level of +4 dBu is 1.23 V. 0 dBu is −2.22 dBV.',
    formula: 'dBu = dBV + 2.2185',
  },
  {
    term: 'dBV',
    definition:
      'Decibels relative to 1 volt RMS. It is the analyzer’s native level unit. 0 dBV is 1 V RMS, −20 dBV is 100 mV and +20 dBV is 10 V.',
    formula: 'dBV = 20·log10(Vrms / 1 V)',
  },
  {
    term: 'dBV/√Hz',
    aliases: ['noise density', 'spectral density', 'nV/√Hz'],
    definition:
      'Noise per unit of bandwidth, so the number does not change with the FFT size. To convert a bin’s level, subtract the equivalent noise bandwidth of that record. The input-referred version also subtracts the DUT’s gain. It then gives the noise of the thing you measure, not of the analyzer’s output.',
    formula: 'dBV/√Hz = dBV − 10·log10(ENBW in Hz)',
    see: ['fft-spectrum'],
  },
  {
    term: 'DC gain',
    definition:
      'The gain that a fitted pole–zero model predicts at zero frequency. No sweep goes there, so it is always an extrapolation. You can trust it when every fitted root lies above the measured band. It is only arithmetic when a root sits below the band. There the model bends through a corner that the measurement never reached.',
    see: ['view-pole-zero'],
  },
  {
    term: 'DCR',
    definition:
      'The DC resistance of a coil. It is the resistance of the wire, as against the coil’s impedance at a test frequency.',
    see: ['impedance'],
  },
  {
    term: 'Decade',
    definition: 'A factor of ten in frequency: 20 Hz to 200 Hz, or 200 Hz to 2 kHz. The audio band is a little over three decades.',
  },
  {
    term: 'Decay',
    definition: 'How a sound fades away after the signal stops.',
    see: ['impulse-response'],
  },
  {
    term: 'Decimation',
    aliases: ['min/max'],
    definition:
      'Reducing a spectrum of many thousands of bins to about two points per screen pixel. The app does this before the spectrum goes to the browser. Each column keeps the highest and the lowest bin it covers. It never keeps the average. An average would flatten the noise floor and could erase a harmonic. The chart draws the maxima as the trace and the minima as the band below it.',
    see: ['charts'],
  },
  {
    term: 'Deconvolution',
    definition:
      'Recovering a DUT’s response from a sweep. You divide what came back by what was sent, bin by bin. It turns a chirp capture into a frequency response. Its by-product is the impulse response: the same division, transformed back into time.',
    see: ['frequency-response', 'impulse-response'],
  },
  {
    term: 'Differential',
    definition:
      'A signal that drives hot and cold in opposite directions. It is the wanted signal of a balanced input.',
    see: ['cmrr', 'wiring-cmrr'],
  },
  {
    term: 'Dissipation factor',
    aliases: ['D', 'tan δ', 'loss tangent'],
    definition:
      'For a capacitor, the ratio of its loss to its reactance at the measured frequency. It is the cotangent of the impedance phase angle. Small is good. A film capacitor is thousandths. An aged electrolytic can be tenths.',
    formula: 'D = ESR / |X|',
    see: ['impedance'],
  },
  {
    term: 'Divider',
    definition: 'Two resistors in series that cut a voltage by a fixed ratio.',
    see: ['wiring-power-amp'],
  },
  {
    term: 'Dock',
    definition: 'To move a tab out of the drawer and put it somewhere else on the screen.',
    see: ['user-interface'],
  },
  {
    term: 'Dropped blocks',
    aliases: ['dropped RX chunks', 'drops'],
    definition:
      'Samples that the app failed to collect from the USB stream. The status bar shows the count, afresh for each acquisition. A non-zero count is a hole spliced out of the waveform. It is not a skipped screen update. It smears tones into skirts and lifts the broadband floor. Measure again any noise or distortion figure from a run that dropped anything.',
    see: ['settings'],
  },
  {
    term: 'Drift',
    definition:
      'In a Monitor run, how far a figure has moved: the newest reading less the first. Clock drift is a different thing.',
    see: ['monitor'],
  },
  {
    term: 'DUT',
    aliases: ['device under test'],
    definition: 'The device under test: whatever is wired between the analyzer’s outputs and its inputs.',
    see: ['wiring-basics'],
  },
  {
    term: 'EIN',
    aliases: ['equivalent input noise'],
    definition:
      'Equivalent input noise: the noise at the input that would produce the noise you see at the output.',
    see: ['input-noise'],
  },
  {
    term: 'ENBW',
    aliases: ['equivalent noise bandwidth', 'noise bandwidth'],
    definition:
      'How wide a bin really is once the window’s shape counts. It is the width of the ideal rectangular filter that would pass the same noise power. A rectangular window gives 1.0 bins and Hann gives 1.5. It converts a bin level into a noise density. The app records it with every stored spectrum.',
    formula: 'ENBW = sample rate · S2 / S1²',
    see: ['fft-spectrum'],
  },
  {
    term: 'ESL',
    aliases: ['equivalent series inductance'],
    definition:
      'A capacitor’s own series inductance, from its leads and windings. It makes the capacitor’s impedance stop falling and start rising again above the self-resonant frequency.',
    see: ['impedance'],
  },
  {
    term: 'ESR',
    aliases: ['equivalent series resistance'],
    definition:
      'The resistive part of a capacitor’s impedance. It is the floor that the |Z| curve flattens onto near resonance. It also turns ripple current into heat.',
    see: ['impedance'],
  },
  {
    term: 'Excess delay',
    definition:
      'The delay that a response still shows after you remove a bulk delay. It belongs to the DUT’s own filtering, not to the fixed propagation time. A curve measured against the synthetic stimulus carries only excess delay. A curve measured against a reference channel carries the physical delay too.',
    see: ['frequency-response'],
  },
  {
    term: 'External input gain',
    aliases: ['Ext. gain'],
    definition:
      'A figure, in dB, that you tell the analyzer about a divider, probe or preamp ahead of its inputs. A 10:1 divider is −20. Everything the screens report is then the DUT’s own level, not the level at the BNC. The range ladder keeps working in the analyzer’s volts, where it belongs.',
    see: ['settings', 'wiring-power-amp'],
  },
  {
    term: 'Extrapolation',
    definition:
      'A figure that a fit produced outside the measured band. The sweep never checked it.',
    see: ['view-pole-zero', 'view-s-plane'],
  },
  {
    term: 'f1 and f2',
    aliases: ['f1', 'f2'],
    definition:
      'The two tones you play for an IMD measurement. f1 is the lower one and f2 is the higher one.',
    see: ['imd-vs-amplitude'],
  },
  {
    term: 'Feedback',
    definition:
      'A circuit that feeds part of the output back to the input, to cut distortion.',
    see: ['view-nyquist', 'view-nichols'],
  },
  {
    term: 'FFT',
    aliases: ['fast Fourier transform', 'spectrum'],
    definition:
      'The transform that turns a record of samples into a spectrum: how much of the signal sits at each frequency. Everything on the spectrum screen comes from one FFT of one record. So does every level, distortion and noise figure beside it.',
    see: ['fft-spectrum'],
  },
  {
    term: 'FFT size',
    aliases: ['N', 'record length', 'points'],
    definition:
      'How many samples go into one transform. It is always a power of two. It fixes both halves of the trade. The bin size is the sample rate divided by it. The time one record takes is it divided by the sample rate. 32768 points at 48 kHz is 1.46 Hz bins and 0.68 s per record.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Fitted model',
    aliases: ['fit', 'model'],
    definition:
      'A formula, H(s), fitted to your measured curve. Its roots are the poles and zeros.',
    see: ['view-pole-zero', 'view-s-plane'],
  },
  {
    term: 'Fixture',
    definition:
      'The reference resistor, the leads and the connectors together, as an impedance measurement uses them.',
    see: ['impedance', 'wiring-impedance'],
  },
  {
    term: 'Flat-top window',
    definition:
      'A window with a deliberately wide, flat main lobe. A tone lands at the right level even when it falls between bins. The price is frequency detail. It is the wrong choice for separating things that are close together. It is unnecessary for a snapped tone.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Fly-out',
    definition: 'A panel that floats over the chart and closes again.',
    see: ['user-interface'],
  },
  {
    term: 'Fractional-octave smoothing',
    aliases: ['1/3 octave', '1/12 octave', '1/24 octave', 'smoothing'],
    definition:
      'Replacing each point of a response with the RMS of everything within a band. The band is a fixed fraction of an octave wide. The proportional width is the same everywhere, so it smooths the bass no harder than the treble. It removes ripple. It also removes real narrow features. A resonance that vanishes at 1/3 octave and reappears at 1/24 was never noise.',
    see: ['frequency-response'],
  },
  {
    term: 'Full scale',
    definition:
      'The largest signal a converter can carry at its current range setting: the level at which a capture clips. The status bar reports it in volts. Anything above it is truncated, not measured. The distortion figures of such a capture describe the analyzer, not the DUT.',
    see: ['settings'],
  },
  {
    term: 'Fundamental',
    definition:
      'The tone that a single-tone analysis locks onto: the loudest thing in the record above 200 Hz. THD, THD+N, SNR and the harmonic table are all quoted against it. Play more than one tone and those figures stop meaning anything. That is why they read n/a on a two-tone or multitone stimulus.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Gain',
    aliases: ['gain (dB)'],
    definition:
      'How much bigger a DUT makes a signal, as a ratio in dB. Positive is amplification. Negative is loss. 0 dB is a straight wire. A gain curve is that ratio against frequency.',
    formula: 'gain (dB) = output (dBV) − input (dBV)',
    see: ['frequency-response'],
  },
  {
    term: 'Gain margin',
    definition:
      'How much more gain a feedback loop could have before it becomes unstable. It is the distance in dB from the loop gain to 0 dB, measured where the phase passes −180°. With the phase margin, it is what the Nyquist and Nichols views are drawn to show.',
    see: ['view-nichols', 'view-nyquist'],
  },
  {
    term: 'Gating',
    aliases: ['gate', 'window (impulse)'],
    definition:
      'Cutting a section out of an impulse response and analysing only that. It removes a room from a loudspeaker measurement: keep the direct sound and discard the later reflections. The cost is resolution. A shorter gate can only resolve wider features, so the low end goes first.',
    see: ['impulse-response'],
  },
  {
    term: 'Generator',
    definition:
      'The analyzer’s signal source. It plays the test signal into the DUT.',
    see: ['getting-started', 'settings'],
  },
  {
    term: 'Ground loop',
    definition:
      'A ring of cable and ground paths that picks up hum from its surroundings.',
    see: ['wiring-basics'],
  },
  {
    term: 'Group delay',
    definition:
      'How long a whole band of frequencies takes to get through the DUT. It is the slope of the phase against frequency, in seconds. It is flat where a filter passes a signal’s shape intact. It peaks near a sharp filter’s corner. The app takes it as a least-squares slope over the smoothing window, not as a difference between neighbouring bins. A hundredth of a degree of phase noise on fine bins is tens of microseconds.',
    formula: 'group delay = −dφ/dω',
    see: ['frequency-response', 'sim-bessel'],
  },
  {
    term: 'Harmonic',
    aliases: ['H2', 'H3', 'D2', 'D3', 'D6+'],
    definition:
      'A component at an exact whole-number multiple of the fundamental. A nonlinearity produces it. The stimulus does not contain it. The second harmonic (D2) is an octave up. The third (D3) is an octave and a fifth. D6+ collects the sixth and everything above it into one figure.',
    see: ['fft-spectrum', 'thd-vs-frequency'],
  },
  {
    term: 'Headroom',
    definition:
      'The gap between a signal’s peak and the point where something clips, in dB. The app chooses ranges to leave 5 dB of it. That is enough to absorb a transient without spending the whole range on air.',
    see: ['settings'],
  },
  {
    term: 'Hann window',
    definition:
      'The default window: a raised cosine taper. It keeps a tone’s skirts narrow and low. That makes harmonics and noise readable around it. Its ENBW is 1.5 bins, so it costs half a bin of frequency resolution.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Hot and cold',
    aliases: ['hot', 'cold'],
    definition:
      'The two signal pins of a balanced input. Hot carries the signal. Cold carries the opposite of it.',
    see: ['cmrr', 'wiring-cmrr'],
  },
  {
    term: 'Hum',
    definition:
      'Interference from the mains wiring, at the mains frequency (50 or 60 Hz) and its multiples.',
    see: ['settings', 'wiring-basics'],
  },
  {
    term: 'Impedance',
    aliases: ['|Z|', 'Z'],
    definition:
      'The ratio of voltage to current at a given frequency. You get a magnitude in ohms and a phase in degrees. Positive phase means the current lags: the part is inductive. Negative means capacitive. Zero means resistive. The app measures it with a known reference resistor in series, reading both ends of it.',
    formula: 'Z = R · H / (1 − H)',
    see: ['impedance', 'wiring-impedance'],
  },
  {
    term: 'Impulse',
    definition: 'A very short, sharp signal. Think of a click.',
    see: ['impulse-response'],
  },
  {
    term: 'Impulse response',
    definition:
      'What the DUT does to an infinitely short click, in the time domain. It is the inverse transform of the frequency response, so it holds the same information. Arrival times live here. A room’s reflections, a DSP’s latency and a sweep’s own distortion products show up as separate events.',
    see: ['impulse-response'],
  },
  {
    term: 'Input range',
    definition:
      'The analog attenuation in front of the ADC, in dBV. It names the largest signal that the range can accept. It sets the clip point and the noise floor together. Too wide wastes resolution and raises the measured floor. Too narrow clips.',
    see: ['settings'],
  },
  {
    term: 'Input-referred',
    definition:
      'A figure stated as if the noise came in at the DUT’s input. You get it by dividing the output noise by the gain, bin by bin.',
    see: ['input-noise'],
  },
  {
    term: 'Interval',
    definition:
      'In a Monitor run, the time from the start of one reading to the start of the next.',
    see: ['monitor'],
  },
  {
    term: 'Intermodulation distortion',
    aliases: ['IMD', 'IM2', 'IM3', 'SMPTE', 'DIN', 'CCIF'],
    definition:
      'What a nonlinearity makes of two tones played together: sums and differences of their frequencies. Unlike harmonics, these can land anywhere, even well below both tones. The presets differ in the pair they use and in what the result is referenced to. SMPTE and DIN use a low and a high tone at 4:1 and reference the carrier. CCIF uses two close high tones and references the RMS sum of both.',
    see: ['imd-vs-amplitude'],
  },
  {
    term: 'Kelvin connection',
    definition:
      'A way to tap the voltage straight at the terminals. Current in the wiring then cannot add error.',
    see: ['wiring-output-impedance', 'wiring-power-amp'],
  },
  {
    term: 'Kernel',
    aliases: ['taps', 'tap', 'filter length', 'FIR'],
    definition:
      'The stored impulse response that a convolution block filters with. Its length in samples is its tap count. Longer follows a wanted curve more closely and reaches lower in frequency. It also costs proportionally more. The card prints the count and the delay.',
    see: ['filter-chain'],
  },
  {
    term: 'Knee',
    definition:
      'The level where a clipping amplifier stops being clean. The THD trace turns up steeply there.',
    see: ['thd-vs-amplitude'],
  },
  {
    term: 'Leakage',
    aliases: ['spectral leakage', 'skirt'],
    definition:
      'The spread of a tone into the bins around it. It happens whenever the record does not hold a whole number of cycles. The window controls how far it spreads. Bin snapping avoids it altogether. Leakage is why a noise floor measured beside a strong unsnapped tone reads far too high.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Level',
    definition:
      'How loud a signal is, in dBV. The gain is the output level minus the input level, in dB.',
    see: ['stepped-response'],
  },
  {
    term: 'Level ladder',
    definition:
      'The list of levels that a sweep steps through, from Start to End.',
    see: ['thd-vs-amplitude'],
  },
  {
    term: 'LHP and RHP',
    aliases: ['LHP', 'RHP', 'left half-plane', 'right half-plane'],
    definition:
      'The left and the right half of the s-plane. A pole in the left half is stable. A pole in the right half grows by itself, like an oscillator.',
    see: ['view-pole-zero', 'view-s-plane'],
  },
  {
    term: 'Line level',
    definition:
      'The normal signal level between audio gear: a volt or so, not amplifier power.',
    see: ['wiring-line-level'],
  },
  {
    term: 'Linear phase',
    aliases: ['constant group delay'],
    definition:
      'A filter whose phase falls as a straight line against frequency. It delays every frequency by the same time. It changes a waveform’s shape only through what its magnitude does. Only a symmetric kernel can do this. The Response block is the one kind on the filter canvas that is linear phase. The delay is half the kernel’s length. That is real latency, not a free lunch.',
    see: ['filter-chain'],
  },
  {
    term: 'Load',
    definition:
      'A resistor on the amplifier’s output. It stands in for a loudspeaker.',
    see: ['output-impedance', 'wiring-output-impedance'],
  },
  {
    term: 'Loop gain',
    definition:
      'What happens to a signal on one trip round a feedback loop: its gain and its phase.',
    see: ['view-nyquist', 'view-nichols'],
  },
  {
    term: 'Loopback',
    definition:
      'The analyzer’s output wired straight back to its input, with no DUT. It measures the instrument itself. Do it first when a result looks wrong. Whatever a loopback shows is the floor that everything else sits on.',
    see: ['wiring-loopback'],
  },
  {
    term: 'Low pass and high pass',
    aliases: ['low-pass filter', 'high-pass filter', 'RC filter', 'LC filter', 'corner frequency', 'crossover'],
    definition:
      'A low pass lets through what is below its corner and cuts what is above it; a high pass does the opposite. One resistor and one capacitor make a first-order filter that falls 6 dB an octave. A coil and a capacitor into a load make a second-order one that falls 12 dB an octave, and the load sets its Q. The RC filter and LC filter calculators work out either.',
    see: ['calculators'],
  },
  {
    term: 'Lower bound',
    definition:
      'A figure that means at least this. A reading that sits on the noise floor gives only a bound on the rejection, not a value.',
    see: ['cmrr'],
  },
  {
    term: 'Magnitude',
    aliases: ['|H|', 'magnitude and phase'],
    definition:
      'The size of a signal, without its phase (its timing). |H| is the size of a voltage ratio. Together, magnitude and phase make one complex value.',
    see: ['frequency-response'],
  },
  {
    term: 'Math channel',
    aliases: ['Math 1', 'Math 2', 'math trace', 'scope math', 'constant', 'offset', 'scale factor'],
    definition:
      'An extra oscilloscope trace computed from the captured waveforms: A − B, A + B, A × B, A ÷ B, −A, dA/dt or ∫A dt. A and B are each an input, or on the two-trace operations one of them can be a number you type, such as L × 10 or L − 0.5.',
    see: ['oscilloscope'],
  },
  {
    term: 'Measured band',
    definition:
      'The stretch of frequency that the plotted curve covers. Only that stretch can speak for the fit.',
    see: ['view-pole-zero', 'view-s-plane'],
  },
  {
    term: 'Measurement',
    definition:
      'A named, saved setup, such as 1 kHz THD at 1 W. It is not a single reading.',
    see: ['getting-started', 'projects', 'saving'],
  },
  {
    term: 'Measurement kind',
    aliases: ['kind', 'type'],
    definition:
      'One of the 16 kinds of measurement you can create. Each kind has its own chapter in this manual.',
    see: ['getting-started'],
  },
  {
    term: 'Merge',
    definition:
      'To add the results of one measurement to a measurement of the same name that already exists.',
    see: ['projects'],
  },
  {
    term: 'Minimum phase',
    definition:
      'A filter whose phase is the least that any causal filter of that magnitude could have. A biquad is minimum phase, and so is any cascade of them. The magnitude decides the phase. Two minimum-phase filters with the same magnitude have the same phase. A loudspeaker or an amplifier is close to minimum phase over most of its band. That is what makes a pole–zero fit of one meaningful.',
    see: ['filter-chain', 'frequency-response'],
  },
  {
    term: 'Moving magnet and moving coil',
    aliases: ['moving magnet', 'moving coil'],
    definition:
      'Two kinds of phono cartridge. A moving magnet gives about 5 mV at 1 kHz. A moving coil gives about 0.5 mV.',
    see: ['input-noise'],
  },
  {
    term: 'Multitone',
    aliases: ['comb', 'TD+N'],
    definition:
      'A stimulus of many tones at once, spread over the band. It tests the whole spectrum in the time one record takes. Distortion and noise show up in the gaps between the tones. TD+N is the power sum over all the resolved gaps, relative to the comb’s total level.',
    see: ['fft-spectrum'],
  },
  {
    term: 'N+D and N−D',
    aliases: ['noise plus distortion', 'noise minus distortion'],
    definition:
      'Two readings of the same record with the fundamental notched out. N+D is everything else: noise and distortion together. THD+N reports the same quantity as a ratio. N−D leaves out the harmonics as well, so only the noise remains.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Natural frequency',
    definition:
      'The distance of a root from the origin, in hertz. The Poles and zeros panel lists it as f.',
    see: ['view-pole-zero', 'view-s-plane'],
  },
  {
    term: 'Network share',
    definition:
      'A folder on another computer that you reach over the network (SMB or NFS).',
    see: ['projects'],
  },
  {
    term: 'Nichols chart',
    definition:
      'A response drawn as gain in dB against phase in degrees, with frequency walking along the curve. Both stability margins are plain distances on it. They show how far the curve passes from the point at 0 dB and −180°.',
    see: ['view-nichols'],
  },
  {
    term: 'Noise floor',
    definition:
      'The broadband level that a spectrum settles onto between its tones. It is not a single property of the DUT. It moves with the FFT size, the window, the averaging and both attenuator ranges. Two floors compare only when those match, or when you quote both as a density in dBV/√Hz.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Nominal impedance',
    definition:
      'The load that a damping factor is quoted against. Specification sheets always use 8 Ω.',
    see: ['output-impedance'],
  },
  {
    term: 'Non-inductive resistor',
    definition:
      'A resistor built so it adds almost no inductance, which is a coil-like effect.',
    see: ['wiring-output-impedance'],
  },
  {
    term: 'Normalized THD',
    aliases: ['nTHD', 'frequency-normalized', 'Temme'],
    definition:
      'A THD figure that references each harmonic to the fundamental level the DUT would produce at that harmonic’s own frequency. The usual figure references the fundamental’s. On a DUT whose response rolls off, this separates real distortion from the roll-off that attenuates the harmonics. That is why a conventional THD sweep seems to improve towards the top of the band.',
    see: ['thd-vs-frequency'],
  },
  {
    term: 'Nyquist frequency',
    aliases: ['Nyquist'],
    definition:
      'Half the sample rate. It is the highest frequency a sampled signal can represent, and where every measurement stops. At 48 kHz it is 24 kHz. At 192 kHz it is 96 kHz. Do not confuse it with the Nyquist plot, which is a different idea by the same person.',
    formula: 'Nyquist frequency = sample rate / 2',
    see: ['settings'],
  },
  {
    term: 'Nyquist plot',
    definition:
      'A response drawn as one curve in the complex plane: real part across, imaginary part up. Frequency walks along the curve and is not an axis. It shows how close the curve passes to the point −1. That is where a feedback loop would oscillate.',
    see: ['view-nyquist'],
  },
  {
    term: 'Octave',
    definition: 'A factor of two in frequency. The audio band, 20 Hz to 20 kHz, is just under ten octaves.',
  },
  {
    term: 'Octave band',
    definition:
      'A slice of the spectrum one octave wide. The next band starts at twice the frequency.',
    see: ['impulse-response'],
  },
  {
    term: 'Order',
    definition:
      'A count. For a filter it is the number of poles, and each pole adds 6 dB per octave of slope. For an intermodulation product it is how many tone multiples it mixes. The product at f2 − f1 is 2nd order. The products at 2·f1 − f2 and 2·f2 − f1 are 3rd order. A fitted model has an order of poles and an order of zeros.',
    see: ['imd-vs-amplitude', 'view-pole-zero'],
  },
  {
    term: 'Output impedance',
    aliases: ['Zout', 'source impedance'],
    definition:
      'The impedance that an amplifier presents looking back into its output. It is why the voltage sags when you connect a load. The app measures it with a load step: the same sweep into two different loads. It solves the impedance from the difference in gain.',
    see: ['output-impedance', 'wiring-output-impedance'],
  },
  {
    term: 'Output range',
    definition:
      'The analog attenuation behind the DAC. The app derives it from the generator level. You do not choose it. It sets the generator’s own noise floor. Parking on the widest range for a quiet tone adds 30 dB of unnecessary noise to every measurement made with it.',
    see: ['settings'],
  },
  {
    term: 'Overlay',
    definition:
      'A stored result drawn behind the live one on the same chart, for comparison. It changes nothing that is measured. The stored curve keeps the settings it was made with. So an overlay compares two measurements, not two DUTs, unless the settings matched.',
    see: ['saving'],
  },
  {
    term: 'Panel',
    definition:
      'A group of settings. Each button on the icon rail opens one.',
    see: ['user-interface'],
  },
  {
    term: 'Pass',
    definition:
      'One walk through all the frequencies. An output impedance measurement makes two passes, one per load.',
    see: ['output-impedance'],
  },
  {
    term: 'Passband',
    definition: 'The flat, useful part of a response, where the DUT passes the signal.',
    see: ['frequency-response'],
  },
  {
    term: 'Passband level',
    definition:
      'In the s-plane view, the median level of the model across the measured band. It is the 0 dB of that view. A +26 dB amplifier and a 0 dB filter therefore draw the same colours.',
    see: ['view-s-plane'],
  },
  {
    term: 'Peak',
    aliases: ['Pk', 'peak level'],
    definition:
      'The largest instantaneous excursion in the record, as against its RMS. Converters clip on peaks. So this number decides whether a range is wide enough. The readouts report it referenced to an equivalent sine, which is 3.01 dB below the raw peak.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Periodic noise',
    aliases: ['PN'],
    definition:
      'Noise that repeats exactly once per record. The impulse response, impedance and frequency response measurements offer it as a stimulus.',
    see: ['impulse-response'],
  },
  {
    term: 'Phase',
    definition:
      'How far the DUT shifts a frequency in time, expressed as an angle. It is always relative to something. That is either the synthetic stimulus or, with the right channel as reference, the signal on the other input. Only the second gives a phase that includes the DUT’s real delay.',
    see: ['frequency-response'],
  },
  {
    term: 'Phase delay',
    definition:
      'How long one frequency’s own waveform is delayed. Group delay is different: it describes a band around the frequency. Phase delay is the phase divided by the frequency. For a pure delay the two are equal. For anything with a filter in it they are not.',
    formula: 'phase delay = −φ / ω',
    see: ['frequency-response'],
  },
  {
    term: 'Phase margin',
    definition:
      'How much more phase shift a feedback loop could take before it becomes unstable. It is the distance from −180°, measured where the loop gain passes 0 dB.',
    see: ['view-nichols', 'view-nyquist'],
  },
  {
    term: 'Phono stage',
    definition:
      'The amplifier stage that boosts a turntable’s tiny signal and applies the RIAA curve, the standard record equalization.',
    see: ['sim-phono-riaa', 'wiring-wow-flutter'],
  },
  {
    term: 'Pin',
    definition:
      'To freeze a reading at one point, so it stays when the pointer moves.',
    see: ['charts', 'user-interface'],
  },
  {
    term: 'Pink noise',
    definition:
      'Noise with equal power in every octave, so its spectrum falls 3 dB per octave. It puts more energy at the bottom of the band than white noise does. That suits a measurement with a logarithmic frequency axis.',
    see: ['impedance'],
  },
  {
    term: 'Pole',
    definition:
      'In a fitted model, a frequency where the response turns downwards. It is a roll-off or, for a lightly damped pole pair, a resonance. Each pole adds 6 dB per octave of slope and up to 90° of phase. A pole in the right half of the plane means an unstable model. In practice that usually means the fit had too high an order.',
    see: ['view-pole-zero'],
  },
  {
    term: 'Potentiometer',
    aliases: ['pot', 'gang', 'wiper'],
    definition:
      'A volume control. Turning the shaft moves a sliding contact, the wiper, along a resistive track. A stereo pot has two tracks, called gangs, on one shaft.',
    see: ['pot-tracking', 'wiring-pot-tracking'],
  },
  {
    term: 'Product',
    aliases: ['intermodulation product'],
    definition:
      'A new tone that the DUT creates by mixing f1 and f2. It sits at a sum or a difference of multiples of them.',
    see: ['imd-vs-amplitude'],
  },
  {
    term: 'Project',
    definition:
      'One .tbench file on disk. It holds your measurements and their results.',
    see: ['getting-started', 'projects', 'saving'],
  },
  {
    term: 'PSD',
    aliases: ['power spectral density'],
    definition:
      'Power per unit bandwidth, in V²/Hz. Use it for anything spread over frequency, such as noise. Tones use the amplitude normalisation instead. Every stored trace records which of the two produced it, because they are not interchangeable.',
    formula: 'S(f) = 2|X|² / (fs·S2)',
  },
  {
    term: 'Q',
    aliases: ['quality factor'],
    definition:
      'How sharp a resonance is: its centre frequency divided by its −3 dB width. A high Q is a narrow peak that rings for a long time. A Q below about 0.7 does not peak at all. The damping ratio is the same thing inverted.',
    formula: 'Q = f0 / bandwidth = 1 / (2ζ)',
    see: ['view-pole-zero', 'sim-bandpass'],
  },
  {
    term: 'Reactance and resistance',
    aliases: ['resistance', 'reactance', 'reactive', 'inductive', 'capacitive'],
    definition:
      'The two parts of an impedance. Resistance (R) turns power into heat. Reactance (X) stores energy in a coil, where X is positive, or in a capacitor, where X is negative. A coil is inductive and its phase is positive.',
    see: ['impedance', 'output-impedance'],
  },
  {
    term: 'Reading',
    definition:
      'One set of figures, taken from a freshly captured record. A Monitor run is a list of readings, one every interval.',
    see: ['monitor'],
  },
  {
    term: 'Record',
    aliases: ['block', 'capture'],
    definition:
      'One run of samples of the FFT size, analysed as a unit. Every level, spectrum and distortion figure on screen belongs to one record, or to an average of several. The time it covers is the FFT size divided by the sample rate.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Rectifier',
    aliases: ['half wave', 'full wave', 'bridge rectifier', 'centre tap', 'center tap', 'choke input', 'capacitor input', 'PIV'],
    definition:
      'The diodes or valve that turn a transformer’s AC into DC. Half wave uses one half of each cycle, full wave both. A full-wave centre-tapped secondary counts as the whole winding. A capacitor after the rectifier charges to the peak; a choke first holds the DC near the average. The Rectifier and transformer calculator works out either end.',
    see: ['calculators'],
  },
  {
    term: 'Reference',
    definition:
      'The signal you divide the output by. In a response measurement it is the sweep or the right input.',
    see: ['frequency-response', 'imd-vs-amplitude'],
  },
  {
    term: 'Reference channel',
    aliases: ['right channel is reference'],
    definition:
      'Measuring the DUT as the ratio of the two inputs. The output goes on the left and the signal actually going in is tapped on the right. The alternative is to measure against the synthetic stimulus. A reference cancels anything common to both channels. It gives a true complex transfer function. The Nyquist, Nichols and pole–zero views need it before they can appear at all.',
    see: ['frequency-response', 'wiring-line-level'],
  },
  {
    term: 'Reference resistor',
    definition:
      'A known resistor in series between the generator and the DUT. The impedance measurement is built on it.',
    see: ['impedance', 'wiring-impedance'],
  },
  {
    term: 'Reflection',
    definition:
      'A late, weaker copy of the sound. It comes, for example, off a wall or a cabinet edge.',
    see: ['impulse-response'],
  },
  {
    term: 'Residual',
    aliases: ['THD residual'],
    definition:
      'The waveform with its fundamental subtracted, drawn on the oscilloscope beside the raw one. The app fits a sine to the whole record and removes it. What is left is the distortion and noise as a shape in time. Crossover notches, clipping flats and hum are easy to recognise there. A spectrum only implies them.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Resonance',
    definition:
      'The frequency where a device swings most freely. For a loudspeaker it is the peak in the bass.',
    see: ['impedance', 'impulse-response'],
  },
  {
    term: 'Result',
    aliases: ['History item'],
    definition:
      'A saved capture or sweep. Results appear in the History tab of the results drawer.',
    see: ['projects', 'saving'],
  },
  {
    term: 'Results drawer',
    aliases: ['drawer'],
    definition:
      'The strip of tabs under the chart. History and Notes are tabs in it.',
    see: ['saving', 'user-interface'],
  },
  {
    term: 'Reverberation time',
    aliases: ['RT60'],
    definition: 'How long a sound takes to fall by 60 dB after the source stops.',
    see: ['impulse-response'],
  },
  {
    term: 'RIAA curve',
    definition:
      'The standard playback curve of a phono stage: lots of bass gain and little treble gain.',
    see: ['sim-phono-riaa', 'input-noise'],
  },
  {
    term: 'Rise time',
    definition:
      'How long an edge takes to climb from 10 % to 90 % of its height.',
    see: ['oscilloscope', 'wiring-oscilloscope'],
  },
  {
    term: 'RMS',
    aliases: ['root mean square', 'Vrms'],
    definition:
      'The equivalent steady value of a varying signal: the one that carries the same power. Levels here are RMS unless they say peak. For a sine, the RMS is the peak divided by √2.',
    formula: 'Vrms = Vpeak / √2 (sine)',
  },
  {
    term: 'Root',
    definition: 'A pole or a zero of a fitted model. Each root is one point on the s-plane.',
    see: ['view-pole-zero'],
  },
  {
    term: 'Run list strip',
    aliases: ['strip'],
    definition:
      'The green bar under the header. It shows where the run list is while a measurement runs.',
    see: ['run-list'],
  },
  {
    term: 's-plane',
    definition:
      'A map of complex frequency s. Across is σ (sigma), how fast a signal grows or dies away. Up is jω, an ordinary sine frequency. Real sine waves live on the vertical line through the middle. A pole or zero is a point on this map.',
    see: ['view-pole-zero', 'view-s-plane'],
  },
  {
    term: 'Sample rate',
    aliases: ['fs'],
    definition:
      'How many samples per second the converters run at: 48, 96, 192, 384 or 768 kHz. A QA403 reaches 384 for capture only. A sound card reaches whichever rates its driver accepts. The rate sets the measurable band, up to the Nyquist frequency. With the FFT size, it sets the bin size and how long a record takes.',
    see: ['settings'],
  },
  {
    term: 'Self-resonant frequency',
    aliases: ['SRF'],
    definition:
      'Where a component stops behaving like the component it is. A capacitor’s reactance meets its own series inductance, or an inductor’s meets its winding capacitance. The impedance then turns around. Above it, a capacitor is an inductor and an inductor is a capacitor.',
    see: ['impedance'],
  },
  {
    term: 'Set level',
    aliases: ['Level mode', 'DUT output voltage', 'DUT output power'],
    definition:
      'A button on the FFT and oscilloscope generators. You name the level or power you want out of the DUT. The button plays the stimulus, reads what comes back and corrects the generator level until the DUT gives it.',
    see: ['fft-spectrum', 'oscilloscope'],
  },
  {
    term: 'Settled',
    definition:
      'In a Monitor run, the time the DUT took to come within the tolerance of its final value for good.',
    see: ['monitor'],
  },
  {
    term: 'Shorting plug',
    definition:
      'A BNC plug with the centre pin joined to the shell. It makes a short circuit.',
    see: ['wiring-basics', 'wiring-crosstalk'],
  },
  {
    term: 'Sideband',
    definition:
      'A product beside a tone. SMPTE reads the sidebands of f2, at f2 ± n·f1.',
    see: ['imd-vs-amplitude'],
  },
  {
    term: 'SINAD',
    definition:
      'Signal over noise and distortion, in dB. It is THD+N turned over, so higher is better.',
    see: ['thd-vs-amplitude'],
  },
  {
    term: 'Sine-equivalent level',
    definition:
      'The level of the one sine whose peak equals the peak of the two-tone pair. Every level on the IMD screen uses it.',
    see: ['imd-vs-amplitude'],
  },
  {
    term: 'Single shot',
    aliases: ['SINGLE'],
    definition:
      'Take one record, or one set of averages, and hold it. The alternative is to run continuously. A save stores the held capture. It is the right mode for anything you intend to keep.',
    see: ['getting-started'],
  },
  {
    term: 'Single-ended',
    definition:
      'A connection that uses only the + connector. The cable shell carries the ground.',
    see: ['wiring-basics'],
  },
  {
    term: 'SNR',
    aliases: ['signal-to-noise ratio'],
    definition:
      'The fundamental’s level over the noise in the measurement band, in dB. The fundamental itself is notched out of the noise. Like every noise figure, it depends on the bandwidth and on any weighting. Quote both with it.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Span',
    definition: 'The highest frequency you measure. A wider span needs a higher sample rate.',
    see: ['frequency-response'],
  },
  {
    term: 'Spectrogram',
    aliases: ['waterfall'],
    definition:
      'Successive spectra stacked in time, newest at the front. Changes show up as streaks. A steady tone shows up as a ridge. It is a live view of history, not a measurement of its own. It is called a waterfall elsewhere. The impulse-response screen’s decay surface still uses that name for its own stacked-curve projections.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Splice',
    definition:
      'A hole in the sample stream with the two sides joined. It looks like a burst of noise in the spectrum.',
    see: ['settings'],
  },
  {
    term: 'Stepped sine',
    definition:
      'Measuring a response one tone at a time, moving up the band in steps. A chirp sweeps continuously instead. Stepped sine is much slower and much more literal. Every point is its own capture at its own frequency. Nothing is deconvolved and nothing is assumed.',
    see: ['stepped-response'],
  },
  {
    term: 'Stimulus',
    definition:
      'Whatever the generator plays: one tone, two, a comb, a chirp or noise. The analysis on screen follows from it. That is why the distortion and noise readouts change what they report when the stimulus changes.',
    see: ['fft-spectrum'],
  },
  {
    term: 'T-piece',
    aliases: ['BNC tee', 'tee'],
    definition: 'A cable splitter. It sends one output to two places.',
    see: ['wiring-reference', 'wiring-oscilloscope'],
  },
  {
    term: 'Test tape',
    aliases: ['test record'],
    definition:
      'A record or tape that carries a known tone at the right speed.',
    see: ['wiring-wow-flutter'],
  },
  {
    term: 'THD',
    aliases: ['total harmonic distortion'],
    definition:
      'The harmonics, summed in power, as a fraction of the fundamental, in per cent or in dB. It counts only the harmonics. It is blind to hum, noise and anything else that is not a whole-number multiple. It is only as meaningful as the number of harmonics inside the measurement band.',
    formula: 'THD = √(V2² + V3² + …) / V1',
    see: ['fft-spectrum', 'thd-vs-frequency'],
  },
  {
    term: 'THD+N',
    definition:
      'Everything in the band except the fundamental, as a fraction of the fundamental. That means harmonics, noise, hum and any spurious tone. It is the stricter figure and the more honest one. Noise dominates it at low levels. That is why a THD+N-versus-amplitude curve falls as the drive rises, until distortion takes over.',
    see: ['fft-spectrum', 'thd-vs-amplitude'],
  },
  {
    term: 'Thermal noise',
    definition:
      'The hiss every resistor makes just by being warm. A bigger resistance makes more of it.',
    see: ['input-noise'],
  },
  {
    term: 'Thiele–Small parameters',
    aliases: ['fs', 'Re', 'Zmax', 'Qms', 'Qes', 'Qts', 'Mms', 'Cms', 'Vas', 'Bl', 'Sd', 'added mass'],
    definition:
      'The small set of figures that describe a loudspeaker driver’s low-frequency behaviour. One impedance sweep reads the free-air resonance fs, its height Zmax and the voice-coil resistance Re. It also reads the mechanical, electrical and total Q at resonance. A second sweep with a known mass added to the cone gives more. They are the moving mass Mms, the suspension compliance Cms, the equivalent air volume Vas and the force factor Bl. All of them assume one resonance. A ported box has two, so it does not get them.',
    see: ['impedance'],
  },
  {
    term: 'Three-head deck',
    definition:
      'A tape deck with separate erase, record and playback heads. It can play back while it records.',
    see: ['wiring-wow-flutter'],
  },
  {
    term: 'Tile',
    definition: 'A large box in the Readouts tab that shows one reading.',
    see: ['user-interface'],
  },
  {
    term: 'Tolerance',
    definition:
      'How near its final value a figure must stay to count as settled. Each figure has its own tolerance.',
    see: ['monitor'],
  },
  {
    term: 'Tone',
    definition:
      'A pure sine wave at one frequency. A point of a stepped measurement is one tone measured once.',
    see: ['stepped-response', 'crosstalk'],
  },
  {
    term: 'Tone dropout',
    aliases: ['tone break', 'dropout', 'suspect point'],
    definition:
      'A short stretch of a record where the tone falls away and then comes back. A sound card can play a millisecond of silence this way without reporting anything. Sweeps and stepped measurements follow the tone’s level through each point’s record, and retake a point whose level dipped by more than a fifth. A point that drops out again on its retake is kept and flagged.',
    see: ['thd-vs-frequency', 'thd-vs-amplitude', 'saving'],
  },
  {
    term: 'Trace',
    definition: 'One curve on a chart. A chart can draw several traces at once.',
    see: ['charts'],
  },
  {
    term: 'Tracking error',
    aliases: ['gang tracking', 'potentiometer tracking', 'pot tracking', 'channel balance'],
    definition:
      'How far the two gangs of a stereo volume control disagree at one setting, in dB. It is left minus right. A positive figure means the left channel is louder. The plot uses the attenuation, not the shaft angle, because the measurement can read the attenuation. Each point is the mean of the records at that depth. The app judges it against a tolerance down to a depth. The default is ±1 dB down to −60 dB.',
    see: ['pot-tracking', 'sim-stereo-pot'],
  },
  {
    term: 'Transfer function',
    aliases: ['H(f)', 'H', 'H(s)'],
    definition:
      'The complex ratio of output to input at each frequency: magnitude and phase in one number. A gain curve and a phase curve are its two halves. The Nyquist, Nichols and pole–zero views are three other ways of drawing the same thing.',
    see: ['frequency-response'],
  },
  {
    term: 'Trash',
    definition:
      'Where deleted measurements and results wait until you put them back, or until they expire.',
    see: ['saving'],
  },
  {
    term: 'Trigger',
    definition:
      'The event that starts a capture. The oscilloscope waits for it before it draws.',
    see: ['oscilloscope', 'wiring-oscilloscope'],
  },
  {
    term: 'Unit circle',
    definition:
      'The circle of radius 1 around the origin of the complex plane. Every point on it has a gain of 1 (0 dB).',
    see: ['view-nyquist'],
  },
  {
    term: 'Unwrapping',
    aliases: ['phase unwrap', 'unwrapped', 'wrapped'],
    definition:
      'Undoing the 360° jumps that appear when a measured phase runs off the end of its range. A response that has turned through several revolutions then reads as continuous. It needs a trustworthy phase at every step. So the app holds bins far below the trace’s peak and does not unwrap them. There is no real phase to read there.',
    see: ['frequency-response', 'view-nichols'],
  },
  {
    term: 'Victim',
    definition:
      'In a crosstalk measurement, the channel that you leave undriven. You measure the leak into it.',
    see: ['crosstalk', 'wiring-crosstalk'],
  },
  {
    term: 'Weighting',
    aliases: ['A-weighting', 'C-weighting', 'ITU-R 468', 'CCIR', 'ARM', 'RIAA weighting'],
    definition:
      'A filter applied to the noise figures so that a number matches what is audible and not what is present. A-weighting discounts the extremes of the band heavily. ITU-R 468 follows the ear’s response to noise more closely and peaks near 6.3 kHz. Every curve passes 0 dB at 1 kHz. It changes only the noise figures. THD, the harmonics and IMD stay unweighted. Always quote a weighted number as weighted.',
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
      'A taper applied to a record before the FFT. Its two ends meet, so a tone does not smear across the whole spectrum. Every window trades the width of a tone’s main lobe against how quickly its skirts fall away. Rectangular means no taper. That is right when the record already holds a whole number of cycles, as a periodic chirp does. It is wrong otherwise. The Kaiser windows are named by their α, where β = πα. Kaiser 5 and Kaiser 7 push the skirts to −120 and −171 dB. Their noise bandwidths are 2.28 and 2.68 bins. That is two rungs beyond Blackman-Harris.',
    see: ['fft-spectrum'],
  },
  {
    term: 'Wiring group',
    aliases: ['group', 'wiring'],
    definition:
      'Measurements in a run list that share one wiring. They run together, so you cable the bench once for the whole group.',
    see: ['run-list'],
  },
  {
    term: 'Wow and flutter',
    aliases: ['wow', 'flutter'],
    definition:
      'Changes in playback speed that make a steady tone wander in pitch. Slow changes are wow. Fast changes are flutter. The measurement splits them near 6 Hz.',
    see: ['wow-flutter', 'wiring-wow-flutter'],
  },
  {
    term: 'Zero',
    definition:
      'In a fitted model, a frequency where the response turns upwards. It is the counterpart of a pole: 6 dB per octave of rise and up to 90° of phase each. A pole and a zero close together cancel. Suppose the pair changes the response by less than a decibel across the measured band. Then the fit has spent two roots saying nothing.',
    see: ['view-pole-zero'],
  },
  {
    term: 'Zoom',
    definition: 'To narrow the chart window to a smaller stretch, to look closer.',
    see: ['charts'],
  },
  {
    term: 'VU meter',
    aliases: ['VU', 'volume unit', 'volume units', 'level meter'],
    definition:
      'The classic needle meter that shows the average level of a signal. It takes 300 ms to reach a new level, so it follows loudness and misses short peaks. 0 VU is usually +4 dBu (1.228 V). On the FFT screen’s Meters tab, switched on in the chart’s View menu.',
    see: ['level-meters'],
  },
  {
    term: 'Goniometer',
    aliases: ['stereo image', 'stereo picture', 'phase meter'],
    definition:
      'A round display that shows how loud a stereo signal is in each direction: mono at the top, left and right at the sides, and out-of-phase sound at the bottom. It shows a reversed lead or a missing channel at a glance. On the FFT screen’s Goniometer tab, switched on in the chart’s View menu.',
    see: ['goniometer'],
  },
  {
    term: 'Correlation',
    aliases: ['correlation meter', 'correlator'],
    definition:
      'A number from −1 to +1 that says how alike two channels are. +1 means the same signal, 0 means nothing in common, and −1 means the same signal inverted on one of them. Two channels near −1 cancel when they are added to mono. It is on the FFT screen’s Goniometer tab.',
    see: ['goniometer'],
  },
  {
    term: 'Mid and side',
    aliases: ['mid', 'side', 'M/S'],
    definition:
      'Two ways of adding a stereo pair. Mid is half the sum of left and right: what you hear in mono. Side is half the difference: what mono loses.',
    see: ['goniometer'],
  },
  {
    term: 'Programme meter (PPM)',
    aliases: ['programme meter', 'program meter', 'peak programme meter', 'quasi-peak'],
    definition:
      'The broadcaster’s level meter. It rises in about 10 ms and falls slowly, so the peaks of music and speech can be read. The BBC, EBU, DIN and Nordic meters differ in their scale and a little in their speed. On the FFT screen’s Meters tab, switched on in the chart’s View menu.',
    see: ['level-meters'],
  },
  {
    term: 'Dynamic range',
    aliases: ['AES17', 'DR', 'dynamic range (AES17)'],
    definition:
      'The AES17 figure: the DUT’s full scale over the noise and distortion left when a tone 60 dB below full scale is taken out. Unlike an SNR taken in silence, it catches noise that rises with signal and a gate that shuts on silence. Read on the FFT screen’s Dynamic range tab, switched on in the chart’s View menu.',
    see: ['dynamic-range', 'fft-spectrum'],
  },
  {
    term: 'Gain linearity',
    aliases: ['linearity', 'gain compression'],
    definition:
      'How far a DUT’s gain moves as the level changes, against its gain at a reference level. A flat trace is a linear stage. Read on the THD vs amplitude screen.',
    see: ['thd-vs-amplitude'],
  },
  {
    term: 'Maximum output',
    aliases: ['max output', 'maximum output power', 'clipping point', 'rated power'],
    definition:
      'The highest level a DUT reaches before its THD+N crosses a limit, such as 1 %: the usual way an amplifier’s power is rated. Read on the THD vs amplitude screen.',
    see: ['thd-vs-amplitude'],
  },
  {
    term: 'Noise modulation',
    aliases: ['noise modulation tab', 'one-third-octave noise'],
    definition:
      'Noise that changes with the signal level, so it is heard as a hiss that breathes with the music. Read on the THD vs amplitude screen: the noise in each one-third-octave band at every level, compared with how far noise alone would scatter.',
    see: ['thd-vs-amplitude'],
  },
  {
    term: 'Polarity',
    aliases: ['absolute polarity', 'inverted', 'phase inversion', 'polarity check'],
    definition:
      'Whether a DUT passes a positive-going signal as positive-going (Normal) or flips it (Inverted). Read on the impulse response screen from the sign of the impulse’s largest swing. A DUT that rings swings both ways by nearly as much and reads Unclear.',
    see: ['impulse-response'],
  },
  {
    term: 'Simulation import',
    aliases: ['LTspice', 'QSpice', 'SPICE', '.raw', '.qraw', 'Import sim'],
    definition:
      'Reading an LTspice or QSpice run into a measurement as a stored result, so a simulated circuit can be drawn beside the measured one. A .tran run goes to the FFT, THD and oscilloscope screens, an .ac run to the response and impedance screens. Press Import sim on the History tab.',
    see: ['simulation-import'],
  },
  {
    term: 'PSRR',
    aliases: ['power-supply rejection', 'power supply rejection ratio', 'ripple', 'ripple rejection', 'supply ripple'],
    definition:
      'Power-supply rejection: how much of the ripple on a supply rail an amplifier keeps off its output, in dB. Read on the FFT screen’s Ripple tab, with the output on one input and the rail, through a probe, on the other. Switch the tab on in the chart’s View menu.',
    see: ['psrr', 'fft-spectrum'],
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
