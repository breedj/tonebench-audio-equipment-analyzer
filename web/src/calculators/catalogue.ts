/**
 * Every calculator the launcher offers, as one table.
 *
 * <p>The table is the feature: a calculator is an id, a name, a section, a line of prose, a glyph,
 * an optional figure and a spec, and the dialog is generic over all of it. What that buys is in
 * `catalogue.test.ts` — one loop audits every entry at once, and the thing it catches is the thing
 * that breaks silently: an entry whose section nothing defines (it vanishes from the dialog), a
 * figure nothing draws (a blank well), a relation quantity with no box (a value the reader cannot
 * supply), a default outside its own bounds (a calculator that opens refusing itself).</p>
 *
 * <p>Three calculators will carry a `body` of their own, because a field list cannot describe four
 * colour dropdowns, a wiring picker whose figure follows the choice, or a list of levels with an add
 * button. They are the exception the generic form exists to make rare.</p>
 */
import type { Component } from 'vue'
import type { PanelIconName } from '../panels/panelIcons'
import {
  combFilterCalculator,
  delayDistanceCalculator,
  inverseSquareCalculator,
  speedOfSoundCalculator,
  wavelengthCalculator,
} from './acoustics'
import {
  amplifierPowerCalculator,
  dampingFactorCalculator,
  lPadCalculator,
  sensitivityCalculator,
  speakerArrayCalculator,
  splFromPowerCalculator,
} from './speaker'
import {
  ohmsLawCalculator,
  qBandwidthCalculator,
  reactanceCalculator,
  seriesParallelCalculator,
  timeConstantCalculator,
  voltageDividerCalculator,
} from './electrical'
import type { FigureName } from './figures/figureBox'
import { lcFilterCalculator, rcFilterCalculator } from './filters'
import { rectifierCalculator } from './rectifier'
import {
  amplitudeFormsCalculator,
  dbPowerRatioCalculator,
  dbVoltageRatioCalculator,
  levelSummationCalculator,
  levelUnitsCalculator,
  ratioCalculator,
  thdCalculator,
} from './levels'
import type { CalculatorSectionId } from './sections'
import {
  cathodeBiasCalculator,
  filamentCalculator,
  plateDissipationCalculator,
  psuRippleCalculator,
  transformerCalculator,
} from './tube'
import {
  alignmentCalculator,
  bitDepthCalculator,
  cableCalculator,
  fftSettingsCalculator,
  micHeadroomCalculator,
  micSensitivityCalculator,
  nyquistCalculator,
  resistorColourCalculator,
} from './workshop'
import type { CalculatorSpec } from './spec'

export interface CalculatorEntry {
  /** Stable, kebab-case, and never stored — the launcher's `v-for` key and the tests' handle. */
  id: string
  /** The tile's own name, as the dialog titles itself when it is open. */
  label: string
  section: CalculatorSectionId
  /** One line: the dialog's subtitle while it is open, and the tile's `title=`. */
  blurb: string
  /**
   * The headline formula, shown as a mono pill beside the title and on the tile.
   *
   * <p>One short line — the thing this calculator <em>is</em>, written the way a datasheet writes
   * it. Not derived from `explain.formulas`, whose first line is often a step rather than the
   * headline: the supply-smoothing card's pill is `Vpp = I / (f · C)` while its first formula is
   * the ripple frequency the capacitance is then divided into.</p>
   *
   * <p>Optional, and absent on purpose where a pill would be noise rather than a reminder: a
   * conversion between units is not a formula anybody needs quoting, and Ohm's law has four of
   * them, none of which is the headline.</p>
   */
  formula?: string
  /** The glyph beside the dialog's title while this one is open. */
  icon: PanelIconName
  figure?: FigureName
  spec: CalculatorSpec
  /** For the three whose interface a field list cannot describe. */
  body?: Component
  /**
   * Terms a reader might type that are not in the label.
   *
   * <p>Thirty-six tiles is past what a grid is scanned as, so the launcher carries a filter box, and
   * a filter over labels alone misses every case where the reader knows the unit rather than the
   * calculator — "dBu" and "dBm" are in no label, and the calculator they want is called Level units.</p>
   */
  keywords?: readonly string[]
}

export const CALCULATORS: readonly CalculatorEntry[] = Object.freeze([
  // ---- Levels & ratios ----------------------------------------------------------------------
  Object.freeze({
    id: 'level-units',
    label: 'Level units',
    section: 'levels',
    blurb: 'One amplitude written as volts, millivolts, dBV, dBu, dBm and dBFS.',
    icon: 'ruler',
    spec: levelUnitsCalculator,
    keywords: ['dbv', 'dbu', 'dbm', 'dbfs', 'volts', 'millivolts', 'vrms', 'convert', 'line level'],
  }),

  Object.freeze({
    id: 'amplitude-forms',
    label: 'Vrms, peak and peak-to-peak',
    section: 'levels',
    blurb: 'The three ways a scope and a meter write one amplitude, tied by the crest factor.',
    icon: 'sine',
    figure: 'crest',
    spec: amplitudeFormsCalculator,
    keywords: ['vpp', 'vpk', 'peak to peak', 'crest factor', 'scope', 'rms'],
  }),
  Object.freeze({
    id: 'db-voltage-ratio',
    label: 'dB voltage ratio',
    section: 'levels',
    blurb: 'Gain or loss in decibels from two voltages, or the voltage a gain implies.',
    formula: 'dB = 20·log(Vout / Vin)',
    icon: 'signalOut',
    spec: dbVoltageRatioCalculator,
    keywords: ['gain', 'loss', '20 log', 'attenuation'],
  }),
  Object.freeze({
    id: 'db-power-ratio',
    label: 'dB power ratio',
    section: 'levels',
    blurb: 'The same in watts, where a decibel is ten times the logarithm rather than twenty.',
    formula: 'dB = 10·log(Pout / Pin)',
    icon: 'bars',
    spec: dbPowerRatioCalculator,
    keywords: ['watts', 'gain', '10 log', 'power gain'],
  }),
  Object.freeze({
    id: 'ratio-db-percent',
    label: 'Ratio, decibels and percent',
    section: 'levels',
    blurb: 'A bare factor, a level and a percentage, which are three spellings of one ratio.',
    icon: 'formula',
    spec: ratioCalculator,
    figure: 'ratio-scales',
    keywords: ['times', 'factor', 'percentage', '6 db', 'double'],
  }),
  Object.freeze({
    id: 'thd-percent',
    label: 'Distortion: percent and dBc',
    section: 'levels',
    blurb: 'THD as a percentage against the dBc a harmonic marker reads, and what that is in volts.',
    icon: 'bars',
    spec: thdCalculator,
    figure: 'thd-spectrum',
    keywords: ['thd', 'harmonic', 'dbc', 'distortion', 'sinad'],
  }),
  Object.freeze({
    id: 'level-summation',
    label: 'Adding levels',
    section: 'levels',
    blurb: 'Several levels added, either as uncorrelated sources or as one signal arriving twice.',
    icon: 'steps',
    spec: levelSummationCalculator,
    keywords: ['sum', 'spl', 'add', 'incoherent', 'coherent', '3 db'],
  }),

  // ---- Electrical ---------------------------------------------------------------------------
  Object.freeze({
    id: 'ohms-law',
    label: "Ohm's law",
    section: 'electrical',
    blurb: 'Any two of voltage, current, resistance and power give the other two.',
    icon: 'resistor',
    figure: 'ohms-law',
    spec: ohmsLawCalculator,
    keywords: [
      'watts',
      'power',
      'current',
      'amps',
      'resistance',
      'volts',
      'watt',
      // It answers "what voltage is this many watts into this load", and reports that
      // voltage as a level too -- but nothing in its own label or blurb says so.
      'dbv',
      'voltage from power',
      'volts from watts',
      'level',
    ],
  }),

  Object.freeze({
    id: 'series-parallel',
    label: 'Resistors together',
    section: 'electrical',
    blurb: 'The equivalent of several resistances in series or in parallel.',
    icon: 'component',
    spec: seriesParallelCalculator,
    figure: 'resistors-together',
    keywords: ['parallel', 'series', 'equivalent', 'speaker load', 'combine'],
  }),
  Object.freeze({
    id: 'voltage-divider',
    label: 'Voltage divider',
    section: 'electrical',
    blurb: 'The output of two resistors, loaded and unloaded, and what the load costs.',
    formula: 'Vout = Vin · R2 / (R1 + R2)',
    icon: 'resistor',
    figure: 'divider',
    spec: voltageDividerCalculator,
    keywords: ['attenuator', 'pad', 'probe', 'loading', 'potential divider'],
  }),
  Object.freeze({
    id: 'reactance',
    label: 'Reactance and impedance',
    section: 'electrical',
    blurb: 'What a capacitor, an inductor and a resistance in series come to at one frequency.',
    icon: 'component',
    figure: 'reactance',
    spec: reactanceCalculator,
    keywords: ['xc', 'xl', 'capacitor', 'inductor', 'coil', 'resonance', 'phase'],
  }),
  Object.freeze({
    id: 'time-constant',
    label: 'Time constant and corner',
    section: 'electrical',
    blurb: 'R, C and the corner frequency they make, with the time constant beside them.',
    formula: 'fc = 1 / 2πRC',
    icon: 'stopwatch',
    spec: timeConstantCalculator,
    figure: 'time-constant',
    keywords: ['rc', 'rl', 'tau', 'cutoff', 'coupling capacitor', 'high pass', 'low pass'],
  }),
  Object.freeze({
    id: 'q-bandwidth',
    label: 'Q and bandwidth',
    section: 'electrical',
    blurb: 'Q against bandwidth, and where a resonance’s two corners actually fall.',
    formula: 'Q = f₀ / BW',
    icon: 'gate',
    figure: 'q-bell',
    spec: qBandwidthCalculator,
    keywords: ['resonance', 'bandwidth', 'octaves', 'filter', 'notch', 'peaking'],
  }),
  Object.freeze({
    id: 'rc-filter',
    label: 'RC filter',
    section: 'electrical',
    blurb: 'A first-order low or high pass: R, C and the corner, and the response at a frequency.',
    formula: 'fc = 1 / 2πRC',
    icon: 'component',
    figure: 'rc-filter',
    spec: rcFilterCalculator,
    keywords: ['low pass', 'high pass', 'lowpass', 'highpass', 'first order', 'cutoff', 'corner', 'rc network', '6 db'],
  }),
  Object.freeze({
    id: 'lc-filter',
    label: 'LC filter',
    section: 'electrical',
    blurb: 'A second-order low or high pass into a load: L, C, the corner and the Q the load makes.',
    formula: 'f₀ = 1 / 2π√LC',
    icon: 'gate',
    figure: 'lc-filter',
    spec: lcFilterCalculator,
    keywords: ['low pass', 'high pass', 'lowpass', 'highpass', 'second order', 'crossover', 'butterworth', 'linkwitz', 'bessel', '12 db', 'coil'],
  }),

  // ---- Acoustics ----------------------------------------------------------------------------
  Object.freeze({
    id: 'inverse-square',
    label: 'Inverse square law',
    section: 'acoustics',
    blurb: 'The level at a new distance, from a level measured at a known one.',
    formula: '−6.02 dB per doubling',
    icon: 'target',
    figure: 'inverse-square',
    spec: inverseSquareCalculator,
    keywords: ['spl', 'distance', 'falloff', 'attenuation', '6 db', 'doubling'],
  }),
  Object.freeze({
    id: 'wavelength',
    label: 'Frequency and wavelength',
    section: 'acoustics',
    blurb: 'λ = c / f — any two of frequency, wavelength and the speed of sound.',
    formula: 'λ = c / f',
    icon: 'sine',
    spec: wavelengthCalculator,
    figure: 'wavelength',
    keywords: ['lambda', 'wavelength', 'quarter wave', 'half wave', 'room mode', 'period'],
  }),
  Object.freeze({
    id: 'speed-of-sound',
    label: 'Speed of sound',
    section: 'acoustics',
    blurb: 'The speed in dry air at a given temperature, and the time it takes per metre.',
    formula: 'c = 331.3·√(1 + T/273.15)',
    icon: 'stopwatch',
    spec: speedOfSoundCalculator,
    figure: 'speed-of-sound',
    keywords: ['c', 'temperature', 'delay', 'metres per second', '343'],
  }),
  Object.freeze({
    id: 'delay-distance',
    label: 'Delay and distance',
    section: 'acoustics',
    blurb: 'Milliseconds against metres, for setting a delay or reading one off a measurement.',
    formula: 't = d / c',
    icon: 'clock',
    spec: delayDistanceCalculator,
    figure: 'delay-distance',
    keywords: ['ms', 'metres', 'feet', 'alignment', 'latency', 'samples'],
  }),
  Object.freeze({
    id: 'comb-filter',
    label: 'Comb filtering',
    section: 'acoustics',
    blurb: 'Where one signal arriving twice puts its notches, and how deep they are.',
    formula: 'f_notch = (2n − 1) / 2Δt',
    icon: 'bars',
    figure: 'comb',
    spec: combFilterCalculator,
    keywords: ['reflection', 'notch', 'cancellation', 'phase', 'ripple', 'boundary'],
  }),

  // ---- Loudspeaker & power amp -------------------------------------------------------------
  Object.freeze({
    id: 'sensitivity',
    label: 'Sensitivity and efficiency',
    section: 'speaker',
    blurb: 'A sensitivity figure as a percentage, and what it takes to reach a level.',
    formula: 'η = 10^((S − 112.1) / 10)',
    icon: 'soundcard',
    spec: sensitivityCalculator,
    figure: 'sensitivity',
    keywords: ['efficiency', 'db spl', '1 watt', 'driver', 'percent'],
  }),
  Object.freeze({
    id: 'spl-from-power',
    label: 'Level from power',
    section: 'speaker',
    blurb: 'The level a driver reaches from its sensitivity, the power and the distance.',
    formula: 'L = S + 10·log P − 20·log d',
    icon: 'signalOut',
    spec: splFromPowerCalculator,
    figure: 'spl-from-power',
    keywords: ['spl', 'loudness', 'watts', 'listening distance'],
  }),
  Object.freeze({
    id: 'amplifier-power',
    label: 'Amplifier power needed',
    section: 'speaker',
    blurb: 'The watts a target level needs, with headroom for the peaks on top.',
    formula: 'P = 10^((L + 20·log d + H − S) / 10)',
    icon: 'bars',
    spec: amplifierPowerCalculator,
    figure: 'amplifier-power',
    keywords: ['headroom', 'watts', 'how big', 'sizing', 'peaks'],
  }),
  Object.freeze({
    id: 'speaker-array',
    label: 'Drivers together',
    section: 'speaker',
    blurb: 'The load several drivers present, wired in series strings and those in parallel.',
    formula: 'Z = Z₁ · series / parallel',
    icon: 'component',
    figure: 'array-wiring',
    spec: speakerArrayCalculator,
    keywords: ['series', 'parallel', 'impedance', 'wiring', 'cabinet', '4 ohm'],
  }),
  Object.freeze({
    id: 'damping-factor',
    label: 'Damping factor',
    section: 'speaker',
    blurb: 'An output impedance as a damping factor, and what it costs in level.',
    formula: 'DF = RL / Zout',
    icon: 'resistor',
    spec: dampingFactorCalculator,
    figure: 'damping-factor',
    keywords: ['zout', 'output impedance', 'source impedance', 'df', 'control'],
  }),
  Object.freeze({
    id: 'l-pad',
    label: 'L-pad attenuator',
    section: 'speaker',
    blurb: 'Two resistors that trim a driver while leaving the amplifier its load.',
    icon: 'sliders',
    figure: 'l-pad',
    spec: lPadCalculator,
    keywords: ['attenuator', 'tweeter', 'trim', 'pad', 'resistor', 'crossover'],
  }),

  // ---- Tube amplifier -------------------------------------------------------------------------
  Object.freeze({
    id: 'opt-load',
    label: 'Output transformer load',
    section: 'tube',
    blurb: 'Turns ratio against the load the valves see, and what a different speaker does to it.',
    formula: 'Za = n² · Zs',
    icon: 'component',
    figure: 'opt-load',
    spec: transformerCalculator,
    keywords: ['opt', 'primary', 'secondary', 'reflected', 'turns', 'impedance', 'tap'],
  }),
  Object.freeze({
    id: 'plate-dissipation',
    label: 'Plate dissipation',
    section: 'tube',
    blurb: 'What the plate is dissipating, against what the datasheet allows.',
    formula: 'Pa = Va · Ia',
    icon: 'target',
    spec: plateDissipationCalculator,
    figure: 'plate-dissipation',
    keywords: ['anode', 'valve', 'operating point', 'red plate', 'idle', 'bias'],
  }),
  Object.freeze({
    id: 'cathode-bias',
    label: 'Cathode bias resistor',
    section: 'tube',
    blurb: 'The resistor that biases a valve, and the capacitor that bypasses it.',
    formula: 'Rk = Vk / Ik',
    icon: 'resistor',
    spec: cathodeBiasCalculator,
    figure: 'cathode-bias',
    keywords: ['rk', 'self bias', 'bypass', 'cathode', 'valve'],
  }),
  Object.freeze({
    id: 'rectifier',
    label: 'Rectifier and transformer',
    section: 'tube',
    blurb: 'Pick the rectifier and its filter: the secondary a DC supply needs, or the DC a secondary gives.',
    formula: 'V DC = k · V AC',
    icon: 'plug',
    spec: rectifierCalculator,
    figure: 'rectifier',
    keywords: ['psu', 'power supply', 'half wave', 'full wave', 'bridge', 'centre tap', 'center tap', 'choke input', 'capacitor input', 'hammond', 'diode', 'piv', 'secondary', 'b+'],
  }),
  Object.freeze({
    id: 'psu-ripple',
    label: 'Supply smoothing',
    section: 'tube',
    blurb: 'How much ripple a reservoir capacitor leaves, and at what frequency.',
    formula: 'Vpp = I / (f · C)',
    icon: 'waveform',
    spec: psuRippleCalculator,
    figure: 'psu-ripple',
    keywords: ['hum', 'reservoir', 'rectifier', 'smoothing', 'psu', '100 hz'],
  }),
  Object.freeze({
    id: 'filament-dropper',
    label: 'Heater dropping resistor',
    section: 'tube',
    blurb: 'The series resistor for a heater on too high a supply, and what it dissipates.',
    formula: 'R = (Vs − Vh) / Ih',
    icon: 'component',
    spec: filamentCalculator,
    figure: 'filament-dropper',
    keywords: ['heater', 'filament', '6.3 v', '12.6 v', 'dropper'],
  }),

  // ---- Analyzer & workshop --------------------------------------------------------------------
  Object.freeze({
    id: 'fft-settings',
    label: 'FFT settings',
    section: 'workshop',
    blurb: 'Bin width, record length and noise bandwidth from a rate, a size and a window.',
    formula: 'Δf = fs / N',
    icon: 'bars',
    figure: 'fft-bin',
    spec: fftSettingsCalculator,
    keywords: ['enbw', 'resolution', 'window', 'hann', 'kaiser', 'bin', 'averages'],
  }),
  Object.freeze({
    id: 'nyquist',
    label: 'Nyquist and usable band',
    section: 'workshop',
    blurb: 'How much of a sample rate is actually usable on this analyzer, and how much is not.',
    formula: 'f_N = fs / 2',
    icon: 'rangeX',
    spec: nyquistCalculator,
    figure: 'nyquist',
    keywords: ['sample rate', 'bandwidth', '96 khz', '192 khz', 'aliasing'],
  }),
  Object.freeze({
    id: 'bit-depth',
    label: 'Bit depth',
    section: 'workshop',
    blurb: 'What a number of bits buys in dynamic range, and where the quantisation floor lands.',
    formula: 'DR = 6.02·N + 1.76',
    icon: 'steps',
    spec: bitDepthCalculator,
    figure: 'bit-depth',
    keywords: ['24 bit', '16 bit', 'dynamic range', 'quantisation', 'lsb', 'dither'],
  }),
  Object.freeze({
    id: 'alignment-level',
    label: 'Alignment level',
    section: 'workshop',
    blurb: 'Where a chosen dBFS sits in volts, and how much room is left above it.',
    formula: 'dBV = FS + dBFS',
    icon: 'ruler',
    spec: alignmentCalculator,
    figure: 'alignment-level',
    keywords: ['dbfs', 'headroom', 'minus 18', 'minus 20', 'calibration', 'reference'],
  }),
  Object.freeze({
    id: 'mic-sensitivity',
    label: 'Microphone sensitivity',
    section: 'workshop',
    blurb: 'Millivolts per pascal against dB re 1 V/Pa, and the output at a given level.',
    formula: 'dB = 20·log(S / 1 V/Pa)',
    icon: 'signalIn',
    spec: micSensitivityCalculator,
    figure: 'mic-sensitivity',
    keywords: ['mic', 'mv/pa', 'pascal', '94 db', 'measurement microphone'],
  }),
  Object.freeze({
    id: 'mic-headroom',
    label: 'Microphone headroom',
    section: 'workshop',
    blurb: 'The level at which a microphone and its preamp together run out of room.',
    formula: 'SPL_clip = 94 + Vmax − S − G',
    icon: 'shield',
    spec: micHeadroomCalculator,
    figure: 'mic-headroom',
    keywords: ['max spl', 'clipping', 'preamp', 'overload', 'mic'],
  }),
  Object.freeze({
    id: 'cable',
    label: 'Cable resistance',
    section: 'workshop',
    blurb: 'What a gauge and a length cost in level, and the damping factor they cap.',
    formula: 'R = ρ · 2ℓ / A',
    icon: 'paperclip',
    spec: cableCalculator,
    figure: 'cable',
    keywords: ['awg', 'mm2', 'speaker cable', 'gauge', 'copper', 'wire', 'loss'],
  }),
  Object.freeze({
    id: 'resistor-colour',
    label: 'Resistor colour code',
    section: 'workshop',
    blurb: 'Three to six bands read off as a value, a tolerance and a temperature coefficient.',
    icon: 'resistor',
    figure: 'colour-bands',
    spec: resistorColourCalculator,
    keywords: ['bands', 'colour', 'color', 'stripes', 'parts bin', 'tolerance', '3 band', '4 band', '5 band', '6 band', 'tempco', 'ppm', 'temperature coefficient'],
  }),

]) as readonly CalculatorEntry[]

export function calculatorById(id: string): CalculatorEntry | undefined {
  return CALCULATORS.find((entry) => entry.id === id)
}

/**
 * Whether a calculator answers to what has been typed into the filter box.
 *
 * <p>Matches the label, the blurb and the keywords, case-folded, on every whitespace-separated term
 * — so "level db" finds Level units and "square law" finds the inverse square law. Every term must
 * match something, which is what makes a second word narrow rather than widen.</p>
 *
 * <p>An empty or blank query matches everything, so the grid is whole until something is typed.</p>
 */
export function matchesQuery(entry: CalculatorEntry, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return true

  const haystack = [entry.label, entry.blurb, ...(entry.keywords ?? [])].join(' ').toLowerCase()
  return terms.every((term) => haystack.includes(term))
}
