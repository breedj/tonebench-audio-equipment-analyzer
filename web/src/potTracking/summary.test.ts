import { describe, expect, it } from 'vitest'
import type { PotTrackingBinJson } from '../api/client'
import { potTrackingReadings } from './readings'
import { directionWords, followedNote, leavesToleranceAt, plotX, potBanner, potPlot, potRecords, stepChips } from './summary'

const TOL = { toleranceDb: 1, downToDb: -60 }
const BOX = { left: 40, right: 740, top: 10, bottom: 190 }

/** The design's run: the seven steps, the error growing as the pot is turned down, followed to −84. */
function run(): PotTrackingBinJson[] {
  const steps: [number, number][] = [[0, 0], [-10, 0.01], [-20, 0.06], [-30, 0.21], [-40, 0.51], [-50, 0.96], [-60, 1.64], [-70, 2.1], [-84, 2.6]]
  return steps.map(([attenuationDb, meanErrorDb]) => ({ attenuationDb, meanErrorDb, minErrorDb: meanErrorDb - 0.05, maxErrorDb: meanErrorDb + 0.05, count: 3 }))
}

describe('where the curve leaves the tolerance', () => {
  it('interpolates between the bin inside and the bin outside: ≈ −50.6 dB for the design’s run', () => {
    // 0.96 at −50 and 1.64 at −60: the 1.00 crossing is 0.04/0.68 of the way down.
    expect(leavesToleranceAt(run(), TOL)).toBeCloseTo(-50.59, 2)
  })
  it('is null when nothing in the range is outside, however far the curve goes beyond it', () => {
    const inside = run().map((b) => (b.attenuationDb >= -60 ? { ...b, meanErrorDb: 0.3 } : b))
    expect(leavesToleranceAt(inside, TOL)).toBeNull()
  })
  it('reads the negative side the same way', () => {
    const bins = [{ attenuationDb: 0, meanErrorDb: 0, minErrorDb: 0, maxErrorDb: 0, count: 1 }, { attenuationDb: -10, meanErrorDb: -2, minErrorDb: -2, maxErrorDb: -2, count: 1 }]
    expect(leavesToleranceAt(bins, TOL)).toBeCloseTo(-5, 6)
  })
})

describe('the banner', () => {
  it('says how far down it tracked against the target, and which channel ends up louder', () => {
    const readings = potTrackingReadings(run(), TOL)
    const b = potBanner(readings, run(), TOL)
    expect(b.tone).toBe('red')
    expect(b.word).toBe('Fail')
    expect(b.title).toBe('Tracks within ±1 dB down to ≈ −50.6 dB — the target was −60.0 dB')
    expect(b.detail).toBe('Largest error +1.64 dB at −60.0 dB · left gets louder than right the further the pot is turned down')
  })
  it('passes with a green banner that names the whole range', () => {
    const good = run().map((b) => ({ ...b, meanErrorDb: 0.1 }))
    const b = potBanner(potTrackingReadings(good, TOL), good, TOL)
    expect(b.tone).toBe('green')
    expect(b.title).toBe('Tracks within ±1 dB all the way down to −60.0 dB')
  })
  it('is amber, and not a pass, when the curve stopped short of the target', () => {
    const short = run().filter((b) => b.attenuationDb >= -40).map((b) => ({ ...b, meanErrorDb: 0.1 }))
    const b = potBanner(potTrackingReadings(short, TOL), short, TOL)
    expect(b.tone).toBe('amber')
    expect(b.word).toBe('Not reached')
  })
})

describe('the steps', () => {
  it('colours an error red only where it is judged, green within half the tolerance, plain between', () => {
    const chips = stepChips(potTrackingReadings(run(), TOL), TOL)
    expect(chips.map((c) => c.tone)).toEqual(['ok', 'ok', 'ok', 'ok', 'plain', 'plain', 'bad'])
    expect(chips[6].value).toBe('+1.64')
    expect(chips[0].label).toBe('0 dB')
    expect(chips[1].label).toBe('−10 dB')
  })
  it('never reddens a step below the target, which is followed and not judged', () => {
    const chips = stepChips(potTrackingReadings(run(), { toleranceDb: 1, downToDb: -40 }), { toleranceDb: 1, downToDb: -40 })
    expect(chips[5].tone).not.toBe('ok')
    expect(chips[6].tone).not.toBe('bad')
  })
  it('leaves a step the curve has no bin for as no chip value', () => {
    const only = [run()[0]]
    const chips = stepChips(potTrackingReadings(only, TOL), TOL)
    expect(chips[3]).toMatchObject({ value: '—', unit: '', tone: 'none' })
  })
})

describe('the plot', () => {
  it('runs the x axis to the next ten below the deepest thing drawn, and the y to the error with a margin', () => {
    const plot = potPlot(run(), TOL, potTrackingReadings(run(), TOL), BOX)!
    expect(plot.toDb).toBe(-90)
    expect(plot.yMaxDb).toBe(3)
    expect(plot.xTicks).toEqual([0, -10, -20, -30, -40, -50, -60, -70, -80, -90])
  })
  it('puts 0 dB on the left edge and the tolerance band’s right edge on the target', () => {
    const plot = potPlot(run(), TOL, potTrackingReadings(run(), TOL), BOX)!
    expect(plotX(plot, BOX, 0)).toBe(BOX.left)
    expect(plot.band.x1).toBeCloseTo(plotX(plot, BOX, -60), 6)
    expect(plot.followedBeyond!.x1).toBeCloseTo(plotX(plot, BOX, -84), 6)
  })
  it('draws no followed-beyond stretch when the curve ends at the target', () => {
    const bins = run().filter((b) => b.attenuationDb >= -60)
    const plot = potPlot(bins, TOL, potTrackingReadings(bins, TOL), BOX)!
    expect(plot.followedBeyond).toBeNull()
  })
  it('marks the crossing on the tolerance line', () => {
    const plot = potPlot(run(), TOL, potTrackingReadings(run(), TOL), BOX)!
    expect(plot.leave).not.toBeNull()
    expect(plot.leave!.y).toBeCloseTo(plot.band.yTop, 6)
  })
  it('is null with no bins', () => {
    expect(potPlot([], TOL, potTrackingReadings([], TOL), BOX)).toBeNull()
  })
})

describe('the run', () => {
  it('counts the records that landed on the curve and the ones missing', () => {
    expect(potRecords({ validCount: 140, pointCount: 144, discardedRecords: 2 })).toMatchObject({ valid: 140, total: 144, missing: 4, discarded: 2 })
    expect(potRecords({ validCount: 0, pointCount: 0, discardedRecords: 0 }).fraction).toBe(0)
  })
  it('says what Followed to means for the verdict', () => {
    expect(followedNote(potTrackingReadings(run(), TOL), TOL)).toBe('tracked past the target, not judged there')
    expect(followedNote(potTrackingReadings(run().filter((b) => b.attenuationDb >= -40), TOL), TOL)).toBe('stopped short of the target')
  })
  it('words the direction of the error, and nothing for none', () => {
    expect(directionWords(1.2)).toContain('left gets louder')
    expect(directionWords(-1.2)).toContain('right gets louder')
    expect(directionWords(0)).toBe('')
  })
})
