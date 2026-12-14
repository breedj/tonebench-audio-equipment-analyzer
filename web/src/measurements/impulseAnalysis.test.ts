import { describe, expect, it } from 'vitest'
import type { EnergyDecayBandJson, EnergyDecayJson, StepResponseJson } from '../api/client'
import {
  acousticsTable,
  analysisChips,
  energyBand,
  energyBandColumns,
  energyBandRows,
  energyReadingRows,
  fitLine,
  formatFit,
  formatTime,
  stepReadingRows,
  toCsv,
  toTsv,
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
    timeS: [0, 0.4],
    levelDb: [0, -62],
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
    expect(rows['Rise time · 10–90 %']).toBe('171 µs')
    expect(rows['Overshoot']).toBe('12.8 %')
    expect(rows['Settling · ±2 %']).toBe('900 µs')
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

  it('says why every dash on the step is one', () => {
    const notes = (st: StepResponseJson) => Object.fromEntries(stepReadingRows(st).map((r) => [r.label, r.note]))
    expect(notes(step)['Settling · ±2 %']).toBeUndefined()
    expect(notes({ ...step, settlingTimeS: null })['Settling · ±2 %']).toBe('does not settle within the 4.00 ms read')
    const noRise = notes({ ...step, riseTimeS: null, overshootPercent: null, settlingTimeS: null })
    expect(noRise['Rise time · 10–90 %']).toBe('the rise does not finish within the first half of the 4.00 ms read')
    expect(noRise['Settling · ±2 %']).toBe(noRise['Rise time · 10–90 %'])
    const flat = notes({ ...step, settledLevel: null, riseTimeS: null, overshootPercent: null, settlingTimeS: null })
    expect(flat['Settled level']).toBe('the step never rises within the 4.00 ms read')
  })

  it('marks an inverting step with a pill', () => {
    expect(stepReadingRows({ ...step, settledLevel: -19.636 })[0].pill).toBe('inverting')
    expect(stepReadingRows(step)[0].pill).toBeUndefined()
  })

  it('says why every dash on the decay is one', () => {
    const rows = (b: EnergyDecayBandJson) => Object.fromEntries(energyReadingRows({ ...decay, broadband: b }).map((r) => [r.label, r]))
    const short = rows({ ...band(null, null), decayRangeDb: 30 })
    expect(short['T30'].note).toBe('needs 45 dB of range, has 30')
    expect(short['T20'].note).toBe('needs 35 dB of range, has 30')
    // EDT needs 20 dB and has it: the stretch was too fast to put a line through.
    expect(short['EDT'].note).toBe('first 10 dB too fast to fit')
    const ended = rows({ ...band(null, 0.5), c50Db: null, c80Db: null, d50Percent: null })
    expect(ended['C80'].note).toBe('no energy after 80 ms')
    expect(ended['C50'].note).toBe('no energy after 50 ms')
    expect(ended['D50'].note).toBe('no energy after 50 ms')
    expect(rows(band(null, 0.5))['C80'].note).toBeUndefined()
  })

  it('sets the r of a doubtful fit apart from its figure', () => {
    const b = band(null, 0.000174, 0.94)
    const t20 = energyReadingRows({ ...decay, broadband: b }).find((r) => r.label === 'T20')!
    expect(t20.value).toBe('174 µs (r 0.94)')
    expect(t20.figure).toBe('174 µs')
    expect(t20.r).toBe(0.94)
    expect(energyReadingRows(decay).find((r) => r.label === 'T20')!.r).toBeUndefined()
  })

  it('greys C50 and D50 where all the energy arrives within a few milliseconds', () => {
    const electronic = { ...band(null, 0.0003), centreTimeS: 3.45e-6 }
    const rows = Object.fromEntries(energyReadingRows({ ...decay, broadband: electronic }).map((r) => [r.label, r]))
    expect(rows['C50'].muted).toBe(true)
    expect(rows['D50'].muted).toBe(true)
    expect(rows['C80'].muted).toBeUndefined()
    const room = Object.fromEntries(energyReadingRows(decay).map((r) => [r.label, r]))
    expect(room['C50'].muted).toBeUndefined()
  })

  it('turns the band table so each band is a column, cells typed by what they hold', () => {
    const fast = { ...band(63, 0.099), filterLimitS: 0.36 }
    const columns = energyBandColumns({ ...decay, octaves: [fast, band(8000, null)] })
    expect(columns.map((c) => c.band)).toEqual(['Broadband', '63 Hz', '8 kHz'])
    expect(columns[0].t30).toEqual({ kind: 'figure', value: '500', unit: 'ms', r: null })
    expect(columns[1].t30).toMatchObject({ kind: 'limited', text: '< 360 ms' })
    expect(columns[2].t30).toEqual({ kind: 'dash', title: '−5…−35 dB too fast to fit' })
    expect(columns[0].c80).toEqual({ kind: 'figure', value: '+7.2', unit: 'dB', r: null })
    expect(columns[0].range).toEqual({ kind: 'range', value: '62', unit: 'dB', db: 62 })
  })

  it('copies and exports the tab as rows, bands across', () => {
    const rows = acousticsTable(step, decay)
    expect(rows[0]).toEqual(['Step response'])
    expect(rows).toContainEqual(['T30', '500 ms', '480 ms', '—'])
    expect(rows).toContainEqual(['By octave', 'Broadband', '1 kHz', '8 kHz'])
    expect(toTsv([['a', 'b'], ['c']])).toBe('a\tb\nc')
    expect(toCsv([['T30', '174 µs (r 0.94)'], ['x', 'say "hi", twice']])).toBe('T30,174 µs (r 0.94)\r\nx,"say ""hi"", twice"\r\n')
    expect(acousticsTable(null, null)).toEqual([])
  })
})
