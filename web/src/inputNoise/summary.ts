import type { InputNoiseCurves, InputNoiseReadings } from '../api/client'
import { DBU_OVER_DBV, densityNv, formatBand, formatMillivolts } from './readings'

/**
 * The arithmetic behind the input-referred noise Measurements tab (design of 2026-12-16): one
 * panel per input, rows grouped by what they are -- at the output, referred to the input, S/N --
 * each figure written in one main unit with the others beside it, and a limit marked as one.
 * `readings.ts` still writes the chips' and the report's figures; this writes the tab's, from the
 * same numbers, and decides which of them are limits and which are suspect.
 */

export type NoiseUnits = 'V' | 'dBV' | 'dBu' | 'all'
export const NOISE_UNITS: readonly NoiseUnits[] = ['V', 'dBV', 'dBu', 'all']

/** A figure split the way the tab sets it: the number large, the unit small, the other units beside it. */
export interface NoiseFigure {
  value: string
  unit: string
  /** "−103.5 dBV · −101.3 dBu" under the All setting, else empty. */
  extra: string
}

export type NoiseBound = '≤' | '≥' | null

const MINUS = '−'
const fix = (v: number, digits: number) => v.toFixed(digits).replace('-', MINUS)

function sig3(v: number): string {
  return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)
}

/** An RMS level: volts as the main unit, or dBV or dBu alone, or volts with both dB figures beside it. */
export function levelFigure(dbv: number | null | undefined, units: NoiseUnits): NoiseFigure | null {
  if (dbv == null || !Number.isFinite(dbv)) return null
  const v = 10 ** (dbv / 20)
  const volts = v < 1e-3 ? { value: sig3(v * 1e6), unit: 'µV' } : v < 1 ? { value: sig3(v * 1e3), unit: 'mV' } : { value: sig3(v), unit: 'V' }
  const dbvText = `${fix(dbv, 1)} dBV`
  const dbuText = `${fix(dbv + DBU_OVER_DBV, 1)} dBu`
  if (units === 'dBV') return { value: fix(dbv, 1), unit: 'dBV', extra: '' }
  if (units === 'dBu') return { value: fix(dbv + DBU_OVER_DBV, 1), unit: 'dBu', extra: '' }
  return { ...volts, extra: units === 'all' ? `${dbvText} · ${dbuText}` : '' }
}

/** A density: nV, µV or mV per root hertz, or the dB figure of the unit asked for. */
export function densityFigure(dbv: number | null | undefined, units: NoiseUnits): NoiseFigure | null {
  if (dbv == null || !Number.isFinite(dbv)) return null
  if (units === 'dBV') return { value: fix(dbv, 1), unit: 'dBV/√Hz', extra: '' }
  if (units === 'dBu') return { value: fix(dbv + DBU_OVER_DBV, 1), unit: 'dBu/√Hz', extra: '' }
  const nv = densityNv(dbv)
  if (nv >= 1e6) return { value: sig3(nv / 1e6), unit: 'mV/√Hz', extra: '' }
  if (nv >= 1000) return { value: sig3(nv / 1000), unit: 'µV/√Hz', extra: '' }
  return { value: sig3(nv), unit: 'nV/√Hz', extra: '' }
}

export function ohmsFigure(ohms: number | null | undefined): NoiseFigure | null {
  if (ohms == null || !Number.isFinite(ohms)) return null
  const steps: [number, string][] = [[1e12, 'TΩ'], [1e9, 'GΩ'], [1e6, 'MΩ'], [1e3, 'kΩ']]
  for (const [scale, unit] of steps) if (ohms >= scale) return { value: sig3(ohms / scale), unit, extra: '' }
  return { value: sig3(ohms), unit: 'Ω', extra: '' }
}

export function dbFigure(db: number | null | undefined, digits = 1): NoiseFigure | null {
  if (db == null || !Number.isFinite(db)) return null
  return { value: fix(db, digits), unit: 'dB', extra: '' }
}

/** The factor a gain is, to two figures, with a no-break space for the thousands: "2 200". Null at unity. */
export function gainFactorText(gainDb: number | null | undefined): string | null {
  if (gainDb == null || !Number.isFinite(gainDb) || Math.abs(gainDb) < 0.05) return null
  const ratio = 10 ** (Math.abs(gainDb) / 20)
  const step = ratio >= 100 ? 10 ** (Math.floor(Math.log10(ratio)) - 1) : 0
  const rounded = step > 0 ? Math.round(ratio / step) * step : +ratio.toPrecision(2)
  return rounded >= 1000 ? Math.round(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') : String(rounded)
}

/** "≈ 1 / 2 200" for a gain below unity, "≈ ×2 200" above it. */
export function gainRatioText(gainDb: number | null | undefined): string | null {
  const text = gainFactorText(gainDb)
  if (text == null) return null
  return gainDb! < 0 ? `≈ 1 / ${text}` : `≈ ×${text}`
}

/** A DUT that attenuates by more than this is a stage with no signal in it, not one being measured. */
export const LOW_GAIN_DB = -20

export function isLowGain(gainDb: number | null | undefined): boolean {
  return gainDb != null && Number.isFinite(gainDb) && gainDb < LOW_GAIN_DB
}

/**
 * Whether an input reads as the analyzer's own floor passed through unity gain: 0 dB, and the same
 * output noise as the other input. That is what "Right is the reference input" measures, so it is
 * said as expected, not as a fault.
 */
export function looksLikeReference(r: InputNoiseReadings | null, other: InputNoiseReadings | null): boolean {
  if (!r || !other) return false
  if (r.gainAt1kDb == null || Math.abs(r.gainAt1kDb) > 0.05) return false
  if (r.outputNoiseDbv == null || other.outputNoiseDbv == null) return false
  return Math.abs(r.outputNoiseDbv - other.outputNoiseDbv) < 0.1
}

export interface NoiseRow {
  key: string
  label: string
  /** A grey second line under the label. */
  note: string
  title: string
  figure: NoiseFigure | null
  bound: NoiseBound
  /** Drawn in red: the figure follows from a gain too low to be a DUT. */
  suspect: boolean
}

export interface NoiseSection {
  key: 'output' | 'input' | 'snr'
  heading: string
  sub: string
  rows: NoiseRow[]
}

export interface NoiseSectionContext {
  units: NoiseUnits
  /** Columns within the floor margin: every figure they touch is a limit. */
  atFloor: boolean
  band: { lowHz: number; highHz: number }
  nominalInputMv: number
}

/** The rows of one input's panel, in the order a datasheet lists them. */
export function noiseSections(r: InputNoiseReadings, ctx: NoiseSectionContext): NoiseSection[] {
  const b = formatBand(ctx.band.lowHz, ctx.band.highHz)
  const n = formatMillivolts(ctx.nominalInputMv)
  const low = isLowGain(r.gainAt1kDb)
  const noiseBound: NoiseBound = ctx.atFloor ? '≤' : null
  const snrBound: NoiseBound = ctx.atFloor ? '≥' : null
  const row = (key: string, label: string, note: string, title: string, figure: NoiseFigure | null, bound: NoiseBound, suspect = false): NoiseRow => ({
    key,
    label,
    note,
    title,
    figure,
    bound: figure ? bound : null,
    suspect,
  })
  return [
    {
      key: 'output',
      heading: 'At the output',
      sub: 'measured',
      rows: [
        row('outNoise', 'Noise', '', `The noise at the stage’s output over ${b}, as measured.`, levelFigure(r.outputNoiseDbv, ctx.units), noiseBound),
        row('outNoiseA', 'Noise (A)', '', 'The same, A-weighted.', levelFigure(r.outputNoiseADbv, ctx.units), noiseBound),
      ],
    },
    {
      key: 'input',
      heading: 'Referred to the input',
      sub: 'output ÷ gain',
      rows: [
        row(
          'ein',
          'Noise',
          'using the gain at each frequency',
          `The output noise over ${b}, divided by the gain bin by bin: the noise at the input that would produce it.`,
          levelFigure(r.einDbv, ctx.units),
          noiseBound,
          low,
        ),
        row('einA', 'Noise (A)', '', 'The same, A-weighted.', levelFigure(r.einADbv, ctx.units), noiseBound, low),
        row(
          'through1k',
          'Through 1 kHz gain',
          'one gain for the whole band',
          'The output noise divided by the 1 kHz gain alone — how a phono stage’s noise is usually quoted, the RIAA curve’s own weighting left in.',
          levelFigure(r.referredThrough1kDbv, ctx.units),
          noiseBound,
          low,
        ),
        row(
          'density',
          'Density at 1 kHz',
          '',
          'The input-referred noise density in the 1/12-octave column holding 1 kHz, with the mains line in it left out: 1000 Hz is the 20th harmonic of 50 Hz.',
          densityFigure(r.einDensityAt1kDbv, ctx.units),
          noiseBound,
          low,
        ),
        row(
          'resistance',
          'Noise resistance',
          'R whose thermal noise equals this',
          'The resistance whose own thermal noise (at 290 K) is that density: a phono stage is compared with its cartridge’s or its input resistor’s.',
          ohmsFigure(r.noiseResistanceOhms),
          noiseBound,
          low,
        ),
      ],
    },
    {
      key: 'snr',
      heading: 'S/N',
      sub: `re ${n}`,
      rows: [
        row('snr', 'Unweighted', '', 'The nominal input over the noise referred through the 1 kHz gain.', dbFigure(r.snrDb), snrBound),
        row('snrA', 'A-weighted', '', 'The same, A-weighted — the figure a phono stage’s datasheet prints.', dbFigure(r.snrADb), snrBound),
      ],
    },
  ]
}

export interface FloorBanner {
  columns: number
  perChannelText: string
}

/** The amber banner's counts: columns within 6 dB of the analyzer's floor, over both inputs. Null when none. */
export function floorBanner(curves: InputNoiseCurves | null): FloorBanner | null {
  const l = curves?.left?.readings?.columnsNearFloor ?? 0
  const r = curves?.right?.readings?.columnsNearFloor ?? 0
  const columns = l + r
  if (columns <= 0) return null
  const both = curves?.left?.readings != null && curves?.right?.readings != null
  return { columns, perChannelText: both && l === r ? `${l} per channel` : both ? `${l} left, ${r} right` : '' }
}

/** The run warning without the floor sentence the banner says, and with nothing else lost. */
export function warningWithoutFloorNote(warning: string | null): string | null {
  if (!warning) return null
  const rest = warning.replace(/\d+ density columns? lie within \d+ dB of the analyzer['’]s own floor:[^.]*\.\s*/i, '').trim()
  return rest.length > 0 ? rest : null
}
