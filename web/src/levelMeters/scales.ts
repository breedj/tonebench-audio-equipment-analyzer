/**
 * The level meters' scales (the FFT screen's Meters tab): where each standard puts its marks, what
 * voltage its reference mark means, and how far along the scale a level sits. The ballistics are the
 * server's (Tonebench.Dsp.LevelMeter); it sends levels in dBV, and everything here is presentation.
 */

/** 0 dBu is 0.7746 V, i.e. −2.218 dBV: what a level in dBV has added to be in dBu. */
export const DBU_OVER_DBV = -20 * Math.log10(Math.sqrt(0.6))

export const dbvToDbu = (dbv: number) => dbv + DBU_OVER_DBV

/** A silent input on the wire (LevelMeter.FloorDbv), printed as −∞. */
export const SILENT_DB = -190

export interface ScaleMark {
  value: number
  label: string
}

export interface MeterScale {
  marks: readonly ScaleMark[]
  /** Marks drawn without a label. */
  minor?: readonly number[]
  /** How far along the scale a value sits: 0 at the left end, 1 at the right. Not clamped. */
  fraction: (value: number) => number
  /** Where the scale turns amber, in its own values; absent where it does not. */
  amberFrom?: number
  /** Where it turns red. */
  redFrom: number
}

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0')
const marks = (values: readonly number[], label: (v: number) => string = signed): ScaleMark[] =>
  values.map((value) => ({ value, label: label(value) }))

/** A scale even in decibels from `lo` at its left end to `hi` at its right. */
const evenDb = (lo: number, hi: number) => (value: number) => (value - lo) / (hi - lo)

/**
 * The VU meter's face (IEC 60268-17): even in <em>volts</em>, not in decibels, which is what crowds
 * −20 to −7 into its left third and puts −3 VU in the middle. +3 VU is the right-hand end.
 */
export const VU_SCALE: MeterScale = {
  marks: marks([-20, -10, -7, -5, -3, -1, 0, 1, 2, 3], (v) => String(Math.abs(v))),
  minor: [-6, -4, -2],
  fraction: (vu) => 10 ** ((vu - 3) / 20),
  redFrom: 0,
}

/** 0 VU by convention: +4 dBu, 1.228 V. */
export const DEFAULT_VU_REFERENCE_DBU = 4

export type PpmScaleId = 'bbc' | 'ebu' | 'din' | 'nordic'

export interface PpmScale extends MeterScale {
  id: PpmScaleId
  name: string
  /** Which of the two programme-meter ballistics it has: IEC 60268-10 type I (5 ms) or II (10 ms). */
  type: 'I' | 'II'
  /** Drawn as a needle, as these are built; the other two are light columns. */
  needle: boolean
  /** The mark the reference level puts the needle on, as the scale prints it. */
  referenceMark: string
  /** The level at that mark by the standard, in dBu. */
  defaultReferenceDbu: number
  /** The reading as this scale quotes it, from dB over the reference mark. */
  format: (db: number) => string
  /** The unit behind that number; empty for the BBC's bare marks. */
  unit: string
  title: string
}

/** Every programme-meter value is in dB over the scale's own reference mark. */
export const PPM_SCALES: readonly PpmScale[] = [
  {
    id: 'bbc',
    name: 'BBC',
    type: 'II',
    needle: true,
    referenceMark: 'mark 4',
    defaultReferenceDbu: 0,
    // Seven marks 4 dB apart, 4 being the alignment level.
    marks: marks([-12, -8, -4, 0, 4, 8, 12], (v) => String(4 + v / 4)),
    fraction: evenDb(-16, 14),
    redFrom: 8,
    format: (db) => (db <= SILENT_DB ? '−∞' : oneDecimal(4 + db / 4)),
    unit: '',
    title: 'BBC, IEC 60268-10 type IIa: marks 1 to 7, 4 dB apart. Mark 4 is alignment level, mark 6 the permitted maximum.',
  },
  {
    id: 'ebu',
    name: 'EBU',
    type: 'II',
    needle: true,
    referenceMark: 'TEST',
    defaultReferenceDbu: 0,
    marks: marks([-12, -8, -4, 0, 4, 8, 12], (v) => (v === 0 ? 'TEST' : signed(v))),
    minor: [-10, -6, -2, 2, 6, 9, 10],
    fraction: evenDb(-16, 14),
    redFrom: 9,
    format: (db) => formatDb(db),
    unit: 'dB',
    title: 'EBU, IEC 60268-10 type IIb: dB over alignment level. +9 is the permitted maximum.',
  },
  {
    id: 'din',
    name: 'DIN',
    type: 'I',
    needle: false,
    referenceMark: '0 dB',
    defaultReferenceDbu: 6,
    marks: marks([-50, -40, -30, -20, -10, -5, 0, 5]),
    fraction: evenDb(-55, 6),
    amberFrom: -9,
    redFrom: 0,
    format: (db) => formatDb(db),
    unit: 'dB',
    title: 'DIN, IEC 60268-10 type I: 0 dB is +6 dBu (1.55 V), the permitted maximum.',
  },
  {
    id: 'nordic',
    name: 'Nordic',
    type: 'I',
    needle: false,
    referenceMark: 'TEST',
    defaultReferenceDbu: 0,
    marks: marks([-36, -30, -24, -18, -12, -6, 0, 6, 9], (v) => (v === 0 ? 'TEST' : signed(v))),
    fraction: evenDb(-42, 12),
    amberFrom: 0,
    redFrom: 9,
    format: (db) => formatDb(db),
    unit: 'dB',
    title: 'Nordic (N9), IEC 60268-10 type I: dB over alignment level. +9 is the permitted maximum.',
  },
]

export function ppmScale(id: PpmScaleId): PpmScale {
  return PPM_SCALES.find((s) => s.id === id)!
}

/** The converter's own meter (IEC 60268-18's marks): 0 is the last code. */
export const DBFS_SCALE: MeterScale = {
  marks: marks([-60, -50, -40, -30, -20, -10, -5, 0]),
  fraction: evenDb(-65, 0),
  amberFrom: -12,
  redFrom: -3,
}

/** The RMS scale spans this many decibels. */
export const RMS_SPAN_DB = 80

/**
 * The RMS scale for the loudest level held: a window of {@link RMS_SPAN_DB} whose top is the next
 * multiple of 20 dB at least 3 dB above it, so a headphone amplifier and a loudspeaker's 40 V both
 * fill it. It follows the held maximum rather than the level itself, or the scale would slide under
 * the bar. Nothing on a volt scale is too loud by itself, so it has no colours.
 */
export function rmsScale(highestDb: number): MeterScale {
  const top = Math.max(0, 20 * Math.ceil((highestDb + 3) / 20))
  const values: number[] = []
  for (let v = top - RMS_SPAN_DB; v <= top; v += 10) values.push(v)
  return { marks: marks(values), fraction: evenDb(top - RMS_SPAN_DB, top), redFrom: Infinity }
}

/** `fraction` held to the scale, with the little over the end a real needle has. */
export function deflection(scale: MeterScale, value: number, over = 0): number {
  const f = scale.fraction(value)
  return Number.isFinite(f) ? Math.min(1 + over, Math.max(0, f)) : 0
}

function oneDecimal(v: number): string {
  const text = Math.abs(v).toFixed(1)
  return v < 0 && text !== '0.0' ? `−${text}` : text
}

/** "−12.3", or "−∞" for an input with nothing on it. */
export function formatDb(db: number): string {
  return db <= SILENT_DB ? '−∞' : oneDecimal(db)
}

/** "+4 dBu (1.228 V)" -- what a reference level is, both ways. */
export function describeDbu(dbu: number): string {
  const volts = 10 ** ((dbu - DBU_OVER_DBV) / 20)
  const v = volts >= 1 ? `${volts.toFixed(3)} V` : `${(volts * 1000).toPrecision(3)} mV`
  return `${dbu > 0 ? '+' : dbu < 0 ? '−' : ''}${Math.abs(dbu)} dBu (${v})`
}
