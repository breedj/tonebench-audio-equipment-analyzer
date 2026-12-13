import { describe, expect, it } from 'vitest'
import { SIM_WARM_UP, simWarmUpGainDb, simWarmUpH2Percent, simWarmUpSettleS } from './warmUp'

describe('the simulated warming amplifier', () => {
  it('starts where SimulatedWarmUp.Default starts and closes with its time constant', () => {
    // The figures SimulatedWarmUpTests pins server-side.
    expect(SIM_WARM_UP.timeConstantS).toBe(60)
    expect(simWarmUpGainDb(0)).toBe(-1)
    expect(simWarmUpGainDb(60)).toBeCloseTo(-Math.exp(-1), 12)
    expect(simWarmUpH2Percent(0)).toBe(2)
    expect(simWarmUpH2Percent(1e6)).toBeCloseTo(0.2, 12)
  })

  it('settles in τ·ln(error / tolerance): three minutes for the level at ±0.05 dB', () => {
    expect(simWarmUpSettleS(1, 0.05)).toBeCloseTo(60 * Math.log(20), 9)
    expect(simWarmUpSettleS(1, 0.05)).toBeCloseTo(179.74, 2)
    expect(simWarmUpSettleS(0.01, 0.05)).toBe(0)
  })
})
