import { describe, expect, it } from 'vitest'
import type { PotTrackingBinJson } from '../api/client'
import { potTrackingSeries } from './series'

const bin = (attenuationDb: number, meanErrorDb: number): PotTrackingBinJson => ({
  attenuationDb,
  meanErrorDb,
  minErrorDb: meanErrorDb - 0.1,
  maxErrorDb: meanErrorDb + 0.1,
  count: 1,
})

describe('potTrackingSeries', () => {
  it('lays every curve on the union of their bin centres, null where a curve has none', () => {
    // The server sends its bins from the top down; uPlot wants x ascending.
    const live = [bin(0, 0), bin(-1, 0.1), bin(-2, 0.2)]
    const stored = [[bin(-0.5, 0.05), bin(-1, 0.3)]]

    const s = potTrackingSeries(live, stored)

    expect(s.x).toEqual([-2, -1, -0.5, 0])
    expect(s.live).toEqual([0.2, 0.1, null, 0])
    expect(s.stored).toEqual([[null, 0.3, 0.05, null]])
  })

  it('meets bins reached by different arithmetic at one x', () => {
    const s = potTrackingSeries([bin(-0.1 * 3 - 0.2, 1)], [[bin(-0.5, 2)]])
    expect(s.x).toHaveLength(1)
    expect(s.live).toEqual([1])
    expect(s.stored).toEqual([[2]])
  })

  it('splits the band where a stretch was never turned through', () => {
    const live = [bin(0, 0), bin(-1, 0), bin(-2, 0), bin(-10, 0), bin(-11, 0)]
    const s = potTrackingSeries(live, [])

    expect(s.runs.map((r) => r.map((b) => b.attenuationDb))).toEqual([
      [-11, -10],
      [-2, -1, 0],
    ])
  })

  it('draws nothing from nothing', () => {
    const s = potTrackingSeries([], [])
    expect(s.x).toEqual([])
    expect(s.runs).toEqual([])
  })
})
