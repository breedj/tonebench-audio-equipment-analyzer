import { parseFrequency, parseLevel } from '../charts/setAxis'
import type { ZoomWindow } from '../charts/zoomHistory'

/**
 * The frequency-response chart card's **Set axis** popover: typed boxes, read together and applied
 * all or none — the FFT popover's rule (charts/setAxis.ts).
 *
 * <p>The frequency pair is on every projection, the level or gain pair under Bode only: the
 * complex views' value axes are fitted or set in their own Range sections (the Nichols gain and the
 * pole–zero windows), which this does not try to replace. Without a level the parsed window carries
 * NaN for y, and App.vue writes only the frequency pair.</p>
 *
 * <p>App.vue snaps the frequency pair outward onto the Range panel's dropdown lists
 * (snapResponseXWindow), so a typed 37 Hz lands on the next rung down.</p>
 */
export interface ResponseAxisDrafts {
  top: string
  bottom: string
  from: string
  to: string
}

export type ResponseAxisParse = { ok: true; window: ZoomWindow } | { ok: false; error: string }

export function parseResponseAxisDrafts(drafts: ResponseAxisDrafts, withLevel: boolean): ResponseAxisParse {
  let yMin = Number.NaN
  let yMax = Number.NaN
  if (withLevel) {
    const top = parseLevel(drafts.top)
    const bottom = parseLevel(drafts.bottom)
    if (top === null || bottom === null) return { ok: false, error: 'Top and Bottom must be numbers.' }
    if (top <= bottom) return { ok: false, error: 'Top must be above Bottom.' }
    yMin = bottom
    yMax = top
  }
  const from = parseFrequency(drafts.from)
  const to = parseFrequency(drafts.to)
  if (from === null || to === null) return { ok: false, error: 'From and To must be numbers.' }
  if (from <= 0) return { ok: false, error: 'From must be above 0 Hz — the axis is logarithmic.' }
  if (to <= from) return { ok: false, error: 'To must be above From.' }
  return { ok: true, window: { xMin: from, xMax: to, yMin, yMax } }
}

/**
 * A window written back into the boxes: three significant figures in Hz, and on the value axis a
 * tenth of a decibel — or, for an axis in ohms (`'sig3'`), three significant figures, a tenth of an
 * ohm being the whole of a fixture's milliohms.
 */
export function responseAxisDraftsOf(window: ZoomWindow, level: 'tenth' | 'sig3' = 'tenth'): ResponseAxisDrafts {
  const db = (v: number) =>
    !Number.isFinite(v) ? '' : level === 'sig3' ? String(Number(v.toPrecision(3))) : String(Math.round(v * 10) / 10)
  const hz = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(3))) : '')
  return { top: db(window.yMax), bottom: db(window.yMin), from: hz(window.xMin), to: hz(window.xMax) }
}
