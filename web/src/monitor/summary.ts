import type { MonitorPoint } from '../api/client'
import {
  monitorMetric,
  monitorReadingRows,
  monitorSeries,
  type MonitorChannel,
  type MonitorMetric,
  type MonitorReadingRow,
} from './readings'

/**
 * The arithmetic behind the monitor Measurements tab (design of 2026-12-16): a line that answers
 * "has it settled?" per input, then the readings grouped by figure with an L row and an R row, each
 * with its trend as a sparkline and its drift as an arrow. `readings.ts` still does every figure's
 * start, end, drift and settle time -- the chart, the chips and the report read it too; this only
 * says how the tab writes them and what it draws.
 */

export type Direction = 'up' | 'down' | 'none'

/** A figure as the tab prints it: the number, its unit, and the arrow a non-zero difference carries. */
export interface TabFigure {
  text: string
  unit: string
  direction: Direction
}

const MINUS = '−'

/**
 * A reading to the figure's own decimals. `signed` is a difference of two readings: it takes the
 * difference's unit, an arrow in place of a sign, and prints zero as a plain 0 -- a drift that
 * rounds to nothing is no drift, and "-0.000" reads as a fault in the arithmetic.
 */
export function tabFigure(value: number | null, metric: MonitorMetric, signed = false): TabFigure | null {
  if (value === null || !Number.isFinite(value)) return null
  const meta = monitorMetric(metric)
  const fixed = Math.abs(value).toFixed(meta.decimals)
  const isZero = Number(fixed) === 0
  if (signed) {
    return { text: isZero ? '0' : fixed, unit: meta.deltaUnit, direction: isZero ? 'none' : value > 0 ? 'up' : 'down' }
  }
  return { text: `${value < 0 && !isZero ? MINUS : ''}${fixed}`, unit: meta.unit, direction: 'none' }
}

export interface Sparkline {
  /** The polyline, in the box's own pixels. */
  path: string
  dots: { x: number; y: number }[]
  /** The newest point, drawn larger. */
  last: { x: number; y: number } | null
}

export const SPARK_MAX_POINTS = 24

/**
 * A figure's readings as a small line. The vertical scale is never finer than the tolerance: a
 * figure that wandered less than the tolerance across the run has *settled*, and a sparkline that
 * stretched that wander to the box's height would draw a settled figure as a cliff.
 */
export function sparkline(values: readonly number[], tolerance: number, width: number, height: number, pad = 3): Sparkline {
  const n = values.length
  if (n === 0) return { path: '', dots: [], last: null }
  // Decimate evenly, keeping the first and the last, so a long run's line stays a few dozen points.
  const picked: number[] = []
  if (n <= SPARK_MAX_POINTS) for (let i = 0; i < n; i++) picked.push(values[i])
  else for (let i = 0; i < SPARK_MAX_POINTS; i++) picked.push(values[Math.round((i * (n - 1)) / (SPARK_MAX_POINTS - 1))])
  let min = Infinity
  let max = -Infinity
  for (const v of picked) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const minSpan = Math.max(tolerance * 2, Number.EPSILON)
  const span = Math.max(max - min, minSpan)
  const mid = (max + min) / 2
  const lo = mid - span / 2
  const innerW = width - pad * 2
  const innerH = height - pad * 2
  const dots = picked.map((v, i) => ({
    x: pad + (picked.length === 1 ? innerW / 2 : (i / (picked.length - 1)) * innerW),
    y: pad + innerH - ((v - lo) / span) * innerH,
  }))
  return {
    path: dots.map((d, i) => `${i === 0 ? 'M' : 'L'}${d.x.toFixed(1)} ${d.y.toFixed(1)}`).join(' '),
    dots,
    last: dots[dots.length - 1],
  }
}

export interface MonitorTabRow {
  channel: MonitorChannel
  /** Settled: the readings have held within the tolerance for as long as they took to get there. */
  settled: boolean
  now: TabFigure | null
  start: TabFigure | null
  drift: TabFigure | null
  rate: TabFigure | null
  /** "−20.933 … −20.672", or null where min and max are the same figure. */
  range: string | null
  tolerance: TabFigure | null
  settleText: string
  spark: Sparkline
}

export interface MonitorTabGroup {
  metric: MonitorMetric
  label: string
  title: string
  rows: MonitorTabRow[]
}

const SPARK_W = 84
const SPARK_H = 28

/** The chip's word: a figure either has settled or is still settling -- "not yet" and "0 s" are not words a reader scans. */
export function formatSettleText(seconds: number | null): string {
  return seconds === null ? 'settling' : 'settled'
}

/** The tab's table: one group per figure, one row per input that has it. */
export function monitorTabGroups(
  points: readonly MonitorPoint[],
  tolerances: Readonly<Partial<Record<MonitorMetric, number>>>,
  show: 'both' | MonitorChannel = 'both',
): MonitorTabGroup[] {
  const rows = monitorReadingRows(points, tolerances)
  const groups = new Map<MonitorMetric, MonitorTabGroup>()
  for (const row of rows) {
    if (show !== 'both' && row.channel !== show) continue
    let group = groups.get(row.metric)
    if (!group) {
      const meta = monitorMetric(row.metric)
      group = { metric: row.metric, label: meta.label, title: meta.title, rows: [] }
      groups.set(row.metric, group)
    }
    group.rows.push(tabRow(points, row))
  }
  return [...groups.values()]
}

function tabRow(points: readonly MonitorPoint[], row: MonitorReadingRow): MonitorTabRow {
  const r = row.readings
  const meta = monitorMetric(row.metric)
  const values = monitorSeries(points, row.channel, row.metric).v
  const min = r.min
  const max = r.max
  const rangeText = min == null || max == null || min === max ? null : `${tabFigure(min, row.metric)!.text} … ${tabFigure(max, row.metric)!.text}`
  return {
    channel: row.channel,
    settled: r.settleS !== null,
    now: tabFigure(r.end, row.metric),
    start: tabFigure(r.start, row.metric),
    drift: tabFigure(r.drift, row.metric, true),
    rate: tabFigure(r.driftPerMin, row.metric, true),
    range: rangeText,
    tolerance: { text: `±${row.tolerance}`, unit: meta.deltaUnit, direction: 'none' },
    settleText: formatSettleText(r.settleS),
    spark: sparkline(values, row.tolerance, SPARK_W, SPARK_H),
  }
}

export interface ChannelSettled {
  channel: MonitorChannel
  settled: number
  total: number
  /** The labels of the figures still moving, in table order. */
  moving: string[]
}

/** "4 / 8 settled · still moving: Level, THD" per input that has any figure. */
export function channelSettled(groups: readonly MonitorTabGroup[]): ChannelSettled[] {
  const out: ChannelSettled[] = []
  for (const channel of ['left', 'right'] as const) {
    let total = 0
    let settled = 0
    const moving: string[] = []
    for (const g of groups) {
      const row = g.rows.find((r) => r.channel === channel)
      if (!row) continue
      total++
      if (row.settled) settled++
      else moving.push(g.label)
    }
    if (total > 0) out.push({ channel, settled, total, moving })
  }
  return out
}
