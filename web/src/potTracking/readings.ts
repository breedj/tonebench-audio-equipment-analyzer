import type { PotTrackingBinJson } from '../api/client'

/**
 * The potentiometer-tracking measurement's figures, read off the binned curve: the largest error
 * inside the tolerance range and where, the error at the round attenuations a reader quotes, how
 * far down the curve reaches, and the verdict.
 *
 * <p><b>The one place they are worked out</b>, read by the chart card's chips, the Measurements tab
 * and the report alike, so no two of them can quote different figures. And computed here rather
 * than on the server, so a tolerance changed after the run re-judges the curve on screen with no
 * round trip -- the tolerance is a judgement, not a measurement setting.</p>
 *
 * <p><b>Judged on each bin's mean, not its band.</b> The band is how far the strokes disagreed at
 * that position -- backlash and wiper noise -- which is worth seeing and is not the gang error a pot
 * is specified by.</p>
 */

/** What a run is judged against: ±`toleranceDb` from 0 dB down to `downToDb`. */
export interface PotTolerance {
  toleranceDb: number
  /** Negative: the deepest attenuation the tolerance applies at. */
  downToDb: number
}

export const DEFAULT_POT_TOLERANCE: Readonly<PotTolerance> = Object.freeze({ toleranceDb: 1, downToDb: -60 })

/**
 * The verdict. `incomplete` is a curve that is inside the tolerance everywhere it was measured but
 * did not reach `downToDb` -- the pot was not turned far enough, or the floor stopped the trace --
 * which is not a pass, the range it was asked to judge not having been measured.
 */
export type PotVerdict = 'none' | 'pass' | 'fail' | 'incomplete'

export interface PotErrorAt {
  /** The attenuation asked for. */
  atDb: number
  /** The bin read for it, or null where the curve has none within a decibel. */
  attenuationDb: number | null
  errorDb: number | null
}

export interface PotTrackingReadings {
  /** The bin with the largest |mean error| inside the tolerance range, or null with none there. */
  maxError: { attenuationDb: number; errorDb: number } | null
  /** The same anywhere on the curve, the range not applied. */
  maxErrorAnywhere: { attenuationDb: number; errorDb: number } | null
  /** The error at 0, −10 … −60 dB. */
  at: PotErrorAt[]
  /** The deepest bin on the curve, dB; null for no curve. */
  followedDownToDb: number | null
  /** The bins outside the tolerance inside its range, from the top down. */
  outside: number[]
  verdict: PotVerdict
}

/** The attenuations the Measurements tab and the report quote the error at. */
export const POT_QUOTED_ATTENUATIONS_DB: readonly number[] = [0, -10, -20, -30, -40, -50, -60]

/** How far a bin may be from a quoted attenuation and still be read for it. */
const QUOTE_REACH_DB = 1

function nearestBin(bins: readonly PotTrackingBinJson[], atDb: number): PotTrackingBinJson | null {
  let best: PotTrackingBinJson | null = null
  for (const bin of bins) {
    const distance = Math.abs(bin.attenuationDb - atDb)
    if (distance > QUOTE_REACH_DB + 1e-9) continue
    if (!best || distance < Math.abs(best.attenuationDb - atDb)) best = bin
  }
  return best
}

function largest(bins: readonly PotTrackingBinJson[]): { attenuationDb: number; errorDb: number } | null {
  let best: PotTrackingBinJson | null = null
  for (const bin of bins) if (!best || Math.abs(bin.meanErrorDb) > Math.abs(best.meanErrorDb)) best = bin
  return best ? { attenuationDb: best.attenuationDb, errorDb: best.meanErrorDb } : null
}

/**
 * The figures for `bins` under `tolerance`. `binWidthDb` decides how close to `downToDb` the curve
 * must reach to count as having got there: within one bin.
 */
export function potTrackingReadings(
  bins: readonly PotTrackingBinJson[],
  tolerance: Readonly<PotTolerance> = DEFAULT_POT_TOLERANCE,
  binWidthDb = 0.5,
): PotTrackingReadings {
  const inRange = bins.filter((b) => b.attenuationDb >= tolerance.downToDb - 1e-9)
  const outside = inRange
    .filter((b) => Math.abs(b.meanErrorDb) > tolerance.toleranceDb + 1e-9)
    .map((b) => b.attenuationDb)
    .sort((a, b) => b - a)

  const followedDownToDb = bins.length === 0 ? null : Math.min(...bins.map((b) => b.attenuationDb))

  let verdict: PotVerdict
  if (inRange.length === 0) verdict = 'none'
  else if (outside.length > 0) verdict = 'fail'
  else if (followedDownToDb === null || followedDownToDb > tolerance.downToDb + binWidthDb + 1e-9) verdict = 'incomplete'
  else verdict = 'pass'

  return {
    maxError: largest(inRange),
    maxErrorAnywhere: largest(bins),
    at: POT_QUOTED_ATTENUATIONS_DB.map((atDb) => {
      const bin = nearestBin(bins, atDb)
      return { atDb, attenuationDb: bin?.attenuationDb ?? null, errorDb: bin?.meanErrorDb ?? null }
    }),
    followedDownToDb,
    outside,
    verdict,
  }
}

/**
 * The bin the chart's cursor sits on: the nearest within half a bin width, or null where this curve
 * has none there -- a cursor column can belong to another curve on the chart (a stored result), and
 * a figure from the neighbouring bin would be quoted at an attenuation it was not measured at.
 */
export function potBinAtCursor(
  bins: readonly PotTrackingBinJson[],
  atDb: number,
  binWidthDb = 0.5,
): PotTrackingBinJson | null {
  let best: PotTrackingBinJson | null = null
  for (const bin of bins) {
    const distance = Math.abs(bin.attenuationDb - atDb)
    if (distance > binWidthDb / 2 + 1e-6) continue
    if (!best || distance < Math.abs(best.attenuationDb - atDb)) best = bin
  }
  return best
}

/** An error in dB, signed, two decimals, with a real minus sign: "+0.42 dB", "−1.08 dB". */
export function formatPotErrorDb(db: number | null | undefined): string {
  if (db === null || db === undefined || !Number.isFinite(db)) return '—'
  const fixed = Math.abs(db).toFixed(2)
  if (fixed === '0.00') return '0.00 dB'
  return `${db < 0 ? '−' : '+'}${fixed} dB`
}

/** An attenuation in dB, one decimal, with a real minus sign: "−40.5 dB". */
export function formatPotAttenuationDb(db: number | null | undefined): string {
  if (db === null || db === undefined || !Number.isFinite(db)) return '—'
  const fixed = Math.abs(db).toFixed(1)
  if (fixed === '0.0') return '0.0 dB'
  return `${db < 0 ? '−' : '+'}${fixed} dB`
}

/** The verdict as one word for a chip, and the sentence behind it. */
export function potVerdictLabel(verdict: PotVerdict, tolerance: Readonly<PotTolerance>): { word: string; title: string } {
  const range = `±${tolerance.toleranceDb} dB down to ${formatPotAttenuationDb(tolerance.downToDb)}`
  switch (verdict) {
    case 'pass':
      return { word: 'Pass', title: `Every bin from 0 dB down to ${formatPotAttenuationDb(tolerance.downToDb)} is within ±${tolerance.toleranceDb} dB.` }
    case 'fail':
      return { word: 'Fail', title: `At least one bin inside ${range} is outside the tolerance.` }
    case 'incomplete':
      return {
        word: 'Not reached',
        title: `Inside the tolerance so far, but the curve does not reach ${formatPotAttenuationDb(tolerance.downToDb)}: turn the pot further down, or the floor stopped the trace before it got there.`,
      }
    case 'none':
      return { word: '—', title: 'Nothing measured inside the tolerance range yet.' }
  }
}
