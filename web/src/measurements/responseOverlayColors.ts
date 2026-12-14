import type { OverlayEntry } from '../composables/useMeasurements'
import { curveOverlayScreen, type CurveOverlayScreen } from './overlayScope'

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
export const RESPONSE_HISTORY_COLORS: readonly (readonly [string, string])[] = [
  ['#b91c1c', '#f87171'], // red -- deep enough to stay off the live right channel's orange
  ['#0891b2', '#22d3ee'], // cyan
  ['#eab308', '#facc15'], // gold
  ['#84cc16', '#bef264'], // lime -- a green would sit on the coherence curve's emerald
  ['#78350f', '#d6a06b'], // brown
  ['#4d7c0f', '#a3e635'], // olive
  ['#1e3a8a', '#93c5fd'], // navy
  ['#64748b', '#94a3b8'], // slate
]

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
