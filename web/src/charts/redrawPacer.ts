/**
 * How often a slow chart may redraw while a slider is being dragged — the decay surfaces' 3D view.
 *
 * <p><b>The rule is that the main thread is free at least half the time.</b> One redraw of a dense
 * decay surface takes 50 to 300 ms (measured 2026-12-09 on the simulator's burst decay, 17 650 to
 * 51 000 cells). Redrawing on every animation frame meant the next redraw began the moment the last
 * one ended, so the browser had no turn left to move the slider's thumb: a real drag delivered two
 * input events in half a second, with 478 and 827 ms frozen between them, and the thumb jumped
 * rather than slid. Waiting at least as long as the last redraw took — and never less than
 * {@link SLIDER_MIN_GAP_MS} — keeps the thumb moving whatever the surface costs.</p>
 *
 * <p>The last value always lands: a request made while one is waiting is carried by it, and the
 * full-quality picture follows {@link SLIDER_SETTLE_MS} after the last change.</p>
 */

/** The shortest pause between two redraws during a drag. */
export const SLIDER_MIN_GAP_MS = 150

/** How long a slider has to be still before its drag is over and the full picture is drawn. */
export const SLIDER_SETTLE_MS = 250

/**
 * How long to wait before the next redraw: until the last one has been over for as long as it took,
 * and at least the minimum gap. Zero when there is no last redraw or it was long enough ago.
 */
export function nextRedrawDelayMs(nowMs: number, lastEndMs: number | null, lastDurationMs: number): number {
  if (lastEndMs === null) return 0
  const gap = Math.max(SLIDER_MIN_GAP_MS, Number.isFinite(lastDurationMs) ? lastDurationMs : 0)
  return Math.max(0, lastEndMs + gap - nowMs)
}
