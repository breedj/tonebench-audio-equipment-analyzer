import { describe, expect, it } from 'vitest'
import type { StoredFilterChain } from '../api/client'
import { FILTER_POSITIONS, positionIsApplied, type FilterBlockState } from './chain'
import { wiresForCascade, type FilterWire } from './graph'
import { fromStoredChain, toChainRequest, useFilterChains } from './useFilterChains'

function block(over: Partial<FilterBlockState> = {}): FilterBlockState {
  return {
    id: 1,
    kind: 'lowpass',
    frequencyHz: 1000,
    q: 0.707,
    gainDb: 0,
    order: 2,
    bypassed: false,
    x: 0,
    y: 0,
    ...over,
  }
}

/** A line through whatever blocks are given, which is what every call below used to imply. */
function line(blocks: FilterBlockState[]): FilterWire[] {
  return wiresForCascade(blocks)
}

describe('toChainRequest', () => {
  it('writes the server spelling of a kind', () => {
    const request = toChainRequest([block({ kind: 'highpass' })], false, line([block({ kind: 'highpass' })]))
    expect(request?.blocks?.[0].kind).toBe('HighPass')
  })

  it('carries every property the block was composed with, bypass included', () => {
    const request = toChainRequest([block({ kind: 'peaking', q: 3, gainDb: -9, bypassed: true })], false, line([block({ kind: 'peaking', q: 3, gainDb: -9, bypassed: true })]))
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
    expect(toChainRequest([block({ bypassed: true })], false, line([block({ bypassed: true })]))?.blocks).toHaveLength(1)
  })

  it('answers undefined for an empty chain, so an unfiltered request carries no field at all', () => {
    expect(toChainRequest([], false, [])).toBeUndefined()
  })

  it('carries the whole-chain bypass separately from each block’s own', () => {
    expect(toChainRequest([block()], true, line([block()]))?.bypassed).toBe(true)
    expect(toChainRequest([block()], false, line([block()]))?.bypassed).toBe(false)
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

  it('reports which kinds it dropped, by the name the file stored', () => {
    // The whole of what dropping can honestly promise: the next write stores the chain WITHOUT the
    // block, so the loss is in the file from then on. A count would not say which build wrote it.
    let id = 1
    const { dropped } = fromStoredChain(
      {
        blocks: [
          ...stored.blocks,
          { kind: 'Allpass', frequencyHz: 1000, q: 1, gainDb: 0, order: 2, bypassed: false },
          { kind: 'Allpass', frequencyHz: 2000, q: 1, gainDb: 0, order: 2, bypassed: false },
          { kind: 'Tilt', frequencyHz: 3000, q: 1, gainDb: 0, order: 2, bypassed: false },
        ],
        bypassed: false,
      },
      () => id++,
    )
    // Without repeats: two blocks of one unknown kind are one thing to be told.
    expect(dropped).toEqual(['Allpass', 'Tilt'])
  })

  it('reports nothing dropped for a chain this build fully understands', () => {
    let id = 1
    expect(fromStoredChain(stored, () => id++).dropped).toEqual([])
  })

  it('reads nothing at all as an empty chain', () => {
    let id = 1
    const empty = {
      blocks: [],
      wires: [],
      bypassed: false,
      dropped: [],
      terminals: { source: null, sink: null },
    }
    expect(fromStoredChain(null, () => id++)).toEqual(empty)
    expect(fromStoredChain(undefined, () => id++)).toEqual(empty)
  })

  it('reads a terminal nobody dragged as not placed, so it stays derived', () => {
    let id = 1
    expect(fromStoredChain(stored, () => id++).terminals).toEqual({ source: null, sink: null })
  })

  it('reads a dragged terminal back where it was put', () => {
    let id = 1
    const { terminals } = fromStoredChain(
      { ...stored, sourceAt: { x: -220, y: 64 }, sinkAt: { x: 880, y: 64 } },
      () => id++,
    )
    expect(terminals).toEqual({ source: { x: -220, y: 64 }, sink: { x: 880, y: 64 } })
  })

  it('reads a coordinate that is not a number as not placed rather than as NaN', () => {
    let id = 1
    const { terminals } = fromStoredChain(
      { ...stored, sourceAt: { x: Number.NaN, y: 64 }, sinkAt: { x: 880 } },
      () => id++,
    )
    expect(terminals).toEqual({ source: null, sink: null })
  })

  it('sends a dragged terminal and omits one that was not', () => {
    const composed = [block({ id: 1, kind: 'notch', frequencyHz: 50, x: 0, y: 0 })]
    const sent = toChainRequest(composed, false, line(composed), {
      source: { x: -220, y: 64 },
      sink: null,
    })
    expect(sent?.sourceAt).toEqual({ x: -220, y: 64 })
    // Absent rather than null, so a patch nobody rearranged is byte-identical on the wire to one
    // from before the terminals could be moved.
    expect('sinkAt' in (sent ?? {})).toBe(false)
  })

  it('round-trips what the editor sends, wires and positions included', () => {
    let id = 1
    const composed = [
      block({ id: 1, kind: 'peaking', frequencyHz: 220, q: 1.8, gainDb: 6.5, x: 352, y: 48 }),
      block({ id: 2, kind: 'notch', frequencyHz: 50, q: 12, x: 704, y: 48 }),
    ]
    const sent = toChainRequest(composed, false, line(composed)) as StoredFilterChain
    const back = fromStoredChain(sent, () => id++)

    expect(back.blocks).toEqual([
      { ...composed[0], id: 1 },
      { ...composed[1], id: 2 },
    ])
    // The wires travel by index and come back on the ids the restore allocated.
    expect(back.wires).toEqual(line(back.blocks))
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
  it('is all four, and each note says where', () => {
    // Both paths reach the analyzer now: the generator's chains are filtered into the stimulus
    // before the DAC, the analysis chains into the capture before the FFT.
    expect(FILTER_POSITIONS.every((p) => p.applied)).toBe(true)
    expect(positionIsApplied('generatorLeft')).toBe(true)
    expect(positionIsApplied('analysisRight')).toBe(true)

    for (const spec of FILTER_POSITIONS) {
      const where = spec.position.startsWith('analysis') ? 'capture' : 'stimulus'
      expect(spec.note.toLowerCase()).toContain(where)
    }
  })

  it('tells the reader that an analysis chain changes the readings themselves', () => {
    // The distinction the rail's amber line and the dialog's footer both rest on: a generator
    // chain changes what the DUT is driven with, an analysis chain changes what every figure IS.
    for (const spec of FILTER_POSITIONS.filter((p) => p.position.startsWith('analysis')))
      expect(spec.note.toLowerCase()).toContain('reading')
  })
})

describe('the analysis request', () => {
  it('always carries both chains, so switching the last block off clears the filter', () => {
    // The opposite of the generator's, which answers null when there is nothing to send.
    // `spectrum-config` reads an absent field as "leave it alone", which is right for every other
    // setting on it and wrong here: an omitted chain would leave the analyzer filtering by a block
    // that is no longer on screen.
    const { reset, add, analysisRequest } = useFilterChains()
    for (const spec of FILTER_POSITIONS) reset(spec.position)

    expect(analysisRequest()).toEqual({ left: undefined, right: undefined })

    add('analysisLeft', 'lowpass', 48000)
    expect(analysisRequest().left?.blocks).toHaveLength(1)
    expect(analysisRequest().right).toBeUndefined()

    reset('analysisLeft')
    expect(analysisRequest().left).toBeUndefined()
    for (const spec of FILTER_POSITIONS) reset(spec.position)
  })

  it('does not carry the generator chains', () => {
    const { reset, add, analysisRequest } = useFilterChains()
    for (const spec of FILTER_POSITIONS) reset(spec.position)
    add('generatorLeft', 'notch', 48000)
    expect(analysisRequest()).toEqual({ left: undefined, right: undefined })
    for (const spec of FILTER_POSITIONS) reset(spec.position)
  })

  it('restores the analysis pair without touching the generator pair', () => {
    const { reset, add, applyStoredAnalysis, chains } = useFilterChains()
    for (const spec of FILTER_POSITIONS) reset(spec.position)

    add('generatorLeft', 'peaking', 48000)
    applyStoredAnalysis({
      left: { blocks: [{ kind: 'Notch', frequencyHz: 50, q: 10, gainDb: 0, order: 2, bypassed: false }], bypassed: false },
      right: null,
    })

    expect(chains.value.analysisLeft.map((b) => b.kind)).toEqual(['notch'])
    expect(chains.value.analysisRight).toHaveLength(0)
    expect(chains.value.generatorLeft.map((b) => b.kind)).toEqual(['peaking'])
    for (const spec of FILTER_POSITIONS) reset(spec.position)
  })
})
