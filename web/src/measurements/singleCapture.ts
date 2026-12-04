import type { AveragingMode } from '../api/client'
import { formatDuration } from '../sweep/points'

/**
 * How far apart the FFT screen's SINGLE takes its averages: half a record of fresh signal between
 * two, the textbook Welch overlap. Mirrors `AcquisitionEndpoints.SingleHopFraction`, which is what
 * the server applies; the two must agree or this module's time is a time for a different capture.
 *
 * <p>Before, SINGLE averaged once per display tick whatever the record length, so at 65536 points
 * and 48 kHz eight averages spanned about 1.6 records of signal: an "average of 8" worth barely more
 * than one. Every runner already paced its averages this way; the FFT screen's SINGLE was the one
 * consumer of the averager that did not.</p>
 */
export const SINGLE_HOP_FRACTION = 0.5

/** The analysis worker's tick: a held capture is published on the tick after its last record fills. */
const ANALYSIS_TICK_SECONDS = 0.05

/** Records a SINGLE capture waits for: one, plus a half record per further average. */
export function singleCaptureRecords(averaging: AveragingMode, averageCount: number): number {
  if (averaging === 'Off' || !(averageCount > 1)) return 1
  return 1 + (Math.round(averageCount) - 1) * SINGLE_HOP_FRACTION
}

/**
 * Seconds from the start returning to the capture holding: the capture delay's discard, the records
 * above, and one analysis tick. A sound card's re-clock settle after a rate change is not in it,
 * that being a property of the card and only of the first start at a new rate.
 */
export function singleCaptureSeconds(
  fftSize: number,
  sampleRateHz: number,
  averaging: AveragingMode,
  averageCount: number,
  captureDelayMs: number,
): number {
  if (!(sampleRateHz > 0) || !(fftSize > 0)) return 0
  const recordSeconds = fftSize / sampleRateHz
  return Math.max(0, captureDelayMs) / 1000 + singleCaptureRecords(averaging, averageCount) * recordSeconds + ANALYSIS_TICK_SECONDS
}

/** "0.7 s", "4.5 s", "12 s", "1 m 30 s": tenths below ten seconds, where a SINGLE usually is. */
export function formatSingleSeconds(seconds: number): string {
  if (!(seconds > 0)) return '—'
  return seconds < 9.95 ? `${seconds.toFixed(1)} s` : formatDuration(seconds)
}
