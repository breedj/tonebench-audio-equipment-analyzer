/**
 * Analyzer settings, digital levels, microphones and the parts bin.
 *
 * <p>Four of these close a loop with the app itself — the FFT settings, the usable band, the
 * alignment level and the microphone pair are the arithmetic behind figures the measurement screens
 * report — so where this app has a convention of its own, these carry it rather than the textbook's.
 * The usable band is the clearest case: 0.94 of Nyquist is <em>measured</em> on a QA403, not a rule
 * of thumb, and is the figure this analyzer's own documentation quotes.</p>
 */
import { convertAll, type ConvertUnit } from './solve/convert'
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
 */
export const WINDOW_ENBW: readonly { label: string; enbw: number }[] = Object.freeze([
  Object.freeze({ label: 'Rectangular', enbw: 1 }),
  Object.freeze({ label: 'Hann', enbw: 1.5 }),
  Object.freeze({ label: 'Hamming', enbw: 1.3628 }),
  Object.freeze({ label: 'Blackman', enbw: 1.7269 }),
  Object.freeze({ label: 'Blackman-Harris', enbw: 2.0044 }),
  Object.freeze({ label: 'Flat top', enbw: 3.77 }),
  Object.freeze({ label: 'Kaiser 5', enbw: 2.283 }),
  Object.freeze({ label: 'Kaiser 7', enbw: 2.6849 }),
])

/** The sample rates this analyzer offers, as the acquisition panel lists them. */
const SAMPLE_RATES: readonly CalcFieldOption[] = Object.freeze([
  Object.freeze({ value: 48000, label: '48 kHz' }),
  Object.freeze({ value: 96000, label: '96 kHz' }),
  Object.freeze({ value: 192000, label: '192 kHz' }),
  Object.freeze({ value: 384000, label: '384 kHz' }),
])

/** Powers of two, as the FFT size dropdown offers them. */
const FFT_SIZES: readonly CalcFieldOption[] = Object.freeze(
  [4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576].map((size) =>
    Object.freeze({ value: size, label: size >= 1024 ? `${size / 1024}k` : `${size}` }),
  ),
)

export const fftSettingsCalculator: CalculatorSpec = {
  fields: [
    { id: 'sampleRateHz', label: 'Sample rate', default: 192000, options: SAMPLE_RATES },
    { id: 'fftSize', label: 'FFT size', default: 65536, options: FFT_SIZES },
    {
      id: 'windowIndex',
      label: 'Window',
      default: 1,
      options: WINDOW_ENBW.map((entry, index) => ({ value: index, label: entry.label })),
      help: 'Decides the equivalent noise bandwidth, which is what turns a bin into a density.',
    },
    {
      id: 'averages',
      label: 'Averages',
      default: 1,
      step: 1,
      min: 1,
      max: 64,
      help: 'How many records are averaged, for the time a measurement takes.',
    },
  ],
  results: [
    { id: 'binWidthHz', label: 'Bin width', format: 'hz', primary: true },
    { id: 'recordS', label: 'One record lasts', format: 'si', unit: 's' },
    { id: 'enbwHz', label: 'Equivalent noise bandwidth', format: 'hz' },
    { id: 'enbwBins', label: 'Which is in bins', format: 'fixed4' },
    { id: 'totalS', label: 'The whole measurement takes', format: 'si', unit: 's' },
    { id: 'binsBelow20k', label: 'Bins below 20 kHz', format: 'int' },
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
  fields: [
    { id: 'sampleRateHz', label: 'Sample rate', default: 192000, options: SAMPLE_RATES },
    { id: 'fftSize', label: 'FFT size', default: 65536, options: FFT_SIZES },
  ],
  results: [
    { id: 'nyquistHz', label: 'Nyquist', format: 'hz', primary: true },
    { id: 'usableHz', label: 'Usable to about', format: 'hz' },
    { id: 'binWidthHz', label: 'Bin width', format: 'hz' },
    { id: 'recordS', label: 'Record length', format: 'si', unit: 's' },
    { id: 'bins', label: 'Bins in the spectrum', format: 'int' },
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
  fields: [
    {
      id: 'bits',
      label: 'Bit depth',
      default: 24,
      options: [8, 12, 16, 20, 24, 32].map((bits) => ({ value: bits, label: `${bits} bit` })),
    },
    {
      id: 'fullScaleDbv',
      label: '0 dBFS is',
      unit: 'dBV',
      default: 18,
      step: 'any',
      help: 'So the quantisation floor can be given as a level you could look for.',
    },
  ],
  results: [
    { id: 'dynamicRangeDb', label: 'Dynamic range', format: 'fixed2', unit: 'dB', primary: true },
    { id: 'floorDbv', label: 'Quantisation floor', format: 'fixed2', unit: 'dBV' },
    { id: 'lsbV', label: 'One least-significant bit', format: 'si', unit: 'V' },
    { id: 'steps', label: 'Steps in all', format: 'int' },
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
  fields: [
    {
      id: 'fullScaleDbv',
      label: '0 dBFS is',
      unit: 'dBV',
      default: 18,
      step: 'any',
      help: 'The analog level that reads full scale. A QA403 on its 18 dBV input range is 18.',
    },
    {
      id: 'alignmentDbfs',
      label: 'Align at',
      unit: 'dBFS',
      default: -18,
      step: 'any',
      max: 0,
      help: 'The reference level in the digital domain. −18 and −20 dBFS are the two conventions.',
    },
  ],
  results: [
    { id: 'alignmentDbv', label: 'Which is', format: 'fixed3', unit: 'dBV', primary: true },
    { id: 'alignmentDbu', label: 'In dBu', format: 'fixed3', unit: 'dBu' },
    { id: 'alignmentVrms', label: 'In volts', format: 'si', unit: 'V' },
    { id: 'headroomDb', label: 'Headroom above it', format: 'fixed2', unit: 'dB' },
    { id: 'clipDbv', label: 'Clipping at', format: 'fixed3', unit: 'dBV' },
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
  fields: [
    { id: 'sensitivityValue', label: 'Sensitivity', default: 12, step: 'any' },
    {
      id: 'unitIndex',
      label: 'is in',
      default: 0,
      options: MIC_SENSITIVITY_UNITS.map((unit, index) => ({ value: index, label: unit.label })),
    },
    {
      id: 'splDb',
      label: 'At a level of',
      unit: 'dB SPL',
      default: 94,
      step: 'any',
      help: '94 dB SPL is one pascal, which is what a sensitivity figure is quoted at.',
    },
  ],
  results: [
    { id: 'mvPerPa', label: 'Sensitivity', format: 'fixed3', unit: 'mV/Pa', primary: true },
    { id: 'dbvPerPa', label: 'In decibels', format: 'fixed2', unit: 'dB re 1 V/Pa' },
    { id: 'outputVrms', label: 'Output at that level', format: 'si', unit: 'V' },
    { id: 'outputDbv', label: 'Which is', format: 'fixed2', unit: 'dBV' },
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
  fields: [
    {
      id: 'sensitivityMvPerPa',
      label: 'Microphone sensitivity',
      unit: 'mV/Pa',
      default: 12,
      step: 'any',
      min: 0.001,
    },
    {
      id: 'maxInputDbv',
      label: 'Preamp takes up to',
      unit: 'dBV',
      default: 18,
      step: 'any',
      help: 'The largest input it can accept without clipping. A QA403 on its widest range is 18 dBV.',
    },
    {
      id: 'gainDb',
      label: 'Gain ahead of it',
      unit: 'dB',
      default: 0,
      step: 'any',
      min: 0,
      help: 'Any gain between the microphone and that input. It eats the headroom one for one.',
    },
  ],
  results: [
    { id: 'maxSplDb', label: 'Clips at', format: 'fixed1', unit: 'dB SPL', primary: true },
    { id: 'outputAt94Dbv', label: 'Output at 94 dB SPL', format: 'fixed2', unit: 'dBV' },
    { id: 'outputAt130Dbv', label: 'Output at 130 dB SPL', format: 'fixed2', unit: 'dBV' },
    { id: 'headroomOver94Db', label: 'Headroom over 94 dB SPL', format: 'fixed1', unit: 'dB' },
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
      label: 'Length of the run',
      unit: 'm',
      default: 5,
      step: 'any',
      min: 0,
      help: 'One way. The resistance below counts both conductors, there and back.',
    },
    {
      id: 'loadOhms',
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
    { id: 'areaMm2', label: 'Cross-section', format: 'fixed3', unit: 'mm²', primary: true },
    { id: 'loopOhms', label: 'Resistance there and back', format: 'ohms' },
    { id: 'lossDb', label: 'Level lost into the load', format: 'fixed3', unit: 'dB' },
    { id: 'dampingLimit', label: 'Damping factor it alone allows', format: 'fixed1' },
    { id: 'ohmsPerMetre', label: 'Per metre, one conductor', format: 'si', unit: 'Ω' },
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

export const TOLERANCE_COLOURS: readonly { label: string; percent: number }[] = Object.freeze([
  Object.freeze({ label: 'Brown', percent: 1 }),
  Object.freeze({ label: 'Red', percent: 2 }),
  Object.freeze({ label: 'Green', percent: 0.5 }),
  Object.freeze({ label: 'Blue', percent: 0.25 }),
  Object.freeze({ label: 'Violet', percent: 0.1 }),
  Object.freeze({ label: 'Gold', percent: 5 }),
  Object.freeze({ label: 'Silver', percent: 10 }),
])

/**
 * A four-band resistor read off its colours.
 *
 * <p>Dropdowns of colour <em>names</em> rather than swatches, which is the one place this feature
 * gives something up for being generic: a swatch row would need a body component of its own. The
 * names are unambiguous and the tolerance band's own list is separate, because gold and silver mean
 * a multiplier in one position and a tolerance in the other.</p>
 */
export const resistorColourCalculator: CalculatorSpec = {
  fields: [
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
    },
  ],
  results: [
    { id: 'ohms', label: 'Resistance', format: 'ohms', primary: true },
    { id: 'tolerancePercent', label: 'Tolerance', format: 'percent' },
    { id: 'lowOhms', label: 'As low as', format: 'ohms' },
    { id: 'highOhms', label: 'As high as', format: 'ohms' },
  ],
  evaluate(values) {
    const first = BAND_COLOURS[Math.round(values.band1)] === undefined ? 0 : Math.round(values.band1)
    const second = BAND_COLOURS[Math.round(values.band2)] === undefined ? 0 : Math.round(values.band2)
    const multiplier = MULTIPLIER_COLOURS[Math.round(values.multiplier)] ?? MULTIPLIER_COLOURS[0]
    const tolerance = TOLERANCE_COLOURS[Math.round(values.tolerance)] ?? TOLERANCE_COLOURS[5]

    const ohms = (first * 10 + second) * Math.pow(10, multiplier.power)
    const spread = (ohms * tolerance.percent) / 100
    return {
      ohms,
      tolerancePercent: tolerance.percent,
      lowOhms: ohms - spread,
      highOhms: ohms + spread,
    }
  },
}
