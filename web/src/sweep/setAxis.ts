import { parseFrequency, parseLevel } from '../charts/setAxis'
import type { ZoomWindow } from '../charts/zoomHistory'

/**
 * The sweep chart toolbar's **Set axis** popover: four typed boxes, read together and applied all
 * or none — the FFT popover's rule (charts/setAxis.ts) over the sweep chart's two axes.
 *
 * <p>What differs is the axes. The y window is in whatever the unit toggle says: percent, which is
 * a log axis and so refuses zero and below; or dB / SINAD, which take a sign. The x window is a
 * frequency or a level (volts, watts), both log axes, so both must be above zero; the frequency box
 * reads "20k" as the FFT one does, and the level box takes a plain number.</p>
 *
 * <p>The window is handed to App.vue's onSweepAxisWindow — the path the zoom's old "write this into
 * the panel" button took — which snaps the two dropdown axes (frequency and percent) outward onto
 * a value their lists offer, so a typed 0.00003 % lands on the next rung down.</p>
 */
export interface SweepAxisDrafts {
  top: string
  bottom: string
  from: string
  to: string
}

export type SweepAxisParse = { ok: true; window: ZoomWindow } | { ok: false; error: string }

export function parseSweepAxisDrafts(drafts: SweepAxisDrafts, yIsPercent: boolean, xIsFrequency: boolean): SweepAxisParse {
  const top = parseLevel(drafts.top)
  const bottom = parseLevel(drafts.bottom)
  const readX = xIsFrequency ? parseFrequency : parseLevel
  const from = readX(drafts.from)
  const to = readX(drafts.to)
  if (top === null || bottom === null) return { ok: false, error: 'Top and Bottom must be numbers.' }
  if (yIsPercent && bottom <= 0) return { ok: false, error: 'Bottom must be above 0 % — the axis is logarithmic.' }
  if (top <= bottom) return { ok: false, error: 'Top must be above Bottom.' }
  if (from === null || to === null) return { ok: false, error: 'From and To must be numbers.' }
  if (from <= 0) return { ok: false, error: 'From must be above 0 — the axis is logarithmic.' }
  if (to <= from) return { ok: false, error: 'To must be above From.' }
  return { ok: true, window: { xMin: from, xMax: to, yMin: bottom, yMax: top } }
}

/**
 * A window written back into the boxes, rounded to what anybody would type: three significant
 * figures on the log axes, a tenth of a decibel on a dB one — a zoom's window is a drag, and
 * 0.0001437218 % is not a figure to edit. `fineDb` keeps a hundredth instead, for the gain-linearity
 * axis, whose whole window can be a few tenths of a decibel.
 */
export function sweepAxisDraftsOf(window: ZoomWindow, yIsPercent: boolean, fineDb = false): SweepAxisDrafts {
  const scale = fineDb ? 100 : 10
  const y = (v: number) => (yIsPercent ? significant(v) : String(Math.round(v * scale) / scale))
  return { top: y(window.yMax), bottom: y(window.yMin), from: significant(window.xMin), to: significant(window.xMax) }
}

function significant(v: number): string {
  if (!Number.isFinite(v)) return ''
  // Number() drops the trailing zeros toPrecision leaves; below 1e-6 that turns to exponent notation,
  // which parseLevel reads back.
  return String(Number(v.toPrecision(3)))
}
