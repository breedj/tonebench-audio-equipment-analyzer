import { describe, expect, it } from 'vitest'
import type { MonitorChannelReading, MonitorPoint } from '../api/client'
import { columnExtent, monitorChartSeries, paddedWindow, timeUnitFor } from './series'

function reading(levelDbv: number, thd = 0.1): MonitorChannelReading {
  return { levelDbv, frequencyHz: 1000, thdPercent: thd, thdNPercent: thd, snrDb: 100, h2Dbc: -60, h3Dbc: -80, noiseDbvPerRootHz: -150 }
}

function point(t: number, left: number, right: number | null, range = 0, suspect = false): MonitorPoint {
  return { elapsedS: t, left: reading(left), right: right === null ? null : reading(right), inputRangeDbv: range, suspect }
}

describe('monitorChartSeries', () => {
  it('puts every run on one sorted time axis, null where a run has no reading', () => {
    const s = monitorChartSeries({
      live: [point(0, -21, -20), point(5, -20.5, -20)],
      stored: [{ id: 7, points: [point(2.5, -22, null)] }],
      metric: 'level',
      metric2: null,
      showLeft: true,
      showRight: true,
    })
    expect(s.x).toEqual([0, 2.5, 5])
    expect(s.columns.map((c) => [c.run, c.channel, c.axis])).toEqual([
      ['live', 'left', 'y'],
      ['live', 'right', 'y'],
      [7, 'left', 'y'],
    ])
    expect(s.columns[0].data).toEqual([-21, null, -20.5])
    expect(s.columns[2].data).toEqual([null, -22, null])
  })

  it('draws a second figure on the right axis for the live run only', () => {
    const s = monitorChartSeries({
      live: [point(0, -21, null)],
      stored: [{ id: 7, points: [point(0, -22, null)] }],
      metric: 'level',
      metric2: 'thd',
      showLeft: true,
      showRight: true,
    })
    expect(s.columns.map((c) => [c.run, c.metric, c.axis])).toEqual([
      ['live', 'level', 'y'],
      ['live', 'thd', 'y2'],
      [7, 'level', 'y'],
    ])
  })

  it('marks suspect readings and every range step', () => {
    const s = monitorChartSeries({
      live: [point(0, -20, null, 0), point(5, -20, null, 0, true), point(10, -20, null, 6), point(15, -20, null, 6)],
      stored: [],
      metric: 'level',
      metric2: null,
      showLeft: true,
      showRight: false,
    })
    expect(s.suspect).toEqual([1])
    expect(s.rangeSteps).toEqual([{ atS: 10, rangeDbv: 6 }])
  })
})

describe('windows', () => {
  it('pads an extent and gives a steady reading a height', () => {
    expect(paddedWindow({ min: -20, max: -20 }, 0.1)).toEqual({ min: -20.06, max: -19.94 })
    const w = paddedWindow({ min: 0, max: 10 }, 0.1)
    expect(w.min).toBeCloseTo(-1, 12)
    expect(w.max).toBeCloseTo(11, 12)
    expect(columnExtent([], 'y')).toBeNull()
  })

  it('reads time in seconds, minutes or hours by the run\'s length', () => {
    expect(timeUnitFor(60).unit).toBe('s')
    expect(timeUnitFor(1800).unit).toBe('min')
    expect(timeUnitFor(4 * 3600).unit).toBe('h')
  })
})
