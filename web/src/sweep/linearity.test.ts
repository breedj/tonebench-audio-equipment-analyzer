import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ThdSweepPoint } from '../api/client'
import { formatGainDeviation, gainDeviations, gainReferenceDb } from './linearity'
import { sweepDisplayFromParams } from './display'
import { formatDistortion } from './readings'
import { sweepReadoutChips } from './readoutChips'
import { sweepTraceLabel, sweepTraceValue } from './points'

function point(generatorDbv: number, gainDb: number, thdNPercent: number, overrides: Partial<ThdSweepPoint> = {}): ThdSweepPoint {
  return {
    freqHz: 1000,
    channel: 0,
    fundamentalDbv: generatorDbv + gainDb,
    gainDb,
    powerWatt: 0,
    thdPercent: thdNPercent / 2,
    thdNPercent,
    snrDb: 90,
    harmonicPercent: [],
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

// An amplifier of 20 dB: a little scatter at the noisy bottom, flat through the middle, then
// compressing into the knee.
const amplifier = [
  point(-50, 20.02, 0.5),
  point(-40, 20.0, 0.05),
  point(-30, 20.0, 0.008),
  point(-20, 20.0, 0.004),
  point(-10, 19.85, 0.03),
  point(0, 19.1, 2),
]

describe('gainReferenceDb', () => {
  it('is the small-signal gain, so neither the noisy bottom nor the knee moves it', () => {
    expect(gainReferenceDb(amplifier, 0)).toBe(20)
  })

  it('stays on the plateau where THD+N keeps falling into compression -- the simulator compressor, measured', () => {
    // The THD-vs-amplitude sweep of the simulator's 4:1 compressor (threshold -20 dBV), 2026-12-17:
    // THD+N is lowest at the top point, 15 dB into compression, which a lowest-THD+N reference took
    // and so read every uncompressed point +15 dB.
    const gains = [0.0, -0.0, -0.0, -0.0, -0.0, 0.0, -0.0, -1.17, -3.478, -5.785, -8.093, -10.401, -12.708, -15.016]
    const thdn = [0.0918, 0.0627, 0.0446, 0.0314, 0.0221, 0.0155, 0.0107, 0.0087, 0.008, 0.0072, 0.0066, 0.0061, 0.0055, 0.0051]
    const compressor = gains.map((g, i) => point(-40 + i * 3.077, g, thdn[i]))
    expect(gainReferenceDb(compressor, 0)).toBeCloseTo(0, 12)
    const deviations = gainDeviations(compressor)
    expect(deviations.get(compressor[13])).toBeCloseTo(-15.016, 9)
    expect(deviations.get(compressor[0])).toBeCloseTo(0, 12)
  })

  it('takes the median of the group, and between equal groups the tighter, then the higher', () => {
    // Scatter at the bottom within the tolerance: the middle of it.
    expect(gainReferenceDb([20.04, 20.0, 20.02, 19.9 - 1].map((g, i) => point(i, g, 1)), 0)).toBe(20.02)
    // Two groups of two: the tighter wins.
    expect(gainReferenceDb([10.0, 10.08, 12.0, 12.01].map((g, i) => point(i, g, 1)), 0)).toBeCloseTo(12.005, 9)
    // Two equally tight groups of two (spans exact in binary, so they really are equal): the higher
    // wins, compression being the commoner departure.
    expect(gainReferenceDb([10.0, 10.0625, 12.0, 12.0625].map((g, i) => point(i, g, 1)), 0)).toBe(12.03125)
  })

  it('reads one channel at a time and skips a point with no gain', () => {
    const both = [...amplifier, point(-20, 19.5, 0.001, { channel: 1 }), point(-10, Number.NaN, 0.0001, { channel: 1 })]
    expect(gainReferenceDb(both, 1)).toBe(19.5)
    expect(gainReferenceDb(both, 0)).toBe(20)
    expect(gainReferenceDb([], 0)).toBeNaN()
  })
})

describe('gainDeviations', () => {
  it('measures every point from its own channel\'s reference', () => {
    const right = [point(-20, 18, 0.002, { channel: 1 }), point(0, 17.5, 1, { channel: 1 })]
    const deviations = gainDeviations([...amplifier, ...right])
    expect(deviations.get(amplifier[5])).toBeCloseTo(-0.9, 9)
    expect(deviations.get(amplifier[0])).toBeCloseTo(0.02, 9)
    expect(deviations.get(amplifier[3])).toBe(0)
    // The right channel against its own 18 dB, not the left's 20.
    expect(deviations.get(right[1])).toBeCloseTo(-0.5, 9)
  })

  it('adds a second run to the same map against that run\'s own reference', () => {
    const stored = amplifier.map((p) => ({ ...p, gainDb: p.gainDb + 3 }))
    const map = gainDeviations(amplifier)
    gainDeviations(stored, map)
    expect(map.get(stored[5])).toBeCloseTo(map.get(amplifier[5])!, 9)
  })
})

describe('the gain-linearity axis', () => {
  const read = (...path: string[]) => readFileSync(resolve(import.meta.dirname, '..', ...path), 'utf8').replace(/\r\n/g, '\n')

  it('has no figure without its run\'s reference, never the bare gain', () => {
    expect(sweepTraceValue(amplifier[5], 'linearity', 'Conventional')).toBeNaN()
    expect(sweepTraceValue(amplifier[5], 'linearity', 'Conventional', 20)).toBeCloseTo(-0.9, 9)
    expect(sweepTraceLabel('linearity', 'FrequencyNormalized')).toBe('Gain dev.')
  })

  it('writes the table in percent, as the SINAD axis does', () => {
    expect(formatDistortion(0.5, 'linearity', 20)).toBe(formatDistortion(0.5, 'percent', 20))
  })

  it('leads the readout chips with the deviation at the selected point', () => {
    const chips = sweepReadoutChips(amplifier[5], null, 'Conventional', 'thd', 'linearity', 'outputVolt', () => -0.9)
    expect(chips.map((c) => c.label)).toEqual(['THD', 'Gain dev.', 'THD+N', 'SINAD'])
    expect(chips[1].value).toBe('-0.90 dB')
    // Not on the other axes, and not without a reference to read it against.
    expect(sweepReadoutChips(amplifier[5], null, 'Conventional', 'thd', 'db', 'outputVolt', () => -0.9).some((c) => c.label === 'Gain dev.')).toBe(false)
    expect(sweepReadoutChips(amplifier[5], null, 'Conventional', 'thd', 'linearity', 'outputVolt').some((c) => c.label === 'Gain dev.')).toBe(false)
  })

  it('restores its unit and its own window, and opens a type that never stored one on +1 / -3 dB', () => {
    const stored = sweepDisplayFromParams(JSON.stringify({ chartUnit: 'linearity', chartLinearityTopDb: 0.5, chartLinearityBottomDb: -1.5 }))
    expect(stored.unit).toBe('linearity')
    expect([stored.yLinearityTopDb, stored.yLinearityBottomDb]).toEqual([0.5, -1.5])
    const older = sweepDisplayFromParams(JSON.stringify({ chartUnit: 'db' }))
    expect([older.yLinearityTopDb, older.yLinearityBottomDb]).toEqual([1, -3])
  })

  it('is offered on the THD-vs-amplitude screen only, and its window reaches every place a display field has to', () => {
    const app = read('App.vue')
    expect(app).toContain(':linearity-offered="isThdAmplitudeSweep"')
    // Dirty watcher, save (that record's alone), restore, and the Set axis write.
    expect(app).toMatch(/sweepYLinearityTopDb, sweepYLinearityBottomDb, sweepAutofitOnDone/)
    expect(app).toContain('chartLinearityTopDb: sweepYLinearityTopDb.value,')
    expect(app).toContain('sweepYLinearityTopDb.value = display.yLinearityTopDb')
    expect(app).toContain("? { top: sweepYLinearityTopDb, bottom: sweepYLinearityBottomDb }")
    const panel = read('components', 'SweepDisplayPanel.vue')
    expect(panel).toMatch(/bandFigures\.value && props\.linearityOffered\s*\? \[\s*\{\s*value: 'linearity'/)
    const chart = read('components', 'ThdSweepChart.vue')
    expect(chart).toContain('props.linearityOffered ? UNIT_OPTIONS : UNIT_OPTIONS.slice(0, 3)')
    // The chart reads the deviation before valueOf's NaN guard: sweepTraceValue has no reference
    // to give it, so read after that guard the trace was drawn as one long gap while the chip,
    // which takes another path, read correctly.
    const toY = chart.slice(chart.indexOf('function toY('), chart.indexOf('function yRange('))
    expect(toY.indexOf("if (key === 'linearity')")).toBeGreaterThan(0)
    expect(toY.indexOf("if (key === 'linearity')")).toBeLessThan(toY.indexOf('const value = valueOf('))
  })
})

describe('formatGainDeviation', () => {
  it('signs it, and says nothing where there is nothing', () => {
    expect(formatGainDeviation(0.021)).toBe('+0.02 dB')
    expect(formatGainDeviation(-0.874)).toBe('-0.87 dB')
    expect(formatGainDeviation(0.001)).toBe('0.00 dB')
    expect(formatGainDeviation(-0.004)).toBe('0.00 dB')
    expect(formatGainDeviation(Number.NaN)).toBe('—')
  })
})
