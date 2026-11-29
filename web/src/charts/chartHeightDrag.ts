import { MIN_RESULT_CHART_HEIGHT_PX } from './dimensions'

/**
 * The tallest a chart may be dragged to, and the ceiling a stored height is read through.
 *
 * <p>Bounded at all for two reasons rather than one. A drag that ran away — a pointer lost outside
 * the window, a touch gesture the browser reported oddly — would otherwise leave a chart several
 * screens tall with the page scrolled somewhere inside it, and the way back is a control the reader
 * cannot see. And a stored document is read on every startup: a figure that is not a number, or one
 * somebody edited to a hundred thousand, must come back as a usable chart rather than as a wall.</p>
 *
 * <p>4000 px is past any display this runs on while still leaving a deliberately tall chart — one
 * made tall so a decay surface or a crowded spectrum can be scrolled through — comfortably inside
 * it. It is not a statement about screens, it is the point past which the control has clearly
 * stopped doing what it was reached for.</p>
 */
export const MAX_RESULT_CHART_HEIGHT_PX = 4000

/**
 * How far one arrow-key press moves the height.
 *
 * <p>The grip is focusable, so the whole of this gesture has to be reachable from the keyboard —
 * and a step has to be large enough to get somewhere in a few presses while still landing on a
 * figure somebody meant. 16 px is about one line of the axis labels this is read against.</p>
 */
export const CHART_HEIGHT_KEY_STEP_PX = 16

/**
 * Reads a height — dragged, typed by a key, or read back out of the stored document — as one this
 * chart can actually be given.
 *
 * <p>Anything that is not a finite number answers null rather than a figure: a corrupt document, or
 * a `NaN` out of a measurement taken while the element was not laid out, must read as "no override"
 * and fall back to the fit, never as a chart of some arbitrary height nobody chose.</p>
 */
export function clampChartHeight(px: number | null | undefined): number | null {
  if (px === null || px === undefined || !Number.isFinite(px)) return null
  return Math.round(Math.min(MAX_RESULT_CHART_HEIGHT_PX, Math.max(MIN_RESULT_CHART_HEIGHT_PX, px)))
}

/**
 * The height a drag has reached: where it started plus how far the pointer has moved down.
 *
 * <p>Taken from the pointer's distance from where it went down, never from the previous move: a
 * sum of per-move deltas drifts against the pointer whenever a move is coalesced or the height is
 * clamped, so the grip would slide out from under the cursor over a long drag. Measured from the
 * start, the grip is wherever the pointer is and a drag that pushes past a bound and comes back
 * returns to exactly the height it passed through.</p>
 */
export function heightFromDrag(startHeightPx: number, pointerDeltaPx: number): number {
  return clampChartHeight(startHeightPx + pointerDeltaPx) ?? MIN_RESULT_CHART_HEIGHT_PX
}

/**
 * The key one chart's height is stored under.
 *
 * <p><b>Per measurement kind</b>, like the panel order and for its reasons: open another FFT
 * measurement and the chart is the height the last one was left at, because how tall somebody likes
 * their chart is a habit of the bench rather than a property of what was measured.</p>
 *
 * <p>`chart` distinguishes two charts that are on screen <i>at the same time</i> within one kind.
 * Most screens need none: the fitted charts of a kind are nearly all alternatives chosen by a view
 * switch — Bode against Nyquist against the s-plane, the oscilloscope against X–Y against the eye —
 * and one height across those is what a reader wants rather than a surprise. A screen that really
 * does show two at once passes its own, and nothing else has to change.</p>
 *
 * <p>Null for a kind that is not known yet (the measurement list has not answered), which reads as
 * "do not store and do not restore" — better than writing a height under a key that will mean a
 * different chart a moment later.</p>
 */
export function chartHeightKey(
  kind: string | null | undefined,
  chart?: string | null,
): string | null {
  if (!kind) return null
  return chart ? `${kind}:${chart}` : kind
}
