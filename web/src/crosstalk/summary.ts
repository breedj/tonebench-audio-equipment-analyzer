import type { CrosstalkFloorPointsJson } from '../api/client'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { crosstalkReadings, flooredHzFor, formatHz, type CrosstalkReading } from './readings'

/**
 * The arithmetic behind the crosstalk Measurements tab (design of 2026-12-16): the conclusion as a
 * banner -- no crosstalk above the analyzer's floor, or the worst figure where there is some -- and
 * a card per direction measured, each with its headline figure, its listed points and a small plot
 * of the whole curve. The figures are `readings.ts`' (the report reads them too); this words and
 * places them.
 *
 * <p>Where every point sat at the victim's floor the headline is the <b>highest bound</b>, not the
 * "worst": a floor-limited figure says what the analyzer can see, not what the DUT leaks, and the
 * true crosstalk is at or below it. Separation is the same number the other way up, and carries the
 * same mark: "at least 104.5 dB".</p>
 */

const MINUS = '−'
const fix1 = (v: number) => (Math.abs(v) < 0.05 ? '0.0' : v.toFixed(1).replace('-', MINUS))

export interface DirectionHeadline {
  /** "Crosstalk, highest bound" or "Crosstalk, worst". */
  label: string
  /** The figure, the bound mark apart: "−104.5". */
  value: string
  unit: 'dB'
  /** "≤" where the figure is the victim's floor, else null. */
  bound: '≤' | null
  /** "at 6.52 kHz · separation ≥ 104.5 dB". */
  detail: string
}

export function directionHeadline(worst: CrosstalkReading): DirectionHeadline {
  const sep = fix1(-worst.db)
  return {
    label: worst.floor ? 'Crosstalk, highest bound' : 'Crosstalk, worst',
    value: fix1(worst.db),
    unit: 'dB',
    bound: worst.floor ? '≤' : null,
    detail: `at ${formatHz(worst.freqHz)} · separation ${worst.floor ? '≥ ' : ''}${sep} dB`,
  }
}

export interface SpotRow {
  freqText: string
  value: string
  unit: 'dB'
  bound: '≤' | null
}

/**
 * The listed points: the band's low end, the point nearest 1 kHz and the band's high end, each
 * once. A frequency the three readings share is listed a single time -- a direction that measured
 * only two points must not print one of them twice under two names.
 */
export function spotRows(readings: ReturnType<typeof crosstalkReadings>): SpotRow[] {
  if (!readings) return []
  const seen = new Set<number>()
  const rows: SpotRow[] = []
  for (const r of [readings.low, readings.at, readings.high]) {
    const key = Math.round(r.freqHz * 1000)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({ freqText: formatHz(r.freqHz), value: fix1(r.db), unit: 'dB', bound: r.floor ? '≤' : null })
  }
  return rows
}

/** A line saying what the listed points cannot: nothing was measured near 1 kHz, or only a couple of points were. */
export function coverageNote(trace: ResponseTrace, readings: ReturnType<typeof crosstalkReadings>): string | null {
  if (!readings) return null
  const n = trace.freqHz.length
  const octaves = Math.abs(Math.log2(readings.at.freqHz / 1000))
  if (n <= 2) return `Only ${n} point${n === 1 ? ' was' : 's were'} measured in this direction, so there is no 1 kHz or band-end row.`
  if (octaves > 0.5) return `Nothing was measured near 1 kHz in this direction: the nearest point is ${formatHz(readings.at.freqHz)}.`
  return null
}

export interface DirectionBlock {
  kind: ResponseTrace['kind']
  /** "L→R" / "R→L". */
  from: 'left' | 'right'
  to: 'left' | 'right'
  caption: string
  headline: DirectionHeadline
  rows: SpotRow[]
  note: string | null
  plot: CrosstalkPlot
}

export interface CrosstalkPlotBox {
  left: number
  right: number
  top: number
  bottom: number
}

export interface CrosstalkPlotPoint {
  hz: number
  db: number
  floor: boolean
  x: number
  y: number
  isWorst: boolean
}

export interface CrosstalkPlot {
  topDb: number
  bottomDb: number
  yTicks: number[]
  xTicks: number[]
  points: CrosstalkPlotPoint[]
  /** The band no point reached, from the axis top to the highest point; null when the highest is at the top. */
  unreached: { y0: number; y1: number } | null
}

const X_TICKS = [20, 100, 1000, 10000, 20000]
const FROM_HZ = 20
const TO_HZ = 20000

export function plotXOf(hz: number, box: CrosstalkPlotBox): number {
  const lo = Math.log10(FROM_HZ)
  const span = Math.log10(TO_HZ) - lo
  return box.left + ((Math.log10(Math.min(TO_HZ, Math.max(FROM_HZ, hz))) - lo) / span) * (box.right - box.left)
}

export function crosstalkPlot(
  trace: ResponseTrace,
  flooredHz: readonly number[],
  worst: CrosstalkReading,
  box: CrosstalkPlotBox,
): CrosstalkPlot {
  const dbs = trace.magnitudeMaxDb
  const hi = Math.max(...dbs)
  const lo = Math.min(...dbs)
  const topDb = Math.ceil((hi + 10) / 10) * 10
  const bottomDb = Math.min(topDb - 30, Math.floor((lo - 5) / 10) * 10)
  const yOf = (db: number) => box.top + ((topDb - db) / (topDb - bottomDb)) * (box.bottom - box.top)
  const isFloor = (hz: number) => flooredHz.some((f) => Math.abs(f - hz) <= 1e-6 * Math.max(1, Math.abs(f)))
  const points: CrosstalkPlotPoint[] = trace.freqHz.map((hz, i) => ({
    hz,
    db: dbs[i],
    floor: isFloor(hz),
    x: plotXOf(hz, box),
    y: yOf(dbs[i]),
    isWorst: Math.abs(hz - worst.freqHz) <= 1e-6 * Math.max(1, hz),
  }))
  const yTicks: number[] = []
  for (let v = topDb; v >= bottomDb; v -= 10) yTicks.push(v)
  return {
    topDb,
    bottomDb,
    yTicks,
    xTicks: X_TICKS,
    points,
    unreached: yOf(hi) - box.top > 2 ? { y0: box.top, y1: yOf(hi) - 4 } : null,
  }
}

export function yOfDb(plot: Pick<CrosstalkPlot, 'topDb' | 'bottomDb'>, box: CrosstalkPlotBox, db: number): number {
  return box.top + ((plot.topDb - db) / (plot.topDb - plot.bottomDb)) * (box.bottom - box.top)
}

/**
 * Which points get a label on the plot: the worst first, then the band's ends, then the rest left to
 * right, and a label only where it keeps `minGapPx` clear of one already placed. Points cluster at
 * the low end of a log axis, so labelling all of them printed one smear of text.
 */
export function labelledPoints(points: readonly { x: number; isWorst: boolean }[], minGapPx = 34): Set<number> {
  const order = points.map((_, i) => i)
  const rank = (i: number) => (points[i].isWorst ? 0 : i === 0 || i === points.length - 1 ? 1 : 2)
  order.sort((a, b) => rank(a) - rank(b) || a - b)
  const placed: number[] = []
  const out = new Set<number>()
  for (const i of order) {
    if (placed.every((x) => Math.abs(x - points[i].x) >= minGapPx)) {
      placed.push(points[i].x)
      out.add(i)
    }
  }
  return out
}

export function formatXTick(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz)
}

/** A point's label on the plot: "19 Hz", "6.52k", "20k". */
export function pointLabel(hz: number): string {
  if (hz >= 1000) return `${+(hz / 1000).toPrecision(3)}k`
  return `${+hz.toPrecision(3)}${hz < 100 ? ' Hz' : ''}`
}

export interface CrosstalkBanner {
  tone: 'green' | 'slate'
  title: string
  text: string
  /** The generator level the run used. */
  generator: string
}

/** The conclusion: floor-limited everywhere, or the worst measured figure. Null with nothing measured. */
export function crosstalkBanner(blocks: readonly DirectionBlock[], generatorAmpDbv: number): CrosstalkBanner | null {
  if (blocks.length === 0) return null
  const generator = `${generatorAmpDbv.toFixed(2).replace('-', MINUS)} dBV`
  const allFloor = blocks.every((b) => b.headline.bound === '≤')
  // The worst across directions is the least negative figure.
  const worstBlock = [...blocks].sort((a, b) => Number(b.headline.value.replace(MINUS, '-')) - Number(a.headline.value.replace(MINUS, '-')))[0]
  const worstDb = Number(worstBlock.headline.value.replace(MINUS, '-'))
  const separation = fix1(-worstDb)
  if (allFloor) {
    return {
      tone: 'green',
      title: 'No crosstalk found above the analyzer’s floor',
      text: `Every reading is floor-limited, so the true crosstalk is at or below the values shown (≤). Channel separation is at least ${separation} dB everywhere measured.`,
      generator,
    }
  }
  return {
    tone: 'slate',
    title: `Worst crosstalk ${fix1(worstDb)} dB ${worstBlock.headline.detail.split(' · ')[0]}`,
    text: `Channel separation is ${separation} dB at its narrowest, ${worstBlock.caption.split(',')[0].replace(' driven', ' driving')}.`,
    generator,
  }
}

export function directionBlocks(
  traces: readonly ResponseTrace[],
  floored: readonly CrosstalkFloorPointsJson[],
  box: CrosstalkPlotBox,
  /** While a run goes on its points are still arriving, so "nothing near 1 kHz" is not yet a finding. */
  running = false,
): DirectionBlock[] {
  const blocks: DirectionBlock[] = []
  for (const trace of traces) {
    if (trace.kind !== 'CrosstalkLeftToRight' && trace.kind !== 'CrosstalkRightToLeft') continue
    const flooredHz = flooredHzFor(trace.kind, floored)
    const readings = crosstalkReadings(trace, { flooredHz })
    if (!readings) continue
    const ltr = trace.kind === 'CrosstalkLeftToRight'
    blocks.push({
      kind: trace.kind,
      from: ltr ? 'left' : 'right',
      to: ltr ? 'right' : 'left',
      caption: ltr ? 'L driven, leakage read on R' : 'R driven, leakage read on L',
      headline: directionHeadline(readings.worst),
      rows: spotRows(readings),
      note: running ? null : coverageNote(trace, readings),
      plot: crosstalkPlot(trace, flooredHz, readings.worst, box),
    })
  }
  return blocks
}
