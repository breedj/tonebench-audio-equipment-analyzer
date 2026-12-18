import { describe, expect, it } from 'vitest'
import { SIM_SUPPLY_RIPPLE, simPsrrDb, simRailLineDbv, simRippleRows } from './supplyRipple'

describe('the simulated supply-ripple bench', () => {
  it('holds the constants SimulatedSupplyRipple is built from', () => {
    expect(SIM_SUPPLY_RIPPLE).toEqual({ railRipplePeakToPeakV: 2, probeRatio: 10, rejectionDb: -30, decouplingCornerHz: 20, lineCount: 20 })
  })

  it('reads what SimulatedSupplyRippleTests pins: 44.15 dB at 100 Hz, 30 dB flat, 3 dB more at the corner', () => {
    for (const fs of [48000, 192000]) {
      expect(simPsrrDb(100, fs)).toBeGreaterThan(44.1)
      expect(simPsrrDb(100, fs)).toBeLessThan(44.2)
      expect(simPsrrDb(0.5, fs)).toBeCloseTo(30, 1)
      expect(simPsrrDb(20, fs)).toBeCloseTo(33.01, 1)
    }
  })

  it('draws a sawtooth whose lines fall as 1/k, read through the probe 20 dB lower', () => {
    expect(simRailLineDbv(1)).toBeCloseTo(-6.93, 2)
    expect(simRailLineDbv(2) - simRailLineDbv(1)).toBeCloseTo(-6.02, 2)
    const [first] = simRippleRows(50, 48000, 1)
    expect(first.freqHz).toBe(100)
    expect(first.probeDbv).toBeCloseTo(-26.93, 2)
    expect(first.outputDbv).toBeCloseTo(-51.08, 1)
  })
})
