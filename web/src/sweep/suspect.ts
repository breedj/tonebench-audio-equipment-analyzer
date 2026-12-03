/**
 * Why a sweep point cannot be fully trusted: SweepSuspect bits, mirroring
 * Tonebench.App.Services.SweepSuspect. The server retakes a point once when its capture cannot be
 * trusted, and keeps and flags it if the retake did not cure it -- these are the reasons it says.
 *
 * <p>Zero (or absent, on a point stored before the check existed) means nothing was wrong with how
 * the point was captured. It says nothing about the DUT.</p>
 */

export const SWEEP_SUSPECT = {
  /** Audio was lost while the record filled -- a dropped chunk or block, which splices it. */
  streamBreak: 1,
  /** The capture completed on less audio than its own stimulus could have delivered. */
  shortCapture: 2,
  /** The fundamental found is not the tone played: a stale record, or something louder than the DUT. */
  toneMismatch: 4,
} as const

/** Whether a point carries any reason not to be trusted. */
export function isSuspect(point: { suspect?: number }): boolean {
  return (point.suspect ?? 0) !== 0
}

/** The reasons in words, for a tooltip, a readout line or a report footnote. Empty for a clean point. */
export function describeSuspect(bits: number | undefined): string {
  const b = bits ?? 0
  const parts: string[] = []
  if (b & SWEEP_SUSPECT.streamBreak) parts.push('captured across a break in the audio stream')
  if (b & SWEEP_SUSPECT.shortCapture) parts.push('completed before its own stimulus could have filled the record')
  if (b & SWEEP_SUSPECT.toneMismatch) parts.push('the fundamental found is not the tone played')
  return parts.join('; ')
}

/** "Retaken and still not trustworthy: …" -- the one sentence every place that shows a flag uses. */
export function suspectSentence(bits: number | undefined): string {
  const reasons = describeSuspect(bits)
  return reasons ? `Retaken and still not trustworthy: ${reasons}.` : ''
}
