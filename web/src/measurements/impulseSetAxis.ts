import { parseFrequency } from '../charts/setAxis'
import type { ZoomWindow } from '../charts/zoomHistory'

/**
 * The impulse response chart card's **Set axis** (2026-12-09): its horizontal axis is a time in
 * milliseconds on the Impulse response view — which may start before the impulse, so it may be
 * negative — and a frequency on the gated response and the harmonics, typed as every frequency box
 * is (`2k5`). The value axis is decibels where the view has a typed window: the gated response, the
 * harmonics, and the impulse when it is drawn normalised; in volts the impulse view fits its own.
 */
export type ImpulseAxisX = 'time' | 'frequency'

export interface ImpulseAxisDrafts {
  from: string
  to: string
  top: string
  bottom: string
}

export type ImpulseAxisParse = { ok: true; window: ZoomWindow } | { ok: false; error: string }

function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** The drafts read back into a window; a missing value axis comes back as NaN, which App.vue leaves alone. */
export function parseImpulseAxisDrafts(drafts: ImpulseAxisDrafts, x: ImpulseAxisX, withLevel: boolean): ImpulseAxisParse {
  let yMin = Number.NaN
  let yMax = Number.NaN
  if (withLevel) {
    const top = parseNumber(drafts.top)
    const bottom = parseNumber(drafts.bottom)
    if (top === null || bottom === null) return { ok: false, error: 'Top and Bottom must be numbers.' }
    if (top <= bottom) return { ok: false, error: 'Top must be above Bottom.' }
    yMin = bottom
    yMax = top
  }
  const from = x === 'frequency' ? parseFrequency(drafts.from) : parseNumber(drafts.from)
  const to = x === 'frequency' ? parseFrequency(drafts.to) : parseNumber(drafts.to)
  if (from === null || to === null) return { ok: false, error: 'From and To must be numbers.' }
  if (x === 'frequency' && from <= 0) return { ok: false, error: 'From must be above 0 Hz — the axis is logarithmic.' }
  if (to <= from) return { ok: false, error: 'To must be above From.' }
  return { ok: true, window: { xMin: from, xMax: to, yMin, yMax } }
}

/** A window written into the boxes: three significant figures across, a tenth of a decibel up. */
export function impulseAxisDraftsOf(window: ZoomWindow): ImpulseAxisDrafts {
  const sig3 = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(3))) : '')
  const tenth = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '')
  return { from: sig3(window.xMin), to: sig3(window.xMax), top: tenth(window.yMax), bottom: tenth(window.yMin) }
}
