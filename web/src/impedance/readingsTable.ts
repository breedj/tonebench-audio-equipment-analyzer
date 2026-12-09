import type { ImpedanceTrace } from '../composables/useImpedance'
import { formatHz, splitUnit } from '../response/format'
import type { ComparisonSubject } from './comparison'
import { formatOhms, formatReactiveComponent } from './equivalent'
import { curveOhms, equivalentAt, impedanceReadings, type EquivalentReading } from './readings'

/**
 * The impedance Readings panel as one compact table — design "B · Compact table" of 2026-12-06
 * (Joost), as revised the same evening in "Readings with the device model": the Measurements and
 * Equivalent circuit tables merged into one row per curve under two grouped headers ("Over the sweep
 * · |Z|", "Equivalent circuit at …"), a |Z| sparkline per row, and **the unit with each value**, set
 * small and grey beside the figure.
 *
 * <p>The first build put the unit in the column header, one unit per column. The revision moved it
 * back into the cells, and that is the safer of the two: a header unit has to be chosen for the whole
 * column, so a column holding an inductor's 648 Ω and a capacitor's 0.211 Ω either loses the small
 * one's figures or gains decimals nobody measured. Each cell now carries the unit its own value
 * reads best in — the same `formatOhms` steps the report prints — so the two can stand one above the
 * other and still both be right.</p>
 *
 * <p>The numbers are still {@link impedanceReadings} and {@link equivalentAt} — the functions the
 * report's impedance chapter prints — so this table and the report cannot disagree about a curve.
 * Only the layout is new. Pure and tested, nothing in a `.vue` being reachable under vitest.</p>
 */

/** A curve the table covers, with the run it is drawn as on the chart — what its swatch and sparkline wear. */
export interface ReadingsSubject extends ComparisonSubject {
  /** The chart's run index: 0 is the solid curve you are meant to read, later runs are dashed and tinted. */
  run: number
  /** True for the live measurement, whose reference resistor is a setting rather than a stored fact. */
  live: boolean
}

/** A figure and the unit it is in, drawn apart: the unit smaller and grey. An empty unit draws nothing. */
export interface ValueCell {
  value: string
  unit: string
}

const DASH: ValueCell = { value: '—', unit: '' }

/**
 * A formatted reading split into its figure and its unit, with a true minus on a negative figure so
 * a capacitive X reads "−3.368" in the width of the phase column's "−86.9°" beside it.
 */
export function valueCell(text: string): ValueCell {
  if (text === '—' || text === '') return DASH
  const { value, unit } = splitUnit(text)
  return { value: value.startsWith('-') ? `−${value.slice(1)}` : value, unit }
}

/** Ohms, in whichever unit this one value reads best in — `formatOhms`'s steps. */
export function ohmsCell(ohms: number | null): ValueCell {
  return ohms === null || !Number.isFinite(ohms) ? DASH : valueCell(formatOhms(ohms))
}

/**
 * A frequency to four significant figures with its SI prefix on the unit — "354.8 Hz", "1.000 MHz".
 * Four figures throughout so a column of them lines up whatever decade each one is in.
 */
export function hzCell(hz: number | null): ValueCell {
  if (hz === null || !Number.isFinite(hz)) return DASH
  if (Math.abs(hz) >= 1e6) return { value: (hz / 1e6).toPrecision(4), unit: 'MHz' }
  if (Math.abs(hz) >= 1e3) return { value: (hz / 1e3).toPrecision(4), unit: 'kHz' }
  return { value: hz.toPrecision(4), unit: 'Hz' }
}

/** A phase with its sign written out, so an inductive +0.6° and a capacitive −0.6° cannot be confused. */
export function formatPhaseCell(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return '—'
  const rounded = Number(deg.toFixed(1))
  if (rounded === 0) return '0.0°'
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(1)}°`
}

/**
 * How far coherence is to be trusted, for its badge. A check from 0.99, amber from 0.9 and red below:
 * a chirp at a sensible drive reads 0.99 and better, and the manual's own measurements put a curve
 * that has visibly gone wrong well below 0.9.
 */
export type CoherenceTone = 'good' | 'fair' | 'poor'

export function coherenceTone(coherence: number | null): CoherenceTone | null {
  if (coherence === null || !Number.isFinite(coherence)) return null
  if (coherence >= 0.99) return 'good'
  if (coherence >= 0.9) return 'fair'
  return 'poor'
}

/** Whether a reading sits on the first or last column of its sweep — where it is the sweep's edge rather than a feature. */
export type SweepLimit = 'bottom' | 'top' | null

/**
 * Where a frequency sits against the ends of the curve it was read from.
 *
 * <p>Asked of the peak in the design review: an EL84's output impedance "peaks at 1 MHz" because its
 * curve is still rising where the sweep stopped, and a figure printed beside a real resonance's
 * looks like one. The tolerance is a hundredth of an octave — the peak's frequency comes from the
 * full-resolution trace, so it need not land exactly on a decimated column.</p>
 */
export function sweepLimit(freqHz: number, trace: ImpedanceTrace): SweepLimit {
  const n = trace.freqHz.length
  if (n < 2 || !Number.isFinite(freqHz) || freqHz <= 0) return null
  const near = (a: number, b: number) => a > 0 && b > 0 && Math.abs(Math.log2(a / b)) < 0.01
  if (near(freqHz, trace.freqHz[0])) return 'bottom'
  if (near(freqHz, trace.freqHz[n - 1])) return 'top'
  return null
}

/**
 * What an edge flag means, on its tooltip — one sentence for the Readings table, the chart card's
 * chips and the report, so the three cannot describe one reading differently. Undefined off the edge.
 */
export function sweepLimitTitle(which: 'peak' | 'minimum', limit: SweepLimit): string | undefined {
  if (limit === null) return undefined
  return `The ${which} is at the ${limit} end of the sweep: the curve is still going there, so this is where the sweep stopped rather than a ${which === 'peak' ? 'resonance' : 'dip'}. Widen the sweep to see past it.`
}

/** One row's figures. */
export interface ReadingsCells {
  min: ValueCell
  minHz: ValueCell
  median: ValueCell
  peak: ValueCell
  peakHz: ValueCell
  z: ValueCell
  phase: string
  r: ValueCell
  x: ValueCell
  lc: ValueCell
  coherence: string
}

export interface ReadingsRow {
  id: string
  name: string
  run: number
  cells: ReadingsCells
  minLimit: SweepLimit
  peakLimit: SweepLimit
  /** Which way the reactance points at the equivalent-circuit frequency — what colours X and L / C. */
  reactance: 'inductive' | 'capacitive' | null
  coherenceTone: CoherenceTone | null
  /** The column the equivalent circuit was actually read from, nearest the frequency asked for. */
  measuredAtHz: number | null
  /** The name of the first row above this one with every cell equal — the row is dimmed and says so. Null when it differs. */
  sameAs: string | null
}

export interface ReadingsTable {
  rows: ReadingsRow[]
  /** "R + L", "R + C", or "R + jX" where the rows disagree — the circuit the group header names. Null with no rows. */
  circuit: string | null
}

/**
 * Which row an earlier one repeats exactly, by name — for the "= acmag=3" chip that dims the copy.
 * Compared on the formatted cells, which is what a reader would compare; null for a row of its own.
 */
export function sameAsEarlier<T>(rows: readonly { name: string; cells: T }[]): (string | null)[] {
  const signatures = rows.map((r) => JSON.stringify(r.cells))
  return signatures.map((signature, i) => {
    const first = signatures.indexOf(signature)
    return first < i ? rows[first].name : null
  })
}

/** The whole table: one row per subject in the order given. */
export function readingsTable(subjects: readonly ReadingsSubject[], cursorHz: number): ReadingsTable {
  const rows: Omit<ReadingsRow, 'sameAs'>[] = subjects.map((subject) => {
    const readings = impedanceReadings(subject.trace, subject.referenceOhms, subject.generatorAmpDbv)
    const equivalent: EquivalentReading | null = equivalentAt(subject.trace, cursorHz)
    const eq = equivalent?.equivalent ?? null
    return {
      id: subject.id,
      name: subject.name,
      run: subject.run,
      cells: {
        min: ohmsCell(readings?.min.ohms ?? null),
        minHz: hzCell(readings?.min.freqHz ?? null),
        median: ohmsCell(readings?.medianOhms ?? null),
        peak: ohmsCell(readings?.peak.ohms ?? null),
        peakHz: hzCell(readings?.peak.freqHz ?? null),
        z: ohmsCell(equivalent?.ohms ?? null),
        phase: formatPhaseCell(equivalent?.phaseDeg ?? null),
        r: ohmsCell(eq?.resistanceOhms ?? null),
        x: ohmsCell(eq?.reactanceOhms ?? null),
        lc: eq ? valueCell(formatReactiveComponent(eq)) : DASH,
        coherence: equivalent && Number.isFinite(equivalent.coherence) ? equivalent.coherence.toFixed(3) : '—',
      },
      minLimit: readings ? sweepLimit(readings.min.freqHz, subject.trace) : null,
      peakLimit: readings ? sweepLimit(readings.peak.freqHz, subject.trace) : null,
      reactance: eq?.inductanceH != null ? 'inductive' : eq?.capacitanceF != null ? 'capacitive' : null,
      coherenceTone: coherenceTone(equivalent?.coherence ?? null),
      measuredAtHz: equivalent?.freqHz ?? null,
    }
  })

  const twins = sameAsEarlier(rows)
  const complete = rows.map((row, i) => ({ ...row, sameAs: twins[i] }))
  return { rows: complete, circuit: circuitName(complete) }
}

function circuitName(rows: readonly ReadingsRow[]): string | null {
  if (rows.length === 0) return null
  const kinds = new Set(rows.map((r) => r.reactance).filter((k) => k !== null))
  if (kinds.size === 1) return kinds.has('inductive') ? 'R + L' : 'R + C'
  return 'R + jX'
}

/** The group header over the equivalent-circuit columns: "Equivalent circuit at 1.00 kHz · R + L". */
export function equivalentHeader(cursorHz: number, circuit: string | null): string {
  const at = `Equivalent circuit at ${formatHz(cursorHz)}`
  return circuit ? `${at} · ${circuit}` : at
}

// ---------------------------------------------------------------------------
// The sparkline
// ---------------------------------------------------------------------------

export interface SparklinePoint {
  x: number
  y: number
}

export interface Sparkline {
  /** An SVG path, or '' for a curve with nothing finite to draw. */
  path: string
  min: SparklinePoint | null
  peak: SparklinePoint | null
  /** Where the equivalent-circuit frequency falls, or null when it is outside the axes. */
  cursorX: number | null
}

export interface SparklineFrame {
  width: number
  height: number
  pad: number
  fromHz: number
  toHz: number
  /** log10 of the lowest and highest |Z| on any curve. */
  fromLogOhms: number
  toLogOhms: number
}

/**
 * The one pair of axes every row's sparkline shares — log frequency over the union of the sweeps,
 * log |Z| over every curve's range — so two rows' lines can be compared by eye, a sparkline scaled
 * to its own curve making a 1 Ω curve and a 100 Ω one the same picture. Null when nothing is finite.
 */
export function sparklineFrame(traces: readonly ImpedanceTrace[], width = 90, height = 28, pad = 4): SparklineFrame | null {
  let fromHz = Infinity
  let toHz = -Infinity
  let lo = Infinity
  let hi = -Infinity
  for (const trace of traces) {
    const ohms = curveOhms(trace)
    trace.freqHz.forEach((f, i) => {
      if (!(f > 0) || !(ohms[i] > 0) || !Number.isFinite(ohms[i])) return
      fromHz = Math.min(fromHz, f)
      toHz = Math.max(toHz, f)
      const l = Math.log10(ohms[i])
      lo = Math.min(lo, l)
      hi = Math.max(hi, l)
    })
  }
  if (!Number.isFinite(fromHz) || !Number.isFinite(lo)) return null
  if (toHz <= fromHz) toHz = fromHz * 10
  // A flat curve still needs a height to be drawn in: a tenth of a decade either side puts it in the middle.
  if (hi - lo < 1e-9) {
    lo -= 0.1
    hi += 0.1
  }
  return { width, height, pad, fromHz, toHz, fromLogOhms: lo, toLogOhms: hi }
}

function xOf(frame: SparklineFrame, hz: number): number {
  const t = Math.log10(hz / frame.fromHz) / Math.log10(frame.toHz / frame.fromHz)
  return frame.pad + t * (frame.width - 2 * frame.pad)
}

function yOf(frame: SparklineFrame, ohms: number): number {
  const t = (Math.log10(ohms) - frame.fromLogOhms) / (frame.toLogOhms - frame.fromLogOhms)
  const clamped = Math.min(1, Math.max(0, t))
  return frame.height - frame.pad - clamped * (frame.height - 2 * frame.pad)
}

/**
 * One row's sparkline, drawn from the curve itself rather than from its summary figures.
 *
 * <p>The curve has up to a few thousand columns and the line is under a hundred pixels wide, so it
 * is averaged per half pixel — in log |Z|, the axis it is drawn on — which keeps the path short
 * without moving any feature a reader could see at this size. The two markers sit on the readings
 * the columns quote, so a marker and its figure cannot disagree.</p>
 */
export function sparkline(trace: ImpedanceTrace, frame: SparklineFrame, cursorHz: number): Sparkline {
  const ohms = curveOhms(trace)
  const points: SparklinePoint[] = []
  let bucket = NaN
  let sumY = 0
  let count = 0
  let lastX = 0

  const flush = () => {
    if (count > 0) points.push({ x: lastX, y: sumY / count })
  }

  trace.freqHz.forEach((f, i) => {
    if (!(f > 0) || !(ohms[i] > 0) || !Number.isFinite(ohms[i])) return
    const x = xOf(frame, f)
    const key = Math.round(x * 2)
    if (key !== bucket) {
      flush()
      bucket = key
      sumY = 0
      count = 0
    }
    sumY += yOf(frame, ohms[i])
    count += 1
    lastX = x
  })
  flush()

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')

  const readings = impedanceReadings(trace, 0, null)
  const marker = (hz: number, value: number): SparklinePoint | null =>
    hz > 0 && value > 0 && Number.isFinite(value) ? { x: xOf(frame, hz), y: yOf(frame, value) } : null

  const inside = cursorHz >= frame.fromHz && cursorHz <= frame.toHz
  return {
    path,
    min: readings ? marker(readings.min.freqHz, readings.min.ohms) : null,
    peak: readings ? marker(readings.peak.freqHz, readings.peak.ohms) : null,
    cursorX: inside ? xOf(frame, cursorHz) : null,
  }
}

// ---------------------------------------------------------------------------
// The At-frequency chips
// ---------------------------------------------------------------------------

/** The three round frequencies the chips offer, beside the one that jumps to the minimum. */
export const EQUIVALENT_PRESETS: readonly { hz: number; label: string }[] = [
  { hz: 100, label: '100 Hz' },
  { hz: 1000, label: '1 kHz' },
  { hz: 10000, label: '10 kHz' },
]

/** Whether a chip is the frequency in force: to within a part in a million, the box holding a typed number. */
export function isAtFrequency(currentHz: number, chipHz: number | null): boolean {
  if (chipHz === null || !Number.isFinite(currentHz) || !(chipHz > 0)) return false
  return Math.abs(currentHz - chipHz) <= chipHz * 1e-6
}

/**
 * The frequency "Min |Z|" jumps to: the first row's minimum, that row being the curve the chart
 * draws solid and the one a reader is looking at. Rounded to four significant figures so the box
 * shows a figure somebody could type back. Null with nothing measured.
 */
export function minimumJumpHz(subjects: readonly ReadingsSubject[]): number | null {
  const first = subjects[0]
  if (!first) return null
  const readings = impedanceReadings(first.trace, first.referenceOhms, first.generatorAmpDbv)
  if (!readings || !(readings.min.freqHz > 0)) return null
  return Number(readings.min.freqHz.toPrecision(4))
}
