import { describe, expect, it } from 'vitest'
import { QA40X_BENCH, benchFromStatus, benchSummary, deviceOf, hasConnector, plugsFor } from './bench'

describe('benchFromStatus', () => {
  it('draws a QA40x when there is no status, and for the simulator, which stands in for one', () => {
    expect(benchFromStatus(null)).toBe(QA40X_BENCH)
    expect(benchFromStatus({ deviceKind: 'Simulated', productName: 'Simulator' })).toMatchObject({
      output: 'qa40x',
      input: 'qa40x',
      split: false,
    })
  })

  it('labels a single device by its kind, and keeps its own name for the line above the figure', () => {
    const bench = benchFromStatus({ deviceKind: 'SoundCard', productName: 'MOTU M4' })
    expect(bench).toEqual({
      output: 'soundcard',
      input: 'soundcard',
      split: false,
      outputLabel: 'Sound card',
      deviceName: 'MOTU M4',
    })
    expect(benchSummary(bench)).toBe('MOTU M4')
    expect(benchSummary(benchFromStatus({ deviceKind: 'SoundCard' }))).toBe('Sound card')
  })

  it('draws a split bench as the half that plays and the half that captures', () => {
    const bench = benchFromStatus({ deviceKind: 'Split', splitOutputKind: 'SoundCard', splitInputKind: 'Hardware' })
    expect(bench).toMatchObject({ output: 'soundcard', input: 'qa40x', split: true })
    expect(deviceOf(bench, 'out-l+')).toBe('soundcard')
    expect(deviceOf(bench, 'in-r-')).toBe('qa40x')
  })
})

describe('connectors and plugs', () => {
  const card = benchFromStatus({ deviceKind: 'SoundCard' })
  const split = benchFromStatus({ deviceKind: 'Split', splitOutputKind: 'Hardware', splitInputKind: 'SoundCard' })

  it('gives a sound card its + positions only', () => {
    expect(hasConnector(card, 'out-l+')).toBe(true)
    expect(hasConnector(card, 'out-l-')).toBe(false)
    expect(hasConnector(split, 'out-l-')).toBe(true)
    expect(hasConnector(split, 'in-l-')).toBe(false)
  })

  it('fits shorting plugs to a QA40x input only', () => {
    expect(plugsFor(QA40X_BENCH, ['in-l-', 'in-r+'])).toEqual(['in-l-', 'in-r+'])
    expect(plugsFor(card, ['in-l-', 'in-r+'])).toEqual([])
    expect(plugsFor(split, ['in-l-'])).toEqual([])
  })
})
