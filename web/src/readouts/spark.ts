import type { MetricTile } from '../metrics'
import { readoutParts } from './widgets'

/**
 * A Readouts tile's optional sparkline (Joost's design of 2026-12-11): the reading across the sweep's
 * points — the point the readings are of ringed — or, where there is no sweep, across the last
 * readings taken.
 *
 * <p>Pure, for this project's usual reason. Two decisions:</p>
 * <ul>
 *   <li><b>The value plotted is the bar's where there is one</b>, which is a level in dB — so a
 *   percentage is drawn on what is a log scale (THD 0.001 % to 0.1 % is two decades, not a flat line
 *   with one spike), and a voltage that the figure prints in mV at one point and V at the next is
 *   one quantity, not two. A reading with no bar is plotted from its figure, in the figure's own
 *   unit; a frequency in kHz is turned back into Hz first, and frequencies are drawn on a log scale
 *   as the chart draws them.</li>
 *   <li><b>A point with no figure is a gap</b>, never a zero: n/a on one sweep point must not read as
 *   the reading falling to nothing.</li>
 * </ul>
 */
export interface SparkValue {
  value: number
  /** Draw on a log scale: a frequency. */
  log: boolean
  /**
   * The least span the line's height stands for, in the value's own unit: 1 dB for a reading drawn
   * at its bar's level. Without it a series that hardly moves — a level steady to a few hundredths
   * of a dB — is stretched to the full height and reads as a swing (measured 2026-12-11: a sweep's
   * RMS at 199.5 mV on every point drew a zig-zag). Absent: 1 % of the values' size.
   */
  minSpan?: number
}

export function sparkValue(tile: MetricTile | undefined): SparkValue | null {
  if (!tile || tile.caveat) return null
  if (tile.bar && Number.isFinite(tile.bar.value)) return { value: tile.bar.value, log: false, minSpan: 1 }
  const { figure, unit } = readoutParts(tile.value)
  const n = Number(figure.replace('−', '-'))
  if (!Number.isFinite(n)) return null
  if (unit === 'kHz') return { value: n * 1000, log: true }
  if (unit === 'Hz') return { value: n, log: true }
  return { value: n, log: false }
}

export interface SparkGeometry {
  /** The SVG path of the line, gaps breaking it. Empty with fewer than one finite point. */
  path: string
  /** Each point's position, null for a gap. */
  points: ({ x: number; y: number } | null)[]
}

/**
 * Lays values out across `width` × `height` (a margin of `pad` all round), each on its own scale:
 * the lowest at the bottom, the highest at the top, a flat series through the middle.
 */
export function sparkGeometry(values: readonly (SparkValue | null)[], width: number, height: number, pad = 4): SparkGeometry {
  const log = values.some((v) => v?.log)
  const ys = values.map((v) => (v && (!log || v.value > 0) ? (log ? Math.log10(v.value) : v.value) : null))
  const finite = ys.filter((y): y is number => y !== null && Number.isFinite(y))
  if (finite.length === 0) return { path: '', points: values.map(() => null) }
  let lo = Math.min(...finite)
  let hi = Math.max(...finite)
  // Widened about its middle to the least span the values allow (see SparkValue.minSpan): on a log
  // scale a tenth of a decade, else the stated span or 1 % of the values' size.
  const stated = values.find((v) => v?.minSpan !== undefined)?.minSpan
  const least = log ? 0.1 : (stated ?? 0.01 * Math.max(Math.abs(lo), Math.abs(hi)))
  if (hi - lo < least) {
    const mid = (hi + lo) / 2
    lo = mid - least / 2
    hi = mid + least / 2
  }
  const n = values.length
  const xAt = (i: number) => (n === 1 ? width / 2 : pad + ((width - 2 * pad) * i) / (n - 1))
  const yAt = (y: number) => (hi === lo ? height / 2 : height - pad - ((height - 2 * pad) * (y - lo)) / (hi - lo))
  const points = ys.map((y, i) => (y === null || !Number.isFinite(y) ? null : { x: xAt(i), y: yAt(y) }))
  let path = ''
  let pen = false
  for (const p of points) {
    if (!p) {
      pen = false
      continue
    }
    path += `${pen ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`
    pen = true
  }
  return { path, points }
}

/** How many live readings a sparkline keeps where there is no sweep: about half a minute at the display's rate. */
export const LIVE_SPARK_LENGTH = 60
