/**
 * What a distortion sweep spends outside its points, for the panels' duration estimate.
 *
 * The per-point arithmetic is `estimateDurationSeconds` in points.ts. A run also measures the
 * analyzer's noise floor once for every input range it uses (`RangeNoiseFloors` server-side), each a
 * generator-off capture at the ceiling FFT size with the run's own averages; and an output-referred
 * run first searches for the generator level that reaches its target, and the input range that
 * holds it. Counted only as points, an output-referred level sweep over five ranges read about
 * fifteen seconds short.
 *
 * A prediction, made before the run: the input ranges are the ones the levels would need on a DUT
 * whose output is the level asked for -- exact for an output-referred run, a guess for one set at
 * the generator. The status bar's "about 2 min left" is the measured figure once points arrive.
 */

/** The input-range ladder where the analyzer has not reported one: the QA403's, which the simulator shares. */
export const DEFAULT_INPUT_RANGES_DBV = [0, 6, 12, 18, 24, 30, 36, 42]

/** `InputRangeSelector`'s headroom: the rung chosen is the first at or above the peak plus this. */
export const INPUT_RANGE_HEADROOM_DB = 5

/** The noise floor's record: the ceiling FFT size, whose record time is the same at every rate -- `NoiseFloorFftSize`. */
export const NOISE_FLOOR_RECORD_SECONDS = 131072 / 192000

/**
 * Captures an output-referred run spends finding its level and range before the first point: the
 * level probe's few passes and the range probe after them. Rough on purpose, like the figure it
 * replaces; zero at the generator, where nothing is searched for.
 */
export const LEVEL_SEARCH_CAPTURES = 4

/** The rung `InputRangeSelector` picks for a sine at `levelDbv`: the first at or above the level plus the headroom, else the top. */
export function inputRangeFor(levelDbv: number, rangesDbv: readonly number[] = DEFAULT_INPUT_RANGES_DBV): number {
  const ladder = [...rangesDbv].sort((a, b) => a - b)
  if (ladder.length === 0) return 0
  return ladder.find((r) => r >= levelDbv + INPUT_RANGE_HEADROOM_DB) ?? ladder[ladder.length - 1]
}

/** How many input ranges a run over these output levels uses -- one noise floor each. At least one. */
export function predictedInputRanges(levelsDbv: readonly number[], rangesDbv: readonly number[] = DEFAULT_INPUT_RANGES_DBV): number {
  const rungs = new Set(levelsDbv.filter((l) => Number.isFinite(l)).map((l) => inputRangeFor(l, rangesDbv)))
  return Math.max(1, rungs.size)
}

export interface SweepOverheadInput {
  /** Whether the run measures a noise floor at all -- `measureNoiseFloor`. */
  measureNoiseFloor: boolean
  /** Input ranges the run uses, one noise floor each -- `predictedInputRanges`. */
  noiseFloorRanges: number
  /** Whether the level is searched for -- an output-referred run. */
  outputReferred: boolean
  /** One level-search capture's record, in seconds: the probe runs at the sweep's own analysis. */
  probeRecordSeconds: number
  averageCount: number
  hopFraction: number
  /** Discarded at the front of every capture: the stimulus latency plus the capture delay. */
  settleSeconds: number
}

/** Seconds a run spends outside its points: the noise floors and the level search. */
export function sweepOverheadSeconds(o: SweepOverheadInput): number {
  const averaged = (recordSeconds: number) =>
    o.settleSeconds + recordSeconds * (1 + (Math.max(1, o.averageCount) - 1) * o.hopFraction)
  const floors = o.measureNoiseFloor ? Math.max(1, o.noiseFloorRanges) * averaged(NOISE_FLOOR_RECORD_SECONDS) : 0
  const search = o.outputReferred ? LEVEL_SEARCH_CAPTURES * (o.settleSeconds + o.probeRecordSeconds) : 0
  return floors + search
}

/** dBV of a level in the panel's own quantity: volts as they are, watts through the load. */
export function levelDbvOf(value: number, isPower: boolean, loadOhms: number): number {
  const volts = isPower ? Math.sqrt(Math.max(0, value) * loadOhms) : value
  return 20 * Math.log10(volts)
}

/**
 * A level sweep's ladder as the output levels it predicts, in dBV: an output-referred ladder is
 * those levels already (in volts or watts); one set at the generator is taken at unity gain, the
 * one guess a panel can make about a DUT it has not measured.
 */
export function ladderOutputDbv(ladder: readonly number[], isPower: boolean, loadOhms: number): number[] {
  return ladder.map((value) => levelDbvOf(value, isPower, loadOhms))
}
