import type { CrosstalkFloorPointsJson } from '../api/client'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { formatHz } from '../response/format'

export { formatHz }

/** One reading off a crosstalk curve: the level at (or nearest to) a frequency. */
export interface CrosstalkReading {
  freqHz: number
  db: number
  /**
   * The victim read within 10 dB of its own floor here, so the figure is an upper bound: the
   * crosstalk is no more than this, and may be far less.
   */
  floor: boolean
}

/** The figures the Measurements panel and the report quote for one crosstalk trace. */
export interface CrosstalkReadings {
  /** The point nearest `atHz` in log frequency — 1 kHz by default, the figure a spec sheet quotes. */
  at: CrosstalkReading
  /**
   * The worst (highest, least negative) point on the curve that is not the floor -- a figure read
   * off the floor quotes the analyzer, not the DUT. Where every point is the floor, the highest of
   * them, marked.
   */
  worst: CrosstalkReading
  /** The first and last measured points — the band's ends. */
  low: CrosstalkReading
  high: CrosstalkReading
}

/**
 * Reads the quoted figures off a crosstalk trace. Pure: the panel and the report call this on the
 * same trace and print the same numbers. Null for a trace with no points.
 */
export function crosstalkReadings(
  trace: ResponseTrace,
  opts: { atHz?: number; flooredHz?: readonly number[] } = {},
): CrosstalkReadings | null {
  const n = trace.freqHz.length
  if (n === 0 || trace.magnitudeMaxDb.length !== n) return null

  const flooredHz = opts.flooredHz ?? []
  const isFloor = (i: number) => flooredHz.some((f) => Math.abs(f - trace.freqHz[i]) <= 1e-6 * Math.max(1, Math.abs(f)))

  const atHz = opts.atHz ?? 1000
  let nearest = 0
  let nearestDistance = Infinity
  let worst = -1
  let worstOfAll = 0
  for (let i = 0; i < n; i++) {
    const f = trace.freqHz[i]
    if (f > 0) {
      const distance = Math.abs(Math.log(f) - Math.log(atHz))
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearest = i
      }
    }
    if (trace.magnitudeMaxDb[i] > trace.magnitudeMaxDb[worstOfAll]) worstOfAll = i
    if (!isFloor(i) && (worst < 0 || trace.magnitudeMaxDb[i] > trace.magnitudeMaxDb[worst])) worst = i
  }

  const reading = (i: number): CrosstalkReading => ({ freqHz: trace.freqHz[i], db: trace.magnitudeMaxDb[i], floor: isFloor(i) })
  return { at: reading(nearest), worst: reading(worst >= 0 ? worst : worstOfAll), low: reading(0), high: reading(n - 1) }
}

/** The floored frequencies of one direction, by its trace kind; empty for none. */
export function flooredHzFor(kind: ResponseTrace['kind'], floored: readonly CrosstalkFloorPointsJson[] | null | undefined): number[] {
  return floored?.find((f) => f.kind === kind)?.freqHz ?? []
}

/** The floor marks a stored crosstalk result carries in its params_json; empty where there are none or the JSON is not readable. */
export function crosstalkFlooredFromParams(paramsJson: string | null | undefined): CrosstalkFloorPointsJson[] {
  if (!paramsJson) return []
  try {
    const parsed = JSON.parse(paramsJson) as { floored?: CrosstalkFloorPointsJson[] | null }
    return Array.isArray(parsed.floored) ? parsed.floored : []
  } catch {
    return []
  }
}

/** "-64.2 dB", or "≤ -112.0 dB (floor)" where the reading is the victim's floor. */
export function formatCrosstalkDb(reading: CrosstalkReading): string {
  return reading.floor ? `≤ ${reading.db.toFixed(1)} dB (floor)` : `${reading.db.toFixed(1)} dB`
}

/** "L→R" / "R→L" for a crosstalk trace kind; the kind itself for anything else. */
export function crosstalkDirectionLabel(kind: ResponseTrace['kind']): string {
  if (kind === 'CrosstalkLeftToRight') return 'L→R'
  if (kind === 'CrosstalkRightToLeft') return 'R→L'
  return kind
}

/** "−64.2 dB at 1.00 kHz" — one reading as the panel prints it. */
export function formatCrosstalkReading(reading: CrosstalkReading): string {
  return `${formatCrosstalkDb(reading)} at ${formatHz(reading.freqHz)}`
}

