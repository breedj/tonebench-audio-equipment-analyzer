import {
  isLineColor,
  resolveLineStyle,
  resultLineKey,
  type LineStyleOverrides,
  type LineStyleSettings,
} from '../charts/lineStyles'
import { referenceInk } from './references'
import { curveOverlayScreen } from '../measurements/overlayScope'
import { overlayRunIndex } from '../measurements/sweepOverlayStyles'

/**
 * The oscilloscope's trace inks through the line styles (charts/lineStyles.ts): the open
 * measurement's own choice, then the bench's, then the built-in -- which is what the chart drew
 * with as constants. One place, so the chart, its zoom strip, the card, the History swatch and the
 * pickers that name a source by its colour cannot disagree (the card's math inks were a shade
 * darker than the traces they named until 2026-12-20).
 */
export interface ScopeInks {
  /** The two inputs, by channel index. */
  channel: [string, string]
  /** The THD residual of each input, and the dash that says it is derived. */
  residual: [string, string]
  residualDash: [number[] | undefined, number[] | undefined]
  /** Math 1 and Math 2, by slot - 1. */
  math: [string, string]
  mathDash: [number[] | undefined, number[] | undefined]
  /** A stored capture's base ink per channel; a later one is lifted toward white. */
  reference: [string, string]
  mask: string
  xy: string
}

export function scopeInks(
  dark: boolean,
  settings: LineStyleSettings | null | undefined,
  overrides: LineStyleOverrides | null | undefined,
): ScopeInks {
  const r = (role: string) => resolveLineStyle(role, dark, settings, overrides)
  const residual = [r('scope.residual.left'), r('scope.residual.right')]
  const math = [r('scope.math.1'), r('scope.math.2')]
  return {
    channel: [r('scope.left').color, r('scope.right').color],
    residual: [residual[0].color, residual[1].color],
    residualDash: [residual[0].dash, residual[1].dash],
    math: [math[0].color, math[1].color],
    mathDash: [math[0].dash, math[1].dash],
    reference: [r('scope.ref.left').color, r('scope.ref.right').color],
    mask: r('scope.mask').color,
    xy: r('scope.xy').color,
  }
}

/**
 * The ink one stored capture's channel is drawn in: the colour set on that result if there is one
 * (`result:<id>:run`, both of its channels), else the stored-capture ink of that channel, lifted
 * toward white for each run past the first as before.
 */
export function storedCaptureInk(
  resultId: number,
  channel: number,
  run: number,
  inks: ScopeInks,
  overrides: LineStyleOverrides | null | undefined,
): string {
  const own = overrides?.[resultLineKey(resultId, 'run')]?.color
  if (isLineColor(own)) return own
  return referenceInk(channel, run, inks.reference)
}

/** The stored captures the scope chart draws: ticked, holding a record, of this screen. */
export function drawnScopeCaptures<T extends { id: number; visible: boolean; scopeRecord?: unknown; detail: { kind: string } }>(
  overlays: readonly T[],
): T[] {
  return overlays.filter((o) => o.visible && o.scopeRecord != null && curveOverlayScreen(o.detail.kind) === 'Oscilloscope')
}

/**
 * The ink a stored capture's left channel is drawn in, numbered the way the chart numbers them
 * (one behind a live trace, the first in its place when nothing is live) -- for the History swatch
 * and the card's chip. Null where it is not drawn.
 */
export function storedCaptureSwatch(
  overlays: readonly { id: number; visible: boolean; scopeRecord?: unknown; detail: { kind: string } }[],
  resultId: number,
  liveDrawn: boolean,
  inks: ScopeInks,
  overrides: LineStyleOverrides | null | undefined,
): string | null {
  const slot = drawnScopeCaptures(overlays).findIndex((o) => o.id === resultId)
  if (slot < 0) return null
  return storedCaptureInk(resultId, 0, overlayRunIndex(slot, liveDrawn), inks, overrides)
}
