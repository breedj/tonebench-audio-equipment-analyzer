import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runWarningOf, runWarningSections } from './generic'

/**
 * The run's warning line on paper. On screen it is a line under the chart that goes with the next
 * run; a stored result keeps it in its params (`warning`), and a report prints it beside the
 * readings it qualifies, or a qualified curve prints as a clean one.
 */
describe('runWarningOf', () => {
  it('reads what is on screen for the live subject', () => {
    expect(runWarningOf({ runWarning: '  The sweep starts at 10 Hz. ', paramsJson: '{}' })).toBe('The sweep starts at 10 Hz.')
  })

  it("reads a stored result's own params", () => {
    expect(runWarningOf({ paramsJson: JSON.stringify({ warning: 'Two records broke.' }) })).toBe('Two records broke.')
  })

  it('is null for a clean run, and for params that are not a warning', () => {
    expect(runWarningOf({ runWarning: null, paramsJson: '{}' })).toBeNull()
    expect(runWarningOf({ runWarning: '   ', paramsJson: '' })).toBeNull()
    expect(runWarningOf({ paramsJson: 'not json' })).toBeNull()
    expect(runWarningOf({ paramsJson: JSON.stringify({ warning: 3 }) })).toBeNull()
    expect(runWarningOf({ paramsJson: 'null' })).toBeNull()
  })

  it('is a callout when there is one, and nothing when there is not', () => {
    expect(runWarningSections({ paramsJson: JSON.stringify({ warning: 'w' }) })).toEqual([
      { kind: 'callout', title: 'Run warning.', text: 'w' },
    ])
    expect(runWarningSections({ paramsJson: '{}' })).toEqual([])
  })
})

describe('the chapters that print it', () => {
  // A helper nothing calls is a warning that is stored and never printed.
  it.each(['frequencyResponse', 'impulseResponse', 'impedance'])('%s prints the run warning', (name) => {
    const source = readFileSync(fileURLToPath(new URL(`./${name}.ts`, import.meta.url)), 'utf8')
    expect(source).toMatch(/sections\.push\(\.\.\.runWarningSections\(subject\)\)/)
  })

  it('and the live report hands each of them the warning on screen', () => {
    const app = readFileSync(fileURLToPath(new URL('../../App.vue', import.meta.url)), 'utf8')
    for (const warning of ['responseWarning', 'impulseWarning', 'impedanceWarning'])
      expect(app).toContain(`subject.runWarning = ${warning}.value`)
  })
})
