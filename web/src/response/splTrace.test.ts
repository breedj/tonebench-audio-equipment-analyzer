import { describe, expect, it } from 'vitest'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { splOffsetDb } from '../microphone/spl'
import { inputChannelOf, parseResponseLevelUnit, responseSplMissingNote, shiftTrace, traceInUnit } from './splTrace'

function trace(kind: ResponseTrace['kind']): ResponseTrace {
  return {
    kind,
    startFreqHz: 20,
    endFreqHz: 20000,
    freqHz: [100, 1000, 10000],
    magnitudeMinDb: [-21, -20, -23],
    magnitudeMaxDb: [-20, -20, -22],
    phaseDeg: [10, 0, -30],
    coherence: [1, 1, 0.99],
    groupDelayS: [1e-4, 1e-4, 1e-4],
    phaseDelayS: null,
    oneDb: { lowHz: 50, highHz: 8000 } as never,
    threeDb: { lowHz: 30, highHz: 15000 } as never,
    peakDb: -20,
    peakFreqHz: 1000,
    referenceDb: -20.2,
    referenceMode: null,
    referenceFellBackToPeak: false,
  }
}

describe('a response trace in dB SPL', () => {
  it('moves every level by the input sensitivity, and nothing relative', () => {
    const offset = splOffsetDb(12.6)!
    const shifted = traceInUnit(trace('Left'), 'dBSPL', 12.6)!
    expect(shifted.magnitudeMaxDb[1]).toBeCloseTo(-20 + offset, 9)
    expect(shifted.magnitudeMinDb[2]).toBeCloseTo(-23 + offset, 9)
    expect(shifted.peakDb).toBeCloseTo(-20 + offset, 9)
    expect(shifted.referenceDb).toBeCloseTo(-20.2 + offset, 9)
    // Relative quantities stay exactly as they were.
    expect(shifted.phaseDeg).toEqual([10, 0, -30])
    expect(shifted.coherence).toEqual([1, 1, 0.99])
    expect(shifted.groupDelayS).toEqual([1e-4, 1e-4, 1e-4])
    expect(shifted.oneDb).toEqual(trace('Left').oneDb)
    expect(shifted.freqHz).toEqual([100, 1000, 10000])
  })

  it('reads 10 mV from a 10 mV/Pa microphone as 93.98 dB SPL', () => {
    const t = trace('Right')
    t.magnitudeMaxDb = [-40, -40, -40]
    expect(traceInUnit(t, 'dBSPL', 10)!.magnitudeMaxDb[0]).toBeCloseTo(93.98, 2)
  })

  it('has no sound pressure for the gain, a ratio, or for an input with no sensitivity', () => {
    expect(traceInUnit(trace('Gain'), 'dBSPL', 12.6)).toBeNull()
    expect(traceInUnit(trace('Left'), 'dBSPL', null)).toBeNull()
    expect(inputChannelOf('Gain')).toBeNull()
    expect(inputChannelOf('Right')).toBe(1)
  })

  it('leaves dBV exactly as it is, the same object', () => {
    const t = trace('Left')
    expect(traceInUnit(t, 'dBV', 12.6)).toBe(t)
    expect(shiftTrace(t, 0)).toBe(t)
  })

  it('keeps a missing reference level missing', () => {
    const t = trace('Left')
    t.referenceDb = null
    expect(shiftTrace(t, 90).referenceDb).toBeNull()
  })

  it('reads an unknown stored unit as dBV', () => {
    expect(parseResponseLevelUnit('dBSPL')).toBe('dBSPL')
    expect(parseResponseLevelUnit('dbspl')).toBe('dBV')
    expect(parseResponseLevelUnit(undefined)).toBe('dBV')
  })

  it('names a ticked input it cannot draw', () => {
    expect(responseSplMissingNote({ left: true, right: true }, [12.6, null])).toBe('R: no microphone sensitivity, not drawn')
    expect(responseSplMissingNote({ left: true, right: false }, [12.6, null])).toBeNull()
    expect(responseSplMissingNote({ left: true, right: true }, [null, null])).toBe('L and R: no microphone sensitivity, not drawn')
  })
})
