import { describe, expect, it } from 'vitest'
import { MEASUREMENT_KINDS } from '../measurements/kinds'
import { ineligibleReason, planSteps, rowFor, wiringPromptCount, type RunListCandidate } from './plan'

function candidate(id: number, kind: string, params: object = {}): RunListCandidate {
  return { id, kind, name: `M${id}`, paramsJson: JSON.stringify(params) }
}

describe('rowFor', () => {
  it('runs a measurement in the setup chosen for it, else in the one its settings propose', () => {
    expect(rowFor(candidate(1, 'ThdVsFrequency', { levelMode: 'OutputPower' }), null)).toMatchObject({
      setup: 'power-amp',
      proposed: 'power-amp',
      chosen: null,
    })
    expect(rowFor(candidate(1, 'ThdVsFrequency'), 'loopback')).toMatchObject({ setup: 'loopback', chosen: 'loopback' })
  })

  it('reads a setup id this build does not know as no choice', () => {
    expect(rowFor(candidate(1, 'FFTSpectrum'), 'some-future-setup')).toMatchObject({ setup: 'line-level', chosen: null })
  })
})

describe('ineligibleReason', () => {
  it('leaves out what has no end of its own', () => {
    expect(ineligibleReason('PotTracking', '{}')).not.toBeNull()
    expect(ineligibleReason('Monitor', '{"durationS":0}')).not.toBeNull()
    expect(ineligibleReason('Monitor', '{}')).not.toBeNull()
    expect(ineligibleReason('Monitor', '{"durationS":600}')).toBeNull()
  })

  it('lists every other kind', () => {
    for (const { kind } of MEASUREMENT_KINDS) {
      if (kind === 'PotTracking' || kind === 'Monitor') continue
      expect(ineligibleReason(kind, '{}'), kind).toBeNull()
    }
  })
})

describe('planSteps', () => {
  it('groups by setup in order of first appearance, keeping the sidebar order within a group', () => {
    const rows = [
      rowFor(candidate(1, 'FFTSpectrum'), null),
      rowFor(candidate(2, 'Impedance'), null),
      rowFor(candidate(3, 'ThdVsFrequency'), null),
      rowFor(candidate(4, 'Crosstalk'), null),
      rowFor(candidate(5, 'ImpulseResponse'), null),
    ]
    const steps = planSteps(rows)
    expect(steps.map((s) => s.row.id)).toEqual([1, 3, 5, 2, 4])
    expect(steps.map((s) => s.wire)).toEqual(['first', null, null, 'change', 'change'])
    expect(wiringPromptCount(steps)).toBe(3)
  })

  it('runs a measurement that re-cables mid-run last in its group, and asks for the bench back after it', () => {
    const rows = [
      rowFor(candidate(1, 'InputNoise'), null),
      rowFor(candidate(2, 'FFTSpectrum'), null),
      rowFor(candidate(3, 'Cmrr'), 'line-level'),
      rowFor(candidate(4, 'ThdVsFrequency'), null),
    ]
    const steps = planSteps(rows)
    expect(steps.map((s) => s.row.id)).toEqual([2, 4, 1, 3])
    expect(steps.map((s) => s.wire)).toEqual(['first', null, null, 'restore'])
  })

  it('plans nothing for nothing', () => {
    expect(planSteps([])).toEqual([])
  })
})
