import { describe, expect, it } from 'vitest'
import { conditionNotes, dynamicRange, dynamicRangeUnit, toneOffNote } from './aes17'

describe('AES17 dynamic range', () => {
  it('is full scale over the residual the THD+N leaves', () => {
    // A DAC with 2 Vrms full scale (6.02 dBV), playing −60 dB FS, THD+N 0.1 % → residual 60 dB under the tone.
    const reading = dynamicRange(6.02, [{ channel: 0, fundamentalDbv: -53.98, thdNPercent: 0.1 }])
    if (reading.kind !== 'channels') throw new Error(reading.kind)
    const [left] = reading.channels
    expect(left.residualDbv).toBeCloseTo(-113.98, 9)
    expect(left.dynamicRangeDb).toBeCloseTo(120, 9)
    expect(left.toneReFullScaleDb).toBeCloseTo(-60, 9)
    expect(left.toneOff).toBe(false)
    expect(toneOffNote(left)).toBe('')
  })

  it('flags a tone more than a decibel from −60 dB FS, and reads it anyway', () => {
    const reading = dynamicRange(0, [{ channel: 1, fundamentalDbv: -20, thdNPercent: 0.001 }])
    if (reading.kind !== 'channels') throw new Error(reading.kind)
    expect(reading.channels[0].toneOff).toBe(true)
    expect(reading.channels[0].dynamicRangeDb).toBeCloseTo(120, 9)
    expect(toneOffNote(reading.channels[0])).toContain('−20.0 dB FS')
    const near = dynamicRange(0, [{ channel: 0, fundamentalDbv: -60.9, thdNPercent: 1 }])
    if (near.kind !== 'channels') throw new Error(near.kind)
    expect(near.channels[0].toneOff).toBe(false)
  })

  it('names an input with no tone on it rather than quoting a figure for it', () => {
    const reading = dynamicRange(54, [
      { channel: 0, fundamentalDbv: -6, thdNPercent: 0.5 },
      { channel: 1, fundamentalDbv: -144, thdNPercent: 15000 },
    ])
    if (reading.kind !== 'channels') throw new Error(reading.kind)
    expect(reading.channels.map((c) => c.channel)).toEqual([0])
    expect(reading.noTone).toEqual([1])
    expect(dynamicRange(54, [{ channel: 1, fundamentalDbv: -144, thdNPercent: 15000 }])).toEqual({ kind: 'noReading' })
  })

  it('needs a full scale, and a channel with a reading', () => {
    expect(dynamicRange(null, [{ channel: 0, fundamentalDbv: -60, thdNPercent: 1 }])).toEqual({ kind: 'noFullScale' })
    expect(dynamicRange(0, [{ channel: 0, fundamentalDbv: -60, thdNPercent: null }])).toEqual({ kind: 'noReading' })
    expect(dynamicRange(0, [{ channel: 0, fundamentalDbv: Number.NaN, thdNPercent: 1 }])).toEqual({ kind: 'noReading' })
  })

  it('names the unit after the weighting, and says where the band or the hum notch is not AES17', () => {
    expect(dynamicRangeUnit(null)).toBe('dB')
    expect(dynamicRangeUnit('A')).toBe('dB A')
    expect(conditionNotes(20, 20000, false)).toEqual([])
    expect(conditionNotes(20, 80000, false)[0]).toContain('20 Hz – 80 kHz')
    expect(conditionNotes(20, 20000, true)[0]).toContain('Exclude mains hum')
  })
})
