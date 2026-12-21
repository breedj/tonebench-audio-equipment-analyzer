/**
 * Analyzer settings, digital levels, microphones and the parts bin.
 *
 * <p>Four of these close a loop with the app itself — the FFT settings, the usable band, the
 * alignment level and the microphone pair are the arithmetic behind figures the measurement screens
 * report — so where this app has a convention of its own, these carry it rather than the textbook's.
 * The usable band is the clearest case: 0.94 of Nyquist is <em>measured</em> on a QA403, not a rule
 * of thumb, and is the figure this analyzer's own documentation quotes.</p>
 */
import { formatFftSize } from '../metrics'
import { convertAll, type ConvertUnit } from './solve/convert'
import type { WindowRecipe } from './figures/windowShape'
import type { CalcFieldOption, CalculatorSpec } from './spec'

// ---------------------------------------------------------------------------------------------
// FFT settings
// ---------------------------------------------------------------------------------------------

/**
 * Each window's equivalent noise bandwidth, in bins.
 *
 * <p>ENBW is what turns a bin reading into a noise density, and it is a property of the window
 * rather than of the transform — a Hann window spreads a tone over 1.5 bins' worth of noise
 * whatever the record length. The two Kaiser figures are this app's own convention, where the name
 * carries alpha and beta is pi times it: "Kaiser 7" is 2.6849 bins, not the 1.36 that reading the
 * name as beta would give.</p>
 *
 * <p><b>This is the analyzer's own list, in the analyzer's own order, and it must stay that way.</b>
 * `WindowType` names exactly these seven and the FFT screen offers exactly these seven in this
 * order; a calculator offering an eighth is offering a setting the analyzer cannot be put into.
 * It listed a plain Blackman for a day, which the DSP has never had.</p>
 *
 * <p>The cosine-sum figures are computed from `Window.cs`'s own coefficients — for a periodic
 * cosine-sum window ENBW is `(a₀² + ½·Σaₖ²) / a₀²`, independent of length — and the two Kaiser
 * figures are the ones `WindowTests.Kaiser_HasTheEnbwOfTheAlphaTimesPiConvention` pins.</p>
 */
export interface WindowEntry {
  label: string
  /** The analyzer's own figure, kept as a constant and used as the oracle — see below. */
  enbw: number
  /**
   * How the window is generated, which is `Window.cs`'s own recipe.
   *
   * <p><b>Carried so the figure can draw the window that was chosen.</b> The card's picture is a
   * main lobe with a brick wall across it of the same area, and it drew a Hann lobe whatever this
   * list said — so Flat Top was labelled correctly and drawn as a curve a third its width. A
   * shape cannot come from a table of paths, because the shape is the claim.</p>
   *
   * <p>`enbw` above is <b>not</b> derived from it: those seven figures are the analyzer's, pinned
   * on the C# side, and are what the app must show. The recipe is checked <em>against</em> them by
   * `windowShape.test.ts`, which is the standing arrangement for anything implemented twice here
   * — so a wrong coefficient fails a test rather than drawing a plausible curve.</p>
   */
  recipe: WindowRecipe
}

export const WINDOW_ENBW: readonly WindowEntry[] = Object.freeze([
  Object.freeze({ label: 'Rectangular', enbw: 1, recipe: { cosine: [1] } }),
  Object.freeze({ label: 'Hann', enbw: 1.5, recipe: { cosine: [0.5, 0.5] } }),
  Object.freeze({ label: 'Hamming', enbw: 1.362826, recipe: { cosine: [0.54, 0.46] } }),
  Object.freeze({
    label: 'Blackman-Harris',
    enbw: 2.004353,
    recipe: { cosine: [0.35875, 0.48829, 0.14128, 0.01168] },
  }),
  Object.freeze({ label: 'Kaiser 5', enbw: 2.283048, recipe: { kaiserAlpha: 5 } }),
  Object.freeze({ label: 'Kaiser 7', enbw: 2.684814, recipe: { kaiserAlpha: 7 } }),
  Object.freeze({
    label: 'Flat Top',
    enbw: 3.770246,
    recipe: { cosine: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368] },
  }),
])

/** The sample rates this analyzer offers, as the acquisition panel lists them. */
const SAMPLE_RATES: readonly CalcFieldOption[] = Object.freeze([
  Object.freeze({ value: 48000, label: '48 kHz' }),
  Object.freeze({ value: 96000, label: '96 kHz' }),
  Object.freeze({ value: 192000, label: '192 kHz' }),
  Object.freeze({ value: 384000, label: '384 kHz' }),
])

/**
 * The nine sizes the FFT screen offers, labelled through the app's own `formatFftSize` rather than
 * a second spelling of the same rule — binary-K, so 131072 reads as 128k.
 */
const FFT_SIZES: readonly CalcFieldOption[] = Object.freeze(
  [4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576].map((size) =>
    Object.freeze({ value: size, label: formatFftSize(size) }),
  ),
)

export const fftSettingsCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'bin width = sample rate / FFT size',
      'record length = FFT size / sample rate',
      'ENBW in hertz = bin width × ENBW in bins',
      'total time = record length × averages',
    ],
    text: 'Resolution and time are the same setting seen from two sides: a longer record buys finer bins and costs exactly that much more time. The window decides how much noise one bin gathers — its equivalent noise bandwidth — which is the figure a noise density is divided by, and it is a property of the window rather than of the record length.',
    source: 'The two Kaiser windows are named by their alpha, as the rest of this application names them, so Kaiser 7 is 2.6849 bins. Read as a beta it would be 1.36, which is a different window entirely.',
  },
  fields: [
    { id: 'sampleRateHz', label: 'Sample rate', default: 192000, options: SAMPLE_RATES },
    {
      id: 'fftSize',
      label: 'FFT size',
      default: 65536,
      options: FFT_SIZES,
      // A ladder whose step is a ratio, so the buttons say which ratio: each press is twice the
      // resolution and twice the time, which is the whole trade this card is read for.
      control: 'stepper',
      stepLabels: ['÷2', '×2'],
      note: 'Each step doubles the resolution and the time.',
    },
    {
      id: 'windowIndex',
      label: 'Window',
      default: 1,
      // Tiles rather than a dropdown: the bandwidth is the figure the choice turns on, and in a
      // dropdown all seven of them are behind a press. Here they are on screen with the shapes.
      control: 'tiles',
      options: WINDOW_ENBW.map((entry, index) => ({
        value: index,
        label: entry.label,
        badge: `${entry.enbw.toFixed(3)} bins`,
      })),
      help: 'Decides the equivalent noise bandwidth, which is what turns a bin into a density.',
    },
    {
      id: 'averages',
      symbol: 'n', tone: 'green',
      label: 'Averages',
      default: 1,
      step: 1,
      min: 1,
      max: 64,
      help: 'How many records are averaged, for the time a measurement takes.',
    },
  ],
  results: [
    { id: 'binWidthHz', tone: 'blue', label: 'Bin width', format: 'hz', primary: true },
    { id: 'recordS', tone: 'slate', label: 'One record lasts', format: 'si', unit: 's' },
    { id: 'enbwHz', tone: 'green', label: 'Equivalent noise bandwidth', format: 'hz' },
    { id: 'enbwBins', tone: 'green', label: 'Which is in bins', format: 'fixed4' },
    { id: 'totalS', tone: 'slate', label: 'The whole measurement takes', format: 'si', unit: 's' },
    { id: 'binsBelow20k', tone: 'slate', label: 'Bins below 20 kHz', format: 'int' },
  ],
  evaluate(values) {
    const { sampleRateHz, fftSize, averages } = values
    const window = WINDOW_ENBW[Math.round(values.windowIndex)] ?? WINDOW_ENBW[1]
    if (!(sampleRateHz > 0) || !(fftSize > 0)) {
      return {
        binWidthHz: null,
        recordS: null,
        enbwHz: null,
        enbwBins: null,
        totalS: null,
        binsBelow20k: null,
      }
    }
    const binWidthHz = sampleRateHz / fftSize
    const recordS = fftSize / sampleRateHz
    return {
      binWidthHz,
      recordS,
      enbwHz: binWidthHz * window.enbw,
      enbwBins: window.enbw,
      totalS: recordS * Math.max(1, Math.round(averages)),
      binsBelow20k: Math.floor(20000 / binWidthHz),
    }
  },
  note: () =>
    'A longer record buys resolution and costs time. The window decides how much noise one bin gathers, which is what a density figure is divided by.',
}

// ---------------------------------------------------------------------------------------------
// Nyquist and the usable band
// ---------------------------------------------------------------------------------------------

/**
 * How much of a sample rate is actually usable.
 *
 * <p><b>0.94 of Nyquist is measured on this hardware, not a rule of thumb.</b> The QA403's input
 * reads flat to within a decibel up to about 94 % of its own Nyquist and then dives in the last few
 * per cent — that is the ADC's digital decimation filter, which moves with the rate rather than
 * sitting at a fixed frequency. 90 kHz at 192 kS/s and 180 kHz at 384.</p>
 */
export const USABLE_FRACTION_OF_NYQUIST = 0.94

export const nyquistCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'Nyquist = sample rate / 2',
      'usable ≈ 0.94 × Nyquist',
      'bins in the spectrum = FFT size / 2 + 1',
    ],
    text: 'Nyquist is the highest frequency a sample rate can represent at all. The usable band is lower, because the converter′s own anti-alias filter has to get from passband to stopband somewhere — and on this hardware that happens in the last few per cent.',
    source: 'The 94 % is measured on a QA403: the input is flat to within a decibel up to about there and then dives. That corner is the ADC′s digital decimation filter, so it moves with the sample rate rather than sitting at a fixed frequency — 90 kHz at 192 kS/s and 180 kHz at 384.',
  },
  fields: [
    { id: 'sampleRateHz', label: 'Sample rate', default: 192000, options: SAMPLE_RATES },
    { id: 'fftSize', label: 'FFT size', default: 65536, options: FFT_SIZES },
  ],
  results: [
    { id: 'nyquistHz', tone: 'slate', label: 'Nyquist', format: 'hz', primary: true },
    { id: 'usableHz', tone: 'green', label: 'Usable to about', format: 'hz' },
    { id: 'binWidthHz', tone: 'blue', label: 'Bin width', format: 'hz' },
    { id: 'recordS', tone: 'slate', label: 'Record length', format: 'si', unit: 's' },
    { id: 'bins', tone: 'slate', label: 'Bins in the spectrum', format: 'int' },
  ],
  evaluate(values) {
    const { sampleRateHz, fftSize } = values
    if (!(sampleRateHz > 0) || !(fftSize > 0)) {
      return { nyquistHz: null, usableHz: null, binWidthHz: null, recordS: null, bins: null }
    }
    const nyquistHz = sampleRateHz / 2
    return {
      nyquistHz,
      usableHz: nyquistHz * USABLE_FRACTION_OF_NYQUIST,
      binWidthHz: sampleRateHz / fftSize,
      recordS: fftSize / sampleRateHz,
      bins: fftSize / 2 + 1,
    }
  },
  note: () =>
    'The usable figure is measured on a QA403: flat to within a decibel to about 94 % of Nyquist, then a cliff in the last few per cent.',
}

// ---------------------------------------------------------------------------------------------
// Bit depth
// ---------------------------------------------------------------------------------------------

/**
 * What a number of bits buys, and what it does not.
 *
 * <p>`6.02n + 1.76` dB is the theoretical signal-to-quantisation-noise of an ideal converter on a
 * full-scale sine, and the 1.76 is the sine's own crest factor rather than anything about the
 * converter. Real converters fall well short — a very good 24-bit ADC manages about 120 dB against
 * the 146 the arithmetic promises — because their analog noise floor arrives long before the
 * quantisation does.</p>
 */
export const bitDepthCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'dynamic range = 6.02 n + 1.76  dB',
      'quantisation floor = full scale − dynamic range',
      'one LSB = full-scale peak-to-peak / 2ⁿ',
    ],
    text: 'Each bit doubles the number of steps, which is 6.02 dB. The 1.76 dB on the end is the crest factor of the full-scale sine the figure is quoted for, not anything about the converter. Dither trades a little of this range for the removal of quantisation distortion, which is almost always the better bargain.',
    source: 'An ideal converter. A very good real 24-bit ADC manages about 120 dB against the 146 the arithmetic promises, because its analog noise floor arrives long before the quantisation does.',
  },
  fields: [
    {
      id: 'bits',
      label: 'Bit depth',
      default: 24,
      options: [8, 12, 16, 20, 24, 32].map((bits) => ({ value: bits, label: `${bits} bit` })),
    },
    {
      id: 'fullScaleDbv',
      symbol: 'FS', tone: 'red',
      label: '0 dBFS is',
      unit: 'dBV',
      default: 18,
      step: 'any',
      help: 'So the quantisation floor can be given as a level you could look for.',
    },
  ],
  results: [
    { id: 'dynamicRangeDb', tone: 'green', label: 'Dynamic range', format: 'fixed2', unit: 'dB', primary: true },
    { id: 'floorDbv', tone: 'green', label: 'Quantisation floor', format: 'fixed2', unit: 'dBV' },
    { id: 'lsbV', tone: 'blue', label: 'One least-significant bit', format: 'si', unit: 'V' },
    { id: 'steps', tone: 'slate', label: 'Steps in all', format: 'int' },
  ],
  evaluate(values) {
    const bits = Math.round(values.bits)
    if (!(bits > 0)) return { dynamicRangeDb: null, floorDbv: null, lsbV: null, steps: null }

    const dynamicRangeDb = 6.0206 * bits + 1.7609
    const fullScaleV = Math.pow(10, values.fullScaleDbv / 20)
    return {
      dynamicRangeDb,
      floorDbv: values.fullScaleDbv - dynamicRangeDb,
      // Full scale is the peak, so the step is the whole peak-to-peak swing over the code count.
      lsbV: (fullScaleV * Math.SQRT2 * 2) / Math.pow(2, bits),
      steps: Math.pow(2, bits),
    }
  },
  note: () =>
    'An ideal converter on a full-scale sine. A real 24-bit ADC reaches about 120 dB, because its analog noise floor arrives long before the quantisation does.',
}

// ---------------------------------------------------------------------------------------------
// Alignment level
// ---------------------------------------------------------------------------------------------

/**
 * Where a chosen alignment level sits in analog volts, and how much room is left above it.
 *
 * <p>The question every digital interface raises once: a studio aligns to −18 or −20 dBFS, the
 * analyzer reads dBV, and the two have to be pinned to each other before any level means anything.
 * The headroom is the half that gets forgotten — an alignment at −18 dBFS leaves exactly 18 dB
 * before the converter clips, whatever the analog level is.</p>
 */
export const alignmentCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'alignment in dBV = full scale in dBV + alignment in dBFS',
      'headroom = −alignment in dBFS',
    ],
    text: 'An alignment level pins the digital scale to the analog one: it says which analog level the studio treats as nominal, and everything above it is headroom. The headroom is simply the alignment read as a positive number — aligning at −18 dBFS leaves 18 dB before the converter clips, whatever the analog level happens to be. −18 and −20 dBFS are the two common conventions.',
  },
  fields: [
    {
      id: 'fullScaleDbv',
      symbol: 'FS', tone: 'red',
      label: '0 dBFS is',
      unit: 'dBV',
      default: 18,
      step: 'any',
      help: 'The analog level that reads full scale. A QA403 on its 18 dBV input range is 18.',
    },
    {
      id: 'alignmentDbfs',
      symbol: 'dBFS', tone: 'blue',
      label: 'Align at',
      unit: 'dBFS',
      default: -18,
      step: 'any',
      max: 0,
      help: 'The reference level in the digital domain. −18 and −20 dBFS are the two conventions.',
    },
  ],
  results: [
    { id: 'alignmentDbv', tone: 'blue', label: 'Which is', format: 'fixed3', unit: 'dBV', primary: true },
    { id: 'alignmentDbu', tone: 'blue', label: 'In dBu', format: 'fixed3', unit: 'dBu' },
    { id: 'alignmentVrms', tone: 'blue', label: 'In volts', format: 'si', unit: 'V' },
    { id: 'headroomDb', tone: 'amber', label: 'Headroom above it', format: 'fixed2', unit: 'dB' },
    { id: 'clipDbv', tone: 'red', label: 'Clipping at', format: 'fixed3', unit: 'dBV' },
  ],
  evaluate(values) {
    const { fullScaleDbv, alignmentDbfs } = values
    const alignmentDbv = fullScaleDbv + alignmentDbfs
    return {
      alignmentDbv,
      alignmentDbu: alignmentDbv + 20 * Math.log10(1 / 0.775),
      alignmentVrms: Math.pow(10, alignmentDbv / 20),
      headroomDb: -alignmentDbfs,
      clipDbv: fullScaleDbv,
    }
  },
  refusal(values) {
    if (values.alignmentDbfs > 0) {
      return 'An alignment level is at or below full scale. Enter it as a figure at or below zero dBFS.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Microphone sensitivity
// ---------------------------------------------------------------------------------------------

/**
 * A microphone's sensitivity, written the two ways datasheets write it.
 *
 * <p>Both describe the same thing — the volts one pascal produces — and which one a datasheet uses
 * depends on where it was written: dB re 1 V/Pa is the European convention and mV/Pa the plainer
 * one. A measurement microphone is around 12 mV/Pa, which is −38 dB.</p>
 */
export const MIC_SENSITIVITY_UNITS: readonly ConvertUnit<Record<string, never>>[] = Object.freeze([
  Object.freeze({
    id: 'mvPerPa',
    label: 'mV/Pa',
    toCanonical: (value: number) => value / 1000,
    fromCanonical: (vPerPa: number) => vPerPa * 1000,
  }),
  Object.freeze({
    id: 'dbvPerPa',
    label: 'dB re 1 V/Pa',
    toCanonical: (value: number) => Math.pow(10, value / 20),
    fromCanonical: (vPerPa: number) => (vPerPa > 0 ? 20 * Math.log10(vPerPa) : null),
  }),
]) as readonly ConvertUnit<Record<string, never>>[]

/** 94 dB SPL is one pascal, which is the reference every sensitivity figure is quoted at. */
export const ONE_PASCAL_DB_SPL = 94

export const micSensitivityCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'dB re 1 V/Pa = 20·log₁₀(V per pascal)',
      'output = sensitivity × 10^((SPL − 94) / 20)',
    ],
    text: 'Sensitivity is how many volts one pascal of sound pressure produces, written either as a plain figure in millivolts or as a level against one volt. A measurement microphone is around 12 mV/Pa, which is −38 dB. The microphone is linear, so every decibel above the reference is a decibel more output.',
    source: '94 dB SPL is one pascal, which is the level every sensitivity figure is quoted at.',
  },
  fields: [
    { id: 'sensitivityValue', symbol: 'S', tone: 'green', label: 'Sensitivity', default: 12, step: 'any' },
    {
      id: 'unitIndex',
      label: 'is in',
      default: 0,
      options: MIC_SENSITIVITY_UNITS.map((unit, index) => ({ value: index, label: unit.label })),
    },
    {
      id: 'splDb',
      symbol: 'L', tone: 'amber',
      label: 'At a level of',
      unit: 'dB SPL',
      default: 94,
      step: 'any',
      help: '94 dB SPL is one pascal, which is what a sensitivity figure is quoted at.',
    },
  ],
  results: [
    { id: 'mvPerPa', tone: 'green', label: 'Sensitivity', format: 'fixed3', unit: 'mV/Pa', primary: true },
    { id: 'dbvPerPa', tone: 'green', label: 'In decibels', format: 'fixed2', unit: 'dB re 1 V/Pa' },
    { id: 'outputVrms', tone: 'blue', label: 'Output at that level', format: 'si', unit: 'V' },
    { id: 'outputDbv', tone: 'blue', label: 'Which is', format: 'fixed2', unit: 'dBV' },
  ],
  evaluate(values) {
    const unit = MIC_SENSITIVITY_UNITS[Math.round(values.unitIndex)] ?? MIC_SENSITIVITY_UNITS[0]
    const converted = convertAll(MIC_SENSITIVITY_UNITS, unit.id, values.sensitivityValue, {})
    const vPerPa = unit.toCanonical(values.sensitivityValue, {})

    if (vPerPa === null || !(vPerPa > 0)) {
      return { ...converted, outputVrms: null, outputDbv: null }
    }
    // Every decibel above one pascal is a decibel more output: the microphone is linear.
    const outputVrms = vPerPa * Math.pow(10, (values.splDb - ONE_PASCAL_DB_SPL) / 20)
    return {
      ...converted,
      outputVrms,
      outputDbv: outputVrms > 0 ? 20 * Math.log10(outputVrms) : null,
    }
  },
}

/**
 * The level at which a microphone's own preamp runs out of room.
 *
 * <p>The figure a datasheet's "max SPL" does not answer, because it is a property of the
 * <em>pair</em>: a sensitive microphone into a preamp with a modest maximum input clips earlier than
 * an insensitive one, and adding gain only makes it worse. Computed as the SPL whose output reaches
 * the preamp's limit, with any gain in front of it counted.</p>
 */
export const micHeadroomCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'output at 94 dB SPL = 20·log₁₀(sensitivity) + gain',
      'max SPL = 94 + (max input − output at 94 dB SPL)',
    ],
    text: 'A datasheet′s max SPL is a property of the microphone capsule; this is a property of the pair. A sensitive microphone produces more volts for the same sound, so it runs a given preamp out of room earlier — ten times the sensitivity is twenty decibels less headroom. Any gain ahead of the input eats that headroom one decibel for one, which is why a loud source wants less gain and not more.',
  },
  fields: [
    {
      id: 'sensitivityMvPerPa',
      symbol: 'S', tone: 'green',
      label: 'Microphone sensitivity',
      unit: 'mV/Pa',
      default: 12,
      step: 'any',
      min: 0.001,
    },
    {
      id: 'maxInputDbv',
      symbol: 'Vmax', tone: 'red',
      label: 'Preamp takes up to',
      unit: 'dBV',
      default: 18,
      step: 'any',
      help: 'The largest input it can accept without clipping. A QA403 on its widest range is 18 dBV.',
    },
    {
      id: 'gainDb',
      symbol: 'G', tone: 'blue',
      label: 'Gain ahead of it',
      unit: 'dB',
      default: 0,
      step: 'any',
      min: 0,
      help: 'Any gain between the microphone and that input. It eats the headroom one for one.',
    },
  ],
  results: [
    { id: 'maxSplDb', tone: 'red', label: 'Clips at', format: 'fixed1', unit: 'dB SPL', primary: true },
    { id: 'outputAt94Dbv', tone: 'amber', label: 'Output at 94 dB SPL', format: 'fixed2', unit: 'dBV' },
    { id: 'outputAt130Dbv', tone: 'blue', label: 'Output at 130 dB SPL', format: 'fixed2', unit: 'dBV' },
    { id: 'headroomOver94Db', tone: 'green', label: 'Headroom over 94 dB SPL', format: 'fixed1', unit: 'dB' },
  ],
  evaluate(values) {
    const { sensitivityMvPerPa, maxInputDbv, gainDb } = values
    if (!(sensitivityMvPerPa > 0)) {
      return { maxSplDb: null, outputAt94Dbv: null, outputAt130Dbv: null, headroomOver94Db: null }
    }
    // What the microphone alone gives at one pascal, before any gain.
    const atOnePascalDbv = 20 * Math.log10(sensitivityMvPerPa / 1000)
    const outputAt = (splDb: number) => atOnePascalDbv + (splDb - ONE_PASCAL_DB_SPL) + gainDb
    const maxSplDb = ONE_PASCAL_DB_SPL + (maxInputDbv - atOnePascalDbv - gainDb)

    return {
      maxSplDb,
      outputAt94Dbv: outputAt(ONE_PASCAL_DB_SPL),
      outputAt130Dbv: outputAt(130),
      headroomOver94Db: maxSplDb - ONE_PASCAL_DB_SPL,
    }
  },
  note(values) {
    if (values.gainDb > 0) {
      return 'Gain ahead of the input eats this headroom one decibel for one. For a loud source, use less.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Cable
// ---------------------------------------------------------------------------------------------

/** Copper and aluminium at 20 °C, in ohm-metres. */
const RESISTIVITY = Object.freeze([
  Object.freeze({ label: 'Copper', rho: 1.724e-8 }),
  Object.freeze({ label: 'Aluminium', rho: 2.82e-8 }),
])

/**
 * The AWG definition: 36 gauge is 0.127 mm and each step is the 39th root of 92 larger.
 *
 * <p>Written as the formula rather than as a table of eighty gauges, because the formula <em>is</em>
 * the standard — AWG is defined geometrically — and a table is eighty chances to mistype a figure.
 * AWG 12 comes to 3.31 mm², which is what every wire chart prints.</p>
 */
export function awgToMm2(awg: number): number {
  const diameterMm = 0.127 * Math.pow(92, (36 - awg) / 39)
  return (Math.PI * diameterMm * diameterMm) / 4
}

export const cableCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'AWG to diameter: d = 0.127 × 92^((36 − n)/39)  mm',
      'area = π d² / 4',
      'R per metre = ρ / area,   loop R = 2 × length × R per metre',
      'level lost = 20·log₁₀( Z / (Z + loop R) )',
    ],
    text: 'The cable is in series with the amplifier′s own output impedance, so it caps the damping factor however good the amplifier is — and the current runs down one conductor and back the other, so the resistance that counts is twice the run. Three gauges is a factor of two in area, so 13 AWG has twice the copper of 16.',
    source: 'AWG is defined geometrically, so the formula is the standard rather than a fit to a table. Resistivity at 20 °C: copper 1.724×10⁻⁸ Ω·m, aluminium 2.82×10⁻⁸.',
  },
  fields: [
    {
      id: 'awg',
      label: 'Wire gauge',
      unit: 'AWG',
      default: 16,
      step: 1,
      min: 0,
      max: 40,
      help: 'The cross-section below follows from it. Leave the gauge and type a section instead if you have one.',
    },
    {
      id: 'lengthM',
      symbol: 'ℓ', tone: 'slate',
      label: 'Length of the run',
      unit: 'm',
      default: 5,
      step: 'any',
      min: 0,
      help: 'One way. The resistance below counts both conductors, there and back.',
    },
    {
      id: 'loadOhms',
      symbol: 'RL', tone: 'blue',
      label: 'Load at the end',
      unit: 'Ω',
      default: 8,
      step: 'any',
      min: 0.1,
      help: 'So the loss and the damping factor it costs can be worked out.',
    },
    {
      id: 'materialIndex',
      label: 'Conductor',
      default: 0,
      options: RESISTIVITY.map((entry, index) => ({ value: index, label: entry.label })),
    },
  ],
  results: [
    { id: 'areaMm2', tone: 'orange', label: 'Cross-section', format: 'fixed3', unit: 'mm²', primary: true },
    { id: 'loopOhms', tone: 'orange', label: 'Resistance there and back', format: 'ohms' },
    { id: 'lossDb', tone: 'blue', label: 'Level lost into the load', format: 'fixed3', unit: 'dB' },
    { id: 'dampingLimit', tone: 'slate', label: 'Damping factor it alone allows', format: 'fixed1' },
    { id: 'ohmsPerMetre', tone: 'slate', label: 'Per metre, one conductor', format: 'si', unit: 'Ω' },
  ],
  evaluate(values) {
    const awg = Math.round(values.awg)
    const material = RESISTIVITY[Math.round(values.materialIndex)] ?? RESISTIVITY[0]
    const areaMm2 = awgToMm2(awg)
    if (!(areaMm2 > 0)) {
      return { areaMm2: null, loopOhms: null, lossDb: null, dampingLimit: null, ohmsPerMetre: null }
    }

    const ohmsPerMetre = material.rho / (areaMm2 * 1e-6)
    // Both conductors: the current goes down one and back the other.
    const loopOhms = ohmsPerMetre * values.lengthM * 2
    const loadOhms = values.loadOhms

    return {
      areaMm2,
      loopOhms,
      lossDb: loadOhms > 0 ? 20 * Math.log10(loadOhms / (loadOhms + loopOhms)) : null,
      dampingLimit: loopOhms > 0 ? loadOhms / loopOhms : null,
      ohmsPerMetre,
    }
  },
  note: () =>
    'The cable is in series with the amplifier’s own output impedance, so it caps the damping factor however good the amplifier is.',
}

// ---------------------------------------------------------------------------------------------
// Resistor colour code
// ---------------------------------------------------------------------------------------------

/** The ten digit colours, in order, so a band's index is its digit. */
export const BAND_COLOURS: readonly string[] = Object.freeze([
  'Black',
  'Brown',
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Blue',
  'Violet',
  'Grey',
  'White',
])

/** The multiplier band, which runs past the digit colours into gold and silver. */
export const MULTIPLIER_COLOURS: readonly { label: string; power: number }[] = Object.freeze([
  ...BAND_COLOURS.map((label, index) => Object.freeze({ label, power: index })),
  Object.freeze({ label: 'Gold', power: -1 }),
  Object.freeze({ label: 'Silver', power: -2 }),
])

/**
 * The tolerance band, IEC 60062. The last three are the precision colours a five- or six-band part
 * uses, appended rather than sorted in so the positions of the first seven do not move.
 */
export const TOLERANCE_COLOURS: readonly { label: string; percent: number }[] = Object.freeze([
  Object.freeze({ label: 'Brown', percent: 1 }),
  Object.freeze({ label: 'Red', percent: 2 }),
  Object.freeze({ label: 'Green', percent: 0.5 }),
  Object.freeze({ label: 'Blue', percent: 0.25 }),
  Object.freeze({ label: 'Violet', percent: 0.1 }),
  Object.freeze({ label: 'Gold', percent: 5 }),
  Object.freeze({ label: 'Silver', percent: 10 }),
  Object.freeze({ label: 'Grey', percent: 0.01 }),
  Object.freeze({ label: 'Orange', percent: 0.05 }),
  Object.freeze({ label: 'Yellow', percent: 0.02 }),
])

/** The sixth band of a six-band part: the temperature coefficient, IEC 60062, in ppm/K. */
export const TEMPCO_COLOURS: readonly { label: string; ppm: number }[] = Object.freeze([
  Object.freeze({ label: 'Black', ppm: 250 }),
  Object.freeze({ label: 'Brown', ppm: 100 }),
  Object.freeze({ label: 'Red', ppm: 50 }),
  Object.freeze({ label: 'Orange', ppm: 15 }),
  Object.freeze({ label: 'Yellow', ppm: 25 }),
  Object.freeze({ label: 'Green', ppm: 20 }),
  Object.freeze({ label: 'Blue', ppm: 10 }),
  Object.freeze({ label: 'Violet', ppm: 5 }),
  Object.freeze({ label: 'Grey', ppm: 1 }),
])

/** How many bands a part has: 3 to 6. */
export const BAND_COUNTS: readonly number[] = Object.freeze([3, 4, 5, 6])

/** A three-band part has no tolerance band, and is ±20 %. */
export const NO_BAND_TOLERANCE_PERCENT = 20

/** The band count a set of values names, 4 for anything else. */
export function bandCountOf(values: Readonly<Record<string, number>>): number {
  const count = Math.round(values.bands)
  return BAND_COUNTS.includes(count) ? count : 4
}

/** The resistor a set of values describes, read the way its band count says. */
export function readResistorBands(values: Readonly<Record<string, number>>): {
  bands: number
  digits: number[]
  power: number
  tolerancePercent: number
  tempcoPpm: number | null
  ohms: number
} {
  const digit = (id: string) => {
    const raw = Math.round(values[id])
    return BAND_COLOURS[raw] === undefined ? 0 : raw
  }
  const bands = bandCountOf(values)
  const digits = bands >= 5 ? [digit('band1'), digit('band2'), digit('band3')] : [digit('band1'), digit('band2')]
  const multiplier = MULTIPLIER_COLOURS[Math.round(values.multiplier)] ?? MULTIPLIER_COLOURS[0]
  const tolerance = TOLERANCE_COLOURS[Math.round(values.tolerance)] ?? TOLERANCE_COLOURS[5]
  const tempco = TEMPCO_COLOURS[Math.round(values.tempco)] ?? TEMPCO_COLOURS[1]
  const significand = digits.reduce((sum, d) => sum * 10 + d, 0)
  return {
    bands,
    digits,
    power: multiplier.power,
    tolerancePercent: bands === 3 ? NO_BAND_TOLERANCE_PERCENT : tolerance.percent,
    tempcoPpm: bands === 6 ? tempco.ppm : null,
    ohms: significand * Math.pow(10, multiplier.power),
  }
}

/**
 * A resistor of three to six bands read off its colours (three, five and six since 2026-12-21).
 *
 * <p>The band count decides what the bands mean, so it is a field of its own and the others are
 * shown only where it uses them: a third digit on five and six, no tolerance band on three (±20 %),
 * a temperature coefficient on six.</p>
 *
 * <p>Dropdowns of colour <em>names</em> rather than swatches, which is the one place this feature
 * gives something up for being generic: a swatch row would need a body component of its own. The
 * names are unambiguous and the tolerance band's own list is separate, because gold and silver mean
 * a multiplier in one position and a tolerance in the other.</p>
 */
export const resistorColourCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'value = (first digit × 10 + second digit) × 10^multiplier',
      'black 0, brown 1, red 2, orange 3, yellow 4,',
      'green 5, blue 6, violet 7, grey 8, white 9',
    ],
    text: 'Two digits and a power of ten, or three digits on a five- or six-band part. The multiplier band uses the same colours as the digits and adds gold for a tenth and silver for a hundredth, which is how values below 10 Ω are written. The tolerance band has its own list, which is why gold means a multiplier in one position and five per cent in the other. A three-band part has no tolerance band and is ±20 %; a six-band part adds a temperature coefficient.',
    source: 'IEC 60062. The precision tolerance colours (grey 0.01 %, yellow 0.02 %, orange 0.05 %) and the temperature-coefficient colours are that standard\'s; some charts give grey as 0.05 %.',
  },
  fields: [
    {
      id: 'bands',
      label: 'Bands',
      default: 4,
      options: BAND_COUNTS.map((count) => ({ value: count, label: String(count) })),
      note: 'Count the bands, including the tolerance band set apart at one end.',
    },
    {
      id: 'band1',
      label: 'First band',
      default: 1,
      options: BAND_COLOURS.map((label, index) => ({ value: index, label })),
    },
    {
      id: 'band2',
      label: 'Second band',
      default: 0,
      options: BAND_COLOURS.map((label, index) => ({ value: index, label })),
    },
    {
      id: 'band3',
      label: 'Third band',
      default: 0,
      options: BAND_COLOURS.map((label, index) => ({ value: index, label })),
      shownWhen: (values) => bandCountOf(values) >= 5,
    },
    {
      id: 'multiplier',
      label: 'Multiplier',
      default: 2,
      options: MULTIPLIER_COLOURS.map((entry, index) => ({ value: index, label: entry.label })),
    },
    {
      id: 'tolerance',
      label: 'Tolerance',
      default: 5,
      options: TOLERANCE_COLOURS.map((entry, index) => ({ value: index, label: entry.label })),
      shownWhen: (values) => bandCountOf(values) >= 4,
    },
    {
      id: 'tempco',
      label: 'Temperature coefficient',
      default: 1,
      options: TEMPCO_COLOURS.map((entry, index) => ({ value: index, label: entry.label })),
      shownWhen: (values) => bandCountOf(values) === 6,
    },
  ],
  results: [
    { id: 'ohms', tone: 'slate', label: 'Resistance', format: 'ohms', primary: true },
    { id: 'tolerancePercent', tone: 'amber', label: 'Tolerance', format: 'percent' },
    { id: 'lowOhms', tone: 'slate', label: 'As low as', format: 'ohms' },
    { id: 'highOhms', tone: 'slate', label: 'As high as', format: 'ohms' },
    {
      id: 'tempcoPpm',
      tone: 'red',
      label: 'Temperature coefficient',
      format: 'int',
      unit: 'ppm/K',
      shownWhen: (values) => bandCountOf(values) === 6,
    },
  ],
  evaluate(values) {
    const read = readResistorBands(values)
    const spread = (read.ohms * read.tolerancePercent) / 100
    return {
      ohms: read.ohms,
      tolerancePercent: read.tolerancePercent,
      lowOhms: read.ohms - spread,
      highOhms: read.ohms + spread,
      tempcoPpm: read.tempcoPpm,
    }
  },
}
