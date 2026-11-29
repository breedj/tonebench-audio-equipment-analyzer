/**
 * The geometry of the Acoustics figures.
 *
 * <p>Same division as the other figure modules: what a value moves is computed here, where a test
 * can read it, and the fixed furniture stays in the component.</p>
 */

import { speedOfSoundMs } from '../acoustics'
import { formatCalcValue } from '../spec'
import { plaqueX } from './electricalFigures'
import { figureNumber } from './figureBox'
import type { FigureProps } from './figureBox'

/* --------------------------------------------------------------------- Inverse square law */

/** The source, and the cone of sound spreading away from it. */
export const CONE_SOURCE_X = 90
export const CONE_SOURCE_Y = 128
export const CONE_REACH = 520
const CONE_HALF_ANGLE = Math.atan2(118, 610)
const CONE_DRAWN_LENGTH = 610

export interface InverseSquareFigure {
  /** The cone's two edges. */
  cone: string
  /** A wavefront at each of the two distances, and one at the midpoint between them in log terms. */
  nearArc: string
  midArc: string
  farArc: string
  nearX: number
  midX: number
  farX: number
  /** The ruler along the foot, and its three ticks. */
  rulerRight: number
  nearLevel: string
  farLevel: string
  change: string
  nearDistance: string
  farDistance: string
  midDistance: string
  /** True where the two distances are the same, so there is no spreading to draw. */
  sameDistance: boolean
}

/** A wavefront: an arc of the circle the sound has reached, clipped to the cone. */
export function wavefront(radius: number): string {
  const x = CONE_SOURCE_X + radius * Math.cos(CONE_HALF_ANGLE)
  const rise = radius * Math.sin(CONE_HALF_ANGLE)
  return `M${x.toFixed(1)} ${(CONE_SOURCE_Y - rise).toFixed(1)} A${radius.toFixed(1)} ${radius.toFixed(1)} 0 0 1 ${x.toFixed(1)} ${(CONE_SOURCE_Y + rise).toFixed(1)}`
}

export function inverseSquareFigure(props: FigureProps): InverseSquareFigure {
  const near = figureNumber(props, 'refDistanceM') ?? 1
  const far = figureNumber(props, 'distanceM') ?? near
  const changeDb = figureNumber(props, 'changeDb')

  // Scaled so whichever distance is larger reaches the end of the cone: the figure is about the
  // *ratio* of the two, which is the whole of what the inverse square law depends on.
  const largest = Math.max(near, far, Number.MIN_VALUE)
  const perMetre = CONE_REACH / largest
  const mid = Math.sqrt(Math.max(near, Number.MIN_VALUE) * Math.max(far, Number.MIN_VALUE))

  const radius = (metres: number) => Math.max(8, Math.min(CONE_REACH, metres * perMetre))
  const along = (metres: number) => CONE_SOURCE_X + radius(metres)

  return {
    cone: [
      `M${CONE_SOURCE_X} ${CONE_SOURCE_Y}`,
      `L${CONE_SOURCE_X + CONE_DRAWN_LENGTH} ${CONE_SOURCE_Y - 118}`,
      `M${CONE_SOURCE_X} ${CONE_SOURCE_Y}`,
      `L${CONE_SOURCE_X + CONE_DRAWN_LENGTH} ${CONE_SOURCE_Y + 118}`,
    ].join(' '),
    nearArc: wavefront(radius(near)),
    midArc: wavefront(radius(mid)),
    farArc: wavefront(radius(far)),
    nearX: along(near),
    midX: along(mid),
    farX: along(far),
    rulerRight: CONE_SOURCE_X + CONE_REACH,
    nearLevel: level(figureNumber(props, 'refLevelDb')),
    farLevel: level(figureNumber(props, 'levelDb')),
    change: changeDb === null ? '' : formatCalcValue(changeDb, 'fixed2', 'dB'),
    nearDistance: metres(near),
    farDistance: metres(far),
    midDistance: metres(mid),
    sameDistance: Math.abs(far - near) < 1e-9,
  }
}

function level(db: number | null): string {
  return db === null ? '' : formatCalcValue(db, 'fixed2', 'dB')
}

function metres(value: number): string {
  return formatCalcValue(value, 'si', 'm')
}

/* ------------------------------------------------------------------ Frequency and wavelength */

/** The wave's own plot. One wavelength is `WAVE_PERIOD_PX` across, whatever it is in metres. */
export const WAVE_LEFT_X = 80
export const WAVE_RIGHT_X = 710
export const WAVE_MID_Y = 92
export const WAVE_PERIOD_PX = 240
const WAVE_AMPLITUDE = 40
const WAVE_POINTS = 200

export interface WavelengthFigure {
  path: string
  /** Where each of the three spans ends, measured from the wave's own left edge. */
  fullX: number
  halfX: number
  quarterX: number
  wavelength: string
  half: string
  quarter: string
  period: string
  frequency: string
}

export function wavelengthFigure(props: FigureProps): WavelengthFigure {
  const steps: string[] = []
  for (let index = 0; index < WAVE_POINTS; index += 1) {
    const x = WAVE_LEFT_X + (index / (WAVE_POINTS - 1)) * (WAVE_RIGHT_X - WAVE_LEFT_X)
    const phase = ((x - WAVE_LEFT_X) / WAVE_PERIOD_PX) * 2 * Math.PI
    steps.push(`${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${(WAVE_MID_Y - WAVE_AMPLITUDE * Math.sin(phase)).toFixed(1)}`)
  }

  const metresOf = (id: string): string => {
    const value = figureNumber(props, id)
    return value === null ? '' : formatCalcValue(value, 'si', 'm')
  }
  const periodS = figureNumber(props, 'periodS')

  return {
    path: steps.join(' '),
    fullX: WAVE_LEFT_X + WAVE_PERIOD_PX,
    halfX: WAVE_LEFT_X + WAVE_PERIOD_PX / 2,
    quarterX: WAVE_LEFT_X + WAVE_PERIOD_PX / 4,
    wavelength: metresOf('wavelengthM'),
    half: metresOf('halfM'),
    quarter: metresOf('quarterM'),
    period: periodS === null ? '' : formatCalcValue(periodS, 'si', 's'),
    frequency: hertz(figureNumber(props, 'freqHz')),
  }
}

function hertz(value: number | null): string {
  return value === null ? '' : formatCalcValue(value, 'hz')
}

/* --------------------------------------------------------------------------- Speed of sound */

/** The temperature span the curve is drawn over — a bench, a cold garage and a hot loft. */
export const TEMP_MIN_C = -10
export const TEMP_MAX_C = 40
export const SPEED_LEFT_X = 80
export const SPEED_RIGHT_X = 680
export const SPEED_TOP_Y = 22
export const SPEED_BASE_Y = 170
const SPEED_PLAQUE_WIDTH = 190

/**
 * The slope of the curve at a temperature, in metres a second per degree.
 *
 * <p>Computed rather than the `0.606` the linear approximation quotes, because the calculator
 * deliberately uses the square-root form and says in its own text that the linear one is a tangent
 * fit at freezing. A caption claiming a constant slope beside a curve that has none would be the
 * figure disagreeing with the arithmetic it is drawn from — which is the whole thing these modules
 * exist to prevent. It is 0.606 at 0 °C and 0.585 at 20, so the figure says 0.59 on a bench.</p>
 */
export function speedSlopeAt(tempC: number): number {
  const step = 0.01
  return (speedOfSoundMs(tempC + step) - speedOfSoundMs(tempC - step)) / (2 * step)
}

export interface SpeedOfSoundFigure {
  path: string
  /** Where the chosen temperature sits on the curve, clamped onto the plot. */
  markerX: number
  markerY: number
  /** True where the temperature is outside the span drawn, so the marker is at an edge. */
  offPlot: boolean
  rungs: readonly { y: number; label: string }[]
  ticks: readonly { x: number; label: string }[]
  reading: string
  perDegree: string
  /** The reading's plaque, beside the marker and kept inside the box. */
  plaqueX: number
  plaqueY: number
  plaqueWidth: number
}

export function speedOfSoundFigure(props: FigureProps): SpeedOfSoundFigure {
  const tempC = figureNumber(props, 'tempC') ?? 20
  const speed = figureNumber(props, 'speedMs') ?? speedOfSoundMs(tempC)

  const low = speedOfSoundMs(TEMP_MIN_C)
  const high = speedOfSoundMs(TEMP_MAX_C)
  const atTemp = (value: number) =>
    SPEED_LEFT_X + ((value - TEMP_MIN_C) / (TEMP_MAX_C - TEMP_MIN_C)) * (SPEED_RIGHT_X - SPEED_LEFT_X)
  const atSpeed = (value: number) =>
    SPEED_BASE_Y - ((value - low) / (high - low)) * (SPEED_BASE_Y - SPEED_TOP_Y)

  const steps: string[] = []
  for (let index = 0; index <= 50; index += 1) {
    const degrees = TEMP_MIN_C + index
    steps.push(`${index === 0 ? 'M' : 'L'}${atTemp(degrees).toFixed(1)} ${atSpeed(speedOfSoundMs(degrees)).toFixed(1)}`)
  }

  const rungs: { y: number; label: string }[] = []
  for (let value = Math.ceil(low / 10) * 10; value <= high; value += 10) {
    rungs.push({ y: atSpeed(value), label: String(value) })
  }
  const ticks: { x: number; label: string }[] = []
  for (let degrees = TEMP_MIN_C; degrees <= TEMP_MAX_C; degrees += 10) {
    ticks.push({ x: atTemp(degrees), label: `${degrees} °C` })
  }

  const clamped = Math.min(TEMP_MAX_C, Math.max(TEMP_MIN_C, tempC))

  return {
    path: steps.join(' '),
    markerX: atTemp(clamped),
    markerY: atSpeed(speedOfSoundMs(clamped)),
    offPlot: tempC < TEMP_MIN_C || tempC > TEMP_MAX_C,
    rungs,
    ticks,
    reading: `${formatCalcValue(tempC, 'fixed1', '°C')} → ${formatCalcValue(speed, 'fixed2', 'm/s')}`,
    // The slope here, which is the one number worth carrying away: a degree is about six tenths of
    // a metre a second, so a room that warms ten degrees moves every wavelength by two per cent.
    perDegree: `+${formatCalcValue(speedSlopeAt(clamped), 'fixed2', 'm/s')} per °C`,
    plaqueX: plaqueX(SPEED_PLAQUE_WIDTH, atTemp(clamped) + 12 + SPEED_PLAQUE_WIDTH / 2),
    plaqueY: Math.max(4, atSpeed(speedOfSoundMs(clamped)) - 36),
    plaqueWidth: SPEED_PLAQUE_WIDTH,
  }
}

/* ------------------------------------------------------------------------ Delay and distance */

export interface DelayDistanceFigure {
  delay: string
  distance: string
  speed: string
  samples: string
}

export function delayDistanceFigure(props: FigureProps): DelayDistanceFigure {
  const delayMs = figureNumber(props, 'delayMs')
  const distanceM = figureNumber(props, 'distanceM')
  const speedMs = figureNumber(props, 'speedMs')
  const at48 = figureNumber(props, 'samplesAt48k')
  const at192 = figureNumber(props, 'samplesAt192k')

  return {
    delay: delayMs === null ? '' : formatCalcValue(delayMs, 'fixed3', 'ms'),
    distance: distanceM === null ? '' : formatCalcValue(distanceM, 'si', 'm'),
    speed: speedMs === null ? '' : formatCalcValue(speedMs, 'fixed1', 'm/s'),
    samples:
      at48 === null || at192 === null
        ? ''
        : `= ${formatCalcValue(at48, 'fixed1')} samples at 48 kHz · ${formatCalcValue(at192, 'fixed1')} at 192 kHz`,
  }
}

/* ------------------------------------------------------------------------------ Comb filtering */

export const COMB_LEFT_X = 70
export const COMB_RIGHT_X = 710
export const COMB_TOP_Y = 40
export const COMB_BASE_Y = 184
export const COMB_TOP_DB = 6
export const COMB_FLOOR_DB = -30
/** How many whole periods of the comb the axis shows. Five is the design's, and it reads. */
export const COMB_PERIODS_DRAWN = 5
const COMB_POINTS = 1001

/** Two arrivals summed: the second delayed, and quieter by whatever its level says. */
export function combResponseDb(cycles: number, ratio: number): number {
  const phase = 2 * Math.PI * cycles
  const real = 1 + ratio * Math.cos(phase)
  const imaginary = ratio * Math.sin(phase)
  const magnitude = Math.hypot(real, imaginary)
  return magnitude <= 0 ? COMB_FLOOR_DB : 20 * Math.log10(magnitude)
}

export interface CombFigure {
  path: string
  /** The frequency the axis runs to, which follows the delay so the comb always reads. */
  spanHz: number
  ticks: readonly { x: number; label: string }[]
  rungs: readonly { y: number; label: string }[]
  firstNotchX: number
  firstPeakX: number
  spacingLeftX: number
  spacingRightX: number
  /** The notch's own label, with its depth where there is one to print. */
  notchLabel: string
  peakLabel: string
  spacing: string
  /** True where there is no delay to comb with, so there is nothing to draw. */
  noDelay: boolean
}

/** A label built from the parts there are, with the empty ones left out separator and all. */
function join(lead: string, ...parts: readonly string[]): string {
  const written = parts.filter((part) => part !== '')
  return written.length === 0 ? '' : `${lead} ${written.join(' · ')}`
}

export function combFigure(props: FigureProps): CombFigure {
  const delayMs = figureNumber(props, 'delayMs') ?? 0
  const secondLevelDb = figureNumber(props, 'secondLevelDb') ?? 0
  const ratio = 10 ** (secondLevelDb / 20)
  const delayS = delayMs / 1000
  const spacingHz = delayS > 0 ? 1 / delayS : 0
  const spanHz = spacingHz * COMB_PERIODS_DRAWN

  const atHz = (hz: number) =>
    COMB_LEFT_X + (spanHz > 0 ? hz / spanHz : 0) * (COMB_RIGHT_X - COMB_LEFT_X)
  const atDb = (db: number) =>
    COMB_TOP_Y +
    ((COMB_TOP_DB - Math.min(COMB_TOP_DB, Math.max(COMB_FLOOR_DB, db))) / (COMB_TOP_DB - COMB_FLOOR_DB)) *
      (COMB_BASE_Y - COMB_TOP_Y)

  const steps: string[] = []
  for (let index = 0; index < COMB_POINTS; index += 1) {
    const cycles = (index / (COMB_POINTS - 1)) * COMB_PERIODS_DRAWN
    const x = COMB_LEFT_X + (index / (COMB_POINTS - 1)) * (COMB_RIGHT_X - COMB_LEFT_X)
    steps.push(`${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${atDb(combResponseDb(cycles, ratio)).toFixed(1)}`)
  }

  const ticks: { x: number; label: string }[] = []
  for (let period = 0; period <= COMB_PERIODS_DRAWN; period += 1) {
    const hz = period * spacingHz
    ticks.push({ x: atHz(hz), label: period === 0 ? '0' : formatCalcValue(hz, 'hz') })
  }
  const rungs = [COMB_TOP_DB, 0, -12, -24].map((db) => ({
    y: atDb(db),
    label: db > 0 ? `+${db}` : db === 0 ? '0' : `−${Math.abs(db)}`,
  }))

  const notchHz = spacingHz / 2
  const reading = (id: string, format: 'hz' | 'fixed2'): string => {
    const value = figureNumber(props, id)
    return value === null ? '' : formatCalcValue(value, format, format === 'fixed2' ? 'dB' : '')
  }

  return {
    path: steps.join(' '),
    spanHz,
    ticks,
    rungs,
    firstNotchX: atHz(notchHz),
    firstPeakX: atHz(spacingHz),
    spacingLeftX: atHz(notchHz),
    spacingRightX: atHz(notchHz + spacingHz),
    // The depth is joined on only where there is one: two arrivals that match exactly cancel
    // completely, so the answer is absent, and `first notch 500.0 Hz ·` with nothing after the
    // separator reads as a label that failed to finish rather than as a depth there is no number
    // for.
    notchLabel: join('first notch', reading('firstNotchHz', 'hz'), reading('depthDb', 'fixed2')),
    peakLabel: join('peak', reading('peakDb', 'fixed2')),
    spacing: reading('spacingHz', 'hz'),
    noDelay: !(delayS > 0),
  }
}
