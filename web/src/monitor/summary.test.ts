import { describe, expect, it } from 'vitest'
import type { MonitorPoint } from '../api/client'
import { channelSettled, monitorTabGroups, sparkline, tabFigure } from './summary'

/** A run of readings: the left level climbs and then holds, the right holds from the start. */
function points(count = 20, leftOf = (i: number) => -20 - 1 / (1 + i)): MonitorPoint[] {
  return Array.from({ length: count }, (_, i) => ({
    elapsedS: i * 5,
    suspect: false,
    left: { levelDbv: leftOf(i), frequencyHz: 1000.488, thdPercent: 0.01, thdNPercent: 0.02, snrDb: 90, h2Dbc: -100, h3Dbc: -110, noiseDbvPerRootHz: -146 },
    right: { levelDbv: -20, frequencyHz: 1000.488, thdPercent: 0.01, thdNPercent: 0.02, snrDb: 90, h2Dbc: -100, h3Dbc: -110, noiseDbvPerRootHz: -146 },
  })) as unknown as MonitorPoint[]
}

describe('tabFigure', () => {
  it('prints a drift as a number with an arrow and the difference’s unit', () => {
    expect(tabFigure(0.261, 'level', true)).toEqual({ text: '0.261', unit: 'dB', direction: 'up' })
    expect(tabFigure(-0.4701, 'thd', true)).toEqual({ text: '0.4701', unit: '%', direction: 'down' })
  })
  it('prints a drift that rounds to nothing as a plain 0 with no arrow, never −0.000', () => {
    expect(tabFigure(-0.0004, 'level', true)).toEqual({ text: '0', unit: 'dB', direction: 'none' })
    expect(tabFigure(0, 'frequency', true)!.direction).toBe('none')
  })
  it('prints a plain reading with a true minus in its own unit and no arrow', () => {
    expect(tabFigure(-20.672, 'level')).toEqual({ text: '−20.672', unit: 'dBV', direction: 'none' })
    expect(tabFigure(1000.488, 'frequency')!.unit).toBe('Hz')
  })
  it('is null for an absent figure', () => {
    expect(tabFigure(null, 'level')).toBeNull()
    expect(tabFigure(NaN, 'level')).toBeNull()
  })
})

describe('sparkline', () => {
  it('never draws a figure finer than its tolerance: a settled wander is a flat line', () => {
    const flat = sparkline([-20, -20.001, -19.999, -20], 0.05, 80, 28)
    const ys = flat.dots.map((d) => d.y)
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1)
  })
  it('draws a real climb across the box, the newest point on top', () => {
    const rising = sparkline([0, 1, 2, 3, 4], 0.05, 80, 28)
    expect(rising.dots[0].y).toBeGreaterThan(rising.dots[4].y)
    expect(rising.last).toEqual(rising.dots[4])
  })
  it('keeps the first and last of a long run and a few dozen points between', () => {
    const long = Array.from({ length: 500 }, (_, i) => i)
    const s = sparkline(long, 0.05, 80, 28)
    expect(s.dots.length).toBe(24)
    expect(s.dots[0].x).toBeLessThan(s.dots[23].x)
  })
  it('is empty for no readings and a single dot for one', () => {
    expect(sparkline([], 1, 80, 28).path).toBe('')
    expect(sparkline([5], 1, 80, 28).dots).toHaveLength(1)
  })
})

describe('the table', () => {
  it('groups the readings by figure, one row per input', () => {
    const groups = monitorTabGroups(points(), {})
    expect(groups[0].label).toBe('Level')
    expect(groups[0].rows.map((r) => r.channel)).toEqual(['left', 'right'])
  })
  it('narrows to one input when asked', () => {
    const groups = monitorTabGroups(points(), {}, 'right')
    expect(groups.every((g) => g.rows.length === 1 && g.rows[0].channel === 'right')).toBe(true)
  })
  it('leaves out the range of a figure that never moved', () => {
    const groups = monitorTabGroups(points(), {})
    expect(groups[0].rows[1].range).toBeNull()
    expect(groups[0].rows[0].range).toMatch(/…/)
  })
  it('carries the tolerance the figure is judged against', () => {
    const groups = monitorTabGroups(points(), { level: 0.02 })
    expect(groups[0].rows[0].tolerance!.text).toBe('±0.02')
  })
})

describe('the settled line', () => {
  it('counts the figures settled and names the ones still moving', () => {
    // Level climbs 1 dB and is still moving at 20 readings; everything else is flat.
    const groups = monitorTabGroups(points(20, (i) => -30 + i * 0.5), {})
    const summary = channelSettled(groups)
    const left = summary.find((s) => s.channel === 'left')!
    const right = summary.find((s) => s.channel === 'right')!
    expect(left.total).toBe(8)
    expect(left.moving).toEqual(['Level'])
    expect(left.settled).toBe(7)
    expect(right.moving).toEqual([])
    expect(right.settled).toBe(8)
  })
})
