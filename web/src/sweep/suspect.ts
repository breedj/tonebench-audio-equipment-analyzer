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
  /** The generator clipped during the acquisition. An FFT result's bit -- a sweep reports clipping on the run. */
  clipped: 8,
  /** The trace holds fewer averages than were asked for: the run was stopped before the averager filled. An FFT result's bit. */
  shortAverage: 16,
  /** The capture's peak reached the input range's full scale, so the ADC may have clipped. An FFT result's bit. */
  inputOverRange: 32,
  /** No tone above the noise floor around the played tone's bin. A stepped kind's bit: the reading is the floor. */
  noTone: 64,
  /** The tone dropped out, or jumped, part-way through the record -- a break no counter saw (Tonebench.Dsp.ToneBreakDetector). */
  toneBreak: 128,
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
  if (b & SWEEP_SUSPECT.clipped) parts.push('the generator clipped')
  if (b & SWEEP_SUSPECT.shortAverage) parts.push('fewer averages than asked for')
  if (b & SWEEP_SUSPECT.inputOverRange) parts.push("the input was at or over its range's full scale")
  if (b & SWEEP_SUSPECT.noTone) parts.push('no tone found above the noise floor')
  if (b & SWEEP_SUSPECT.toneBreak) parts.push('the tone dropped out part-way through the record')
  return parts.join('; ')
}

/**
 * The same bits on a saved FFT capture, which is not retaken: the reasons it cannot be fully
 * trusted, worded for a whole acquisition. A stream break here is any audio lost while the
 * acquisition ran -- the counters cannot say which record a dropped chunk landed in, so the mark is
 * conservative. Empty for a clean capture.
 */
export function captureSuspectSentence(bits: number | undefined): string {
  const b = bits ?? 0
  const parts: string[] = []
  if (b & SWEEP_SUSPECT.streamBreak) parts.push('audio was lost while the acquisition ran')
  if (b & SWEEP_SUSPECT.clipped) parts.push('the generator clipped')
  if (b & SWEEP_SUSPECT.inputOverRange) parts.push("the input reached its range's full scale and may have clipped")
  if (b & SWEEP_SUSPECT.shortAverage) parts.push('it was stopped before every average was taken')
  if (b & SWEEP_SUSPECT.toneBreak) parts.push('the tone dropped out part-way through the record')
  return parts.length > 0 ? `Not fully trustworthy: ${parts.join('; ')}.` : ''
}

/**
 * The history row's tooltip for a marked result. A single-capture result is marked as a whole; a
 * sweep is marked because some of its points were kept flagged, which its chart rings one by one.
 */
export function historySuspectTitle(bits: number | undefined, isSweep: boolean): string {
  if (!bits) return ''
  return isSweep
    ? `Some points were retaken and still not trustworthy: ${describeSuspect(bits)}.`
    : captureSuspectSentence(bits)
}

/** "Retaken and still not trustworthy: …" -- the one sentence every place that shows a flag uses. */
export function suspectSentence(bits: number | undefined): string {
  const reasons = describeSuspect(bits)
  return reasons ? `Retaken and still not trustworthy: ${reasons}.` : ''
}
