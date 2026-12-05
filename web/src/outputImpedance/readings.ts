import type { ImpedanceTrace } from '../composables/useImpedance'
import { dbOhmsToOhms, formatOhms, seriesEquivalent } from '../impedance/equivalent'

/**
 * Below this a Zout reading is no impedance at all: the wire floors a zero at 1e-9 Ω (−180 dB re 1 Ω,
 * `ImpedanceMath.ToDbOhms`), so a magnitude-only point that read nothing arrives as a nanohm, and a
 * damping factor of eight thousand million is not a figure to print. A microhm is below anything the
 * measurement can resolve.
 */
export const MIN_MEASURABLE_OHMS = 1e-6

/** One reading off a Zout curve: the impedance at (or nearest to) a frequency, and the damping factor it implies. */
export interface ZoutReading {
  freqHz: number
  ohms: number
  /** `nominal / ohms`; null where the impedance is zero (an ideal source). */
  dampingFactor: number | null
  /** The measured phase at that point, degrees — meaningful only when the run was referenced. */
  phaseDeg: number
  /**
   * The point solved below what the measurement resolves: its two gains differed by less than
   * 0.005 dB, so `ohms` is the passes' own scatter and is quoted as "below" the resolution, and the
   * damping factor as "above" the one that implies.
   */
  belowResolution: boolean
}

/**
 * What a run says about its own resolution -- the bound and the points below it, as the server
 * decided them (`OutputImpedanceStatus`). Taken from the list rather than worked out again from the
 * curve: a stored trace is in dB at the store's precision, and a client deciding afresh would
 * disagree with the server exactly at the boundary.
 */
export interface ZoutResolution {
  resolutionOhms: number | null
  unresolvedHz: readonly number[]
}

export const NO_RESOLUTION_MARKS: ZoutResolution = { resolutionOhms: null, unresolvedHz: [] }

/** The figures the readout panel and the report quote for one Zout trace. */
export interface ZoutReadings {
  /** The points nearest 20 Hz, 1 kHz and 20 kHz in log frequency — the three a specification quotes. */
  low: ZoutReading
  at1k: ZoutReading
  high: ZoutReading
  /** The highest impedance on the curve, i.e. the lowest damping factor, and where it is. */
  worst: ZoutReading
  /** Median |Zout| over the curve. */
  medianOhms: number
  /** The median sits below the resolution, so it too is quoted as a bound. */
  medianBelowResolution: boolean
  /** The bound the marked readings are quoted against; null when the run did not record one. */
  resolutionOhms: number | null
  /** The series R + L at the top point, when the run measured a phase (the output coil). */
  topEquivalent: { resistanceOhms: number; inductanceH: number | null } | null
}

/** The index of the point nearest `targetHz` in log frequency — the runner's rule, so both quote the same point. */
export function nearestInLogFrequency(freqHz: number[], targetHz: number): number {
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < freqHz.length; i++) {
    const f = freqHz[i]
    if (!(f > 0)) continue
    const distance = Math.abs(Math.log(f) - Math.log(targetHz))
    if (distance < bestDistance) {
      bestDistance = distance
      best = i
    }
  }
  return best
}

/**
 * Reads the quoted figures off a Zout trace (an impedance trace: magnitudes in dB relative to 1 Ω).
 * Pure: the readout panel and the report call this on the same trace and print the same numbers.
 * Null for a trace with no points.
 */
export function zoutReadings(
  trace: ImpedanceTrace,
  nominalOhms: number,
  referenced: boolean,
  resolution: ZoutResolution = NO_RESOLUTION_MARKS,
): ZoutReadings | null {
  const n = trace.freqHz.length
  if (n === 0 || trace.magnitudeMaxDbOhms.length !== n) return null

  const ohms = trace.magnitudeMaxDbOhms.map(dbOhmsToOhms)
  const below = (i: number) =>
    resolution.unresolvedHz.some((f) => Math.abs(f - trace.freqHz[i]) <= 1e-6 * Math.max(1, Math.abs(f)))
  const reading = (i: number): ZoutReading => ({
    freqHz: trace.freqHz[i],
    ohms: ohms[i],
    dampingFactor: ohms[i] > MIN_MEASURABLE_OHMS ? nominalOhms / ohms[i] : null,
    phaseDeg: trace.phaseDeg[i] ?? 0,
    belowResolution: below(i),
  })

  let worst = 0
  for (let i = 1; i < n; i++) if (ohms[i] > ohms[worst]) worst = i

  const sorted = [...ohms].sort((a, b) => a - b)
  const medianOhms = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2

  const top = n - 1
  const equivalent = referenced ? seriesEquivalent(ohms[top], trace.phaseDeg[top] ?? 0, trace.freqHz[top]) : null

  return {
    low: reading(nearestInLogFrequency(trace.freqHz, 20)),
    at1k: reading(nearestInLogFrequency(trace.freqHz, 1000)),
    high: reading(nearestInLogFrequency(trace.freqHz, 20000)),
    worst: reading(worst),
    medianOhms,
    medianBelowResolution:
      resolution.unresolvedHz.length > 0 && resolution.resolutionOhms !== null && medianOhms < resolution.resolutionOhms,
    resolutionOhms: resolution.resolutionOhms,
    topEquivalent: equivalent ? { resistanceOhms: equivalent.resistanceOhms, inductanceH: equivalent.inductanceH } : null,
  }
}

/**
 * Zout as the readout prints it: the figure, or "< 4.61 mΩ" for a point below the resolution --
 * the curve's own value there is noise, and quoting it would be a figure the measurement cannot
 * make.
 */
export function formatZoutOhms(ohms: number, belowResolution: boolean, resolutionOhms: number | null): string {
  return belowResolution && resolutionOhms !== null ? `< ${formatOhms(resolutionOhms)}` : formatOhms(ohms)
}

/** The damping factor to match: "> 1736" where the impedance is a bound, the figure otherwise. */
export function formatZoutDampingFactor(
  dampingFactor: number | null,
  belowResolution: boolean,
  nominalOhms: number,
  resolutionOhms: number | null,
): string {
  return belowResolution && resolutionOhms !== null && resolutionOhms > 0
    ? `> ${formatDampingFactor(nominalOhms / resolutionOhms)}`
    : formatDampingFactor(dampingFactor)
}

/** The median's damping factor -- none for a zero median -- through the same marks. */
export function formatMedianDampingFactor(readings: ZoutReadings, nominalOhms: number): string {
  return formatZoutDampingFactor(
    readings.medianOhms > MIN_MEASURABLE_OHMS ? nominalOhms / readings.medianOhms : null,
    readings.medianBelowResolution,
    nominalOhms,
    readings.resolutionOhms,
  )
}

/** A stored result's resolution marks, out of its `params_json`; none for a result saved before they existed. */
export function zoutResolutionFromParams(paramsJson: string | null | undefined): ZoutResolution {
  if (!paramsJson) return NO_RESOLUTION_MARKS
  try {
    const params = JSON.parse(paramsJson) as { resolutionOhms?: unknown; unresolvedHz?: unknown }
    return {
      resolutionOhms: typeof params.resolutionOhms === 'number' && params.resolutionOhms > 0 ? params.resolutionOhms : null,
      unresolvedHz: Array.isArray(params.unresolvedHz) ? params.unresolvedHz.filter((f): f is number => typeof f === 'number') : [],
    }
  } catch {
    return NO_RESOLUTION_MARKS
  }
}

/** "286" / "12.4" / "3.95" — a damping factor with the precision its size deserves; a dash for none. */
export function formatDampingFactor(df: number | null): string {
  if (df === null || !Number.isFinite(df)) return '—'
  if (df >= 100) return df.toFixed(0)
  if (df >= 10) return df.toFixed(1)
  return df.toFixed(2)
}
