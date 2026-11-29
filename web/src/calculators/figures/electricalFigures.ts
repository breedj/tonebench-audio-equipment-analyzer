/**
 * The geometry of the Electrical figures.
 *
 * <p>Same division as `levelsFigures.ts`: what a value moves is computed here, where a test can
 * read it, and the fixed furniture stays in the component. These six are mostly schematics, so
 * there is less that moves than in a figure that is a curve — but a schematic's <em>labels</em>
 * move with the arithmetic even when its wires do not, and a label that says the wrong volts is
 * worse than a curve of the wrong shape.</p>
 */

import { RESISTOR_SLOTS, RESISTOR_TONES } from '../electrical'
import { formatCalcValue } from '../spec'
import { FIGURE_WIDTH, figureNumber, figureOutput, figureValue } from './figureBox'
import type { FigureProps } from './figureBox'

/* ------------------------------------------------------------------------------- Ohm's law */

export interface OhmsLawFigure {
  voltage: string
  current: string
  resistance: string
  power: string
}

/**
 * Four readings round one loop. Nothing in the drawing moves — a loop is a loop at every
 * resistance — so this figure is its labels, written the way the four answers are.
 */
export function ohmsLawFigure(props: FigureProps): OhmsLawFigure {
  const read = (id: string, format: 'si' | 'ohms', unit = ''): string => {
    const value = figureNumber(props, id)
    return value === null ? '' : formatCalcValue(value, format, unit)
  }
  return {
    voltage: read('voltageV', 'si', 'V'),
    current: read('currentA', 'si', 'A'),
    resistance: read('resistanceOhms', 'ohms'),
    power: read('powerW', 'si', 'W'),
  }
}

/* ----------------------------------------------------------------------- Resistors together */

/** The ladder the resistors are drawn on, between the two terminals. */
export const RESISTORS_LEFT_X = 170
export const RESISTORS_RIGHT_X = 560
export const RESISTORS_MID_Y = 110
const RESISTORS_RAIL_HALF = 70
const RESISTOR_BODY_WIDTH = 22
const RESISTOR_BODY_LENGTH = 60

export interface DrawnResistor {
  /** The body's own rectangle, which is upright in parallel and lying down in series. */
  x: number
  y: number
  width: number
  height: number
  /** Where its two leads run, as one path. */
  leads: string
  /** Where the label sits, and which way it reads from there. */
  labelX: number
  labelY: number
  anchor: 'start' | 'middle'
  name: string
  value: string
  tone: string
}

export interface ResistorsFigure {
  parallel: boolean
  resistors: readonly DrawnResistor[]
  /** The two rails a parallel set hangs between; absent in series, where the wire is the path. */
  rails: string
  equivalent: string
  /** True where more resistors are filled in than the figure draws. */
  truncated: boolean
  drawnCount: number
  filledCount: number
}

/**
 * How many resistors the figure draws.
 *
 * <p>Four of the six, because a parallel set of six across 390 px leaves 65 px a branch and a
 * resistor's own body is 22 — the labels would overlap long before the bodies did. Past four the
 * figure draws what it can and says it has: the answer below is of all of them, and a picture that
 * quietly left two out would be the worse half of that trade.</p>
 */
export const MAX_DRAWN_RESISTORS = 4

export function resistorsFigure(props: FigureProps): ResistorsFigure {
  const filled: { index: number; ohms: number }[] = []
  for (let index = 0; index < RESISTOR_SLOTS; index += 1) {
    const ohms = figureValue(props.values, `r${index + 1}Ohms`)
    if (ohms !== null && ohms > 0) filled.push({ index, ohms })
  }

  const parallel = Math.round(figureNumber(props, 'modeIndex') ?? 1) === 1
  const drawn = filled.slice(0, MAX_DRAWN_RESISTORS)
  const equivalentOhms = figureOutput(props.outputs, 'equivalentOhms')

  const resistors = drawn.map((resistor, position) =>
    parallel
      ? parallelBranch(resistor, position, drawn.length)
      : seriesLink(resistor, position, drawn.length),
  )

  return {
    parallel,
    resistors,
    rails: parallel
      ? [
          `M${RESISTORS_LEFT_X} ${RESISTORS_MID_Y - RESISTORS_RAIL_HALF}`,
          `V${RESISTORS_MID_Y + RESISTORS_RAIL_HALF}`,
          `M${RESISTORS_LEFT_X} ${RESISTORS_MID_Y - RESISTORS_RAIL_HALF}`,
          `H${RESISTORS_RIGHT_X}`,
          `V${RESISTORS_MID_Y + RESISTORS_RAIL_HALF}`,
          `H${RESISTORS_LEFT_X}`,
        ].join(' ')
      : `M${RESISTORS_LEFT_X} ${RESISTORS_MID_Y} H${RESISTORS_RIGHT_X}`,
    equivalent: equivalentOhms === null ? '' : `= ${formatCalcValue(equivalentOhms, 'ohms')}`,
    truncated: filled.length > drawn.length,
    drawnCount: drawn.length,
    filledCount: filled.length,
  }
}

/** A branch of a parallel set: upright, spread evenly between the two rails. */
function parallelBranch(
  resistor: { index: number; ohms: number },
  position: number,
  count: number,
): DrawnResistor {
  const span = RESISTORS_RIGHT_X - RESISTORS_LEFT_X
  const x = RESISTORS_LEFT_X + (span * (position + 1)) / (count + 1)
  const top = RESISTORS_MID_Y - RESISTOR_BODY_LENGTH / 2
  return {
    x: x - RESISTOR_BODY_WIDTH / 2,
    y: top,
    width: RESISTOR_BODY_WIDTH,
    height: RESISTOR_BODY_LENGTH,
    leads: [
      `M${x} ${RESISTORS_MID_Y - RESISTORS_RAIL_HALF} V${top}`,
      `M${x} ${top + RESISTOR_BODY_LENGTH} V${RESISTORS_MID_Y + RESISTORS_RAIL_HALF}`,
    ].join(' '),
    labelX: x + RESISTOR_BODY_WIDTH / 2 + 10,
    labelY: RESISTORS_MID_Y - 4,
    anchor: 'start',
    name: `R${resistor.index + 1}`,
    value: formatCalcValue(resistor.ohms, 'ohms'),
    tone: RESISTOR_TONES[resistor.index % RESISTOR_TONES.length],
  }
}

/** A link of a series chain: lying down, strung along one wire. */
function seriesLink(
  resistor: { index: number; ohms: number },
  position: number,
  count: number,
): DrawnResistor {
  const span = RESISTORS_RIGHT_X - RESISTORS_LEFT_X
  const centre = RESISTORS_LEFT_X + (span * (position + 0.5)) / count
  return {
    x: centre - RESISTOR_BODY_LENGTH / 2,
    y: RESISTORS_MID_Y - RESISTOR_BODY_WIDTH / 2,
    width: RESISTOR_BODY_LENGTH,
    height: RESISTOR_BODY_WIDTH,
    leads: '',
    labelX: centre,
    labelY: RESISTORS_MID_Y - RESISTOR_BODY_WIDTH / 2 - 22,
    anchor: 'middle',
    name: `R${resistor.index + 1}`,
    value: formatCalcValue(resistor.ohms, 'ohms'),
    tone: RESISTOR_TONES[resistor.index % RESISTOR_TONES.length],
  }
}

/* -------------------------------------------------------------------------- Voltage divider */

export interface DividerFigure {
  input: string
  series: string
  shunt: string
  load: string
  output: string
  unloaded: string
  outputImpedance: string
  /** Whether there is a load on the output at all, which is what the dashed branch draws. */
  loaded: boolean
  /** What the load costs, where it costs anything worth a line. */
  loadingLoss: string
}

export function dividerFigure(props: FigureProps): DividerFigure {
  const loadOhms = figureNumber(props, 'loadOhms')
  const loaded = loadOhms !== null && loadOhms > 0
  const loss = figureOutput(props.outputs, 'loadingLossDb')

  const value = (id: string, format: 'si' | 'ohms' | 'fixed2', unit = ''): string => {
    const found = figureNumber(props, id)
    return found === null ? '' : formatCalcValue(found, format, unit)
  }
  const answer = value

  return {
    input: value('inputV', 'si', 'V'),
    series: value('seriesOhms', 'ohms'),
    shunt: value('shuntOhms', 'ohms'),
    // The one label that is a sentence rather than a figure: an open output is the default, and
    // "none (open)" says what no load means where an empty box beside "Load" would not.
    load: loaded ? formatCalcValue(loadOhms, 'ohms') : 'none (open)',
    output: answer('outputV', 'si', 'V'),
    unloaded: answer('unloadedV', 'si', 'V'),
    outputImpedance: answer('outputOhms', 'ohms'),
    loaded,
    loadingLoss: loss === null || Math.abs(loss) < 0.005 ? '' : formatCalcValue(loss, 'fixed2', 'dB'),
  }
}

/* ------------------------------------------------------------------- Reactance and impedance */

/**
 * The phasor plane: resistance along the real axis, reactance up and down the imaginary one.
 *
 * <p>The origin is at the left of the plane rather than its centre, because resistance cannot be
 * negative — half a plane would be half of it empty. Reactance can be either sign, so the
 * imaginary axis is centred.</p>
 */
export const PHASOR_ORIGIN_X = 470
export const PHASOR_ORIGIN_Y = 118
export const PHASOR_MAX_X = 730
export const PHASOR_TOP_Y = 22
export const PHASOR_BOTTOM_Y = 214
/** How much of the plane a full-scale phasor fills. See `perOhm` below. */
const PHASOR_MARGIN = 0.9

export interface ReactanceFigure {
  /** Where the impedance lands, clamped into the plane. */
  tipX: number
  tipY: number
  /** True where the impedance is larger than the plane can show at its own scale. */
  offPlane: boolean
  capacitance: string
  inductance: string
  resistance: string
  magnitude: string
  phase: string
  xc: string
  xl: string
  frequency: string
  /** The scale the plane is drawn at, in ohms to the full half-height. */
  fullScaleOhms: number
  /** That scale, written — a plane with no scale is a picture of a direction only. */
  scale: string
}

export function reactanceFigure(props: FigureProps): ReactanceFigure {
  const resistance = figureNumber(props, 'resistanceOhms') ?? 0
  const xc = figureOutput(props.outputs, 'xcOhms')
  const xl = figureOutput(props.outputs, 'xlOhms')
  const magnitude = figureOutput(props.outputs, 'magnitudeOhms')
  const reactance = (xl ?? 0) - (xc ?? 0)

  // The plane scales to whatever the impedance is, so the phasor always fills it rather than
  // vanishing at 1 ohm and leaving it at 1 megohm. A zero impedance has no scale, so it keeps one.
  const extent = Math.max(Math.abs(resistance), Math.abs(reactance), magnitude ?? 0)
  const fullScaleOhms = extent > 0 ? extent : 1
  const halfHeight = PHASOR_ORIGIN_Y - PHASOR_TOP_Y
  const width = PHASOR_MAX_X - PHASOR_ORIGIN_X
  // Nine tenths, so a phasor at full scale stops short of the axis labels rather than landing on
  // them -- a pure reactance reaches the full half-height, which is where the +jX and -jX captions
  // are.
  const perOhm = (PHASOR_MARGIN * Math.min(width, halfHeight)) / fullScaleOhms

  const rawX = PHASOR_ORIGIN_X + Math.max(0, resistance) * perOhm
  const rawY = PHASOR_ORIGIN_Y - reactance * perOhm

  const unit = (id: string, format: 'si' | 'ohms' | 'hz' | 'fixed2', suffix = ''): string => {
    const found = figureNumber(props, id)
    return found === null ? '' : formatCalcValue(found, format, suffix)
  }

  return {
    tipX: Math.min(PHASOR_MAX_X, Math.max(PHASOR_ORIGIN_X, rawX)),
    tipY: Math.min(PHASOR_BOTTOM_Y, Math.max(PHASOR_TOP_Y, rawY)),
    offPlane: rawX > PHASOR_MAX_X || rawY < PHASOR_TOP_Y || rawY > PHASOR_BOTTOM_Y,
    // The two component boxes are in microfarads and millihenries, and are written in whatever
    // prefix suits the value rather than in the box's own: the app has a formatter for each, and a
    // figure saying `0.001000 uF` where the rest of it says `1.000 nF` is a figure in two units.
    capacitance: microfarads(figureValue(props.values, 'capacitanceUf')),
    inductance: millihenries(figureValue(props.values, 'inductanceMh')),
    resistance: unit('resistanceOhms', 'ohms'),
    magnitude: magnitude === null ? '' : formatCalcValue(magnitude, 'ohms'),
    phase: phaseLabel(figureOutput(props.outputs, 'phaseDeg')),
    xc: xc === null ? '' : formatCalcValue(xc, 'ohms'),
    xl: xl === null ? '' : formatCalcValue(xl, 'ohms'),
    frequency: unit('freqHz', 'hz'),
    fullScaleOhms,
    scale: formatCalcValue(fullScaleOhms, 'ohms'),
  }
}

/** A box written in microfarads, in whatever prefix its own value suits. */
export function microfarads(value: number | null): string {
  return value === null ? '' : formatCalcValue(value * 1e-6, 'farads')
}

/** A box written in millihenries, likewise. */
export function millihenries(value: number | null): string {
  return value === null ? '' : formatCalcValue(value * 1e-3, 'henries')
}

/**
 * A reading that is not there.
 *
 * <p>An em dash rather than an empty string, which is the designs' own convention and the right
 * one: a figure with a label and no value beside it reads as a figure that failed to draw, where a
 * dash says there is nothing to say. Only inside a figure -- the answers below it use the app's own
 * `n/a`, which is a longer way of saying the same thing and has the room for it.</p>
 */
export function orDash(written: string): string {
  return written === '' ? '—' : written
}

function phaseLabel(deg: number | null): string {
  if (deg === null) return ''
  const written = formatCalcValue(Math.abs(deg), 'fixed2')
  return `${deg < 0 ? '−' : ''}${written}°`
}

/* ---------------------------------------------------------------- Time constant and corner */

/** The step response's own plot. */
export const STEP_LEFT_X = 470
export const STEP_RIGHT_X = 730
export const STEP_TOP_Y = 30
export const STEP_BASE_Y = 190
/** Five time constants across the plot, which is where a step has settled to within a per cent. */
export const STEP_SPAN_TAUS = 5
const STEP_POINTS = 81

export interface TimeConstantFigure {
  /** The rising exponential. */
  path: string
  /** Where the curve passes 63 %, which is one time constant. */
  tauX: number
  tauY: number
  /** The 10 % and 90 % crossings the rise time is measured between. */
  tenX: number
  ninetyX: number
  tenY: number
  ninetyY: number
  resistance: string
  capacitance: string
  corner: string
  tau: string
  rise: string
}

export function timeConstantFigure(props: FigureProps): TimeConstantFigure {
  const height = STEP_BASE_Y - STEP_TOP_Y
  const width = STEP_RIGHT_X - STEP_LEFT_X
  const at = (taus: number) => STEP_LEFT_X + (taus / STEP_SPAN_TAUS) * width
  const level = (fraction: number) => STEP_BASE_Y - fraction * height

  const steps: string[] = []
  for (let index = 0; index < STEP_POINTS; index += 1) {
    const taus = (index / (STEP_POINTS - 1)) * STEP_SPAN_TAUS
    const y = level(1 - Math.exp(-taus))
    steps.push(`${index === 0 ? 'M' : 'L'}${at(taus).toFixed(1)} ${y.toFixed(1)}`)
  }

  const read = (id: string, format: 'si' | 'ohms' | 'hz', unit = ''): string => {
    const found = figureNumber(props, id)
    return found === null ? '' : formatCalcValue(found, format, unit)
  }

  return {
    path: steps.join(' '),
    // ln(1/(1 - f)) time constants to reach a fraction f: 1 for 63 %, and the 10 % and 90 %
    // crossings whose difference is the 2.197 time constants a rise time is.
    tauX: at(1),
    tauY: level(1 - Math.exp(-1)),
    tenX: at(Math.log(1 / 0.9)),
    ninetyX: at(Math.log(10)),
    tenY: level(0.1),
    ninetyY: level(0.9),
    resistance: read('resistanceOhms', 'ohms'),
    capacitance: microfarads(figureNumber(props, 'capacitanceUf')),
    corner: read('cornerHz', 'hz'),
    tau: read('tauS', 'si', 's'),
    rise: read('riseTimeS', 'si', 's'),
  }
}

/* ------------------------------------------------------------------------- Q and bandwidth */

/** The resonance's own plot, three decades wide about the centre. */
export const BELL_LEFT_X = 60
export const BELL_RIGHT_X = 700
export const BELL_TOP_Y = 36
export const BELL_BASE_Y = 180
/** Two octaves either side of the centre, which holds every Q a bench meets. */
export const BELL_SPAN_OCTAVES = 2
export const BELL_FLOOR_DB = -18
const BELL_POINTS = 241

export interface QBellFigure {
  path: string
  centreX: number
  /** The two corners, clamped into the plot — a Q below about 0.4 puts them outside it. */
  lowerX: number
  upperX: number
  cornerY: number
  /** True where a corner is off the plot, so its mark sits at an edge rather than on its value. */
  cornersOffPlot: boolean
  centre: string
  q: string
  bandwidth: string
  lower: string
  upper: string
  octaves: string
}

/** A series resonance's magnitude, in decibels, at a ratio of the centre frequency. */
export function bandpassDb(ratio: number, q: number): number {
  if (ratio <= 0 || q <= 0) return BELL_FLOOR_DB
  const detune = q * (ratio - 1 / ratio)
  return -10 * Math.log10(1 + detune * detune)
}

export function qBellFigure(props: FigureProps): QBellFigure {
  const q = figureNumber(props, 'q') ?? 1
  const width = BELL_RIGHT_X - BELL_LEFT_X
  const height = BELL_BASE_Y - BELL_TOP_Y
  const at = (octaves: number) =>
    BELL_LEFT_X + ((octaves + BELL_SPAN_OCTAVES) / (2 * BELL_SPAN_OCTAVES)) * width
  const level = (db: number) =>
    BELL_TOP_Y + (Math.min(0, Math.max(BELL_FLOOR_DB, db)) / BELL_FLOOR_DB) * height

  const steps: string[] = []
  for (let index = 0; index < BELL_POINTS; index += 1) {
    const octaves = -BELL_SPAN_OCTAVES + (index / (BELL_POINTS - 1)) * 2 * BELL_SPAN_OCTAVES
    const y = level(bandpassDb(2 ** octaves, q))
    steps.push(`${index === 0 ? 'M' : 'L'}${at(octaves).toFixed(1)} ${y.toFixed(1)}`)
  }

  // The corners of a series resonance, as a ratio of the centre: the standard pair, whose
  // geometric mean is the centre — which is the thing the figure is making visible.
  const half = 1 / (2 * q)
  const upperRatio = Math.sqrt(1 + half * half) + half
  const lowerRatio = 1 / upperRatio
  const lowerOctaves = Math.log2(lowerRatio)
  const upperOctaves = Math.log2(upperRatio)

  const read = (id: string, format: 'hz' | 'fixed2' | 'si'): string => {
    const found = figureNumber(props, id)
    return found === null ? '' : formatCalcValue(found, format)
  }

  return {
    path: steps.join(' '),
    centreX: at(0),
    lowerX: at(Math.max(-BELL_SPAN_OCTAVES, lowerOctaves)),
    upperX: at(Math.min(BELL_SPAN_OCTAVES, upperOctaves)),
    cornerY: level(-3.0103),
    cornersOffPlot: upperOctaves > BELL_SPAN_OCTAVES,
    centre: read('centreHz', 'hz'),
    q: formatCalcValue(q, 'si'),
    bandwidth: read('bandwidthHz', 'hz'),
    lower: read('lowerHz', 'hz'),
    upper: read('upperHz', 'hz'),
    octaves: read('octaves', 'fixed2'),
  }
}

/** Keeps a plaque inside the box, centred where it can be. Shared by the figures that carry one. */
export function plaqueX(width: number, centreX: number, margin = 4): number {
  return Math.max(margin, Math.min(FIGURE_WIDTH - margin - width, centreX - width / 2))
}
