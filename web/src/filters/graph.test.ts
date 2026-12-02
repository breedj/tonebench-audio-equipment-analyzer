import { describe, expect, it } from 'vitest'
import {
  allowedTargets,
  autoLayout,
  NODE_GAP_X,
  NODE_WIDTH,
  patchIsUnity,
  patchResponder,
  TERMINAL,
  topologicalOrder,
  validatePatch,
  wireIsAllowed,
  insertionPlace,
  makeRoomAt,
  PATCH_SINK_ID,
  PATCH_SOURCE_ID,
  patchIdOf,
  patchNodeIdOf,
  patchWireIdOf,
  patchWireOf,
  wiresForCascade,
  wiresWithInsertion,
  type FilterWire,
  type PatchNode,
} from './graph'
import { responseAt, sectionsFor, type FilterKind } from './biquad'

const RATE = 48000

function node(id: number, kind: FilterKind, frequencyHz: number, extra: Partial<PatchNode> = {}): PatchNode {
  return { id, kind, frequencyHz, q: 0.707, gainDb: 0, order: 2, bypassed: false, ...extra }
}

function db(nodes: readonly PatchNode[], wires: readonly FilterWire[], freqHz: number): number {
  return patchResponder(nodes, wires, RATE).responseAt(freqHz).magnitudeDb
}

describe('wiresForCascade', () => {
  it('is the line a plain chain is', () => {
    const nodes = [node(7, 'lowpass', 1000), node(9, 'highpass', 100)]
    expect(wiresForCascade(nodes)).toEqual([
      { from: TERMINAL, to: 7 },
      { from: 7, to: 9 },
      { from: 9, to: TERMINAL },
    ])
  })

  it('is nothing at all for an empty chain, rather than a bare wire across', () => {
    // A patch with no blocks is unity either way, but a wire nobody drew would appear on the canvas
    // the moment a stored empty chain was opened.
    expect(wiresForCascade([])).toEqual([])
  })
})

describe('topologicalOrder', () => {
  it('puts every node after whatever feeds it', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 100), node(3, 'notch', 50)]
    const order = topologicalOrder(nodes, [
      { from: TERMINAL, to: 3 },
      { from: 3, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: TERMINAL },
    ])
    expect(order).toEqual([3, 1, 2])
  })

  it('is null for a loop', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 100)]
    expect(
      topologicalOrder(nodes, [
        { from: 1, to: 2 },
        { from: 2, to: 1 },
      ]),
    ).toBeNull()
  })

  it('ignores the terminals, which cannot be part of a loop', () => {
    const nodes = [node(1, 'lowpass', 1000)]
    // Source into it, it into the sink, and a wire straight across: no loop.
    expect(
      topologicalOrder(nodes, [
        { from: TERMINAL, to: 1 },
        { from: 1, to: TERMINAL },
        { from: TERMINAL, to: TERMINAL },
      ]),
    ).toEqual([1])
  })
})

describe('validatePatch', () => {
  const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 100)]

  it('accepts a patch with a split, a sum and an unwired block', () => {
    expect(
      validatePatch([...nodes, node(3, 'notch', 50)], [
        { from: TERMINAL, to: 1 },
        { from: TERMINAL, to: 2 },
        { from: 1, to: TERMINAL },
        { from: 2, to: TERMINAL },
      ]),
    ).toBeNull()
  })

  it('refuses a loop', () => {
    expect(
      validatePatch(nodes, [
        { from: 1, to: 2 },
        { from: 2, to: 1 },
      ]),
    ).toMatch(/loop/i)
  })

  it('refuses a block wired to itself', () => {
    expect(validatePatch(nodes, [{ from: 1, to: 1 }])).toMatch(/itself/)
  })

  it('refuses two wires joining the same pair', () => {
    expect(
      validatePatch(nodes, [
        { from: TERMINAL, to: 1 },
        { from: TERMINAL, to: 1 },
      ]),
    ).toMatch(/Two wires/)
  })

  it('refuses a wire naming a block that is not there', () => {
    expect(validatePatch(nodes, [{ from: TERMINAL, to: 99 }])).toMatch(/not in the patch/)
  })

  it('allows a wire straight across, which is the dry path', () => {
    expect(validatePatch(nodes, [{ from: TERMINAL, to: TERMINAL }])).toBeNull()
  })
})

describe('wireIsAllowed', () => {
  // Refusing the gesture is what teaches the rule; refusing the patch afterwards leaves a reader to
  // work out which of several wires is the problem.
  const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 100)]
  const line: FilterWire[] = [
    { from: TERMINAL, to: 1 },
    { from: 1, to: 2 },
    { from: 2, to: TERMINAL },
  ]

  it('allows a second wire out of one block, which is a split', () => {
    expect(wireIsAllowed(nodes, line, { from: 1, to: TERMINAL })).toBeNull()
  })

  it('allows a second wire into one block, which is a sum', () => {
    expect(wireIsAllowed([...nodes, node(3, 'notch', 50)], line, { from: 3, to: 2 })).toBeNull()
  })

  it('refuses the wire that would close a loop', () => {
    expect(wireIsAllowed(nodes, line, { from: 2, to: 1 })).toMatch(/loop/i)
  })

  it('refuses a wire that is already there', () => {
    expect(wireIsAllowed(nodes, line, { from: 1, to: 2 })).toMatch(/Two wires/)
  })
})

describe('patchIsUnity', () => {
  const nodes = [node(1, 'lowpass', 1000)]

  it('is true with nothing wired to the sink, because that is pass-through and not silence', () => {
    expect(patchIsUnity(nodes, [{ from: TERMINAL, to: 1 }])).toBe(true)
    expect(patchIsUnity(nodes, [])).toBe(true)
  })

  it('is true with no blocks at all', () => {
    expect(patchIsUnity([], [{ from: TERMINAL, to: TERMINAL }])).toBe(true)
  })

  it('is false once something reaches the sink, bypassed or not', () => {
    // Every block bypassed is NOT unity for a patch: a bypassed node passes through, so two
    // bypassed branches summed are x2. That is the one place the two forms genuinely differ.
    const bypassed = [node(1, 'lowpass', 1000, { bypassed: true })]
    expect(patchIsUnity(bypassed, wiresForCascade(bypassed))).toBe(false)
  })
})

describe('the response', () => {
  it('is the cascade the same blocks make, when they are wired in a line', () => {
    const nodes = [node(1, 'lowpass', 2000, { order: 4 }), node(2, 'highpass', 200, { order: 3 })]
    const wires = wiresForCascade(nodes)
    const sections = nodes.flatMap((n) => sectionsFor(n, RATE))

    for (const freq of [20, 97.3, 200, 2000, 7919, 20000]) {
      const patch = patchResponder(nodes, wires, RATE).responseAt(freq)
      const cascade = responseAt(sections, freq, RATE)
      expect(patch.magnitudeDb).toBeCloseTo(cascade.magnitudeDb, 9)
      expect(patch.phaseDeg).toBeCloseTo(cascade.phaseDeg, 9)
    }
  })

  it('is unchanged by a line wired against its own list order', () => {
    // A cascade's response is a product, so reversing a line cannot change it -- which makes this a
    // check that a topological sort coming back in a non-trivial order changes nothing, and NOT a
    // check that the wires are read at all. The test below is that one.
    const nodes = [node(1, 'highpass', 300, { order: 2 }), node(2, 'lowpass', 3000, { order: 4 })]
    const forwards = wiresForCascade(nodes)
    const backwards: FilterWire[] = [
      { from: TERMINAL, to: 2 },
      { from: 2, to: 1 },
      { from: 1, to: TERMINAL },
    ]

    expect(topologicalOrder(nodes, backwards)).toEqual([2, 1])
    for (const freq of [50, 300, 1000, 3000, 15000]) {
      expect(db(nodes, backwards, freq)).toBeCloseTo(db(nodes, forwards, freq), 9)
    }
  })

  it('is the wiring and not the block list, which the same two blocks two ways show', () => {
    // The one that catches a reader of the list rather than of the wires: in series a crossover
    // pair is a band-pass, and in parallel it is flat. Same blocks, same order, different patch.
    const nodes = [node(1, 'lowpass', 1000, { order: 4 }), node(2, 'highpass', 1000, { order: 4 })]
    const inSeries = wiresForCascade(nodes)
    const inParallel: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: TERMINAL, to: 2 },
      { from: 1, to: TERMINAL },
      { from: 2, to: TERMINAL },
    ]

    // In series, two decades below the corner the high-pass has removed everything.
    expect(db(nodes, inSeries, 20)).toBeLessThan(-80)
    // In parallel, the low-pass passes it: a crossover sums back to about flat.
    expect(db(nodes, inParallel, 20)).toBeGreaterThan(-0.1)
  })

  it('sums two parallel branches of unity to +6 dB', () => {
    const nodes = [
      node(1, 'lowpass', 1000, { bypassed: true }),
      node(2, 'lowpass', 1000, { bypassed: true }),
    ]
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: TERMINAL, to: 2 },
      { from: 1, to: TERMINAL },
      { from: 2, to: TERMINAL },
    ]
    expect(db(nodes, wires, 1000)).toBeCloseTo(6.0206, 4)
  })

  it('adds a split as complex numbers, not as magnitudes', () => {
    // A crossover summed back together. Adding the two magnitudes instead would read +3 dB at the
    // crossing frequency where adding the transfers reads 0, which is the whole of what makes this
    // a propagation rather than a product of gains.
    const nodes = [node(1, 'lowpass', 1000, { order: 4 }), node(2, 'highpass', 1000, { order: 4 })]
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: TERMINAL, to: 2 },
      { from: 1, to: TERMINAL },
      { from: 2, to: TERMINAL },
    ]

    for (const freq of [20, 500, 1000, 2000, 20000]) {
      const low = sectionsFor(nodes[0], RATE)
      const high = sectionsFor(nodes[1], RATE)
      const l = patchResponder([nodes[0]], wiresForCascade([nodes[0]]), RATE).transferAt(freq)
      const h = patchResponder([nodes[1]], wiresForCascade([nodes[1]]), RATE).transferAt(freq)
      expect(low.length).toBeGreaterThan(0)
      expect(high.length).toBeGreaterThan(0)

      const expected = 20 * Math.log10(Math.hypot(l.re + h.re, l.im + h.im))
      expect(db(nodes, wires, freq)).toBeCloseTo(expected, 9)
    }
  })

  it('reads a bypassed node in a line as pass-through', () => {
    const live = [node(1, 'lowpass', 2000, { order: 4 }), node(3, 'highpass', 200)]
    const withABypassedMiddle = [
      node(1, 'lowpass', 2000, { order: 4 }),
      node(2, 'notch', 1000, { q: 8, bypassed: true }),
      node(3, 'highpass', 200),
    ]

    for (const freq of [50, 1000, 2000, 10000]) {
      expect(db(withABypassedMiddle, wiresForCascade(withABypassedMiddle), freq)).toBeCloseTo(
        db(live, wiresForCascade(live), freq),
        9,
      )
    }
  })

  it('reads a node with no input as contributing nothing', () => {
    const line = [node(1, 'lowpass', 1000)]
    const withAnOrphan = [node(1, 'lowpass', 1000), node(2, 'highpass', 500)]
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: 1, to: TERMINAL },
      { from: 2, to: TERMINAL },
    ]

    for (const freq of [100, 1000, 10000]) {
      expect(db(withAnOrphan, wires, freq)).toBeCloseTo(db(line, wiresForCascade(line), freq), 9)
    }
  })

  it('is unity where nothing is wired to the sink', () => {
    const nodes = [node(1, 'lowpass', 100, { order: 8 })]
    expect(db(nodes, [{ from: TERMINAL, to: 1 }], 10000)).toBeCloseTo(0, 9)
  })

  it('is unity for a loop, which is what makes the refusal the only thing that stops one', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 100)]
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: 1 },
      { from: 2, to: TERMINAL },
    ]
    expect(db(nodes, wires, 1000)).toBeCloseTo(0, 9)
  })

  it('is unity for a bypassed patch whatever the wiring says', () => {
    const nodes = [
      node(1, 'lowpass', 1000, { bypassed: true }),
      node(2, 'lowpass', 1000, { bypassed: true }),
    ]
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: TERMINAL, to: 2 },
      { from: 1, to: TERMINAL },
      { from: 2, to: TERMINAL },
    ]
    expect(patchResponder(nodes, wires, RATE, true).responseAt(1000).magnitudeDb).toBeCloseTo(0, 9)
    // And without the flag it is the +6 dB the summing really produces.
    expect(db(nodes, wires, 1000)).toBeCloseTo(6.0206, 4)
  })

  it('applies a shared block once rather than once per path', () => {
    // A diamond. One block feeding two branches that rejoin: the propagation computes its output
    // once, where enumerating paths would multiply it in twice.
    const nodes = [
      node(1, 'highpass', 40),
      node(2, 'lowpass', 800, { bypassed: true }),
      node(3, 'lowpass', 800, { bypassed: true }),
    ]
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: 1, to: 2 },
      { from: 1, to: 3 },
      { from: 2, to: TERMINAL },
      { from: 3, to: TERMINAL },
    ]
    const head = [node(1, 'highpass', 40)]

    // Two pass-through branches, so exactly 6.0206 dB above the shared block on its own.
    for (const freq of [20, 40, 1000, 10000]) {
      expect(db(nodes, wires, freq)).toBeCloseTo(db(head, wiresForCascade(head), freq) + 6.0206, 3)
    }
  })
})

describe('autoLayout', () => {
  it('lays a cascade out as one row', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 100), node(3, 'notch', 50)]
    const at = autoLayout(nodes, wiresForCascade(nodes))

    expect(at[1]).toEqual({ x: 0, y: 0 })
    expect(at[2]).toEqual({ x: NODE_WIDTH + NODE_GAP_X, y: 0 })
    expect(at[3]).toEqual({ x: 2 * (NODE_WIDTH + NODE_GAP_X), y: 0 })
  })

  it('stacks a split into one column', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 1000)]
    const at = autoLayout(nodes, [
      { from: TERMINAL, to: 1 },
      { from: TERMINAL, to: 2 },
      { from: 1, to: TERMINAL },
      { from: 2, to: TERMINAL },
    ])

    expect(at[1].x).toBe(at[2].x)
    expect(at[2].y).toBeGreaterThan(at[1].y)
  })

  it('puts an unwired block at the source, where whatever is about to be built starts', () => {
    const nodes = [node(1, 'lowpass', 1000)]
    expect(autoLayout(nodes, [])[1]).toEqual({ x: 0, y: 0 })
  })

  it('gives every node a position, loop or not', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'highpass', 100)]
    const at = autoLayout(nodes, [
      { from: 1, to: 2 },
      { from: 2, to: 1 },
    ])
    expect(Object.keys(at).sort()).toEqual(['1', '2'])
  })
})

describe('inserting a block into a wire', () => {
  const wires: FilterWire[] = [
    { from: TERMINAL, to: 1 },
    { from: 1, to: 2 },
    { from: 2, to: TERMINAL },
  ]

  it('replaces the wire with two, in its own place', () => {
    expect(wiresWithInsertion(wires, { from: 1, to: 2 }, 9)).toEqual([
      { from: TERMINAL, to: 1 },
      { from: 1, to: 9 },
      { from: 9, to: 2 },
      { from: 2, to: TERMINAL },
    ])
  })

  it('works on a wire that touches a terminal, at either end', () => {
    expect(wiresWithInsertion(wires, { from: TERMINAL, to: 1 }, 9)[0]).toEqual({
      from: TERMINAL,
      to: 9,
    })
    expect(wiresWithInsertion(wires, { from: 2, to: TERMINAL }, 9).at(-1)).toEqual({
      from: 9,
      to: TERMINAL,
    })
  })

  it('leaves the patch alone when the wire has gone', () => {
    // Reachable: a wire can be deleted between arming its + and choosing a kind. Wiring the block
    // somewhere else instead would put it in a place nobody pointed at.
    expect(wiresWithInsertion(wires, { from: 1, to: 7 }, 9)).toEqual(wires)
  })

  it('keeps a single wire a single path, so the breadcrumb still reads as a line', () => {
    const inserted = wiresWithInsertion([{ from: TERMINAL, to: TERMINAL }], { from: TERMINAL, to: TERMINAL }, 5)
    expect(inserted).toEqual([
      { from: TERMINAL, to: 5 },
      { from: 5, to: TERMINAL },
    ])
  })
})

describe('the canvas’s id convention', () => {
  it('maps a terminal both ways, and a block to its own number', () => {
    expect(patchIdOf(PATCH_SOURCE_ID)).toBe(TERMINAL)
    expect(patchIdOf(PATCH_SINK_ID)).toBe(TERMINAL)
    expect(patchIdOf('7')).toBe(7)
    expect(patchNodeIdOf(TERMINAL, 'from')).toBe(PATCH_SOURCE_ID)
    expect(patchNodeIdOf(TERMINAL, 'to')).toBe(PATCH_SINK_ID)
    expect(patchNodeIdOf(7, 'from')).toBe('7')
  })

  it('reads a wire back out of the two node ids an edge is drawn from', () => {
    // The fault this exists for: an edge's `data` can be a render behind its own geometry, so the
    // + drawn on source -> block carried block -> sink and inserted on the wrong side.
    expect(patchWireOf(PATCH_SOURCE_ID, '5')).toEqual({ from: TERMINAL, to: 5 })
    expect(patchWireOf('5', PATCH_SINK_ID)).toEqual({ from: 5, to: TERMINAL })
    expect(patchWireOf('5', '6')).toEqual({ from: 5, to: 6 })
  })

  it('round-trips every wire of a patch through the node ids', () => {
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: TERMINAL },
    ]
    for (const wire of wires) {
      const back = patchWireOf(patchNodeIdOf(wire.from, 'from'), patchNodeIdOf(wire.to, 'to'))
      expect(back).toEqual(wire)
      expect(patchWireIdOf(back)).toBe(patchWireIdOf(wire))
    }
  })
})

describe('making room for an inserted block', () => {
  const pitch = NODE_WIDTH + NODE_GAP_X

  it('moves everything from the point rightwards, and nothing before it', () => {
    const blocks = [{ x: 0 }, { x: 400 }, { x: 800 }]
    expect(makeRoomAt(blocks, 400)).toEqual([{ x: 0 }, { x: 400 + pitch }, { x: 800 + pitch }])
  })

  it('keeps a hand-arranged patch arranged, because the shift is uniform', () => {
    const blocks = [{ x: 100 }, { x: 180 }, { x: 640 }]
    const moved = makeRoomAt(blocks, 180)
    expect(moved[1].x - moved[0].x).toBe(180 - 100 + pitch)
    expect(moved[2].x - moved[1].x).toBe(640 - 180)
  })

  it('leaves the blocks it does not move exactly as they were', () => {
    const blocks = [{ x: 0, id: 1 }, { x: 900, id: 2 }]
    const moved = makeRoomAt(blocks, 900)
    expect(moved[0]).toBe(blocks[0])
    expect(moved[1]).not.toBe(blocks[1])
    expect(moved[1].id).toBe(2)
  })

  it('leaves an empty patch alone', () => {
    expect(makeRoomAt([], 0)).toEqual([])
  })
})

describe('where an inserted block goes', () => {
  const pitch2 = NODE_WIDTH + NODE_GAP_X
  const blocks = [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: pitch2, y: 40 },
  ]

  it('takes the downstream block’s place, so the new one is where it was pointed at', () => {
    expect(insertionPlace(blocks, { from: 1, to: 2 })).toEqual({ x: pitch2, y: 40 })
    expect(insertionPlace(blocks, { from: TERMINAL, to: 1 })).toEqual({ x: 0, y: 0 })
  })

  it('goes one pitch past the upstream block against the sink, where nothing can move', () => {
    expect(insertionPlace(blocks, { from: 2, to: TERMINAL })).toEqual({ x: pitch2 * 2, y: 40 })
  })

  it('answers for the dry wire of an empty patch', () => {
    expect(insertionPlace([], { from: TERMINAL, to: TERMINAL })).toEqual({ x: 0, y: 0 })
  })

  it('leaves room for itself, counted from its own place', () => {
    // The pairing that matters: whatever place this gives, `makeRoomAt` at that same x must move
    // the downstream block out of it. Reading the place from the canvas instead is what put two
    // cards ten pixels apart.
    const at = insertionPlace(blocks, { from: 1, to: 2 })
    const moved = makeRoomAt(blocks, at.x)
    expect(moved.find((b) => b.id === 2)!.x).toBe(at.x + pitch2)
    expect(moved.find((b) => b.id === 1)!.x).toBe(0)
  })
})

describe('allowedTargets', () => {
  it('offers every other block and the output, in patch order, for an unwired block', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'notch', 50), node(3, 'highpass', 20)]
    expect(allowedTargets(nodes, [], 1)).toEqual([2, 3, TERMINAL])
  })

  it('leaves out a wire that is already there, the block itself, and anything that would close a loop', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'notch', 50), node(3, 'highpass', 20)]
    // 1 -> 2 -> 3 -> out, so from 3: back to 1 or 2 would be a loop, and the output is wired.
    const wires: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: 3 },
      { from: 3, to: TERMINAL },
    ]
    expect(allowedTargets(nodes, wires, 3)).toEqual([])
    // From 1: 2 is taken, 3 is a legal skip, the output a legal dry branch.
    expect(allowedTargets(nodes, wires, 1)).toEqual([3, TERMINAL])
  })

  it('agrees with wireIsAllowed, which is what the drag asks', () => {
    const nodes = [node(1, 'lowpass', 1000), node(2, 'notch', 50)]
    const wires: FilterWire[] = [{ from: 1, to: 2 }]
    for (const to of [2, TERMINAL]) {
      expect(allowedTargets(nodes, wires, 1).includes(to)).toBe(wireIsAllowed(nodes, wires, { from: 1, to }) === null)
    }
  })
})
