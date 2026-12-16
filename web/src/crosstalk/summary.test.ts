import { describe, expect, it } from 'vitest'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { crosstalkReadings } from './readings'
import { labelledPoints, coverageNote, crosstalkBanner, directionBlocks, directionHeadline, pointLabel, spotRows, yOfDb } from './summary'

const BOX = { left: 40, right: 500, top: 10, bottom: 130 }

function trace(kind: ResponseTrace['kind'], points: [number, number][]): ResponseTrace {
  return { kind, freqHz: points.map((p) => p[0]), magnitudeMaxDb: points.map((p) => p[1]) } as unknown as ResponseTrace
}

/** The design's L→R: four floor-limited points, the highest −104.5 at 6.52 kHz. */
const ltr = () => trace('CrosstalkLeftToRight', [[19.04, -104.8], [1040, -128.8], [6520, -104.5], [20000, -108.8]])
const floors = [{ kind: 'CrosstalkLeftToRight' as const, freqHz: [19.04, 1040, 6520, 20000] }, { kind: 'CrosstalkRightToLeft' as const, freqHz: [19.04, 33.69] }]

describe('headline', () => {
  it('calls a floor-limited figure the highest bound, with its separation as a lower bound', () => {
    const r = crosstalkReadings(ltr(), { flooredHz: floors[0].freqHz })!
    expect(directionHeadline(r.worst)).toEqual({
      label: 'Crosstalk, highest bound',
      value: '−104.5',
      unit: 'dB',
      bound: '≤',
      detail: 'at 6.52 kHz · separation ≥ 104.5 dB',
    })
  })
  it('calls a measured figure the worst, with no bound mark', () => {
    const r = crosstalkReadings(ltr(), { flooredHz: [] })!
    const h = directionHeadline(r.worst)
    expect(h.label).toBe('Crosstalk, worst')
    expect(h.bound).toBeNull()
    expect(h.detail).toBe('at 6.52 kHz · separation 104.5 dB')
  })
})

describe('listed points', () => {
  it('lists the band ends and the point nearest 1 kHz, once each', () => {
    const rows = spotRows(crosstalkReadings(ltr(), { flooredHz: floors[0].freqHz }))
    expect(rows.map((r) => r.freqText)).toEqual(['19.04 Hz', '1.04 kHz', '20.0 kHz'])
    expect(rows.every((r) => r.bound === '≤')).toBe(true)
  })
  it('never prints one frequency under two names', () => {
    const two = trace('CrosstalkRightToLeft', [[19.04, -103.5], [33.69, -113.7]])
    const rows = spotRows(crosstalkReadings(two, { flooredHz: floors[1].freqHz }))
    expect(rows.map((r) => r.freqText)).toEqual(['19.04 Hz', '33.69 Hz'])
  })
  it('says why a direction has no 1 kHz row', () => {
    const two = trace('CrosstalkRightToLeft', [[19.04, -103.5], [33.69, -113.7]])
    expect(coverageNote(two, crosstalkReadings(two))).toBe('Only 2 points were measured in this direction, so there is no 1 kHz or band-end row.')
    const gap = trace('CrosstalkRightToLeft', [[20, -90], [30, -90], [40, -90]])
    expect(coverageNote(gap, crosstalkReadings(gap))).toMatch(/Nothing was measured near 1 kHz/)
    expect(coverageNote(ltr(), crosstalkReadings(ltr()))).toBeNull()
  })
})

describe('the banner', () => {
  it('concludes “no crosstalk above the floor” when every direction is floor-limited, with the separation it guarantees', () => {
    const blocks = directionBlocks([ltr(), trace('CrosstalkRightToLeft', [[19.04, -103.5], [33.69, -113.7]])], floors, BOX)
    const banner = crosstalkBanner(blocks, -20)!
    expect(banner.tone).toBe('green')
    expect(banner.title).toBe('No crosstalk found above the analyzer’s floor')
    // The weaker direction (R→L, −103.5) sets the separation.
    expect(banner.text).toContain('at least 103.5 dB')
    expect(banner.generator).toBe('−20.00 dBV')
  })
  it('quotes the worst measured figure when some point was not at the floor', () => {
    const blocks = directionBlocks([ltr()], [], BOX)
    const banner = crosstalkBanner(blocks, -20)!
    expect(banner.tone).toBe('slate')
    expect(banner.title).toContain('−104.5 dB')
  })
  it('is null with nothing measured', () => {
    expect(crosstalkBanner([], -20)).toBeNull()
  })
})

describe('the plot', () => {
  it('runs the level axis from just above the highest point to below the lowest, in tens', () => {
    const [block] = directionBlocks([ltr()], floors, BOX)
    expect(block.plot.topDb).toBe(-90)
    expect(block.plot.bottomDb).toBe(-140)
    expect(block.plot.yTicks).toEqual([-90, -100, -110, -120, -130, -140])
  })
  it('marks the worst point and the points at the floor', () => {
    const [block] = directionBlocks([ltr()], floors, BOX)
    expect(block.plot.points.filter((p) => p.isWorst)).toHaveLength(1)
    expect(block.plot.points.every((p) => p.floor)).toBe(true)
  })
  it('shades the band above the highest point as the level no point reached', () => {
    const [block] = directionBlocks([ltr()], floors, BOX)
    expect(block.plot.unreached).not.toBeNull()
    expect(block.plot.unreached!.y1).toBeLessThan(yOfDb(block.plot, BOX, -104.5))
  })
  it('puts 20 Hz on the left edge and 20 kHz on the right', () => {
    const [block] = directionBlocks([trace('CrosstalkLeftToRight', [[20, -100], [20000, -100]])], [], BOX)
    expect(block.plot.points[0].x).toBe(BOX.left)
    expect(block.plot.points[1].x).toBe(BOX.right)
  })
  it('labels a point in the plot’s own short form', () => {
    expect(pointLabel(19.04)).toBe('19 Hz')
    expect(pointLabel(6520)).toBe('6.52k')
    expect(pointLabel(20000)).toBe('20k')
  })
})

describe('plot labels', () => {
  it('labels the worst, then the ends, and leaves out any that would sit on another', () => {
    const pts = [10, 14, 20, 60, 120, 200].map((x, i) => ({ x, isWorst: i === 3 }))
    const set = labelledPoints(pts, 34)
    expect(set.has(3)).toBe(true) // the worst
    expect(set.has(0)).toBe(true) // the first end
    expect(set.has(1)).toBe(false) // 4 px from the first
    expect(set.has(5)).toBe(true) // the last end, 80 px from the worst
    const xs = [...set].map((i) => pts[i].x).sort((a, b) => a - b)
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(34)
  })
  it('says nothing about coverage while the run is still going', () => {
    const two = trace('CrosstalkRightToLeft', [[19.04, -103.5], [33.69, -113.7]])
    expect(directionBlocks([two], [], BOX, true)[0].note).toBeNull()
    expect(directionBlocks([two], [], BOX, false)[0].note).not.toBeNull()
  })
})
