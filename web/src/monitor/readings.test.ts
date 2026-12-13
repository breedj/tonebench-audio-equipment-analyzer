import { describe, expect, it } from 'vitest'
import type { MonitorChannelReading, MonitorPoint } from '../api/client'
import {
  formatFigure,
  formatSettle,
  monitorReadingRows,
  monitorSeries,
  MONITOR_METRICS,
  seriesReadings,
  type MonitorSeries,
} from './readings'

function reading(levelDbv: number | null, extra: Partial<MonitorChannelReading> = {}): MonitorChannelReading {
  return {
    levelDbv,
    frequencyHz: 1000,
    thdPercent: 0.1,
    thdNPercent: 0.11,
    snrDb: 100,
    h2Dbc: -60,
    h3Dbc: -80,
    noiseDbvPerRootHz: -150,
    ...extra,
  }
}

/** A warm-up: v(t) = final + d·e^(−t/τ), sampled every `stepS`. */
function warmUp(final: number, d: number, tauS: number, stepS: number, untilS: number): MonitorSeries {
  const t: number[] = []
  const v: number[] = []
  for (let s = 0; s <= untilS + 1e-9; s += stepS) {
    t.push(s)
    v.push(final + d * Math.exp(-s / tauS))
  }
  return { t, v }
}

describe('seriesReadings', () => {
  it('reads start, end, extremes and drift', () => {
    const r = seriesReadings({ t: [0, 5, 10], v: [-21, -19.5, -20] }, 0.1)
    expect(r).toMatchObject({ count: 3, start: -21, end: -20, min: -21, max: -19.5, drift: 1 })
  })

  it('settles where an exponential approach comes within the tolerance for good: τ·ln(d / tol)', () => {
    // One second readings of a 60 s warm-up from 1 dB low, run for half an hour so the last
    // reading is the final value to far better than the tolerance.
    const series = warmUp(-20, -1, 60, 1, 1800)
    const r = seriesReadings(series, 0.05)
    const expected = 60 * Math.log(1 / 0.05)
    // Readings are a second apart, so the answer is the first whole second past the closed form.
    expect(r.settleS).toBe(Math.ceil(expected))
  })

  it('has not settled while only the last reading is in the band', () => {
    expect(seriesReadings({ t: [0, 1, 2, 3], v: [0, 1, 2, 3] }, 0.5).settleS).toBeNull()
  })

  it('a flat series settled at the first reading', () => {
    expect(seriesReadings({ t: [0, 5, 10], v: [1, 1, 1] }, 0.01).settleS).toBe(0)
  })

  it('reads the drift rate per minute over the last window only', () => {
    // Flat for ten minutes, then a ramp of 0.1 per minute for the last five.
    const t: number[] = []
    const v: number[] = []
    for (let s = 0; s <= 900; s += 10) {
      t.push(s)
      v.push(s <= 600 ? 0 : ((s - 600) / 60) * 0.1)
    }
    expect(seriesReadings({ t, v }, 1, 300).driftPerMin).toBeCloseTo(0.1, 9)
    expect(seriesReadings({ t, v }, 1, 900).driftPerMin!).toBeLessThan(0.1)
  })

  it('an empty series reads nothing', () => {
    expect(seriesReadings({ t: [], v: [] }, 1)).toMatchObject({ count: 0, start: null, drift: null, settleS: null })
  })
})

describe('monitorSeries', () => {
  it('leaves out a reading without the figure, and an input that was not read', () => {
    const points: MonitorPoint[] = [
      { elapsedS: 0, left: reading(-20), right: null, inputRangeDbv: 0, suspect: false },
      { elapsedS: 5, left: reading(null), right: null, inputRangeDbv: 0, suspect: false },
      { elapsedS: 10, left: reading(-19.9), right: null, inputRangeDbv: 0, suspect: false },
    ]
    expect(monitorSeries(points, 'left', 'level')).toEqual({ t: [0, 10], v: [-20, -19.9] })
    expect(monitorSeries(points, 'right', 'level')).toEqual({ t: [], v: [] })
  })
})

describe('monitorReadingRows', () => {
  it('has a row per figure per input that has it, at that figure\'s tolerance', () => {
    const points: MonitorPoint[] = [
      { elapsedS: 0, left: reading(-20, { thdPercent: null }), right: null, inputRangeDbv: 0, suspect: false },
    ]
    const rows = monitorReadingRows(points, { level: 0.2 })
    expect(rows.map((r) => r.metric)).toEqual(MONITOR_METRICS.map((m) => m.id).filter((m) => m !== 'thd'))
    expect(rows.every((r) => r.channel === 'left')).toBe(true)
    expect(rows.find((r) => r.metric === 'level')!.tolerance).toBe(0.2)
    expect(rows.find((r) => r.metric === 'snr')!.tolerance).toBe(1)
  })
})

describe('formatting', () => {
  it('writes a figure in its own unit, with a dash for nothing', () => {
    expect(formatFigure(-20.0123, 'level')).toBe('-20.012 dBV')
    expect(formatFigure(0.05, 'level', true)).toBe('+0.050 dBV')
    expect(formatFigure(null, 'thd')).toBe('—')
  })

  it('writes a settle time in seconds, then minutes', () => {
    expect(formatSettle(null)).toBe('not yet')
    expect(formatSettle(42)).toBe('42 s')
    expect(formatSettle(180)).toBe('3 min')
    expect(formatSettle(185)).toBe('3 min 5 s')
  })
})
