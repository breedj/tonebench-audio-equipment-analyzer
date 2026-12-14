import type { WowFlutterChannel } from '../api/client'
import type { WowFlutterDisplay } from './display'

/**
 * The wow and flutter chart's columns, for either view: one x array -- the union of every run's
 * times, or of every run's spectrum grid -- and per run and input either the deviation's min / max
 * outline or the spectrum, each null where its own run has no value.
 */

export type WowFlutterSeriesKind = 'max' | 'min' | 'spectrum'

export interface WowFlutterColumn {
  /** 'live', or a stored result's id. */
  run: 'live' | number
  channel: 'left' | 'right'
  kind: WowFlutterSeriesKind
  data: (number | null)[]
}

export interface WowFlutterRun {
  run: 'live' | number
  left: WowFlutterChannel | null
  right: WowFlutterChannel | null
}

export function wowFlutterChartSeries(
  runs: readonly WowFlutterRun[],
  display: Readonly<WowFlutterDisplay>,
): { x: number[]; columns: WowFlutterColumn[] } {
  const spectrum = display.view === 'spectrum'
  const drawn = (channel: 'left' | 'right') => (channel === 'left' ? display.showLeft : display.showRight)

  const xs = new Set<number>()
  for (const r of runs)
    for (const channel of ['left', 'right'] as const) {
      const ch = r[channel]
      if (!ch || !drawn(channel)) continue
      for (const v of spectrum ? ch.spectrumHz : ch.timeS) xs.add(v)
    }
  const x = [...xs].sort((a, b) => a - b)
  const index = new Map(x.map((v, i) => [v, i]))

  const columns: WowFlutterColumn[] = []
  for (const r of runs) {
    for (const channel of ['left', 'right'] as const) {
      const ch = r[channel]
      if (!ch || !drawn(channel)) continue

      const place = (at: readonly number[], values: readonly (number | null)[]) => {
        const data: (number | null)[] = new Array(x.length).fill(null)
        at.forEach((v, i) => {
          const value = values[i]
          data[index.get(v)!] = value != null && Number.isFinite(value) ? value : null
        })
        return data
      }

      if (spectrum) {
        columns.push({ run: r.run, channel, kind: 'spectrum', data: place(ch.spectrumHz, ch.spectrumPercent) })
      } else {
        columns.push({ run: r.run, channel, kind: 'max', data: place(ch.timeS, display.weighted ? ch.weightedMax : ch.unweightedMax) })
        columns.push({ run: r.run, channel, kind: 'min', data: place(ch.timeS, display.weighted ? ch.weightedMin : ch.unweightedMin) })
      }
    }
  }

  return { x, columns }
}

/** A 1-2-5 step at or above `v`, so a fitted axis lands on a figure a reader can count in. */
export function niceCeiling(v: number): number {
  if (!(v > 0)) return 0
  const decade = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * decade >= v * (1 - 1e-9)) return m * decade
  return 10 * decade
}

/**
 * The chart's window. The deviation is signed and centred on zero, so its axis is symmetric:
 * fitted to the largest excursion on a 1-2-5 step, or the display's own ±. The spectrum runs from
 * zero, a line's peak deviation being a magnitude.
 */
export function wowFlutterWindow(
  x: readonly number[],
  columns: readonly WowFlutterColumn[],
  display: Readonly<WowFlutterDisplay>,
): { xMin: number; xMax: number; yMin: number; yMax: number } {
  let peak = 0
  for (const c of columns) for (const v of c.data) if (v != null && Math.abs(v) > peak) peak = Math.abs(v)

  if (display.view === 'spectrum') {
    const top = display.spectrumAuto ? niceCeiling(peak * 1.1) || display.spectrumTopPercent : display.spectrumTopPercent
    return { xMin: display.freqFromHz, xMax: display.freqToHz, yMin: 0, yMax: top }
  }

  const span = display.yAuto ? niceCeiling(peak * 1.1) || display.yPercent : display.yPercent
  const xMax = x.length > 0 ? x[x.length - 1] : 1
  return { xMin: 0, xMax: xMax > 0 ? xMax : 1, yMin: -span, yMax: span }
}
