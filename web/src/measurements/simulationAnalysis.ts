/**
 * The arithmetic an imported simulation's settings imply, and how to read a stored one's settings
 * back out of its `params_json`.
 *
 * <p>In a `.ts` because nothing in a `.vue` is testable here, and shared because there are two
 * dialogs asking the same questions: the import, which has a file in front of it, and the
 * re-analysis, which has only the stored samples. If the two disagreed about the largest usable
 * FFT size or about how coarse is too coarse, one of them would offer a setting the other refuses.</p>
 *
 * <p><b>The one thing to understand here</b> is that the bin width is <code>1 / usableSeconds</code>
 * and the FFT size cannot change it. The analysis rate is <i>derived</i> — `fftSize / usableSeconds`
 * — so the record always spans the whole run, and a larger FFT only raises the rate and computes
 * more empty spectrum above the audio band. Resolution comes from simulating for longer and from
 * nothing else, which is why `resolution` exists: it has to be said while the fix is still
 * available.</p>
 */

/** Offered in both dialogs; the server clamps to its own bounds whatever is sent. */
export const SIMULATION_FFT_SIZES = [
  1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576,
] as const

export const SIMULATION_WINDOWS = [
  'Hann',
  'BlackmanHarris',
  'FlatTop',
  'Kaiser5',
  'Kaiser7',
  'Rectangular',
] as const

/** The smallest FFT the server will accept — `SimulationAnalysis.MinFftSize`. */
export const MIN_SIMULATION_FFT_SIZE = 1024

/**
 * How many bins below the measurement band's lowest frequency counts as comfortable. Mirrors
 * `SimulationImportService.ResolutionWarning`, which is what writes the same judgement onto the
 * stored result.
 */
const COMFORTABLE_BINS = 4

/** Below this many bins the figures that integrate over the band stop meaning much. */
const USABLE_BINS = 2

export interface SimulationFitInput {
  /** Where the run ends, in absolute simulation seconds. */
  endTimeS: number
  /** Where the analysis starts, in absolute simulation seconds. */
  startTimeS: number
  /** The grid the samples are on — the simulator's own rate after any bounded regrid. */
  nativeRateHz: number
  fftSize: number
  measurementLoFreqHz: number
  measurementHiFreqHz: number
}

export type SimulationResolution = 'ok' | 'coarse' | 'tooCoarse'

export interface SimulationFit {
  /** Seconds of the run this analysis covers. */
  usableS: number
  /** The derived analysis rate, `fftSize / usableS`. */
  analysisRateHz: number
  /** `1 / usableS` — what a longer simulation, and only a longer simulation, improves. */
  binWidthHz: number
  /** The top of the spectrum the derived rate reaches. */
  nyquistHz: number
  /** The largest power of two the available samples can fill without interpolating past them. */
  maxFftSize: number
  fftTooLarge: boolean
  /** True when the derived Nyquist does not reach the top of the measurement band. */
  nyquistTooLow: boolean
  /** How many bins fall below the band's lowest frequency. */
  binsBelowBandEdge: number
  resolution: SimulationResolution
  /** How long the run would have to save for `COMFORTABLE_BINS` bins below the band edge, in ms. */
  neededMs: number
}

/**
 * The largest power-of-two FFT the available samples can fill. Doubles from
 * {@link MIN_SIMULATION_FFT_SIZE} while the next size still fits, which is
 * `SimulationAnalysis.LargestFftSize` exactly.
 */
export function largestSimulationFftSize(usableS: number, nativeRateHz: number): number {
  const samples = usableS * nativeRateHz
  let size = MIN_SIMULATION_FFT_SIZE
  const largest = SIMULATION_FFT_SIZES[SIMULATION_FFT_SIZES.length - 1]!
  while (size * 2 <= samples && size < largest) size *= 2
  return size
}

export function simulationFit(input: SimulationFitInput): SimulationFit {
  const usableS = Math.max(0, input.endTimeS - input.startTimeS)
  const analysisRateHz = usableS > 0 ? input.fftSize / usableS : 0
  const binWidthHz = usableS > 0 ? 1 / usableS : 0
  const maxFftSize = largestSimulationFftSize(usableS, input.nativeRateHz)

  const binsBelowBandEdge =
    binWidthHz > 0 ? input.measurementLoFreqHz / binWidthHz : Number.POSITIVE_INFINITY
  const resolution: SimulationResolution = !Number.isFinite(binsBelowBandEdge)
    ? 'ok'
    : binsBelowBandEdge >= COMFORTABLE_BINS
      ? 'ok'
      : binsBelowBandEdge < USABLE_BINS
        ? 'tooCoarse'
        : 'coarse'

  return {
    usableS,
    analysisRateHz,
    binWidthHz,
    nyquistHz: analysisRateHz / 2,
    maxFftSize,
    fftTooLarge: input.fftSize > maxFftSize,
    nyquistTooLow: analysisRateHz > 0 && analysisRateHz / 2 < input.measurementHiFreqHz,
    binsBelowBandEdge,
    resolution,
    neededMs:
      input.measurementLoFreqHz > 0 ? (COMFORTABLE_BINS / input.measurementLoFreqHz) * 1e3 : 0,
  }
}

/**
 * Which axis an imported sweep's runs are points on — the open measurement's business, since the
 * same stepped file is a frequency sweep on one screen and a level sweep on another. Null where
 * the runs are not being made into a sweep at all (an FFT measurement, where each is a spectrum).
 */
export type SimulationSweepAxis = 'frequency' | 'amplitude'

/**
 * Why a transient file cannot become a sweep on the measurement it was opened from, or null when
 * it can.
 *
 * <p>Only a THD sweep measurement makes a sweep out of a `.tran`, and a sweep needs points:
 * one run is a one-point curve, which the server refuses outright. The reason has to be a sentence
 * rather than a greyed button, and that is what this exists for — the case that bites is a file
 * with <em>no</em> `.step` at all, which draws no list of runs, so the dialog had nothing on screen
 * to say why Import was dead (reported 2026-10-19 against a single 245 ms EL84 transient; the same
 * file imports normally on an FFT analysis measurement).</p>
 *
 * @param axis which quantity the runs are points on, or null where they are not a sweep.
 * @param sweepCount how many runs the file holds — one unless it carries a `.step`.
 * @param chosenCount how many of them are ticked.
 */
export function sweepImportBlocker(
  axis: SimulationSweepAxis | null,
  sweepCount: number,
  chosenCount: number,
): string | null {
  if (axis === null) return null
  if (sweepCount < 2)
    return (
      // No suffix glued to a code span: `.step`ped renders as ".step ped", the span carrying
      // padding of its own.
      'This run holds one transient and a sweep needs at least two points. A ' +
      `${axis === 'amplitude' ? 'THD-vs-amplitude' : 'THD-vs-frequency'} sweep comes from a run ` +
      'with a `.step` in it — ' +
      (axis === 'amplitude'
        ? "`.step oct param amplitude 1m 500m 5`, with the source's amplitude written as " +
          '`{amplitude}`'
        : "`.step param freq 50 5050 100`, with the source's frequency written as `{freq}`") +
      ' — so import this file on an FFT analysis measurement instead, where it becomes one ' +
      'spectrum.'
    )
  if (chosenCount < 2) return 'A sweep needs at least two points, so tick at least two runs.'
  return null
}

/**
 * The widest band a stepped run can be swept over, and the FFT size that carries it.
 *
 * <p>A sweep's x is each run's own measured tone, so the band is not a preference here the way it
 * is on an FFT import — it is the window the tones have to fall inside, and a `.step` list is
 * whatever the schematic says. Defaulting it to the bench's 20 Hz – 20 kHz refused a
 * `.step oct param freq 10 40k 5` at both ends (Joost, 2026-10-19: "set the measured band to the
 * band available, up to 100 kHz ... and the low value to the lowest in the data, but not less than
 * 1 Hz").</p>
 *
 * <ul>
 *   <li><b>Low</b> — the bin width, which is the lowest frequency the record can resolve at all
 *     (1 ÷ the saved seconds), floored at 1 Hz.</li>
 *   <li><b>High</b> — {@link SWEEP_BAND_CEILING_HZ}, or what the run itself can carry when that is
 *     lower: the largest FFT it can fill sets the analysis rate, and the band's top has to sit
 *     inside that rate with the same headroom the FFT suggestion uses.</li>
 * </ul>
 *
 * <p>The FFT size comes back with it because the two move together — a wider band needs a higher
 * analysis rate, which is the only thing a larger FFT buys (never resolution; see this file's own
 * remarks). Both land in the dialog's fields, where they can still be changed.</p>
 */
export const SWEEP_BAND_CEILING_HZ = 100_000

/**
 * Headroom between a sweep band's top and the analysis rate's Nyquist, which keeps the top clear of
 * the decimation filter's own roll-off (`Resampler.PassbandFraction`, 0.9 of Nyquist). The FFT
 * import's suggestion no longer uses it, taking the largest size the run can fill instead.
 */
const NYQUIST_HEADROOM = 1.2

export interface SweepBand {
  loHz: number
  hiHz: number
  fftSize: number
}

export function sweepImportBand(usableS: number, nativeRateHz: number): SweepBand | null {
  if (!(usableS > 0) || !(nativeRateHz > 0)) return null

  const maxFftSize = largestSimulationFftSize(usableS, nativeRateHz)
  const topTheRunCanCarry = maxFftSize / usableS / (2 * NYQUIST_HEADROOM)

  const hiHz = Math.min(SWEEP_BAND_CEILING_HZ, topTheRunCanCarry)
  const loHz = Math.max(1, 1 / usableS)

  // The smallest size whose rate clears that top with the headroom -- deliberately not the largest,
  // which the FFT import suggests: every run of a sweep is analysed at it, and a sweep reads its
  // points at their tones, never the spectrum above. It cannot exceed maxFftSize, hiHz being
  // derived from it.
  let fftSize = MIN_SIMULATION_FFT_SIZE
  while (fftSize < usableS * 2 * NYQUIST_HEADROOM * hiHz && fftSize < maxFftSize) fftSize *= 2

  return { loHz: round(loHz), hiHz: round(hiHz), fftSize }
}

/** Four figures is plenty for a band edge, and a field full of decimals reads as a mistake. */
function round(hz: number): number {
  if (!(hz > 0)) return 0
  const digits = Math.max(0, 4 - Math.ceil(Math.log10(hz)))
  return Number(hz.toFixed(digits))
}

/** Where an imported simulation came from — `SimulationSource`, as params_json carries it. */
export interface StoredSimulationSource {
  path: string
  title: string
  plotname: string
  leftTrace: string
  leftUnit: string
  rightTrace: string | null
  rightUnit: string | null
  nativeRateHz: number
  pointCount: number
  sourceStartS: number
  sourceEndS: number
  warnings: string[]
}

/**
 * Everything a stored simulation can be re-analysed at, read back out of its own params_json.
 *
 * <p>`pcmStartS` is where the stored samples begin and is <b>not</b> the same as `startTimeS` once
 * a re-analysis has moved the start forward: the samples start where the import left them, so a
 * later analysis can skip into them and can never recover anything earlier. Null on a row written
 * before that was recorded, where the two are equal — see `SimulationParameters.PcmStartS`.</p>
 */
export interface StoredSimulation {
  source: StoredSimulationSource
  startTimeS: number
  levelOffsetDb: number
  periodicRecord: boolean
  /** The DC taken off each channel at import, in that channel's own unit. */
  removedDcV: number[] | null
  pcmStartS: number | null
  fftSize: number
  window: string
  measurementLoFreqHz: number
  measurementHiFreqHz: number
}

/**
 * Reads the simulation block out of a stored FFT result's `params_json`, or null when there is
 * none — i.e. when the result is an ordinary measured capture, or the document is something this
 * build cannot read. Never throws: a result the user has merely clicked on must not fail on its
 * own stored parameters.
 */
export function parseStoredSimulation(paramsJson: string | null | undefined): StoredSimulation | null {
  if (!paramsJson) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(paramsJson)
  } catch {
    return null
  }

  const params = parsed as Record<string, unknown> | null
  const simulation = params?.['simulation'] as Record<string, unknown> | null | undefined
  const source = simulation?.['source'] as Record<string, unknown> | null | undefined
  if (!params || !simulation || !source) return null

  const num = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback

  return {
    source: {
      path: typeof source['path'] === 'string' ? source['path'] : '',
      title: typeof source['title'] === 'string' ? source['title'] : '',
      plotname: typeof source['plotname'] === 'string' ? source['plotname'] : '',
      leftTrace: typeof source['leftTrace'] === 'string' ? source['leftTrace'] : '',
      leftUnit: typeof source['leftUnit'] === 'string' ? source['leftUnit'] : 'V',
      rightTrace: typeof source['rightTrace'] === 'string' ? source['rightTrace'] : null,
      rightUnit: typeof source['rightUnit'] === 'string' ? source['rightUnit'] : null,
      nativeRateHz: num(source['nativeRateHz'], 0),
      pointCount: num(source['pointCount'], 0),
      sourceStartS: num(source['sourceStartS'], 0),
      sourceEndS: num(source['sourceEndS'], 0),
      warnings: Array.isArray(source['warnings'])
        ? (source['warnings'] as unknown[]).filter((w): w is string => typeof w === 'string')
        : [],
    },
    startTimeS: num(simulation['startTimeS'], 0),
    levelOffsetDb: num(simulation['levelOffsetDb'], 0),
    periodicRecord: simulation['periodicRecord'] !== false,
    removedDcV: Array.isArray(simulation['removedDcV'])
      ? (simulation['removedDcV'] as unknown[]).map((v) => num(v, 0))
      : null,
    pcmStartS: typeof simulation['pcmStartS'] === 'number' ? simulation['pcmStartS'] : null,
    fftSize: num(params['fftSize'], 8192),
    window: typeof params['window'] === 'string' ? params['window'] : 'Hann',
    measurementLoFreqHz: num(params['measurementLoFreqHz'], 20),
    measurementHiFreqHz: num(params['measurementHiFreqHz'], 20000),
  }
}

/**
 * Where the stored samples begin, which is the earliest a re-analysis may start from. Falls back
 * to the analysis start for a row written before the samples' own start was recorded, where the
 * two are equal by construction.
 */
export function samplesStartS(stored: StoredSimulation): number {
  return stored.pcmStartS ?? stored.startTimeS
}

/**
 * The window an oscilloscope import opens on: the whole run where it fits under the server's frame
 * cap, otherwise the **last** `maxWaveformSeconds` of it — the start of a run being where a circuit
 * is still settling, and the end where it is doing what it was simulated for.
 */
export function waveformImportFit(input: {
  runStartS: number
  runEndS: number
  maxWaveformSeconds: number
}): { startS: number; stopS: number; whole: boolean } {
  const { runStartS, runEndS, maxWaveformSeconds } = input
  if (!(maxWaveformSeconds > 0) || runEndS - runStartS <= maxWaveformSeconds)
    return { startS: runStartS, stopS: runEndS, whole: true }
  return { startS: runEndS - maxWaveformSeconds, stopS: runEndS, whole: false }
}

/**
 * A window in seconds as the two millisecond boxes show it: rounded to the nanosecond, and
 * **inward** — the start up and the stop down — so the boxes never name a window longer than the
 * one fitted. A run that ends at 0.029999 s otherwise opens on a Stop box reading
 * `29.999000000000002`, a figure nobody could type back.
 */
export function windowBoxesMs(startS: number, stopS: number): { startMs: number; stopMs: number } {
  const ns = 1e6 // steps per millisecond
  const tidy = (ms: number) => Number(ms.toFixed(6))
  // Counted in nanoseconds, with the binary noise taken off first at a thousandth of one: 29.999 ms
  // is 29998999.999999996 ns in binary, which a bare floor would take a whole nanosecond down.
  const steps = (s: number) => Number((s * 1e3 * ns).toFixed(3))
  return { startMs: tidy(Math.ceil(steps(startS)) / ns), stopMs: tidy(Math.floor(steps(stopS)) / ns) }
}
