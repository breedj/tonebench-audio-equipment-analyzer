import type { MonitorPoint } from '../api/client'
import { figureOf, type MonitorChannel, type MonitorMetric } from './readings'

/** One drawn curve of the monitor chart. */
export interface MonitorColumn {
  /** The live run, or the id of a stored result. */
  run: 'live' | number
  channel: MonitorChannel
  metric: MonitorMetric
  /** 'y' is the left axis, the chosen figure; 'y2' the right one, the optional second figure. */
  axis: 'y' | 'y2'
  /** One value per entry of the shared x array; null where this curve has no reading there. */
  data: (number | null)[]
}

export interface MonitorChartSeries {
  /** Elapsed seconds: every time any drawn run has a reading at, sorted. */
  x: number[]
  columns: MonitorColumn[]
  /** The live run's readings that are suspect, as indices into `x`. */
  suspect: number[]
  /** The live run's input range steps: where the range a reading was taken on moved, seconds. */
  rangeSteps: { atS: number; rangeDbv: number }[]
}

export interface MonitorStoredRun {
  id: number
  points: readonly MonitorPoint[]
}

export interface MonitorSeriesRequest {
  live: readonly MonitorPoint[]
  stored: readonly MonitorStoredRun[]
  metric: MonitorMetric
  /** A second figure on the right axis, for the live run only; null for none. */
  metric2: MonitorMetric | null
  showLeft: boolean
  showRight: boolean
}

/**
 * The monitor chart's data in uPlot's shape: one x array that is the union of every run's times —
 * each run is read on its own clock, and a stored run's readings are not where the live run's are —
 * and a column per curve, null wherever that curve has no reading. Stored runs draw the chosen
 * figure only: a second axis per stored run would be more curves than a reader can tell apart.
 */
export function monitorChartSeries(req: MonitorSeriesRequest): MonitorChartSeries {
  const channels: MonitorChannel[] = [...(req.showLeft ? (['left'] as const) : []), ...(req.showRight ? (['right'] as const) : [])]

  const times = new Set<number>()
  for (const p of req.live) times.add(p.elapsedS)
  for (const run of req.stored) for (const p of run.points) times.add(p.elapsedS)
  const x = [...times].sort((a, b) => a - b)
  const index = new Map(x.map((t, i) => [t, i]))

  const columns: MonitorColumn[] = []
  function add(run: 'live' | number, points: readonly MonitorPoint[], channel: MonitorChannel, metric: MonitorMetric, axis: 'y' | 'y2') {
    const data: (number | null)[] = new Array(x.length).fill(null)
    let any = false
    for (const p of points) {
      const value = figureOf(channel === 'left' ? p.left : p.right, metric)
      if (value === null || !Number.isFinite(value)) continue
      data[index.get(p.elapsedS)!] = value
      any = true
    }
    if (any) columns.push({ run, channel, metric, axis, data })
  }

  for (const channel of channels) add('live', req.live, channel, req.metric, 'y')
  if (req.metric2 !== null && req.metric2 !== req.metric) {
    for (const channel of channels) add('live', req.live, channel, req.metric2, 'y2')
  }
  for (const run of req.stored) {
    for (const channel of channels) add(run.id, run.points, channel, req.metric, 'y')
  }

  const suspect = req.live.filter((p) => p.suspect).map((p) => index.get(p.elapsedS)!)
  const rangeSteps: { atS: number; rangeDbv: number }[] = []
  for (let i = 1; i < req.live.length; i++) {
    if (Math.abs(req.live[i].inputRangeDbv - req.live[i - 1].inputRangeDbv) > 0.01) {
      rangeSteps.push({ atS: req.live[i].elapsedS, rangeDbv: req.live[i].inputRangeDbv })
    }
  }

  return { x, columns, suspect, rangeSteps }
}

/** The extent of a set of columns on one axis, or null where nothing is drawn on it. */
export function columnExtent(columns: readonly MonitorColumn[], axis: 'y' | 'y2'): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const c of columns) {
    if (c.axis !== axis) continue
    for (const v of c.data) {
      if (v === null) continue
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  return Number.isFinite(min) ? { min, max } : null
}

/**
 * A window round an extent with a tenth of it spare either side, and never less than `minSpan`
 * high — a perfectly steady reading would otherwise be a window with no height, and a level steady
 * to a millidecibel would fill the whole plot with its own noise.
 */
export function paddedWindow(extent: { min: number; max: number } | null, minSpan: number): { min: number; max: number } {
  if (!extent) return { min: 0, max: 1 }
  const span = Math.max(extent.max - extent.min, minSpan)
  const mid = (extent.max + extent.min) / 2
  return { min: mid - span * 0.6, max: mid + span * 0.6 }
}

/** The least height a fitted window is given, per figure: about what a reader would call "no change". */
export const MIN_SPAN: Readonly<Record<MonitorMetric, number>> = {
  level: 0.1,
  frequency: 0.1,
  thd: 0.01,
  thdn: 0.01,
  snr: 2,
  h2: 2,
  h3: 2,
  noise: 2,
}

/** A time axis's ticks in the unit a run of that length is read in: seconds, minutes or hours. */
export function timeUnitFor(spanS: number): { unit: 's' | 'min' | 'h'; divisor: number } {
  if (spanS >= 3 * 3600) return { unit: 'h', divisor: 3600 }
  if (spanS >= 180) return { unit: 'min', divisor: 60 }
  return { unit: 's', divisor: 1 }
}
