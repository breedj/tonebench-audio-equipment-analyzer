import type { OverlayEntry } from '../composables/useMeasurements'
import { curveOverlayScreen, type CurveOverlayScreen } from './overlayScope'
import {
  LINE_ROLES,
  dashPattern,
  isLineColor,
  isLineDash,
  lineStylePair,
  resolveLineStyle,
  resolvedDashName,
  resultLineKey,
  type LineDash,
  type LineStyleOverrides,
  type LineStyleSettings,
} from '../charts/lineStyles'

/**
 * Run colours for the history items on the frequency-response chart (FrequencyResponseChart.vue),
 * which also draws the impulse screen's gated response -- and the matching swatch in the History
 * tab (HistoryTable.vue).
 *
 * <p>Asked for 2026-12-06: every history item was drawn in the live Gain trace's near-black, solid
 * and at the same width, so three stored runs on one chart were three identical black lines. Now
 * the **live measurement keeps its own colours** at full width -- near-black Gain, blue L, orange R,
 * violet phase -- and each history item gets a hue of its own, a little thinner, its phase drawn in
 * that same hue dashed. So the dark solid line is always "now" and every coloured line is a stored
 * run, and a run's magnitude and phase are matched by colour.</p>
 *
 * <p>Eight `[light, dark]` pairs, chosen around what this chart already uses: none is near-black,
 * blue, orange, violet, emerald (coherence) or pink (delay). Past eight the colours repeat; there is
 * no cap on how many history items may be shown (useMeasurements).</p>
 *
 * <p>The crosstalk view does not use this: there a curve's colour says which channel was driving,
 * and the dash tells the runs apart.</p>
 */
// The pairs themselves are the `resp.result.N` roles' built-in defaults (charts/lineStyles.ts), where
// Configuration ▸ Chart lines can change them; this is the built-in list.
export const RESPONSE_HISTORY_COLORS: readonly (readonly [string, string])[] = Array.from({ length: 8 }, (_, i) => {
  const role = LINE_ROLES[`resp.result.${i + 1}`]!
  return [role.light, role.dark] as const
})

/** A history item's line width relative to the live trace's: thinner, so "now" stays the strongest line. */
export const RESPONSE_HISTORY_WIDTH = 0.8

/** The dash of a history item's phase curve; its magnitude is solid. */
export const RESPONSE_HISTORY_PHASE_DASH = [6, 3]

/** The dash of a history item's delay curve -- denser than the live delay's [10, 4]. */
export const RESPONSE_HISTORY_DELAY_DASH = [2, 3]

/**
 * The visible history items one curve screen draws, in the order the chart draws them -- one
 * definition for the chart (via App.vue) and the rail's swatches, or the two disagree about which
 * colour is whose.
 */
export function visibleCurveOverlays(overlays: OverlayEntry[], screen: CurveOverlayScreen): OverlayEntry[] {
  return overlays.filter(
    (o) =>
      o.visible &&
      ((o.responseTraces?.length ?? 0) > 0 ||
        (o.impedanceTraces?.length ?? 0) > 0 ||
        o.potTracking != null ||
        o.monitor != null ||
        o.inputNoise != null ||
        o.cmrr != null ||
        o.wowFlutter != null) &&
      curveOverlayScreen(o.detail.kind) === screen,
  )
}

/** The `[light, dark]` pair for the history item at `index` among the drawn ones. */
export function responseHistoryColor(index: number): readonly [string, string] {
  const n = RESPONSE_HISTORY_COLORS.length
  return RESPONSE_HISTORY_COLORS[((index % n) + n) % n]
}

/**
 * A stored result's `[light, dark]` colour on the response chart, through the line styles: its own
 * (`result:<id>:run`, set from its legend chip) where the measurement set one, else the bench's for
 * its slot (`resp.result.N`) among the drawn ones, which `drawn` lists in the chart's order.
 */
export function responseResultPair(
  drawn: OverlayEntry[],
  id: number,
  settings: LineStyleSettings | null | undefined,
  overrides: LineStyleOverrides | null | undefined,
): [string, string] {
  const own = overrides?.[resultLineKey(id, 'run')]?.color
  if (isLineColor(own)) return [own, own]
  const n = RESPONSE_HISTORY_COLORS.length
  const idx = drawn.findIndex((o) => o.id === id)
  return lineStylePair(`resp.result.${(((idx < 0 ? 0 : idx) % n) + n) % n + 1}`, settings)
}

/**
 * The dash a stored crosstalk run is drawn in: its own (`result:<id>:run`) where the measurement set
 * one, else the bench's for its run slot (`xtalk.run.N`) — run 0, the curve being read when nothing
 * live is drawn, being solid. Null for one not drawn.
 */
export function crosstalkRunDash(
  drawn: OverlayEntry[],
  id: number,
  liveDrawn: boolean,
  settings: LineStyleSettings | null | undefined,
  overrides: LineStyleOverrides | null | undefined,
): number[] | undefined | null {
  const idx = drawn.findIndex((o) => o.id === id)
  if (idx < 0) return null
  const own = overrides?.[resultLineKey(id, 'run')]?.dash
  if (isLineDash(own)) return dashPattern(own)
  const run = liveDrawn ? idx + 1 : idx
  if (run <= 0) return undefined
  return resolveLineStyle(`xtalk.run.${((run - 1) % 8) + 1}`, false, settings).dash
}

/** The named style {@link crosstalkRunDash} draws a run in, for the legend's picker. */
export function crosstalkRunDashName(
  drawn: OverlayEntry[],
  id: number,
  liveDrawn: boolean,
  settings: LineStyleSettings | null | undefined,
  overrides: LineStyleOverrides | null | undefined,
): LineDash {
  const own = overrides?.[resultLineKey(id, 'run')]?.dash
  if (isLineDash(own)) return own
  const idx = drawn.findIndex((o) => o.id === id)
  const run = liveDrawn ? idx + 1 : idx
  if (idx < 0 || run <= 0) return 'solid'
  return resolvedDashName(`xtalk.run.${((run - 1) % 8) + 1}`, settings)
}
