import { describe, expect, it } from 'vitest'
import type { GeneratorKind } from '../api/client'
import {
  createGeneratorStimulus,
  offsetStimulusLevels,
  stimulusLevelReading,
} from '../composables/useGeneratorStimulus'
import { STIMULUS_KINDS } from './stimulusKinds'

/**
 * The client half of the FFT screen's output-referred level: which reading answers for a stimulus,
 * and shifting the staged levels by the offset the probe settled on.
 *
 * <p>Both mirror `Tonebench.Device.StimulusLevel`, a second implementation like the filter
 * arithmetic — the panel has to grey the modes out and name the reading without a round trip. What
 * keeps that honest is that the server is the one that decides what is played and refuses the same
 * three kinds by name, so the worst a drift here can do is offer a button that comes back with a
 * message. These tests assert the same answers the server's own `StimulusLevelTests` assert.</p>
 */
describe('stimulusLevelReading', () => {
  it('answers for every kind the stimulus picker offers', () => {
    // Driven from the picker's own table rather than a hand-written list, so a kind added to the
    // picker fails here the day it arrives instead of silently not being covered.
    for (const entry of STIMULUS_KINDS) {
      const kind = entry.value as GeneratorKind
      const reading = stimulusLevelReading(kind, 1)

      if (kind === 'DcLevel' || kind === 'Passthrough') {
        expect(reading, `${kind} must have no measurable level`).toBeNull()
      } else {
        expect(reading, `${kind} must say which reading answers for it`).not.toBeNull()
      }
    }
  })

  it('reads a single tone as the tone and anything else as the band', () => {
    expect(stimulusLevelReading('Tones', 1)).toBe('Fundamental')
    expect(stimulusLevelReading('Tones', 2)).toBe('BandRms')
    expect(stimulusLevelReading('Multitone', 1)).toBe('BandRms')
    expect(stimulusLevelReading('WhiteNoise', 0)).toBe('BandRms')
    expect(stimulusLevelReading('Arbitrary', 0)).toBe('BandRms')
  })

  /**
   * The single-tone test is on the kind as well as the count. Every wave kind and the burst carry
   * one entry in the effective tone list — their fundamental line — so a bare `toneCount === 1`
   * would read a square's target against its fundamental where the level typed is the waveform's
   * total rms: 2.1 dB apart on a square, 5.3 dB on a 10 % pulse.
   */
  it('does not mistake a wave kind for a single tone', () => {
    for (const kind of ['Square', 'Triangle', 'Sawtooth', 'Pulse', 'ToneBurst'] as const) {
      expect(stimulusLevelReading(kind, 1), kind).toBe('BandRms')
    }
  })

  it('refuses the three kinds with no level of their own', () => {
    expect(stimulusLevelReading('Off', 0)).toBeNull()
    expect(stimulusLevelReading('DcLevel', 0)).toBeNull()
    expect(stimulusLevelReading('Passthrough', 0)).toBeNull()
  })
})

describe('offsetStimulusLevels', () => {
  it('moves the live kind’s own level and leaves the rest alone', () => {
    const store = createGeneratorStimulus()
    store.kind.value = 'WhiteNoise'
    store.noise.levelDbv = -20
    store.wave.levelDbv = -20

    offsetStimulusLevels(store, 6)

    expect(store.noise.levelDbv).toBeCloseTo(-14, 9)
    // The wave block is staged but not playing, so it must not move: the panel's other level boxes
    // are not what the probe measured through.
    expect(store.wave.levelDbv).toBeCloseTo(-20, 9)
  })

  it('moves every tone by the same amount, keeping the shape', () => {
    const store = createGeneratorStimulus()
    store.kind.value = 'Tones'
    store.tones.splice(0, store.tones.length, { freqHz: 60, ampDbv: -6 }, { freqHz: 7000, ampDbv: -18 })

    offsetStimulusLevels(store, -13.5)

    expect(store.tones[0].ampDbv).toBeCloseTo(-19.5, 9)
    expect(store.tones[1].ampDbv).toBeCloseTo(-31.5, 9)
    // 12 dB apart before and after — the ratio SMPTE names.
    expect(store.tones[1].ampDbv - store.tones[0].ampDbv).toBeCloseTo(-12, 9)
    // And the frequencies are untouched.
    expect(store.tones[0].freqHz).toBe(60)
    expect(store.tones[1].freqHz).toBe(7000)
  })

  it('has an arm for every kind that has a level', () => {
    // One pass per kind: stage it, offset by a known amount, and assert the figure the panel shows
    // for that kind really moved. A kind with no arm would pass silently through the switch's
    // default, which is a stimulus played at the level it was already at while the panel reports a
    // settled one.
    const moved: Record<string, () => number> = {}
    for (const entry of STIMULUS_KINDS) {
      const kind = entry.value as GeneratorKind
      if (stimulusLevelReading(kind, 1) === null) continue

      const store = createGeneratorStimulus()
      store.kind.value = kind
      const read = () => {
        switch (kind) {
          case 'Tones':
            return store.tones[0].ampDbv
          case 'Multitone':
            return store.multitone.totalRmsDbv
          case 'WhiteNoise':
            return store.noise.levelDbv
          case 'Square':
          case 'Triangle':
          case 'Sawtooth':
          case 'Pulse':
            return store.wave.levelDbv
          case 'ToneBurst':
            return store.burst.levelDbv
          case 'Arbitrary':
            return store.arbitrary.levelDbv
          default:
            throw new Error(`${kind} has no level box named here. Add one, and an arm to offsetStimulusLevels.`)
        }
      }

      const before = read()
      offsetStimulusLevels(store, 3)
      expect(read() - before, `${kind} did not move`).toBeCloseTo(3, 9)
      moved[kind] = read
    }

    // Every kind with a level was actually exercised, so the loop above cannot pass by covering none.
    expect(Object.keys(moved).length).toBeGreaterThanOrEqual(9)
  })

  /**
   * The levels land in boxes a reader then types into, so what is written has to be a figure they
   * could type back: the probe's own answer is a raw double.
   */
  it('writes a figure somebody could type back', () => {
    const store = createGeneratorStimulus()
    store.kind.value = 'Tones'
    store.tones.splice(0, store.tones.length, { freqHz: 1000, ampDbv: -6 })

    offsetStimulusLevels(store, -6.000198364257812)

    expect(store.tones[0].ampDbv).toBe(-12)
  })

  it('does nothing for a zero or non-finite offset', () => {
    const store = createGeneratorStimulus()
    store.kind.value = 'Tones'
    store.tones.splice(0, store.tones.length, { freqHz: 1000, ampDbv: -6 })

    offsetStimulusLevels(store, 0)
    offsetStimulusLevels(store, Number.NaN)
    offsetStimulusLevels(store, Number.POSITIVE_INFINITY)

    expect(store.tones[0].ampDbv).toBe(-6)
  })

  it('leaves a DC or pass-through stimulus alone', () => {
    const store = createGeneratorStimulus()
    store.kind.value = 'DcLevel'
    store.dc.volts = 0.5
    offsetStimulusLevels(store, 6)
    expect(store.dc.volts).toBe(0.5)

    store.kind.value = 'Passthrough'
    store.passthrough.gainDb = 0
    offsetStimulusLevels(store, 6)
    expect(store.passthrough.gainDb).toBe(0)
  })
})
