import { describe, expect, it } from 'vitest'
import { SIM_COMMON_MODE, simCmrrDb, simCommonModeGainDb } from './commonMode'

describe('the simulated balanced input, common mode', () => {
  it('holds the constants SimulatedDut.CommonModeSection is built from', () => {
    expect(SIM_COMMON_MODE).toEqual({ gainDb: -70, zeroHz: 1000, poleHz: 200000 })
  })

  it('reads what a CMRR run measured on it at 48 kHz (2026-12-14, Straight wire then the model)', () => {
    // The run's own figures: differential 6.000 dB (the preview's −6 dB external gain undone) less
    // the common-mode gain, at the grid's own frequencies.
    expect(simCmrrDb(19.53, 48000)).toBeCloseTo(69.998, 2)
    expect(simCmrrDb(1464.844, 48000)).toBeCloseTo(65.0146, 2)
    expect(simCmrrDb(20015.62, 48000)).toBeCloseTo(35.196, 2)
  })

  it('is exact at the zero and steeper than the analog curve near Nyquist', () => {
    expect(simCommonModeGainDb(1000, 48000)).toBeCloseTo(-70 + 20 * Math.log10(Math.SQRT2), 2)
    const analogAt20k = -70 + 20 * Math.log10(Math.hypot(1, 20)) - 20 * Math.log10(Math.hypot(1, 0.1))
    expect(simCommonModeGainDb(20000, 48000)).toBeGreaterThan(analogAt20k + 8)
    // At 192 kHz the warp is small at 20 kHz.
    expect(Math.abs(simCommonModeGainDb(20000, 192000) - analogAt20k)).toBeLessThan(0.6)
  })
})
