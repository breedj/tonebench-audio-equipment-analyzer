/**
 * A rectifier and its filter, worked from the transformer or back from the DC wanted (2026-12-21).
 *
 * <p><b>Every factor is Hammond's</b>, from its "Design Guide for Rectifier Use": eight circuits,
 * each a secondary voltage and current against a DC voltage and current. They are rules of thumb
 * that leave out every loss — the rectifier's own drop and the transformer's regulation — and the
 * calculator says so rather than pretending to a precision the table does not have.</p>
 *
 * <p><b>A full-wave centre-tapped secondary is the whole winding.</b> That is what the guide's 0.45
 * and 0.71 mean: half of the bridge's 0.90 and 1.41, the rectifier seeing one half of the winding
 * at a time. A 350-0-350 V transformer is 700 V here, and the field's note says so, because reading
 * it as 350 V halves every voltage downstream.</p>
 *
 * <p><b>Peak and average.</b> For a capacitor-input filter the guide gives two DC voltages: the peak
 * the capacitor charges to with no load, and the rectified average a heavy load pulls it towards. A
 * real supply sits between them, so both are shown, and worked backwards from a DC wanted they give
 * the two secondaries that bracket the answer. Resistive and choke-input loads give one figure.</p>
 */
import type { CalcValues, CalculatorSpec } from './spec'

export const RECTIFIER_TYPES = Object.freeze(['Half wave', 'Full wave (centre tap)', 'Bridge'] as const)
export const RECTIFIER_FILTERS = Object.freeze(['Resistive', 'Capacitor input', 'Choke input'] as const)
export const RECTIFIER_START = Object.freeze(['From the transformer', 'From the DC wanted'] as const)

export interface RectifierFactors {
  /** V DC (average) per V AC of secondary. */
  avg: number
  /** V DC (peak) per V AC, where the guide gives one apart from the average. */
  peak: number | null
  /** I DC per A AC of secondary. */
  current: number
}

/**
 * The guide's table, by rectifier then filter. Null where it gives nothing: a half-wave rectifier
 * into a choke is not one of its eight, and is not a circuit anybody builds — the choke needs
 * current all the time and half wave stops it every other half cycle.
 */
export const HAMMOND_FACTORS: readonly (readonly (RectifierFactors | null)[])[] = Object.freeze([
  // Half wave
  [
    { avg: 0.45, peak: null, current: 0.64 },
    { avg: 0.9, peak: 1.41, current: 0.28 },
    null,
  ],
  // Full wave, centre tap: the secondary is the whole winding
  [
    { avg: 0.45, peak: null, current: 1.27 },
    { avg: 0.45, peak: 0.71, current: 1.0 },
    { avg: 0.45, peak: 0.45, current: 1.54 },
  ],
  // Bridge
  [
    { avg: 0.9, peak: null, current: 0.9 },
    { avg: 0.9, peak: 1.41, current: 0.62 },
    { avg: 0.9, peak: 0.9, current: 0.94 },
  ],
])

export function rectifierFactors(values: CalcValues): RectifierFactors | null {
  return HAMMOND_FACTORS[values.rectifierIndex]?.[values.filterIndex] ?? null
}

export function isHalfWave(values: CalcValues): boolean {
  return values.rectifierIndex === 0
}

export function isCentreTap(values: CalcValues): boolean {
  return values.rectifierIndex === 1
}

export function fromDcWanted(values: CalcValues): boolean {
  return values.startIndex === 1
}

/** The guide gives a peak apart from the average: the capacitor-input loads. */
function hasSeparatePeak(values: CalcValues): boolean {
  const factors = rectifierFactors(values)
  return factors !== null && factors.peak !== null && factors.peak !== factors.avg
}

function positive(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

export interface RectifierWorking {
  secondaryV: number
  secondaryA: number
  dcAvgV: number
  dcPeakV: number | null
  dcA: number
}

/**
 * The secondary and the DC side, whichever end was typed.
 *
 * <p>Worked back from a DC voltage, the secondary is taken from the <em>average</em> factor, which
 * is the larger winding of the two: every rating read from it — the diodes' reverse voltage, the
 * capacitor's, the transformer's VA — is then on the safe side of the bracket.</p>
 */
export function rectifierWorking(values: CalcValues): RectifierWorking | null {
  const factors = rectifierFactors(values)
  if (!factors) return null
  if (fromDcWanted(values)) {
    const { dcV, dcMa } = values
    if (!positive(dcV) || !positive(dcMa)) return null
    const secondaryV = dcV / factors.avg
    const dcA = dcMa / 1000
    return {
      secondaryV,
      secondaryA: dcA / factors.current,
      dcAvgV: dcV,
      dcPeakV: factors.peak === null ? null : secondaryV * factors.peak,
      dcA,
    }
  }
  const { secondaryVac, secondaryMa } = values
  if (!positive(secondaryVac) || !positive(secondaryMa)) return null
  const secondaryA = secondaryMa / 1000
  return {
    secondaryV: secondaryVac,
    secondaryA,
    dcAvgV: secondaryVac * factors.avg,
    dcPeakV: factors.peak === null ? null : secondaryVac * factors.peak,
    dcA: secondaryA * factors.current,
  }
}

/**
 * The peak of the AC the rectifier hands on: √2 of the secondary, or of half of it for a centre
 * tap. It is what a capacitor charges to with nothing drawing from it, choke input or not, and so
 * what its voltage rating has to clear before the transformer's regulation is added.
 */
export function unloadedPeakV(values: CalcValues, secondaryV: number): number {
  return Math.SQRT2 * (isCentreTap(values) ? secondaryV / 2 : secondaryV)
}

export const rectifierCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'half wave, resistive: V DC = 0.45 V AC, I DC = 0.64 I AC',
      'half wave, capacitor input: V DC 1.41 (peak) to 0.90 (average) V AC, I DC = 0.28 I AC',
      'full wave, resistive: V DC = 0.45 V AC, I DC = 1.27 I AC',
      'full wave, capacitor input: V DC 0.71 (peak) to 0.45 (average) V AC, I DC = 1.00 I AC',
      'full wave, choke input: V DC = 0.45 V AC, I DC = 1.54 I AC',
      'bridge, resistive: V DC = 0.90 V AC, I DC = 0.90 I AC',
      'bridge, capacitor input: V DC 1.41 (peak) to 0.90 (average) V AC, I DC = 0.62 I AC',
      'bridge, choke input: V DC = 0.90 V AC, I DC = 0.94 I AC',
      'reverse voltage: over 1.4 V AC full wave, over 2.8 V AC half wave',
      'average current per diode: 0.5 I DC full wave, I DC half wave',
    ],
    text: 'Each circuit turns a secondary voltage and current into a DC voltage and current by a fixed factor. All AC figures are RMS, and a full-wave centre-tapped secondary is the whole winding, end to end. Losses are left out: the rectifier’s own drop and the transformer’s regulation both take some of the DC away, and the line voltage can be low, so leave a margin. The secondary’s current rating comes out higher than the DC current because the capacitor charging current flows in short peaks.',
    source:
      'Hammond Manufacturing, Design Guide for Rectifier Use. It also recommends a diode current rating of at least twice the output current for the turn-on surge, and notes that a filter capacitor’s RMS ripple current can be 2 to 3 times the DC load current.',
  },
  fields: [
    {
      id: 'rectifierIndex',
      label: 'Rectifier',
      default: 2,
      options: RECTIFIER_TYPES.map((label, value) => ({ value, label })),
    },
    {
      id: 'filterIndex',
      label: 'Load',
      default: 1,
      options: RECTIFIER_FILTERS.map((label, value) => ({ value, label })),
      help: 'What follows the rectifier: the load alone, a capacitor across it, or a choke before the capacitor.',
    },
    {
      id: 'startIndex',
      label: 'Work',
      default: 0,
      options: RECTIFIER_START.map((label, value) => ({ value, label })),
    },
    {
      id: 'secondaryVac',
      symbol: 'Vac', tone: 'blue',
      label: 'Secondary voltage',
      unit: 'V',
      default: 300,
      step: 'any',
      min: 0,
      help: 'RMS. For a centre tap, the whole winding: 350-0-350 is 700 V.',
      shownWhen: (values) => !fromDcWanted(values),
    },
    {
      id: 'secondaryMa',
      symbol: 'Iac', tone: 'cyan',
      label: 'Secondary current rating',
      unit: 'mA',
      default: 200,
      step: 'any',
      min: 0,
      shownWhen: (values) => !fromDcWanted(values),
    },
    {
      id: 'dcV',
      symbol: 'Vdc', tone: 'violet',
      label: 'DC voltage wanted',
      unit: 'V',
      default: 400,
      step: 'any',
      min: 0,
      shownWhen: (values) => fromDcWanted(values),
    },
    {
      id: 'dcMa',
      symbol: 'Idc', tone: 'pink',
      label: 'DC current wanted',
      unit: 'mA',
      default: 150,
      step: 'any',
      min: 0,
      shownWhen: (values) => fromDcWanted(values),
    },
  ],
  results: [
    {
      id: 'dcAvgV',
      tone: 'violet',
      label: (values) => (hasSeparatePeak(values) ? 'DC voltage, loaded (average)' : 'DC voltage'),
      format: 'fixed1',
      unit: 'V',
      primary: true,
      shownWhen: (values) => !fromDcWanted(values),
    },
    {
      id: 'dcPeakV',
      tone: 'violet',
      label: 'DC voltage, unloaded (peak)',
      format: 'fixed1',
      unit: 'V',
      help: 'What the capacitor charges to with nothing drawing from it. A real supply sits between this and the loaded figure.',
      shownWhen: (values) => hasSeparatePeak(values) && !fromDcWanted(values),
    },
    {
      id: 'dcA',
      tone: 'pink',
      label: 'DC current',
      format: 'fixed1',
      unit: 'mA',
      shownWhen: (values) => !fromDcWanted(values),
    },
    {
      id: 'secondaryV',
      tone: 'blue',
      label: (values) => (hasSeparatePeak(values) ? 'Secondary, if this is the loaded DC' : 'Secondary voltage'),
      format: 'fixed1',
      unit: 'V',
      help: 'RMS, and the whole winding for a centre tap. Losses are not included: add the rectifier’s drop.',
      shownWhen: (values) => fromDcWanted(values),
    },
    {
      id: 'secondaryForPeakV',
      tone: 'blue',
      label: 'Secondary, if this is the unloaded peak',
      format: 'fixed1',
      unit: 'V',
      help: 'The smaller winding of the two. A real supply needs something between them.',
      shownWhen: (values) => hasSeparatePeak(values) && fromDcWanted(values),
    },
    {
      id: 'secondaryA',
      tone: 'cyan',
      label: 'Secondary current rating',
      format: 'fixed1',
      unit: 'mA',
      shownWhen: (values) => fromDcWanted(values),
    },
    { id: 'va', tone: 'indigo', label: 'Secondary VA', format: 'fixed1', unit: 'VA' },
    { id: 'pivV', tone: 'red', label: 'Diode reverse voltage, over', format: 'fixed1', unit: 'V' },
    { id: 'diodeAvgMa', tone: 'amber', label: 'Average current per diode', format: 'fixed1', unit: 'mA' },
    {
      id: 'diodeRatingMa',
      tone: 'amber',
      label: 'Diode current rating, at least',
      format: 'fixed1',
      unit: 'mA',
      help: 'Twice the output current, for the surge at switch-on.',
    },
    {
      id: 'capacitorV',
      tone: 'teal',
      label: 'Capacitor sees, unloaded',
      format: 'fixed1',
      unit: 'V',
      help: 'The peak of the AC, before the transformer’s regulation lifts it further at light load. Rate the capacitor above it.',
      shownWhen: (values) => values.filterIndex !== 0,
    },
    {
      id: 'rippleMa',
      tone: 'green',
      label: 'Capacitor ripple current, up to',
      format: 'fixed1',
      unit: 'mA',
      help: 'Three times the DC current, the top of the guide’s 2 to 3 times.',
      shownWhen: (values) => values.filterIndex === 1,
    },
  ],
  evaluate(values) {
    const working = rectifierWorking(values)
    const factors = rectifierFactors(values)
    if (!working || !factors) {
      return {
        dcAvgV: null, dcPeakV: null, dcA: null, secondaryV: null, secondaryForPeakV: null, secondaryA: null,
        va: null, pivV: null, diodeAvgMa: null, diodeRatingMa: null, capacitorV: null, rippleMa: null,
      }
    }
    const dcMa = working.dcA * 1000
    return {
      dcAvgV: working.dcAvgV,
      dcPeakV: working.dcPeakV,
      dcA: dcMa,
      secondaryV: working.secondaryV,
      secondaryForPeakV: factors.peak === null ? null : working.dcAvgV / factors.peak,
      secondaryA: working.secondaryA * 1000,
      va: working.secondaryV * working.secondaryA,
      pivV: (isHalfWave(values) ? 2.8 : 1.4) * working.secondaryV,
      diodeAvgMa: isHalfWave(values) ? dcMa : 0.5 * dcMa,
      diodeRatingMa: 2 * dcMa,
      capacitorV: unloadedPeakV(values, working.secondaryV),
      rippleMa: 3 * dcMa,
    }
  },
  refusal: (values) =>
    rectifierFactors(values) === null
      ? 'The guide has no half-wave choke-input supply: a choke needs current flowing all the time, and half wave stops it every other half cycle.'
      : null,
  note: (values) => {
    const centreTap = isCentreTap(values) ? ' The secondary is the whole centre-tapped winding.' : ''
    return `Losses are not included: the rectifier’s own drop and the transformer’s regulation both take some of the DC away.${centreTap}`
  },
}
