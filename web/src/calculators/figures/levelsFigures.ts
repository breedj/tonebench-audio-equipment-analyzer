/**
 * The geometry of the three Levels & ratios figures.
 *
 * <p>Here rather than in the components for the reason `manual/components/wiring.ts` and
 * `scope/mathFigures.ts` are: nothing inside a `.vue` is reachable from a test here — the suite runs
 * on `environment: 'node'` — so every coordinate a value decides, and every label a figure prints,
 * is computed in this module and the component only draws it. A figure whose arithmetic lived in
 * its template could be wrong by a factor of ten with nothing to say so.</p>
 *
 * <p>The fixed furniture — a wire, an axis, a box — stays in the component. What is here is what
 * <b>moves</b>.</p>
 */

import { formatCalcValue } from '../spec'
import { FIGURE_WIDTH, figureOutput, figureValue } from './figureBox'
import type { FigureProps } from './figureBox'

/* ---------------------------------------------------------------- Vrms, peak and peak-to-peak */

/**
 * The sine's own box. Zero sits in the middle and the peak reaches the top, whatever the voltage
 * is: the picture is the <em>shape</em> of a sine and where the three amplitudes are read off it,
 * and a sine drawn to scale would be a hairline at 10 mV and off the box at 100 V. What the numbers
 * do is label it.
 */
export const CREST_ZERO_Y = 115
export const CREST_PEAK_Y = 30
export const CREST_LEFT_X = 100
export const CREST_RIGHT_X = 640
/** Two whole cycles across the box, which is enough to read as a repeating wave and no more. */
export const CREST_CYCLES = 2
const CREST_POINTS = 160

export interface CrestFigure {
  /** The sine itself. */
  path: string
  /** Where +rms and -rms sit — the band whose height <em>is</em> the crest factor. */
  rmsTopY: number
  rmsBottomY: number
  rmsLabel: string
  peakLabel: string
  peakToPeakLabel: string
  /** Whether the rms band is worth drawing at all: a crest factor of 1 fills the whole box. */
  showRmsBand: boolean
}

export function crestFigure(props: FigureProps): CrestFigure {
  const half = CREST_ZERO_Y - CREST_PEAK_Y
  const peak = figureOutput(props.outputs, 'vpk')
  const rms = figureOutput(props.outputs, 'vrms')
  const peakToPeak = figureOutput(props.outputs, 'vpp')

  // The band follows the ratio of the two, so it is the crest factor drawn — and it is clamped,
  // because a crest factor below 1 is arithmetically impossible and must not escape the box.
  const ratio = peak !== null && rms !== null && peak > 0 ? Math.min(1, Math.max(0, rms / peak)) : 0
  const offset = half * ratio

  const steps: string[] = []
  for (let index = 0; index < CREST_POINTS; index += 1) {
    const fraction = index / (CREST_POINTS - 1)
    const x = CREST_LEFT_X + fraction * (CREST_RIGHT_X - CREST_LEFT_X)
    const y = CREST_ZERO_Y - half * Math.sin(2 * Math.PI * CREST_CYCLES * fraction)
    steps.push(`${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
  }

  return {
    path: steps.join(' '),
    rmsTopY: CREST_ZERO_Y - offset,
    rmsBottomY: CREST_ZERO_Y + offset,
    rmsLabel: rms === null ? '' : `Vrms ${formatCalcValue(rms, 'si', 'V')}`,
    peakLabel: peak === null ? '' : formatCalcValue(peak, 'si', 'V'),
    peakToPeakLabel: peakToPeak === null ? '' : formatCalcValue(peakToPeak, 'si', 'V'),
    showRmsBand: ratio > 0,
  }
}

/* --------------------------------------------------------------- Ratio, decibels and percent */

/**
 * Two decades of ratio on one logarithmic rule, 0.1 to 10, which is the span a reader of a dB
 * figure works in: plus or minus 20 dB, a tenth to ten times, 10 % to 1000 %. A ratio outside it is
 * marked at the end it ran off rather than drawn outside the box, and the pill still prints its real
 * figure — the rule is a place to find yourself on, not the answer.
 */
export const RATIO_SCALE_LEFT_X = 50
export const RATIO_SCALE_RIGHT_X = 700
export const RATIO_SCALE_MIN = 0.1
export const RATIO_SCALE_MAX = 10

/** Where a ratio sits on the rule, unclamped — left of the box or past it where it is off the rule. */
export function ratioScaleX(factor: number): number {
  const span = Math.log10(RATIO_SCALE_MAX) - Math.log10(RATIO_SCALE_MIN)
  const fraction = (Math.log10(factor) - Math.log10(RATIO_SCALE_MIN)) / span
  return RATIO_SCALE_LEFT_X + fraction * (RATIO_SCALE_RIGHT_X - RATIO_SCALE_LEFT_X)
}

export interface RatioTick {
  x: number
  /** A labelled rung: 0.1, 0.2, 0.5, 1, 2, 5, 10. The rest are the 1-9 minors between them. */
  major: boolean
  factor: string
  db: string
  percent: string
}

export interface RatioScalesFigure {
  ticks: readonly RatioTick[]
  /** Where unity sits, which is where loss becomes gain. */
  unityX: number
  /** The two halves' own labels, each at the geometric middle of its own half. */
  lossX: number
  gainX: number
  /** The marker, clamped into the rule. */
  markerX: number
  /** True where the ratio is off the rule, so the marker is at an end rather than on its value. */
  offScale: boolean
  pill: string
  /** The plaque the reading sits on, centred over the marker and kept inside the box. */
  pillX: number
  pillWidth: number
}

const MAJOR_DIGITS = [1, 2, 5]

export function ratioScalesFigure(props: FigureProps): RatioScalesFigure {
  const ticks: RatioTick[] = []
  for (const decade of [-1, 0]) {
    for (let digit = 1; digit <= 9; digit += 1) {
      ticks.push(tickAt(digit * 10 ** decade, MAJOR_DIGITS.includes(digit)))
    }
  }
  ticks.push(tickAt(RATIO_SCALE_MAX, true))

  const factor = figureOutput(props.outputs, 'ratio')
  const db = figureOutput(props.outputs, 'db')
  const percent = figureOutput(props.outputs, 'percent')
  const raw = factor !== null && factor > 0 ? ratioScaleX(factor) : RATIO_SCALE_LEFT_X
  const markerX = Math.min(RATIO_SCALE_RIGHT_X, Math.max(RATIO_SCALE_LEFT_X, raw))
  const pill =
    factor === null || db === null || percent === null
      ? ''
      : [
          formatCalcValue(factor, 'si'),
          formatCalcValue(db, 'db'),
          formatCalcValue(percent, 'percent'),
        ].join(' = ')

  return {
    ticks,
    unityX: ratioScaleX(1),
    lossX: ratioScaleX(Math.sqrt(RATIO_SCALE_MIN)),
    gainX: ratioScaleX(Math.sqrt(RATIO_SCALE_MAX)),
    markerX,
    offScale: raw < RATIO_SCALE_LEFT_X - 0.5 || raw > RATIO_SCALE_RIGHT_X + 0.5,
    pill,
    ...pillBox(pill, markerX),
  }
}

/**
 * The reading's plaque: centred over the marker, and kept inside the box.
 *
 * <p>Its width is estimated from the text rather than fixed, because the text is not fixed —
 * `2 = 6.02 dB = 200 %` is the design's, and `0.001 = -60.00 dB = 0.1000 %` is as ordinary. A
 * figure cannot measure its own type, so this is the same character estimate `figureBox.test.ts`
 * uses when it checks a label fits: close enough that the plaque never ends inside its own text.</p>
 */
const PILL_CHARACTER_WIDTH = 7
const PILL_PADDING = 24
const PILL_MARGIN = 4

function pillBox(text: string, centreX: number): { pillX: number; pillWidth: number } {
  const pillWidth = text === '' ? 0 : text.length * PILL_CHARACTER_WIDTH + PILL_PADDING
  const ideal = centreX - pillWidth / 2
  const widest = FIGURE_WIDTH - PILL_MARGIN - pillWidth
  return { pillX: Math.max(PILL_MARGIN, Math.min(widest, ideal)), pillWidth }
}

function tickAt(factor: number, major: boolean): RatioTick {
  return {
    x: ratioScaleX(factor),
    major,
    factor: major ? trimFactor(factor) : '',
    db: major ? formatSignedDb(20 * Math.log10(factor)) : '',
    percent: major ? `${trimFactor(factor * 100)} %` : '',
  }
}

/** A rung's own label: 0.1 and 10 rather than 0.100 and 10.00. */
function trimFactor(factor: number): string {
  return Number(factor.toPrecision(3)).toString()
}

/**
 * A rung's decibels, with the sign written out — the rule's whole point is that the left half is a
 * loss, and `6` beside `-6` only reads as a gain if the plus is there.
 */
function formatSignedDb(db: number): string {
  const rounded = Math.round(db)
  if (rounded === 0) return '0'
  return rounded > 0 ? `+${rounded}` : `−${Math.abs(rounded)}`
}

/* --------------------------------------------------------------- Distortion: percent and dBc */

/**
 * The spectrum's level axis.
 *
 * <p><b>The floor follows the harmonic</b> where the design fixes it at four 20 dB rungs. That is
 * right for the -60 dBc the design draws and wrong on this bench, where a clean loopback reads
 * -120 dBc and a fixed -80 dB floor would draw the harmonic as no bar at all — a measurement this
 * app reports every day, shown as nothing. The axis steps in whole rungs so the labels stay round,
 * and never shows less than the design's 80 dB.</p>
 */
export const SPECTRUM_TOP_Y = 30
export const SPECTRUM_FLOOR_Y = 170
export const SPECTRUM_LEFT_X = 60
export const SPECTRUM_RIGHT_X = 700
export const SPECTRUM_MIN_RANGE_DB = 80
const SPECTRUM_RUNGS = 4

export interface SpectrumRung {
  y: number
  /** The level this rung stands for, in the fundamental's own dBV. */
  label: string
}

export interface ThdSpectrumFigure {
  rungs: readonly SpectrumRung[]
  /** How many decibels the axis spans, top to floor. */
  rangeDb: number
  harmonicTopY: number
  fundamentalLabel: string
  harmonicLabel: string
  /** The reading the arrow between the two bars carries. */
  dbcLabel: string
  percentLabel: string
  /** True where the harmonic is at or above the fundamental, so there is no drop to draw. */
  noDrop: boolean
}

export function thdSpectrumFigure(props: FigureProps): ThdSpectrumFigure {
  const fundamentalDbv = figureValue(props.values, 'fundamentalDbv') ?? 0
  const dbc = figureOutput(props.outputs, 'dbc')
  const percent = figureOutput(props.outputs, 'percent')
  const harmonicDbv = figureOutput(props.outputs, 'harmonicDbv')
  const harmonicVrms = figureOutput(props.outputs, 'harmonicVrms')

  const needed = dbc === null ? 0 : Math.abs(Math.min(0, dbc))
  const rungStep = 20
  const rangeDb = Math.max(
    SPECTRUM_MIN_RANGE_DB,
    Math.ceil(needed / (rungStep * SPECTRUM_RUNGS)) * rungStep * SPECTRUM_RUNGS,
  )
  const step = rangeDb / SPECTRUM_RUNGS
  const pixelsPerDb = (SPECTRUM_FLOOR_Y - SPECTRUM_TOP_Y) / rangeDb

  const rungs: SpectrumRung[] = []
  for (let index = 0; index <= SPECTRUM_RUNGS; index += 1) {
    rungs.push({
      y: SPECTRUM_TOP_Y + index * step * pixelsPerDb,
      label: index === SPECTRUM_RUNGS ? 'dBV' : formatRungDbv(fundamentalDbv - index * step),
    })
  }

  const drop = dbc === null ? rangeDb : Math.min(rangeDb, Math.abs(Math.min(0, dbc)))

  return {
    rungs,
    rangeDb,
    harmonicTopY: SPECTRUM_TOP_Y + drop * pixelsPerDb,
    fundamentalLabel: formatCalcValue(fundamentalDbv, 'fixed2', 'dBV'),
    harmonicLabel:
      harmonicDbv === null
        ? ''
        : [
            formatCalcValue(harmonicDbv, 'fixed2', 'dBV'),
            harmonicVrms === null ? '' : formatCalcValue(harmonicVrms, 'si', 'V'),
          ]
            .filter((part) => part !== '')
            .join(' · '),
    dbcLabel: dbc === null ? '' : formatCalcValue(dbc, 'fixed2', 'dBc'),
    percentLabel: percent === null ? '' : `= ${formatCalcValue(percent, 'percent')}`,
    noDrop: dbc !== null && dbc >= 0,
  }
}

/** A rung's level, as whole decibels where it is one — the axis is a rule, not a reading. */
function formatRungDbv(dbv: number): string {
  const rounded = Math.round(dbv * 10) / 10
  if (rounded === 0) return '0'
  const written = Number.isInteger(rounded) ? Math.abs(rounded).toFixed(0) : Math.abs(rounded).toFixed(1)
  return rounded < 0 ? `−${written}` : written
}
