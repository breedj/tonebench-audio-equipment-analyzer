import { describe, expect, it } from 'vitest'
import type { StoredFilterChain } from '../api/client'
import { FILTER_POSITIONS, positionIsApplied, type FilterBlockState } from './chain'
import { fromStoredChain, toChainRequest, useFilterChains } from './useFilterChains'

function block(over: Partial<FilterBlockState> = {}): FilterBlockState {
  return { id: 1, kind: 'lowpass', frequencyHz: 1000, q: 0.707, gainDb: 0, order: 2, bypassed: false, ...over }
}

describe('toChainRequest', () => {
  it('writes the server spelling of a kind', () => {
    const request = toChainRequest([block({ kind: 'highpass' })], false)
    expect(request?.blocks?.[0].kind).toBe('HighPass')
  })

  it('carries every property the block was composed with, bypass included', () => {
    const request = toChainRequest([block({ kind: 'peaking', q: 3, gainDb: -9, bypassed: true })], false)
    expect(request?.blocks?.[0]).toEqual({
      kind: 'Peaking',
      frequencyHz: 1000,
      q: 3,
      gainDb: -9,
      order: 2,
      bypassed: true,
    })
  })

  it('sends a bypassed block rather than dropping it, so the server sees the chain that is on screen', () => {
    // A bypassed block contributes no sections either side, so dropping it would change nothing
    // about the sound — and would make a saved measurement forget a block the user is about to
    // switch back on.
    expect(toChainRequest([block({ bypassed: true })], false)?.blocks).toHaveLength(1)
  })

  it('answers undefined for an empty chain, so an unfiltered request carries no field at all', () => {
    expect(toChainRequest([], false)).toBeUndefined()
  })

  it('carries the whole-chain bypass separately from each block’s own', () => {
    expect(toChainRequest([block()], true)?.bypassed).toBe(true)
    expect(toChainRequest([block()], false)?.bypassed).toBe(false)
  })
})

describe('fromStoredChain', () => {
  const stored: StoredFilterChain = {
    blocks: [
      { kind: 'HighPass', frequencyHz: 30, q: 0.707, gainDb: 0, order: 3, bypassed: false },
      { kind: 'Notch', frequencyHz: 50, q: 12, gainDb: 0, order: 2, bypassed: true },
    ],
    bypassed: false,
  }

  it('reads the server spelling back into the editor’s own', () => {
    let id = 1
    const { blocks } = fromStoredChain(stored, () => id++)
    expect(blocks.map((b) => b.kind)).toEqual(['highpass', 'notch'])
    expect(blocks[0].order).toBe(3)
    expect(blocks[1].bypassed).toBe(true)
  })

  it('gives every block a fresh id, since ids are the editor’s own bookkeeping', () => {
    let id = 7
    const { blocks } = fromStoredChain(stored, () => id++)
    expect(blocks.map((b) => b.id)).toEqual([7, 8])
  })

  it('drops a kind this build does not know rather than guessing at one', () => {
    // A block this build cannot draw is one it cannot apply either, and keeping it as a low-pass
    // would be a filter nobody composed.
    let id = 1
    const { blocks } = fromStoredChain(
      { blocks: [...stored.blocks, { kind: 'Allpass', frequencyHz: 1000, q: 1, gainDb: 0, order: 2, bypassed: false }], bypassed: false },
      () => id++,
    )
    expect(blocks).toHaveLength(2)
  })

  it('reads nothing at all as an empty chain', () => {
    let id = 1
    expect(fromStoredChain(null, () => id++)).toEqual({ blocks: [], bypassed: false })
    expect(fromStoredChain(undefined, () => id++)).toEqual({ blocks: [], bypassed: false })
  })

  it('round-trips what the editor sends', () => {
    let id = 1
    const composed = [block({ id: 1, kind: 'peaking', frequencyHz: 220, q: 1.8, gainDb: 6.5 })]
    const { blocks } = fromStoredChain(toChainRequest(composed, false) as StoredFilterChain, () => id++)
    expect(blocks[0]).toEqual({ ...composed[0], id: 1 })
  })
})

describe('the generator request', () => {
  it('is null until something is composed on a generator position', () => {
    const { reset, generatorRequest, add } = useFilterChains()
    for (const spec of FILTER_POSITIONS) reset(spec.position)
    expect(generatorRequest()).toBeNull()

    // An analysis chain is not sent: that path is not filtered yet.
    add('analysisLeft', 'lowpass', 48000)
    expect(generatorRequest()).toBeNull()

    add('generatorLeft', 'notch', 48000)
    expect(generatorRequest()?.left?.blocks).toHaveLength(1)
    expect(generatorRequest()?.right).toBeUndefined()
    for (const spec of FILTER_POSITIONS) reset(spec.position)
  })

  it('restores only the generator pair, leaving the analysis chains where they were', () => {
    const { reset, add, applyStoredGenerator, chains } = useFilterChains()
    for (const spec of FILTER_POSITIONS) reset(spec.position)

    add('analysisLeft', 'peaking', 48000)
    add('generatorLeft', 'lowpass', 48000)

    applyStoredGenerator({
      left: { blocks: [{ kind: 'HighPass', frequencyHz: 20, q: 0.707, gainDb: 0, order: 2, bypassed: false }], bypassed: false },
      right: null,
    })

    expect(chains.value.generatorLeft.map((b) => b.kind)).toEqual(['highpass'])
    expect(chains.value.generatorRight).toHaveLength(0)
    // Untouched: a measurement that stores no analysis chain must not clear the one on screen.
    expect(chains.value.analysisLeft.map((b) => b.kind)).toEqual(['peaking'])
    for (const spec of FILTER_POSITIONS) reset(spec.position)
  })

  it('clears a generator chain when the measurement stores none', () => {
    const { reset, add, applyStoredGenerator, chains } = useFilterChains()
    for (const spec of FILTER_POSITIONS) reset(spec.position)

    add('generatorRight', 'lowpass', 48000)
    applyStoredGenerator(null)
    expect(chains.value.generatorRight).toHaveLength(0)
  })
})

describe('which positions are applied', () => {
  it('is the generator pair and nothing else, for now', () => {
    // The whole of what the dialog's footer and the rail's own line are driven by. When the
    // analysis path is built, this is the one place that changes.
    expect(FILTER_POSITIONS.filter((p) => p.applied).map((p) => p.position)).toEqual([
      'generatorLeft',
      'generatorRight',
    ])
    expect(positionIsApplied('generatorLeft')).toBe(true)
    expect(positionIsApplied('analysisRight')).toBe(false)
  })

  it('gives a position that is not applied a note saying so', () => {
    for (const spec of FILTER_POSITIONS) {
      if (spec.applied) continue
      expect(spec.note.toLowerCase()).toContain('not built yet')
    }
  })
})
