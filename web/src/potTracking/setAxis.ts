import { parseLevel } from '../charts/setAxis'
import type { ZoomWindow } from '../charts/zoomHistory'

/**
 * The potentiometer-tracking chart card's **Set axis** (2026-12-12): the attenuation From/To and the
 * tracking-error Top/Bottom, read together and applied all or none -- the rule every Set axis here
 * follows (charts/setAxis.ts).
 *
 * <p><b>The attenuation axis is reversed on screen</b>: From is the level at the left (0 dB) and To
 * the deeper one at the right, exactly as the Range item's boxes are. A {@link ZoomWindow} is in
 * uPlot's scale terms, where xMin is the <em>deeper</em> end, so From is its xMax and To its xMin.
 * Getting that the wrong way round would open the popover with the two boxes swapped and refuse its
 * own seed.</p>
 */
export interface PotAxisDrafts {
  from: string
  to: string
  top: string
  bottom: string
}

export interface PotAxisWindow {
  xFromDb: number
  xToDb: number
  yTopDb: number
  yBottomDb: number
}

export type PotAxisParse = { ok: true; window: PotAxisWindow } | { ok: false; error: string }

/** The Range item's own limits, so Apply can never write a window the panel would refuse. */
export const POT_AXIS_LIMITS = { xMaxDb: 20, xMinDb: -200, yMaxDb: 60, yMinDb: -60 } as const

/** A tenth of a decibel on attenuation, a hundredth on error: what a drag lands on, rounded to be typed back. */
export function potAxisDraftsOf(seed: ZoomWindow): PotAxisDrafts {
  const fix = (v: number, digits: number) => (Number.isFinite(v) ? String(Number(v.toFixed(digits))) : '')
  return {
    from: fix(Math.max(seed.xMin, seed.xMax), 1),
    to: fix(Math.min(seed.xMin, seed.xMax), 1),
    top: fix(seed.yMax, 2),
    bottom: fix(seed.yMin, 2),
  }
}

export function parsePotAxisDrafts(drafts: PotAxisDrafts): PotAxisParse {
  const from = parseLevel(drafts.from)
  const to = parseLevel(drafts.to)
  const top = parseLevel(drafts.top)
  const bottom = parseLevel(drafts.bottom)
  if (from === null || to === null) return { ok: false, error: 'Attenuation From and To must be numbers.' }
  if (!(from > to)) return { ok: false, error: 'Attenuation From must be above To: the axis runs from a level down to a deeper one.' }
  if (from > POT_AXIS_LIMITS.xMaxDb || to < POT_AXIS_LIMITS.xMinDb) {
    return { ok: false, error: `Attenuation must lie between ${POT_AXIS_LIMITS.xMaxDb} and ${POT_AXIS_LIMITS.xMinDb} dB.` }
  }
  if (top === null || bottom === null) return { ok: false, error: 'Error Top and Bottom must be numbers.' }
  if (!(top > bottom)) return { ok: false, error: 'Error Top must be above Bottom.' }
  if (top > POT_AXIS_LIMITS.yMaxDb || bottom < POT_AXIS_LIMITS.yMinDb) {
    return { ok: false, error: `Error must lie between ${POT_AXIS_LIMITS.yMinDb} and +${POT_AXIS_LIMITS.yMaxDb} dB.` }
  }
  return { ok: true, window: { xFromDb: from, xToDb: to, yTopDb: top, yBottomDb: bottom } }
}
