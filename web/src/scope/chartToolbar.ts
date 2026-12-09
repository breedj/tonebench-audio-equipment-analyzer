import { stepLadder } from '../panels/stepperGrid'
import { recordSecondsFor, SCOPE_TIME_PER_DIVISION_LADDER, timePerDivisionFor } from './timeAxis'
import { roundVoltsForWindow, snapVoltsPerDivision, VOLTS_PER_DIVISION_LADDER } from './voltAxis'

/**
 * The arithmetic behind the four steppers on the oscilloscope's chart toolbar (HANDOVER.md §3.4) —
 * Time/div, V/div, Centre and Trigger level.
 *
 * <p><b>The same answers as the rail's own tiles</b>, which is the point of having it here: a press
 * on the toolbar's V/div and a press on the Vertical panel's must land on the same rung, or the two
 * controls for one setting would drift apart. The panels keep their own copies of three of these
 * as functions over their own state; what this file adds is the trigger level's step, which no
 * panel had (the level was typed or dragged), and pure forms of the rest a test can reach.</p>
 */

/** Mirrors `OscilloscopeRequest.MinRecordSeconds` / `MaxRecordSeconds` — the Acquisition panel's bounds. */
export const SCOPE_MIN_RECORD_SECONDS = 0.00002
export const SCOPE_MAX_RECORD_SECONDS = 1

/**
 * The timebase rungs, plus whatever this measurement was captured at — the Acquisition panel's
 * rule: a record stored at an odd length reopens reading what it captured, not the nearest detent.
 */
export function timePerDivisionRungs(recordSeconds: number): number[] {
  const current = timePerDivisionFor(recordSeconds)
  const rungs = [...SCOPE_TIME_PER_DIVISION_LADDER]
  if (Number.isFinite(current) && current > 0 && !rungs.some((r) => Math.abs(r - current) < r * 1e-6)) {
    rungs.push(current)
    rungs.sort((a, b) => a - b)
  }
  return rungs
}

/** The record a picked timebase asks for, inside the server's bounds. */
export function recordSecondsForTimePerDivision(timePerDivisionS: number): number {
  if (!Number.isFinite(timePerDivisionS) || timePerDivisionS <= 0) return Number.NaN
  return Math.min(SCOPE_MAX_RECORD_SECONDS, Math.max(SCOPE_MIN_RECORD_SECONDS, recordSecondsFor(timePerDivisionS)))
}

/** One rung of the timebase, as the record it asks for. */
export function steppedRecordSeconds(recordSeconds: number, direction: 1 | -1): number {
  const rungs = timePerDivisionRungs(recordSeconds)
  return recordSecondsForTimePerDivision(stepLadder(rungs, timePerDivisionFor(recordSeconds), direction))
}

/** One rung of V/div — the Vertical panel's `stepVoltsPerDivision`. */
export function steppedVoltsPerDivision(voltsPerDivision: number, direction: 1 | -1): number {
  return snapVoltsPerDivision(stepLadder(VOLTS_PER_DIVISION_LADDER, voltsPerDivision, direction))
}

/** One division of the centre, rounded onto its own grid — the Vertical panel's `stepOffset`. */
export function steppedCentre(offsetV: number, voltsPerDivision: number, direction: 1 | -1): number {
  if (!Number.isFinite(voltsPerDivision) || voltsPerDivision <= 0) return offsetV
  return roundVoltsForWindow(offsetV + direction * voltsPerDivision, voltsPerDivision * 8)
}

/**
 * One press of the trigger level: <b>a tenth of a division</b>, the level cursors' own step.
 *
 * <p>Not a whole division, which is the centre's step: a trigger level is placed on an edge, and a
 * division is a quarter of a modest sine's swing — the line would jump straight past the edge it
 * was being walked onto. A tenth is still visible on the chart at every V/div, and ten presses are
 * one division. Rounded against the window as a dragged level is, so the box reads "0.15" rather
 * than the arithmetic's own digits.</p>
 */
export function steppedTriggerLevel(levelV: number, voltsPerDivision: number, direction: 1 | -1): number {
  if (!Number.isFinite(voltsPerDivision) || voltsPerDivision <= 0) return levelV
  const step = voltsPerDivision / 10
  const k = (Number.isFinite(levelV) ? levelV : 0) / step
  const onGrid = Math.abs(k - Math.round(k)) < 1e-6
  // Off the grid (dragged to 0.1372), the first press lands on it — 0.15 up, 0.10 down — rather
  // than carrying the drag's fraction of a step for ever.
  const next = onGrid ? Math.round(k) + direction : direction > 0 ? Math.ceil(k) : Math.floor(k)
  return roundVoltsForWindow(next * step, voltsPerDivision * 8)
}
