import type { CmrrCurves } from '../api/client'
import type { CmrrDisplay } from './display'
import { cmrrPoints } from './readings'

/**
 * The CMRR chart's columns: one x array, the union of every run's frequencies, and per run and
 * input either the rejection (plus its lower-bound points, drawn as markers on their own series) or
 * the two gains -- each null where its own run has no value.
 */

export type CmrrSeriesKind = 'cmrr' | 'bound' | 'differential' | 'commonMode'

export interface CmrrColumn {
  /** 'live', or a stored result's id. */
  run: 'live' | number
  channel: 'left' | 'right'
  kind: CmrrSeriesKind
  data: (number | null)[]
}

export interface CmrrRun {
  run: 'live' | number
  curves: CmrrCurves
}

export function cmrrChartSeries(runs: readonly CmrrRun[], display: Readonly<CmrrDisplay>): { x: number[]; columns: CmrrColumn[] } {
  const xs = new Set<number>()
  for (const { curves } of runs) for (const f of curves.freqHz) xs.add(f)
  const x = [...xs].sort((a, b) => a - b)
  const index = new Map(x.map((f, i) => [f, i]))

  const columns: CmrrColumn[] = []
  for (const { run, curves } of runs) {
    for (const channel of ['left', 'right'] as const) {
      if ((channel === 'left' && !display.showLeft) || (channel === 'right' && !display.showRight)) continue
      const ch = curves[channel]
      if (!ch) continue

      const place = (values: readonly (number | null)[]) => {
        const data: (number | null)[] = new Array(x.length).fill(null)
        curves.freqHz.forEach((f, i) => {
          const v = values[i]
          data[index.get(f)!] = v != null && Number.isFinite(v) ? v : null
        })
        return data
      }

      if (display.trace === 'cmrr') {
        const points = cmrrPoints(ch)
        columns.push({ run, channel, kind: 'cmrr', data: place(points.map((p) => p?.db ?? null)) })
        if (points.some((p) => p?.bound)) columns.push({ run, channel, kind: 'bound', data: place(points.map((p) => (p?.bound ? p.db : null))) })
      } else {
        columns.push({ run, channel, kind: 'differential', data: place(ch.differentialGainDb) })
        columns.push({ run, channel, kind: 'commonMode', data: place(ch.commonModeGainDb) })
      }
    }
  }

  return { x, columns }
}

/** The dB axis's window: fitted in 10 dB steps with a margin, or the display's own. */
export function cmrrWindow(columns: readonly CmrrColumn[], display: Readonly<CmrrDisplay>): { min: number; max: number } {
  if (!display.yAuto) return { min: display.yBottom, max: display.yTop }
  let min = Infinity
  let max = -Infinity
  for (const c of columns) {
    for (const v of c.data) {
      if (v == null) continue
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  if (!Number.isFinite(min)) return display.trace === 'cmrr' ? { min: 0, max: 120 } : { min: -120, max: 20 }
  return { min: Math.floor((min - 5) / 10) * 10, max: Math.ceil((max + 5) / 10) * 10 }
}
