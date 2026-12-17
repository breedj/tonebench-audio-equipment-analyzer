/**
 * The small curve drawn beside each microphone in the library, computed from the file's own rows.
 *
 * <p>So an imported file can be <i>seen</i> rather than trusted: a file read with its columns the
 * wrong way round, a sign convention backwards or a stray row is obvious as a picture and invisible
 * as a line count. That is also why it is computed rather than drawn: a figure generated from the
 * data it stands for cannot drift from it, which is `calculators/figures/curves.ts`'s rule.</p>
 *
 * <p>The axes are fixed rather than fitted, so two microphones' figures can be compared by eye:
 * frequency 10 Hz to 40 kHz on a log scale, and ±6 dB, widened in 6 dB steps only for a file that
 * exceeds it. The line is the microphone's own response, as the file gives it — the correction
 * applied is its mirror image, and the dialog says so.</p>
 */
import type { MicCalPoint } from '../api/client'

export const FIGURE_LO_HZ = 10
export const FIGURE_HI_HZ = 40_000
const MIN_SPAN_DB = 6

export interface CurveFigure {
  /** An SVG path in the box's own coordinates, or '' with fewer than two rows inside the axis. */
  path: string
  /** Where 0 dB is, for the reference line. */
  zeroY: number
  /** The ± window drawn, in dB. */
  spanDb: number
  /** Where 1 kHz is, for the one vertical gridline. */
  kiloHertzX: number
}

/**
 * The window: ±6 dB, or the next 6 dB step that holds the largest excursion *on the axis*. Rows
 * outside 10 Hz – 40 kHz are not drawn, so they must not size the window either: a file starting at
 * 5 Hz, 16 dB down there, would otherwise squash the curve that is drawn into ±18 dB.
 */
export function figureSpanDb(points: readonly MicCalPoint[]): number {
  let worst = 0
  for (const p of points) {
    if (p.freqHz < FIGURE_LO_HZ || p.freqHz > FIGURE_HI_HZ) continue
    worst = Math.max(worst, Math.abs(p.gainDb))
  }
  return Math.max(MIN_SPAN_DB, Math.ceil(worst / MIN_SPAN_DB) * MIN_SPAN_DB)
}

/**
 * The figure for a box `width` × `height`, inset by `pad` on every side. Rows outside the frequency
 * axis are left out rather than clamped onto its edge, a clamped row drawing a vertical line that
 * is not in the file.
 */
export function micCurveFigure(points: readonly MicCalPoint[], width: number, height: number, pad = 2): CurveFigure {
  const spanDb = figureSpanDb(points)
  const logLo = Math.log10(FIGURE_LO_HZ)
  const logHi = Math.log10(FIGURE_HI_HZ)
  const innerW = width - 2 * pad
  const innerH = height - 2 * pad

  const x = (hz: number) => pad + ((Math.log10(hz) - logLo) / (logHi - logLo)) * innerW
  const y = (db: number) => pad + ((spanDb - db) / (2 * spanDb)) * innerH

  const inside = points.filter((p) => p.freqHz >= FIGURE_LO_HZ && p.freqHz <= FIGURE_HI_HZ)
  const path =
    inside.length < 2
      ? ''
      : inside.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.freqHz).toFixed(2)} ${y(p.gainDb).toFixed(2)}`).join(' ')

  return { path, zeroY: y(0), spanDb, kiloHertzX: x(1000) }
}
