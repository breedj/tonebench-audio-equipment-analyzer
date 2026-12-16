import { describe, expect, it } from 'vitest'
import type { CmrrCurves } from '../api/client'
import { formatCmrr } from './readings'
import {
  cmrrBarFraction,
  cmrrFall,
  cmrrFloorSummary,
  cmrrPlot,
  cmrrScaleDb,
  cmrrValidity,
  median,
  worstNote,
} from './summary'

const BOX = { left: 40, right: 740, top: 10, bottom: 110 }

/** The design's valid run: a floor-limited low end, a plateau near 72, a fall above 2.5 kHz to 58. */
function valid(): CmrrCurves {
  const freqHz = [20, 35, 50, 70, 100, 1000, 2500, 5000, 10000, 18600]
  const cmrr = [90, 90, 90, 80, 74, 71.8, 69, 64, 60.2, 58.3]
  const bound = [true, true, true, false, false, false, false, false, false, false]
  return {
    freqHz,
    left: { differentialGainDb: cmrr.map(() => 0), commonModeGainDb: cmrr.map((c) => -c), floored: bound },
    right: null,
  }
}

/** The design's invalid run: the same wiring driven twice, so CMRR is about zero and a hair negative. */
function invalid(): CmrrCurves {
  return {
    freqHz: [20, 51.3, 1000, 10000],
    left: { differentialGainDb: [0, 0.01, 0, 0], commonModeGainDb: [0.02, 0.03, -0.04, 0.01], floored: [false, false, false, false] },
    right: null,
  }
}

describe('cmrrValidity', () => {
  it('reads a run whose median is under 6 dB as the same wiring driven twice', () => {
    expect(cmrrValidity(invalid(), 'left').state).toBe('invalid')
  })
  it('reads a real rejection as valid, with the spread in words', () => {
    const v = cmrrValidity(valid(), 'left')
    expect(v.state).toBe('valid')
    expect(v.spreadText).toBe('differential and common-mode steps differ by 58–90 dB')
  })
  it('says none for an input that was not read', () => {
    expect(cmrrValidity(valid(), 'right').state).toBe('none')
    expect(cmrrValidity(null, 'left').state).toBe('none')
  })
  it('takes the median of an even count as the mean of the middle two', () => {
    expect(median([1, 5, 9, 3])).toBe(4)
    expect(median([])).toBeNull()
  })
})

describe('zero is printed as 0.0, never -0.0', () => {
  it('rounds a hair under zero to a plain zero', () => {
    expect(formatCmrr({ db: -0.04, bound: false })).toBe('0.0 dB')
    expect(formatCmrr({ db: -0.06, bound: false })).toBe('-0.1 dB')
  })
})

describe('bars', () => {
  it('share a scale of 100, or the next 20 above the best reading', () => {
    expect(cmrrScaleDb(valid(), 'left')).toBe(100)
    const high: CmrrCurves = { freqHz: [1000], left: { differentialGainDb: [0], commonModeGainDb: [-103], floored: [false] }, right: null }
    expect(cmrrScaleDb(high, 'left')).toBe(120)
  })
  it('clamp to the bar and draw nothing for a missing or negative figure', () => {
    expect(cmrrBarFraction(50, 100)).toBe(0.5)
    expect(cmrrBarFraction(150, 100)).toBe(1)
    expect(cmrrBarFraction(-3, 100)).toBe(0)
    expect(cmrrBarFraction(null, 100)).toBe(0)
  })
})

describe('the fall above the knee', () => {
  it('finds where the rejection drops 3 dB under its best and the slope to the worst point', () => {
    const fall = cmrrFall(valid(), 'left')
    expect(fall).not.toBeNull()
    // Best measured is 80 at 70 Hz; the first point 3 dB under it is 74 at 100 Hz.
    expect(fall!.kneeHz).toBe(100)
    const expected = (74 - 58.3) / Math.log2(18600 / 100)
    expect(fall!.dbPerOctave).toBeCloseTo(expected, 6)
  })
  it('is null when the curve does not fall', () => {
    const flat: CmrrCurves = { freqHz: [100, 1000, 10000], left: { differentialGainDb: [0, 0, 0], commonModeGainDb: [-70, -70, -69], floored: [false, false, false] }, right: null }
    expect(cmrrFall(flat, 'left')).toBeNull()
  })
  it('words the note with and without a fall', () => {
    expect(worstNote(18600, { kneeHz: 2500, dbPerOctave: 6.1 })).toBe('at 18.6 kHz · falls ~6 dB/oct above 2.5 kHz')
    expect(worstNote(1000, null)).toBe('at 1 kHz')
  })
})

describe('the floor-limited count', () => {
  it('says where the residual sat at the floor when it is the low end', () => {
    const s = cmrrFloorSummary(valid(), 'left')
    expect(s.count).toBe(3)
    expect(s.total).toBe(10)
    expect(s.note).toBe('below 70 Hz the residual sat at the noise floor; shown as ≥')
  })
  it('says no point reached the floor when none did', () => {
    const s = cmrrFloorSummary(invalid(), 'left')
    expect(s.count).toBe(0)
    expect(s.note).toBe('no point reached the noise floor')
  })
})

describe('the plot', () => {
  it('places points on a log axis from 20 Hz and finds the worst measured one', () => {
    const plot = cmrrPlot(valid(), 'left', BOX, 100)!
    expect(plot.points[0].x).toBeCloseTo(BOX.left, 6)
    expect(plot.points[plot.points.length - 1].x).toBeLessThan(BOX.right)
    expect(plot.points[plot.worst].db).toBeCloseTo(58.3, 6)
    // A floor-limited point is never the worst, which would quote the analyzer's floor as the DUT's weakest.
    expect(plot.points.filter((p) => p.bound)).toHaveLength(3)
  })
  it('clamps a point below zero to the axis rather than drawing it under it', () => {
    const plot = cmrrPlot(invalid(), 'left', BOX, 100)!
    for (const p of plot.points) expect(p.y).toBeLessThanOrEqual(BOX.bottom)
  })
  it('is null for an input that was not read', () => {
    expect(cmrrPlot(valid(), 'right', BOX, 100)).toBeNull()
  })
})

import { warningWithoutNotRecabled } from './summary'

describe('the run warning under an invalid-run banner', () => {
  const note = "The left input's CMRR is about 0 dB across the sweep, which is what the same wiring driven twice reads: were the DUT's hot and cold tied together before Continue?"
  it('drops the sentence the banner already says and keeps the rest', () => {
    const floor = 'On the left input, the common-mode points at 20 Hz read within 10 dB of the input’s own floor, so the CMRR there is at least what is shown.'
    expect(warningWithoutNotRecabled(`${note} ${floor}`, 'left')).toBe(floor)
  })
  it('is null when that was all there was, and leaves the other input’s note alone', () => {
    expect(warningWithoutNotRecabled(note, 'left')).toBeNull()
    expect(warningWithoutNotRecabled(note, 'right')).toBe(note)
    expect(warningWithoutNotRecabled(null, 'left')).toBeNull()
  })
})
