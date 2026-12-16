import type { CmrrCurves } from '../api/client'
import { cmrrPoints, type CmrrPoint } from './readings'

/**
 * The arithmetic behind the CMRR Measurements tab (design of 2026-12-16): whether the run can be
 * believed, the scale the five cards' bars share, the note under Worst and under the floor-limited
 * count, and the small CMRR-against-frequency plot's geometry. Pure, so it is tested; the panel
 * draws what this returns and every figure it prints is still written by `readings.ts`.
 */

/**
 * A channel whose median CMRR comes under this was driven the same way twice -- CmrrRunner's
 * `CmrrRequest.NotRecabledDb`, mirrored, so the banner and the runner's own warning agree.
 */
export const NOT_RECABLED_DB = 6

export type CmrrChannelName = 'left' | 'right'

export interface CmrrValidity {
  /** `none`: this input was not read. */
  state: 'valid' | 'invalid' | 'none'
  /** The median over the measured points; null when there are none. */
  medianDb: number | null
  /** The lowest and highest CMRR over the measured points. */
  minDb: number | null
  maxDb: number | null
  /** "differential and common-mode steps differ by 58–90 dB", or null where nothing was measured. */
  spreadText: string | null
}

function measured(points: (CmrrPoint | null)[]): CmrrPoint[] {
  return points.filter((p): p is CmrrPoint => p != null)
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** Whether a channel's run reads as a rejection or as the same wiring driven twice. */
export function cmrrValidity(curves: CmrrCurves | null, channel: CmrrChannelName): CmrrValidity {
  const ch = curves?.[channel] ?? null
  const points = measured(cmrrPoints(ch))
  if (!ch || points.length === 0) return { state: 'none', medianDb: null, minDb: null, maxDb: null, spreadText: null }
  const dbs = points.map((p) => p.db)
  const med = median(dbs)!
  const minDb = Math.min(...dbs)
  const maxDb = Math.max(...dbs)
  const invalid = med < NOT_RECABLED_DB
  return {
    state: invalid ? 'invalid' : 'valid',
    medianDb: med,
    minDb,
    maxDb,
    spreadText: invalid ? null : `differential and common-mode steps differ by ${Math.round(minDb)}–${Math.round(maxDb)} dB`,
  }
}

/** The dB every bar on the tab is scaled to: 100, or the next 20 above the best reading, so five bars compare by eye. */
export function cmrrScaleDb(curves: CmrrCurves | null, channel: CmrrChannelName): number {
  const points = measured(cmrrPoints(curves?.[channel] ?? null))
  const best = points.length ? Math.max(...points.map((p) => p.db)) : 0
  return Math.max(100, Math.ceil(best / 20) * 20)
}

/** A bar's fill, 0..1, on a scale; negative CMRR draws nothing. */
export function cmrrBarFraction(db: number | null | undefined, scaleDb: number): number {
  if (db == null || !Number.isFinite(db) || scaleDb <= 0) return 0
  return Math.min(1, Math.max(0, db / scaleDb))
}

/**
 * Where the rejection starts to fall away, and how fast: the first frequency past the best reading
 * that is 3 dB under it, and the slope from there to the worst measured point in dB an octave.
 * Null when the curve does not fall, or falls less than the 3 dB a knee needs, or by under 1 dB an octave.
 */
export function cmrrFall(curves: CmrrCurves | null, channel: CmrrChannelName): { kneeHz: number; dbPerOctave: number } | null {
  const ch = curves?.[channel]
  if (!curves || !ch) return null
  const points = cmrrPoints(ch)
  let bestIdx = -1
  points.forEach((p, i) => {
    if (p && !p.bound && (bestIdx < 0 || p.db > points[bestIdx]!.db)) bestIdx = i
  })
  if (bestIdx < 0) return null
  const plateau = points[bestIdx]!.db
  let kneeIdx = -1
  for (let i = bestIdx; i < points.length; i++) {
    const p = points[i]
    if (p && !p.bound && p.db <= plateau - 3) {
      kneeIdx = i
      break
    }
  }
  if (kneeIdx < 0) return null
  // The last measured point above the knee carries the slope: the worst one, where the fall has gone furthest.
  let endIdx = kneeIdx
  points.forEach((p, i) => {
    if (i > kneeIdx && p && !p.bound && p.db <= points[endIdx]!.db) endIdx = i
  })
  const kneeHz = curves.freqHz[kneeIdx]
  const endHz = curves.freqHz[endIdx]
  if (!(endHz > kneeHz * 1.5)) return null
  const slope = (points[kneeIdx]!.db - points[endIdx]!.db) / Math.log2(endHz / kneeHz)
  if (slope < 1) return null
  return { kneeHz, dbPerOctave: slope }
}

function fmtHz(hz: number): string {
  return hz >= 1000 ? `${+(hz / 1000).toPrecision(3)} kHz` : `${+hz.toPrecision(3)} Hz`
}

/** The line under Worst: where it is, and how the rejection falls to it. */
export function worstNote(freqHz: number, fall: { kneeHz: number; dbPerOctave: number } | null): string {
  const where = `at ${fmtHz(freqHz)}`
  return fall ? `${where} · falls ~${Math.round(fall.dbPerOctave)} dB/oct above ${fmtHz(fall.kneeHz)}` : where
}

export interface CmrrFloorSummary {
  count: number
  total: number
  /** What the count means in words, or why it is nothing. */
  note: string
}

/** How many points sat at the noise floor, and where, in the words the card prints. */
export function cmrrFloorSummary(curves: CmrrCurves | null, channel: CmrrChannelName): CmrrFloorSummary {
  const ch = curves?.[channel]
  if (!curves || !ch) return { count: 0, total: 0, note: '' }
  const points = cmrrPoints(ch)
  const total = measured(points).length
  const boundIdx = points.map((p, i) => (p?.bound ? i : -1)).filter((i) => i >= 0)
  if (boundIdx.length === 0) return { count: 0, total, note: 'no point reached the noise floor' }
  const last = boundIdx[boundIdx.length - 1]
  const first = boundIdx[0]
  const contiguousFromStart = first === points.findIndex((p) => p != null) && boundIdx.length === boundIdx.filter((i) => i <= last).length && !points.slice(0, last + 1).some((p) => p && !p.bound)
  if (contiguousFromStart) {
    const next = points.findIndex((p, i) => i > last && p != null)
    const where = next >= 0 ? `below ${fmtHz(curves.freqHz[next])}` : `up to ${fmtHz(curves.freqHz[last])}`
    return { count: boundIdx.length, total, note: `${where} the residual sat at the noise floor; shown as ≥` }
  }
  return { count: boundIdx.length, total, note: `the residual sat at the noise floor from ${fmtHz(curves.freqHz[first])}; shown as ≥` }
}

// ---- the small plot -------------------------------------------------------------------------

export interface CmrrPlotBox {
  left: number
  right: number
  top: number
  bottom: number
}

export interface CmrrPlotPoint {
  hz: number
  db: number
  bound: boolean
  x: number
  y: number
}

export interface CmrrPlot {
  fromHz: number
  toHz: number
  topDb: number
  /** Measured points, in frequency order. */
  points: CmrrPlotPoint[]
  /** Index into `points` of the worst measured (non-bound) point, or -1. */
  worst: number
  xTicks: number[]
  yTicks: number[]
}

/** The decades and the 2/5 steps the plot labels, kept to the span. */
const X_TICK_CANDIDATES = [20, 100, 1000, 10000, 20000]

export function cmrrPlot(curves: CmrrCurves | null, channel: CmrrChannelName, box: CmrrPlotBox, scaleDb: number): CmrrPlot | null {
  const ch = curves?.[channel]
  if (!curves || !ch) return null
  const raw = cmrrPoints(ch)
  const fromHz = 20
  const toHz = Math.max(20000, ...curves.freqHz.filter((f) => f > 0))
  const lx = Math.log10(fromHz)
  const span = Math.log10(toHz) - lx
  const points: CmrrPlotPoint[] = []
  raw.forEach((p, i) => {
    const hz = curves.freqHz[i]
    if (!p || !(hz > 0)) return
    const x = box.left + ((Math.log10(Math.max(hz, fromHz)) - lx) / span) * (box.right - box.left)
    const clamped = Math.min(scaleDb, Math.max(0, p.db))
    const y = box.bottom - (clamped / scaleDb) * (box.bottom - box.top)
    points.push({ hz, db: p.db, bound: p.bound, x, y })
  })
  points.sort((a, b) => a.hz - b.hz)
  let worst = -1
  points.forEach((p, i) => {
    if (!p.bound && (worst < 0 || p.db < points[worst].db)) worst = i
  })
  const yTicks: number[] = []
  for (let v = 0; v <= scaleDb; v += 20) yTicks.push(v)
  return { fromHz, toHz, topDb: scaleDb, points, worst, xTicks: X_TICK_CANDIDATES.filter((t) => t <= toHz), yTicks }
}

export function cmrrPlotX(plot: CmrrPlot, box: CmrrPlotBox, hz: number): number {
  const lx = Math.log10(plot.fromHz)
  return box.left + ((Math.log10(hz) - lx) / (Math.log10(plot.toHz) - lx)) * (box.right - box.left)
}

export function cmrrPlotY(plot: CmrrPlot, box: CmrrPlotBox, db: number): number {
  return box.bottom - (Math.min(plot.topDb, Math.max(0, db)) / plot.topDb) * (box.bottom - box.top)
}

export function formatXTick(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz)
}

/**
 * The run's warning without the sentence the banner now says: CmrrRunner notes an input driven the
 * same way twice as "The left input's CMRR is about 0 dB across the sweep, ... before Continue?",
 * and the invalid-run banner leads with that finding and what to do, so printing it again beneath
 * is the same thing twice. Every other note on the line -- flagged points, the floor-limited ones --
 * stays. Null when nothing else is left.
 */
export function warningWithoutNotRecabled(warning: string | null, channel: CmrrChannelName): string | null {
  if (!warning) return null
  const re = new RegExp(`The ${channel} input's CMRR is about [^]*?before Continue\\?\\s*`, 'i')
  const rest = warning.replace(re, '').trim()
  return rest.length > 0 ? rest : null
}
