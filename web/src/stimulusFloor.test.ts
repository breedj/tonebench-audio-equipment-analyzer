import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { impedanceFloorNotice, impedanceNoiseBandLowHz, stimulusFloorNotice } from './stimulusFloor'

describe('stimulusFloorNotice', () => {
  // A QA403 is DC-coupled: it has no floor, and must never show this.
  it('stimulusFloorNotice_OnAnAnalyzerWithNoFloor_SaysNothing', () => {
    expect(stimulusFloorNotice(2, 0)).toBeNull()
    expect(stimulusFloorNotice(2, null)).toBeNull()
    expect(stimulusFloorNotice(2, undefined)).toBeNull()
  })

  it('stimulusFloorNotice_AboveTheFloor_SaysNothing', () => {
    expect(stimulusFloorNotice(20, 20)).toBeNull()
    expect(stimulusFloorNotice(50, 20)).toBeNull()
  })

  // The 2 Hz default is what a tube-amp project carries; on a card it cannot be played.
  it('stimulusFloorNotice_BelowTheFloor_NamesBothFrequencies', () => {
    const notice = stimulusFloorNotice(2, 20)
    expect(notice).toContain('20 Hz')
    expect(notice).toContain('2 Hz')
  })

  it('stimulusFloorNotice_RoundsToOneDecimal', () => {
    expect(stimulusFloorNotice(2.5, 17.25)).toContain('17.3 Hz')
  })

  it('stimulusFloorNotice_WithANonsenseRequest_SaysNothing', () => {
    expect(stimulusFloorNotice(Number.NaN, 20)).toBeNull()
  })

  // Not a refusal: the measurement is good over the band the card can drive, so this reads as a
  // caveat rather than an error the user has to clear before running.
  it('stimulusFloorNotice_ExplainsWhatWouldBeMeasuredInstead', () => {
    expect(stimulusFloorNotice(2, 20)).toContain("its own high-pass")
  })
})

describe('stimulusFloorNotice for a noise stimulus', () => {
  // A noise run plays no sweep and shows no start control, so the notice may name neither.
  it('says what is not reported, and quotes no start', () => {
    const notice = stimulusFloorNotice(2, 20, false)
    expect(notice).toContain('20 Hz')
    expect(notice).not.toContain('sweep')
    expect(notice).not.toContain('2 Hz')
  })

  it('is silent on an analyzer with no floor, as the sweep notice is', () => {
    expect(stimulusFloorNotice(2, 0, false)).toBeNull()
  })
})

describe('impedanceNoiseBandLowHz', () => {
  // ImpedanceRequest.NoiseBandLowHz: three bins up, never below 4 Hz. What the impedance panel's
  // noise notice compares the analyzer's floor against.
  it('is three bins up at the default resolution, 4.4 Hz', () => {
    expect(impedanceNoiseBandLowHz(48000 / 32768)).toBeCloseTo(4.395, 3)
  })

  it('is never below 4 Hz', () => {
    expect(impedanceNoiseBandLowHz(0.5)).toBe(4)
  })

  it('makes a 20 Hz floor a noise notice, and no floor none', () => {
    expect(stimulusFloorNotice(impedanceNoiseBandLowHz(48000 / 32768), 20, false)).toContain('20 Hz')
    expect(stimulusFloorNotice(impedanceNoiseBandLowHz(48000 / 32768), 0, false)).toBeNull()
  })
})

describe('the impedance panel', () => {
  // The notice came only where a chirp was played; noise needs its own, before the run.
  const panel = readFileSync(resolve(import.meta.dirname, 'components', 'ImpedanceConfigPanel.vue'), 'utf8')

  it('gives pink noise the noise-worded notice', () => {
    expect(panel).toContain('usesNoise.value ? impedanceNoiseBandLowHz(binHz.value) : null')
  })
})

describe('impedanceFloorNotice', () => {
  const noiseLow = impedanceNoiseBandLowHz(48000 / 32768)

  it('is each stimulus own notice when only one is played', () => {
    expect(impedanceFloorNotice(10, null, 20)).toBe(stimulusFloorNotice(10, 20))
    expect(impedanceFloorNotice(null, noiseLow, 20)).toBe(stimulusFloorNotice(noiseLow, 20, false))
  })

  // How a new measurement starts: pink noise measures, a chirp calibrates. Joined, the two
  // notices repeated their whole opening sentence (seen on the split bench, 2026-12-19).
  it('says both in one sentence, the opening once', () => {
    const both = impedanceFloorNotice(10, noiseLow, 20)!
    expect(both.split('cannot produce').length - 1).toBe(1)
    expect(both).toContain('rather than at 10 Hz')
    expect(both).toContain('pink noise')
  })

  it('is silent with no floor, and when neither stimulus reaches below it', () => {
    expect(impedanceFloorNotice(10, noiseLow, 0)).toBeNull()
    expect(impedanceFloorNotice(30, null, 20)).toBeNull()
    expect(impedanceFloorNotice(null, null, 20)).toBeNull()
  })
})
