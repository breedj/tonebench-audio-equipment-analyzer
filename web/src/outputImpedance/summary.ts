import { formatOhms } from '../impedance/equivalent'
import {
  MIN_MEASURABLE_OHMS,
  formatDampingFactor,
  formatMedianDampingFactor,
  formatZoutDampingFactor,
  formatZoutOhms,
  type ZoutReading,
  type ZoutReadings,
} from './readings'

/**
 * The arithmetic behind the output-impedance Measurements tab (design of 2026-12-16): whether the
 * result is a reading or a limit, the two large cards (Zout, damping factor), the log scale that
 * shows where the true value lies, and the loads-and-limit card that says how it was measured and
 * how to push the limit lower. The figures are `readings.ts`' -- the report reads them too.
 *
 * <p>This measurement is a difference of two nearly equal gains: below a step of
 * <b>0.005 dB</b> the solve is reading the two passes' own scatter, so a point under it is a
 * <em>limit</em> -- "Zout &lt; 4.61 mΩ", "DF &gt; 1736" -- and when every point is under it the
 * tab says so first and collapses the identical rows into one line.</p>
 */

/** The smallest gain difference between the passes the run claims to resolve; OutputImpedanceMath.ResolutionDb, mirrored. */
export const RESOLUTION_STEP_DB = 0.005

/**
 * The Zout a gain difference of exactly `stepDb` solves to for two loads -- the server's own
 * `ResolutionOhms`, mirrored so the card can show the working. The ratio moves the way a real
 * source moves it: up into a lighter second load or an open one, down into a heavier.
 */
export function limitOhms(firstLoadOhms: number, secondLoadOhms: number | null, stepDb = RESOLUTION_STEP_DB): number {
  const step = 10 ** (stepDb / 20)
  const q = secondLoadOhms != null && secondLoadOhms < firstLoadOhms ? 1 / step : step
  if (secondLoadOhms == null) return Math.abs(firstLoadOhms * (q - 1)) // an open second pass: Z = R1 (q − 1)
  return Math.abs((firstLoadOhms * secondLoadOhms * (q - 1)) / (secondLoadOhms - firstLoadOhms * q))
}

/**
 * A limit to three figures -- "4.61 mΩ", as the design and the manual quote it. The chips and the
 * report keep `formatOhms`' one decimal; a limit is a computed bound and its third figure is the
 * one that tells 4.61 from 4.6.
 */
export function formatLimitOhms(ohms: number): string {
  if (ohms < 1e-3) return `${(ohms * 1e6).toPrecision(3)} µΩ`
  if (ohms < 1) return `${(ohms * 1e3).toPrecision(3)} mΩ`
  return `${ohms.toPrecision(3)} Ω`
}

/** The run's warning without the "every point is a limit" sentence the banner now says; null when that was all of it. */
export function warningWithoutLimitNote(warning: string | null): string | null {
  if (!warning) return null
  const rest = warning.replace(/At every point the two passes['’] gains differed by[^]*?rather than the figure drawn\.\s*/i, '').trim()
  return rest.length > 0 ? rest : null
}

export type ZoutState = 'limit' | 'measured' | 'ideal'

export interface ZoutFigure {
  /** "<" where the figure is a limit, else null. */
  bound: '<' | '>' | null
  value: string
  unit: string
}

function split(text: string): { value: string; unit: string } {
  const i = text.lastIndexOf(' ')
  return i < 0 ? { value: text, unit: '' } : { value: text.slice(0, i), unit: text.slice(i + 1) }
}

function boundOf(text: string): { bound: '<' | '>' | null; rest: string } {
  const m = /^([<>])\s*(.*)$/.exec(text)
  return m ? { bound: m[1] as '<' | '>', rest: m[2] } : { bound: null, rest: text }
}

/** A "< 4.61 mΩ" / "> 1736" string as bound, value and unit. */
export function zoutFigure(text: string): ZoutFigure {
  const { bound, rest } = boundOf(text)
  const { value, unit } = split(rest)
  return { bound, value, unit }
}

export interface ZoutSummary {
  state: ZoutState
  /** The banner's title and sentence. */
  title: string
  text: string
  /** The two big cards, at 1 kHz. */
  zout: ZoutFigure
  df: ZoutFigure
  /** "magnitude; assumes Zout in phase with the load" / "complex; right channel is the reference". */
  zoutNote: string
  /** "re 8 Ω (8 Ω ÷ 4.61 mΩ)". */
  dfNote: string
}

/** The quoted readings, in the order a specification lists them. */
export function spotList(readings: ZoutReadings): { key: string; label: string; reading: ZoutReading }[] {
  return [
    { key: 'low', label: hz(readings.low.freqHz), reading: readings.low },
    { key: 'at1k', label: hz(readings.at1k.freqHz), reading: readings.at1k },
    { key: 'high', label: hz(readings.high.freqHz), reading: readings.high },
  ]
}

export function hz(f: number): string {
  return f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)} kHz` : `${f.toFixed(f < 100 ? 1 : 0)} Hz`
}

/** Whether every quoted reading is below the run's resolution -- the case the tab collapses to one line. */
export function allBelowResolution(readings: ZoutReadings): boolean {
  return (
    readings.low.belowResolution &&
    readings.at1k.belowResolution &&
    readings.high.belowResolution &&
    readings.worst.belowResolution &&
    readings.medianBelowResolution &&
    readings.resolutionOhms !== null
  )
}

/** The labels of the readings that share the limit: "19.0 Hz", "902 Hz", "20.0 kHz", "worst", "median". */
export function sameLimitChips(readings: ZoutReadings): string[] {
  return [hz(readings.low.freqHz), hz(readings.at1k.freqHz), hz(readings.high.freqHz), 'worst', 'median']
}

export function zoutSummary(
  readings: ZoutReadings,
  nominalOhms: number,
  referenced: boolean,
  loads: { firstOhms: number; secondOhms: number | null },
): ZoutSummary {
  const resolution = readings.resolutionOhms
  const at = readings.at1k
  const ohmsText = formatZoutOhms(at.ohms, at.belowResolution, resolution)
  const dfText = formatZoutDampingFactor(at.dampingFactor, at.belowResolution, nominalOhms, resolution)
  const secondWord = loads.secondOhms == null ? 'open' : formatOhms(loads.secondOhms).replace(/\.0+\s/, ' ')
  const firstWord = formatOhms(loads.firstOhms).replace(/\.0+\s/, ' ')
  const state: ZoutState = readings.worst.ohms <= MIN_MEASURABLE_OHMS ? 'ideal' : allBelowResolution(readings) ? 'limit' : 'measured'
  const dfNote =
    at.belowResolution && resolution !== null
      ? `re ${formatOhms(nominalOhms).replace(/\.0+\s/, ' ')} (${formatOhms(nominalOhms).replace(/\.0+\s/, ' ')} ÷ ${formatLimitOhms(resolution)})`
      : `re ${formatOhms(nominalOhms).replace(/\.0+\s/, ' ')}`
  const note = referenced ? 'complex; right channel is the reference' : 'magnitude; assumes Zout in phase with the load'
  if (state === 'limit') {
    return {
      state,
      title: 'Too low to measure — below this setup’s resolution',
      text: `At every point the ${firstWord} and ${secondWord} passes differed by less than ${RESOLUTION_STEP_DB} dB, the smallest step this run resolves. The results are limits, not readings.`,
      zout: resolution !== null ? { bound: '<', ...split(formatLimitOhms(resolution)) } : zoutFigure(ohmsText),
      df: zoutFigure(dfText),
      zoutNote: note,
      dfNote,
    }
  }
  if (state === 'ideal') {
    return {
      state,
      title: 'No output impedance at all',
      text: 'Every point read no output impedance — an ideal source, so there is no curve to draw.',
      zout: zoutFigure(ohmsText),
      df: zoutFigure(dfText),
      zoutNote: note,
      dfNote,
    }
  }
  return {
    state,
    title: `Output impedance ${ohmsText.replace(/^([<>])\s*/, '$1 ')} at ${hz(at.freqHz)} — damping factor ${dfText.replace(/^([<>])\s*/, '$1 ')}`,
    text: `Worst ${formatZoutOhms(readings.worst.ohms, readings.worst.belowResolution, resolution)} at ${hz(readings.worst.freqHz)}, median ${formatZoutOhms(readings.medianOhms, readings.medianBelowResolution, resolution)} (damping factor ${formatMedianDampingFactor(readings, nominalOhms)}).`,
    zout: zoutFigure(ohmsText),
    df: zoutFigure(dfText),
    zoutNote: note,
    dfNote,
  }
}

// ---- the log scale ---------------------------------------------------------------------------

export interface OhmsAxisBox {
  left: number
  right: number
}

export interface OhmsAxis {
  fromOhms: number
  toOhms: number
  ticks: { ohms: number; label: string; df: string }[]
}

const OHM_LABELS: Record<number, string> = { [-3]: '1 mΩ', [-2]: '10 mΩ', [-1]: '100 mΩ', 0: '1 Ω', 1: '10 Ω', 2: '100 Ω' }

/** Decade ticks from 1 mΩ to 10 Ω, widened to take in every value that has to be drawn, each with the damping factor it stands for. */
export function ohmsAxis(valuesOhms: readonly number[], nominalOhms: number): OhmsAxis {
  const finite = valuesOhms.filter((v) => Number.isFinite(v) && v > 0)
  const lo = Math.min(-3, ...finite.map((v) => Math.floor(Math.log10(v))))
  const hi = Math.max(1, ...finite.map((v) => Math.ceil(Math.log10(v))))
  const ticks: OhmsAxis['ticks'] = []
  for (let d = lo; d <= hi; d++) {
    const ohms = 10 ** d
    ticks.push({ ohms, label: OHM_LABELS[d] ?? `${ohms} Ω`, df: `DF ${formatTickDf(nominalOhms / ohms)}` })
  }
  return { fromOhms: 10 ** lo, toOhms: 10 ** hi, ticks }
}

function formatTickDf(df: number): string {
  return df >= 10 ? df.toFixed(0) : String(+df.toFixed(1))
}

export function axisX(axis: Pick<OhmsAxis, 'fromOhms' | 'toOhms'>, box: OhmsAxisBox, ohms: number): number {
  const lo = Math.log10(axis.fromOhms)
  const t = (Math.log10(Math.min(axis.toOhms, Math.max(axis.fromOhms, ohms))) - lo) / (Math.log10(axis.toOhms) - lo)
  return box.left + t * (box.right - box.left)
}

// ---- how it was measured ---------------------------------------------------------------------

/** "identical in both passes", or how far apart they are -- the whole measurement being this difference. */
export function gainsNote(first: number | null, second: number | null): string {
  if (first == null || second == null) return ''
  const diff = Math.abs(first - second)
  return diff < 0.0005 ? 'identical in both passes' : `differ by ${diff.toFixed(3)} dB`
}

export interface LimitWorking {
  formula: string
  limit: string
  /** "To push it lower: more contrast between the loads (8 Ω vs 2 Ω gives ≈ 1.5 mΩ) or more averaging to resolve a smaller gain step." */
  advice: string | null
}

const rmilli = (ohms: number) => (ohms < 1 ? `${(ohms * 1000).toPrecision(3)} mΩ` : `${ohms.toPrecision(3)} Ω`)

/** The formula behind a limit, for the loads the run used; null where there is no limit to explain. */
export function limitWorking(loads: { firstOhms: number; secondOhms: number | null }, resolutionOhms: number | null): LimitWorking | null {
  if (resolutionOhms == null || !(resolutionOhms > 0)) return null
  const heavier = loads.secondOhms != null && loads.secondOhms < loads.firstOhms
  const exp = `${heavier ? '−' : ''}${RESOLUTION_STEP_DB}/20`
  const formula =
    loads.secondOhms == null
      ? `Z = R₁(q − 1), q = 10^(${exp})`
      : `Z = R₁R₂(q − 1) / (R₂ − R₁·q), q = 10^(${exp})`
  const better = loads.secondOhms != null ? loads.firstOhms / 4 : null
  const betterLimit = better != null && Math.abs(better - (loads.secondOhms ?? 0)) > 1e-9 && better < loads.firstOhms ? limitOhms(loads.firstOhms, better) : null
  const first = formatOhms(loads.firstOhms).replace(/\.0+\s/, ' ')
  const advice =
    betterLimit != null && betterLimit < resolutionOhms
      ? `To push it lower: more contrast between the loads (${first} vs ${formatOhms(better!).replace(/\.0+\s/, ' ')} gives ≈ ${rmilli(betterLimit)}) or more averaging to resolve a smaller gain step.`
      : 'To push it lower: more averaging, to resolve a smaller gain step.'
  return { formula, limit: formatLimitOhms(resolutionOhms), advice }
}

export { formatDampingFactor }
