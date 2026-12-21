/**
 * The geometry of the two filter figures: the circuit is drawn in the template, the response here
 * (2026-12-21).
 *
 * <p>The curve is the same `firstOrderResponse` / `secondOrderResponse` the readings are worked out
 * with, so the drawing and the numbers under it cannot say different things — the reason every
 * computed figure here takes its arithmetic from the calculator rather than redrawing it.</p>
 */
import { firstOrderResponse, isHighPass, qOf, secondOrderResponse } from '../filters'
import type { FilterResponse } from '../filters'
import { formatCalcValue } from '../spec'
import { figureNumber, figureOutput, figureValue } from './figureBox'
import type { FigureProps } from './figureBox'
import { microfarads, millihenries } from './electricalFigures'

/** The plot, right of the circuit. */
export const FILTER_PLOT_LEFT_X = 360
export const FILTER_PLOT_RIGHT_X = 730
export const FILTER_PLOT_TOP_Y = 34
export const FILTER_PLOT_BASE_Y = 190
/** Two decades either side of the corner: the slope is the thing to see, and it needs the room. */
export const FILTER_SPAN_DECADES = 2
/** +12 dB at the top, so a Q of 4 peaks inside it, and −48 dB at the foot. */
export const FILTER_TOP_DB = 12
export const FILTER_FLOOR_DB = -48
const FILTER_POINTS = 241

export interface FilterFigure {
  highPass: boolean
  /** The curve; empty while there is no corner to draw it about. */
  path: string
  zeroY: number
  cornerX: number
  /** Where the curve is at the corner — −3.01 dB for an RC, Q in decibels for an LC. */
  cornerY: number
  /** That level, written out: −3.01 dB for an RC, Q in decibels for an LC. */
  cornerLevel: string
  /** Where that label sits: under its line, and never on top of the 0 dB label beside it. */
  cornerLabelY: number
  /** The read-at frequency's point, or null where it is off the plot or unknown. */
  readX: number | null
  readY: number | null
  corner: string
  gain: string
  first: string
  second: string
  load: string
  q: string
}

/** Decibels to a height on the plot, clamped to it. */
export function filterLevelY(db: number): number {
  const clamped = Math.min(FILTER_TOP_DB, Math.max(FILTER_FLOOR_DB, db))
  return (
    FILTER_PLOT_TOP_Y +
    ((FILTER_TOP_DB - clamped) / (FILTER_TOP_DB - FILTER_FLOOR_DB)) * (FILTER_PLOT_BASE_Y - FILTER_PLOT_TOP_Y)
  )
}

/** A frequency ratio to the corner, as decades, to a position across the plot. */
function decadeX(decades: number): number {
  return (
    FILTER_PLOT_LEFT_X +
    ((decades + FILTER_SPAN_DECADES) / (2 * FILTER_SPAN_DECADES)) * (FILTER_PLOT_RIGHT_X - FILTER_PLOT_LEFT_X)
  )
}

/**
 * The response as a path, lifted off the plot where it falls below the floor.
 *
 * <p>Clamped instead, the curve would run along the foot of the plot and read as a filter that
 * stops falling there — the opposite of what a stopband does. So the pen lifts, and comes down
 * again where the curve re-enters.</p>
 */
function curve(response: (ratio: number) => FilterResponse): string {
  const steps: string[] = []
  let penDown = false
  for (let index = 0; index < FILTER_POINTS; index += 1) {
    const decades = -FILTER_SPAN_DECADES + (index / (FILTER_POINTS - 1)) * 2 * FILTER_SPAN_DECADES
    const db = response(10 ** decades).gainDb
    if (!(db >= FILTER_FLOOR_DB)) {
      penDown = false
      continue
    }
    const y = filterLevelY(db)
    steps.push(`${penDown ? 'L' : 'M'}${decadeX(decades).toFixed(1)} ${y.toFixed(1)}`)
    penDown = true
  }
  return steps.join(' ')
}

function figureFor(
  props: FigureProps,
  response: ((ratio: number) => FilterResponse) | null,
  parts: { first: string; second: string; load: string; q: string },
): FilterFigure {
  const corner = figureNumber(props, 'cornerHz')
  const at = figureValue(props.values, 'atFreqHz')
  const gainDb = figureOutput(props.outputs, 'atGainDb')
  const draw = corner !== null && corner > 0 ? response : null

  let readX: number | null = null
  let readY: number | null = null
  if (draw && corner !== null && at !== null && at > 0) {
    const decades = Math.log10(at / corner)
    const db = draw(at / corner).gainDb
    // Off the plot either way, it is not drawn: a point parked on an edge would claim a level.
    if (Math.abs(decades) <= FILTER_SPAN_DECADES && db >= FILTER_FLOOR_DB && db <= FILTER_TOP_DB) {
      readX = decadeX(decades)
      readY = filterLevelY(db)
    }
  }

  return {
    highPass: isHighPass(props.values),
    path: draw ? curve(draw) : '',
    zeroY: filterLevelY(0),
    cornerX: decadeX(0),
    cornerY: filterLevelY(draw ? draw(1).gainDb : -3.0103),
    cornerLevel: draw ? formatCalcValue(draw(1).gainDb, 'db') : '',
    cornerLabelY: cornerLabelY(filterLevelY(draw ? draw(1).gainDb : -3.0103)),
    readX,
    readY,
    corner: corner === null ? '' : formatCalcValue(corner, 'hz'),
    gain: gainDb === null ? '' : formatCalcValue(gainDb, 'db'),
    ...parts,
  }
}

/** A corner label just under its line, pushed down where it would collide with "0 dB". */
export function cornerLabelY(cornerY: number): number {
  const zeroLabelY = filterLevelY(0) + 4
  const below = cornerY + 12
  return Math.abs(below - zeroLabelY) < 14 ? zeroLabelY + 14 : below
}

export function rcFilterFigure(props: FigureProps): FilterFigure {
  const highPass = isHighPass(props.values)
  const resistance = figureNumber(props, 'resistanceOhms')
  return figureFor(props, (ratio) => firstOrderResponse(highPass, ratio, 1), {
    first: resistance === null ? '' : formatCalcValue(resistance, 'ohms'),
    second: microfarads(figureNumber(props, 'capacitanceUf')),
    load: '',
    q: '',
  })
}

export function lcFilterFigure(props: FigureProps): FilterFigure {
  const highPass = isHighPass(props.values)
  const q = qOf(props.values)
  const load = figureValue(props.values, 'loadOhms')
  return figureFor(props, q === null ? null : (ratio) => secondOrderResponse(highPass, ratio, 1, q), {
    first: millihenries(figureNumber(props, 'inductanceMh')),
    second: microfarads(figureNumber(props, 'capacitanceUf')),
    load: load === null ? '' : formatCalcValue(load, 'ohms'),
    q: q === null ? '' : q.toFixed(3),
  })
}
