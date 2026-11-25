/**
 * Figure paths computed from the arithmetic they stand for.
 *
 * <p>`scope/mathFigures.ts`'s rule: a figure built from the real formula cannot drift from what it
 * illustrates, where a hand-drawn polyline of sixty points is a literal nobody can check by eye. It
 * also means the shape is right — a resonance's skirts really do fall at 6 dB per octave either
 * side, which a sketch tends to draw symmetric in hertz.</p>
 *
 * <p>Everything here returns points rather than a path string, so `figureBox.test.ts` can assert
 * each one lands inside the box before anything is stringified.</p>
 */
import { FIGURE_HEIGHT, FIGURE_WIDTH } from './figureBox'

export interface Point {
  x: number
  y: number
}

/** The rectangle inside the figure box that a curve is drawn in. */
export interface PlotArea {
  left: number
  right: number
  top: number
  bottom: number
}

/** An SVG path through a run of points, as a polyline. */
export function polyline(points: readonly Point[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${round(point.x)} ${round(point.y)}`)
    .join('')
}

/** Two decimals is well under a pixel at this box size, and keeps the path strings readable. */
function round(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * The Q the bell figure is drawn at.
 *
 * <p>One rather than the calculator's own default of two, because the figure illustrates what the
 * corners <em>are</em> and a Q of two is too narrow on a log axis to show it: at Q 1 the two −3 dB
 * corners land on 0.618 and 1.618 of the centre, which is a bell a reader can actually see the
 * shape of. (That those are the golden ratio is a coincidence of `√(1+¼) ± ½` and nothing more.)</p>
 */
export const BELL_FIGURE_Q = 1

/** How far either side of the centre the bell figure's axis runs, in decades. */
export const BELL_FIGURE_DECADES = 0.6

/** The level the bottom of the bell figure's plot area stands for. */
export const BELL_FIGURE_FLOOR_DB = -24

export const BELL_PLOT: PlotArea = { left: 62, right: 470, top: 28, bottom: 146 }

/**
 * A resonance's magnitude in dB: `-10·log10(1 + Q²·(r - 1/r)²)` for a frequency ratio r.
 *
 * <p>The standard second-order bandpass, which is what both a Q reading and a bandwidth reading
 * describe. Exactly −3.01 dB at the two corners, by construction rather than by drawing.</p>
 */
export function bandpassDb(ratio: number, q: number): number {
  const detune = ratio - 1 / ratio
  return -10 * Math.log10(1 + q * q * detune * detune)
}

/** Where a frequency ratio and a level land in the bell figure's plot area. */
export function bellPoint(ratio: number, db: number, plot: PlotArea = BELL_PLOT): Point {
  const across = (Math.log10(ratio) + BELL_FIGURE_DECADES) / (2 * BELL_FIGURE_DECADES)
  const down = db / BELL_FIGURE_FLOOR_DB
  return {
    x: plot.left + across * (plot.right - plot.left),
    y: plot.top + Math.min(1, Math.max(0, down)) * (plot.bottom - plot.top),
  }
}

/**
 * The bell itself, sampled evenly in log frequency.
 *
 * <p>Clamped at the floor rather than running off the bottom of the box: the skirts go on falling
 * for ever and the figure is about the top of the curve.</p>
 */
export function bellPoints(q: number = BELL_FIGURE_Q, samples = 97): Point[] {
  const points: Point[] = []
  for (let i = 0; i < samples; i += 1) {
    const decades = -BELL_FIGURE_DECADES + (2 * BELL_FIGURE_DECADES * i) / (samples - 1)
    const ratio = Math.pow(10, decades)
    points.push(bellPoint(ratio, Math.max(BELL_FIGURE_FLOOR_DB, bandpassDb(ratio, q)), BELL_PLOT))
  }
  return points
}

/** Everything the bell figure draws, so the test can walk it and the component only renders it. */
export const BELL_FIGURE = Object.freeze({
  curve: polyline(bellPoints()),
  /** The two −3 dB corners, where the figure's own labels and ticks go. */
  corners: Object.freeze(
    [-1, 1].map((side) => {
      const half = 1 / (2 * BELL_FIGURE_Q)
      const ratio = Math.sqrt(1 + half * half) + side * half
      return Object.freeze({ ratio, ...bellPoint(ratio, -3.0103, BELL_PLOT) })
    }),
  ),
  centre: bellPoint(1, 0, BELL_PLOT),
  /** The dashed −3 dB rule across the plot. */
  minusThreeDbY: bellPoint(1, -3.0103, BELL_PLOT).y,
})

/** Guard: nothing computed here may leave the figure's own box. */
export function bellPointsInsideBox(): boolean {
  return bellPoints().every(
    (point) => point.x >= 0 && point.x <= FIGURE_WIDTH && point.y >= 0 && point.y <= FIGURE_HEIGHT,
  )
}

// ---------------------------------------------------------------------------------------------
// The amplitude-forms sine
// ---------------------------------------------------------------------------------------------

export const SINE_PLOT: PlotArea = { left: 70, right: 420, top: 38, bottom: 152 }

/** Cycles drawn across the sine figure. Two is enough to read as a wave without crowding. */
export const SINE_FIGURE_CYCLES = 2

/**
 * A sine, sampled rather than approximated with Beziers.
 *
 * <p>Drawn rather than sketched for the reason the bell is: the figure marks rms at 0.707 of peak,
 * and a hand-drawn curve whose actual peak is somewhere else makes that marker a lie.
 */
export function sinePoints(samples = 161): Point[] {
  const midY = (SINE_PLOT.top + SINE_PLOT.bottom) / 2
  const amplitude = (SINE_PLOT.bottom - SINE_PLOT.top) / 2
  const points: Point[] = []
  for (let i = 0; i < samples; i += 1) {
    const phase = (i / (samples - 1)) * SINE_FIGURE_CYCLES * 2 * Math.PI
    points.push({
      x: SINE_PLOT.left + (i / (samples - 1)) * (SINE_PLOT.right - SINE_PLOT.left),
      y: midY - amplitude * Math.sin(phase),
    })
  }
  return points
}

/** Everything the amplitude figure draws. */
export const SINE_FIGURE = Object.freeze({
  curve: polyline(sinePoints()),
  midY: (SINE_PLOT.top + SINE_PLOT.bottom) / 2,
  peakY: SINE_PLOT.top,
  troughY: SINE_PLOT.bottom,
  /** 1/sqrt(2) of the peak: where an rms marker belongs on a sine, and only on a sine. */
  rmsY: (SINE_PLOT.top + SINE_PLOT.bottom) / 2 - ((SINE_PLOT.bottom - SINE_PLOT.top) / 2) / Math.SQRT2,
})

/** Guard: nothing computed here may leave the figure's own box. */
export function sinePointsInsideBox(): boolean {
  return sinePoints().every(
    (point) => point.x >= 0 && point.x <= FIGURE_WIDTH && point.y >= 0 && point.y <= FIGURE_HEIGHT,
  )
}
