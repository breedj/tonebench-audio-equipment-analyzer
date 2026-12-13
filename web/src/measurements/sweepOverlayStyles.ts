import type { OverlayEntry } from '../composables/useMeasurements'
import { sweepOverlayScreen, type SweepOverlayScreen } from './overlayScope'

/**
 * Line styling for the THD-vs-frequency chart (ThdSweepChart.vue), its legend, and the sweep
 * screen's History tab (HistoryTable.vue). The sweep counterpart of
 * spectrumOverlayColors.ts, which does the same job for the FFT chart.
 *
 * A typical screen is a few runs (live + history) x 2 channels x up to 8 traces, and three
 * orthogonal things have to stay readable at once. Each gets the visual variable
 * that matches how many levels it needs:
 *
 *   quantity (8: THD, D2..D6+, Magn, Noise)  -> hue      (only hue reliably carries 8)
 *   run      (live + history)                -> dash     (distinct up to SWEEP_OVERLAY_DASH.length + 1)
 *   channel  (2: L/R)                        -> lightness + width
 *
 * Hue stays bound to the quantity: painting a whole stored run in one colour was tried and dropped,
 * because it made the *same quantity, then versus now* comparison -- the one thing a history
 * overlay exists for -- the one comparison it could not show. See TRACES in ThdSweepChart.vue.
 *
 * What this module fixes is the collision that came out of that: dash used to encode run *and*
 * channel, by concatenating the channel's pattern onto the run's ([20,5] for history 1 left, but
 * [20,5,6,3] for history 1 right, against [6,3] for the live right channel). At 1-2 px those are
 * the same picture, so the right channel read as history. Dash now means run and nothing else, and
 * channel moves onto lightness -- which was previously unused entirely.
 */

/**
 * One dash pattern per history slot; the live run is solid. Three maximally-distinct archetypes
 * (dashed / dotted / dash-dot) rather than the long patterns this replaces -- those were long only
 * so they would survive having the channel dash glued on the end, which no longer happens.
 *
 * Eight history slots. The first three are the archetypes and stay first, being the ones a
 * comparison of a few runs uses; the rest are longer or sparser variants. There is no cap on how
 * many history items may be shown (useMeasurements), so a ninth wraps round onto the first.
 */
export const SWEEP_OVERLAY_DASH: number[][] = [
  [10, 5],
  [2, 4],
  [12, 4, 2, 4],
  [20, 5],
  [5, 3],
  [12, 3, 2, 3, 2, 3],
  [2, 8],
  [24, 4, 6, 4],
]

/**
 * The dash for the n-th drawn run. **Run 0 is always solid**, whatever it is.
 *
 * <p>Solid is not "the live measurement"; it is "the curve you are meant to read". With a live
 * measurement on screen that is the live one and every history item is dashed, which is the old
 * behaviour. With nothing live — a stored result opened from History, or a report of one — the first
 * history item takes run 0 and is drawn solid, because a chart showing exactly one curve has nothing
 * to tell that curve apart *from*, and a lone dashed line is just harder to read.</p>
 */
export function runDash(runIndex: number): number[] | null {
  if (runIndex <= 0) return null
  return SWEEP_OVERLAY_DASH[(runIndex - 1) % SWEEP_OVERLAY_DASH.length] ?? null
}

/**
 * Which run an overlay is, by its position among the drawn overlays: one behind the live measurement
 * when there is one, and taking its place when there is not.
 */
export function overlayRunIndex(slot: number, liveDrawn: boolean): number {
  return liveDrawn ? slot + 1 : slot
}

/**
 * The overlays this chart can actually draw: visible, carrying stored sweep points, and belonging
 * to the screen that is asking. An FFT result checked on while a sweep screen is open has no points
 * and is skipped rather than drawn empty.
 *
 * <p>Shape alone is not enough and `screen` is not optional -- all three sweep kinds read back into
 * `sweepPoints`, so a THD-vs-frequency run drew itself onto a THD-vs-amplitude chart at arbitrary
 * x positions (reported 2026-10-17). See `measurements/overlayScope.ts`. A null screen is a caller
 * that draws no sweep at all and gets nothing, which is what the response and impulse charts want
 * from `sweepOverlayDash`: their overlays carry curves, and the dash they need is
 * `responseOverlayDash`'s.</p>
 *
 * <p>Shared with the checklist so the two cannot disagree about slot order -- a run's dash is its
 * position in *this* list, so both callers must derive it the same way, from the same screen.</p>
 */
export function sweepOverlays(overlays: OverlayEntry[], screen: SweepOverlayScreen | null): OverlayEntry[] {
  if (screen === null) return []
  return overlays.filter(
    (o) => o.visible && o.sweepPoints?.length && sweepOverlayScreen(o.detail.kind) === screen,
  )
}

/**
 * The dash pattern one stored sweep draws in, by its position among the currently-visible ones --
 * recomputed on every call rather than assigned when the overlay was added, the same convention
 * fftOverlayColor uses. That keeps the runs on screen *distinct* patterns up to
 * SWEEP_OVERLAY_DASH.length of them; only past that does a position wrap onto another visible run,
 * where a persistent add-order index would collide much sooner once enough had been checked and
 * unchecked.
 *
 * Null for an overlay that is not currently drawn -- the checklist renders no swatch for it rather
 * than one that promises a line the chart is not showing.
 */
export function sweepOverlayDash(
  overlays: OverlayEntry[],
  id: number,
  liveDrawn: boolean,
  screen: SweepOverlayScreen | null,
): number[] | null {
  const idx = sweepOverlays(overlays, screen).findIndex((o) => o.id === id)
  if (idx < 0) return null
  return runDash(overlayRunIndex(idx, liveDrawn))
}

/** The colour a blend moves toward: the page background, so a lightened line stays opaque against it. */
const BLEND_TARGET = { dark: '#0a0a0a', light: '#ffffff' } as const

/**
 * How far each (run, channel) pair is blended toward the background.
 *
 * A single lookup, deliberately *not* a channel factor composed with a run factor: both the L/R
 * split and history's recede-into-the-background want this same dimension, and multiplying the two
 * washes the right-channel history trace out completely.
 *
 * The ladder is monotonic, but note history-left (0.28) is darker than live-right (0.40) -- that is
 * intended and should not be "corrected". Lightness is meant to be read *within* a run (which
 * channel is this?) plus a general sense that stored runs sit behind the live one. Which run a line
 * belongs to is carried by the dash, which is unambiguous.
 */
const BLEND = { live: [0, 0.4], history: [0.28, 0.55] } as const

/** Relative line width per (run, channel), before the trace's own emphasis factor and the floor below. */
const CHANNEL_WIDTH = [1, 0.7] as const
const RUN_WIDTH = { live: 1, history: 0.85 } as const

/**
 * Nothing may be drawn thinner than this. Width carries three factors at once (trace emphasis,
 * channel, run) and the thin-lines worst case multiplies out to 0.71 px, which renders as a barely
 * visible grey smear rather than a line.
 */
const MIN_WIDTH = 0.9

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** Linear interpolation between two #rrggbb colours. Opaque throughout -- see blendToward. */
export function blendToward(hex: string, target: string, amount: number): string {
  const t = clamp01(amount)
  if (t === 0) return hex

  const from = parseHex(hex)
  const to = parseHex(target)
  if (!from || !to) return hex

  const mix = (a: number, b: number) => Math.round(a + (b - a) * t)
  return `#${[mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2])]
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

export interface SweepLineStyleInput {
  /** 0 for the live sweep, 1-based for a history run (its position among the visible ones). */
  runIdx: number
  /** 0 = left, 1 = right. */
  channel: number
  /** The trace's [light, dark] hue pair and its relative width, straight off ThdSweepChart's TRACES. */
  color: readonly [string, string] | readonly string[]
  /** The trace's own emphasis factor -- 1 for the headline traces (THD, Magnitude), less for harmonics. */
  traceWidth: number
  thickLines: boolean
  isDark: boolean
}

export interface SweepLineStyle {
  stroke: string
  width: number
  /** undefined for the live run (solid); uPlot wants undefined rather than an empty array. */
  dash: number[] | undefined
}

/**
 * The single source of truth for how one sweep line looks. Called by ThdSweepChart's series builder
 * *and* by its legend, which is the point: the legend used to compute its own marker style, so the
 * two could disagree about what a line looked like (uPlot's built-in legend could only ever say
 * "solid" or "dashed", and so could not name which of the three history patterns a row used at all).
 * One function means they cannot drift.
 */
export function sweepLineStyle(input: SweepLineStyleInput): SweepLineStyle {
  const { runIdx, channel, color, traceWidth, thickLines, isDark } = input
  const isHistory = runIdx > 0

  const base = isDark ? (color[1] ?? color[0]!) : color[0]!
  const blend = (isHistory ? BLEND.history : BLEND.live)[channel] ?? 0
  const stroke = blendToward(base, isDark ? BLEND_TARGET.dark : BLEND_TARGET.light, blend)

  const width = Math.max(
    (thickLines ? 2.4 : 1.4) *
      traceWidth *
      (CHANNEL_WIDTH[channel] ?? 1) *
      (isHistory ? RUN_WIDTH.history : RUN_WIDTH.live),
    MIN_WIDTH,
  )

  const dash = runDash(runIdx)?.slice() ?? undefined

  return { stroke, width, dash }
}

/** `stroke-dasharray` for an SVG swatch, from the same dash array uPlot is given. Empty string = solid. */
export function dashAttr(dash: number[] | undefined | null): string | undefined {
  return dash && dash.length > 0 ? dash.join(',') : undefined
}

/**
 * The overlays a *response* chart can draw: visible, and carrying stored response curves.
 *
 * Separate from `sweepOverlays` because that one filters on `sweepPoints`, which every response
 * overlay lacks — so `sweepOverlayDash` returns null for all of them and `FrequencyResponseChart`
 * falls back to a single shared pattern. That is invisible on a Bode plot, where the curves sit at
 * different heights and are told apart by position. On a polar plot three overlays superimpose on
 * one contour, and one dash pattern between them is unreadable.
 */
export function responseOverlays(overlays: OverlayEntry[]): OverlayEntry[] {
  return overlays.filter((o) => o.visible && o.responseTraces?.length)
}

/**
 * The dash pattern one stored response draws in, by its position among the currently-visible ones —
 * exactly `sweepOverlayDash`'s rule, over the response-shaped list.
 */
export function impedanceOverlays(overlays: OverlayEntry[]): OverlayEntry[] {
  return overlays.filter((o) => o.visible && o.impedanceTraces?.length)
}

/**
 * The dash pattern one stored impedance curve draws in — the same rule again, over the
 * impedance-shaped list. Its own list rather than the response one because the two are filtered by
 * which field an overlay carries, and an impedance result populates neither `sweepPoints` nor
 * `responseTraces`: sharing a helper would hand every impedance overlay a null dash and draw it
 * solid, indistinguishable from the live curve.
 */
export function impedanceOverlayDash(overlays: OverlayEntry[], id: number, liveDrawn: boolean): number[] | null {
  const idx = impedanceOverlays(overlays).findIndex((o) => o.id === id)
  if (idx < 0) return null
  return runDash(overlayRunIndex(idx, liveDrawn))
}

/**
 * The dash a stored run draws in, by its place among `drawn` -- the list a curve screen has
 * already narrowed to its own kind. For the screens whose stored runs are not response-shaped
 * (potentiometer tracking, the monitor): `responseOverlayDash` below counts only overlays carrying
 * response traces, so for those it answered null, and every stored run was drawn solid -- the live
 * run's own line, the two then telling apart only by where they stop.
 */
export function drawnOverlayDash(drawn: OverlayEntry[], id: number, liveDrawn: boolean): number[] | null {
  const idx = drawn.filter((o) => o.visible).findIndex((o) => o.id === id)
  if (idx < 0) return null
  return runDash(overlayRunIndex(idx, liveDrawn))
}

export function responseOverlayDash(overlays: OverlayEntry[], id: number, liveDrawn: boolean): number[] | null {
  const idx = responseOverlays(overlays).findIndex((o) => o.id === id)
  if (idx < 0) return null
  return runDash(overlayRunIndex(idx, liveDrawn))
}
