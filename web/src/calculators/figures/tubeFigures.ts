/**
 * The geometry of the Tube amplifier figures.
 *
 * <p>Same division as the other figure modules: what a value moves is computed here, where a test
 * can read it, and the fixed furniture stays in the component.</p>
 */

import { formatCalcValue } from '../spec'
import { figureNumber } from './figureBox'
import type { FigureProps } from './figureBox'

/* ------------------------------------------------------------------- Output transformer load */

/** The three taps an output transformer is usually wound for, and what the bars are drawn over. */
export const TAP_OHMS = Object.freeze([4, 8, 16])
export const TAP_BAR_LEFT_X = 585
export const TAP_BAR_MAX_WIDTH = 165

export interface TapBar {
  y: number
  width: number
  secondary: string
  primary: string
  /** True for the tap the secondary impedance in the boxes actually is. */
  chosen: boolean
}

export interface OptLoadFigure {
  ratio: string
  primary: string
  secondary: string
  taps: readonly TapBar[]
}

export function optLoadFigure(props: FigureProps): OptLoadFigure {
  const turnsRatio = figureNumber(props, 'turnsRatio')
  const primaryOhms = figureNumber(props, 'primaryOhms')
  const secondaryOhms = figureNumber(props, 'secondaryOhms')

  // The primary at each tap is the turns ratio squared times that tap, which is the one thing the
  // figure is for: a transformer has no impedance of its own, only a ratio.
  const square = turnsRatio === null ? null : turnsRatio * turnsRatio
  const loads = TAP_OHMS.map((ohms) => (square === null ? null : square * ohms))
  const largest = Math.max(...loads.map((load) => load ?? 0), Number.MIN_VALUE)

  return {
    ratio: turnsRatio === null ? '' : `${formatCalcValue(turnsRatio, 'si')} : 1`,
    primary: primaryOhms === null ? '' : `Za ${formatCalcValue(primaryOhms, 'ohms')}`,
    secondary: secondaryOhms === null ? '' : `Zs ${formatCalcValue(secondaryOhms, 'ohms')}`,
    taps: TAP_OHMS.map((ohms, index) => ({
      y: 60 + index * 48,
      width: loads[index] === null ? 0 : (loads[index] / largest) * TAP_BAR_MAX_WIDTH,
      secondary: formatCalcValue(ohms, 'ohms'),
      primary: loads[index] === null ? '' : formatCalcValue(loads[index], 'ohms'),
      chosen: secondaryOhms !== null && Math.abs(secondaryOhms - ohms) < 0.01,
    })),
  }
}

/* ----------------------------------------------------------------------- Plate dissipation */

export const PLATE_LEFT_X = 60
export const PLATE_RIGHT_X = 700
/** The scale runs past the rating, because running past it is the thing worth seeing. */
export const PLATE_MAX_PERCENT = 120
/** Where a valve stops being comfortable, and where it stops being inside its rating at all. */
export const PLATE_WARM_PERCENT = 70
export const PLATE_HOT_PERCENT = 90

export interface PlateBand {
  x: number
  width: number
  tone: string
  /** The strength of the tint: the two hot bands are the same red, the second one deeper. */
  deep: boolean
}

export interface PlateFigure {
  bands: readonly PlateBand[]
  ticks: readonly { x: number; label: string }[]
  /** The bar itself, and the rule at the rating. */
  barWidth: number
  markerX: number
  ratingX: number
  /** Where the reading is centred: on the marker, pulled in where that would run off the end. */
  readingX: number
  reading: string
  operating: string
  /** True past the rating, which is what the deepest band is there to make unmissable. */
  overRating: boolean
}

export function plateFigure(props: FigureProps): PlateFigure {
  const percent = figureNumber(props, 'percentOfMax') ?? 0
  const plateW = figureNumber(props, 'plateW')
  const maxPlateW = figureNumber(props, 'maxPlateW')
  const plateV = figureNumber(props, 'plateV')
  const plateMa = figureNumber(props, 'plateMa')

  const at = (value: number) =>
    PLATE_LEFT_X + (Math.min(PLATE_MAX_PERCENT, Math.max(0, value)) / PLATE_MAX_PERCENT) *
      (PLATE_RIGHT_X - PLATE_LEFT_X)

  const band = (from: number, to: number, tone: string, deep = false): PlateBand => ({
    x: at(from),
    width: at(to) - at(from),
    tone,
    deep,
  })

  const ticks: { x: number; label: string }[] = []
  for (let value = 0; value <= PLATE_MAX_PERCENT; value += 20) {
    ticks.push({ x: at(value), label: `${value} %` })
  }

  return {
    bands: [
      band(0, PLATE_WARM_PERCENT, 'green'),
      band(PLATE_WARM_PERCENT, PLATE_HOT_PERCENT, 'amber'),
      band(PLATE_HOT_PERCENT, 100, 'red'),
      band(100, PLATE_MAX_PERCENT, 'red', true),
    ],
    ticks,
    barWidth: at(percent) - PLATE_LEFT_X,
    markerX: at(percent),
    ratingX: at(100),
    readingX: Math.min(PLATE_RIGHT_X - 120, Math.max(PLATE_LEFT_X + 120, at(percent))),
    reading:
      plateW === null || maxPlateW === null
        ? ''
        : `${formatCalcValue(plateW, 'fixed2', 'W')} = ${formatCalcValue(percent, 'fixed1')} % of the ${formatCalcValue(maxPlateW, 'si', 'W')} rating`,
    operating:
      plateV === null || plateMa === null
        ? ''
        : `${formatCalcValue(plateV, 'si', 'V')} × ${formatCalcValue(plateMa, 'si', 'mA')}`,
    overRating: percent > 100,
  }
}

/* -------------------------------------------------------------------- Cathode bias resistor */

export interface CathodeBiasFigure {
  resistor: string
  bias: string
  current: string
  bypass: string
  corner: string
  dissipation: string
  rated: string
  /** The three lines of working, which is what the right-hand half of the figure is. */
  working: readonly string[]
}

export function cathodeBiasFigure(props: FigureProps): CathodeBiasFigure {
  const biasV = figureNumber(props, 'biasV')
  const plateMa = figureNumber(props, 'plateMa') ?? 0
  const screenMa = figureNumber(props, 'screenMa') ?? 0
  const cathodeOhms = figureNumber(props, 'cathodeOhms')
  const cathodeW = figureNumber(props, 'cathodeW')
  const ratedW = figureNumber(props, 'ratedW')
  const bypassUf = figureNumber(props, 'bypassUf')
  const cornerHz = figureNumber(props, 'bypassCornerHz')
  const totalMa = plateMa + screenMa

  const working: string[] = []
  if (biasV !== null && totalMa > 0 && cathodeOhms !== null) {
    working.push('Rk = Vk / (Ia + Ig2)')
    working.push(
      `   = ${formatCalcValue(biasV, 'si', 'V')} / ${formatCalcValue(totalMa, 'si', 'mA')}`,
    )
  }
  if (cathodeW !== null) working.push(`P = Vk · I = ${formatCalcValue(cathodeW, 'si', 'W')}`)
  if (cornerHz !== null) working.push('f = 1 / 2π Rk Ck')

  return {
    resistor: cathodeOhms === null ? '' : formatCalcValue(cathodeOhms, 'ohms'),
    bias: biasV === null ? '' : formatCalcValue(biasV, 'si', 'V'),
    current: totalMa > 0 ? `Ia + Ig2 = ${formatCalcValue(totalMa, 'si', 'mA')}` : '',
    bypass: bypassUf === null ? '' : `Ck ${formatCalcValue(bypassUf * 1e-6, 'farads')}`,
    corner: cornerHz === null ? '' : `corner ${formatCalcValue(cornerHz, 'hz')}`,
    dissipation: cathodeW === null ? '' : formatCalcValue(cathodeW, 'si', 'W'),
    rated: ratedW === null ? '' : `use a ${formatCalcValue(ratedW, 'si', 'W')} part`,
    working,
  }
}

/* ------------------------------------------------------------------------- Supply smoothing */

export const RIPPLE_LEFT_X = 60
export const RIPPLE_RIGHT_X = 700
export const RIPPLE_TOP_Y = 70
export const RIPPLE_BOTTOM_Y = 150
export const RIPPLE_DC_Y = 110
/** Four whole discharge-and-refill cycles, which is enough to read as a repeating sawtooth. */
export const RIPPLE_CYCLES = 4

export interface RippleFigure {
  /** The sawtooth: a slow discharge into the load, then the refill at each rectifier pulse. */
  path: string
  /** Where one period begins and ends, for the span under the wave. */
  periodLeftX: number
  periodRightX: number
  peakToPeak: string
  rms: string
  period: string
  /** The two things happening, labelled on the two parts of one cycle. */
  dischargeX: number
  refillX: number
}

export function rippleFigure(props: FigureProps): RippleFigure {
  const ripplePp = figureNumber(props, 'ripplePp')
  const rippleRms = figureNumber(props, 'rippleRms')
  const rippleHz = figureNumber(props, 'rippleHz')

  const span = RIPPLE_RIGHT_X - RIPPLE_LEFT_X
  const period = span / RIPPLE_CYCLES
  // The refill is the last tenth of each cycle: a rectifier conducts only while the transformer
  // is above the capacitor, which is a small part of the period and is why the discharge is the
  // nearly-straight line it is drawn as.
  const refillFraction = 0.15

  const steps: string[] = [`M${RIPPLE_LEFT_X} ${RIPPLE_TOP_Y}`]
  for (let cycle = 0; cycle < RIPPLE_CYCLES; cycle += 1) {
    const start = RIPPLE_LEFT_X + cycle * period
    const trough = start + period * (1 - refillFraction)
    steps.push(`L${trough.toFixed(1)} ${RIPPLE_BOTTOM_Y}`)
    steps.push(`L${(start + period).toFixed(1)} ${RIPPLE_TOP_Y}`)
  }

  return {
    path: steps.join(' '),
    periodLeftX: RIPPLE_LEFT_X + period * (1 - refillFraction),
    periodRightX: RIPPLE_LEFT_X + period * (2 - refillFraction),
    peakToPeak: ripplePp === null ? '' : formatCalcValue(ripplePp, 'si', 'V'),
    rms: rippleRms === null ? '' : `${formatCalcValue(rippleRms, 'si', 'V')} rms`,
    period:
      rippleHz === null
        ? ''
        : `${formatCalcValue(1000 / rippleHz, 'fixed2', 'ms')} · ${formatCalcValue(rippleHz, 'hz')}`,
    dischargeX: RIPPLE_LEFT_X + period * 0.4,
    refillX: RIPPLE_LEFT_X + period,
  }
}

/* --------------------------------------------------------------- Heater dropping resistor */

export const HEATER_SPLIT_LEFT_X = 80
export const HEATER_SPLIT_RIGHT_X = 680

export interface FilamentFigure {
  supply: string
  current: string
  resistor: string
  dissipation: string
  rated: string
  heater: string
  /** How the supply divides between the resistor and the heater. */
  droppedWidth: number
  heaterWidth: number
  droppedNote: string
  heaterNote: string
  /** True where the supply is below the heater's own volts, so there is nothing to drop. */
  noDrop: boolean
}

export function filamentFigure(props: FigureProps): FilamentFigure {
  const supplyV = figureNumber(props, 'supplyV') ?? 0
  const heaterV = figureNumber(props, 'heaterV') ?? 0
  const heaterA = figureNumber(props, 'heaterA')
  const droppedV = figureNumber(props, 'droppedV') ?? Math.max(0, supplyV - heaterV)
  const droppingOhms = figureNumber(props, 'droppingOhms')
  const dissipationW = figureNumber(props, 'dissipationW')
  const ratedW = figureNumber(props, 'ratedW')

  const span = HEATER_SPLIT_RIGHT_X - HEATER_SPLIT_LEFT_X
  const total = Math.max(supplyV, Number.MIN_VALUE)
  const droppedWidth = Math.max(0, Math.min(span, (Math.max(0, droppedV) / total) * span))

  return {
    supply: formatCalcValue(supplyV, 'si', 'V'),
    current: heaterA === null ? '' : formatCalcValue(heaterA, 'si', 'A'),
    resistor: droppingOhms === null ? '' : formatCalcValue(droppingOhms, 'ohms'),
    dissipation: dissipationW === null ? '' : formatCalcValue(dissipationW, 'si', 'W'),
    rated: ratedW === null ? '' : `use a ${formatCalcValue(ratedW, 'si', 'W')} part`,
    heater:
      heaterA === null
        ? formatCalcValue(heaterV, 'si', 'V')
        : `heater ${formatCalcValue(heaterV, 'si', 'V')} · ${formatCalcValue(heaterA, 'si', 'A')}`,
    droppedWidth,
    heaterWidth: span - droppedWidth,
    droppedNote: `${formatCalcValue(Math.max(0, droppedV), 'fixed2', 'V')} across the resistor`,
    heaterNote: `${formatCalcValue(heaterV, 'fixed2', 'V')} for the heater`,
    noDrop: supplyV <= heaterV,
  }
}
