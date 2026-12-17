import type { ThdMethodName, ThdSweepPoint } from '../api/client'
import { isSuspect } from './suspect'
import { sweepTraceValue } from './points'
import { dbvToVolt, formatSweepX } from './xAxis'

/**
 * The maximum output of a THD-vs-amplitude sweep: where its distortion first rises through a
 * threshold, interpolated between the two points either side -- "14.2 W at 1 % THD+N", the figure an
 * amplifier is rated by and the one Audio Precision's Maximum Output measurement searches for.
 *
 * <p><b>Read off the points the sweep already took, never measured again.</b> So it is a judgement
 * applied to a stored run as much as to a live one: changing the threshold re-reads every run on the
 * chart, a stored one included, with no round trip -- the same arrangement as potentiometer tracking's
 * tolerance. The price is resolution: the figure is only as good as the ladder around the crossing,
 * which is why the two bracketing points are kept on the result and why the interpolation is in the
 * space a distortion curve is straight in.</p>
 *
 * <p><b>Log distortion against the generator level in dB.</b> Below clipping a harmonic grows as a
 * power of the drive, i.e. a straight line on log-log axes, and that is the space where a straight
 * segment between two points is closest to the curve. The output level is then taken at the same
 * fraction of the way between the two points in dBV -- so the power is interpolated as a ratio too --
 * rather than solved from a gain, which near the clip is exactly the quantity that is changing.</p>
 *
 * <p><b>The crossing is searched for from the cleanest point upward.</b> THD+N at the bottom of a
 * level sweep is the noise floor divided by a small signal, so it starts high and falls before the
 * distortion turns it up again: a 1 mV point routinely reads tens of percent. The first rise through
 * the threshold *after the minimum* is the one that means clipping; one before it means noise. Three
 * outcomes, never a guess: crossed (interpolated), not reached (the highest point is a lower bound,
 * and says so with a ≥), and never below (the run never got clean enough for the threshold to mean
 * anything).</p>
 */

/** Which figure the threshold is read against. THD+N is what most amplifier datasheets quote; THD leaves the noise out. */
export type MaxOutputCriterion = 'thdn' | 'thd'

export interface MaxOutputSpec {
  criterion: MaxOutputCriterion
  /** The distortion the maximum output is quoted at, in percent. */
  percent: number
}

/** What a measurement shows before anything is stored: 1 % THD+N, the commonest rating. */
export const DEFAULT_MAX_OUTPUT_SPEC: Readonly<MaxOutputSpec> = Object.freeze({ criterion: 'thdn', percent: 1 })

/** The threshold box's bounds: below 0.001 % is the analyzer's own residual, above 100 % is not a distortion figure. */
export const MAX_OUTPUT_PERCENT_MIN = 0.001
export const MAX_OUTPUT_PERCENT_MAX = 100

/** One end of the crossing's bracket, or the point a bound is quoted at. */
export interface MaxOutputLevel {
  /** The generator level, dBV -- the swept variable, and the input sensitivity for this output. */
  generatorDbv: number
  /** The fundamental measured at the DUT's output, dBV. */
  outputDbv: number
  /** That voltage into the run's own load. */
  powerWatt: number
  /** Output over generator, dB. */
  gainDb: number
}

export type MaxOutputResult =
  | ({
      state: 'reached'
      /** True when either bracketing point was flagged as untrustworthy (sweep/suspect.ts). */
      suspect: boolean
    } & MaxOutputLevel)
  | ({
      state: 'notReached'
      /** The largest the criterion read anywhere above the cleanest point, in percent. */
      highestPercent: number
    } & MaxOutputLevel)
  | {
      state: 'neverBelow'
      /** The cleanest the criterion read, in percent -- still above the threshold. */
      lowestPercent: number
    }

/** A point with everything the search reads, and the value it reads. */
interface Usable {
  point: ThdSweepPoint
  percent: number
}

/**
 * The maximum output of one channel of one run, or null when the channel has nothing to read -- no
 * points, or none carrying the criterion (an IMD point has no THD+N).
 */
export function findMaxOutput(
  points: readonly ThdSweepPoint[],
  channel: number,
  spec: MaxOutputSpec,
  method: ThdMethodName,
): MaxOutputResult | null {
  if (!(spec.percent > 0)) return null

  const usable: Usable[] = points
    .filter((p) => p.channel === channel && Number.isFinite(p.generatorDbv) && Number.isFinite(p.fundamentalDbv))
    .map((point) => ({ point, percent: sweepTraceValue(point, spec.criterion, method) }))
    .filter((u) => Number.isFinite(u.percent) && u.percent > 0)
    // In the order the sweep drove them, which is what "rising through" is measured along. The
    // output level is not monotonic past the clip -- a compressing DUT can deliver less at more drive.
    .sort((a, b) => a.point.generatorDbv - b.point.generatorDbv)
  if (usable.length === 0) return null

  let minIdx = 0
  for (let i = 1; i < usable.length; i++) if (usable[i].percent < usable[minIdx].percent) minIdx = i
  if (usable[minIdx].percent > spec.percent) return { state: 'neverBelow', lowestPercent: usable[minIdx].percent }

  for (let i = minIdx + 1; i < usable.length; i++) {
    if (usable[i].percent <= spec.percent) continue
    const below = usable[i - 1]
    const above = usable[i]
    const t = (Math.log(spec.percent) - Math.log(below.percent)) / (Math.log(above.percent) - Math.log(below.percent))
    return {
      state: 'reached',
      suspect: isSuspect(below.point) || isSuspect(above.point),
      ...interpolateLevel(below.point, above.point, Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0),
    }
  }

  // Clean to the top of the run: the highest point the run reached is all that can be said.
  let highestPercent = 0
  for (let i = minIdx; i < usable.length; i++) highestPercent = Math.max(highestPercent, usable[i].percent)
  return { state: 'notReached', highestPercent, ...levelOf(usable[usable.length - 1].point) }
}

function levelOf(point: ThdSweepPoint): MaxOutputLevel {
  return { generatorDbv: point.generatorDbv, outputDbv: point.fundamentalDbv, powerWatt: point.powerWatt, gainDb: point.gainDb }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** The level a fraction `t` of the way from `a` to `b`, every figure in its own decibel space. */
function interpolateLevel(a: ThdSweepPoint, b: ThdSweepPoint, t: number): MaxOutputLevel {
  const outputDbv = lerp(a.fundamentalDbv, b.fundamentalDbv, t)
  // Power goes as the square of the voltage into a fixed load, so it is the voltage's own fraction
  // carried over in dB -- exactly what interpolating log power would give, without needing the load.
  const powerWatt = a.powerWatt > 0 ? a.powerWatt * Math.pow(10, (outputDbv - a.fundamentalDbv) / 10) : Number.NaN
  return {
    generatorDbv: lerp(a.generatorDbv, b.generatorDbv, t),
    outputDbv,
    powerWatt,
    gainDb: Number.isFinite(a.gainDb) && Number.isFinite(b.gainDb) ? lerp(a.gainDb, b.gainDb, t) : Number.NaN,
  }
}

/** "1 % THD+N" -- what the figure is quoted at, as a datasheet writes it. */
export function maxOutputCriterionLabel(spec: MaxOutputSpec): string {
  return `${formatPercent(spec.percent)} % ${spec.criterion === 'thdn' ? 'THD+N' : 'THD'}`
}

/** 1, 0.5, 0.05 -- a threshold as it was typed, without trailing zeros. */
function formatPercent(percent: number): string {
  return String(Number(percent.toPrecision(3)))
}

/** The headline figure: the power, a ≥ in front when the run never reached the threshold, a dash when it never got below it. */
export function formatMaxOutputPower(result: MaxOutputResult | null): string {
  if (!result || result.state === 'neverBelow') return '—'
  const power = formatSweepX(result.powerWatt, 'outputWatt')
  if (power === '—') return '—'
  return result.state === 'notReached' ? `≥ ${power}` : power
}

/** The output voltage the figure is at, "10.7 V", with the same ≥ as the power. */
export function formatMaxOutputVolt(result: MaxOutputResult | null): string {
  if (!result || result.state === 'neverBelow') return '—'
  const volt = formatSweepX(dbvToVolt(result.outputDbv), 'outputVolt')
  if (volt === '—') return '—'
  return result.state === 'notReached' ? `≥ ${volt}` : volt
}

/** The generator level that produced it -- the input sensitivity for full output. */
export function formatMaxOutputInput(result: MaxOutputResult | null): string {
  if (!result || result.state === 'neverBelow') return '—'
  const volt = formatSweepX(dbvToVolt(result.generatorDbv), 'inputVolt')
  if (volt === '—') return '—'
  return result.state === 'notReached' ? `≥ ${volt}` : volt
}

/**
 * One sentence on what a result is, for a tooltip, a report row or the readings table's note: the
 * reached case is the figure itself, the other two say why there is no figure.
 */
export function maxOutputSentence(result: MaxOutputResult | null, spec: MaxOutputSpec): string {
  const at = maxOutputCriterionLabel(spec)
  if (!result) return `No points to read the maximum output at ${at} from.`
  switch (result.state) {
    case 'reached':
      return result.suspect
        ? `Interpolated between the two points either side of ${at}, one of which was flagged as not fully trustworthy.`
        : `Interpolated between the two points either side of ${at}.`
    case 'notReached':
      return `The sweep stayed below ${at} to its last point (highest ${formatPercent(result.highestPercent)} %), so this is a lower bound: sweep further to find where it crosses.`
    case 'neverBelow':
      return `The sweep never got below ${at} (cleanest ${formatPercent(result.lowestPercent)} %), so there is no level at which the output meets it.`
  }
}

/**
 * The stored threshold off a measurement's `params_json` fields, over `base` field by field -- a type
 * saved before the setting existed opens on the default rather than on the previous measurement's.
 */
export function maxOutputSpecFromStored(
  stored: { chartMaxOutputCriterion?: unknown; chartMaxOutputPercent?: unknown },
  base: MaxOutputSpec = DEFAULT_MAX_OUTPUT_SPEC,
): MaxOutputSpec {
  const criterion = stored.chartMaxOutputCriterion === 'thd' || stored.chartMaxOutputCriterion === 'thdn' ? stored.chartMaxOutputCriterion : base.criterion
  const percent =
    typeof stored.chartMaxOutputPercent === 'number' &&
    stored.chartMaxOutputPercent >= MAX_OUTPUT_PERCENT_MIN &&
    stored.chartMaxOutputPercent <= MAX_OUTPUT_PERCENT_MAX
      ? stored.chartMaxOutputPercent
      : base.percent
  return { criterion, percent }
}
