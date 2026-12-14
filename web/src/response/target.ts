import type { ResponseTrace } from '../composables/useFrequencyResponse'

/**
 * A target curve for the frequency-response screens: what a phono stage, a de-emphasis network or a
 * tape equaliser is *supposed* to do, so the measurement can be read as the deviation from it.
 *
 * <p><b>Display only.</b> Nothing here reaches the server, the stored trace or the CSV: the stored
 * curve stays the true response, so a stored result can be read against any target afterwards with
 * no re-measurement — which is why this is a module of the client and not a setting of a run.</p>
 *
 * <p>Every target is a product of first-order time-constant sections, evaluated analytically, and
 * normalised to 0 dB at 1 kHz, the RIAA convention (and `Tonebench.Dsp.RiaaWeighting`'s, which the
 * test pins this against). The deviation is then also normalised — to the measured curve's own value
 * at `normHz` — because a target says what the *shape* should be, never what level a DUT has.</p>
 *
 * <p>The phase is deliberately left alone. A chirp's phase has its bulk delay removed and a stepped
 * run's is a channel difference; a target phase subtracted from either would be a number that looks
 * like a deviation and is not one. The magnitude is what a RIAA tolerance is quoted on.</p>
 */

export type ResponseTargetName =
  | 'None'
  | 'RiaaPlayback'
  | 'RiaaPlaybackIec'
  | 'RiaaRecord'
  | 'Deemphasis50'
  | 'Deemphasis75'
  | 'Custom'

export type ResponseTargetMode = 'Overlay' | 'Deviation'

export interface ResponseTargetSettings {
  name: ResponseTargetName
  /** Custom only: the first pole, the zero and the second pole, in µs; 0 leaves that section out. */
  customPoleUs: number
  customZeroUs: number
  customPole2Us: number
  /** Turns any target upside down — a de-emphasis into its pre-emphasis, playback into record. */
  invert: boolean
  /** Overlay draws the target over the measurement; Deviation draws the measurement minus it. */
  mode: ResponseTargetMode
  /** Where the measured curve and the target are made to meet. */
  normHz: number
  /** The ± tolerance band, and the frequencies it is judged over. */
  tolDb: number
  tolFromHz: number
  tolToHz: number
  /** The deviation view's own y window — the Gain and Level windows are left as they were. */
  topDb: number
  bottomDb: number
}

export const DEFAULT_RESPONSE_TARGET: Readonly<ResponseTargetSettings> = Object.freeze({
  name: 'None',
  customPoleUs: 3180,
  customZeroUs: 318,
  customPole2Us: 75,
  invert: false,
  mode: 'Deviation',
  normHz: 1000,
  tolDb: 0.5,
  tolFromHz: 20,
  tolToHz: 20000,
  topDb: 2,
  bottomDb: -2,
})

export const RESPONSE_TARGET_NAMES: readonly ResponseTargetName[] = [
  'None',
  'RiaaPlayback',
  'RiaaPlaybackIec',
  'RiaaRecord',
  'Deemphasis50',
  'Deemphasis75',
  'Custom',
]

/** What each target is called on screen and on paper. */
export const RESPONSE_TARGET_LABELS: Record<ResponseTargetName, string> = {
  None: 'None',
  RiaaPlayback: 'RIAA playback',
  RiaaPlaybackIec: 'RIAA playback + IEC',
  RiaaRecord: 'RIAA record (inverse)',
  Deemphasis50: '50 µs de-emphasis',
  Deemphasis75: '75 µs de-emphasis',
  Custom: 'Custom time constants',
}

/** One line each, for the dropdown's title — what the target is, in the terms a datasheet uses. */
export const RESPONSE_TARGET_HINTS: Record<ResponseTargetName, string> = {
  None: 'No target: the chart shows the measured response as it is.',
  RiaaPlayback: 'The RIAA phono playback curve: 3180 µs and 75 µs poles, 318 µs zero. +19.3 dB at 20 Hz, −19.6 dB at 20 kHz.',
  RiaaPlaybackIec:
    'RIAA playback with the IEC 1976 amendment: an extra 7950 µs high-pass (−3 dB at 20 Hz) to keep rumble out. Many preamps follow it; many do not.',
  RiaaRecord: 'The inverse of RIAA playback — what an inverse-RIAA network or a cutting amplifier should do.',
  Deemphasis50: 'FM / CD de-emphasis with a 50 µs time constant (Europe).',
  Deemphasis75: 'FM de-emphasis with a 75 µs time constant (America).',
  Custom: 'Up to two poles and one zero, in µs — a tape equaliser, or any first-order network. 0 leaves a section out.',
}

/** The time-constant sections a target is made of, in seconds. */
interface TargetSections {
  poles: number[]
  zeros: number[]
  /** A first-order high-pass jωT / (1 + jωT): the IEC amendment's 7950 µs. */
  highPass: number[]
  sign: 1 | -1
}

function sectionsOf(settings: Readonly<ResponseTargetSettings>): TargetSections | null {
  const us = 1e-6
  const flip = settings.invert ? -1 : 1
  switch (settings.name) {
    case 'None':
      return null
    case 'RiaaPlayback':
      return { poles: [3180 * us, 75 * us], zeros: [318 * us], highPass: [], sign: flip as 1 | -1 }
    case 'RiaaPlaybackIec':
      return { poles: [3180 * us, 75 * us], zeros: [318 * us], highPass: [7950 * us], sign: flip as 1 | -1 }
    case 'RiaaRecord':
      return { poles: [3180 * us, 75 * us], zeros: [318 * us], highPass: [], sign: (-flip) as 1 | -1 }
    case 'Deemphasis50':
      return { poles: [50 * us], zeros: [], highPass: [], sign: flip as 1 | -1 }
    case 'Deemphasis75':
      return { poles: [75 * us], zeros: [], highPass: [], sign: flip as 1 | -1 }
    case 'Custom': {
      const positive = (v: number) => Number.isFinite(v) && v > 0
      const poles = [settings.customPoleUs, settings.customPole2Us].filter(positive).map((v) => v * us)
      const zeros = [settings.customZeroUs].filter(positive).map((v) => v * us)
      if (poles.length === 0 && zeros.length === 0) return null
      return { poles, zeros, highPass: [], sign: flip as 1 | -1 }
    }
    default: {
      const never: never = settings.name
      throw new Error(`No target curve for ${String(never)}`)
    }
  }
}

function rawGainDb(s: TargetSections, freqHz: number): number {
  const w = 2 * Math.PI * freqHz
  let db = 0
  for (const t of s.zeros) db += 10 * Math.log10(1 + (w * t) ** 2)
  for (const t of s.poles) db -= 10 * Math.log10(1 + (w * t) ** 2)
  for (const t of s.highPass) db += 20 * Math.log10((w * t) / Math.sqrt(1 + (w * t) ** 2))
  return db
}

/** The frequency every target reads 0 dB at. */
export const TARGET_REFERENCE_HZ = 1000

/**
 * The target's gain in dB at `freqHz`, 0 dB at 1 kHz, or null where there is no target. A high-pass
 * target goes to −∞ at DC; the caller only ever evaluates it at a measured frequency, which is above
 * zero.
 */
export function targetGainDb(settings: Readonly<ResponseTargetSettings>, freqHz: number): number | null {
  const s = sectionsOf(settings)
  if (!s || !(freqHz > 0)) return null
  return s.sign * (rawGainDb(s, freqHz) - rawGainDb(s, TARGET_REFERENCE_HZ))
}

/** Whether a target is in force at all — a name, and for Custom at least one section. */
export function targetActive(settings: Readonly<ResponseTargetSettings> | null | undefined): boolean {
  return !!settings && sectionsOf(settings) !== null
}

/** A trace's drawn level at a frequency, interpolated in log f; null outside its measured band. */
function levelAt(trace: ResponseTrace, freqHz: number, column: 'max' | 'min' | 'mid' = 'max'): number | null {
  const f = trace.freqHz
  const v =
    column === 'max'
      ? trace.magnitudeMaxDb
      : column === 'min'
        ? trace.magnitudeMinDb
        : trace.magnitudeMaxDb.map((top, i) => (top + trace.magnitudeMinDb[i]) / 2)
  const n = f.length
  if (n === 0 || !(freqHz >= f[0]) || !(freqHz <= f[n - 1])) return null
  if (n === 1) return v[0]
  let j = 0
  while (j < n - 2 && f[j + 1] < freqHz) j++
  const f0 = f[j]
  const f1 = f[j + 1]
  const t = f1 > f0 ? (Math.log10(freqHz) - Math.log10(f0)) / (Math.log10(f1) - Math.log10(f0)) : 0
  return v[j] + t * (v[j + 1] - v[j])
}

/**
 * The frequency the curve and the target are made to meet at: the setting, clamped into the trace's
 * own measured band. A stepped run from 50 Hz asked to normalise at 20 Hz meets at 50, and the
 * readings say which frequency was used rather than drawing nothing.
 */
export function normalisationHz(trace: ResponseTrace, settings: Readonly<ResponseTargetSettings>): number | null {
  const f = trace.freqHz
  if (f.length === 0) return null
  const wanted = Number.isFinite(settings.normHz) && settings.normHz > 0 ? settings.normHz : TARGET_REFERENCE_HZ
  return Math.min(f[f.length - 1], Math.max(f[0], wanted))
}

/**
 * The offset that puts the target on the measured curve: the curve's level minus the target's, at
 * the normalisation frequency. Null where either cannot be read.
 *
 * <p>The level is the <b>middle</b> of the column there, not its top: a decimated chirp column can
 * span a few bins, and meeting the target at the top of one would read a symmetric ripple as all
 * downwards. On a stepped sweep, and on a chirp at 1 kHz in practice, min and max are the same.</p>
 */
export function targetOffsetDb(trace: ResponseTrace, settings: Readonly<ResponseTargetSettings>): number | null {
  const at = normalisationHz(trace, settings)
  if (at === null) return null
  const level = levelAt(trace, at, 'mid')
  const target = targetGainDb(settings, at)
  if (level === null || target === null || !Number.isFinite(level)) return null
  return level - target
}

/**
 * The measured curve as its deviation from the target: every column, both its min and its max, less
 * the target at that column and less the offset that makes them meet at the normalisation frequency.
 *
 * <p>Returns a new trace with the same columns, phase, coherence and delays, so everything the chart
 * draws off a trace — the min/max band, the markers, the readout — draws the deviation with no change
 * of its own. The bandwidth readings are carried over untouched: they describe the raw curve, and the
 * chart does not draw them on a deviation.</p>
 */
export function deviationTrace(trace: ResponseTrace, settings: Readonly<ResponseTargetSettings>): ResponseTrace {
  const offset = targetOffsetDb(trace, settings)
  if (offset === null) return trace
  const f = trace.freqHz
  const n = f.length
  const min = new Array<number>(n)
  const max = new Array<number>(n)
  for (let i = 0; i < n; i++) {
    const centre = targetGainDb(settings, f[i])
    const top = trace.magnitudeMaxDb[i]
    const bottom = trace.magnitudeMinDb[i]
    if (centre === null) {
      min[i] = Number.NaN
      max[i] = Number.NaN
      continue
    }
    // A point — a stepped tone, or a chirp column one bin wide — is read at its own frequency.
    if (!(top > bottom)) {
      min[i] = bottom - centre - offset
      max[i] = top - centre - offset
      continue
    }
    // A column spanning several bins also spans the target's own slope across it. Subtracting the
    // target at the centre from both ends leaves that slope as a min/max spread the DUT never had:
    // at 7 kHz, RIAA falls ~0.05 dB across one column of a 192 kHz chirp, which drew a comb of
    // vertical lines under the deviation and read as the worst deviation near 20 kHz. So the column's
    // top is read against the target's top across the column and its bottom against its bottom —
    // exact for a curve that follows the target, and never wider than the true spread.
    const loEdge = n > 1 ? (i > 0 ? (f[i - 1] + f[i]) / 2 : f[i] - (f[i + 1] - f[i]) / 2) : f[i]
    const hiEdge = n > 1 ? (i < n - 1 ? (f[i] + f[i + 1]) / 2 : f[i] + (f[i] - f[i - 1]) / 2) : f[i]
    const tLo = targetGainDb(settings, loEdge) ?? centre
    const tHi = targetGainDb(settings, hiEdge) ?? centre
    const a = top - Math.max(tLo, tHi, centre) - offset
    const b = bottom - Math.min(tLo, tHi, centre) - offset
    max[i] = Math.max(a, b)
    min[i] = Math.min(a, b)
  }
  return { ...trace, magnitudeMinDb: min, magnitudeMaxDb: max }
}

/**
 * The target as a curve on the measured one's own level, for the Overlay mode: the target at each
 * grid frequency plus the offset that makes the two meet. Null at a frequency the target cannot be
 * evaluated at.
 */
export function targetCurveOnto(
  anchor: ResponseTrace,
  settings: Readonly<ResponseTargetSettings>,
  gridHz: ArrayLike<number>,
): (number | null)[] {
  const offset = targetOffsetDb(anchor, settings)
  const out = new Array<number | null>(gridHz.length)
  for (let i = 0; i < gridHz.length; i++) {
    const t = offset === null ? null : targetGainDb(settings, gridHz[i])
    out[i] = t === null || offset === null ? null : t + offset
  }
  return out
}

/** One spot reading: the deviation at a named frequency, or null outside the measured band. */
export interface DeviationSpot {
  freqHz: number
  devDb: number | null
}

export interface DeviationReadings {
  /** The band the verdict is judged over: the tolerance band clamped to the measured one. */
  fromHz: number
  toHz: number
  /** Where the curve and the target were made to meet. */
  normHz: number
  /** The largest excursion above the target, and below it, across the band's min/max columns. */
  maxDevDb: number
  maxDevHz: number
  minDevDb: number
  minDevHz: number
  /** The larger of the two in size, signed — the one figure a datasheet quotes. */
  worstDb: number
  worstHz: number
  /** Within ± tolerance everywhere in the band. */
  pass: boolean
  spots: DeviationSpot[]
}

/** The frequencies a RIAA datasheet quotes its deviation at. */
export const DEVIATION_SPOT_HZ: readonly number[] = [20, 50, 100, 10000, 20000]

/**
 * The deviation of one curve from the target, over the tolerance band — the one place the figures are
 * computed, read by the chart's chips, the Measurements tab and the report so they cannot disagree.
 * Null when there is no target, no curve, or no measured column inside the band.
 *
 * <p>Read off both the min and the max of each column: a decimated column spans several bins, and a
 * ripple inside it is a deviation the drawn line alone would hide.</p>
 */
export function deviationReadings(
  trace: ResponseTrace | null,
  settings: Readonly<ResponseTargetSettings> | null | undefined,
): DeviationReadings | null {
  if (!trace || !settings || !targetActive(settings)) return null
  const normHz = normalisationHz(trace, settings)
  if (normHz === null) return null
  const deviated = deviationTrace(trace, settings)
  if (deviated === trace) return null

  const lo = Math.min(settings.tolFromHz, settings.tolToHz)
  const hi = Math.max(settings.tolFromHz, settings.tolToHz)
  let maxDevDb = -Infinity
  let maxDevHz = 0
  let minDevDb = Infinity
  let minDevHz = 0
  let fromHz = Infinity
  let toHz = -Infinity
  const consider = (f: number, top: number | null, bottom: number | null) => {
    if (top === null || bottom === null || !Number.isFinite(top) || !Number.isFinite(bottom)) return
    fromHz = Math.min(fromHz, f)
    toHz = Math.max(toHz, f)
    if (top > maxDevDb) {
      maxDevDb = top
      maxDevHz = f
    }
    if (bottom < minDevDb) {
      minDevDb = bottom
      minDevHz = f
    }
  }
  for (let i = 0; i < deviated.freqHz.length; i++) {
    const f = deviated.freqHz[i]
    if (f < lo || f > hi) continue
    consider(f, deviated.magnitudeMaxDb[i], deviated.magnitudeMinDb[i])
  }
  // The band's own edges, read between the two columns either side of each: a stepped sweep at six
  // points an octave puts its last point inside 20 kHz well below it, and a verdict "over 20 Hz to
  // 20 kHz" that stopped at 17.4 kHz would not be one. Nothing outside the measured band is read.
  for (const edge of [lo, hi]) consider(edge, levelAt(deviated, edge, 'max'), levelAt(deviated, edge, 'min'))
  if (!Number.isFinite(maxDevDb) || !Number.isFinite(minDevDb)) return null

  const worstAbove = Math.abs(maxDevDb) >= Math.abs(minDevDb)
  const tol = Math.abs(settings.tolDb)
  return {
    fromHz,
    toHz,
    normHz,
    maxDevDb,
    maxDevHz,
    minDevDb,
    minDevHz,
    worstDb: worstAbove ? maxDevDb : minDevDb,
    worstHz: worstAbove ? maxDevHz : minDevHz,
    pass: maxDevDb <= tol && minDevDb >= -tol,
    spots: DEVIATION_SPOT_HZ.map((freqHz) => ({ freqHz, devDb: levelAt(deviated, freqHz) })),
  }
}

/**
 * How well the two inputs track each other once both are read against the target: the largest
 * difference between their deviations across the tolerance band, signed left minus right. Null
 * unless both curves are present and share columns in the band. For a stereo phono stage this is
 * the channel matching a datasheet quotes beside its RIAA accuracy.
 */
export function channelMatchDb(
  left: ResponseTrace | null,
  right: ResponseTrace | null,
  settings: Readonly<ResponseTargetSettings> | null | undefined,
): { db: number; freqHz: number } | null {
  if (!left || !right || !settings || !targetActive(settings)) return null
  const l = deviationTrace(left, settings)
  const r = deviationTrace(right, settings)
  if (l === left || r === right) return null
  const lo = Math.min(settings.tolFromHz, settings.tolToHz)
  const hi = Math.max(settings.tolFromHz, settings.tolToHz)
  let best: { db: number; freqHz: number } | null = null
  for (let i = 0; i < l.freqHz.length; i++) {
    const f = l.freqHz[i]
    if (f < lo || f > hi) continue
    const other = levelAt(r, f)
    const own = l.magnitudeMaxDb[i]
    if (other === null || !Number.isFinite(own)) continue
    const diff = own - other
    if (!best || Math.abs(diff) > Math.abs(best.db)) best = { db: diff, freqHz: f }
  }
  return best
}

function finiteOr(value: unknown, fallback: number, accept: (v: number) => boolean = () => true): number {
  return typeof value === 'number' && Number.isFinite(value) && accept(value) ? value : fallback
}

/**
 * The target settings a measurement type's stored `chartTarget` restores, field by field over the
 * defaults — never over the previous measurement's, which is the rule every display restore here
 * follows. Anything that is not an object restores the defaults.
 */
export function targetSettingsFromStored(stored: unknown): ResponseTargetSettings {
  const out: ResponseTargetSettings = { ...DEFAULT_RESPONSE_TARGET }
  if (!stored || typeof stored !== 'object') return out
  const s = stored as Record<string, unknown>
  if (typeof s.name === 'string' && (RESPONSE_TARGET_NAMES as readonly string[]).includes(s.name))
    out.name = s.name as ResponseTargetName
  out.customPoleUs = finiteOr(s.customPoleUs, out.customPoleUs, (v) => v >= 0)
  out.customZeroUs = finiteOr(s.customZeroUs, out.customZeroUs, (v) => v >= 0)
  out.customPole2Us = finiteOr(s.customPole2Us, out.customPole2Us, (v) => v >= 0)
  if (typeof s.invert === 'boolean') out.invert = s.invert
  if (s.mode === 'Overlay' || s.mode === 'Deviation') out.mode = s.mode
  out.normHz = finiteOr(s.normHz, out.normHz, (v) => v > 0)
  out.tolDb = finiteOr(s.tolDb, out.tolDb, (v) => v > 0)
  out.tolFromHz = finiteOr(s.tolFromHz, out.tolFromHz, (v) => v > 0)
  out.tolToHz = finiteOr(s.tolToHz, out.tolToHz, (v) => v > 0)
  out.topDb = finiteOr(s.topDb, out.topDb)
  out.bottomDb = finiteOr(s.bottomDb, out.bottomDb)
  if (out.topDb <= out.bottomDb) {
    out.topDb = DEFAULT_RESPONSE_TARGET.topDb
    out.bottomDb = DEFAULT_RESPONSE_TARGET.bottomDb
  }
  return out
}

/** A short name for the target in force, with the inversion spelled out — for chips and captions. */
export function targetLabel(settings: Readonly<ResponseTargetSettings>): string {
  const base =
    settings.name === 'Custom'
      ? `Custom (${[settings.customPoleUs, settings.customZeroUs, settings.customPole2Us]
          .map((v) => (v > 0 ? `${v}` : '–'))
          .join(' / ')} µs)`
      : RESPONSE_TARGET_LABELS[settings.name]
  return settings.invert ? `${base}, inverted` : base
}

/** A deviation in dB as the tables print it: signed, two decimals, never "−0.00". */
export function formatDeviationDb(db: number | null): string {
  if (db === null || !Number.isFinite(db)) return '—'
  const rounded = Math.round(db * 100) / 100
  if (rounded === 0) return '0.00 dB'
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(2)} dB`
}

function formatTargetHz(hz: number): string {
  if (hz >= 1000) return `${Number((hz / 1000).toPrecision(4))} kHz`
  return `${Number(hz.toPrecision(4))} Hz`
}

/**
 * The deviation readings as label / value rows — the one wording the Measurements tab and the PDF
 * report print, so the two cannot quote the same figure differently. Empty when there is no target
 * or nothing to read.
 */
export function targetReadingRows(
  readings: DeviationReadings | null,
  settings: Readonly<ResponseTargetSettings> | null | undefined,
  channelMatch: { db: number; freqHz: number } | null = null,
): { label: string; value: string }[] {
  if (!readings || !settings || !targetActive(settings)) return []
  const tol = Math.abs(settings.tolDb)
  const rows = [
    { label: 'Target', value: targetLabel(settings) },
    { label: 'Normalised at', value: formatTargetHz(readings.normHz) },
    { label: 'Judged over', value: `${formatTargetHz(readings.fromHz)} – ${formatTargetHz(readings.toHz)}` },
    { label: 'Verdict', value: `${readings.pass ? 'Pass' : 'Fail'} (±${tol.toFixed(2)} dB)` },
    { label: 'Worst deviation', value: `${formatDeviationDb(readings.worstDb)} at ${formatTargetHz(readings.worstHz)}` },
    { label: 'Most above', value: `${formatDeviationDb(readings.maxDevDb)} at ${formatTargetHz(readings.maxDevHz)}` },
    { label: 'Most below', value: `${formatDeviationDb(readings.minDevDb)} at ${formatTargetHz(readings.minDevHz)}` },
  ]
  for (const spot of readings.spots) {
    if (spot.devDb !== null) rows.push({ label: `At ${formatTargetHz(spot.freqHz)}`, value: formatDeviationDb(spot.devDb) })
  }
  if (channelMatch) {
    rows.push({
      label: 'Left − right',
      value: `${formatDeviationDb(channelMatch.db)} at ${formatTargetHz(channelMatch.freqHz)}`,
    })
  }
  return rows
}
