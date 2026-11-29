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
    (point) => point.x >= 0 && point.x <= LEGACY_BOX.width && point.y >= 0 && point.y <= LEGACY_BOX.height,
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
    (point) => point.x >= 0 && point.x <= LEGACY_BOX.width && point.y >= 0 && point.y <= LEGACY_BOX.height,
  )
}

// ---------------------------------------------------------------------------------------------
// Reactance against frequency
// ---------------------------------------------------------------------------------------------

export const REACTANCE_PLOT: PlotArea = { left: 74, right: 452, top: 30, bottom: 146 }

/** How far either side of resonance the reactance figure runs, in decades. */
export const REACTANCE_DECADES = 1.2

/**
 * Where a reactance lands in the figure, given how far it is from resonance in decades.
 *
 * <p>Both axes are logarithmic, which is what makes the two reactances straight lines of slope
 * ∓1 and so makes the crossing obvious. Drawn relative to the resonance rather than at absolute
 * values, because the shape is the same whatever the components are — which is the point of
 * illustrating it at all.</p>
 */
export function reactancePoint(decadesFromResonance: number, decadesOfReactance: number): Point {
  const across = (decadesFromResonance + REACTANCE_DECADES) / (2 * REACTANCE_DECADES)
  const up = (decadesOfReactance + REACTANCE_DECADES) / (2 * REACTANCE_DECADES)
  return {
    x: REACTANCE_PLOT.left + across * (REACTANCE_PLOT.right - REACTANCE_PLOT.left),
    y: REACTANCE_PLOT.bottom - up * (REACTANCE_PLOT.bottom - REACTANCE_PLOT.top),
  }
}

/** Capacitive reactance falls with frequency; inductive rises. One decade each way, exactly. */
function reactanceLine(sign: number): string {
  return polyline([
    reactancePoint(-REACTANCE_DECADES, sign * REACTANCE_DECADES),
    reactancePoint(REACTANCE_DECADES, -sign * REACTANCE_DECADES),
  ])
}

export const REACTANCE_FIGURE = Object.freeze({
  /** Xc: high at low frequency, falling. */
  capacitive: reactanceLine(1),
  /** Xl: low at low frequency, rising. */
  inductive: reactanceLine(-1),
  crossing: reactancePoint(0, 0),
  plot: REACTANCE_PLOT,
})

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
  const all = [...combPoints(), ...binPoints(), REACTANCE_FIGURE.crossing, BIN_FIGURE.enbwLeft, BIN_FIGURE.enbwRight]
  return all.every(
    (point) => point.x >= 0 && point.x <= LEGACY_BOX.width && point.y >= 0 && point.y <= LEGACY_BOX.height,
  )
}
