import { computed, ref } from 'vue'
import type { FilterChainRequest, StoredFilterChain, StoredGeneratorFilter } from '../api/client'
import { EQ_DEFAULT_START_HZ } from './biquad'
import {
  defaultBlock,
  EDITABLE_POSITIONS,
  FILTER_POSITIONS,
  kindSpec,
  type FilterBlockState,
  type FilterKind,
  type FilterPosition,
} from './chain'
import { DEFAULT_MAX_TAPS, resolveMaxTaps } from './convolution'
import { DEFAULT_TAPS } from './fir'
import { createHistory, type History } from './history'
import {
  autoLayout,
  isTerminal,
  TERMINAL,
  insertionPlace,
  makeRoomAt,
  wiresForCascade,
  wiresWithInsertion,
  type FilterWire,
} from './graph'

/**
 * The client's kind names against the server's, which are the C# enum's own spelling.
 *
 * <p>One table, in one direction each — not a pair that could drift. The server accepts either
 * spelling on the way in (its enum parser is case-insensitive), so only the <em>read</em> side
 * strictly needs this; writing the C# spelling anyway keeps a stored chain and a sent chain
 * looking the same, which is worth more than the two characters it saves.</p>
 */
const SERVER_KIND: Record<FilterKind, string> = {
  lowpass: 'LowPass',
  highpass: 'HighPass',
  peaking: 'Peaking',
  notch: 'Notch',
  graphiceq: 'GraphicEq',
  response: 'Response',
  convolution: 'Convolution',
  gain: 'Gain',
  delay: 'Delay',
}

const CLIENT_KIND: Record<string, FilterKind> = {
  lowpass: 'lowpass',
  highpass: 'highpass',
  peaking: 'peaking',
  notch: 'notch',
  graphiceq: 'graphiceq',
  response: 'response',
  convolution: 'convolution',
  gain: 'gain',
  delay: 'delay',
}

/**
 * Where the two terminals were dragged to, or null for either one that has not been.
 *
 * <p>Null is a real state and the ordinary one: a terminal nobody has moved is <b>derived</b> from
 * the blocks’ own extent, so it follows the patch as it grows instead of being left behind by it.
 * A stored position is only ever what somebody put there.</p>
 */
export interface TerminalPlacement {
  source: { x: number; y: number } | null
  sink: { x: number; y: number } | null
}

export function noTerminals(): TerminalPlacement {
  return { source: null, sink: null }
}

/**
 * A patch as the endpoints want it, or undefined where there is nothing to send.
 *
 * <p><b>The wires travel by index into the block array</b> — see `FilterEdge`, whose own remarks say
 * why it is an index rather than an id: a block needed no new field, so the stored shape, the
 * server's records and the agreement fixture were all left alone. This function is the one place
 * the editor's ids and those indices meet.</p>
 *
 * <p>A wire naming a block that is not in the list is <b>dropped</b> rather than mapped to a
 * terminal, which is what `?? -1` would have done: a dangling wire would have become a wire to the
 * output, i.e. a filter nobody built. The canvas removes a node's wires with the node, so this is a
 * backstop.</p>
 */
export function toChainRequest(
  blocks: readonly FilterBlockState[],
  allBypassed: boolean,
  wires: readonly FilterWire[],
  terminals: TerminalPlacement = noTerminals(),
  name: string | null = null,
): FilterChainRequest | undefined {
  if (blocks.length === 0) return undefined

  const index = new Map(blocks.map((b, i) => [b.id, i]))
  const edges: { from: number; to: number }[] = []
  for (const wire of wires) {
    const from = isTerminal(wire.from) ? TERMINAL : index.get(wire.from)
    const to = isTerminal(wire.to) ? TERMINAL : index.get(wire.to)
    if (from === undefined || to === undefined) continue
    edges.push({ from, to })
  }

  return {
    // Only the settings the kind reads are sent, so a block never carries a shape it is not --
    // and so an endpoint that refuses an empty equaliser refuses it for a block that claims to be
    // one rather than for every block in the patch.
    blocks: blocks.map((b) => ({
      kind: SERVER_KIND[b.kind],
      frequencyHz: b.frequencyHz,
      q: b.q,
      gainDb: b.gainDb,
      order: b.order,
      bypassed: b.bypassed,
      // Per kind like the shapes below, not like q and order above -- those are required on a
      // FilterBlock and always exist, while these two are optional and only the kind that reads
      // one carries it. Sending them anyway would cost nothing on the wire and would make this the
      // one mapping that disagrees with `defaultBlock` and `fromStoredChain` about what a block
      // holds.
      ...(b.kind === 'gain' ? { invert: b.invert ?? false } : {}),
      ...(b.kind === 'delay' ? { delaySeconds: b.delaySeconds ?? 0 } : {}),
      ...(b.kind === 'graphiceq' && b.equaliser ? { equaliser: b.equaliser } : {}),
      ...(b.kind === 'response' && b.response ? { response: b.response } : {}),
      ...(b.kind === 'convolution' && b.convolution ? { convolution: b.convolution } : {}),
    })),
    bypassed: allBypassed,
    edges,
    layout: blocks.map((b) => ({ x: b.x, y: b.y })),
    // Omitted rather than sent as null where nothing was dragged, so a patch nobody has rearranged
    // is byte-identical on the wire to one from before the terminals could be moved.
    ...(terminals.source ? { sourceAt: terminals.source } : {}),
    ...(terminals.sink ? { sinkAt: terminals.sink } : {}),
    // Which library entry this came from, on the same terms and for the same reason: a patch
    // composed here is byte-identical to one from before the library existed.
    ...(name ? { name } : {}),
  }
}

/**
 * What a patch <em>is</em>, as one string, for telling "still that saved chain" from "edited since".
 *
 * <p><b>The layout and the terminals are left out, which mirrors `FilterChainSpec.Equals`</b> and
 * is the same statement: where a node sits is not what the filter does, so dragging one must not
 * make the patch stop being the entry it was loaded from. Deliberately built from
 * `toChainRequest` so there is one definition of a patch's content rather than two that can drift.
 * </p>
 */
export function patchSignature(
  blocks: readonly FilterBlockState[],
  allBypassed: boolean,
  wires: readonly FilterWire[],
): string {
  const request = toChainRequest(blocks, allBypassed, wires)
  if (!request) return ''

  const { layout: _layout, sourceAt: _sourceAt, sinkAt: _sinkAt, name: _name, ...content } = request
  return JSON.stringify(content)
}

/**
 * A stored chain or patch read back into the editor's own shape.
 *
 * <p><b>A stored chain with no wiring is read as a line</b>, which is the whole of the migration:
 * every chain saved before the canvas existed is a cascade in list order, and a cascade is a patch
 * whose only wires run from each block to the next. From then on that measurement carries wires,
 * which say exactly the same thing.</p>
 *
 * <p>An unknown kind is <b>dropped</b> rather than guessed at: a block this build cannot draw is one
 * it cannot apply either, and keeping it as a low-pass would be a filter nobody composed. Dropping
 * one also shifts every later index, so the wires are mapped through the blocks that <i>survived</i>
 * rather than through the stored positions — a wire to a dropped block is dropped with it.</p>
 *
 * <p><b>Which kinds were dropped is reported</b>, in `dropped`, and that is the whole of what this
 * can honestly promise. A chain carrying a kind only a NEWER build knows is read here as the blocks
 * this one understood, and the next write stores exactly that — so the block is gone from the
 * file, not merely from the screen. Saying so is not the same as surviving it: surviving it means
 * carrying the unknown block’s stored JSON through the editor opaquely and writing it back, which
 * is the `unknownKinds` answer the project transfer gives for measurement kinds and is deliberately
 * not built here. The panel says which kinds went, so the loss is visible before a save rather than
 * discovered afterwards.</p>
 *
 * <p>The ids are allocated fresh, since they are the editor's own bookkeeping and never stored.</p>
 */
export function fromStoredChain(chain: StoredFilterChain | null | undefined, nextId: () => number): {
  blocks: FilterBlockState[]
  wires: FilterWire[]
  bypassed: boolean
  /** The stored kind names this build does not know, in the order they were met, without repeats. */
  dropped: string[]
  /** Where the terminals were dragged to, with null for either one that was left to be derived. */
  terminals: TerminalPlacement
  /** Which library entry it was saved from, or null. Provenance — nothing is looked up. */
  name: string | null
} {
  if (!chain?.blocks) {
    return { blocks: [], wires: [], bypassed: false, dropped: [], terminals: noTerminals(), name: null }
  }

  const blocks: FilterBlockState[] = []
  /** Stored index to the id it ended up with, or absent where the block was dropped. */
  const idAt = new Map<number, number>()

  const dropped: string[] = []

  chain.blocks.forEach((block, storedIndex) => {
    const kind = CLIENT_KIND[String(block.kind).toLowerCase()]
    if (!kind) {
      // The name as stored rather than a count, because it is the only clue to what was lost --
      // and a reader who sees "shelf" knows which build wrote the file.
      const name = String(block.kind)
      if (!dropped.includes(name)) dropped.push(name)
      return
    }
    const id = nextId()
    idAt.set(storedIndex, id)
    const at = chain.layout?.[storedIndex]
    blocks.push({
      id,
      kind,
      frequencyHz: block.frequencyHz,
      q: block.q,
      gainDb: block.gainDb,
      order: block.order,
      bypassed: block.bypassed,
      x: at && Number.isFinite(at.x) ? at.x : 0,
      y: at && Number.isFinite(at.y) ? at.y : 0,
      // Per kind like the shapes below, not unconditionally: the C# record serialises both of
      // these for every block, so reading them straight through would put `invert: false` on a
      // low-pass -- which breaks `defaultBlock`'s own rule that a block never holds settings for a
      // shape it is not, and makes the editor's round trip stop being an identity.
      ...(kind === 'gain' ? { invert: block.invert === true } : {}),
      // Resolved rather than read, for the reason the equaliser's startHz is: the server's
      // serializer leaves a field a stored document does not mention at zero, and a delay of zero
      // is unity -- a block that would sit in the patch doing nothing. What it guards is a
      // hand-edited document and the next field added beside it.
      ...(kind === 'delay'
        ? {
            delaySeconds:
              typeof block.delaySeconds === 'number' && block.delaySeconds > 0
                ? block.delaySeconds
                : 0,
          }
        : {}),
      ...(kind === 'graphiceq' && block.equaliser
        ? {
            equaliser: {
              gainsDb: [...block.equaliser.gainsDb],
              // Resolved rather than read: the server's serializer leaves a field a stored document
              // does not mention at zero, and a start of zero puts every band at DC.
              startHz: block.equaliser.startHz > 0 ? block.equaliser.startHz : EQ_DEFAULT_START_HZ,
              bandsPerOctave: block.equaliser.bandsPerOctave === 3 ? 3 : 1,
            },
          }
        : {}),
      ...(kind === 'response' && block.response
        ? {
            response: {
              points: block.response.points.map((p) => ({ freqHz: p.freqHz, gainDb: p.gainDb })),
              taps: block.response.taps > 0 ? block.response.taps : DEFAULT_TAPS,
            },
          }
        : {}),
      // The taps are not read back: they are not stored, and the one that matters is the one the
      // server builds at the rate it runs at. The path is what travels, in whatever form it was
      // stored -- relative to the project where it lives with it.
      ...(kind === 'convolution' && block.convolution
        ? {
            convolution: {
              path: block.convolution.path ?? '',
              channel:
                block.convolution.channel === 'Right' || block.convolution.channel === 'Mix'
                  ? block.convolution.channel
                  : ('Left' as const),
              maxTaps: resolveMaxTaps(block.convolution.maxTaps ?? DEFAULT_MAX_TAPS),
              normalise: block.convolution.normalise !== false,
            },
          }
        : {}),
    })
  })

  let wires: FilterWire[]
  if (chain.edges) {
    wires = []
    for (const edge of chain.edges) {
      const from = edge.from < 0 ? TERMINAL : idAt.get(edge.from)
      const to = edge.to < 0 ? TERMINAL : idAt.get(edge.to)
      if (from === undefined || to === undefined) continue
      wires.push({ from, to })
    }
  } else {
    wires = wiresForCascade(blocks)
  }

  // No layout, or one that named no position for a block: lay the whole patch out rather than
  // leaving some nodes stacked at the origin. A cascade reads as one row, which is the picture it
  // was before the canvas existed.
  const positioned = chain.layout?.length === chain.blocks.length
  if (!positioned) {
    const at = autoLayout(blocks, wires)
    for (const block of blocks) {
      block.x = at[block.id].x
      block.y = at[block.id].y
    }
  }

  // A coordinate that is not a number reads as "not placed", which is the derived position: the
  // same answer a missing field gets, and the one that cannot put a node at NaN.
  const at = (p: { x?: number | null; y?: number | null } | null | undefined) =>
    p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: Number(p.x), y: Number(p.y) } : null

  return {
    blocks,
    wires,
    bypassed: chain.bypassed === true,
    dropped,
    terminals: { source: at(chain.sourceAt), sink: at(chain.sinkAt) },
    // Blank reads as none, the same rule the endpoint applies on the way in.
    name: typeof chain.name === 'string' && chain.name.trim() !== '' ? chain.name.trim() : null,
  }
}

/**
 * The patches being edited, one per position.
 *
 * <p><b>A module singleton, and all three pairs are restored into it from the open measurement.</b>
 * All six positions are applied and stored — the generator pair filtered into the stimulus before
 * it reaches the DAC, the pass-through pair on the way from the input to the output, the analysis
 * pair applied to the capture before the FFT — in `FftSpectrumParameters.GeneratorFilter`,
 * `.PassthroughFilter` and `.AnalysisFilter`.</p>
 *
 * <p>Shared the way `useLoadOhms` is shared: one store edited from one place, so the rail's summary
 * and the dialog cannot disagree about what the patch is.</p>
 */
function emptyChains(): Record<FilterPosition, FilterBlockState[]> {
  const chains = {} as Record<FilterPosition, FilterBlockState[]>
  for (const position of EDITABLE_POSITIONS) chains[position] = []
  return chains
}

function emptyWires(): Record<FilterPosition, FilterWire[]> {
  const wires = {} as Record<FilterPosition, FilterWire[]>
  for (const position of EDITABLE_POSITIONS) wires[position] = []
  return wires
}

function noBypass(): Record<FilterPosition, boolean> {
  const flags = {} as Record<FilterPosition, boolean>
  for (const position of EDITABLE_POSITIONS) flags[position] = false
  return flags
}

function noTerminalsByPosition(): Record<FilterPosition, TerminalPlacement> {
  const out = {} as Record<FilterPosition, TerminalPlacement>
  for (const position of EDITABLE_POSITIONS) out[position] = noTerminals()
  return out
}

const chains = ref(emptyChains())
const wires = ref(emptyWires())
const bypassAll = ref(noBypass())

/**
 * What the analyzer said when the edited patch was last pushed to it, or null where it took it.
 *
 * <p><b>Here because the editor is a modal.</b> A chain the analyzer cannot apply is refused with a
 * message — an impulse response whose <code>.wav</code> has gone, a corner this rate cannot carry,
 * a stimulus with no period to filter — and App.vue reports it on the status bar, which is behind
 * the dialog's own backdrop while the editor is open. So a refusal read as nothing happening at
 * all, which is how it was reported from a bench, 2026-11-27.</p>
 *
 * <p>In the store rather than as a prop for the same reason <code>insertAt</code> is: there are two
 * instances of the dialog — the rail's and the global designer's — and a prop would have to be
 * threaded through <code>FilterChainPanel</code> to reach one of them. Module level, like every
 * other ref here, so both see one value: the "store is one store" audit says so.</p>
 *
 * <p>Set to null on a push that succeeds, which is what lets the <i>same</i> refusal be raised a
 * second time: the dialog raises it from a watcher, and a watcher does not fire on an unchanged
 * value.</p>
 */
const applyError = ref<string | null>(null)

/** See {@link applyError}. Called by whatever pushed the patch, with its refusal or with null. */
function noteApplyError(message: string | null) {
  applyError.value = message
}

/**
 * Which node is drawn on its own curve beside the patch's, or null.
 *
 * <p>In the store rather than in the dialog, because the canvas's node bodies read it: a node that
 * took its selected state through Vue Flow's node data would put it through that diff on every
 * click, and the whole point of the node reading the store is that the node array stays still.</p>
 *
 * <p>By id rather than by index so it survives a removal above it; the dialog clears it when the
 * block it names has gone, and when the position changes — a selection from one patch is not
 * meaningful in another.</p>
 */
const selectedId = ref<number | null>(null)

/**
 * Where the next kind pressed in the palette goes, when the reader has armed a wire's <b>+</b>.
 *
 * <p><b>Two gestures rather than a menu on the + itself.</b> The palette is already on screen
 * directly above the canvas, so arming says <i>where</i> and the palette says <i>what</i> — and a
 * popover listing the nine kinds would be a second place a kind can be chosen from, which is how
 * two lists come to disagree about which kinds exist.</p>
 *
 * <p>It is the <b>wire</b> and nothing else: where the block goes is `insertionPlace`'s answer,
 * worked out from the patch at the moment it is inserted rather than from the pixels under the
 * + — see that function for what taking it from the canvas cost.</p>
 *
 * <p><b>Module level, like every ref above it, and that is the whole of what makes the gesture
 * work</b>: the + is in the canvas and the palette is in the dialog, two components, two calls to
 * `useFilterChains`. Declared inside the function it is a fresh ref per caller — measured
 * 2026-11-25, the wire armed its own copy and lit up correctly while the dialog read a second one
 * that was never anything but null, so the palette quietly appended at the output instead. Nothing
 * says it has happened: appending is what the palette does anyway.</p>
 */
const insertAt = ref<FilterWire | null>(null)

/**
 * Which library entry each position's patch was loaded from, with the signature it had then.
 *
 * <p><b>Module level like every other ref in this store</b> — one inside `useFilterChains` is a
 * fresh copy per caller, which is the fault measured on 2026-11-25 when the canvas and the dialog
 * read different `insertAt`s.</p>
 *
 * <p><b>The signature is what makes the name honest.</b> A name says "this patch is that saved
 * chain", so it has to stop being true the moment somebody edits a slider — otherwise a
 * measurement would record provenance from an entry it no longer matches. Keeping the signature
 * taken at load time means no mutator has to remember to clear anything: `chainName` compares and
 * answers null. It excludes the layout for `patchSignature`'s reason, so moving a node leaves the
 * provenance intact.</p>
 */
const loadedFrom = ref<Record<FilterPosition, { name: string; signature: string } | null>>(noProvenance())

function noProvenance(): Record<FilterPosition, { name: string; signature: string } | null> {
  const from = {} as Record<FilterPosition, { name: string; signature: string } | null>
  for (const position of EDITABLE_POSITIONS) from[position] = null
  return from
}

/**
 * Which library entry a position's patch came from, or null.
 *
 * <p>Null the moment the patch stops matching what was loaded, so the name cannot outlive being
 * true — see `loadedFrom`, where that rule and why it is a comparison rather than a flag are
 * written down. Moving a node does not count, which is `patchSignature`'s own exclusion.</p>
 */
function chainName(position: FilterPosition): string | null {
  const from = loadedFrom.value[position]
  if (!from) return null

  const now = patchSignature(chains.value[position], bypassAll.value[position], wires.value[position])
  return now === from.signature ? from.name : null
}

/**
 * Every position's name at once, for the two watchers that push a patch.
 *
 * <p><b>A computed rather than a function, because a name has to be watchable.</b> The save service
 * reads the <i>session's</i> chain, not this store, so a name that never reached the analyzer never
 * reaches `params_json` either — and naming a patch changes none of the three things those
 * watchers already track. That is the fault their own comment warns about, met by the first field
 * added after it was written.</p>
 *
 * <p><b>Module level, like every other ref here.</b> Declared inside `useFilterChains` it is a
 * fresh computed per caller, which `the store is one store` catches by name — that audit reads
 * the whole returned surface for exactly this, and this is the field it was right about.</p>
 */
const chainNames = computed(() => {
  const names = {} as Record<FilterPosition, string | null>
  for (const position of EDITABLE_POSITIONS) names[position] = chainName(position)
  return names
})

/** Records that a position now holds that entry, with the signature it has at this moment. */
function noteLoadedFrom(position: FilterPosition, name: string | null) {
  loadedFrom.value = {
    ...loadedFrom.value,
    [position]: name
      ? {
          name,
          signature: patchSignature(
            chains.value[position], bypassAll.value[position], wires.value[position]),
        }
      : null,
  }
}

/**
 * True while a restore is writing, so it does not read as an edit.
 *
 * <p>In the store rather than at the caller, which is the `applyLoadedLive` lesson: a flag that
 * lives with the write cannot be forgotten by the next caller. Cleared in a microtask, after the
 * watchers that read the patches have run.</p>
 */
const restoringGenerator = ref(false)

/**
 * The stored filter kinds this build did not know when the open measurement was read back, so the
 * panel can say which blocks are missing from the picture.
 *
 * <p>Module level beside the patches themselves, because it describes the same restore and has to
 * be read by the rail panel and the dialog alike. Empty is the ordinary state, and the only state a
 * project written by this build can produce.</p>
 */
const droppedKinds = ref<string[]>([])

/**
 * Where each position’s two terminals were dragged to.
 *
 * <p>Its own record rather than a field on the blocks, because a terminal is not a block: it has no
 * kind, no settings and no wires of its own beyond the one end it offers, and every reader of a
 * block would have needed an arm for a node that has none of them — which is the same argument
 * that keeps a junction from needing a `Sum` block.</p>
 */
const terminals = ref<Record<FilterPosition, TerminalPlacement>>(noTerminalsByPosition())

/**
 * Ids are allocated across every position and never reused, so a node keeps its identity as wires
 * come and go — and so moving one between positions is the same node rather than a new one that
 * happens to look the same.
 */
let nextId = 1

/** One position's whole patch, as the undo history keeps it. References only: nothing here is ever mutated. */
interface PatchSnapshot {
  blocks: FilterBlockState[]
  wires: FilterWire[]
  bypassed: boolean
  terminals: TerminalPlacement
  loadedFrom: { name: string; signature: string } | null
}

/**
 * An undo history per position, added 2026-12-02.
 *
 * <p><b>Per position, because that is what the dialog shows</b>: Undo on the Analysis L patch
 * must not take back an edit made to Generator R a minute ago, which is out of sight. Every
 * mutator records the position it is about to change; a restore from a measurement and a library
 * load start a position's history again, the patch on screen then being somebody else's.</p>
 *
 * <p>Module level like every other piece of state here, and plain rather than reactive — a history
 * is a list nobody draws. {@link historyVersion} is what the buttons watch.</p>
 */
const histories = new Map<FilterPosition, History<PatchSnapshot>>()

/** Bumped on every record, undo, redo and clear, so Undo and Redo can enable and disable themselves. */
const historyVersion = ref(0)

function historyOf(position: FilterPosition): History<PatchSnapshot> {
  let history = histories.get(position)
  if (!history) {
    history = createHistory<PatchSnapshot>()
    histories.set(position, history)
  }
  return history
}

function snapshotOf(position: FilterPosition): PatchSnapshot {
  return {
    blocks: chains.value[position],
    wires: wires.value[position],
    bypassed: bypassAll.value[position],
    terminals: terminals.value[position],
    loadedFrom: loadedFrom.value[position],
  }
}

/**
 * Puts a snapshot back — as one synchronous block of writes, so App.vue's watchers see one change
 * and push one patch. It is an ordinary edit to them: it is pushed and it marks the measurement
 * dirty, which is right, undoing being as much a change to the filter as the edit it takes back.
 */
function restoreSnapshot(position: FilterPosition, snapshot: PatchSnapshot): void {
  chains.value = { ...chains.value, [position]: snapshot.blocks }
  wires.value = { ...wires.value, [position]: snapshot.wires }
  bypassAll.value = { ...bypassAll.value, [position]: snapshot.bypassed }
  terminals.value = { ...terminals.value, [position]: snapshot.terminals }
  loadedFrom.value = { ...loadedFrom.value, [position]: snapshot.loadedFrom }
}

/** Remembers a position as it is, before an edit named `label`. See `createHistory` for `key`. */
function recordEdit(position: FilterPosition, label: string, key: string | null = null): void {
  historyOf(position).record(snapshotOf(position), label, key)
  historyVersion.value++
}

/** Starts a position's history again, for a patch that has just arrived from somewhere else. */
function forgetHistory(position: FilterPosition): void {
  histories.get(position)?.clear()
  historyVersion.value++
}

/** A block's name as the Undo button says it — its kind's own label, or "block" where it has gone. */
function blockLabel(position: FilterPosition, id: number): string {
  const block = chains.value[position].find((b) => b.id === id)
  return block ? kindSpec(block.kind).label : 'block'
}

export function useFilterChains() {
  /**
   * A new block, wired in <b>ahead of the output</b>: whatever fed the sink now feeds this, and
   * this feeds the sink.
   *
   * <p>One rule that does the right thing on every shape, rather than a rule for a line and a
   * guess for anything else. On an empty patch it is source → block → sink; on a line it extends
   * the line; on a split it lands where the branches rejoin, which is where a block added to a
   * crossover belongs. A reader can rewire it, and on a patch with nothing wired to the sink it
   * starts a new line from the source rather than arriving unreachable.</p>
   */
  function add(
    position: FilterPosition,
    kind: FilterKind,
    sampleRateHz: number,
    at?: { x: number; y: number },
  ): FilterBlockState {
    recordEdit(position, `Add ${kindSpec(kind).label}`)

    const existing = wires.value[position]
    const feedingTheSink = existing.filter((w) => isTerminal(w.to)).map((w) => w.from)
    const block = defaultBlock(kind, nextId++, sampleRateHz, at)

    const kept = existing.filter((w) => !isTerminal(w.to))
    const added: FilterWire[] =
      feedingTheSink.length > 0
        ? feedingTheSink.map((from) => ({ from, to: block.id }))
        : [{ from: TERMINAL, to: block.id }]

    const blocks = [...chains.value[position], block]
    const next = [...kept, ...added, { from: block.id, to: TERMINAL }]

    // Only lay it out where the caller had no place in mind -- a drop from the palette carries the
    // point it was dropped at, and overwriting that would make the gesture feel ignored.
    if (!at) {
      const laid = autoLayout(blocks, next)
      block.x = laid[block.id].x
      block.y = laid[block.id].y
    }

    chains.value = { ...chains.value, [position]: blocks }
    wires.value = { ...wires.value, [position]: next }
    return block
  }

  /** Arms, disarms, or re-arms on another wire. Pressing the armed one again clears it. */
  function armInsert(target: FilterWire | null) {
    const current = insertAt.value
    if (target && current && current.from === target.from && current.to === target.to) {
      insertAt.value = null
      return
    }
    insertAt.value = target
  }

  /**
   * Adds a block into the middle of a wire: the wire becomes two, with the block between them.
   *
   * <p>Separate from {@link add} rather than a branch inside it, because the two answer different
   * questions. `add` extends the patch at its output — the only place a block can go when nothing
   * says otherwise — where this puts one at a place the reader has pointed at, and must leave
   * every other wire exactly as it was.</p>
   */
  function insert(
    position: FilterPosition,
    kind: FilterKind,
    sampleRateHz: number,
    wire: FilterWire,
  ): FilterBlockState {
    recordEdit(position, `Insert ${kindSpec(kind).label}`)
    const at = insertionPlace(chains.value[position], wire)
    const block = defaultBlock(kind, nextId++, sampleRateHz, at)
    // Room first, then the block into it: a wire between two touching cards is shorter than a card
    // is wide, so without this the new one lands on top of the one it was inserted after.
    chains.value = {
      ...chains.value,
      [position]: [...makeRoomAt(chains.value[position], at.x), block],
    }
    wires.value = {
      ...wires.value,
      [position]: wiresWithInsertion(wires.value[position], wire, block.id),
    }
    insertAt.value = null
    return block
  }

  /**
   * Removes a node and <b>heals the patch across the gap</b>: everything that fed it now feeds
   * whatever it fed.
   *
   * <p>Which is what deleting a block out of the middle of a line has to mean — leaving the two
   * halves unwired would silently take the rest of the line out of the path. It cannot introduce a
   * loop: a wire from one of its feeders to one of its outputs closes a cycle only if a path
   * already ran the other way, which would have been a loop before this.</p>
   */
  function remove(position: FilterPosition, id: number) {
    recordEdit(position, `Remove ${blockLabel(position, id)}`)
    const existing = wires.value[position]
    const feeders = existing.filter((w) => w.to === id).map((w) => w.from)
    const outputs = existing.filter((w) => w.from === id).map((w) => w.to)
    const kept = existing.filter((w) => w.from !== id && w.to !== id)

    const seen = new Set(kept.map((w) => `${w.from}>${w.to}`))
    for (const from of feeders) {
      for (const to of outputs) {
        if (from === to && !isTerminal(from)) continue
        const key = `${from}>${to}`
        if (seen.has(key)) continue
        seen.add(key)
        kept.push({ from, to })
      }
    }

    chains.value = { ...chains.value, [position]: chains.value[position].filter((b) => b.id !== id) }
    wires.value = { ...wires.value, [position]: kept }
  }

  /**
   * Replaces the block rather than mutating it, which is what the chart beside it watches: the
   * curve is recomputed from the array, so a mutated field would redraw only if something else
   * happened to change — the "replaced, never mutated" rule the overlay list already follows.
   */
  function update(position: FilterPosition, id: number, change: Partial<FilterBlockState>) {
    // Keyed on the block and the fields, so a slider dragged across its range is one Undo -- the
    // history folds consecutive edits with one key together. The label names the block only: a
    // field name ("frequencyHz") is not something the card ever says.
    const fields = Object.keys(change).sort().join(',')
    recordEdit(position, `Change ${blockLabel(position, id)}`, `${position}:${id}:${fields}`)
    writeBlock(position, id, change)
  }

  function writeBlock(position: FilterPosition, id: number, change: Partial<FilterBlockState>) {
    chains.value = {
      ...chains.value,
      [position]: chains.value[position].map((b) => (b.id === id ? { ...b, ...change } : b)),
    }
  }

  /**
   * Where a node sits, after a drag. The same replacement rule, so the canvas and the curve agree.
   *
   * <p>`fold` is for a run of small moves that are one gesture — the arrow keys on a card's grip —
   * so a dozen presses are one Undo, as a slider's drag is. A pointer drag commits once, at the
   * drop, and needs nothing.</p>
   */
  function move(position: FilterPosition, id: number, x: number, y: number, fold = false) {
    recordEdit(position, `Move ${blockLabel(position, id)}`, fold ? `${position}:${id}:move` : null)
    writeBlock(position, id, { x, y })
  }

  /** Adds a wire. The caller has already asked `wireIsAllowed`; this is the write. */
  function connect(position: FilterPosition, wire: FilterWire) {
    recordEdit(position, 'Add wire')
    wires.value = { ...wires.value, [position]: [...wires.value[position], wire] }
  }

  function disconnect(position: FilterPosition, wire: FilterWire) {
    recordEdit(position, 'Remove wire')
    wires.value = {
      ...wires.value,
      [position]: wires.value[position].filter((w) => w.from !== wire.from || w.to !== wire.to),
    }
  }

  function toggle(position: FilterPosition, id: number) {
    const block = chains.value[position].find((b) => b.id === id)
    if (!block) return
    recordEdit(position, `${block.bypassed ? 'Switch in' : 'Bypass'} ${kindSpec(block.kind).label}`)
    writeBlock(position, id, { bypassed: !block.bypassed })
  }

  function toggleAll(position: FilterPosition) {
    recordEdit(position, bypassAll.value[position] ? 'Switch the patch back in' : 'Bypass all')
    bypassAll.value = { ...bypassAll.value, [position]: !bypassAll.value[position] }
  }

  /**
   * Every position at once — the rail’s own switch, asked for 2026-11-24.
   *
   * <p><b>One write of the whole record, not four calls to `toggleAll`</b>, and that is the point
   * rather than economy: `bypassAll` is replaced, so four separate writes are four renders and
   * four trips through both of App.vue’s filter watchers — which push to the generator and the
   * analyzer. Setting them together is one push carrying one state.</p>
   *
   * <p>Bypassing is what a position with no blocks gets too, and leaving it out would make the flag
   * disagree with the button the moment a block is added to it.</p>
   */
  function setAllBypassed(off: boolean, positions: readonly FilterPosition[] = FILTER_POSITIONS.map((s) => s.position)) {
    const next = { ...bypassAll.value }
    for (const position of positions) {
      // Only where it changes anything, so an Undo in the dialog does not land on an entry that
      // put back the state it was already in.
      if (next[position] !== off) recordEdit(position, off ? 'Bypass all' : 'Switch the patch back in')
      next[position] = off
    }
    bypassAll.value = next
  }

  /** Empties one position and clears its bypass, which is what the dialog's Reset means. */
  function reset(position: FilterPosition) {
    // Undoable, which is what lets Reset go on having no confirmation: a patch is minutes of work,
    // and one press took all of it until 2026-12-02.
    recordEdit(position, 'Reset')
    chains.value = { ...chains.value, [position]: [] }
    wires.value = { ...wires.value, [position]: [] }
    bypassAll.value = { ...bypassAll.value, [position]: false }
    // Back to derived with the blocks they were placed around: a terminal left where it was would
    // sit a long way from an empty patch, with nothing on the canvas to say why.
    terminals.value = { ...terminals.value, [position]: noTerminals() }
    // `chainName` would answer null anyway, the signature no longer matching, but a stale record
    // of an entry nothing holds is worth not keeping.
    noteLoadedFrom(position, null)
  }

  /**
   * Puts a saved patch into one position, replacing whatever was there.
   *
   * <p>Answers the stored kind names this build does not know, so the caller can say what was left
   * out. They are <em>not</em> written to `droppedKinds`, whose own message is about the
   * measurement on screen having lost blocks — a library entry is a different source, and a
   * warning that named the wrong one would be worse than none.</p>
   *
   * <p><b>The name is the caller's, not the chain's own.</b> The endpoint stamps an entry's name
   * onto the chain it saves, so the two agree for anything this app wrote; taking it from the
   * caller means a hand-edited document whose inner name disagrees with the entry it sits under
   * cannot make the editor claim the wrong provenance.</p>
   *
   * <p><b>No `restoringGenerator` flag</b>, unlike `applyStored`: that one is suppressing a push of
   * half a pair, where this is a deliberate change to a live position and has to reach the
   * analyzer. The four writes are one synchronous block, so the watchers see them together.</p>
   */
  function loadInto(
    position: FilterPosition,
    chain: StoredFilterChain,
    name: string | null,
  ): string[] {
    // Undoable rather than a fresh start: loading a saved patch over the one on screen replaces it,
    // and the one replaced may be minutes of work nobody saved.
    recordEdit(position, name ? `Load ${name}` : 'Load a saved patch')
    const loaded = fromStoredChain(chain, () => nextId++)

    chains.value = { ...chains.value, [position]: loaded.blocks }
    wires.value = { ...wires.value, [position]: loaded.wires }
    bypassAll.value = { ...bypassAll.value, [position]: loaded.bypassed }
    terminals.value = { ...terminals.value, [position]: loaded.terminals }

    // After the four writes, so the signature is of the patch that is now there.
    noteLoadedFrom(position, name)
    return loaded.dropped
  }

  /**
   * Puts a copy of one position's patch into another — "Copy to Right", asked for in the 2026-12-02
   * review, since a stereo bench nearly always wants the same patch on both channels and building
   * it twice by hand is where the two come to differ.
   *
   * <p><b>A copy, not a link</b>: every block gets an id of its own, so editing either side
   * afterwards leaves the other alone — which is also what the analyzer will do, each channel
   * carrying its own chain. The blocks' own settings objects are shared, which is safe for the
   * reason the whole store is: nothing here is ever mutated. The provenance comes with it, so a
   * patch loaded from the library is still that entry on the other side.</p>
   *
   * <p>Undoable on the position it lands in, which is the one it changes.</p>
   */
  function copyTo(from: FilterPosition, to: FilterPosition) {
    if (from === to) return

    const fromLabel = FILTER_POSITIONS.find((spec) => spec.position === from)?.label ?? 'the other channel'
    recordEdit(to, `Copy from ${fromLabel}`)

    const ids = new Map<number, number>()
    const blocks = chains.value[from].map((block) => {
      const id = nextId++
      ids.set(block.id, id)
      return { ...block, id }
    })

    const mapped: FilterWire[] = []
    for (const wire of wires.value[from]) {
      const start = isTerminal(wire.from) ? wire.from : ids.get(wire.from)
      const end = isTerminal(wire.to) ? wire.to : ids.get(wire.to)
      if (start !== undefined && end !== undefined) mapped.push({ from: start, to: end })
    }

    const name = chainName(from)
    chains.value = { ...chains.value, [to]: blocks }
    wires.value = { ...wires.value, [to]: mapped }
    bypassAll.value = { ...bypassAll.value, [to]: bypassAll.value[from] }
    terminals.value = { ...terminals.value, [to]: { ...terminals.value[from] } }
    noteLoadedFrom(to, name)
  }

  /**
   * Takes back the last edit to this position. Answers whether there was one.
   *
   * <p>An armed + is disarmed, the wire it names possibly being one the undo takes away.</p>
   */
  function undo(position: FilterPosition): boolean {
    const previous = historyOf(position).undo(snapshotOf(position))
    if (!previous) return false
    restoreSnapshot(position, previous)
    insertAt.value = null
    historyVersion.value++
    return true
  }

  /** Puts back the last edit Undo took away from this position. Answers whether there was one. */
  function redo(position: FilterPosition): boolean {
    const next = historyOf(position).redo(snapshotOf(position))
    if (!next) return false
    restoreSnapshot(position, next)
    insertAt.value = null
    historyVersion.value++
    return true
  }

  /** What Undo would take back on this position, or null — reactive through `historyVersion`. */
  function undoLabel(position: FilterPosition): string | null {
    void historyVersion.value
    return historyOf(position).undoLabel()
  }

  /** What Redo would put back on this position, or null. */
  function redoLabel(position: FilterPosition): string | null {
    void historyVersion.value
    return historyOf(position).redoLabel()
  }

  /**
   * Where a terminal was dragged to. Replaced rather than mutated, so the watchers that push the
   * patch see it — the same reason every other write in this store replaces its record.
   */
  function placeTerminal(
    position: FilterPosition,
    which: 'source' | 'sink',
    at: { x: number; y: number },
  ) {
    recordEdit(position, which === 'source' ? 'Move the source' : 'Move the output')
    terminals.value = {
      ...terminals.value,
      [position]: { ...terminals.value[position], [which]: at },
    }
  }

  /**
   * The two generator patches as the generator endpoint wants them, or null where neither is set.
   *
   * <p>Null rather than a pair of empties, so an unfiltered request is byte-identical to one sent
   * before any of this existed — and so the server takes its own unfiltered path.</p>
   */
  function generatorRequest(): { left?: FilterChainRequest; right?: FilterChainRequest } | null {
    const left = toChainRequest(chains.value.generatorLeft, bypassAll.value.generatorLeft, wires.value.generatorLeft, terminals.value.generatorLeft, chainName('generatorLeft'))
    const right = toChainRequest(chains.value.generatorRight, bypassAll.value.generatorRight, wires.value.generatorRight, terminals.value.generatorRight, chainName('generatorRight'))
    return left || right ? { left, right } : null
  }

  /**
   * The two pass-through patches as the generator endpoint wants them.
   *
   * <p><b>Always an object, never null — the analysis pair's rule rather than the generator's.</b>
   * It rides on the same request as the generator's two, and that endpoint reads an absent field as
   * "leave it alone": switching the last block off has to <i>clear</i> the insert's chain, or the
   * audio goes on being filtered by a patch that is no longer on screen. A pair of absent patches is
   * what says "nothing".</p>
   */
  function passthroughRequest(): { left?: FilterChainRequest; right?: FilterChainRequest } {
    return {
      left: toChainRequest(chains.value.passthroughLeft, bypassAll.value.passthroughLeft, wires.value.passthroughLeft, terminals.value.passthroughLeft, chainName('passthroughLeft')),
      right: toChainRequest(chains.value.passthroughRight, bypassAll.value.passthroughRight, wires.value.passthroughRight, terminals.value.passthroughRight, chainName('passthroughRight')),
    }
  }

  /**
   * The two analysis patches as `spectrum-config` wants them.
   *
   * <p><b>Always an object, never null — the opposite of the generator's.</b> That endpoint reads
   * an absent field as "leave it alone", which is right for every other setting on it and wrong
   * here: switching the last block off has to <i>clear</i> the patch, and an omitted field would
   * leave the analyzer filtering by something that is no longer on screen. A pair of absent patches
   * is what says "nothing".</p>
   */
  function analysisRequest(): { left?: FilterChainRequest; right?: FilterChainRequest } {
    return {
      left: toChainRequest(chains.value.analysisLeft, bypassAll.value.analysisLeft, wires.value.analysisLeft, terminals.value.analysisLeft, chainName('analysisLeft')),
      right: toChainRequest(chains.value.analysisRight, bypassAll.value.analysisRight, wires.value.analysisRight, terminals.value.analysisRight, chainName('analysisRight')),
    }
  }

  function applyStored(
    stored: StoredGeneratorFilter | null | undefined,
    leftPosition: FilterPosition,
    rightPosition: FilterPosition,
  ) {
    const left = fromStoredChain(stored?.left, () => nextId++)
    const right = fromStoredChain(stored?.right, () => nextId++)

    // Replaced rather than appended to, and on EVERY restore including one that dropped nothing:
    // this names what the measurement now on screen lost, so a stale name from the previous one
    // would be a warning about a file nobody is looking at.
    droppedKinds.value = [...new Set([...left.dropped, ...right.dropped])]
    terminals.value = {
      ...terminals.value,
      [leftPosition]: left.terminals,
      [rightPosition]: right.terminals,
    }

    restoringGenerator.value = true
    chains.value = { ...chains.value, [leftPosition]: left.blocks, [rightPosition]: right.blocks }
    wires.value = { ...wires.value, [leftPosition]: left.wires, [rightPosition]: right.wires }
    bypassAll.value = { ...bypassAll.value, [leftPosition]: left.bypassed, [rightPosition]: right.bypassed }

    // After the three writes above, not before: the signature has to be of the patch that is now
    // there, or the name would read as edited-since the instant it was restored.
    noteLoadedFrom(leftPosition, left.name)
    noteLoadedFrom(rightPosition, right.name)

    // A different measurement's patch: an Undo that walked back into the previous measurement's
    // edits would write them onto this one.
    forgetHistory(leftPosition)
    forgetHistory(rightPosition)

    void Promise.resolve().then(() => {
      restoringGenerator.value = false
    })
  }

  /**
   * Replaces the list of kinds the open measurement lost, with names only the server knows — it
   * drops a block of an unknown kind before the document can be read, so the client never sees
   * the block to name it. App.vue calls this once, after the FFT kind's three restores.
   */
  function noteDroppedKinds(names: readonly string[]) {
    droppedKinds.value = [...new Set(names)]
  }

  /** Puts a measurement's stored generator patches back into the editor. */
  function applyStoredGenerator(stored: StoredGeneratorFilter | null | undefined) {
    applyStored(stored, 'generatorLeft', 'generatorRight')
  }

  /**
   * The analysis pair, on the same terms — and with the same flag, because the two restores happen
   * in one breath and a watcher that fired between them would push half a patch.
   */
  function applyStoredAnalysis(stored: StoredGeneratorFilter | null | undefined) {
    applyStored(stored, 'analysisLeft', 'analysisRight')
  }

  /**
   * And the pass-through pair. <b>Called unconditionally for an FFT measurement</b>, like the
   * analysis pair: arriving at an unfiltered measurement has to <i>clear</i> what the last one left,
   * or an insert is filtered by another measurement's patch.
   */
  function applyStoredPassthrough(stored: StoredGeneratorFilter | null | undefined) {
    applyStored(stored, 'passthroughLeft', 'passthroughRight')
  }

  return {
    applyError,
    noteApplyError,
    chains,
    wires,
    bypassAll,
    droppedKinds,
    chainName,
    chainNames,
    noteLoadedFrom,
    loadInto,
    selectedId,
    insertAt,
    armInsert,
    insert,
    add,
    remove,
    update,
    move,
    connect,
    disconnect,
    toggle,
    toggleAll,
    setAllBypassed,
    terminals,
    placeTerminal,
    reset,
    copyTo,
    undo,
    redo,
    undoLabel,
    redoLabel,
    generatorRequest,
    passthroughRequest,
    analysisRequest,
    applyStoredGenerator,
    applyStoredAnalysis,
    applyStoredPassthrough,
    noteDroppedKinds,
    restoringGenerator,
  }
}
