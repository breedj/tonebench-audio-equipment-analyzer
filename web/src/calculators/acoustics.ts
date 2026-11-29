/**
 * Sound in air: level, distance and time.
 *
 * <p>Two of the four Joost named live here — the inverse square law and wavelength — and the speed
 * of sound sits beside them because both of the others depend on it and neither should hard-code a
 * figure the reader cannot see.</p>
 */
import type { Relation } from './solve/relation'
import type { CalculatorSpec } from './spec'

/**
 * The speed of sound in dry air at one atmosphere: `331.3 · sqrt(1 + T/273.15)` m/s.
 *
 * <p>The square-root form rather than the `331.3 + 0.606·T` linear one it is usually quoted as. This
 * one is the physics — c goes as the square root of absolute temperature — where the other is a fit
 * to it, tangent at 0 °C: measured, they agree to 0.05 m/s at 10 °C, 0.21 at 20 °C and 0.46 at 30 °C,
 * and are 2.3 m/s apart by −60 °C. Under half a metre per second across a room is neither here nor
 * there, so the reason to prefer this one is that it stays right outside one. 20 °C gives 343.2 m/s,
 * which is the figure every acoustics table prints.</p>
 *
 * <p>Humidity is deliberately not modelled: saturated air at 20 °C is about 0.35 % faster than dry,
 * which is a third of a metre per second and below what a reader can measure a distance to. The
 * calculator says so rather than pretending to a precision it has not got.</p>
 */
export function speedOfSoundMs(tempC: number): number {
  return 331.3 * Math.sqrt(1 + tempC / 273.15)
}

/** 20 °C, the temperature every acoustics table quotes its 343 m/s at. */
export const REFERENCE_TEMP_C = 20
export const REFERENCE_SPEED_MS = speedOfSoundMs(REFERENCE_TEMP_C)

export const speedOfSoundCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'c = 331.3 × √(1 + T / 273.15)   m/s, T in °C',
    ],
    text: 'The speed of sound goes as the square root of absolute temperature, which is why this is a root rather than the straight line it is usually quoted as. 20 °C gives 343.2 m/s, the figure every acoustics table prints. The common linear form, 331.3 + 0.606·T, is a fit tangent at freezing: it agrees to within half a metre per second across a room and drifts outside one.',
    source: 'Dry air at one atmosphere. Saturated air at room temperature is about 0.35 % faster, which is a third of a metre per second — below what a distance can usefully be measured to.',
  },
  fields: [
    {
      id: 'tempC',
      symbol: 'T', tone: 'pink',
      label: 'Air temperature',
      unit: '°C',
      default: REFERENCE_TEMP_C,
      step: 'any',
      min: -60,
      max: 60,
      help: 'Dry air at one atmosphere.',
    },
  ],
  results: [
    { id: 'speedMs', tone: 'teal', label: 'Speed of sound', format: 'fixed2', unit: 'm/s', primary: true },
    { id: 'perMs', tone: 'cyan', label: 'Travels in 1 ms', format: 'fixed1', unit: 'mm' },
    { id: 'msPerMetre', tone: 'pink', label: 'Takes per metre', format: 'fixed3', unit: 'ms' },
  ],
  evaluate(values) {
    const speed = speedOfSoundMs(values.tempC)
    return {
      speedMs: speed,
      perMs: speed,
      msPerMetre: 1000 / speed,
    }
  },
  note: () =>
    'Dry air. Full humidity adds about 0.35 % at room temperature — a third of a metre per second, which is below what a distance can usefully be measured to.',
}

/**
 * λ = c / f, as a three-quantity relation so any two give the third.
 *
 * <p>The speed is a quantity rather than a constant for two reasons: a reader measuring in a hot
 * room or in something other than air needs to put their own figure in, and with it as a quantity
 * the relation is complete — frequency and wavelength together give the speed, which is how a
 * measured standing wave is turned back into a speed of sound.</p>
 */
export const wavelengthRelation: Relation<string> = {
  id: 'wavelength',
  arity: 2,
  quantities: [
    { key: 'freqHz', label: 'Frequency', unit: 'Hz', positive: true },
    { key: 'wavelengthM', label: 'Wavelength', unit: 'm', positive: true },
    { key: 'speedMs', label: 'Speed of sound', unit: 'm/s', positive: true },
  ],
  solvers: [
    {
      needs: ['freqHz', 'speedMs'],
      formulas: { wavelengthM: 'λ = c / f' },
      solve: (k) => ({ wavelengthM: k.speedMs! / k.freqHz! }),
    },
    {
      needs: ['wavelengthM', 'speedMs'],
      formulas: { freqHz: 'f = c / λ' },
      solve: (k) => ({ freqHz: k.speedMs! / k.wavelengthM! }),
    },
    {
      needs: ['freqHz', 'wavelengthM'],
      formulas: { speedMs: 'c = f · λ' },
      solve: (k) => ({ speedMs: k.freqHz! * k.wavelengthM! }),
    },
  ],
}

export const wavelengthCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'λ = c / f',
      'f = c / λ',
      'c = f × λ',
    ],
    text: 'Wavelength is the distance one cycle occupies. A kilohertz is a third of a metre in air; 20 Hz is seventeen metres, which is why a small room cannot support a proper 20 Hz wave. The quarter wavelength is the figure a port, a trap or a boundary cancellation is set by. The speed is a box of its own so a measured frequency and a measured wavelength can give it back — which is how a standing wave becomes a speed of sound.',
  },
  relation: wavelengthRelation,
  fields: [
    {
      id: 'freqHz',
      symbol: 'f', tone: 'blue',
      label: 'Frequency',
      unit: 'Hz',
      default: 1000,
      step: 'any',
      blankable: true,
      help: 'Clear a box to solve for it.',
    },
    { id: 'wavelengthM', symbol: 'λ', tone: 'teal', label: 'Wavelength', unit: 'm', default: Number.NaN, step: 'any', blankable: true },
    {
      id: 'speedMs',
      symbol: 'c', tone: 'slate',
      label: 'Speed of sound',
      unit: 'm/s',
      default: Number(REFERENCE_SPEED_MS.toFixed(1)),
      step: 'any',
      blankable: true,
      help: 'Dry air at 20 °C is 343.2 m/s. The speed-of-sound calculator gives it for another temperature.',
    },
  ],
  results: [
    { id: 'halfM', tone: 'pink', label: 'Half wavelength', format: 'si', unit: 'm' },
    { id: 'quarterM', tone: 'amber', label: 'Quarter wavelength', format: 'si', unit: 'm' },
    { id: 'periodS', tone: 'blue', label: 'Period', format: 'si', unit: 's' },
  ],
  evaluate(values) {
    const wavelength = Number.isFinite(values.wavelengthM) ? values.wavelengthM : null
    const freq = Number.isFinite(values.freqHz) ? values.freqHz : null
    return {
      halfM: wavelength === null ? null : wavelength / 2,
      quarterM: wavelength === null ? null : wavelength / 4,
      periodS: freq === null || freq <= 0 ? null : 1 / freq,
    }
  },
}

/**
 * The inverse square law: a point source loses 6.02 dB per doubling of distance.
 *
 * <p>Written as `L2 = L1 − 20·log10(d2/d1)` rather than against a fixed 1 m reference, because a
 * measurement is almost never taken at one metre — a loudspeaker's sensitivity is quoted there and
 * read somewhere else, which is the whole use of this.</p>
 *
 * <p>It is a plain `evaluate` and not a relation: the two distances and the two levels are four
 * quantities, but three of them are always the knowns and solving for "which distance gives this
 * level" is a different question a reader would ask differently. The reverse is one line of
 * arithmetic they can do by swapping the boxes.</p>
 */
export const inverseSquareCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'L₂ = L₁ − 20·log₁₀(d₂ / d₁)',
      'doublings = log₂(d₂ / d₁)',
    ],
    text: 'A point source spreads its energy over a sphere whose area goes as the square of the distance, so the intensity falls as 1/r² — which is 6.02 dB for every doubling of distance. Both distances are measured from the source itself and not from each other, which is the mistake the figure above is drawn to prevent.',
    source: 'Free field. Indoors the room holds the level up beyond the critical distance, and a line array falls off more slowly than this because it is not a point.',
  },
  fields: [
    {
      id: 'refDistanceM',
      symbol: 'd₁', tone: 'blue',
      label: 'Measured at',
      unit: 'm',
      default: 1,
      step: 'any',
      min: 0.01,
      help: 'The distance the known level was measured at. A sensitivity figure is quoted at 1 m.',
    },
    {
      id: 'refLevelDb',
      symbol: 'L₁', tone: 'blue',
      label: 'Level there',
      unit: 'dB SPL',
      default: 90,
      step: 'any',
      help: 'The sound pressure level at that distance.',
    },
    {
      id: 'distanceM',
      symbol: 'd₂', tone: 'orange',
      label: 'Level wanted at',
      unit: 'm',
      default: 4,
      step: 'any',
      min: 0.01,
      help: 'The distance to work the level out for.',
    },
  ],
  results: [
    { id: 'levelDb', tone: 'orange', label: 'Level at that distance', format: 'fixed2', unit: 'dB SPL', primary: true },
    { id: 'changeDb', tone: 'slate', label: 'Change', format: 'db' },
    { id: 'doublings', tone: 'slate', label: 'Doublings of distance', format: 'fixed2' },
  ],
  evaluate(values) {
    const { refDistanceM, refLevelDb, distanceM } = values
    if (!(refDistanceM > 0) || !(distanceM > 0)) {
      return { levelDb: null, changeDb: null, doublings: null }
    }
    const changeDb = -20 * Math.log10(distanceM / refDistanceM)
    return {
      levelDb: refLevelDb + changeDb,
      changeDb,
      doublings: Math.log2(distanceM / refDistanceM),
    }
  },
  note: () =>
    'A free-field point source. Indoors the room holds the level up beyond the critical distance, and a line array falls off more slowly than this because it is not a point.',
  refusal(values) {
    if (!(values.refDistanceM > 0) || !(values.distanceM > 0)) {
      return 'Both distances must be greater than zero — the level at the source itself is not defined by this law.'
    }
    return null
  },
}

// ---------------------------------------------------------------------------------------------
// Delay and distance
// ---------------------------------------------------------------------------------------------

/**
 * Milliseconds against metres, which is the same relation as wavelength wearing different names.
 *
 * <p>Its own card because it is its own question: a delay line is set in milliseconds and a room is
 * measured in metres, and nobody reaching for one is thinking about the other. The speed is a
 * quantity here too, so a measured delay and a measured distance give it back.</p>
 */
export const delayDistanceRelation: Relation<string> = {
  id: 'delay-distance',
  arity: 2,
  quantities: [
    { key: 'delayMs', label: 'Delay', unit: 'ms', positive: true },
    { key: 'distanceM', label: 'Distance', unit: 'm', positive: true },
    { key: 'speedMs', label: 'Speed of sound', unit: 'm/s', positive: true },
  ],
  solvers: [
    {
      needs: ['distanceM', 'speedMs'],
      formulas: { delayMs: 't = d / c' },
      solve: (k) => ({ delayMs: (k.distanceM! / k.speedMs!) * 1000 }),
    },
    {
      needs: ['delayMs', 'speedMs'],
      formulas: { distanceM: 'd = t · c' },
      solve: (k) => ({ distanceM: (k.delayMs! / 1000) * k.speedMs! }),
    },
    {
      needs: ['delayMs', 'distanceM'],
      formulas: { speedMs: 'c = d / t' },
      solve: (k) => ({ speedMs: k.distanceM! / (k.delayMs! / 1000) }),
    },
  ],
}

export const delayDistanceCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'delay = distance / c',
      'samples = delay × sample rate',
    ],
    text: 'The same relation as wavelength wearing different names: a metre of air is 2.91 ms at 20 °C, and a millisecond is 34 cm. Worth having both ways round — a delay line is set in milliseconds while a room is measured in metres, and aligning a subwoofer means turning one into the other.',
  },
  relation: delayDistanceRelation,
  fields: [
    {
      id: 'delayMs',
      symbol: 't', tone: 'pink',
      label: 'Delay',
      unit: 'ms',
      default: Number.NaN,
      step: 'any',
      blankable: true,
      help: 'Clear a box to solve for it.',
    },
    { id: 'distanceM', symbol: 'd', tone: 'slate', label: 'Distance', unit: 'm', default: 3, step: 'any', blankable: true },
    {
      id: 'speedMs',
      symbol: 'c', tone: 'teal',
      label: 'Speed of sound',
      unit: 'm/s',
      default: Number(REFERENCE_SPEED_MS.toFixed(1)),
      step: 'any',
      blankable: true,
      help: 'Dry air at 20 °C is 343.2 m/s.',
    },
  ],
  results: [
    { id: 'samplesAt48k', tone: 'blue', label: 'Samples at 48 kHz', format: 'fixed1' },
    { id: 'samplesAt96k', tone: 'blue', label: 'Samples at 96 kHz', format: 'fixed1' },
    { id: 'samplesAt192k', tone: 'blue', label: 'Samples at 192 kHz', format: 'fixed1' },
    { id: 'feet', tone: 'slate', label: 'In feet', format: 'fixed2', unit: 'ft' },
  ],
  evaluate(values) {
    const delayMs = values.delayMs
    const distanceM = values.distanceM
    return {
      samplesAt48k: Number.isFinite(delayMs) ? (delayMs / 1000) * 48000 : null,
      samplesAt96k: Number.isFinite(delayMs) ? (delayMs / 1000) * 96000 : null,
      samplesAt192k: Number.isFinite(delayMs) ? (delayMs / 1000) * 192000 : null,
      feet: Number.isFinite(distanceM) ? distanceM / 0.3048 : null,
    }
  },
}

// ---------------------------------------------------------------------------------------------
// Comb filtering
// ---------------------------------------------------------------------------------------------

/**
 * What one signal arriving twice does to a response.
 *
 * <p>The two arrivals cancel wherever they are half a cycle apart and add wherever they are a whole
 * one, so the response is a comb whose teeth are evenly spaced <b>in hertz</b> — which is why it
 * looks like a regular ripple on a linear axis and like a crowding mess on a log one. The first
 * notch is at 1/(2Δt) and they repeat every 1/Δt from there.</p>
 *
 * <p><b>The depth is set by how closely the two arrivals match, not by the delay.</b> Equal arrivals
 * cancel completely; a reflection 10 dB down only makes a 6 dB dip. That is the figure worth having,
 * because a shallow comb is a room and a deep one is a wiring fault.</p>
 */
export const combFilterCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'first notch = 1 / (2Δt)',
      'notches repeat every 1 / Δt',
      'depth = 20·log₁₀|1 − r|,  peak = 20·log₁₀(1 + r)',
      'where r = 10^(relative level / 20)',
    ],
    text: 'Two arrivals of one signal cancel wherever they are half a cycle apart and add wherever they are a whole one, so the response is a comb whose teeth are evenly spaced in hertz — regular on a linear axis and crowded on a log one. The spacing is set by the delay; the depth is set by how closely the two arrivals match. Equal arrivals cancel completely, while a reflection 10 dB down only digs a 3.3 dB notch. A shallow comb is a room; a deep one is usually a wiring fault.',
  },
  fields: [
    {
      id: 'delayMs',
      symbol: 'Δt', tone: 'pink',
      label: 'Delay between arrivals',
      unit: 'ms',
      default: 1,
      step: 'any',
      min: 1e-6,
      help: 'The extra time the second arrival takes. A path difference of 34 cm is about a millisecond.',
    },
    {
      id: 'secondLevelDb',
      symbol: 'Δ', tone: 'slate',
      label: 'Second arrival, relative',
      unit: 'dB',
      default: 0,
      step: 'any',
      max: 0,
      help: 'How far down the second arrival is. Zero means two equal arrivals, which cancel completely.',
    },
    {
      id: 'speedMs',
      symbol: 'c', tone: 'teal',
      label: 'Speed of sound',
      unit: 'm/s',
      default: Number(REFERENCE_SPEED_MS.toFixed(1)),
      step: 'any',
      min: 1,
    },
  ],
  results: [
    { id: 'firstNotchHz', tone: 'pink', label: 'First notch', format: 'hz', primary: true },
    { id: 'spacingHz', tone: 'amber', label: 'Notches repeat every', format: 'hz' },
    { id: 'firstPeakHz', tone: 'teal', label: 'First peak', format: 'hz' },
    { id: 'depthDb', tone: 'pink', label: 'Depth of the notches', format: 'fixed2', unit: 'dB' },
    { id: 'peakDb', tone: 'teal', label: 'Height of the peaks', format: 'fixed2', unit: 'dB' },
    { id: 'pathDifferenceM', tone: 'slate', label: 'Path difference', format: 'si', unit: 'm' },
  ],
  evaluate(values) {
    const { delayMs, secondLevelDb, speedMs } = values
    if (!(delayMs > 0)) {
      return {
        firstNotchHz: null,
        spacingHz: null,
        firstPeakHz: null,
        depthDb: null,
        peakDb: null,
        pathDifferenceM: null,
      }
    }

    const delayS = delayMs / 1000
    const ratio = Math.pow(10, secondLevelDb / 20)
    // Equal arrivals cancel exactly, which is minus infinity rather than a number.
    const nulled = Math.abs(1 - ratio) < 1e-12

    return {
      firstNotchHz: 1 / (2 * delayS),
      spacingHz: 1 / delayS,
      firstPeakHz: 1 / delayS,
      depthDb: nulled ? null : 20 * Math.log10(Math.abs(1 - ratio)),
      peakDb: 20 * Math.log10(1 + ratio),
      pathDifferenceM: Number.isFinite(speedMs) ? delayS * speedMs : null,
    }
  },
  note(values) {
    if (Math.abs(values.secondLevelDb) < 1e-9) {
      return 'Two equal arrivals cancel completely, so the notches have no depth to report — they are infinitely deep.'
    }
    return null
  },
  refusal(values) {
    if (!(values.delayMs > 0)) return 'The two arrivals need a delay between them, greater than zero.'
    if (values.secondLevelDb > 0) {
      return 'The second arrival cannot be louder than the first. Enter it as a level at or below zero.'
    }
    return null
  },
}
