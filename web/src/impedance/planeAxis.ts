import { parseFrequency, parseLevel } from '../charts/setAxis'
import type { Viewport } from '../charts/planeTransform'

/**
 * The impedance complex plane's **Set axis** (2026-12-09): resistance from/to, reactance
 * top/bottom and the frequency window, read together and applied all or none — the rule every Set
 * axis here follows (charts/setAxis.ts).
 *
 * <p><b>The R and X pair is a request, not a promise.</b> The plane keeps one ohm the same length on
 * both axes (`fitTransform(…, equalAspect)`), so a circle reads as a circle and a phase angle reads
 * true; a window typed with another shape than the plot's is widened on one axis around its own
 * centre. Everything typed is in view; one pair usually shows more. Stretching the plot instead
 * would draw a driver's resonance circle as an ellipse.</p>
 *
 * <p>The frequency pair is the Range panel's: on this view it says which stretch of the locus is
 * drawn rather than being an axis. R can be negative — a measured real part sometimes is.</p>
 */
export interface PlaneAxisDrafts {
  rFrom: string
  rTo: string
  xTop: string
  xBottom: string
  from: string
  to: string
}

export interface PlaneAxisWindow {
  /** Resistance on x, reactance on y, in ohms. */
  plane: Viewport
  fromHz: number
  toHz: number
}

export type PlaneAxisParse = { ok: true; window: PlaneAxisWindow } | { ok: false; error: string }

export function parsePlaneAxisDrafts(drafts: PlaneAxisDrafts): PlaneAxisParse {
  const rFrom = parseLevel(drafts.rFrom)
  const rTo = parseLevel(drafts.rTo)
  const xTop = parseLevel(drafts.xTop)
  const xBottom = parseLevel(drafts.xBottom)
  if (rFrom === null || rTo === null) return { ok: false, error: 'Resistance From and To must be numbers.' }
  if (rTo <= rFrom) return { ok: false, error: 'Resistance To must be above From.' }
  if (xTop === null || xBottom === null) return { ok: false, error: 'Reactance Top and Bottom must be numbers.' }
  if (xTop <= xBottom) return { ok: false, error: 'Reactance Top must be above Bottom.' }
  const from = parseFrequency(drafts.from)
  const to = parseFrequency(drafts.to)
  if (from === null || to === null) return { ok: false, error: 'Frequency From and To must be numbers.' }
  if (from <= 0) return { ok: false, error: 'Frequency From must be above 0 Hz.' }
  if (to <= from) return { ok: false, error: 'Frequency To must be above From.' }
  return { ok: true, window: { plane: { xMin: rFrom, xMax: rTo, yMin: xBottom, yMax: xTop }, fromHz: from, toHz: to } }
}

/** Three significant figures each: ohms over a decade, and hertz the way a box is typed. */
export function planeAxisDraftsOf(plane: Viewport, fromHz: number, toHz: number): PlaneAxisDrafts {
  const sig3 = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(3))) : '')
  return {
    rFrom: sig3(plane.xMin),
    rTo: sig3(plane.xMax),
    xTop: sig3(plane.yMax),
    xBottom: sig3(plane.yMin),
    from: sig3(fromHz),
    to: sig3(toHz),
  }
}
