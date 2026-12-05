import { describe, expect, it } from 'vitest'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import {
  crosstalkDirectionLabel,
  crosstalkFlooredFromParams,
  crosstalkReadings,
  flooredHzFor,
  formatCrosstalkDb,
  formatCrosstalkReading,
  formatHz,
} from './readings'

function trace(freqHz: number[], db: number[], kind: ResponseTrace['kind'] = 'CrosstalkLeftToRight'): ResponseTrace {
  return {
    kind,
    startFreqHz: freqHz[0] ?? 0,
    endFreqHz: freqHz[freqHz.length - 1] ?? 0,
    freqHz,
    magnitudeMinDb: [...db],
    magnitudeMaxDb: [...db],
    phaseDeg: freqHz.map(() => 0),
    coherence: freqHz.map(() => 1),
    groupDelayS: freqHz.map(() => 0),
    phaseDelayS: freqHz.map(() => 0),
    oneDb: { dropDb: 1, symmetric: true, lowerHz: 0, upperHz: 0, bandwidthHz: 0, lowerClamped: false, upperClamped: false },
    threeDb: { dropDb: 3, symmetric: false, lowerHz: 0, upperHz: 0, bandwidthHz: 0, lowerClamped: false, upperClamped: false },
    peakDb: Math.max(...db),
    peakFreqHz: freqHz[db.indexOf(Math.max(...db))] ?? 0,
    referenceDb: Math.max(...db),
    referenceMode: 'Peak',
    referenceFellBackToPeak: false,
  }
}

describe('the floor marks', () => {
  // A good amplifier: real crosstalk rising at the top, the analyzer's floor everywhere below.
  const t = trace([20, 200, 1000, 5000, 20000], [-118, -121, -119, -95, -82])

  it('never takes the worst figure off a point that is the floor', () => {
    const floorNoisy = trace([20, 200, 1000, 5000, 20000], [-90, -121, -119, -95, -112])
    const r = crosstalkReadings(floorNoisy, { flooredHz: [20, 200, 1000, 20000] })!
    // -90 at 20 Hz is the highest figure on the curve, and it is the floor: the worst is 5 kHz.
    expect(r.worst).toEqual({ freqHz: 5000, db: -95, floor: false })
    expect(r.low).toEqual({ freqHz: 20, db: -90, floor: true })
  })

  it('marks every reading that sits on a floored point, and only those', () => {
    const r = crosstalkReadings(t, { flooredHz: [20, 200, 1000] })!
    expect(r.at).toEqual({ freqHz: 1000, db: -119, floor: true })
    expect(r.worst).toEqual({ freqHz: 20000, db: -82, floor: false })
    expect(r.high.floor).toBe(false)
  })

  it('quotes the highest point, marked, when every point is the floor', () => {
    const r = crosstalkReadings(t, { flooredHz: [20, 200, 1000, 5000, 20000] })!
    expect(r.worst).toEqual({ freqHz: 20000, db: -82, floor: true })
  })

  it('matches a frequency that came back through a float', () => {
    const r = crosstalkReadings(t, { flooredHz: [1000.0000001] })!
    expect(r.at.floor).toBe(true)
  })

  it('prints a floored figure as an upper bound', () => {
    expect(formatCrosstalkDb({ freqHz: 1000, db: -112, floor: true })).toBe('≤ -112.0 dB (floor)')
    expect(formatCrosstalkDb({ freqHz: 1000, db: -64.23, floor: false })).toBe('-64.2 dB')
    expect(formatCrosstalkReading({ freqHz: 1000, db: -112, floor: true })).toBe('≤ -112.0 dB (floor) at 1.00 kHz')
  })

  it('reads the marks per direction, and out of a stored result', () => {
    const floored = [{ kind: 'CrosstalkRightToLeft', freqHz: [20, 200] }]
    expect(flooredHzFor('CrosstalkRightToLeft', floored)).toEqual([20, 200])
    expect(flooredHzFor('CrosstalkLeftToRight', floored)).toEqual([])
    expect(flooredHzFor('CrosstalkLeftToRight', null)).toEqual([])
    expect(crosstalkFlooredFromParams(JSON.stringify({ direction: 'Both', floored }))).toEqual(floored)
    expect(crosstalkFlooredFromParams(JSON.stringify({ direction: 'Both' }))).toEqual([])
    expect(crosstalkFlooredFromParams('not json')).toEqual([])
    expect(crosstalkFlooredFromParams(null)).toEqual([])
  })
})

describe('crosstalkReadings', () => {
  it('reads the nearest point to 1 kHz in log frequency, the worst point and the band ends', () => {
    const r = crosstalkReadings(trace([20, 200, 800, 1300, 5000, 20000], [-69, -69, -66, -64, -58, -51]))!
    // 800 and 1300 Hz straddle 1 kHz; 800 is nearer in log frequency (0.22 against 0.26), though 1300 is nearer in hertz.
    expect(r.at).toEqual({ freqHz: 800, db: -66, floor: false })
    expect(r.worst).toEqual({ freqHz: 20000, db: -51, floor: false })
    expect(r.low).toEqual({ freqHz: 20, db: -69, floor: false })
    expect(r.high).toEqual({ freqHz: 20000, db: -51, floor: false })
  })

  it('honours a different quoted frequency and is null for an empty trace', () => {
    const t = trace([100, 1000, 10000], [-70, -68, -60])
    expect(crosstalkReadings(t, { atHz: 10000 })!.at).toEqual({ freqHz: 10000, db: -60, floor: false })
    expect(crosstalkReadings(trace([], []))).toBeNull()
  })

  it('labels and formats', () => {
    expect(crosstalkDirectionLabel('CrosstalkLeftToRight')).toBe('L→R')
    expect(crosstalkDirectionLabel('CrosstalkRightToLeft')).toBe('R→L')
    expect(crosstalkDirectionLabel('Gain')).toBe('Gain')
    expect(formatHz(50)).toBe('50.00 Hz')
    expect(formatHz(1000)).toBe('1.00 kHz')
    expect(formatHz(20000)).toBe('20.0 kHz')
    expect(formatCrosstalkReading({ freqHz: 1000.49, db: -64.23, floor: false })).toBe('-64.2 dB at 1.00 kHz')
  })
})
