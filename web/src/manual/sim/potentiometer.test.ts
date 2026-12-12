import { describe, expect, it } from 'vitest'
import {
  SIM_POT_PERIOD_SECONDS,
  simPotCurve,
  simPotLeftAttenuationDb,
  simPotRightAttenuationDb,
  simPotTrackingErrorDb,
} from './potentiometer'

describe('the simulated stereo pot', () => {
  it('turns on the schedule SimulatedPotentiometer.Default turns on', () => {
    // The figures SimulatedPotentiometerTests pins server-side.
    expect(SIM_POT_PERIOD_SECONDS).toBe(56)
    expect(simPotLeftAttenuationDb(3)).toBe(0)
    expect(simPotLeftAttenuationDb(16)).toBeCloseTo(-40, 12)
    expect(simPotLeftAttenuationDb(31)).toBe(-96)
    expect(simPotLeftAttenuationDb(44)).toBeCloseTo(-48, 12)
    expect(simPotLeftAttenuationDb(56 + 16)).toBeCloseTo(-40, 12)
  })

  it('tracks to within 0.1 dB to −23 dB, is 1 dB out at −50 and 7.1 dB at the end stop', () => {
    expect(simPotTrackingErrorDb(0)).toBeCloseTo(0, 12)
    expect(simPotTrackingErrorDb(-23)).toBeLessThan(0.1)
    expect(simPotTrackingErrorDb(-50)).toBeCloseTo(1, 12)
    expect(simPotTrackingErrorDb(-96)).toBeCloseTo(7.077888, 6)
    expect(simPotRightAttenuationDb(0)).toBeCloseTo(0.3, 12)
  })

  it('draws, referenced, the curve the app measured on 2026-12-12', () => {
    // Read off the Measurements tab against --simulate: +0.22 at −30 dB, +0.98 at −50 dB.
    const curve = simPotCurve(0, -96, 0.1, true)
    const at = (x: number) => curve.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best))[1]
    expect(at(-30)).toBeCloseTo(0.22, 1)
    expect(at(-50)).toBeCloseTo(0.98, 1)
    // Unreferenced it is the same curve less the mismatch.
    const [x, y] = simPotCurve(0, 0, 1, false)[0]
    expect(x).toBeCloseTo(0, 12)
    expect(y).toBeCloseTo(-0.3, 12)
  })
})
