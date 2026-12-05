/**
 * Whether a scope group's missing THD residual was withheld rather than impossible.
 *
 * The server takes the residual's sine fit only while some client has the FFT screen's
 * oscilloscope on screen (SpectrumBroadcastHub.AnyClientShowsScope) -- the fit being the costliest
 * thing a tick does. So a group taken while this client had the chart hidden arrives with a raw
 * frame and no residual, which the chart would otherwise read as "no fundamental to remove": shown
 * again on a stopped capture, it would say that about a tone that has one.
 *
 * Here rather than in useSpectrumStream so it can be tested: that composable owns a WebSocket.
 */

/**
 * How long after the chart is shown again a group still counts as taken while hidden: the tick in
 * flight when the message left was computed before the server read it. Five ticks at 20 Hz, which
 * is far more than a message and a tick need, and far less than anyone could stop a run in.
 */
export const RESIDUAL_RESUME_MS = 250

/** Whether a group opening at `nowMs` was taken while this client's oscilloscope was hidden. */
export function groupOpenedWhileHidden(scopeShown: boolean, scopeShownAtMs: number, nowMs: number): boolean {
  return !scopeShown || nowMs - scopeShownAtMs < RESIDUAL_RESUME_MS
}

/** Whether a published group's missing residual is the hidden chart's doing. */
export function residualWithheld(openedWhileHidden: boolean, residualChannelCount: number): boolean {
  return openedWhileHidden && residualChannelCount === 0
}
