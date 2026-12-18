import { describe, expect, it } from 'vitest'
import { channelNote, conditionNotes, dynamicRange, dynamicRangeUnit, methodLine, toneAlert, toneOffNote, toneScale } from './aes17'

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

describe('the Dynamic range tab’s alert (2026-12-18 design)', () => {
  it('reads the design’s case: a tone at full scale, a fix of −60 dB, the figure called THD+N', () => {
    // 0 dBV full scale, a tone at 0 dBV with 0.59 % THD+N: a residual of −44.6 dBV.
    const reading = dynamicRange(0, [{ channel: 0, fundamentalDbv: 0, thdNPercent: 0.589 }])
    const alert = toneAlert(reading)!
    expect(alert.headline).toBe('The tone is at full scale, so this is not an AES17 dynamic range')
    expect(alert.correctionDb).toBe(-60)
    expect(alert.action).toBe('Lower the generator by 60 dB')
    if (reading.kind !== 'channels') throw new Error(reading.kind)
    expect(channelNote(reading.channels[0])).toContain('44.6 dB is a THD+N figure')
  })

  it('asks to raise a tone that is too low, and names where it is', () => {
    const reading = dynamicRange(0, [{ channel: 1, fundamentalDbv: -72.4, thdNPercent: 5 }])
    const alert = toneAlert(reading)!
    expect(alert.headline).toBe('The tone is at −72.4 dB FS, so this is not an AES17 dynamic range')
    expect(alert.action).toBe('Raise the generator by 12.4 dB')
    expect(alert.channel).toBe(1)
  })

  it('has nothing to say when the tone is where AES17 wants it', () => {
    const reading = dynamicRange(0, [{ channel: 0, fundamentalDbv: -60.4, thdNPercent: 0.3 }])
    expect(toneAlert(reading)).toBeNull()
    if (reading.kind !== 'channels') throw new Error(reading.kind)
    expect(channelNote(reading.channels[0])).toBe('')
  })

  it('draws −100 … 0 dB FS, widening only for a tone outside it', () => {
    expect(toneScale(0)).toEqual({ lo: -100, hi: 0, ticks: [-100, -80, -60, -40, -20, 0] })
    expect(toneScale(6).hi).toBe(20)
    expect(toneScale(-115).lo).toBe(-140)
  })

  it('states the method under the weighting in force, with AES17’s own tone', () => {
    expect(methodLine('A')).toBe('AES17: a 997 Hz tone at −60 dB FS; DR is full scale over what is left with the tone taken out, A-weighted')
    expect(methodLine(null)).toContain('unweighted')
  })
})
