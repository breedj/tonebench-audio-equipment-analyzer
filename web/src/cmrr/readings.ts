import type { CmrrChannel, CmrrCurves } from '../api/client'

/**
 * How a CMRR run's figures are worked out and written, for the chips on the chart, the
 * Measurements tab, the CSV's reader and the report alike -- one place, so the screen and paper
 * cannot quote a figure two ways.
 *
 * <p><b>CMRR = differential gain − common-mode gain</b>, in dB, so larger is better. Nothing stores
 * it: the run stores the two gains, and this is the one subtraction. A point whose common-mode
 * reading sat within 10 dB of its own floor is a <b>lower bound</b> -- the real rejection is at
 * least what is shown -- printed "≥ 92.1 dB" and left out of Worst, which would otherwise quote the
 * analyzer's floor as the DUT's weakest point. CmrrRunner's floor rule, mirrored.</p>
 */

/** One point's CMRR, and whether it is a lower bound. */
export interface CmrrPoint {
  db: number
  bound: boolean
}

/** The CMRR at every frequency of a channel, null where either gain was not measured. */
export function cmrrPoints(ch: CmrrChannel | null | undefined): (CmrrPoint | null)[] {
  if (!ch) return []
  return ch.differentialGainDb.map((d, i) => {
    const c = ch.commonModeGainDb[i]
    if (d == null || c == null || !Number.isFinite(d) || !Number.isFinite(c)) return null
    return { db: d - c, bound: ch.floored[i] === true }
  })
}

/** "72.4 dB", "≥ 92.1 dB", or a dash. */
export function formatCmrr(p: CmrrPoint | null | undefined): string {
  if (!p) return '—'
  // A figure that rounds to nothing is 0.0, never "-0.0": a run that was not re-cabled reads about
  // zero everywhere, and a column of -0.0 looks like a fault in the arithmetic rather than a result.
  const text = p.db.toFixed(1)
  return `${p.bound ? '≥ ' : ''}${text === '-0.0' ? '0.0' : text} dB`
}

/**
 * The point nearest `targetHz` in log frequency, within a third of an octave -- a chip at 50 Hz
 * must not quote a point an octave away, which on a 3-per-octave grid is never necessary.
 */
export function cmrrAt(curves: CmrrCurves, channel: 'left' | 'right', targetHz: number): CmrrPoint | null {
  const points = cmrrPoints(curves[channel])
  let best = -1
  let bestDistance = Infinity
  curves.freqHz.forEach((f, i) => {
    if (!points[i] || !(f > 0)) return
    const d = Math.abs(Math.log2(f / targetHz))
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  })
  return best >= 0 && bestDistance <= 1 / 3 + 1e-9 ? points[best] : null
}

/** The lowest CMRR that is a measurement rather than a bound, and where; null when every point is a bound or none was measured. */
export function worstCmrr(curves: CmrrCurves, channel: 'left' | 'right'): { point: CmrrPoint; freqHz: number } | null {
  const points = cmrrPoints(curves[channel])
  let worst: { point: CmrrPoint; freqHz: number } | null = null
  points.forEach((p, i) => {
    if (!p || p.bound) return
    if (!worst || p.db < worst.point.db) worst = { point: p, freqHz: curves.freqHz[i] }
  })
  return worst
}

/** How many points of a channel are lower bounds. */
export function boundCount(curves: CmrrCurves, channel: 'left' | 'right'): number {
  return cmrrPoints(curves[channel]).filter((p) => p?.bound).length
}

export function formatHz(hz: number): string {
  return hz >= 1000 ? `${+(hz / 1000).toPrecision(3)} kHz` : `${+hz.toPrecision(3)} Hz`
}

/** One row of the Measurements table: a label, its tooltip, and each input's figure. */
export interface CmrrRow {
  label: string
  title: string
  left: string
  right: string
}

/** The Measurements tab's rows (and the report's), for the channels the curves hold. */
export function cmrrRows(curves: CmrrCurves | null, mainsHz: number): CmrrRow[] {
  const at = (hz: number) => (ch: 'left' | 'right') => (curves && curves[ch] ? formatCmrr(cmrrAt(curves, ch, hz)) : '—')
  const row = (label: string, title: string, f: (ch: 'left' | 'right') => string): CmrrRow => ({ label, title, left: f('left'), right: f('right') })
  const worst = (ch: 'left' | 'right') => {
    if (!curves || !curves[ch]) return '—'
    const w = worstCmrr(curves, ch)
    return w ? `${formatCmrr(w.point)} at ${formatHz(w.freqHz)}` : '—'
  }
  return [
    row(`At ${mainsHz} Hz`, `The rejection at the mains frequency: the hum a balanced line is there to cancel. The nearest point within a third of an octave.`, at(mainsHz)),
    row('At 1 kHz', 'The rejection at 1 kHz, the figure a datasheet usually quotes.', at(1000)),
    row('At 10 kHz', 'The rejection at 10 kHz, where an input’s imbalance in capacitance shows.', at(10000)),
    row(
      'Worst',
      'The lowest rejection over the sweep, and where. Points within 10 dB of the analyzer’s floor are lower bounds and are left out: there the DUT rejects at least that well.',
      worst,
    ),
    row(
      'Bounded points',
      'Points whose common-mode reading sat within 10 dB of its own floor: the CMRR there is at least what is shown.',
      (ch) => (curves && curves[ch] ? String(boundCount(curves, ch)) : '—'),
    ),
  ]
}

/** The figures the chart's chips quote for one input. */
export function cmrrChips(curves: CmrrCurves | null, channel: 'left' | 'right', mainsHz: number): { label: string; value: string; title: string }[] {
  const has = curves != null && curves[channel] != null
  const w = has ? worstCmrr(curves!, channel) : null
  return [
    { label: `${mainsHz} Hz`, value: has ? formatCmrr(cmrrAt(curves!, channel, mainsHz)) : '—', title: 'The rejection at the mains frequency.' },
    { label: '1 kHz', value: has ? formatCmrr(cmrrAt(curves!, channel, 1000)) : '—', title: 'The rejection at 1 kHz.' },
    { label: '10 kHz', value: has ? formatCmrr(cmrrAt(curves!, channel, 10000)) : '—', title: 'The rejection at 10 kHz.' },
    {
      label: 'Worst',
      value: w ? `${formatCmrr(w.point)} · ${formatHz(w.freqHz)}` : '—',
      title: 'The lowest rejection that is a measurement rather than a floor-limited bound.',
    },
  ]
}
