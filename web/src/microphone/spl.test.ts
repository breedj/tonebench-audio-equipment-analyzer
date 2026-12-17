import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SPL_OF_ONE_PASCAL_DB, splMissingNote, splOffsetDb } from './spl'
import { parseSpectrumUnit, spectrumUnitOptions, unitAxisLabel, unitOffsetDb, unitSuffix } from '../spectrumUnits'

vi.mock('../api/client', () => ({ api: {} }))

describe('splOffsetDb', () => {
  it('puts 1 Pa at 93.979 dB SPL, not the 94 a calibrator is sold at', () => {
    expect(SPL_OF_ONE_PASCAL_DB).toBeCloseTo(93.9794, 4)
  })

  it('reads 10 mV from a 10 mV/Pa microphone as 93.98 dB SPL, and 100 mV as 113.98', () => {
    const offset = splOffsetDb(10)!
    expect(-40 + offset).toBeCloseTo(93.98, 2) // 10 mV = -40 dBV
    expect(-20 + offset).toBeCloseTo(113.98, 2) // 100 mV = -20 dBV
  })

  it('moves 6.02 dB for a sensitivity twice as high: a hotter microphone means less pressure per volt', () => {
    expect(splOffsetDb(10)! - splOffsetDb(20)!).toBeCloseTo(6.0206, 4)
  })

  it('has no answer without a usable sensitivity', () => {
    for (const bad of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(splOffsetDb(bad)).toBeNull()
  })
})

describe('the dB SPL spectrum unit', () => {
  it('converts per channel and is absent where a channel has no sensitivity', () => {
    expect(unitOffsetDb('dBSPL', 1.5, 20, 10)).toBeCloseTo(splOffsetDb(10)!, 9)
    expect(unitOffsetDb('dBSPL', 1.5, 20, null)).toBeNull()
  })

  it('ignores the ENBW and the DUT gain: it is a level, not a density', () => {
    expect(unitOffsetDb('dBSPL', undefined, 40, 12.6)).toBe(unitOffsetDb('dBSPL', 3, 0, 12.6))
  })

  it('round-trips as a stored unit and says what it is', () => {
    expect(parseSpectrumUnit('dBSPL')).toBe('dBSPL')
    expect(unitSuffix('dBSPL')).toBe('dB SPL')
    expect(unitAxisLabel('dBSPL')).toBe('Sound pressure (dB SPL)')
  })

  it('is offered only with microphone correction on, or when already in force', () => {
    const has = (opts: { value: string }[]) => opts.some((o) => o.value === 'dBSPL')
    expect(has(spectrumUnitOptions(false, 'dBV'))).toBe(false)
    expect(has(spectrumUnitOptions(true, 'dBV'))).toBe(true)
    // A measurement stored in dB SPL must not open on a blank select.
    expect(has(spectrumUnitOptions(false, 'dBSPL'))).toBe(true)
  })

  it('leaves the other units exactly as they were', () => {
    expect(unitOffsetDb('dBV', undefined, 20, 10)).toBe(0)
    expect(unitOffsetDb('dBVPerRootHz', 4, 0, 10)).toBeCloseTo(-10 * Math.log10(4), 9)
  })
})

describe('splMissingNote', () => {
  it('names a shown channel with no sensitivity, and only shown ones', () => {
    expect(splMissingNote([12.6, null], [true, true])).toBe('R: no microphone sensitivity, not drawn')
    expect(splMissingNote([12.6, null], [true, false])).toBeNull()
    expect(splMissingNote([null, null], [true, true])).toBe('L and R: no microphone sensitivity, not drawn')
    expect(splMissingNote([10, 12], [true, true])).toBeNull()
  })
})

describe('which sensitivity a trace converts by', () => {
  beforeEach(() => vi.resetModules())

  it('a stored result uses the sensitivity it recorded, per channel, never the library', async () => {
    const { storedSensitivityMvPerPa, storedMicrophoneName } = await import('./splReference')
    const detail = {
      paramsJson: JSON.stringify({ microphones: { left: { name: 'UMIK', sensitivityMvPerPa: 12.6 }, right: null } }),
    }
    expect(storedSensitivityMvPerPa(detail, 0)).toBe(12.6)
    expect(storedSensitivityMvPerPa(detail, 1)).toBeNull()
    expect(storedMicrophoneName(detail, 0)).toBe('UMIK')
    expect(storedSensitivityMvPerPa({ paramsJson: '{}' }, 0)).toBeNull()
    expect(storedSensitivityMvPerPa({ paramsJson: 'not json' }, 0)).toBeNull()
  })

  it('a live trace uses the assigned microphone, and none while correction is off', async () => {
    const { useMicrophones } = await import('./useMicrophones')
    const { liveSensitivityMvPerPa } = await import('./splReference')
    const store = useMicrophones()
    store.entries.value = [
      { name: 'Hot', points: [], sensitivityMvPerPa: 20, sourcePath: null, serial: null, notes: null, importedUtc: '' },
      { name: 'Unset', points: [], sensitivityMvPerPa: null, sourcePath: null, serial: null, notes: null, importedUtc: '' },
    ] as never
    store.inputs.value = { enabled: true, left: 'hot', right: 'Unset' }
    expect(liveSensitivityMvPerPa(0)).toBe(20)
    expect(liveSensitivityMvPerPa(1)).toBeNull()
    store.inputs.value = { enabled: false, left: 'Hot', right: null }
    expect(liveSensitivityMvPerPa(0)).toBeNull()
  })
})
