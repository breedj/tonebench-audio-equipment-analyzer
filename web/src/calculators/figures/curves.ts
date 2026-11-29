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
import { LEGACY_BOX } from './figureBox'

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

// ---------------------------------------------------------------------------------------------
// Comb filtering
// ---------------------------------------------------------------------------------------------

export const COMB_PLOT: PlotArea = { left: 62, right: 468, top: 30, bottom: 140 }

/** How many notches the comb figure draws across its own axis. */
export const COMB_PERIODS = 4

/**
 * The second arrival's level in the figure, as a fraction of the first.
 *
 * <p>Not one. Two equal arrivals cancel completely, so the notches would run off the bottom of the
 * box and the figure would be a picture of its own clamp. At 0.8 the notches are 14 dB deep and the
 * peaks 5.1 dB high, which shows both halves of what the calculator reports.</p>
 */
export const COMB_FIGURE_RATIO = 0.8

export const COMB_FIGURE_TOP_DB = 8
export const COMB_FIGURE_FLOOR_DB = -20

/** Two arrivals summed: `|1 + r·e^(−jωΔt)|`, in dB. */
export function combDb(cycles: number, ratio: number): number {
  const phase = 2 * Math.PI * cycles
  const real = 1 + ratio * Math.cos(phase)
  const imaginary = -ratio * Math.sin(phase)
  return 20 * Math.log10(Math.max(1e-6, Math.hypot(real, imaginary)))
}

export function combPoint(cycles: number, db: number): Point {
  const across = cycles / COMB_PERIODS
  const down = (COMB_FIGURE_TOP_DB - db) / (COMB_FIGURE_TOP_DB - COMB_FIGURE_FLOOR_DB)
  return {
    x: COMB_PLOT.left + across * (COMB_PLOT.right - COMB_PLOT.left),
    y: COMB_PLOT.top + Math.min(1, Math.max(0, down)) * (COMB_PLOT.bottom - COMB_PLOT.top),
  }
}

export function combPoints(samples = 401): Point[] {
  const points: Point[] = []
  for (let i = 0; i < samples; i += 1) {
    const cycles = (COMB_PERIODS * i) / (samples - 1)
    points.push(combPoint(cycles, combDb(cycles, COMB_FIGURE_RATIO)))
  }
  return points
}

export const COMB_FIGURE = Object.freeze({
  curve: polyline(combPoints()),
  /** The first notch, at half a cycle, and the first peak, at one. */
  firstNotch: combPoint(0.5, combDb(0.5, COMB_FIGURE_RATIO)),
  firstPeak: combPoint(1, combDb(1, COMB_FIGURE_RATIO)),
  zeroDbY: combPoint(0, 0).y,
  plot: COMB_PLOT,
})

// ---------------------------------------------------------------------------------------------
// An FFT bin and its noise bandwidth
// ---------------------------------------------------------------------------------------------

export const BIN_PLOT: PlotArea = { left: 86, right: 442, top: 32, bottom: 142 }

/** How many bins either side of the centre the figure draws. */
export const BIN_FIGURE_SPAN = 3

/** The Hann window's own equivalent noise bandwidth, which the figure draws as a rectangle. */
export const HANN_ENBW_BINS = 1.5

/** The normalised sinc a rectangular window's response is built from. */
function sinc(x: number): number {
  if (Math.abs(x) < 1e-9) return 1
  return Math.sin(Math.PI * x) / (Math.PI * x)
}

/**
 * A Hann window's power response, in bins, normalised to one at its centre.
 *
 * <p>Three shifted sincs — the cosine taper is a sum of three complex exponentials, so its transform
 * is the rectangular window's transform at three places. Power rather than amplitude, because that
 * is what an equivalent noise bandwidth is the equivalent of: the rectangle drawn beside it has the
 * same peak and the same area.</p>
 */
export function hannPower(bins: number): number {
  const amplitude = 0.5 * sinc(bins) + 0.25 * sinc(bins - 1) + 0.25 * sinc(bins + 1)
  const peak = 0.5
  const normalised = amplitude / peak
  return normalised * normalised
}

export function binPoint(bins: number, power: number): Point {
  const across = (bins + BIN_FIGURE_SPAN) / (2 * BIN_FIGURE_SPAN)
  return {
    x: BIN_PLOT.left + across * (BIN_PLOT.right - BIN_PLOT.left),
    y: BIN_PLOT.bottom - Math.min(1, Math.max(0, power)) * (BIN_PLOT.bottom - BIN_PLOT.top),
  }
}

export function binPoints(samples = 241): Point[] {
  const points: Point[] = []
  for (let i = 0; i < samples; i += 1) {
    const bins = -BIN_FIGURE_SPAN + (2 * BIN_FIGURE_SPAN * i) / (samples - 1)
    points.push(binPoint(bins, hannPower(bins)))
  }
  return points
}

export const BIN_FIGURE = Object.freeze({
  curve: polyline(binPoints()),
  /** The equal-area rectangle: the same peak, and `ENBW` bins wide. */
  enbwLeft: binPoint(-HANN_ENBW_BINS / 2, 1),
  enbwRight: binPoint(HANN_ENBW_BINS / 2, 1),
  /** Where each whole bin falls, for the ticks along the axis. */
  bins: Object.freeze(
    [-3, -2, -1, 0, 1, 2, 3].map((bin) => Object.freeze({ bin, ...binPoint(bin, 0) })),
  ),
  plot: BIN_PLOT,
})

/** Guard: nothing computed above may leave the figure's own box. */
export function extraCurvesInsideBox(): boolean {
  const all = [...combPoints(), ...binPoints(), BIN_FIGURE.enbwLeft, BIN_FIGURE.enbwRight]
  return all.every(
    (point) => point.x >= 0 && point.x <= LEGACY_BOX.width && point.y >= 0 && point.y <= LEGACY_BOX.height,
  )
}
