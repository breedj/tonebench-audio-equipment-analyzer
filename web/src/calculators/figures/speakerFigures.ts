/**
 * The geometry of the Loudspeaker & power amp figures.
 *
 * <p>Same division as the other figure modules: what a value moves is computed here, where a test
 * can read it, and the fixed furniture stays in the component.</p>
 */

import { formatCalcValue } from '../spec'
import { figureNumber } from './figureBox'
import type { FigureProps } from './figureBox'

/** A share of a whole, as a bar: the shape three of these figures end with. */
export interface Share {
  x: number
  width: number
  label: string
  tone: string
}

/**
 * A row of shares across one bar.
 *
 * <p>Every part is drawn, however small, because a part that disappeared would make the bar read
 * as the parts that are left — and the smallest share is routinely the interesting one (the
 * tenth of a volt an amplifier keeps, the watt a series resistor burns). A floor of a pixel or two
 * is the honest minimum: visible, and plainly not to scale at that size.</p>
 */
export const MIN_SHARE_PX = 2

export function shares(
  parts: readonly { value: number; label: string; tone: string }[],
  left: number,
  width: number,
): Share[] {
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0)
  if (!(total > 0)) return []

  const floor = MIN_SHARE_PX * parts.length
  const scalable = Math.max(0, width - floor)
  let x = left
  return parts.map((part) => {
    const span = MIN_SHARE_PX + (Math.max(0, part.value) / total) * scalable
    const share = { x, width: span, label: part.label, tone: part.tone }
    x += span
    return share
  })
}

/* ------------------------------------------------------------------ Sensitivity and efficiency */

export const SENS_LEFT_X = 80
export const SENS_RIGHT_X = 700
export const SENS_TOP_Y = 40
export const SENS_BASE_Y = 190
/** The power span a loudspeaker is actually driven over: a tenth of a watt to a hundred. */
export const SENS_MIN_W = 0.1
export const SENS_MAX_W = 100
/** Ten decibels to the division, which is what makes the line's slope read as +3 dB a doubling. */
const SENS_DB_PER_DIVISION = 10

export interface SensitivityFigure {
  /** The level against power, which is a straight line on a log power axis. */
  path: string
  ticks: readonly { x: number; label: string }[]
  rungs: readonly { y: number; label: string }[]
  marks: readonly { x: number; y: number; label: string; tone: string }[]
  sensitivity: string
}

export function sensitivityFigure(props: FigureProps): SensitivityFigure {
  const sensitivityDb = figureNumber(props, 'sensitivityDb') ?? 89

  const atWatts = (watts: number) =>
    SENS_LEFT_X +
    ((Math.log10(watts) - Math.log10(SENS_MIN_W)) / (Math.log10(SENS_MAX_W) - Math.log10(SENS_MIN_W))) *
      (SENS_RIGHT_X - SENS_LEFT_X)
  // The level axis is pinned to the sensitivity so the line always crosses the 1 W gridline where
  // the reading says, whatever the loudspeaker is: an axis in absolute decibels would put an 82 dB
  // driver off the bottom and a 105 dB horn off the top.
  const levelAt1W = sensitivityDb
  const topDb = levelAt1W + 2 * SENS_DB_PER_DIVISION
  const atDb = (db: number) =>
    SENS_TOP_Y + ((topDb - db) / (3 * SENS_DB_PER_DIVISION)) * (SENS_BASE_Y - SENS_TOP_Y)
  const levelAt = (watts: number) => levelAt1W + 10 * Math.log10(watts)

  const ticks: { x: number; label: string }[] = []
  for (let decade = -1; decade <= 2; decade += 1) {
    const watts = 10 ** decade
    ticks.push({ x: atWatts(watts), label: formatCalcValue(watts, 'si', 'W') })
  }
  const rungs: { y: number; label: string }[] = []
  for (let step = 0; step <= 3; step += 1) {
    const db = topDb - step * SENS_DB_PER_DIVISION
    rungs.push({ y: atDb(db), label: String(Math.round(db)) })
  }

  const marks: { x: number; y: number; label: string; tone: string }[] = [
    {
      x: atWatts(1),
      y: atDb(levelAt1W),
      label: `${formatCalcValue(sensitivityDb, 'fixed2', 'dB')} at 1 W`,
      tone: 'orange',
    },
  ]
  for (const [id, target] of [
    ['wattsFor96Db', 96],
    ['wattsFor106Db', 106],
  ] as const) {
    const watts = figureNumber(props, id)
    if (watts === null || watts < SENS_MIN_W || watts > SENS_MAX_W) continue
    marks.push({
      x: atWatts(watts),
      y: atDb(levelAt(watts)),
      label: `${target} dB · ${formatCalcValue(watts, 'si', 'W')}`,
      tone: 'blue',
    })
  }

  return {
    path: `M${atWatts(SENS_MIN_W).toFixed(1)} ${atDb(levelAt(SENS_MIN_W)).toFixed(1)} L${atWatts(SENS_MAX_W).toFixed(1)} ${atDb(levelAt(SENS_MAX_W)).toFixed(1)}`,
    ticks,
    rungs,
    marks,
    sensitivity: formatCalcValue(sensitivityDb, 'fixed2', 'dB'),
  }
}

/* ------------------------------------------------------------------------- Level from power */

export const WATERFALL_LEFT_X = 76
export const WATERFALL_RIGHT_X = 720
export const WATERFALL_TOP_Y = 24
export const WATERFALL_BASE_Y = 200
const WATERFALL_COLUMNS = 4
/** The design's own column geometry: four 96-wide bars on a 155 pitch, the first at 110. */
const WATERFALL_COLUMN_WIDTH = 96
const WATERFALL_PITCH = 155
const WATERFALL_FIRST_X = 110

export interface WaterfallStep {
  x: number
  y: number
  width: number
  height: number
  /** The step's own figure, above the bar. */
  value: string
  name: string
  note: string
  tone: string
  /** Where the dashed line to the next column runs from; absent on the last. */
  connectorY: number | null
}

export interface SplFromPowerFigure {
  steps: readonly WaterfallStep[]
  rungs: readonly { y: number; label: string }[]
}

export function splFromPowerFigure(props: FigureProps): SplFromPowerFigure {
  const sensitivityDb = figureNumber(props, 'sensitivityDb') ?? 0
  const powerGainDb = figureNumber(props, 'powerGainDb') ?? 0
  const distanceLossDb = figureNumber(props, 'distanceLossDb') ?? 0
  const splDb = figureNumber(props, 'splDb') ?? sensitivityDb
  const powerW = figureNumber(props, 'powerW')
  const distanceM = figureNumber(props, 'distanceM')

  // The axis spans the whole walk with a rung either side, so no step is ever drawn off the top.
  const levels = [sensitivityDb, sensitivityDb + powerGainDb, splDb]
  const highest = Math.max(...levels)
  const lowest = Math.min(...levels)
  const top = Math.ceil((highest + 2) / 5) * 5
  const bottom = Math.min(top - 20, Math.floor((lowest - 2) / 5) * 5)
  const atDb = (db: number) =>
    WATERFALL_BASE_Y - ((db - bottom) / (top - bottom)) * (WATERFALL_BASE_Y - WATERFALL_TOP_Y)

  const columnWidth = WATERFALL_COLUMN_WIDTH
  const columnX = (index: number) => WATERFALL_FIRST_X + index * WATERFALL_PITCH

  const bar = (
    index: number,
    fromDb: number,
    toDb: number,
    value: string,
    name: string,
    note: string,
    tone: string,
  ): WaterfallStep => {
    const high = atDb(Math.max(fromDb, toDb))
    const low = atDb(Math.min(fromDb, toDb))
    return {
      x: columnX(index),
      y: high,
      width: columnWidth,
      height: Math.max(2, low - high),
      value,
      name,
      note,
      tone,
      connectorY: index === WATERFALL_COLUMNS - 1 ? null : atDb(toDb),
    }
  }

  const afterPower = sensitivityDb + powerGainDb

  return {
    rungs: rungsBetween(bottom, top, atDb),
    steps: [
      bar(0, bottom, sensitivityDb, formatCalcValue(sensitivityDb, 'fixed2', 'dB'), 'Sensitivity', '1 W, 1 m', 'orange'),
      bar(
        1,
        sensitivityDb,
        afterPower,
        signedDb(powerGainDb),
        'Power',
        powerW === null ? '' : formatCalcValue(powerW, 'si', 'W'),
        'blue',
      ),
      bar(
        2,
        afterPower,
        afterPower + distanceLossDb,
        signedDb(distanceLossDb),
        'Distance',
        distanceM === null ? '' : formatCalcValue(distanceM, 'si', 'm'),
        'pink',
      ),
      bar(3, bottom, splDb, formatCalcValue(splDb, 'fixed2', 'dB'), 'Where you are', 'result', 'slate'),
    ],
  }
}

function rungsBetween(
  bottom: number,
  top: number,
  atDb: (db: number) => number,
): { y: number; label: string }[] {
  const rungs: { y: number; label: string }[] = []
  const step = (top - bottom) / 5
  for (let index = 0; index <= 5; index += 1) {
    const db = bottom + index * step
    rungs.push({ y: atDb(db), label: formatCalcValue(db, 'int') })
  }
  return rungs
}

function signedDb(db: number): string {
  const written = formatCalcValue(Math.abs(db), 'fixed2', 'dB')
  if (Math.abs(db) < 0.005) return written
  return `${db > 0 ? '+' : '−'}${written}`
}

/* -------------------------------------------------------------------- Amplifier power needed */

export const POWER_LEFT_X = 70
export const POWER_RIGHT_X = 710
export const POWER_MIN_W = 1
export const POWER_MAX_W = 1000

export interface AmplifierPowerFigure {
  ticks: readonly { x: number; label: string }[]
  averageX: number
  headroomX: number
  /** The bar from the left of the scale up to the average, and the headroom band past it. */
  averageWidth: number
  headroomWidth: number
  average: string
  withHeadroom: string
  headroom: string
  /** True where either figure runs off the scale, so its mark is at an end. */
  offScale: boolean
}

export function amplifierPowerFigure(props: FigureProps): AmplifierPowerFigure {
  const averageW = figureNumber(props, 'averageW')
  const withHeadroomW = figureNumber(props, 'withHeadroomW')
  const headroomDb = figureNumber(props, 'headroomDb') ?? 0
  const factor = figureNumber(props, 'headroomFactor')

  const span = Math.log10(POWER_MAX_W) - Math.log10(POWER_MIN_W)
  const atWatts = (watts: number) =>
    POWER_LEFT_X + ((Math.log10(watts) - Math.log10(POWER_MIN_W)) / span) * (POWER_RIGHT_X - POWER_LEFT_X)
  const clamp = (x: number) => Math.min(POWER_RIGHT_X, Math.max(POWER_LEFT_X, x))

  const rawAverage = averageW === null || averageW <= 0 ? POWER_LEFT_X : atWatts(averageW)
  const rawHeadroom = withHeadroomW === null || withHeadroomW <= 0 ? rawAverage : atWatts(withHeadroomW)
  const averageX = clamp(rawAverage)
  const headroomX = clamp(rawHeadroom)

  const ticks: { x: number; label: string }[] = []
  for (let decade = 0; decade <= 3; decade += 1) {
    const watts = 10 ** decade
    ticks.push({ x: atWatts(watts), label: formatCalcValue(watts, 'si', 'W') })
  }

  return {
    ticks,
    averageX,
    headroomX,
    averageWidth: Math.max(0, averageX - POWER_LEFT_X),
    headroomWidth: Math.max(0, headroomX - averageX),
    average: averageW === null ? '' : `average ${formatCalcValue(averageW, 'si', 'W')}`,
    withHeadroom: withHeadroomW === null ? '' : `with headroom ${formatCalcValue(withHeadroomW, 'si', 'W')}`,
    headroom:
      factor === null
        ? ''
        : `+${formatCalcValue(headroomDb, 'int', 'dB')} = ×${formatCalcValue(factor, 'si')}`,
    offScale:
      rawAverage < POWER_LEFT_X ||
      rawHeadroom > POWER_RIGHT_X ||
      rawAverage > POWER_RIGHT_X ||
      rawHeadroom < POWER_LEFT_X,
  }
}

/* ----------------------------------------------------------------------- Drivers together */

export const ARRAY_LEFT_X = 130
export const ARRAY_RIGHT_X = 570
export const ARRAY_TOP_RAIL_Y = 80
export const ARRAY_BOTTOM_RAIL_Y = 140

/**
 * How many strings and how many drivers in one the figure draws.
 *
 * <p>Four of each: past that the symbols are smaller than their own labels at this width, and what
 * the picture has to say — that these are in series along a string and the strings are in parallel
 * — is said as well by four as by forty. Beyond it the figure says what it has drawn, because the
 * answer below is of the whole array.</p>
 */
export const MAX_DRAWN_STRINGS = 4
export const MAX_DRAWN_PER_STRING = 4

export interface DrawnDriver {
  x: number
  y: number
}

export interface ArrayFigure {
  strings: readonly { x: number; drivers: readonly DrawnDriver[]; label: string }[]
  driverOhms: string
  load: string
  share: string
  count: string
  truncated: boolean
}

export function arrayFigure(props: FigureProps): ArrayFigure {
  const perString = Math.max(1, Math.round(figureNumber(props, 'perString') ?? 1))
  const stringCount = Math.max(1, Math.round(figureNumber(props, 'strings') ?? 1))
  const drawnStrings = Math.min(MAX_DRAWN_STRINGS, stringCount)
  const drawnPerString = Math.min(MAX_DRAWN_PER_STRING, perString)

  const span = ARRAY_RIGHT_X - ARRAY_LEFT_X
  const height = ARRAY_BOTTOM_RAIL_Y - ARRAY_TOP_RAIL_Y

  const strings = Array.from({ length: drawnStrings }, (_, index) => {
    const x = ARRAY_LEFT_X + (span * (index + 1)) / (drawnStrings + 1)
    const drivers = Array.from({ length: drawnPerString }, (_, position) => ({
      x,
      y: ARRAY_TOP_RAIL_Y + (height * (position + 1)) / (drawnPerString + 1),
    }))
    return { x, drivers, label: `string ${index + 1}` }
  })

  const reading = (id: string, format: 'ohms' | 'int' | 'percent'): string => {
    const value = figureNumber(props, id)
    return value === null ? '' : formatCalcValue(value, format)
  }

  return {
    strings,
    driverOhms: reading('driverOhms', 'ohms'),
    load: reading('loadOhms', 'ohms'),
    share: reading('sharePercent', 'percent'),
    count: reading('driverCount', 'int'),
    truncated: stringCount > drawnStrings || perString > drawnPerString,
  }
}

/* --------------------------------------------------------------------------- Damping factor */

export const SPLIT_LEFT_X = 80
export const SPLIT_RIGHT_X = 720

export interface DampingFigure {
  outputOhms: string
  loadOhms: string
  dampingFactor: string
  /** How the voltage divides, as two shares of one bar. */
  split: readonly Share[]
  keptNote: string
  reachedNote: string
}

export function dampingFigure(props: FigureProps): DampingFigure {
  const outputOhms = figureNumber(props, 'outputOhms') ?? 0
  const loadOhms = figureNumber(props, 'loadOhms') ?? 0
  const factor = figureNumber(props, 'dampingFactor')
  const lossDb = figureNumber(props, 'lossDb')
  const total = outputOhms + loadOhms
  const keptPercent = total > 0 ? (100 * outputOhms) / total : 0

  return {
    outputOhms: `Zout ${formatCalcValue(outputOhms, 'ohms')}`,
    loadOhms: `load ${formatCalcValue(loadOhms, 'ohms')}`,
    dampingFactor: factor === null ? '' : `DF ${formatCalcValue(factor, 'si')}`,
    split: shares(
      [
        { value: outputOhms, label: '', tone: 'red' },
        { value: loadOhms, label: '', tone: 'blue' },
      ],
      SPLIT_LEFT_X,
      SPLIT_RIGHT_X - SPLIT_LEFT_X,
    ),
    keptNote:
      total > 0 ? `${formatCalcValue(keptPercent, 'fixed1')} % of the voltage stays in the amplifier` : '',
    reachedNote:
      total > 0
        ? `${formatCalcValue(100 - keptPercent, 'fixed1')} % reaches the load${lossDb === null ? '' : ` → ${formatCalcValue(lossDb, 'fixed3', 'dB')}`}`
        : '',
  }
}

/* -------------------------------------------------------------------------- L-pad attenuator */

export interface LPadFigure {
  series: string
  shunt: string
  driver: string
  attenuation: string
  presented: string
  /** Where the input power goes, as three shares of one bar. */
  split: readonly Share[]
  seriesPower: string
  shuntPower: string
  driverPower: string
}

export function lPadFigure(props: FigureProps): LPadFigure {
  const seriesW = figureNumber(props, 'seriesW') ?? 0
  const shuntW = figureNumber(props, 'shuntW') ?? 0
  // The calculator's own reading, never `inputW - seriesW - shuntW`: the picture and the table
  // beside it are then one computation of one quantity rather than two that can drift.
  const driverW = figureNumber(props, 'driverW') ?? 0
  const attenuationDb = figureNumber(props, 'attenuationDb')

  const ohms = (id: string): string => {
    const value = figureNumber(props, id)
    return value === null ? '' : formatCalcValue(value, 'ohms')
  }
  const watts = (value: number): string => formatCalcValue(value, 'si', 'W')

  return {
    series: `Rs ${ohms('seriesOhms')}`,
    shunt: ohms('shuntOhms'),
    driver: `driver ${ohms('loadOhms')}`,
    attenuation: attenuationDb === null ? '' : `−${formatCalcValue(Math.abs(attenuationDb), 'int', 'dB')}`,
    presented: `amp sees ${ohms('presentedOhms')}`,
    split: shares(
      [
        { value: seriesW, label: `Rs ${watts(seriesW)}`, tone: 'violet' },
        { value: shuntW, label: `Rp ${watts(shuntW)}`, tone: 'green' },
        { value: driverW, label: `driver ${watts(driverW)}`, tone: 'orange' },
      ],
      SPLIT_LEFT_X,
      SPLIT_RIGHT_X - SPLIT_LEFT_X,
    ),
    seriesPower: `Rs ${watts(seriesW)}`,
    shuntPower: `Rp ${watts(shuntW)}`,
    driverPower: `driver ${watts(driverW)}`,
  }
}
