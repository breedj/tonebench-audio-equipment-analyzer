import type { MonitorChannelReading, MonitorPoint } from '../api/client'

/**
 * What a monitor run's curves and figures are made of: the figures a reading carries, a series of
 * one of them against time, and what is read off a series — start, end, the extremes, the drift
 * and how long it took to settle. One module, read by the chart, the chips, the Measurements tab
 * and the report, so the four cannot quote two numbers for one reading.
 */

export type MonitorMetric = 'level' | 'frequency' | 'thd' | 'thdn' | 'snr' | 'h2' | 'h3' | 'noise'

export interface MonitorMetricMeta {
  id: MonitorMetric
  label: string
  /** The axis title and the unit a figure is quoted in. */
  unit: string
  /** Whether the figure is one only a tone has — absent, and not offered, with the generator off. */
  needsTone: boolean
  /**
   * The unit of a *difference* of two readings -- a drift, a tolerance. A level is in dBV and a drift
   * of it is in dB: two dBV figures subtracted are a ratio, not a voltage.
   */
  deltaUnit: string
  /** Decimals a figure is written to. */
  decimals: number
  /** How far from its final value a reading may be and still count as settled, by default. */
  defaultTolerance: number
  /** Short help for a tooltip. */
  title: string
}

export const MONITOR_METRICS: readonly MonitorMetricMeta[] = [
  { id: 'level', label: 'Level', unit: 'dBV', deltaUnit: 'dB', needsTone: false, decimals: 3, defaultTolerance: 0.05,
    title: "The tone's level (or, with the generator off, the band's RMS) — a gain drifting as the DUT warms up." },
  { id: 'frequency', label: 'Frequency', unit: 'Hz', deltaUnit: 'Hz', needsTone: true, decimals: 3, defaultTolerance: 0.05,
    title: "The tone's measured frequency — the analyzer's clock against the generator's, or a DUT that resamples." },
  { id: 'thd', label: 'THD', unit: '%', deltaUnit: '%', needsTone: true, decimals: 4, defaultTolerance: 0.01,
    title: 'Total harmonic distortion of the tone.' },
  { id: 'thdn', label: 'THD+N', unit: '%', deltaUnit: '%', needsTone: true, decimals: 4, defaultTolerance: 0.01,
    title: 'Total harmonic distortion plus noise over the measurement band.' },
  { id: 'snr', label: 'SNR', unit: 'dB', deltaUnit: 'dB', needsTone: true, decimals: 2, defaultTolerance: 1,
    title: 'The tone against everything else in the band but its harmonics.' },
  { id: 'h2', label: 'H2', unit: 'dBc', deltaUnit: 'dB', needsTone: true, decimals: 2, defaultTolerance: 1,
    title: 'The second harmonic against the tone — a valve stage\'s bias settling shows here first.' },
  { id: 'h3', label: 'H3', unit: 'dBc', deltaUnit: 'dB', needsTone: true, decimals: 2, defaultTolerance: 1,
    title: 'The third harmonic against the tone.' },
  { id: 'noise', label: 'Noise density', unit: 'dBV/√Hz', deltaUnit: 'dB', needsTone: false, decimals: 2, defaultTolerance: 1,
    title: 'The noise density over the measurement band — hum and noise settling as the heaters and supplies do.' },
]

export function monitorMetric(id: MonitorMetric): MonitorMetricMeta {
  const meta = MONITOR_METRICS.find((m) => m.id === id)
  if (!meta) throw new Error(`Not a monitor figure: ${id}`)
  return meta
}

/**
 * The annotation quantity a figure is plotted in -- see charts/annotationQuantities.ts. A note on the
 * monitor chart carries it, so one placed on the level is not redrawn on the THD axis.
 */
export function annotationQuantityOf(metric: MonitorMetric): string {
  switch (metric) {
    case 'level':
      return 'dbv'
    case 'frequency':
      return 'hz'
    case 'thd':
    case 'thdn':
      return 'pct'
    case 'snr':
      return 'snrDb'
    case 'h2':
    case 'h3':
      return 'dbc'
    case 'noise':
      return 'noiseDensity'
    default: {
      const never: never = metric
      throw new Error(`Not a monitor figure: ${String(never)}`)
    }
  }
}

/** The figure `metric` out of one input's reading. */
export function figureOf(reading: MonitorChannelReading | null | undefined, metric: MonitorMetric): number | null {
  if (!reading) return null
  switch (metric) {
    case 'level':
      return reading.levelDbv
    case 'frequency':
      return reading.frequencyHz
    case 'thd':
      return reading.thdPercent
    case 'thdn':
      return reading.thdNPercent
    case 'snr':
      return reading.snrDb
    case 'h2':
      return reading.h2Dbc
    case 'h3':
      return reading.h3Dbc
    case 'noise':
      return reading.noiseDbvPerRootHz
    default: {
      const never: never = metric
      throw new Error(`Not a monitor figure: ${String(never)}`)
    }
  }
}

export type MonitorChannel = 'left' | 'right'

/** One figure of one input against elapsed seconds; a reading without the figure is left out. */
export interface MonitorSeries {
  t: number[]
  v: number[]
}

export function monitorSeries(points: readonly MonitorPoint[], channel: MonitorChannel, metric: MonitorMetric): MonitorSeries {
  const t: number[] = []
  const v: number[] = []
  for (const p of points) {
    const value = figureOf(channel === 'left' ? p.left : p.right, metric)
    if (value === null || !Number.isFinite(value)) continue
    t.push(p.elapsedS)
    v.push(value)
  }
  return { t, v }
}

/** What is read off one series. Absent is null. */
export interface MonitorSeriesReadings {
  count: number
  start: number | null
  end: number | null
  min: number | null
  max: number | null
  /** End minus start, in the figure's own unit. */
  drift: number | null
  /** The least-squares slope over the last `rateWindowS` of the run, per minute. Null with fewer than two readings in it. */
  driftPerMin: number | null
  /**
   * Seconds from the first reading to the first one after which every reading stays within
   * ±tolerance of the last — once that has been *seen*: the readings inside the band must span at
   * least as long as it took to get there, and number at least `SETTLE_MIN_READINGS`. Null until
   * then, which is what "not yet" means. See settleTime for why the hold is required.
   */
  settleS: number | null
}

/** Five minutes: long enough to average a reading's noise out, short enough to be "now". */
export const DEFAULT_RATE_WINDOW_S = 300

export function seriesReadings(series: MonitorSeries, tolerance: number, rateWindowS = DEFAULT_RATE_WINDOW_S): MonitorSeriesReadings {
  const n = series.v.length
  if (n === 0) return { count: 0, start: null, end: null, min: null, max: null, drift: null, driftPerMin: null, settleS: null }

  const start = series.v[0]
  const end = series.v[n - 1]
  let min = Infinity
  let max = -Infinity
  for (const value of series.v) {
    if (value < min) min = value
    if (value > max) max = value
  }

  return {
    count: n,
    start,
    end,
    min,
    max,
    drift: n > 1 ? end - start : null,
    driftPerMin: driftRate(series, rateWindowS),
    settleS: settleTime(series, tolerance),
  }
}

function driftRate(series: MonitorSeries, windowS: number): number | null {
  const n = series.t.length
  if (n < 2) return null
  const from = series.t[n - 1] - windowS
  let count = 0
  let sumT = 0
  let sumV = 0
  for (let i = 0; i < n; i++) {
    if (series.t[i] < from) continue
    count++
    sumT += series.t[i]
    sumV += series.v[i]
  }
  if (count < 2) return null
  const meanT = sumT / count
  const meanV = sumV / count
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    if (series.t[i] < from) continue
    num += (series.t[i] - meanT) * (series.v[i] - meanV)
    den += (series.t[i] - meanT) ** 2
  }
  return den > 0 ? (num / den) * 60 : null
}

/** The fewest readings a settled stretch may hold, its first included. */
export const SETTLE_MIN_READINGS = 5

/**
 * When the series came within `tolerance` of its newest reading for good, measured from its first.
 *
 * <p><b>The hold is the rule, not a refinement.</b> "Within the tolerance of the newest" alone calls
 * any drift slower than the tolerance per interval settled: a 60 s warm-up read every 3 s moves
 * 0.04 dB a reading at the start, under a 0.05 dB tolerance, and read "settled 9 s" twelve seconds
 * in, with the level plainly still climbing. So the stretch inside the band must have lasted at least
 * as long as it took to reach it and hold `SETTLE_MIN_READINGS` readings. On an exponential approach
 * nothing earlier than the true settle time survives that, and the true one is confirmed once the
 * run is twice as long -- six minutes for the simulator's three-minute warm-up.</p>
 */
function settleTime(series: MonitorSeries, tolerance: number): number | null {
  const n = series.v.length
  if (n < SETTLE_MIN_READINGS || !(tolerance > 0)) return null
  const final = series.v[n - 1]
  let first = n - 1
  while (first > 0 && Math.abs(series.v[first - 1] - final) <= tolerance) first--
  const held = series.t[n - 1] - series.t[first]
  const took = series.t[first] - series.t[0]
  if (n - first < SETTLE_MIN_READINGS || held < took) return null
  return took
}

/** A figure in its own unit, or a dash. */
export function formatFigure(value: number | null, metric: MonitorMetric, signed = false): string {
  if (value === null || !Number.isFinite(value)) return '—'
  const meta = monitorMetric(metric)
  const text = value.toFixed(meta.decimals)
  // Signed is a difference of two readings, so it takes the difference's unit.
  return `${signed && value > 0 ? '+' : ''}${text} ${signed ? meta.deltaUnit : meta.unit}`
}

/** A settle time as a reader takes it: seconds, then minutes and seconds. */
export function formatSettle(seconds: number | null): string {
  if (seconds === null) return 'not yet'
  if (seconds < 60) return `${seconds.toFixed(0)} s`
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds - m * 60)
  return s === 0 ? `${m} min` : `${m} min ${s} s`
}

/** The metrics a run can offer: all of them with a tone, the two a silent input has without. */
export function metricsFor(toneOn: boolean): readonly MonitorMetricMeta[] {
  return toneOn ? MONITOR_METRICS : MONITOR_METRICS.filter((m) => !m.needsTone)
}

/** The rows the Measurements tab and the report print: one per figure per input that has it. */
export interface MonitorReadingRow {
  metric: MonitorMetric
  channel: MonitorChannel
  readings: MonitorSeriesReadings
  tolerance: number
}

export function monitorReadingRows(
  points: readonly MonitorPoint[],
  tolerances: Readonly<Partial<Record<MonitorMetric, number>>>,
): MonitorReadingRow[] {
  const rows: MonitorReadingRow[] = []
  for (const meta of MONITOR_METRICS) {
    for (const channel of ['left', 'right'] as const) {
      const tolerance = tolerances[meta.id] ?? meta.defaultTolerance
      const readings = seriesReadings(monitorSeries(points, channel, meta.id), tolerance)
      if (readings.count > 0) rows.push({ metric: meta.id, channel, readings, tolerance })
    }
  }
  return rows
}
