import { describe, expect, it } from 'vitest'
import { nearestIndexOnScreen } from './nearestOnScreen'

/** A 1000 px log axis over 10 Hz – 100 kHz, as the THD-vs-frequency chart draws one. */
const logPx = (x: number) => ((Math.log10(x) - 1) / 4) * 1000
const linPx = (x: number) => x

describe('nearestIndexOnScreen', () => {
  it('picks the neighbour nearer on screen on a log axis, where nearest by value leans low', () => {
    const xs = [100, 1000]
    const at400 = logPx(400) // log 400 is past half way between log 100 and log 1000
    expect(nearestIndexOnScreen(xs, at400, logPx, 1000)).toBe(1)
    // What uPlot's cursor.idx answered: 400 is 300 from 100 and 600 from 1000.
    expect(Math.abs(400 - 100) < Math.abs(400 - 1000)).toBe(true)
  })

  it('picks the point under the pointer exactly, and the plain nearest on a linear axis', () => {
    const xs = [19.04, 21.97, 25.39, 30.76]
    for (let i = 0; i < xs.length; i++) expect(nearestIndexOnScreen(xs, logPx(xs[i]!), logPx, 1000)).toBe(i)
    expect(nearestIndexOnScreen([0, 10, 20], 14, linPx, 100)).toBe(1)
    expect(nearestIndexOnScreen([0, 10, 20], 16, linPx, 100)).toBe(2)
  })

  it('pins nothing off the plot, and never a point a zoom has put off screen', () => {
    expect(nearestIndexOnScreen([100, 1000], -10, logPx, 1000)).toBe(-1)
    expect(nearestIndexOnScreen([100, 1000], 1200, logPx, 1000)).toBe(-1)
    expect(nearestIndexOnScreen([], 500, logPx, 1000)).toBe(-1)
    // Zoomed so 10 kHz is off the right edge (1500 px): the only candidate is 100 Hz, wherever the pointer is.
    const zoomed = (x: number) => logPx(x) * 2
    expect(nearestIndexOnScreen([100, 10000], 990, zoomed, 1000)).toBe(0)
  })
})
