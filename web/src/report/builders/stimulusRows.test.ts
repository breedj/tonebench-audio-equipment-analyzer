import { describe, expect, it } from 'vitest'
import { frequencyResponseSettingsRows } from './frequencyResponse'
import { stimulusRows } from './generic'
import { impulseResponseSettingsRows } from './impulseResponse'

/**
 * A noise run's chapter used to print "Sweep" over a stimulus that never swept, and the impulse
 * chapter "Harmonics: Extracted up to H5" over a run that cannot extract any. The rows now name
 * what played.
 */
function rowsToObject(rows: { label: string; value: string }[]) {
  return Object.fromEntries(rows.map((r) => [r.label, r.value]))
}

describe('stimulusRows', () => {
  it('names a noise run and calls its range a band, with the pink cut-off', () => {
    expect(rowsToObject(stimulusRows({ stimulus: 'PinkNoise', frequencySpanHz: 24000, chirpStartHz: 2, noiseCutoffHz: 5 }))).toEqual({
      Stimulus: 'Pink PN',
      Band: '2.00 Hz – 24.0 kHz',
      'Noise cut-off': '5.00 Hz',
    })
  })

  it('gives white noise no cut-off, it having no slope for one to start', () => {
    const rows = rowsToObject(stimulusRows({ stimulus: 'WhiteNoise', frequencySpanHz: 24000, noiseCutoffHz: 5 }))
    expect(rows['Noise cut-off']).toBeUndefined()
    expect(rows.Band).toBe('to 24.0 kHz')
  })

  it('keeps a stored chirp run, which named no stimulus, exactly as it read', () => {
    expect(stimulusRows({ frequencySpanHz: 24000, chirpStartHz: 10 })).toEqual([{ label: 'Sweep', value: '10.00 Hz – 24.0 kHz' }])
    expect(rowsToObject(stimulusRows({ stimulus: 'Chirp', frequencySpanHz: 24000 })).Stimulus).toBe('Sweep (chirp)')
  })
})

describe('a noise run in the report', () => {
  it('prints no Harmonics row on the impulse chapter, a noise run extracting none', () => {
    const rows = rowsToObject(impulseResponseSettingsRows(JSON.stringify({ stimulus: 'PinkNoise', frequencySpanHz: 24000, extractHarmonics: true, maxHarmonicOrder: 5 })))
    expect(rows.Harmonics).toBeUndefined()
    expect(rows.Sweep).toBeUndefined()
    expect(rows.Stimulus).toBe('Pink PN')
  })

  it('still prints it for a chirp', () => {
    const rows = rowsToObject(impulseResponseSettingsRows(JSON.stringify({ stimulus: 'Chirp', extractHarmonics: true, maxHarmonicOrder: 3 })))
    expect(rows.Harmonics).toBe('Extracted up to H3')
  })

  it('calls the frequency response reference a generated sequence rather than a sweep', () => {
    const rows = rowsToObject(frequencyResponseSettingsRows('FrequencyResponse', JSON.stringify({ stimulus: 'WhiteNoise', frequencySpanHz: 24000, rightChannelIsReference: false })))
    expect(rows.Reference).toBe('Generated sequence')
    expect(rows.Band).toBe('to 24.0 kHz')
    expect(rows.Sweep).toBeUndefined()
  })
})
