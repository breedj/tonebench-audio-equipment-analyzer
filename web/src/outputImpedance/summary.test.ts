import { describe, expect, it } from 'vitest'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { zoutReadings } from './readings'
import {
  RESOLUTION_STEP_DB,
  allBelowResolution,
  axisX,
  gainsNote,
  limitOhms,
  limitWorking,
  ohmsAxis,
  sameLimitChips,
  zoutFigure,
  zoutSummary,
  formatLimitOhms,
  warningWithoutLimitNote,
} from './summary'

const LOADS = { firstOhms: 8, secondOhms: 4 }
const dbOhms = (ohms: number) => 20 * Math.log10(ohms)

function trace(ohmsAt: [number, number][]): ImpedanceTrace {
  return { freqHz: ohmsAt.map((p) => p[0]), magnitudeMaxDbOhms: ohmsAt.map((p) => dbOhms(p[1])), phaseDeg: ohmsAt.map(() => 0) } as unknown as ImpedanceTrace
}

describe('the resolution limit', () => {
  it('is the 4.61 mΩ the design quotes for 8 Ω then 4 Ω at 0.005 dB', () => {
    expect(RESOLUTION_STEP_DB).toBe(0.005)
    expect(limitOhms(8, 4) * 1000).toBeCloseTo(4.61, 2)
  })
  it('gives ≈ 1.5 mΩ for 8 Ω against 2 Ω, the contrast the advice suggests', () => {
    expect(limitOhms(8, 2) * 1000).toBeCloseTo(1.54, 2)
  })
  it('reads an open second pass as R₁(q − 1)', () => {
    expect(limitOhms(8, null)).toBeCloseTo(8 * (10 ** (0.005 / 20) - 1), 9)
  })
})

describe('the summary', () => {
  const limited = () => {
    const t = trace([[19.04, 0.001], [902, 0.001], [20000, 0.001]])
    return zoutReadings(t, 8, false, { resolutionOhms: limitOhms(8, 4), unresolvedHz: [19.04, 902, 20000] })!
  }
  it('is a limit, led by "too low to measure", when every point is below the resolution', () => {
    const r = limited()
    expect(allBelowResolution(r)).toBe(true)
    const s = zoutSummary(r, 8, false, LOADS)
    expect(s.state).toBe('limit')
    expect(s.title).toBe('Too low to measure — below this setup’s resolution')
    expect(s.text).toContain('8 Ω and 4 Ω passes differed by less than 0.005 dB')
    expect(s.zout).toEqual({ bound: '<', value: '4.61', unit: 'mΩ' })
    expect(s.df.bound).toBe('>')
    expect(s.df.value).toBe('1736')
    expect(s.dfNote).toBe('re 8 Ω (8 Ω ÷ 4.61 mΩ)')
  })
  it('collapses the identical rows to one line of labels', () => {
    expect(sameLimitChips(limited())).toEqual(['19.0 Hz', '902 Hz', '20.0 kHz', 'worst', 'median'])
  })
  it('is a reading when the points are above the resolution', () => {
    const t = trace([[20, 0.8], [1000, 0.894], [20000, 1.4]])
    const r = zoutReadings(t, 8, false, { resolutionOhms: limitOhms(8, 4), unresolvedHz: [] })!
    expect(allBelowResolution(r)).toBe(false)
    const s = zoutSummary(r, 8, false, LOADS)
    expect(s.state).toBe('measured')
    expect(s.zout.bound).toBeNull()
    expect(s.title).toContain('at 1.00 kHz')
  })
  it('says a referenced run is complex', () => {
    expect(zoutSummary(limited(), 8, true, LOADS).zoutNote).toBe('complex; right channel is the reference')
  })
  it('splits a bound off its number and unit', () => {
    expect(zoutFigure('< 4.6 mΩ')).toEqual({ bound: '<', value: '4.6', unit: 'mΩ' })
    expect(zoutFigure('286')).toEqual({ bound: null, value: '286', unit: '' })
  })
})

describe('the log scale', () => {
  it('runs 1 mΩ to 10 Ω with the damping factor each decade stands for', () => {
    const axis = ohmsAxis([0.00461], 8)
    expect(axis.ticks.map((t) => t.label)).toEqual(['1 mΩ', '10 mΩ', '100 mΩ', '1 Ω', '10 Ω'])
    expect(axis.ticks.map((t) => t.df)).toEqual(['DF 8000', 'DF 800', 'DF 80', 'DF 8', 'DF 0.8'])
  })
  it('widens to take in a value outside it', () => {
    expect(ohmsAxis([200], 8).toOhms).toBe(1000)
    expect(ohmsAxis([1e-5], 8).fromOhms).toBe(1e-5)
  })
  it('places a value by its logarithm', () => {
    const axis = ohmsAxis([], 8)
    const box = { left: 0, right: 400 }
    expect(axisX(axis, box, 1e-3)).toBe(0)
    expect(axisX(axis, box, 10)).toBe(400)
    expect(axisX(axis, box, 0.1)).toBeCloseTo(200, 6)
  })
})

describe('how it was measured', () => {
  it('says the gains are identical, or by how much they differ', () => {
    expect(gainsNote(-2.208, -2.208)).toBe('identical in both passes')
    expect(gainsNote(-2.208, -2.248)).toBe('differ by 0.040 dB')
    expect(gainsNote(null, -2)).toBe('')
  })
  it('shows the working and the lever, which is contrast', () => {
    const w = limitWorking(LOADS, limitOhms(8, 4))!
    expect(w.formula).toBe('Z = R₁R₂(q − 1) / (R₂ − R₁·q), q = 10^(−0.005/20)')
    expect(w.limit).toBe('4.61 mΩ')
    expect(w.advice).toContain('8 Ω vs 2 Ω gives ≈ 1.54 mΩ')
  })
  it('has no working where there is no limit', () => {
    expect(limitWorking(LOADS, null)).toBeNull()
  })
})

describe('a limit to three figures', () => {
  it('prints 4.61 mΩ where the chips print 4.6', () => {
    expect(formatLimitOhms(0.004611)).toBe('4.61 mΩ')
    expect(formatLimitOhms(0.0000123)).toBe('12.3 µΩ')
    expect(formatLimitOhms(1.234)).toBe('1.23 Ω')
  })
  it('takes the server’s every-point sentence out of the warning, and only that one', () => {
    const every = "At every point the two passes' gains differed by less than 0.005 dB, the finest difference this measurement resolves: Zout there is below 4.61 mΩ and the damping factor above 1736 against 8 Ω, rather than the figure drawn."
    expect(warningWithoutLimitNote(every)).toBeNull()
    expect(warningWithoutLimitNote(`${every} Another note.`)).toBe('Another note.')
    expect(warningWithoutLimitNote('At 3 points the two passes differed by less than 0.005 dB.')).toBe('At 3 points the two passes differed by less than 0.005 dB.')
  })
})
