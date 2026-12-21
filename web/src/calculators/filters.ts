/**
 * Passive filters: one RC section and one LC section, each as a low pass or a high pass
 * (2026-12-21).
 *
 * <p><b>Two calculators rather than one with an RC/LC switch, and the relation engine is why.</b> A
 * calculator has one relation, and the two sections obey different laws — fc = 1/2πRC against
 * f₀ = 1/2π√LC — so a switch between them would be two relations behind one set of boxes, with the
 * touch order and the formula card each having to follow it. Two entries side by side keep both as
 * "clear a box to solve for it", which is the convention every other calculator here has.</p>
 *
 * <p><b>The low/high switch changes no box.</b> Swapping the two parts of a section turns a low pass
 * into a high pass at the same corner, so the relation is the same and only the response at a
 * frequency — and the drawing — follow the switch.</p>
 *
 * <p>Both assume what a textbook section assumes: driven from a source of zero impedance, and for
 * the RC section into no load at all. The LC section is a second-order network <em>because</em> of
 * its load, the resistance across the shunt part setting its Q, which is why that resistance is a
 * box there and not here.</p>
 */
import { timeConstantRelation } from './electrical'
import type { Relation } from './solve/relation'
import type { CalcValues, CalculatorSpec } from './spec'

/** The switch both calculators carry, by index. */
export const FILTER_RESPONSES = Object.freeze(['Low pass', 'High pass'] as const)

export function isHighPass(values: CalcValues): boolean {
  return values.responseIndex === 1
}

export interface FilterResponse {
  gainDb: number
  phaseDeg: number
}

const DEG = 180 / Math.PI

/**
 * A first-order section's gain and phase at a frequency.
 *
 * <p>Low pass 1/(1 + j·f/fc), high pass (j·f/fc)/(1 + j·f/fc): the same denominator, so the high
 * pass is the low pass with +90° of lead and the 6 dB per octave rising instead of falling.</p>
 */
export function firstOrderResponse(highPass: boolean, freqHz: number, cornerHz: number): FilterResponse {
  const x = freqHz / cornerHz
  const lowPassDb = -10 * Math.log10(1 + x * x)
  const lag = Math.atan(x) * DEG
  return highPass
    ? { gainDb: lowPassDb + 20 * Math.log10(x), phaseDeg: 90 - lag }
    : { gainDb: lowPassDb, phaseDeg: -lag }
}

/**
 * A second-order section's gain and phase at a frequency.
 *
 * <p>Low pass 1/(1 − x² + j·x/Q) with x = f/f₀, and the high pass is that times −x²: twelve decibels
 * an octave, 180° of turn across the corner, and at the corner itself a gain of exactly Q — so a
 * Butterworth's 0.707 is the −3.01 dB everybody quotes and a Linkwitz-Riley's 0.5 is −6.02.</p>
 */
export function secondOrderResponse(
  highPass: boolean,
  freqHz: number,
  resonanceHz: number,
  q: number,
): FilterResponse {
  const x = freqHz / resonanceHz
  const re = 1 - x * x
  const im = x / q
  const lowPassDb = -10 * Math.log10(re * re + im * im)
  const lag = Math.atan2(im, re) * DEG
  return highPass
    ? { gainDb: lowPassDb + 40 * Math.log10(x), phaseDeg: 180 - lag }
    : { gainDb: lowPassDb, phaseDeg: -lag }
}

/**
 * How far a second-order section rises above its passband before it falls, in decibels.
 *
 * <p>Zero for a Q at or below 1/√2 — the Butterworth is by definition the highest Q with no peak at
 * all — and Q/√(1 − 1/4Q²) above it, at a frequency slightly off the resonance. The same for the
 * high pass, which is the low pass mirrored in log frequency.</p>
 */
export function secondOrderPeakDb(q: number): number {
  if (!(q > Math.SQRT1_2)) return 0
  return 20 * Math.log10(q / Math.sqrt(1 - 1 / (4 * q * q)))
}

/** The response at a frequency, as both calculators report it, or nulls where it cannot be read. */
function readings(response: FilterResponse | null): { atGainDb: number | null; atPhaseDeg: number | null } {
  if (!response || !Number.isFinite(response.gainDb)) return { atGainDb: null, atPhaseDeg: null }
  return { atGainDb: response.gainDb, atPhaseDeg: response.phaseDeg }
}

const responseField = {
  id: 'responseIndex',
  label: 'Response',
  default: 0,
  options: FILTER_RESPONSES.map((label, value) => ({ value, label })),
  help: 'Swapping the two parts turns one into the other at the same corner.',
} as const

/** Read an octave above the corner each calculator opens on, so the point is not on the corner. */
const atFrequencyField = {
  id: 'atFreqHz',
  symbol: 'f',
  tone: 'slate',
  label: 'Read at',
  unit: 'Hz',
  default: 2000,
  step: 'any',
  min: 1e-6,
  help: 'The frequency the gain and phase below are read at.',
} as const

/* ------------------------------------------------------------------------------- RC section */

export const rcFilterCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'corner frequency fc = 1 / (2πRC)',
      'low pass: |H| = 1 / √(1 + (f/fc)²), phase = −atan(f/fc)',
      'high pass: |H| = (f/fc) / √(1 + (f/fc)²), phase = 90° − atan(f/fc)',
      'τ = R × C',
    ],
    text: 'One resistor and one capacitor make a first-order section: 6 dB per octave past the corner, 3.01 dB down and 45° shifted at it. The resistor in series and the capacitor across the output is a low pass; swap them and it is a high pass at the same corner. It assumes the source has no impedance and nothing loads the output, so a following stage’s input resistance belongs in parallel with a shunt resistor, or the corner moves.',
    source: 'A coupling capacitor into a grid resistor is the high pass, with the grid resistor as R.',
  },
  relation: timeConstantRelation,
  fields: [
    responseField,
    {
      id: 'resistanceOhms',
      symbol: 'R', tone: 'violet',
      label: 'Resistance',
      unit: 'Ω',
      default: 10000,
      step: 'any',
      blankable: true,
      help: 'Clear a box to solve for it.',
    },
    { id: 'capacitanceUf', symbol: 'C', tone: 'blue', label: 'Capacitance', unit: 'µF', default: Number.NaN, step: 'any', blankable: true },
    { id: 'cornerHz', symbol: 'fc', tone: 'teal', label: 'Corner frequency', unit: 'Hz', default: 1000, step: 'any', blankable: true },
    atFrequencyField,
  ],
  results: [
    { id: 'atGainDb', tone: 'amber', label: (values) => gainLabel(values), format: 'db', primary: true },
    { id: 'atPhaseDeg', tone: 'pink', label: 'Phase there', format: 'fixed1', unit: '°' },
    { id: 'tauS', tone: 'violet', label: 'Time constant τ', format: 'si', unit: 's' },
  ],
  evaluate(values) {
    const { resistanceOhms, capacitanceUf, cornerHz, atFreqHz } = values
    const tau =
      Number.isFinite(resistanceOhms) && Number.isFinite(capacitanceUf)
        ? resistanceOhms * capacitanceUf * 1e-6
        : null
    const response =
      Number.isFinite(cornerHz) && cornerHz > 0 && Number.isFinite(atFreqHz) && atFreqHz > 0
        ? firstOrderResponse(isHighPass(values), atFreqHz, cornerHz)
        : null
    return { ...readings(response), tauS: tau }
  },
  note: (values) =>
    isHighPass(values)
      ? 'One pole: rising 6 dB per octave below the corner, 3.01 dB down and 45° ahead at it.'
      : 'One pole: falling 6 dB per octave past the corner, 3.01 dB down and 45° behind at it.',
}

/* ------------------------------------------------------------------------------- LC section */

/**
 * The two reactances and the frequency they resonate at.
 *
 * <p>Only those three are the relation, and the load is a setting beside it: L, C and f₀ determine
 * one another in pairs, so a relation that also held R and Q would have triples the audit would
 * rightly refuse — {L, C, f₀} says nothing about either. The Q those values make into the load is a
 * reading, and the L and C that would make the <em>wanted</em> Q are two more.</p>
 */
export const lcResonanceRelation: Relation<string> = {
  id: 'lc-resonance',
  arity: 2,
  quantities: [
    { key: 'inductanceMh', label: 'Inductance', unit: 'mH', positive: true },
    { key: 'capacitanceUf', label: 'Capacitance', unit: 'µF', positive: true },
    { key: 'cornerHz', label: 'Corner frequency', unit: 'Hz', positive: true },
  ],
  solvers: [
    {
      needs: ['inductanceMh', 'capacitanceUf'],
      formulas: { cornerHz: 'f₀ = 1 / (2π · √(L · C))' },
      solve: (k) => ({
        cornerHz: 1 / (2 * Math.PI * Math.sqrt(k.inductanceMh! * 1e-3 * k.capacitanceUf! * 1e-6)),
      }),
    },
    {
      needs: ['inductanceMh', 'cornerHz'],
      formulas: { capacitanceUf: 'C = 1 / ((2π · f₀)² · L)' },
      solve: (k) => {
        const w = 2 * Math.PI * k.cornerHz!
        return { capacitanceUf: 1e6 / (w * w * k.inductanceMh! * 1e-3) }
      },
    },
    {
      needs: ['capacitanceUf', 'cornerHz'],
      formulas: { inductanceMh: 'L = 1 / ((2π · f₀)² · C)' },
      solve: (k) => {
        const w = 2 * Math.PI * k.cornerHz!
        return { inductanceMh: 1e3 / (w * w * k.capacitanceUf! * 1e-6) }
      },
    },
  ],
}

/**
 * The alignments a second-order section is usually built to, by their Q — to four figures, which
 * is what the preset chips print and more than any coil is wound to.
 */
export const LC_ALIGNMENTS = Object.freeze([
  { label: 'Linkwitz-Riley', q: 0.5, help: 'Critically damped, −6.02 dB at the corner: a low and a high pass sum flat with one of them inverted.' },
  { label: 'Bessel', q: 0.5774, help: 'The flattest group delay.' },
  { label: 'Butterworth', q: 0.7071, help: 'The flattest magnitude: −3.01 dB at the corner and no peak.' },
  { label: 'Chebyshev 1 dB', q: 0.9565, help: 'A steeper knee bought with 1 dB of ripple.' },
] as const)

/** The Q an LC section makes into a resistive load across its shunt part. */
export function lcQ(loadOhms: number, inductanceMh: number, capacitanceUf: number): number {
  return loadOhms * Math.sqrt((capacitanceUf * 1e-6) / (inductanceMh * 1e-3))
}

/** The L (H) and C (F) that put a section at a resonance with a given Q into a load. */
export function lcForQ(loadOhms: number, cornerHz: number, q: number): { inductanceH: number; capacitanceF: number } {
  const w = 2 * Math.PI * cornerHz
  return { inductanceH: loadOhms / (q * w), capacitanceF: q / (loadOhms * w) }
}

/** The alignment a Q is, within a percent, or null. */
export function alignmentName(q: number): string | null {
  const found = LC_ALIGNMENTS.find((alignment) => Math.abs(q / alignment.q - 1) < 0.01)
  return found ? found.label : null
}

export const lcFilterCalculator: CalculatorSpec = {
  explain: {
    formulas: [
      'f₀ = 1 / (2π√(LC))',
      'Q = R × √(C / L), R across the shunt part',
      'for a wanted Q: L = R / (2π f₀ Q), C = Q / (2π f₀ R)',
      'low pass: H = 1 / (1 − x² + jx/Q), x = f / f₀',
      'high pass: H = −x² / (1 − x² + jx/Q)',
    ],
    text: 'A coil in series and a capacitor across the load is a second-order low pass; swap them and it is a high pass. Past the corner it falls 12 dB per octave, and the load sets how it gets there: the gain at f₀ is exactly Q, so a Butterworth (Q 0.707) is 3.01 dB down there with no peak, and a higher Q rises above the passband first. It assumes a source of zero impedance and a load that is a pure resistance. A loudspeaker is neither flat nor resistive, so a crossover worked out against its nominal impedance lands somewhere near these figures rather than on them.',
    source: 'The wanted-Q values are the classic second-order crossover: Butterworth L = √2·R / 2πf and C = 1 / (2πf·√2·R).',
  },
  relation: lcResonanceRelation,
  fields: [
    responseField,
    {
      id: 'inductanceMh',
      symbol: 'L', tone: 'orange',
      label: 'Inductance',
      unit: 'mH',
      default: 0.9003,
      step: 'any',
      blankable: true,
      help: 'Clear a box to solve for it.',
    },
    { id: 'capacitanceUf', symbol: 'C', tone: 'blue', label: 'Capacitance', unit: 'µF', default: Number.NaN, step: 'any', blankable: true },
    { id: 'cornerHz', symbol: 'f₀', tone: 'teal', label: 'Corner frequency', unit: 'Hz', default: 2000, step: 'any', blankable: true },
    {
      id: 'loadOhms',
      symbol: 'R', tone: 'violet',
      label: 'Load',
      unit: 'Ω',
      default: 8,
      step: 'any',
      min: 1e-6,
      help: 'The resistance across the output, which is what sets the Q.',
    },
    {
      id: 'targetQ',
      symbol: 'Q', tone: 'green',
      label: 'Wanted Q',
      default: 0.7071,
      step: 'any',
      min: 0.05,
      presets: LC_ALIGNMENTS.map((alignment) => ({ label: alignment.label, value: alignment.q, help: alignment.help })),
      help: 'The L and C that would give this Q at the corner are worked out below.',
    },
    { ...atFrequencyField, default: 4000 },
  ],
  results: [
    { id: 'qActual', tone: 'violet', label: 'Q into the load', format: 'fixed3', primary: true },
    { id: 'atGainDb', tone: 'amber', label: (values) => gainLabel(values), format: 'db' },
    { id: 'atPhaseDeg', tone: 'pink', label: 'Phase there', format: 'fixed1', unit: '°' },
    {
      id: 'peakDb',
      tone: 'red',
      label: 'Peak above the passband',
      format: 'db',
      help: 'How far a Q above 0.707 rises before it falls.',
      // From a hundredth of a decibel: a Q a rounding error above 0.707 has a peak nobody can see.
      shownWhen: (values) => {
        const q = qOf(values)
        return q !== null && secondOrderPeakDb(q) >= 0.01
      },
    },
    { id: 'designLH', tone: 'orange', label: 'L for the wanted Q', format: 'henries', help: 'At this corner, into this load.' },
    { id: 'designCF', tone: 'blue', label: 'C for the wanted Q', format: 'farads', help: 'At this corner, into this load.' },
  ],
  evaluate(values) {
    const q = qOf(values)
    const { cornerHz, atFreqHz, loadOhms, targetQ } = values
    const corner = Number.isFinite(cornerHz) && cornerHz > 0 ? cornerHz : null
    const response =
      corner !== null && q !== null && Number.isFinite(atFreqHz) && atFreqHz > 0
        ? secondOrderResponse(isHighPass(values), atFreqHz, corner, q)
        : null
    const design =
      corner !== null && Number.isFinite(loadOhms) && loadOhms > 0 && Number.isFinite(targetQ) && targetQ > 0
        ? lcForQ(loadOhms, corner, targetQ)
        : null
    return {
      qActual: q,
      ...readings(response),
      peakDb: q === null ? null : secondOrderPeakDb(q),
      designLH: design?.inductanceH ?? null,
      designCF: design?.capacitanceF ?? null,
    }
  },
  note: (values) => {
    const q = qOf(values)
    if (q === null) return null
    const name = alignmentName(q)
    const slope = isHighPass(values) ? 'rising 12 dB per octave below the corner' : 'falling 12 dB per octave past it'
    return name
      ? `Two poles, ${slope}. Into this load the section is a ${name} (Q ${q.toFixed(3)}).`
      : `Two poles, ${slope}. At the corner the gain is Q, ${(20 * Math.log10(q)).toFixed(2)} dB.`
  },
}

/** The Q the boxes make into the load, or null while any of the three is missing. */
export function qOf(values: CalcValues): number | null {
  const { loadOhms, inductanceMh, capacitanceUf } = values
  if (![loadOhms, inductanceMh, capacitanceUf].every((value) => Number.isFinite(value) && value > 0)) return null
  return lcQ(loadOhms, inductanceMh, capacitanceUf)
}

function gainLabel(values: CalcValues): string {
  const f = values.atFreqHz
  // Named for the response as well, which is what the switch above it changes about this row.
  const kind = isHighPass(values) ? 'High-pass gain' : 'Low-pass gain'
  if (!Number.isFinite(f) || f <= 0) return `${kind} there`
  return f >= 1000 ? `${kind} at ${trim(f / 1000)} kHz` : `${kind} at ${trim(f)} Hz`
}

function trim(value: number): string {
  return String(Number(value.toPrecision(4)))
}
