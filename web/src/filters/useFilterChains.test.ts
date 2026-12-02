import { describe, expect, it } from 'vitest'
import { isRef } from 'vue'
import type { StoredFilterChain } from '../api/client'
import {
  EDITABLE_POSITIONS,
  FILTER_POSITIONS,
  positionIsApplied,
  SCRATCH_POSITION,
  type FilterBlockState,
} from './chain'
import { NODE_GAP_X, NODE_WIDTH, TERMINAL, wiresForCascade, type FilterWire } from './graph'
import {
  fromStoredChain,
  patchSignature,
  toChainRequest,
  useFilterChains,
} from './useFilterChains'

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
      name: null,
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
  it('is all six, and each note says where', () => {
    // Every path reaches the analyzer: the generator's chains are filtered into the stimulus before
    // the DAC, the pass-through's on the way through, and the analysis chains into the capture
    // before the FFT.
    expect(FILTER_POSITIONS.every((p) => p.applied)).toBe(true)
    expect(positionIsApplied('generatorLeft')).toBe(true)
    expect(positionIsApplied('passthroughLeft')).toBe(true)
    expect(positionIsApplied('analysisRight')).toBe(true)

    for (const spec of FILTER_POSITIONS) {
      const where = spec.position.startsWith('analysis')
        ? 'capture'
        : spec.position.startsWith('passthrough')
          ? 'through'
          : 'stimulus'
      expect(spec.note.toLowerCase(), spec.position).toContain(where)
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

describe('arming a wire, then picking a kind', () => {
  it('drops the block into that wire and leaves every other one alone', () => {
    const store = useFilterChains()
    store.reset('generatorLeft')
    const first = store.add('generatorLeft', 'lowpass', 192_000)
    const second = store.add('generatorLeft', 'notch', 192_000)
    const before = store.wires.value.generatorLeft
    const secondWasAt = { ...store.chains.value.generatorLeft.find((b) => b.id === second.id)! }

    const wire = { from: first.id, to: second.id }
    const inserted = store.insert('generatorLeft', 'peaking', 192_000, wire)

    const after = store.wires.value.generatorLeft
    expect(after).toContainEqual({ from: first.id, to: inserted.id })
    expect(after).toContainEqual({ from: inserted.id, to: second.id })
    expect(after).not.toContainEqual(wire)
    // Everything that was not the wire pointed at survives untouched -- which is the whole
    // difference from `add`, that rewires the output.
    for (const w of before.filter((w) => w.from !== wire.from || w.to !== wire.to)) {
      expect(after).toContainEqual(w)
    }
    // It takes the downstream block's place, and that block has moved along to make room.
    const after2 = store.chains.value.generatorLeft
    const placed = after2.find((b) => b.id === inserted.id)!
    const moved = after2.find((b) => b.id === second.id)!
    expect(placed.x).toBe(secondWasAt.x)
    expect(moved.x).toBe(secondWasAt.x + NODE_WIDTH + NODE_GAP_X)
  })

  it('clears the arming, so a second press appends rather than stacking into a wire that has gone', () => {
    const store = useFilterChains()
    store.reset('generatorLeft')
    const only = store.add('generatorLeft', 'lowpass', 192_000)
    const wire = { from: only.id, to: TERMINAL }
    store.armInsert(wire)
    expect(store.insertAt.value).not.toBeNull()

    store.insert('generatorLeft', 'gain', 192_000, wire)
    expect(store.insertAt.value).toBeNull()
  })

  it('pressing the armed wire again disarms it, and another wire re-arms', () => {
    const store = useFilterChains()
    store.reset('generatorLeft')
    const a = { from: TERMINAL, to: 1 }
    const b = { from: 1, to: TERMINAL }

    store.armInsert(a)
    store.armInsert(a)
    expect(store.insertAt.value).toBeNull()

    store.armInsert(a)
    store.armInsert(b)
    expect(store.insertAt.value).toEqual(b)
  })
})

describe('the store is one store', () => {
  it('hands every caller the same refs', () => {
    // The + that arms a wire is in the canvas and the palette that fills it is in the dialog, so
    // two components call this and must see one value. `insertAt` was declared inside the function
    // for an hour, which gave each caller a ref of its own: the wire lit up correctly while the
    // dialog read a second one that was never anything but null, and the palette quietly appended
    // at the output instead -- which is what it does anyway, so nothing said it had happened.
    //
    // Asserted over the whole surface rather than that one field, because the next field added in
    // the wrong scope fails exactly the same way and just as quietly.
    const first = useFilterChains() as Record<string, unknown>
    const second = useFilterChains() as Record<string, unknown>

    const refs = Object.keys(first).filter((key) => isRef(first[key]))
    expect(refs.length, 'this should be checking something').toBeGreaterThan(4)
    for (const key of refs) {
      expect(second[key], `${key} should be shared, not one per caller`).toBe(first[key])
    }
  })

  it('an armed wire is visible to a second caller', () => {
    const canvas = useFilterChains()
    const dialog = useFilterChains()
    canvas.armInsert({ from: TERMINAL, to: 1 })
    expect(dialog.insertAt.value).toEqual({ from: TERMINAL, to: 1 })
    canvas.armInsert(null)
    expect(dialog.insertAt.value).toBeNull()
  })
})

/**
 * Which library entry a patch came from, and the one rule that makes the name worth storing: it is
 * true or it is absent.
 *
 * <p>The name is provenance. A measurement records the whole chain by value and the name beside it,
 * so an entry somebody has since renamed or deleted costs a stored measurement nothing — which is
 * what `ImpulseResponseParameters.ReferenceCalibrationId` has to be documented around. What this
 * block guards is the other half: a name that outlived the patch being that entry would be a claim
 * about provenance that is simply false.</p>
 */
describe('a patch’ library provenance', () => {
  it('omits the name when there is none, so an unnamed patch is what it always was', () => {
    const request = toChainRequest([block()], false, line([block()]))
    expect(request).not.toHaveProperty('name')
  })

  it('carries the name when there is one', () => {
    const request = toChainRequest([block()], false, line([block()]), undefined, 'Hum notch')
    expect(request?.name).toBe('Hum notch')
  })

  it('reads a stored name back, and a blank one as none', () => {
    const stored = (over: Partial<StoredFilterChain>): StoredFilterChain => ({
      blocks: [{ kind: 'LowPass', frequencyHz: 1000, q: 0.707, gainDb: 0, order: 2, bypassed: false }],
      bypassed: false,
      ...over,
    })

    expect(fromStoredChain(stored({ name: 'Tweeter guard' }), () => 1).name).toBe('Tweeter guard')
    expect(fromStoredChain(stored({ name: '  Padded  ' }), () => 1).name).toBe('Padded')
    expect(fromStoredChain(stored({ name: '   ' }), () => 1).name).toBeNull()
    expect(fromStoredChain(stored({}), () => 1).name).toBeNull()
    expect(fromStoredChain(null, () => 1).name).toBeNull()
  })

  /**
   * The signature excludes the layout and the terminals, which mirrors `FilterChainSpec.Equals` and
   * is the same statement: where a node sits is not what the filter does. Dragging a node must not
   * make a patch stop being the entry it was loaded from.
   */
  it('is unmoved by dragging a node or a terminal, and changed by editing one', () => {
    const at = (x: number, y: number) => [block({ x, y })]

    expect(patchSignature(at(0, 0), false, line(at(0, 0))))
      .toBe(patchSignature(at(400, 90), false, line(at(400, 90))))

    expect(patchSignature([block({ frequencyHz: 1000 })], false, line([block()])))
      .not.toBe(patchSignature([block({ frequencyHz: 2000 })], false, line([block()])))

    // The whole-chain bypass counts, because it changes what is in the path.
    expect(patchSignature([block()], false, line([block()])))
      .not.toBe(patchSignature([block()], true, line([block()])))
  })

  it('keeps the name while the patch is that entry, and drops it once it is not', () => {
    const store = useFilterChains()

    store.applyStoredGenerator({
      left: {
        blocks: [{ kind: 'Notch', frequencyHz: 50, q: 8, gainDb: 0, order: 2, bypassed: false }],
        bypassed: false,
        name: 'Hum notch',
      },
      right: null,
    })

    expect(store.chainName('generatorLeft')).toBe('Hum notch')

    // Moving the block is not editing the filter, so the provenance survives it.
    const moved = store.chains.value.generatorLeft.map((b) => ({ ...b, x: b.x + 120 }))
    store.chains.value = { ...store.chains.value, generatorLeft: moved }
    expect(store.chainName('generatorLeft')).toBe('Hum notch')

    // Retuning it is, so the name goes rather than claiming a patch that is no longer that one.
    const retuned = store.chains.value.generatorLeft.map((b) => ({ ...b, frequencyHz: 60 }))
    store.chains.value = { ...store.chains.value, generatorLeft: retuned }
    expect(store.chainName('generatorLeft')).toBeNull()

    // And the request follows it, which is what reaches params_json.
    expect(store.generatorRequest()?.left).not.toHaveProperty('name')
  })
})

/**
 * The designer's workspace, and the one property that makes a global designer safe to offer.
 *
 * <p>`scratch` is not a position: it is left out of `FILTER_POSITIONS`, so the strip never offers
 * it, the rail never lists it, and App.vue's two push watchers never read it. A patch composed
 * there reaches no measurement and no analyzer <b>by construction</b> rather than by a check
 * somebody has to remember — which is what the alternative would have needed, the six
 * positions in this store belonging to whichever FFT measurement is open.</p>
 */
describe('the designer’ scratch workspace', () => {
  it('is not one of the six positions, and is not applied', () => {
    expect(FILTER_POSITIONS.map((spec) => spec.position)).not.toContain(SCRATCH_POSITION)
    expect(positionIsApplied(SCRATCH_POSITION)).toBe(false)

    // And the six still are, which is the half this must not have cost.
    for (const spec of FILTER_POSITIONS) expect(positionIsApplied(spec.position)).toBe(true)
  })

  it('is editable all the same, so the store holds a slot for it', () => {
    expect(EDITABLE_POSITIONS).toEqual([...FILTER_POSITIONS.map((s) => s.position), SCRATCH_POSITION])

    const store = useFilterChains()
    expect(store.chains.value[SCRATCH_POSITION]).toEqual([])
    expect(store.wires.value[SCRATCH_POSITION]).toEqual([])
    expect(store.bypassAll.value[SCRATCH_POSITION]).toBe(false)
  })

  it('composes without touching what the six positions send', () => {
    const store = useFilterChains()
    for (const spec of FILTER_POSITIONS) store.reset(spec.position)
    store.reset(SCRATCH_POSITION)

    store.add(SCRATCH_POSITION, 'lowpass', 48000)

    expect(store.chains.value[SCRATCH_POSITION]).toHaveLength(1)

    // The requests are what reach the device and params_json. Nothing composed on scratch may
    // appear in either: the generator's stays null, which is the shape that takes the server's own
    // unfiltered path, and the analysis pair stays empty.
    expect(store.generatorRequest()).toBeNull()
    expect(store.analysisRequest()).toEqual({ left: undefined, right: undefined })

    store.reset(SCRATCH_POSITION)
  })

  it('is not bypassed by the rail’s Bypass all, which is about the applied six', () => {
    const store = useFilterChains()
    store.setAllBypassed(true)

    for (const spec of FILTER_POSITIONS) expect(store.bypassAll.value[spec.position]).toBe(true)
    expect(store.bypassAll.value[SCRATCH_POSITION]).toBe(false)

    store.setAllBypassed(false)
  })
})

/**
 * Undo and redo, added 2026-12-02: a patch is minutes of work, and Reset, a block's ✕ and a library
 * load each took it in one press with nothing to bring it back.
 */
describe('undo and redo', () => {
  const at = 'generatorLeft' as const

  function fresh() {
    const store = useFilterChains()
    store.reset(at)
    // Reset itself is undoable, so the history is started again by restoring an empty measurement.
    store.applyStoredGenerator(null)
    return store
  }

  it('takes back an added block, and puts it back', () => {
    const store = fresh()
    store.add(at, 'lowpass', 48000)
    expect(store.chains.value[at]).toHaveLength(1)
    expect(store.undoLabel(at)).toBe('Add Low-pass')

    expect(store.undo(at)).toBe(true)
    expect(store.chains.value[at]).toEqual([])
    expect(store.wires.value[at]).toEqual([])

    expect(store.redoLabel(at)).toBe('Add Low-pass')
    expect(store.redo(at)).toBe(true)
    expect(store.chains.value[at]).toHaveLength(1)
  })

  it('brings a whole patch back after Reset', () => {
    const store = fresh()
    store.add(at, 'lowpass', 48000)
    store.add(at, 'notch', 48000)
    const blocks = store.chains.value[at]
    const wires = store.wires.value[at]

    store.reset(at)
    expect(store.chains.value[at]).toEqual([])

    store.undo(at)
    expect(store.chains.value[at]).toBe(blocks)
    expect(store.wires.value[at]).toBe(wires)
  })

  it('folds a slider drag into one entry', () => {
    const store = fresh()
    const block = store.add(at, 'lowpass', 48000)
    const before = store.chains.value[at][0].frequencyHz

    for (const freqHz of [1100, 1200, 1300, 1400, 1500]) store.update(at, block.id, { frequencyHz: freqHz })
    expect(store.chains.value[at][0].frequencyHz).toBe(1500)

    store.undo(at)
    expect(store.chains.value[at][0].frequencyHz).toBe(before)
    // And the next Undo is the block itself, not another step of the drag.
    expect(store.undoLabel(at)).toBe('Add Low-pass')
  })

  it('keeps each position’s history to itself', () => {
    const store = fresh()
    store.reset('generatorRight')
    store.add(at, 'lowpass', 48000)
    store.add('generatorRight', 'notch', 48000)

    store.undo(at)
    expect(store.chains.value[at]).toEqual([])
    expect(store.chains.value.generatorRight).toHaveLength(1)
    store.reset('generatorRight')
  })

  it('starts again when a measurement is restored', () => {
    // An Undo that walked back into the previous measurement's edits would write them onto this one.
    const store = fresh()
    store.add(at, 'lowpass', 48000)
    store.applyStoredGenerator(null)
    expect(store.undoLabel(at)).toBeNull()
    expect(store.undo(at)).toBe(false)
  })

  it('takes back a removed wire', () => {
    const store = fresh()
    const block = store.add(at, 'lowpass', 48000)
    const wire = { from: block.id, to: TERMINAL }
    store.disconnect(at, wire)
    expect(store.wires.value[at]).not.toContainEqual(wire)

    store.undo(at)
    expect(store.wires.value[at]).toContainEqual(wire)
  })
})

describe('copying a patch to the other channel', () => {
  it('copies blocks and wires with ids of their own, so the two can then differ', () => {
    const store = useFilterChains()
    store.applyStoredGenerator(null)
    const first = store.add('generatorLeft', 'lowpass', 48000)
    store.add('generatorLeft', 'notch', 48000)

    store.copyTo('generatorLeft', 'generatorRight')

    const left = store.chains.value.generatorLeft
    const right = store.chains.value.generatorRight
    expect(right.map((b) => b.kind)).toEqual(left.map((b) => b.kind))
    expect(right.map((b) => b.id)).not.toEqual(left.map((b) => b.id))

    // The same shape of patch: the same requests, ids aside, which is what reaches the analyzer.
    const request = store.generatorRequest()!
    expect(request.right!.blocks).toEqual(request.left!.blocks)
    expect(request.right!.edges).toEqual(request.left!.edges)

    // Editing one leaves the other alone.
    store.update('generatorLeft', first.id, { frequencyHz: 123 })
    expect(store.chains.value.generatorRight[0].frequencyHz).not.toBe(123)

    // And it is undoable on the side it landed on.
    expect(store.undoLabel('generatorRight')).toBe('Copy from Generator L')
    store.undo('generatorRight')
    expect(store.chains.value.generatorRight).toEqual([])

    store.applyStoredGenerator(null)
  })
})
