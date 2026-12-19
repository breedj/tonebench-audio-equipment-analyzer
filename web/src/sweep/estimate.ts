/**
 * What a distortion sweep spends outside its points, for the panels' duration estimate.
 *
 * The per-point arithmetic is `estimateDurationSeconds` in points.ts. A run also measures the
 * analyzer's noise floor once for every pair of input and output range it uses (`RangeNoiseFloors`
 * server-side), each a generator-off capture at the ceiling FFT size with the run's own averages,
 * the output range being part of it because the DAC's own noise reaches the input; and an output-referred
 * run first searches for the generator level that reaches its target, and the input range that
 * holds it. Counted only as points, an output-referred level sweep over five ranges read about
 * fifteen seconds short.
 *
 * A prediction, made before the run: the input ranges are the ones the levels would need on a DUT
 * whose output is the level asked for -- exact for an output-referred run, a guess for one set at
 * the generator. The status bar's "about 2 min left" is the measured figure once points arrive.
 */

import {
  adaptiveFftSize,
  ANALYSIS_TICK_SECONDS,
  estimateAdaptiveDurationSeconds,
  estimateDurationSeconds,
} from './points'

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

/** How many input ranges a run over these output levels uses. At least one. */
export function predictedInputRanges(levelsDbv: readonly number[], rangesDbv: readonly number[] = DEFAULT_INPUT_RANGES_DBV): number {
  const rungs = new Set(levelsDbv.filter((l) => Number.isFinite(l)).map((l) => inputRangeFor(l, rangesDbv)))
  return Math.max(1, rungs.size)
}

/** The output-range ladder where the analyzer has not reported one: the QA403's, which the simulator shares. */
export const DEFAULT_OUTPUT_RANGES_DBV = [-12, -2, 8, 18]

/** `OutputRangeSelector.HeadroomDb`: a sine's rung is the first at or above its level plus this. */
export const OUTPUT_RANGE_HEADROOM_DB = 2

/** The rung `OutputRangeSelector` picks for a sine at `levelDbv`, else the top. */
export function outputRangeFor(levelDbv: number, rangesDbv: readonly number[] = DEFAULT_OUTPUT_RANGES_DBV): number {
  const ladder = [...rangesDbv].sort((a, b) => a - b)
  if (ladder.length === 0) return 0
  return ladder.find((r) => r >= levelDbv + OUTPUT_RANGE_HEADROOM_DB - 1e-9) ?? ladder[ladder.length - 1]
}

/**
 * How many noise floors a run over these levels takes: one per pair of input and output range
 * (`RangeNoiseFloors`), the DAC's noise moving with the output range. Each level stands for both
 * the generator and what comes back -- exact in loopback, a guess against a DUT with gain or loss,
 * where it is the input ranges that move. At least one.
 */
export function predictedNoiseFloors(
  levelsDbv: readonly number[],
  inputRangesDbv: readonly number[] = DEFAULT_INPUT_RANGES_DBV,
  outputRangesDbv: readonly number[] = DEFAULT_OUTPUT_RANGES_DBV,
): number {
  const pairs = new Set(
    levelsDbv
      .filter((l) => Number.isFinite(l))
      .map((l) => `${inputRangeFor(l, inputRangesDbv)}/${outputRangeFor(l, outputRangesDbv)}`),
  )
  return Math.max(1, pairs.size)
}

export interface SweepOverheadInput {
  /** Whether the run measures a noise floor at all -- `measureNoiseFloor`. */
  measureNoiseFloor: boolean
  /** Noise floors the run takes, one per pair of ranges -- `predictedNoiseFloors`. */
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

/**
 * A stepped point (the stepped sine, crosstalk, output impedance) spends one record before its
 * averages: the record the stimulus change armed, thrown away because it holds part of the previous
 * tone (SteppedCaptureSupport.CaptureOnceAsync). It was counted as two until 2026-12-05, which put
 * a 10-point fixed run at 24.6 s against the 19.1 s it took.
 */
export const STEPPED_RECORDS_BEFORE_AVERAGES = 1

/**
 * And it waits for two analyses rather than one -- the throwaway's and the averages' -- each read
 * off the 20 Hz analysis worker. See ANALYSIS_TICK_SECONDS.
 */
export const STEPPED_ANALYSIS_TICKS = 2

/** A probe capture's ceiling -- SteppedCaptureSupport.MaxProbeFftSize. */
export const STEPPED_PROBE_MAX_FFT_SIZE = 16384

/** The tone a stepped run probes at, clamped into its band -- SteppedCaptureSupport.ProbeFrequencyHz. */
export const STEPPED_PROBE_FREQUENCY_HZ = 1000

/**
 * Captures the level probe usually takes: one at the first guess and one at the correction. A DUT
 * with a gain far from the guess takes more; this is an estimate, and the status bar's time left is
 * measured.
 */
export const STEPPED_LEVEL_PROBE_CAPTURES = 2

export interface SteppedRunInput {
  /** The pre-snap log grid -- steppedGridHz. */
  gridHz: readonly number[]
  adaptive: boolean
  /** The rate the run streams at: the effective rate when adaptive, the fixed analysis's otherwise. */
  sampleRateHz: number
  /** The fixed analysis's FFT size; unused when adaptive. */
  fixedFftSize: number
  /** The adaptive ceiling -- the panel's fftCeiling. */
  maxFftSize?: number
  averageCount: number
  /** Discarded at the front of every capture: the stimulus latency plus the capture delay. */
  settleSeconds: number
  startHz: number
  endHz: number
}

/** One pass over the grid, points only. */
export function steppedPassSeconds(o: SteppedRunInput): number {
  return o.adaptive
    ? estimateAdaptiveDurationSeconds([...o.gridHz], o.sampleRateHz, o.averageCount, 0.5, o.settleSeconds, {
        maxFftSize: o.maxFftSize,
        recordsBeforeAverages: STEPPED_RECORDS_BEFORE_AVERAGES,
        analysisTicks: STEPPED_ANALYSIS_TICKS,
      })
    : estimateDurationSeconds(
        o.gridHz.length, o.fixedFftSize, o.sampleRateHz, o.averageCount, 0.5, o.settleSeconds,
        STEPPED_RECORDS_BEFORE_AVERAGES, STEPPED_ANALYSIS_TICKS,
      )
}

/**
 * One probe before the points: the level probe where the level is output-referred, the input-range
 * probe where it is set at the generator (SteppedPointEngine.ResolveLevelAsync / ProbeRangeAsync).
 * Each capture is a stepped point at the probe's own record -- the 1 kHz tone, capped at 16384
 * points. Measured on the simulator, 2026-12-05: the range probe 0.73 s fixed and 0.94 s adaptive,
 * the level probe 1.19 and 1.81 s.
 */
export function steppedProbeSeconds(o: SteppedRunInput, outputReferred: boolean): number {
  if (!(o.sampleRateHz > 0) || o.gridHz.length === 0) return 0
  const probeHz = Math.min(Math.max(STEPPED_PROBE_FREQUENCY_HZ, o.startHz), o.endHz)
  const fftSize = Math.min(
    o.adaptive ? adaptiveFftSize(probeHz, o.sampleRateHz, o.maxFftSize) : o.fixedFftSize,
    STEPPED_PROBE_MAX_FFT_SIZE,
  )
  const captures = outputReferred ? STEPPED_LEVEL_PROBE_CAPTURES : 1
  return estimateDurationSeconds(
    captures, fftSize, o.sampleRateHz, o.averageCount, 0.5, o.settleSeconds,
    STEPPED_RECORDS_BEFORE_AVERAGES, STEPPED_ANALYSIS_TICKS,
  )
}

/**
 * The stepped impedance's points are a different shape: every average a whole record, the first
 * armed by the stimulus change and every later one behind its own flush, each waiting for its own
 * analysis (ImpedanceRunner.CaptureStepAsync) -- n records and n ticks, where the other stepped kinds
 * throw the armed record away and overlap their averages by half. No throwaway since 2026-12-19: an
 * impedance is a ratio of the two inputs of one record, so the previous tone's residue cancels, and
 * on a loudspeaker the two agreed to 0.06 %. Its range probe is one stepped capture at one average,
 * the averaging there being the runner's own, in the complex domain.
 */
export function steppedImpedanceSeconds(o: SteppedRunInput): number {
  const averages = Math.max(1, o.averageCount)
  const pass = o.adaptive
    ? estimateAdaptiveDurationSeconds([...o.gridHz], o.sampleRateHz, averages, 1.0, o.settleSeconds, {
        maxFftSize: o.maxFftSize,
        recordsBeforeAverages: 0,
        analysisTicks: averages,
      })
    : estimateDurationSeconds(o.gridHz.length, o.fixedFftSize, o.sampleRateHz, averages, 1.0, o.settleSeconds, 0, averages)
  return pass + steppedProbeSeconds({ ...o, averageCount: 1 }, false)
}

/**
 * A broadband probe's record: the level and range probes of the frequency response, the impulse
 * response and the impedance measurement play their stimulus at this length or the measurement's,
 * whichever is shorter (ProbeFftSize in each runner).
 */
export const BROADBAND_PROBE_FFT_SIZE = 16384

/**
 * Captures an output-referred level probe usually takes before it settles. It starts 40 dB under
 * the generator's ceiling and corrects on the measured gain, so a DUT of any gain takes two; the
 * runner allows four.
 */
export const BROADBAND_LEVEL_PROBE_CAPTURES = 2

export interface BroadbandRunInput {
  sampleRateHz: number
  fftSize: number
  averageCount: number
  /** Discarded at the stimulus change: the stimulus latency plus the capture delay. */
  settleSeconds: number
  /** The level is solved for -- an output-referred run. */
  outputReferred: boolean
  /**
   * Each record is started at the chirp's wrap -- a chirp on a bench with two clocks
   * (ChirpRecordAligner). That is a wait of up to one record before each, half a record on
   * average: measured on a MOTU M4 into a QA403 at 192 kHz, 4 averages of 0.68 s, 9 s a pass
   * before and 10-11 s after.
   */
  alignedChirp?: boolean
}

/**
 * One pass of a chirp or noise measurement (FrequencyResponseRunner.MeasureOnceAsync and its two
 * siblings): the stimulus change, a record thrown away because it holds part of whatever played
 * before, then one whole record per average, each behind its own flush -- so N + 1 records and
 * N + 1 waits on the analysis worker. Before it, one probe capture per level-probe pass and one for
 * the range, each a stimulus change of its own at the probe's record.
 *
 * Until 2026-12-05 each panel had its own `(N + 1) x (record + 0.15) + 2 probes`, which left out
 * the capture delay -- 300 ms by default, paid at every stimulus change -- and counted the level
 * probe where the generator was set directly, where the run probes the range instead.
 */
export function broadbandRunSeconds(o: BroadbandRunInput): number {
  if (!(o.sampleRateHz > 0) || !(o.fftSize > 0)) return 0
  const averages = Math.max(1, o.averageCount)
  const record = o.fftSize / o.sampleRateHz
  const alignment = o.alignedChirp ? averages * record / 2 : 0
  const pass = o.settleSeconds + (averages + 1) * (record + ANALYSIS_TICK_SECONDS) + alignment
  const probeRecord = Math.min(BROADBAND_PROBE_FFT_SIZE, o.fftSize) / o.sampleRateHz
  const probeCapture = o.settleSeconds + probeRecord + ANALYSIS_TICK_SECONDS
  // The range probe runs in either mode, after the level where there is one; a bench with a single
  // input range skips it, which this leaves in -- a fraction of a second.
  const probes = (o.outputReferred ? BROADBAND_LEVEL_PROBE_CAPTURES : 0) + 1
  return pass + probes * probeCapture
}

/**
 * Each point's predicted seconds, for the status bar's time left (RemainingTracker.setWeights): the
 * same arithmetic as the panel's estimate, per point. Null when every point is alike, which is a
 * fixed-resolution run -- there the plain point rate is already right. The record is the standard
 * adaptive one; a run whose start asked for the extended ceiling is underweighted at its lowest few
 * points, which costs the first minute's figure some accuracy and nothing after.
 *
 * `repeat` is the passes over the one grid: two for crosstalk Both and for output impedance.
 */
export function steppedPointWeights(
  frequenciesHz: readonly number[] | null,
  sampleRateHz: number,
  averageCount: number,
  settleSeconds: number,
  adaptive: boolean,
  shape: 'stepped' | 'impedance' = 'stepped',
  repeat = 1,
): number[] | null {
  if (!adaptive || frequenciesHz === null || frequenciesHz.length === 0 || !(sampleRateHz > 0)) return null
  const n = Math.max(1, averageCount)
  const pass = frequenciesHz.map((freqHz) => {
    const fftSize = adaptiveFftSize(freqHz, sampleRateHz)
    return shape === 'impedance'
      ? estimateDurationSeconds(1, fftSize, sampleRateHz, n, 1.0, settleSeconds, 1, n + 1)
      : estimateDurationSeconds(
          1, fftSize, sampleRateHz, n, 0.5, settleSeconds, STEPPED_RECORDS_BEFORE_AVERAGES, STEPPED_ANALYSIS_TICKS,
        )
  })
  return Array.from({ length: Math.max(1, repeat) }, () => pass).flat()
}

/** What a stimulus change discards on the analyzer, for a capture delay in ms: the ~65 ms latency plus the delay. */
export function settleSecondsFor(captureDelayMs: number): number {
  return 0.065 + Math.max(0, captureDelayMs) / 1000
}
