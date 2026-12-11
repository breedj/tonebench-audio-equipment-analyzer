import { describe, expect, it } from 'vitest'
import { sparkGeometry, sparkValue } from './spark'

describe('sparkValue', () => {
  it('plots a reading with a bar at the bar’s level, so a percentage is on a log scale', () => {
    expect(sparkValue({ label: 'THD %', value: '0.00100 %', bar: { value: -100, scale: 'ratio', unit: 'dB' } })).toEqual({ value: -100, log: false, minSpan: 1 })
  })

  it('reads a frequency in Hz on a log scale, kHz turned back into Hz', () => {
    expect(sparkValue({ label: 'Freq Hz', value: '27.832 Hz' })).toEqual({ value: 27.832, log: true })
    expect(sparkValue({ label: 'Cursor Hz', value: '1.04 kHz' })).toEqual({ value: 1040, log: true })
  })

  it('has no value for n/a, a dash or a missing tile — a gap, never a zero', () => {
    expect(sparkValue({ label: 'SNR dB', value: 'n/a', caveat: 'no' })).toBeNull()
    expect(sparkValue({ label: 'Gain dB', value: '—' })).toBeNull()
    expect(sparkValue(undefined)).toBeNull()
  })
})

describe('sparkGeometry', () => {
  it('spans the width, puts the lowest at the bottom and the highest at the top', () => {
    const g = sparkGeometry([{ value: 1, log: false }, { value: 3, log: false }, { value: 2, log: false }], 100, 20, 0)
    expect(g.points.map((p) => p && [p.x, p.y])).toEqual([[0, 20], [50, 0], [100, 10]])
    expect(g.path).toBe('M0.0 20.0L50.0 0.0L100.0 10.0')
  })

  it('breaks the line at a gap rather than joining across it', () => {
    const g = sparkGeometry([{ value: 1, log: false }, null, { value: 2, log: false }, { value: 3, log: false }], 30, 10, 0)
    expect(g.points[1]).toBeNull()
    expect(g.path.split('M')).toHaveLength(3)
  })

  it('draws a flat series through the middle, and a frequency on a log scale', () => {
    expect(sparkGeometry([{ value: 5, log: false }, { value: 5, log: false }], 10, 20, 0).points.map((p) => p?.y)).toEqual([10, 10])
    const decades = sparkGeometry([{ value: 10, log: true }, { value: 100, log: true }, { value: 1000, log: true }], 100, 20, 0)
    expect(decades.points[1]?.y).toBe(10)
  })

  // A level steady to a few hundredths of a dB is a flat line, not a swing across the whole height.
  it('draws a series that hardly moves as nearly flat, the height standing for at least its least span', () => {
    const steady = [-14.0, -14.03, -13.98, -14.01].map((value) => ({ value, log: false, minSpan: 1 }))
    const ys = sparkGeometry(steady, 100, 20, 0).points.map((p) => p!.y)
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(20 * 0.06)
    const moving = [-14, -20, -8].map((value) => ({ value, log: false, minSpan: 1 }))
    const ys2 = sparkGeometry(moving, 100, 20, 0).points.map((p) => p!.y)
    expect(Math.max(...ys2) - Math.min(...ys2)).toBe(20)
  })

  it('has nothing to draw with no finite value', () => {
    expect(sparkGeometry([null, null], 10, 10).path).toBe('')
  })
})
