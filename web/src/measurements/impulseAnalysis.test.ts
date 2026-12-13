import { describe, expect, it } from 'vitest'
import type { EnergyDecayBandJson, EnergyDecayJson, StepResponseJson } from '../api/client'
import {
  analysisChips,
  energyBand,
  energyBandRows,
  energyReadingRows,
  fitLine,
  formatFit,
  formatTime,
  stepReadingRows,
} from './impulseAnalysis'

const step: StepResponseJson = {
  timeS: [],
  minValue: [],
  maxValue: [],
  sampleRateHz: 48000,
  fullSampleCount: 100,
  readingWindowS: 0.004,
  settledLevel: 0.998,
  peakLevel: 1.13,
  peakTimeS: 0.0003,
  riseTimeS: 0.000171,
  overshootPercent: 12.8,
  settlingTimeS: 0.0009,
  settlingBandPercent: 2,
}

function band(centreHz: number | null, t30: number | null, linearity = 0.999): EnergyDecayBandJson {
  const fit = t30 === null ? null : { timeS: t30, linearity, fromS: 0.01, toS: 0.2, interceptDb: -5, slopeDbPerS: -60 / t30 }
  return {
    centreHz,
    timeS: [],
    levelDb: [],
    edt: fit,
    t20: fit,
    t30: fit,
    c50Db: 4.74,
    c80Db: 7.2,
    d50Percent: 75,
    centreTimeS: 0.036,
    decayRangeDb: 62,
    truncationS: 0.4,
  }
}

const decay: EnergyDecayJson = {
  sampleRateHz: 48000,
  onsetS: 0,
  availableS: 0.6,
  broadband: band(null, 0.5),
  octaves: [band(1000, 0.48), band(8000, null)],
}

describe('the impulse analyses as printed', () => {
  it('quotes a time in the unit a reader uses', () => {
    expect(formatTime(0.000171)).toBe('171 µs')
    expect(formatTime(0.044)).toBe('44.0 ms')
    expect(formatTime(1.25)).toBe('1.25 s')
    expect(formatTime(null)).toBe('—')
  })

  it('prints the step readings with their window', () => {
    const rows = Object.fromEntries(stepReadingRows(step).map((r) => [r.label, r.value]))
    expect(rows['Rise time']).toBe('171 µs')
    expect(rows['Overshoot']).toBe('12.8 %')
    expect(rows['Settling (±2 %)']).toBe('900 µs')
    expect(rows['Read over']).toBe('4.00 ms')
  })

  it('prints the broadband decay, a missing fit as a dash', () => {
    const rows = Object.fromEntries(energyReadingRows(decay).map((r) => [r.label, r.value]))
    expect(rows['T30']).toBe('500 ms')
    expect(rows['C50']).toBe('+4.7 dB')
    expect(rows['Decay range']).toBe('62.0 dB')
    const missing = Object.fromEntries(energyReadingRows({ ...decay, broadband: band(null, null) }).map((r) => [r.label, r.value]))
    expect(missing['T30']).toBe('—')
  })

  it('flags a fit whose line is not straight enough to trust', () => {
    expect(formatFit({ timeS: 0.5, linearity: 0.9, fromS: 0, toS: 0.1, interceptDb: 0, slopeDbPerS: -120 })).toBe('500 ms (r 0.90)')
  })

  it('prints a fit shorter than its octave’s filter as below that limit', () => {
    const fast = { ...band(63, 0.099), filterLimitS: 0.36 }
    const rows = energyBandRows({ ...decay, octaves: [fast] })
    expect(rows[1].t30).toBe('< 360 ms')
    expect(rows[0].t30).toBe('500 ms')
  })

  it('lists broadband first, then each octave, a missing fit as a dash', () => {
    const rows = energyBandRows(decay)
    expect(rows.map((r) => r.band)).toEqual(['Broadband', '1 kHz', '8 kHz'])
    expect(rows[2].t30).toBe('—')
  })

  it('draws a fit from its start to its end at its own slope', () => {
    const line = fitLine(decay.broadband.t30)!
    expect(line.x).toEqual([10, 200])
    expect(line.y[0]).toBe(-5)
    expect(line.y[1]).toBeCloseTo(-5 - (60 / 0.5) * 0.19, 9)
  })

  it('picks the band asked for, and nothing for one the result does not hold', () => {
    expect(energyBand(decay, null)).toBe(decay.broadband)
    expect(energyBand(decay, 1000)?.centreHz).toBe(1000)
    expect(energyBand(decay, 63)).toBeNull()
  })

  it('gives the card three chips per view and none with no result', () => {
    expect(analysisChips('Step', step, null).map((c) => c.label)).toEqual(['Rise', 'Overshoot', 'Settles at'])
    expect(analysisChips('EnergyDecay', null, decay, 1000).map((c) => c.value)).toEqual(['480 ms', '480 ms', '+7.2 dB'])
    expect(analysisChips('Step', null, null)).toEqual([])
  })
})
