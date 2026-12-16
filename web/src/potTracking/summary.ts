import type { PotTrackingBinJson } from '../api/client'
import {
  formatPotAttenuationDb,
  formatPotErrorDb,
  type PotTolerance,
  type PotTrackingReadings,
  type PotVerdict,
} from './readings'

/**
 * The arithmetic behind the potentiometer Measurements tab (design of 2026-12-16): the verdict as
 * a sentence -- how far down the pot tracked inside the tolerance, against the target -- the curve
 * of the error against the attenuation with the tolerance band drawn on it, the seven quoted
 * steps as chips, and the run's own facts. The figures themselves are `readings.ts`' (the chart
 * card's chips and the report read them too); this decides the words and the geometry.
 */

export type BannerTone = 'green' | 'red' | 'amber' | 'slate'

export interface PotBanner {
  tone: BannerTone
  /** The chip's word: Pass, Fail, Not reached. */
  word: string
  /** The sentence the banner leads with. */
  title: string
  /** The line under it: the largest error and which channel ends up louder. */
  detail: string
  /** Where the curve first leaves the tolerance, dB; null when it never does. */
  leavesAtDb: number | null
}

/**
 * Where the curve first leaves ±tolerance on the way down from 0 dB, interpolated between the bin
 * before and the bin that is out -- the figure "tracks within ±1 dB down to ≈ −50.6 dB" quotes.
 * Null when no bin inside the range is outside it. `bins` need not be sorted.
 */
export function leavesToleranceAt(bins: readonly PotTrackingBinJson[], tolerance: Readonly<PotTolerance>): number | null {
  const inRange = bins.filter((b) => b.attenuationDb >= tolerance.downToDb - 1e-9).sort((a, b) => b.attenuationDb - a.attenuationDb)
  const limit = tolerance.toleranceDb
  for (let i = 0; i < inRange.length; i++) {
    const bin = inRange[i]
    if (Math.abs(bin.meanErrorDb) <= limit + 1e-9) continue
    if (i === 0) return bin.attenuationDb
    const prev = inRange[i - 1]
    const target = Math.sign(bin.meanErrorDb) * limit
    const span = bin.meanErrorDb - prev.meanErrorDb
    if (span === 0) return bin.attenuationDb
    const t = (target - prev.meanErrorDb) / span
    return prev.attenuationDb + t * (bin.attenuationDb - prev.attenuationDb)
  }
  return null
}

/** "left gets louder than right the further the pot is turned down" for a positive error. */
export function directionWords(errorDb: number | null | undefined): string {
  if (errorDb == null || !Number.isFinite(errorDb) || Math.abs(errorDb) < 0.005) return ''
  return errorDb > 0 ? 'left gets louder than right the further the pot is turned down' : 'right gets louder than left the further the pot is turned down'
}

function approx(db: number): string {
  return formatPotAttenuationDb(db)
}

export function potBanner(
  readings: PotTrackingReadings,
  bins: readonly PotTrackingBinJson[],
  tolerance: Readonly<PotTolerance>,
): PotBanner {
  const tol = `±${tolerance.toleranceDb} dB`
  const target = formatPotAttenuationDb(tolerance.downToDb)
  const verdict: PotVerdict = readings.verdict
  const max = readings.maxError
  const detail = max
    ? `Largest error ${formatPotErrorDb(max.errorDb)} at ${formatPotAttenuationDb(max.attenuationDb)} · ${directionWords(max.errorDb)}`.replace(/ · $/, '')
    : ''
  switch (verdict) {
    case 'pass':
      return { tone: 'green', word: 'Pass', title: `Tracks within ${tol} all the way down to ${target}`, detail, leavesAtDb: null }
    case 'fail': {
      const leaves = leavesToleranceAt(bins, tolerance)
      return {
        tone: 'red',
        word: 'Fail',
        title: leaves == null ? `Does not track within ${tol} down to ${target}` : `Tracks within ${tol} down to ≈ ${approx(leaves)} — the target was ${target}`,
        detail,
        leavesAtDb: leaves,
      }
    }
    case 'incomplete':
      return {
        tone: 'amber',
        word: 'Not reached',
        title: `Inside ${tol} so far, but the curve only reaches ${formatPotAttenuationDb(readings.followedDownToDb)} — the target was ${target}`,
        detail: 'Turn the pot further down, or the floor stopped the trace before it got there.',
        leavesAtDb: null,
      }
    default:
      return { tone: 'slate', word: '—', title: 'Nothing measured inside the tolerance range yet', detail: '', leavesAtDb: null }
  }
}

export type ChipTone = 'ok' | 'plain' | 'bad' | 'none'

export interface StepChip {
  atDb: number
  label: string
  /** "+0.21", the unit apart. */
  value: string
  unit: string
  tone: ChipTone
}

/**
 * One chip per quoted attenuation. Red where the error is outside the tolerance *and* inside the
 * range the tolerance judges -- a step below the target is followed, not judged, so it is never
 * red; green where it is within half the tolerance; plain between.
 */
export function stepChips(readings: PotTrackingReadings, tolerance: Readonly<PotTolerance>): StepChip[] {
  return readings.at.map((row) => {
    const text = formatPotErrorDb(row.errorDb)
    const value = text.replace(' dB', '')
    const judged = row.atDb >= tolerance.downToDb - 1e-9
    let tone: ChipTone = 'none'
    if (row.errorDb != null) {
      const abs = Math.abs(row.errorDb)
      tone = judged && abs > tolerance.toleranceDb + 1e-9 ? 'bad' : abs <= tolerance.toleranceDb / 2 + 1e-9 ? 'ok' : 'plain'
    }
    return { atDb: row.atDb, label: row.atDb === 0 ? '0 dB' : `${row.atDb.toString().replace('-', '−')} dB`, value, unit: row.errorDb == null ? '' : 'dB', tone }
  })
}

export interface PotPlotBox {
  left: number
  right: number
  top: number
  bottom: number
}

export interface PotPlot {
  /** The left edge's attenuation, 0; the right edge's, negative. */
  fromDb: number
  toDb: number
  /** The error axis runs ±this. */
  yMaxDb: number
  yTicks: number[]
  xTicks: number[]
  /** The curve, bins in order from 0 dB down, as pixel points. */
  points: { x: number; y: number; atDb: number; errorDb: number; bad: boolean }[]
  /** The tolerance band's corners, pixels; its right edge is the deeper of the target and what was followed. */
  band: { x0: number; x1: number; yTop: number; yBottom: number }
  /** The "followed, not judged" stretch beyond the target, or null when the curve stops at it. */
  followedBeyond: { x0: number; x1: number } | null
  /** Where the curve leaves the tolerance, pixels. */
  leave: { x: number; y: number } | null
}

export function plotX(plot: Pick<PotPlot, 'fromDb' | 'toDb'>, box: PotPlotBox, atDb: number): number {
  return box.left + ((plot.fromDb - atDb) / (plot.fromDb - plot.toDb)) * (box.right - box.left)
}

export function plotY(plot: Pick<PotPlot, 'yMaxDb'>, box: PotPlotBox, errorDb: number): number {
  const mid = (box.top + box.bottom) / 2
  const clamped = Math.max(-plot.yMaxDb, Math.min(plot.yMaxDb, errorDb))
  return mid - (clamped / plot.yMaxDb) * ((box.bottom - box.top) / 2)
}

/** The curve of the error against the attenuation, with the tolerance band; null with no bins. */
export function potPlot(
  bins: readonly PotTrackingBinJson[],
  tolerance: Readonly<PotTolerance>,
  readings: PotTrackingReadings,
  box: PotPlotBox,
): PotPlot | null {
  if (bins.length === 0) return null
  const sorted = [...bins].sort((a, b) => b.attenuationDb - a.attenuationDb)
  const deepest = Math.min(tolerance.downToDb, readings.followedDownToDb ?? 0)
  // The next ten below the deepest thing drawn, so a −60 dB target ends on a −70 dB edge and a −84 dB trace on −90.
  const toDb = Math.floor((deepest - 0.001) / 10) * 10
  const maxAbs = Math.max(tolerance.toleranceDb, ...sorted.map((b) => Math.abs(b.meanErrorDb)))
  const yMaxDb = Math.max(2, Math.ceil(maxAbs + 0.25))
  const yStep = yMaxDb <= 3 ? 1 : yMaxDb <= 6 ? 2 : 5
  const yTicks: number[] = []
  for (let v = -Math.floor(yMaxDb / yStep) * yStep; v <= yMaxDb; v += yStep) yTicks.push(v)
  const xTicks: number[] = []
  for (let v = 0; v >= toDb; v -= 10) xTicks.push(v)
  const frame = { fromDb: 0, toDb, yMaxDb }
  const points = sorted.map((b) => ({
    x: plotX(frame, box, b.attenuationDb),
    y: plotY(frame, box, b.meanErrorDb),
    atDb: b.attenuationDb,
    errorDb: b.meanErrorDb,
    bad: b.attenuationDb >= tolerance.downToDb - 1e-9 && Math.abs(b.meanErrorDb) > tolerance.toleranceDb + 1e-9,
  }))
  const targetX = plotX(frame, box, tolerance.downToDb)
  const followedX = readings.followedDownToDb == null ? targetX : plotX(frame, box, readings.followedDownToDb)
  const leaveAt = leavesToleranceAt(bins, tolerance)
  return {
    ...frame,
    yTicks,
    xTicks,
    points,
    band: { x0: box.left, x1: targetX, yTop: plotY(frame, box, tolerance.toleranceDb), yBottom: plotY(frame, box, -tolerance.toleranceDb) },
    followedBeyond: followedX > targetX + 1 ? { x0: targetX, x1: followedX } : null,
    leave: leaveAt == null ? null : { x: plotX(frame, box, leaveAt), y: plotY(frame, box, Math.sign(readings.maxError?.errorDb ?? 1) * tolerance.toleranceDb) },
  }
}

export interface PotRecords {
  valid: number
  total: number
  missing: number
  discarded: number
  fraction: number
}

export function potRecords(status: { validCount: number; pointCount: number; discardedRecords: number }): PotRecords {
  const total = status.pointCount
  return {
    valid: status.validCount,
    total,
    missing: Math.max(0, total - status.validCount),
    discarded: status.discardedRecords,
    fraction: total > 0 ? Math.min(1, status.validCount / total) : 0,
  }
}

/** What "Followed to" means for the verdict it sits under. */
export function followedNote(readings: PotTrackingReadings, tolerance: Readonly<PotTolerance>): string {
  const f = readings.followedDownToDb
  if (f == null) return ''
  return f < tolerance.downToDb - 1e-9 ? 'tracked past the target, not judged there' : f > tolerance.downToDb + 0.5 ? 'stopped short of the target' : 'reached the target'
}
