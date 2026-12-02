/**
 * The patch: wires, the order they imply, and the response that falls out of it.
 *
 * <p><b>A second implementation of `Tonebench.Dsp`'s `FilterChainSpec`, for the reason
 * `biquad.ts` is one of its `Biquad`</b> — the canvas redraws its curve on every slider step and a
 * round trip per step is not available. The guard is the same guard: `FilterAgreementFixtureTests`
 * writes `agreement.fixture.json` from the C# arithmetic, and `agreement.test.ts` asserts these
 * functions against it. Nine of its cases are wired patches, chosen against what a propagation
 * could get wrong rather than against what anybody would patch — a line wired <em>against</em> the
 * list order, a split summed back together, two bypassed branches that come to +6 dB, a diamond
 * whose shared block must be applied once rather than once per path.</p>
 *
 * <p><b>A wire names its ends by node id, with {@link TERMINAL} for either terminal</b> — the same
 * spelling the C# record uses, and it means the same thing by position: `TERMINAL` as a `from` is
 * the source, as a `to` is the sink, and a wire that is `TERMINAL` at both ends is the legal dry
 * path straight across. Ids here are the editor's own numbers; the index into the stored block
 * array is what travels, and {@link useFilterChains} is where the two are mapped.</p>
 *
 * <p>A module rather than anything in a `.vue`, for this project's usual reason: nothing in a
 * component is testable here, and every rule in this file is the kind that is quietly wrong rather
 * than visibly broken — a cycle that is not caught does not throw, it hangs.</p>
 */
import {
  responsePointOf,
  sectionsFor,
  transferAt,
  type FilterBlock,
  type FilterResponsePoint,
} from './biquad'
import { cachedKernel, kernelTransferAt } from './convolution'
import { delayTransferAt } from './delay'
import { kernelFor, symmetricTransferAt } from './fir'

/**
 * The source at a wire's `from`, and the sink at its `to`.
 *
 * <p>−1, which is `FilterChainSpec.Terminal`'s own value, so the two sides cannot disagree about
 * what a terminal is. Editor ids are positive, so there is nothing to collide with.</p>
 */
export const TERMINAL = -1

/** One wire. Both ends are node ids, or {@link TERMINAL}. */
export interface FilterWire {
  from: number
  to: number
}

/**
 * What the graph needs of a node: a filter, an identity, and whether it is switched out.
 *
 * <p>Structurally what `FilterBlockState` already is, so the editor's own array can be passed
 * straight in — which is also why this lives here rather than importing from `chain.ts`: the
 * arithmetic must not depend on the editor's model, and a cycle between the two modules is what
 * that would be.</p>
 */
export interface PatchNode extends FilterBlock {
  id: number
  bypassed: boolean
}

/** The canvas's own geometry, here so a test can read it and the layout can use it. */
export const NODE_WIDTH = 280
export const NODE_GAP_X = 72
export const NODE_GAP_Y = 24
/** A block card with every slider a kind can show; a shorter one leaves a little more air. */
export const NODE_HEIGHT = 230
export const TERMINAL_WIDTH = 164
export const TERMINAL_HEIGHT = 44

export function isTerminal(id: number): boolean {
  return id === TERMINAL
}

/**
 * How wide this node's card has to be.
 *
 * <p>Only the graphic equaliser asks for more than the standard width, and only because its own
 * control surface is a slider per band: thirty-one of them in 280 px is nine pixels each, which is
 * not a slider anybody can aim. Everything else keeps the one width, so a patch of ordinary blocks
 * lays out exactly as it did.</p>
 */
export function nodeWidthFor(block: Pick<PatchNode, 'kind' | 'equaliser'>): number {
  if (block.kind !== 'graphiceq') return NODE_WIDTH
  const bands = block.equaliser?.gainsDb.length ?? 10
  return Math.max(NODE_WIDTH, 44 + bands * 17)
}

/** The wires a plain cascade is: source into the first block, each into the next, the last out. */
export function wiresForCascade(nodes: readonly PatchNode[]): FilterWire[] {
  if (nodes.length === 0) return []
  const wires: FilterWire[] = [{ from: TERMINAL, to: nodes[0].id }]
  for (let i = 1; i < nodes.length; i++) wires.push({ from: nodes[i - 1].id, to: nodes[i].id })
  wires.push({ from: nodes[nodes.length - 1].id, to: TERMINAL })
  return wires
}

/**
 * The nodes in an order where every one comes after everything that feeds it, or null if the wires
 * form a loop.
 *
 * <p>Kahn's algorithm over the node-to-node wires alone: nothing runs into the source and nothing
 * runs out of the sink, so neither terminal can be part of a loop.</p>
 */
/**
 * The wires a patch has once a block is dropped into the middle of one of them.
 *
 * <p>The wire is <b>replaced in place</b> rather than removed and two appended, so the list keeps
 * its order: the order is what `wiresForCascade` and the breadcrumb read a line off, and a wire
 * that jumped to the end would reorder a patch that had not changed shape.</p>
 *
 * <p>A wire the patch does not hold is left alone and the block is not wired at all — which is
 * the honest answer rather than appending it somewhere, since the caller has asked for a place
 * that is no longer there (a wire deleted between arming the insert and choosing the kind).</p>
 */
/**
 * The canvas's own node ids for the two terminals, and the mapping back to the editor's.
 *
 * <p>Here rather than in the canvas component because <b>two</b> components read them now: the
 * canvas builds the nodes and edges, and each wire reads its own two ends back off the props Vue
 * Flow hands it. Two spellings of this mapping is two chances to disagree about which wire a
 * button belongs to, which is exactly the fault that put this here — see `patchWireOf`.</p>
 */
export const PATCH_SOURCE_ID = 'patch-source'
export const PATCH_SINK_ID = 'patch-sink'

export function patchIdOf(nodeId: string): number {
  return nodeId === PATCH_SOURCE_ID || nodeId === PATCH_SINK_ID ? TERMINAL : Number(nodeId)
}

export function patchNodeIdOf(id: number, end: 'from' | 'to'): string {
  if (!isTerminal(id)) return String(id)
  return end === 'from' ? PATCH_SOURCE_ID : PATCH_SINK_ID
}

export function patchWireIdOf(wire: FilterWire): string {
  return `w:${wire.from}:${wire.to}`
}

/**
 * The wire an edge stands for, read from the two node ids Vue Flow passes it.
 *
 * <p><b>Rather than from the edge's own `data`</b>: `source` and `target` are the same props the
 * path is drawn from, so the button and the wire it sits on cannot come apart, where a `data`
 * payload is a second copy written at a different moment. Nothing here was ever observed to drift
 * — the fault that sent us looking was `insertAt` being declared per caller rather than at module
 * level — but one source is one source, and this one costs two comparisons.</p>
 */
export function patchWireOf(source: string, target: string): FilterWire {
  return { from: patchIdOf(source), to: patchIdOf(target) }
}

/**
 * Everything from `x` rightwards, moved along by one node's worth — the room an inserted block
 * needs.
 *
 * <p><b>Why a block is not simply dropped on the point that was pressed.</b> The <b>+</b> sits at
 * the middle of a wire, and a wire between two touching nodes is shorter than a node is wide: a
 * card centred there covers the one it was inserted after. Measured on the commonest case of all,
 * one block in the patch — inserting before it put the new card over both the source terminal and
 * the block, which reads as a broken drop rather than as something to drag apart.</p>
 *
 * <p>A <b>uniform</b> shift of everything downstream, so a patch somebody has arranged by hand
 * keeps its arrangement: every relative position to the right of the insertion is preserved, and
 * nothing to the left of it moves at all.</p>
 */
export function makeRoomAt<T extends { x: number }>(blocks: readonly T[], x: number): T[] {
  return blocks.map((block) => (block.x >= x ? { ...block, x: block.x + NODE_WIDTH + NODE_GAP_X } : block))
}

/**
 * Where a block inserted into `wire` goes, and which blocks have to move to let it.
 *
 * <p><b>Derived from the patch, never from the pixels under the +.</b> The button sits at the
 * middle of a wire, and a wire between two touching cards is shorter than a card is wide — a card
 * centred there covers the one it was inserted after. The first cut took the upstream end from Vue
 * Flow's own `sourceX`, which is the <em>handle</em>: a dozen pixels right of the node's own edge,
 * so the block downstream compared as being left of the insertion and was not moved at all.
 * Measured on the commonest patch there is, one block, where the two cards came out ten pixels
 * apart.</p>
 *
 * <p>The structure has no such edges. The new block takes the <b>downstream</b> block's place and
 * that block, with everything from there rightwards, moves along by one card's pitch — a
 * <b>uniform</b> shift, so a patch somebody arranged by hand keeps its arrangement and nothing
 * upstream of the insertion moves at all. Against the sink there is no downstream block and
 * nothing to move: the new one goes one pitch past the upstream end.</p>
 */
export function insertionPlace(
  // A structural shape rather than `PatchNode`, which carries no position at all: this module is
  // the arithmetic and must not depend on the editor's model -- `makeRoomAt`'s own constraint.
  blocks: readonly { id: number; x: number; y: number }[],
  wire: FilterWire,
): { x: number; y: number } {
  const downstream = blocks.find((b) => b.id === wire.to)
  if (downstream) return { x: downstream.x, y: downstream.y }

  const upstream = blocks.find((b) => b.id === wire.from)
  if (upstream) return { x: upstream.x + NODE_WIDTH + NODE_GAP_X, y: upstream.y }

  // Source straight to sink -- the dry wire of a patch with nothing in it.
  return { x: 0, y: 0 }
}

export function wiresWithInsertion(
  wires: readonly FilterWire[],
  wire: FilterWire,
  blockId: number,
): FilterWire[] {
  const at = wires.findIndex((w) => w.from === wire.from && w.to === wire.to)
  if (at < 0) return [...wires]
  return [
    ...wires.slice(0, at),
    { from: wire.from, to: blockId },
    { from: blockId, to: wire.to },
    ...wires.slice(at + 1),
  ]
}

export function topologicalOrder(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
): number[] | null {
  const ids = nodes.map((n) => n.id)
  const known = new Set(ids)
  const indegree = new Map<number, number>(ids.map((id) => [id, 0]))
  const successors = new Map<number, number[]>(ids.map((id) => [id, []]))

  for (const wire of wires) {
    if (!known.has(wire.from) || !known.has(wire.to)) continue
    successors.get(wire.from)!.push(wire.to)
    indegree.set(wire.to, indegree.get(wire.to)! + 1)
  }

  const ready = ids.filter((id) => indegree.get(id) === 0)
  const order: number[] = []
  while (ready.length > 0) {
    const id = ready.shift()!
    order.push(id)
    for (const next of successors.get(id)!) {
      const left = indegree.get(next)! - 1
      indegree.set(next, left)
      if (left === 0) ready.push(next)
    }
  }

  return order.length === ids.length ? order : null
}

/**
 * What is wrong with this patch, in a sentence, or null if nothing is.
 *
 * <p>The same three refusals the server makes, in the same words, so a patch the canvas allows is
 * one the endpoint accepts. A node with no input is deliberately <b>not</b> one of them: a block
 * dropped on the canvas and not yet wired is the ordinary state while a patch is being built, and
 * its output is zero, which adds nothing wherever it goes.</p>
 */
export function validatePatch(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
): string | null {
  const known = new Set(nodes.map((n) => n.id))
  const seen = new Set<string>()
  const numberOf = new Map(nodes.map((n, i) => [n.id, i + 1]))

  for (const wire of wires) {
    if ((!isTerminal(wire.from) && !known.has(wire.from)) || (!isTerminal(wire.to) && !known.has(wire.to))) {
      return 'A wire names a block that is not in the patch.'
    }
    if (!isTerminal(wire.from) && wire.from === wire.to) {
      return `Block ${numberOf.get(wire.from)} is wired to itself.`
    }
    const key = `${wire.from}>${wire.to}`
    if (seen.has(key)) return 'Two wires join the same pair of blocks. Remove one.'
    seen.add(key)
  }

  return topologicalOrder(nodes, wires) === null
    ? 'The wires form a loop. A patch has to run from the source to the sink.'
    : null
}

/**
 * Whether a wire may be added, and why not — what the canvas asks before it makes a connection.
 *
 * <p><b>Refusing the gesture is worth far more than refusing the patch.</b> A wire that cannot be
 * drawn teaches the rule at the moment the reader is applying it; a patch that is accepted and then
 * reported invalid leaves them to find which of several wires is the problem.</p>
 */
export function wireIsAllowed(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
  candidate: FilterWire,
): string | null {
  return validatePatch(nodes, [...wires, candidate])
}

/**
 * Every node a wire from `from` could go to, in patch order, with {@link TERMINAL} — the output —
 * last where it is allowed.
 *
 * <p>The keyboard's way of drawing a wire (2026-12-02): the canvas offers a wire only to a pointer
 * dragged between two handles, so a block card carries a list of where its output may go. Built on
 * {@link wireIsAllowed}, the same test the drag asks of every handle it passes over, so the list and
 * the gesture cannot disagree about which wires are legal — a duplicate, a loop and a wire to itself
 * are all left out.</p>
 */
export function allowedTargets(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
  from: number,
): number[] {
  const out: number[] = []
  for (const node of nodes) {
    if (node.id === from) continue
    if (wireIsAllowed(nodes, wires, { from, to: node.id }) === null) out.push(node.id)
  }
  if (wireIsAllowed(nodes, wires, { from, to: TERMINAL }) === null) out.push(TERMINAL)
  return out
}

/**
 * Whether this patch leaves the signal alone.
 *
 * <p><b>Nothing wired to the sink is pass-through, never silence</b> — which is what a deleted wire
 * must mean, or the analyzer would go quiet with nothing on screen saying why. Every block bypassed
 * is <em>not</em> unity for a patch, unlike for a cascade: a bypassed node passes its input
 * through, so two bypassed branches summed are ×2. That is the one place the two forms genuinely
 * differ and it is the same rule the server states.</p>
 */
export function patchIsUnity(nodes: readonly PatchNode[], wires: readonly FilterWire[]): boolean {
  return nodes.length === 0 || !wires.some((w) => isTerminal(w.to))
}

/**
 * The patch's transfer at one frequency: one complex value per node in topological order.
 *
 * <p>The source is 1, a node's input is the sum of its predecessors' outputs, its output is that
 * times its own `H(f)`, and the sink sums whatever arrives. Exact for a network of linear
 * time-invariant blocks and linear in the number of wires — where enumerating the paths from source
 * to sink and adding their products is the same answer at exponential cost, a split-and-rejoin per
 * stage doubling the count.</p>
 *
 * <p>A bypassed node is `H = 1` rather than absent, which `sectionsFor` already answers for one, so
 * bypassing a node in a line leaves the line intact.</p>
 */
export function patchTransferAt(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
  freqHz: number,
  sampleRateHz: number,
  bypassed = false,
): { re: number; im: number } {
  return patchResponder(nodes, wires, sampleRateHz, bypassed).transferAt(freqHz)
}

/** The same answer in dB and degrees, for a reader. */
export function patchResponseAt(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
  freqHz: number,
  sampleRateHz: number,
  bypassed = false,
): FilterResponsePoint {
  return patchResponder(nodes, wires, sampleRateHz, bypassed).responseAt(freqHz)
}

/**
 * A patch's response as a function of frequency, with everything that does not depend on the
 * frequency worked out once.
 *
 * <p>The chart calls this per pixel column — some five hundred times a redraw, twice, on every
 * slider step — so the topological order, the per-node sections and the input lists are built here
 * rather than inside the loop. It also means the chart takes a <em>response</em> rather than a list
 * of coefficients, which it has to: a patch with a split has no single cascade.</p>
 */
export function patchResponder(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
  sampleRateHz: number,
  /** The whole patch switched out of the path — the editor's "Bypass all". */
  bypassed = false,
) {
  const order = topologicalOrder(nodes, wires)
  const index = new Map(nodes.map((n, i) => [n.id, i]))
  const transfers = nodes.map((n) => blockTransfer(n, sampleRateHz))
  const inputs = nodes.map<number[]>(() => [])
  const sinkInputs: number[] = []

  for (const wire of wires) {
    const from = isTerminal(wire.from) ? TERMINAL : (index.get(wire.from) ?? null)
    if (from === null) continue
    if (isTerminal(wire.to)) {
      sinkInputs.push(from)
      continue
    }
    const to = index.get(wire.to)
    if (to !== undefined) inputs[to].push(from)
  }

  const re = new Float64Array(nodes.length)
  const im = new Float64Array(nodes.length)

  function transferAtFreq(freqHz: number): { re: number; im: number } {
    if (bypassed) return { re: 1, im: 0 }

    // A loop has no response these sections can realise, so it reads as unity — the same answer
    // the server gives, which is what leaves the endpoint's refusal as the only thing that stops
    // one.
    if (order === null) return { re: 1, im: 0 }

    for (const id of order) {
      const node = index.get(id)!
      let xr = 0
      let xi = 0
      for (const from of inputs[node]) {
        if (from === TERMINAL) {
          xr += 1
        } else {
          xr += re[from]
          xi += im[from]
        }
      }
      const h = transfers[node](freqHz)
      re[node] = xr * h.re - xi * h.im
      im[node] = xr * h.im + xi * h.re
    }

    if (sinkInputs.length === 0) return { re: 1, im: 0 }

    let sr = 0
    let si = 0
    for (const from of sinkInputs) {
      if (from === TERMINAL) {
        sr += 1
      } else {
        sr += re[from]
        si += im[from]
      }
    }
    return { re: sr, im: si }
  }

  return {
    transferAt: transferAtFreq,
    responseAt: responderOf(transferAtFreq),
  }
}

/**
 * A transfer function read in dB and degrees — the one conversion every curve here goes through, so
 * the patch's curve and a single block's cannot come to floor or wrap differently.
 */
export function responderOf(
  transfer: (freqHz: number) => { re: number; im: number },
): (freqHz: number) => FilterResponsePoint {
  return (freqHz) => {
    const { re, im } = transfer(freqHz)
    return responsePointOf(re, im)
  }
}

/**
 * One block's own transfer, with everything that does not depend on the frequency worked out once.
 *
 * <p><b>A closure rather than a function of the block</b>, because a FIR block has to be
 * <em>designed</em> before it can be evaluated and the chart asks for it at a few hundred columns:
 * designing per column would be a few hundred designs per redraw. Here it is one per closure — and
 * `kernelFor` keeps the design across closures, so building a new responder for a slider on another
 * node does not redesign this one either (it did until 2026-12-02, the cache being per closure).</p>
 */
export function blockTransfer(
  block: FilterBlock & { bypassed?: boolean },
  sampleRateHz: number,
): (freqHz: number) => { re: number; im: number } {
  if (block.bypassed) return () => ({ re: 1, im: 0 })

  if (block.kind === 'response') {
    const kernel = kernelFor(block.response, sampleRateHz)
    if (!kernel) return () => ({ re: 1, im: 0 })
    return (freqHz) => symmetricTransferAt(kernel, freqHz, sampleRateHz)
  }

  if (block.kind === 'convolution') {
    // Whatever has been fetched for this file at this rate. Unity where nothing has -- the file is
    // unchosen, the fetch is in flight, or it failed -- which is the same answer the server gives a
    // block whose taps it could not fill, so the curve and the filter agree about a block that is
    // not there. The card is what says WHY, since a flat line cannot.
    const loaded = cachedKernel(block.convolution, sampleRateHz)
    if (typeof loaded !== 'object') return () => ({ re: 1, im: 0 })
    return (freqHz) => kernelTransferAt(loaded.taps, freqHz, sampleRateHz)
  }

  if (block.kind === 'delay') {
    // The REALISED response rather than the ideal e^{-jwt}: see `delay.ts`, where the three
    // branches are. Closed form, so a 100 ms delay costs the chart 32 terms a column rather than
    // nineteen thousand.
    const seconds = block.delaySeconds ?? 0
    return (freqHz) => delayTransferAt(seconds, freqHz, sampleRateHz)
  }

  const sections = sectionsFor(block, sampleRateHz)
  return (freqHz) => transferAt(sections, freqHz, sampleRateHz)
}

/** One block on its own — the teal curve beside the patch's own. */
export function blockResponder(block: FilterBlock, sampleRateHz: number) {
  return responderOf(blockTransfer({ ...block, bypassed: false }, sampleRateHz))
}

/**
 * The nodes in order where the patch is one unbranched path from source to sink, or null where it
 * is not.
 *
 * <p>What lets the rail keep saying `Low-pass 1.00 kHz → Notch 50.0 Hz` for the shape nearly every
 * patch has, and say how many blocks and wires there are for the shape that cannot be written as a
 * chain of arrows. Every bypassed node is part of the path like any other — it is in the signal's
 * way, whatever it is doing to it.</p>
 */
export function singlePathOrder(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
): number[] | null {
  const outOf = new Map<number, number[]>()
  for (const wire of wires) {
    const list = outOf.get(wire.from)
    if (list) list.push(wire.to)
    else outOf.set(wire.from, [wire.to])
  }

  const intoCount = new Map<number, number>()
  for (const wire of wires) intoCount.set(wire.to, (intoCount.get(wire.to) ?? 0) + 1)

  const fromSource = outOf.get(TERMINAL) ?? []
  if (fromSource.length !== 1) return null

  const order: number[] = []
  let at = fromSource[0]
  const seen = new Set<number>()
  while (!isTerminal(at)) {
    if (seen.has(at)) return null
    seen.add(at)
    if ((intoCount.get(at) ?? 0) !== 1) return null
    const next = outOf.get(at) ?? []
    if (next.length !== 1) return null
    order.push(at)
    at = next[0]
  }

  // Every node has to be on the path, or there is something beside it that the arrows would not
  // mention -- and the sink must take nothing else.
  if (order.length !== nodes.length) return null
  return (intoCount.get(TERMINAL) ?? 0) === 1 ? order : null
}

/**
 * Where to put a node that has no stored position: left to right by how far it is from the source,
 * and stacked where several sit at the same distance.
 *
 * <p>What every chain stored before the canvas existed gets, and what a block dropped from the
 * palette gets until it is dragged. A cascade reads as one row, which is the picture it was.</p>
 *
 * <p>A node that nothing feeds is treated as being at the source, which is where an unwired block
 * belongs: it is the start of whatever the reader is about to build.</p>
 */
export function autoLayout(
  nodes: readonly PatchNode[],
  wires: readonly FilterWire[],
): Record<number, { x: number; y: number }> {
  const order = topologicalOrder(nodes, wires)
  const depth = new Map<number, number>(nodes.map((n) => [n.id, 0]))
  const feeders = new Map<number, number[]>(nodes.map((n) => [n.id, []]))
  for (const wire of wires) {
    if (isTerminal(wire.from) || isTerminal(wire.to)) continue
    feeders.get(wire.to)?.push(wire.from)
  }

  for (const id of order ?? nodes.map((n) => n.id)) {
    let deepest = -1
    for (const from of feeders.get(id) ?? []) deepest = Math.max(deepest, depth.get(from) ?? 0)
    depth.set(id, deepest + 1)
  }

  // A column is as wide as its widest node, so a thirty-one-band equaliser pushes what follows it
  // along rather than being overlapped by it.
  const columnWidth = new Map<number, number>()
  for (const node of nodes) {
    const column = depth.get(node.id) ?? 0
    columnWidth.set(column, Math.max(columnWidth.get(column) ?? NODE_WIDTH, nodeWidthFor(node)))
  }

  const columnLeft = new Map<number, number>()
  let x = 0
  for (const column of [...columnWidth.keys()].sort((a, b) => a - b)) {
    columnLeft.set(column, x)
    x += columnWidth.get(column)! + NODE_GAP_X
  }

  const row = new Map<number, number>()
  const at: Record<number, { x: number; y: number }> = {}
  for (const node of nodes) {
    const column = depth.get(node.id) ?? 0
    const taken = row.get(column) ?? 0
    row.set(column, taken + 1)
    at[node.id] = {
      x: columnLeft.get(column) ?? 0,
      y: taken * (NODE_HEIGHT + NODE_GAP_Y),
    }
  }

  return at
}
