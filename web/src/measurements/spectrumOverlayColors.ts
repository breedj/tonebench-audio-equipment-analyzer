import type { OverlayEntry } from '../composables/useMeasurements'
import { FFT_SPECTRUM_KIND } from './kinds'
import {
  LINE_ROLES,
  RESULT_PALETTE_SIZE,
  dashPattern,
  isLineDash,
  resolveLineStyle,
  resultLineKey,
  type LineStyleOverrides,
  type LineStyleSettings,
  type ResolvedLineStyle,
} from '../charts/lineStyles'

/**
 * Fixed run colors for the FFT Spectrum chart (SpectrumChart.vue) and the swatch on each History row
 * (HistoryTable.vue) — color identifies *which measurement* a trace belongs to (live, or one of the
 * history items); channel is told apart by dash instead. The first three match ThdSweepChart's
 * D2/D3/D4 hues, so the same run reads the same way on either chart. Eight history colours, none of
 * them the live trace's blue; a ninth visible item wraps round onto the first (there is no cap on
 * how many may be shown, see useMeasurements).
 *
 * Note the sweep chart splits these dimensions the other way round (hue = quantity, dash = run,
 * lightness = channel — see sweepOverlayStyles.ts): it draws up to eight quantities at once and has
 * no hue left to spend on identifying a run, whereas this chart draws one trace per channel.
 */
// The built-in defaults, which live in charts/lineStyles.ts with every other line's: a chart reads
// them through resolveLineStyle, so a colour set on Configuration ▸ Chart lines reaches it.
export const FFT_LIVE_COLOR = LINE_ROLES['fft.live.left']!.light
export const FFT_OVERLAY_COLORS = Array.from({ length: RESULT_PALETTE_SIZE }, (_, i) => LINE_ROLES[`fft.result.${i + 1}`]!.light)
/** Swatch color for a loaded-but-hidden overlay — it has no position among the visible set below, so no run color to show yet. */
export const FFT_OVERLAY_HIDDEN_COLOR = '#9ca3af'

/** This kind's overlays, in useMeasurements' own (add) order — the sweep screen's history items are filtered out here, not just by shape (missing channelsData) but explicitly by kind. */
export function fftOverlays(overlays: OverlayEntry[]): OverlayEntry[] {
  return overlays.filter((o) => o.detail.kind === FFT_SPECTRUM_KIND)
}

/**
 * The overlay whose stored frequency axis the spectrum chart draws on when nothing is streaming —
 * the first visible FFT overlay that actually carries a channel, or null when there is none.
 *
 * <p>SpectrumChart.computeFrame used `overlays[0]` for this, and that list is app-wide: it is never
 * cleared when the measurement changes (unchecking an item only hides it), so its first entry is
 * routinely a sweep, a response curve or an impedance run belonging to a different screen. Those
 * carry no spectrum channels, so the chart concluded it had nothing to draw and destroyed itself
 * while a perfectly good FFT overlay sat checked underneath. Reported 2026-09-27 — check a history
 * item on the stepped-response screen, then check one on an FFT measurement, and nothing appears.
 * Latent until a measurement switch stopped leaving a live frame behind (measurements/liveOwner.ts),
 * which is what had been supplying the axis.</p>
 *
 * <p>Here rather than in the chart so it can be tested: nothing in a `.vue` file is, under the node
 * environment vitest runs in.</p>
 */
export function spectrumAxisOverlay(overlays: OverlayEntry[]): OverlayEntry | null {
  return (
    fftOverlays(overlays).find(
      (o) => o.visible && o.detail.channelsData.some((c) => c.channel === 0 || c.channel === 1),
    ) ?? null
  )
}

/**
 * The one stored overlay whose min/max band the spectrum chart draws, or null.
 *
 * <p>Overlays are plotted as their column *maxima* only, and that is a real bias rather than a
 * cosmetic one: max-over-N-bins puts a decimated noise floor about 6 dB above where the min/max
 * band sits, so a saved run laid over a live one reads as quieter at the floor than the same
 * measurement does live. Comparing a saved run against a live one is what overlays are *for*, so
 * the one case where the bias actually misleads is worth drawing the band for.</p>
 *
 * <p>Only when it is the single visible one, which is the whole of the rule: any number of overlays
 * plus the live trace can be on screen, and several translucent bands over each other is a picture
 * nobody can read — which is why the band was live-only to begin with. Two or more visible and
 * every overlay goes back to its max line.</p>
 *
 * <p>A channel is still required: an overlay carrying no spectrum (a sweep, a response curve)
 * is not a candidate, the same check <see cref="spectrumAxisOverlay"/> makes.</p>
 */
export function soleBandOverlay(overlays: OverlayEntry[]): OverlayEntry | null {
  const visible = fftOverlays(overlays).filter((o) => o.visible)
  if (visible.length !== 1) return null

  const only = visible[0]
  return only.detail.channelsData.some((c) => c.channel === 0 || c.channel === 1) ? only : null
}

/**
 * The color one FFT overlay draws in, by its position among the other currently-*visible* FFT
 * overlays — recomputed on every call rather than assigned once when the overlay was added, the
 * same convention ThdSweepChart's OVERLAY_DASH indexing uses. That is what keeps the overlays on
 * screen *distinct* colors up to FFT_OVERLAY_COLORS.length of them: the position only wraps once
 * more than that are visible, where a persistent add-order index would collide much sooner once
 * enough had been checked and unchecked.
 *
 * Returns FFT_OVERLAY_HIDDEN_COLOR for an overlay that isn't currently visible (or isn't an FFT
 * overlay at all) — SpectrumChart never plots that trace regardless, but a History row's swatch
 * still needs something to draw for a hidden row.
 */
export function fftOverlayColor(
  overlays: OverlayEntry[],
  id: number,
  dark = false,
  settings?: LineStyleSettings | null,
  overrides?: LineStyleOverrides | null,
): string {
  return fftOverlayStyle(overlays, id, 0, dark, settings, overrides).color
}

/**
 * How one channel of a stored result is drawn on the spectrum chart (charts/lineStyles.ts).
 *
 * <p>The colour is the result's own: the measurement's override for that result, else the bench's
 * colour for its position (<code>fft.result.N</code>). The dash is the channel's — this chart tells
 * L from R by dash on a stored result exactly as on the live trace — so it follows the bench's
 * setting for that live channel unless the measurement overrides this one line. A measurement's
 * override of the live line itself is deliberately not followed: it was set on that one line.</p>
 */
export function fftOverlayStyle(
  overlays: OverlayEntry[],
  id: number,
  channel: 0 | 1,
  dark: boolean,
  settings?: LineStyleSettings | null,
  overrides?: LineStyleOverrides | null,
): ResolvedLineStyle {
  const side = channel === 0 ? 'left' : 'right'
  const key = resultLineKey(id, side)
  const own = overrides?.[key]?.dash
  const dash = isLineDash(own) ? dashPattern(own) : resolveLineStyle(`fft.live.${side}`, dark, settings).dash
  const idx = fftOverlays(overlays)
    .filter((o) => o.visible)
    .findIndex((o) => o.id === id)
  if (idx < 0) return { color: FFT_OVERLAY_HIDDEN_COLOR, dash }
  const color = resolveLineStyle(`fft.result.${(idx % RESULT_PALETTE_SIZE) + 1}`, dark, settings, overrides, key).color
  return { color, dash }
}

/** The role a visible stored result takes its colour from, or null when it is not drawn. */
export function fftOverlayRole(overlays: OverlayEntry[], id: number): string | null {
  const idx = fftOverlays(overlays)
    .filter((o) => o.visible)
    .findIndex((o) => o.id === id)
  return idx < 0 ? null : `fft.result.${(idx % RESULT_PALETTE_SIZE) + 1}`
}
