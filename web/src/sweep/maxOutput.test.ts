import { describe, expect, it } from 'vitest'
import type { ThdSweepPoint } from '../api/client'
import {
  DEFAULT_MAX_OUTPUT_SPEC,
  findMaxOutput,
  formatMaxOutputInput,
  formatMaxOutputPower,
  formatMaxOutputVolt,
  maxOutputCriterionLabel,
  maxOutputSentence,
  maxOutputSpecFromStored,
  type MaxOutputSpec,
} from './maxOutput'

const LOAD = 8

/**
 * A point of a level sweep into an 8 Ω load with 20 dB of gain: the output is the generator plus the
 * gain, the power that voltage into the load, and the figures what the caller says.
 */
function point(generatorDbv: number, thdNPercent: number, overrides: Partial<ThdSweepPoint> = {}): ThdSweepPoint {
  const gainDb = overrides.gainDb ?? 20
  const fundamentalDbv = generatorDbv + gainDb
  const volt = Math.pow(10, fundamentalDbv / 20)
  return {
    freqHz: 1000,
    channel: 0,
    fundamentalDbv,
    gainDb,
    powerWatt: (volt * volt) / LOAD,
    thdPercent: thdNPercent / 2,
    thdNPercent,
    snrDb: 90,
    harmonicPercent: [0, 0, 0, 0],
    d6PlusPercent: 0,
    noisePercent: 0,
    generatorDbv,
    previewFft: null,
    previewScope: null,
    normalizedThdPercent: null,
    normalizedHarmonicPercent: null,
    normalizedD6PlusPercent: null,
    ...overrides,
  }
}

const ONE_PERCENT_THDN: MaxOutputSpec = { criterion: 'thdn', percent: 1 }

describe('findMaxOutput', () => {
  it('interpolates the crossing in log distortion against the drive in dB', () => {
    // 0.1 % at -20 dBV, 10 % at -10 dBV: a straight line on log-log, so 1 % is exactly half way.
    const result = findMaxOutput([point(-30, 0.05), point(-20, 0.1), point(-10, 10)], 0, ONE_PERCENT_THDN, 'Conventional')
    expect(result?.state).toBe('reached')
    if (result?.state !== 'reached') return
    expect(result.generatorDbv).toBeCloseTo(-15, 9)
    expect(result.outputDbv).toBeCloseTo(5, 9)
    // 5 dBV into 8 Ω, as the power interpolated in its own ratio space.
    const volt = Math.pow(10, 5 / 20)
    expect(result.powerWatt).toBeCloseTo((volt * volt) / LOAD, 9)
    expect(result.gainDb).toBeCloseTo(20, 9)
    expect(result.suspect).toBe(false)
  })

  it('takes the output at the same fraction, so a compressing gain is carried through rather than assumed', () => {
    // The top point has lost 3 dB of gain: the output is interpolated between what was measured,
    // not worked out from the gain at either end.
    const result = findMaxOutput([point(-20, 0.1), point(-10, 10, { gainDb: 17 })], 0, ONE_PERCENT_THDN, 'Conventional')
    if (result?.state !== 'reached') throw new Error('expected a crossing')
    expect(result.outputDbv).toBeCloseTo((0 + 7) / 2, 9)
    expect(result.gainDb).toBeCloseTo(18.5, 9)
  })

  it('looks for the rise after the cleanest point, so noise at the bottom of the run is not a crossing', () => {
    // THD+N falls out of the noise, bottoms out, then rises into the clip.
    const points = [point(-60, 30), point(-50, 5), point(-40, 0.5), point(-30, 0.05), point(-20, 0.1), point(-10, 10)]
    const result = findMaxOutput(points, 0, ONE_PERCENT_THDN, 'Conventional')
    if (result?.state !== 'reached') throw new Error('expected a crossing')
    expect(result.generatorDbv).toBeCloseTo(-15, 9)
  })

  it('reports the first crossing, not a later dip back under the threshold', () => {
    const points = [point(-30, 0.1), point(-20, 10), point(-15, 0.5), point(-10, 20)]
    const result = findMaxOutput(points, 0, ONE_PERCENT_THDN, 'Conventional')
    if (result?.state !== 'reached') throw new Error('expected a crossing')
    expect(result.generatorDbv).toBeCloseTo(-25, 9)
  })

  it('reads the points in drive order whatever order they arrived in', () => {
    const result = findMaxOutput([point(-10, 10), point(-30, 0.05), point(-20, 0.1)], 0, ONE_PERCENT_THDN, 'Conventional')
    if (result?.state !== 'reached') throw new Error('expected a crossing')
    expect(result.generatorDbv).toBeCloseTo(-15, 9)
  })

  it('is a lower bound at the last point when the run never reached the threshold', () => {
    const result = findMaxOutput([point(-30, 0.05), point(-20, 0.1), point(-10, 0.4)], 0, ONE_PERCENT_THDN, 'Conventional')
    expect(result).toMatchObject({ state: 'notReached', generatorDbv: -10, outputDbv: 10, highestPercent: 0.4 })
    expect(formatMaxOutputPower(result)).toBe('≥ 1.25 W')
    expect(formatMaxOutputVolt(result)).toBe('≥ 3.16 V')
  })

  it('has no figure when the run never got below the threshold', () => {
    const result = findMaxOutput([point(-30, 5), point(-20, 2), point(-10, 10)], 0, ONE_PERCENT_THDN, 'Conventional')
    expect(result).toEqual({ state: 'neverBelow', lowestPercent: 2 })
    expect(formatMaxOutputPower(result)).toBe('—')
    expect(maxOutputSentence(result, ONE_PERCENT_THDN)).toContain('never got below 1 % THD+N')
  })

  it('reads THD rather than THD+N when asked to', () => {
    // THD is half of THD+N in the fixture, so 1 % THD is where THD+N reads 2 %.
    const points = [point(-20, 0.2), point(-10, 20)]
    const thd = findMaxOutput(points, 0, { criterion: 'thd', percent: 1 }, 'Conventional')
    const thdn = findMaxOutput(points, 0, { criterion: 'thdn', percent: 2 }, 'Conventional')
    if (thd?.state !== 'reached' || thdn?.state !== 'reached') throw new Error('expected crossings')
    expect(thd.generatorDbv).toBeCloseTo(thdn.generatorDbv, 9)
  })

  it('reads one channel and skips points that carry no figure', () => {
    const points = [
      point(-20, 0.1),
      point(-15, Number.NaN),
      point(-10, 10),
      point(-20, 10, { channel: 1 }),
    ]
    const left = findMaxOutput(points, 0, ONE_PERCENT_THDN, 'Conventional')
    expect(left?.state).toBe('reached')
    expect(findMaxOutput(points, 1, ONE_PERCENT_THDN, 'Conventional')?.state).toBe('neverBelow')
    expect(findMaxOutput(points, 0, { criterion: 'thdn', percent: 0 }, 'Conventional')).toBeNull()
    expect(findMaxOutput([], 0, ONE_PERCENT_THDN, 'Conventional')).toBeNull()
  })

  it('says when a point either side of the crossing was flagged', () => {
    const result = findMaxOutput([point(-20, 0.1, { suspect: 1 }), point(-10, 10)], 0, ONE_PERCENT_THDN, 'Conventional')
    expect(result).toMatchObject({ state: 'reached', suspect: true })
    expect(maxOutputSentence(result, ONE_PERCENT_THDN)).toContain('flagged')
  })
})

describe('formatting', () => {
  it('writes the power, the output and the input the way the level axes do', () => {
    const result = findMaxOutput([point(-20, 0.1), point(-10, 10)], 0, ONE_PERCENT_THDN, 'Conventional')
    // 5 dBV = 1.778 V into 8 Ω = 0.395 W; the generator -15 dBV = 178 mV.
    expect(formatMaxOutputPower(result)).toBe('395 mW')
    expect(formatMaxOutputVolt(result)).toBe('1.78 V')
    expect(formatMaxOutputInput(result)).toBe('178 mV')
  })

  it('names the threshold as a datasheet writes it', () => {
    expect(maxOutputCriterionLabel(ONE_PERCENT_THDN)).toBe('1 % THD+N')
    expect(maxOutputCriterionLabel({ criterion: 'thd', percent: 0.5 })).toBe('0.5 % THD')
  })
})

describe('maxOutputSpecFromStored', () => {
  it('reads both fields, and falls back field by field to the base', () => {
    expect(maxOutputSpecFromStored({ chartMaxOutputCriterion: 'thd', chartMaxOutputPercent: 3 })).toEqual({ criterion: 'thd', percent: 3 })
    expect(maxOutputSpecFromStored({})).toEqual(DEFAULT_MAX_OUTPUT_SPEC)
    expect(maxOutputSpecFromStored({ chartMaxOutputCriterion: 'imd', chartMaxOutputPercent: -1 })).toEqual(DEFAULT_MAX_OUTPUT_SPEC)
    expect(maxOutputSpecFromStored({ chartMaxOutputPercent: 10 }, { criterion: 'thd', percent: 1 })).toEqual({ criterion: 'thd', percent: 10 })
  })
})
