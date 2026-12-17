import type { ThdSweepPoint } from '../api/client'

/**
 * Gain linearity: how far a level sweep's gain wanders from the DUT's own small-signal gain, in dB,
 * against level.
 *
 * <p>Read off the gain every point already carries (`gainDb`, the measured fundamental less the
 * generator level), so nothing is measured or stored for it -- the same as SINAD.</p>
 *
 * <p>**The reference is the gain most of the sweep agrees on**: the median of the largest group of
 * points whose gains lie within {@link GAIN_PLATEAU_DB} of one another. That is the plateau a DUT
 * sits on between its noise-limited bottom and its knee. The first choice, the gain at the point with
 * the lowest THD+N, was measured and dropped (2026-12-17): on the simulator's 4:1 compressor THD+N
 * keeps falling all the way up, so the "cleanest" point was the top one, 15 dB into compression, and
 * every uncompressed point read +15 dB. A fixed reference level would be wrong for a sweep whose span
 * does not include it, and the first point is the noisiest one there is.</p>
 *
 * <p>A compressing amplifier reads a line that leaves 0 dB downward at the knee; an expander or a
 * converter with a low-level error reads a departure at the other end. The figure is per run and per
 * channel, each against its own reference, so two channels or two stored runs are compared by their
 * shape rather than by their absolute gain, which the Magnitude trace already shows.</p>
 */

/**
 * How closely the points of the plateau have to agree. A tenth of a dB is well above the scatter a
 * gain reading has near the bottom of a sweep (hundredths) and well below anything a reader would
 * call a change of gain.
 */
export const GAIN_PLATEAU_DB = 0.1

/**
 * The reference gain of one channel, in dB: the median of the largest group of its gains spanning no
 * more than {@link GAIN_PLATEAU_DB}. Between two groups of the same size the tighter one wins, then
 * the higher -- a DUT's departures from its small-signal gain being compression far more often than
 * expansion. NaN where the channel has no point with a gain.
 */
export function gainReferenceDb(points: readonly ThdSweepPoint[], channel: number): number {
  const gains = points
    .filter((p) => p.channel === channel && Number.isFinite(p.gainDb))
    .map((p) => p.gainDb)
    .sort((a, b) => a - b)
  if (gains.length === 0) return Number.NaN

  let best = { start: 0, end: 1, span: 0 }
  let start = 0
  for (let end = 1; end <= gains.length; end++) {
    while (gains[end - 1] - gains[start] > GAIN_PLATEAU_DB + 1e-12) start++
    const size = end - start
    const span = gains[end - 1] - gains[start]
    const bestSize = best.end - best.start
    // Ascending order makes a later group of equal size and span the higher one.
    if (size > bestSize || (size === bestSize && span <= best.span)) best = { start, end, span }
  }
  const group = gains.slice(best.start, best.end)
  const mid = Math.floor(group.length / 2)
  return group.length % 2 === 1 ? group[mid] : (group[mid - 1] + group[mid]) / 2
}

/**
 * Every point's deviation from its own channel's reference, keyed by the point object, for a chart
 * that draws several runs: each run is passed in separately so a stored run is never measured against
 * the live one's reference.
 */
export function gainDeviations(points: readonly ThdSweepPoint[], into = new Map<ThdSweepPoint, number>()): Map<ThdSweepPoint, number> {
  const references = new Map<number, number>()
  for (const point of points) {
    if (!references.has(point.channel)) references.set(point.channel, gainReferenceDb(points, point.channel))
    into.set(point, point.gainDb - references.get(point.channel)!)
  }
  return into
}

/**
 * A deviation as it is quoted: signed, two decimals, in dB -- "+0.02 dB", "-0.87 dB"; a dash where
 * there is none. An ASCII minus, as every other dB figure in the readings table.
 */
export function formatGainDeviation(db: number): string {
  if (!Number.isFinite(db)) return '—'
  const rounded = Math.round(db * 100) / 100
  if (rounded === 0) return '0.00 dB'
  return `${rounded > 0 ? '+' : '-'}${Math.abs(rounded).toFixed(2)} dB`
}
