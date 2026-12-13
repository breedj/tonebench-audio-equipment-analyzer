import type { InputNoiseCurves } from '../api/client'
import type { InputNoiseDisplay } from './display'
import { densityNv } from './readings'

/**
 * The input-noise chart's columns: one x array, the union of every run's density columns and gain
 * points, and per run and input a density series on the left axis, the floor beside it and the gain
 * on the right -- each null where its own grid has no value, uPlot joining across the gaps.
 */

export type InputNoiseSeriesKind = 'density' | 'floor' | 'gain'

export interface InputNoiseColumn {
  /** 'live', or a stored result's id. */
  run: 'live' | number
  channel: 'left' | 'right'
  kind: InputNoiseSeriesKind
  data: (number | null)[]
}

export interface InputNoiseRun {
  run: 'live' | number
  curves: InputNoiseCurves
}

/** A density in the axis's unit: dBV/√Hz as it is, or nV/√Hz. */
export function densityIn(display: Pick<InputNoiseDisplay, 'unit'>, dbv: number | null): number | null {
  if (dbv == null || !Number.isFinite(dbv)) return null
  return display.unit === 'nv' ? densityNv(dbv) : dbv
}

export function inputNoiseChartSeries(runs: readonly InputNoiseRun[], display: Readonly<InputNoiseDisplay>): { x: number[]; columns: InputNoiseColumn[] } {
  const xs = new Set<number>()
  for (const { curves } of runs) {
    for (const f of curves.columnHz) xs.add(f)
    for (const ch of [curves.left, curves.right]) for (const f of ch?.gainFreqHz ?? []) xs.add(f)
  }
  const x = [...xs].sort((a, b) => a - b)
  const index = new Map(x.map((f, i) => [f, i]))

  const columns: InputNoiseColumn[] = []
  for (const { run, curves } of runs) {
    for (const channel of ['left', 'right'] as const) {
      if ((channel === 'left' && !display.showLeft) || (channel === 'right' && !display.showRight)) continue
      const ch = curves[channel]
      if (!ch) continue

      const place = (freqs: readonly number[], values: readonly (number | null)[], map: (v: number | null) => number | null) => {
        const data: (number | null)[] = new Array(x.length).fill(null)
        freqs.forEach((f, i) => {
          data[index.get(f)!] = map(values[i] ?? null)
        })
        return data
      }

      const density = display.trace === 'input' ? ch.inputDbv : ch.outputDbv
      if (density.length > 0) columns.push({ run, channel, kind: 'density', data: place(curves.columnHz, density, (v) => densityIn(display, v)) })
      if (display.showFloor && run === 'live' && ch.floorDbv.length > 0)
        columns.push({ run, channel, kind: 'floor', data: place(curves.columnHz, ch.floorDbv, (v) => densityIn(display, v)) })
      if (display.showGain && ch.gainFreqHz.length > 0)
        columns.push({ run, channel, kind: 'gain', data: place(ch.gainFreqHz, ch.gainDb, (v) => (v != null && Number.isFinite(v) ? v : null)) })
    }
  }

  return { x, columns }
}

/** The extent of the density columns' values, or null when there are none. */
export function densityExtent(columns: readonly InputNoiseColumn[]): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const c of columns) {
    if (c.kind === 'gain') continue
    for (const v of c.data) {
      if (v == null) continue
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  return Number.isFinite(min) ? { min, max } : null
}

/** The density axis's window: fitted with a margin, or the display's own -- converted to nV when that is the unit. */
export function densityWindow(columns: readonly InputNoiseColumn[], display: Readonly<InputNoiseDisplay>): { min: number; max: number } {
  if (!display.yAuto) {
    return display.unit === 'nv'
      ? { min: densityNv(display.yBottom), max: densityNv(display.yTop) }
      : { min: display.yBottom, max: display.yTop }
  }
  const e = densityExtent(columns)
  if (display.unit === 'nv') {
    if (!e) return { min: 1, max: 100 }
    // Whole decades either side, a log axis being read in decades.
    return { min: 10 ** Math.floor(Math.log10(e.min)), max: 10 ** Math.ceil(Math.log10(e.max) + 1e-9) }
  }
  if (!e) return { min: -180, max: -120 }
  return { min: Math.floor((e.min - 3) / 10) * 10, max: Math.ceil((e.max + 3) / 10) * 10 }
}

/** The gain axis's window: fitted to the gain points with 10 dB steps. */
export function gainWindow(columns: readonly InputNoiseColumn[]): { min: number; max: number } {
  let min = Infinity
  let max = -Infinity
  for (const c of columns) {
    if (c.kind !== 'gain') continue
    for (const v of c.data) {
      if (v == null) continue
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  if (!Number.isFinite(min)) return { min: -10, max: 50 }
  return { min: Math.floor((min - 3) / 10) * 10, max: Math.ceil((max + 3) / 10) * 10 }
}
