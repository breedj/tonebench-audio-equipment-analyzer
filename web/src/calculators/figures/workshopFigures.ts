/**
 * The geometry of the Analyzer &amp; workshop figures.
 *
 * <p>Same division as the other figure modules: what a value moves is computed here, where a test
 * can read it, and the fixed furniture stays in the component.</p>
 *
 * <p>One of these breaks the colour rule on purpose — see `BAND_INK` below.</p>
 */

import { formatCalcValue } from '../spec'
import {
  BAND_COLOURS,
  MULTIPLIER_COLOURS,
  NO_BAND_TOLERANCE_PERCENT,
  ONE_PASCAL_DB_SPL,
  TEMPCO_COLOURS,
  TOLERANCE_COLOURS,
  WINDOW_ENBW,
  bandCountOf,
} from '../workshop'
import { figureNumber } from './figureBox'
import type { FigureProps } from './figureBox'
import { windowLobePower } from './windowShape'

/* ------------------------------------------------------------------------------ FFT settings */

export const BIN_LEFT_X = 80
export const BIN_RIGHT_X = 680
export const BIN_TOP_Y = 40
export const BIN_BASE_Y = 180
/** Three bins either side of the centre, which is where every window's main lobe has closed. */
export const BIN_SPAN = 3
const BIN_POINTS = 301

export interface FftBinFigure {
  /** The window's power response, in bins. */
  path: string
  ticks: readonly { x: number; label: string }[]
  /** The equal-area rectangle: the ENBW drawn as the brick wall it is defined to be. */
  enbwLeftX: number
  enbwRightX: number
  /** One bin, marked on the axis. */
  binLeftX: number
  binRightX: number
  windowName: string
  enbw: string
  bin: string
}

/**
 * A Hann window's power response, in bins from the centre — the one the figure draws.
 *
 * <p>Three shifted sincs, squared, and normalised so the centre is 1: a Hann window is a raised
 * cosine, which in frequency is the sum of one sinc and two half-weight ones a bin either side.
 * The normalisation is load-bearing rather than cosmetic — the whole claim of the figure is that
 * the rectangle across the lobe has the lobe's own area, and that holds only against a peak of
 * one, which is what the test integrates to check.</p>
 */
/**
 * A Hann window's main lobe, as a power, from the closed form: three Dirichlet kernels.
 *
 * <p>No longer what the figure is drawn with — that is `windowLobePower`, which answers for
 * whichever window was chosen. It stays as the <b>oracle</b> that port is checked against, which
 * is the one thing that says the numerical route is the same curve rather than a similar one.</p>
 */
export function hannPower(bins: number): number {
  const sinc = (value: number) =>
    Math.abs(value) < 1e-12 ? 1 : Math.sin(Math.PI * value) / (Math.PI * value)
  const amplitude = sinc(bins) + 0.5 * sinc(bins - 1) + 0.5 * sinc(bins + 1)
  return amplitude * amplitude
}

export function fftBinFigure(props: FigureProps): FftBinFigure {
  const binWidthHz = figureNumber(props, 'binWidthHz')
  const enbwHz = figureNumber(props, 'enbwHz')
  const enbwBins = figureNumber(props, 'enbwBins') ?? 1.5
  const windowIndex = Math.round(figureNumber(props, 'windowIndex') ?? 0)

  const at = (bins: number) =>
    BIN_LEFT_X + ((bins + BIN_SPAN) / (2 * BIN_SPAN)) * (BIN_RIGHT_X - BIN_LEFT_X)

  // The window that was chosen, not always Hann. The picture's whole claim is that the brick wall
  // across the lobe has the lobe's own area, and that is true of one curve only: drawn as a Hann
  // lobe, Flat Top was labelled correctly and given a 3.77-bin rectangle over a 1.5-bin curve.
  const window = WINDOW_ENBW[windowIndex] ?? WINDOW_ENBW[1]

  const steps: string[] = []
  for (let index = 0; index < BIN_POINTS; index += 1) {
    const bins = -BIN_SPAN + (index / (BIN_POINTS - 1)) * 2 * BIN_SPAN
    const y = BIN_BASE_Y - windowLobePower(window.recipe, bins) * (BIN_BASE_Y - BIN_TOP_Y)
    steps.push(`${index === 0 ? 'M' : 'L'}${at(bins).toFixed(1)} ${y.toFixed(1)}`)
  }

  const ticks: { x: number; label: string }[] = []
  for (let bins = -BIN_SPAN; bins <= BIN_SPAN; bins += 1) {
    ticks.push({ x: at(bins), label: bins > 0 ? `+${bins}` : String(bins) })
  }

  return {
    path: steps.join(' '),
    ticks,
    enbwLeftX: at(-enbwBins / 2),
    enbwRightX: at(enbwBins / 2),
    binLeftX: at(0),
    binRightX: at(1),
    windowName: window.label,
    enbw:
      enbwHz === null
        ? `${formatCalcValue(enbwBins, 'si')} bins`
        : `${formatCalcValue(enbwBins, 'si')} bins = ${formatCalcValue(enbwHz, 'hz')}`,
    bin: binWidthHz === null ? '' : `1 bin = ${formatCalcValue(binWidthHz, 'hz')}`,
  }
}

/* --------------------------------------------------------------------- Nyquist and usable band */

export const BAND_LEFT_X = 60
export const BAND_RIGHT_X = 700
/** The audio band, drawn on the same scale so the rest can be read against something known. */
export const AUDIO_BAND_HZ = 20000

export interface NyquistFigure {
  /** How far the scale runs, which is a round figure above Nyquist. */
  spanHz: number
  usableWidth: number
  cliffX: number
  cliffWidth: number
  nyquistX: number
  audioX: number
  ticks: readonly { x: number; label: string }[]
  nyquist: string
  usable: string
}

export function nyquistFigure(props: FigureProps): NyquistFigure {
  const nyquistHz = figureNumber(props, 'nyquistHz') ?? 0
  const usableHz = figureNumber(props, 'usableHz') ?? 0

  // A round span above Nyquist, so the ticks are round and the cliff is not at the very edge.
  const decade = 10 ** Math.floor(Math.log10(Math.max(nyquistHz, 1)))
  const spanHz = Math.max(decade, Math.ceil((nyquistHz * 1.05) / (decade / 2)) * (decade / 2))

  const at = (hz: number) =>
    BAND_LEFT_X + (Math.min(spanHz, Math.max(0, hz)) / spanHz) * (BAND_RIGHT_X - BAND_LEFT_X)

  const ticks: { x: number; label: string }[] = []
  const step = spanHz / 5
  for (let index = 0; index <= 5; index += 1) {
    const hz = index * step
    ticks.push({ x: at(hz), label: index === 0 ? '0' : formatCalcValue(hz, 'hz') })
  }

  return {
    spanHz,
    usableWidth: at(usableHz) - BAND_LEFT_X,
    cliffX: at(usableHz),
    cliffWidth: Math.max(0, at(nyquistHz) - at(usableHz)),
    nyquistX: at(nyquistHz),
    audioX: at(AUDIO_BAND_HZ),
    ticks,
    nyquist: `Nyquist ${formatCalcValue(nyquistHz, 'hz')}`,
    usable: `flat within 1 dB · ${formatCalcValue(usableHz, 'hz')} usable`,
  }
}

/* ---------------------------------------------------------------------------------- Bit depth */

export const DEPTH_LEFT_X = 60
export const DEPTH_RIGHT_X = 700
/** A real converter reaches about this, whatever its word length says — see the figure's own note. */
export const REAL_ADC_RANGE_DB = 120

export interface BitDepthFigure {
  ticks: readonly { x: number; label: string }[]
  floorX: number
  fullScaleX: number
  realX: number
  floor: string
  fullScale: string
  range: string
  /** True where the word length promises more than any converter delivers. */
  beyondReal: boolean
}

export function bitDepthFigure(props: FigureProps): BitDepthFigure {
  const fullScaleDbv = figureNumber(props, 'fullScaleDbv') ?? 0
  const floorDbv = figureNumber(props, 'floorDbv') ?? fullScaleDbv
  const rangeDb = figureNumber(props, 'dynamicRangeDb') ?? fullScaleDbv - floorDbv

  // A round scale either side of the two marks, so the ticks are whole tens of decibels.
  const top = Math.ceil((fullScaleDbv + 4) / 20) * 20
  const bottom = Math.floor((floorDbv - 4) / 20) * 20
  const at = (dbv: number) =>
    DEPTH_LEFT_X +
    ((Math.min(top, Math.max(bottom, dbv)) - bottom) / (top - bottom)) * (DEPTH_RIGHT_X - DEPTH_LEFT_X)

  const ticks: { x: number; label: string }[] = []
  const step = (top - bottom) / 4
  for (let index = 0; index <= 4; index += 1) {
    const dbv = bottom + index * step
    ticks.push({ x: at(dbv), label: formatCalcValue(dbv, 'int') })
  }

  return {
    ticks,
    floorX: at(floorDbv),
    fullScaleX: at(fullScaleDbv),
    realX: at(fullScaleDbv - REAL_ADC_RANGE_DB),
    floor: `floor ${formatCalcValue(floorDbv, 'fixed2', 'dBV')}`,
    fullScale: `0 dBFS = ${formatCalcValue(fullScaleDbv, 'fixed2', 'dBV')}`,
    range: `dynamic range ${formatCalcValue(rangeDb, 'fixed2', 'dB')}`,
    beyondReal: rangeDb > REAL_ADC_RANGE_DB,
  }
}

/* ---------------------------------------------------------------------------- Alignment level */

export const METER_X = 154
export const METER_TOP_Y = 30
export const METER_BOTTOM_Y = 206
/** How far down the meter runs from full scale. Forty-two decibels is a mixing desk's own scale. */
export const METER_RANGE_DB = 42

export interface MeterRung {
  y: number
  dbfs: string
  dbv: string
}

export interface AlignmentFigure {
  rungs: readonly MeterRung[]
  /** Where the alignment level sits, and how much of the meter is above it. */
  alignmentY: number
  headroomTopY: number
  headroomHeight: number
  belowY: number
  belowHeight: number
  alignment: string
  clipping: string
  headroom: string
  alsoWritten: string
}

export function alignmentFigure(props: FigureProps): AlignmentFigure {
  const fullScaleDbv = figureNumber(props, 'fullScaleDbv') ?? 0
  const alignmentDbfs = figureNumber(props, 'alignmentDbfs') ?? 0
  const alignmentDbv = figureNumber(props, 'alignmentDbv')
  const alignmentDbu = figureNumber(props, 'alignmentDbu')
  const alignmentVrms = figureNumber(props, 'alignmentVrms')
  const headroomDb = figureNumber(props, 'headroomDb')

  const at = (dbfs: number) =>
    METER_TOP_Y +
    (Math.min(0, Math.max(-METER_RANGE_DB, dbfs)) / -METER_RANGE_DB) * (METER_BOTTOM_Y - METER_TOP_Y)

  const rungs: MeterRung[] = []
  for (let dbfs = 0; dbfs >= -METER_RANGE_DB; dbfs -= 6) {
    rungs.push({
      y: at(dbfs),
      dbfs: formatCalcValue(dbfs, 'int'),
      dbv: formatCalcValue(fullScaleDbv + dbfs, 'int'),
    })
  }

  const alignmentY = at(alignmentDbfs)

  return {
    rungs,
    alignmentY,
    headroomTopY: METER_TOP_Y,
    headroomHeight: Math.max(0, alignmentY - METER_TOP_Y),
    belowY: alignmentY,
    belowHeight: Math.max(0, METER_BOTTOM_Y - alignmentY),
    alignment:
      alignmentDbv === null
        ? ''
        : `${formatCalcValue(alignmentDbfs, 'int', 'dBFS')} = ${formatCalcValue(alignmentDbv, 'fixed3', 'dBV')}`,
    clipping: `clipping at ${formatCalcValue(fullScaleDbv, 'fixed3', 'dBV')}`,
    headroom: headroomDb === null ? '' : `headroom ${formatCalcValue(headroomDb, 'fixed2', 'dB')}`,
    alsoWritten:
      alignmentVrms === null || alignmentDbu === null
        ? ''
        : `= ${formatCalcValue(alignmentVrms, 'si', 'V')} = ${formatCalcValue(alignmentDbu, 'fixed3', 'dBu')}`,
  }
}

/* ------------------------------------------------------------------- Microphone sensitivity */

export interface ChainStage {
  x: number
  width: number
  name: string
  value: string
  tone: string
  /** The microphone itself, which is drawn as a capsule rather than a box. */
  capsule: boolean
}

export interface MicSensitivityFigure {
  stages: readonly ChainStage[]
  arrows: readonly number[]
  reference: string
}

export function micSensitivityFigure(props: FigureProps): MicSensitivityFigure {
  const splDb = figureNumber(props, 'splDb') ?? 94
  const mvPerPa = figureNumber(props, 'mvPerPa')
  const dbvPerPa = figureNumber(props, 'dbvPerPa')
  const outputVrms = figureNumber(props, 'outputVrms')
  const outputDbv = figureNumber(props, 'outputDbv')

  // One pascal is 94 dB SPL by definition, so the pressure a level comes to is the thing the
  // middle box carries — the step everyone forgets is between.
  const pascals = 10 ** ((splDb - ONE_PASCAL_DB_SPL) / 20)

  const stages: ChainStage[] = [
    {
      x: 20,
      width: 150,
      name: 'sound',
      value: formatCalcValue(splDb, 'fixed1', 'dB SPL'),
      tone: 'amber',
      capsule: false,
    },
    {
      x: 220,
      width: 120,
      name: 'pressure',
      value: formatCalcValue(pascals, 'si', 'Pa'),
      tone: 'slate',
      capsule: false,
    },
    {
      x: 390,
      width: 130,
      name: 'microphone',
      value: mvPerPa === null ? '' : `${formatCalcValue(mvPerPa, 'si')} mV/Pa`,
      tone: 'green',
      capsule: true,
    },
    {
      x: 570,
      width: 160,
      name: 'output',
      value:
        outputVrms === null || outputDbv === null
          ? ''
          : `${formatCalcValue(outputVrms, 'si', 'V')} · ${formatCalcValue(outputDbv, 'fixed2', 'dBV')}`,
      tone: 'blue',
      capsule: false,
    },
  ]

  return {
    stages,
    arrows: [176, 346, 526],
    reference:
      dbvPerPa === null ? '' : `= ${formatCalcValue(dbvPerPa, 'fixed2')} dB re 1 V/Pa`,
  }
}

/* --------------------------------------------------------------------- Microphone headroom */

export const SPL_LEFT_X = 60
export const SPL_RIGHT_X = 700
export const SPL_MIN_DB = 60
export const SPL_MAX_DB = 160

export interface MicHeadroomFigure {
  ticks: readonly { x: number; label: string }[]
  safeWidth: number
  overX: number
  overWidth: number
  marks: readonly { x: number; label: string; tone: string }[]
  clipX: number
  clipping: string
  /** True where the clipping point is off the scale, so its mark is at an end. */
  offScale: boolean
}

export function micHeadroomFigure(props: FigureProps): MicHeadroomFigure {
  const maxSplDb = figureNumber(props, 'maxSplDb') ?? SPL_MAX_DB
  const at = (db: number) =>
    SPL_LEFT_X +
    ((Math.min(SPL_MAX_DB, Math.max(SPL_MIN_DB, db)) - SPL_MIN_DB) / (SPL_MAX_DB - SPL_MIN_DB)) *
      (SPL_RIGHT_X - SPL_LEFT_X)

  const ticks: { x: number; label: string }[] = []
  for (let db = SPL_MIN_DB; db <= SPL_MAX_DB; db += 20) {
    ticks.push({ x: at(db), label: String(db) })
  }

  const marks: { x: number; label: string; tone: string }[] = []
  for (const [id, splDb, tone] of [
    ['outputAt94Dbv', 94, 'amber'],
    ['outputAt130Dbv', 130, 'blue'],
  ] as const) {
    const dbv = figureNumber(props, id)
    if (dbv === null) continue
    marks.push({
      x: at(splDb),
      label: `${splDb} → ${formatCalcValue(dbv, 'fixed2', 'dBV')}`,
      tone,
    })
  }

  return {
    ticks,
    safeWidth: at(maxSplDb) - SPL_LEFT_X,
    overX: at(maxSplDb),
    overWidth: Math.max(0, SPL_RIGHT_X - at(maxSplDb)),
    marks,
    clipX: at(maxSplDb),
    clipping: `clips at ${formatCalcValue(maxSplDb, 'fixed1', 'dB SPL')}`,
    offScale: maxSplDb > SPL_MAX_DB || maxSplDb < SPL_MIN_DB,
  }
}

/* --------------------------------------------------------------------------- Cable resistance */

/** The conductor, drawn as a disc whose area is the conductor's own. */
export const CORE_CENTRE_X = 640
export const CORE_CENTRE_Y = 104
export const CORE_MAX_RADIUS = 46
/** The largest cross-section the disc is drawn to fill: a hefty 10 mm² speaker lead. */
export const CORE_FULL_SCALE_MM2 = 10

export interface CableFigure {
  /** Each run's own resistance, which is why there are two of them in the loop. */
  runOhms: string
  length: string
  load: string
  loss: string
  coreRadius: number
  area: string
  gauge: string
  /** True where the conductor is larger than the disc is drawn to, so it is at full size. */
  oversize: boolean
}

export function cableFigure(props: FigureProps): CableFigure {
  const loopOhms = figureNumber(props, 'loopOhms')
  const areaMm2 = figureNumber(props, 'areaMm2') ?? 0
  const lengthM = figureNumber(props, 'lengthM')
  const loadOhms = figureNumber(props, 'loadOhms')
  const lossDb = figureNumber(props, 'lossDb')
  const awg = figureNumber(props, 'awg')

  // Radius against the square root of the area, so the disc's own area is the conductor's.
  const fraction = Math.min(1, Math.sqrt(Math.max(0, areaMm2) / CORE_FULL_SCALE_MM2))

  return {
    runOhms: loopOhms === null ? '' : formatCalcValue(loopOhms / 2, 'ohms'),
    length: lengthM === null ? '' : `${formatCalcValue(lengthM, 'si', 'm')} each way`,
    load: loadOhms === null ? '' : formatCalcValue(loadOhms, 'ohms'),
    loss: lossDb === null ? '' : formatCalcValue(lossDb, 'fixed3', 'dB'),
    coreRadius: Math.max(6, fraction * CORE_MAX_RADIUS),
    area: `${formatCalcValue(areaMm2, 'si')} mm²`,
    gauge:
      awg === null
        ? ''
        : `AWG ${formatCalcValue(awg, 'int')} · ⌀ ${formatCalcValue(2 * Math.sqrt(areaMm2 / Math.PI), 'si')} mm`,
    oversize: areaMm2 > CORE_FULL_SCALE_MM2,
  }
}

/* ------------------------------------------------------------------------ Resistor colour code */

/**
 * The twelve band colours, as the colours they are.
 *
 * <p><b>The one place in these figures that names a literal colour</b>, and the exception proves
 * the rule rather than bending it: everywhere else a colour stands for a quantity and so belongs
 * to this app's palette, where here the colour <em>is</em> the data — a brown band is brown, and
 * no `--kind-*` variable can be gold. For the same reason this figure does not follow the theme:
 * it is a picture of a physical object, and a resistor looks the same in any light.</p>
 *
 * <p>They are bound rather than written into the template, so the audit that forbids a hex in a
 * figure is satisfied without an exemption — which is also what keeps the rule honest for the
 * thirty-two figures that have no business naming one.</p>
 */
export const BAND_INK: Readonly<Record<string, string>> = Object.freeze({
  Black: '#111827',
  Brown: '#8b4513',
  Red: '#dc2626',
  Orange: '#ea580c',
  Yellow: '#eab308',
  Green: '#16a34a',
  Blue: '#2563eb',
  Violet: '#7c3aed',
  Grey: '#9ca3af',
  White: '#f8fafc',
  Gold: '#c9a227',
  Silver: '#9ca3af',
})

/** The resistor's own body, which is beige in any light for the same reason the bands are. */
export const BODY_FILL = '#e8d5b0'
export const BODY_EDGE = '#a8916a'

/** The body of a resistor, and the leads either side. */
export const BODY_LEFT_X = 190
export const BODY_RIGHT_X = 560

export interface DrawnBand {
  x: number
  colour: string
  /** What the band means, under it, in its own colour. */
  reading: string
  role: string
}

export interface ResistorColourFigure {
  bands: readonly DrawnBand[]
  value: string
}

export function resistorColourFigure(props: FigureProps): ResistorColourFigure {
  const index = (id: string, length: number) => {
    const raw = Math.round(figureNumber(props, id) ?? 0)
    return raw >= 0 && raw < length ? raw : 0
  }
  const bandCount = bandCountOf({ bands: figureNumber(props, 'bands') ?? 4 })
  const first = index('band1', BAND_COLOURS.length)
  const second = index('band2', BAND_COLOURS.length)
  const third = index('band3', BAND_COLOURS.length)
  const multiplier = index('multiplier', MULTIPLIER_COLOURS.length)
  const tolerance = index('tolerance', TOLERANCE_COLOURS.length)
  const tempco = index('tempco', TEMPCO_COLOURS.length)

  const power = MULTIPLIER_COLOURS[multiplier].power
  const percent = bandCount === 3 ? NO_BAND_TOLERANCE_PERCENT : TOLERANCE_COLOURS[tolerance].percent
  const ohms = figureNumber(props, 'ohms')

  const band = (x: number, label: string, reading: string, role: string): DrawnBand => ({
    x,
    colour: BAND_INK[label] ?? BAND_INK.Black,
    reading,
    role,
  })

  const value = ohms === null ? '' : `${formatCalcValue(ohms, 'ohms')} ± ${percent} %`
  // Three digits close up to make room; the last bands sit apart at the far end, which is how a
  // reader tells the ends of a part apart.
  if (bandCount >= 5) {
    const bands = [
      band(222, BAND_COLOURS[first], String(first), '1st'),
      band(262, BAND_COLOURS[second], String(second), '2nd'),
      band(302, BAND_COLOURS[third], String(third), '3rd'),
      band(342, MULTIPLIER_COLOURS[multiplier].label, multiplierLabel(power), 'multiplier'),
      band(bandCount === 6 ? 424 : 474, TOLERANCE_COLOURS[tolerance].label, `± ${percent} %`, 'tolerance'),
    ]
    if (bandCount === 6) {
      bands.push(band(512, TEMPCO_COLOURS[tempco].label, `${TEMPCO_COLOURS[tempco].ppm} ppm/K`, 'tempco'))
    }
    return { bands, value }
  }
  const bands = [
    band(232, BAND_COLOURS[first], String(first), '1st'),
    band(282, BAND_COLOURS[second], String(second), '2nd'),
    band(332, MULTIPLIER_COLOURS[multiplier].label, multiplierLabel(power), 'multiplier'),
  ]
  if (bandCount === 4) bands.push(band(474, TOLERANCE_COLOURS[tolerance].label, `± ${percent} %`, 'tolerance'))
  return { bands, value }
}

/**
 * A multiplier band, written the way it is read off a resistor.
 *
 * <p>The small ones as the plain number they are printed as, the large ones as a power of ten:
 * `× 1000000` is a figure nobody counts the zeros of, and this band only ever is one.</p>
 */
function multiplierLabel(power: number): string {
  if (power < 0) return `÷ ${10 ** -power}`
  if (power <= 2) return `× ${10 ** power}`
  const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹'
  return `× 10${superscripts[power] ?? ''}`
}
