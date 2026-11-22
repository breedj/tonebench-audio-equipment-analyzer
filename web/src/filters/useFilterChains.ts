import { ref } from 'vue'
import type { FilterChainRequest, StoredFilterChain, StoredGeneratorFilter } from '../api/client'
import { defaultBlock, FILTER_POSITIONS, type FilterBlockState, type FilterKind, type FilterPosition } from './chain'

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
}

const CLIENT_KIND: Record<string, FilterKind> = {
  lowpass: 'lowpass',
  highpass: 'highpass',
  peaking: 'peaking',
  notch: 'notch',
}

/** A chain as the generator endpoint wants it, or undefined where there is nothing to send. */
export function toChainRequest(
  blocks: readonly FilterBlockState[],
  allBypassed: boolean,
): FilterChainRequest | undefined {
  if (blocks.length === 0) return undefined
  return {
    blocks: blocks.map((b) => ({
      kind: SERVER_KIND[b.kind],
      frequencyHz: b.frequencyHz,
      q: b.q,
      gainDb: b.gainDb,
      order: b.order,
      bypassed: b.bypassed,
    })),
    bypassed: allBypassed,
  }
}

/**
 * A stored chain read back into the editor's own shape.
 *
 * <p>An unknown kind is <b>dropped</b> rather than guessed at: a block this build cannot draw is
 * one it cannot apply either, and keeping it as a low-pass would be a filter nobody composed. The
 * ids are allocated fresh, since they are the editor's own bookkeeping and never stored.</p>
 */
export function fromStoredChain(chain: StoredFilterChain | null | undefined, nextId: () => number): {
  blocks: FilterBlockState[]
  bypassed: boolean
} {
  if (!chain?.blocks) return { blocks: [], bypassed: false }
  const blocks: FilterBlockState[] = []
  for (const block of chain.blocks) {
    const kind = CLIENT_KIND[String(block.kind).toLowerCase()]
    if (!kind) continue
    blocks.push({
      id: nextId(),
      kind,
      frequencyHz: block.frequencyHz,
      q: block.q,
      gainDb: block.gainDb,
      order: block.order,
      bypassed: block.bypassed,
    })
  }
  return { blocks, bypassed: chain.bypassed === true }
}

/**
 * The chains being edited, one per position.
 *
 * <p><b>A module singleton, and the generator pair is restored into it from the open
 * measurement.</b> The two generator chains are applied — filtered into the stimulus before it
 * reaches the DAC — and stored in `FftSpectrumParameters.GeneratorFilter`, so `applyStoredGenerator`
 * is what puts a measurement's own back on screen. The two analysis chains are not applied yet and
 * are not stored: they live for the session, and the editor says so rather than leaving it to be
 * discovered.</p>
 *
 * <p>Shared the way `useLoadOhms` is shared: one store edited from one place, so the rail's summary
 * and the dialog cannot disagree about what the chain is.</p>
 */
function emptyChains(): Record<FilterPosition, FilterBlockState[]> {
  const chains = {} as Record<FilterPosition, FilterBlockState[]>
  for (const spec of FILTER_POSITIONS) chains[spec.position] = []
  return chains
}

function noBypass(): Record<FilterPosition, boolean> {
  const flags = {} as Record<FilterPosition, boolean>
  for (const spec of FILTER_POSITIONS) flags[spec.position] = false
  return flags
}

const chains = ref(emptyChains())
const bypassAll = ref(noBypass())

/**
 * True while `applyStoredGenerator` is writing, so a restore does not read as an edit.
 *
 * <p>In the store rather than at the caller, which is the `applyLoadedLive` lesson: a flag that
 * lives with the write cannot be forgotten by the next caller. Cleared in a microtask, after the
 * watchers that read the chains have run.</p>
 */
const restoringGenerator = ref(false)

/**
 * Ids are allocated across every position and never reused, so a card keeps its own place as blocks
 * come and go — and, once the canvas arrives, so a node keeps its identity when it is moved between
 * positions rather than being a new node that happens to look the same.
 */
let nextId = 1

export function useFilterChains() {
  function add(position: FilterPosition, kind: FilterKind, sampleRateHz: number): FilterBlockState {
    const block = defaultBlock(kind, nextId++, sampleRateHz)
    chains.value = { ...chains.value, [position]: [...chains.value[position], block] }
    return block
  }

  function remove(position: FilterPosition, id: number) {
    chains.value = { ...chains.value, [position]: chains.value[position].filter((b) => b.id !== id) }
  }

  /**
   * Replaces the block rather than mutating it, which is what the chart beside it watches: the
   * curve is recomputed from the array, so a mutated field would redraw only if something else
   * happened to change — the "replaced, never mutated" rule the overlay list already follows.
   */
  function update(position: FilterPosition, id: number, change: Partial<FilterBlockState>) {
    chains.value = {
      ...chains.value,
      [position]: chains.value[position].map((b) => (b.id === id ? { ...b, ...change } : b)),
    }
  }

  function toggle(position: FilterPosition, id: number) {
    const block = chains.value[position].find((b) => b.id === id)
    if (block) update(position, id, { bypassed: !block.bypassed })
  }

  function toggleAll(position: FilterPosition) {
    bypassAll.value = { ...bypassAll.value, [position]: !bypassAll.value[position] }
  }

  /** Empties one position and clears its bypass, which is what the dialog's Reset means. */
  function reset(position: FilterPosition) {
    chains.value = { ...chains.value, [position]: [] }
    bypassAll.value = { ...bypassAll.value, [position]: false }
  }

  /**
   * The two generator chains as the generator endpoint wants them, or null where neither is set.
   *
   * <p>Null rather than a pair of empties, so an unfiltered request is byte-identical to one sent
   * before any of this existed — and so the server takes its own unfiltered path.</p>
   */
  function generatorRequest(): { left?: FilterChainRequest; right?: FilterChainRequest } | null {
    const left = toChainRequest(chains.value.generatorLeft, bypassAll.value.generatorLeft)
    const right = toChainRequest(chains.value.generatorRight, bypassAll.value.generatorRight)
    return left || right ? { left, right } : null
  }

  /**
   * The two analysis chains as `spectrum-config` wants them.
   *
   * <p><b>Always an object, never null — the opposite of the generator's.</b> That endpoint reads
   * an absent field as "leave it alone", which is right for every other setting on it and wrong
   * here: switching the last block off has to <i>clear</i> the chain, and an omitted field would
   * leave the analyzer filtering by something that is no longer on screen. A pair of absent chains
   * is what says "nothing".</p>
   */
  function analysisRequest(): { left?: FilterChainRequest; right?: FilterChainRequest } {
    return {
      left: toChainRequest(chains.value.analysisLeft, bypassAll.value.analysisLeft),
      right: toChainRequest(chains.value.analysisRight, bypassAll.value.analysisRight),
    }
  }

  /**
   * Puts a measurement's stored generator chains back into the editor.
   *
   * <p><b>Only the generator pair</b>: the analysis chains are not applied yet and so are not
   * stored, and clearing them here would throw away what a reader had composed while looking at a
   * measurement that has nothing to say about them.</p>
   */
  function applyStoredGenerator(stored: StoredGeneratorFilter | null | undefined) {
    const left = fromStoredChain(stored?.left, () => nextId++)
    const right = fromStoredChain(stored?.right, () => nextId++)
    restoringGenerator.value = true
    chains.value = { ...chains.value, generatorLeft: left.blocks, generatorRight: right.blocks }
    bypassAll.value = { ...bypassAll.value, generatorLeft: left.bypassed, generatorRight: right.bypassed }
    void Promise.resolve().then(() => {
      restoringGenerator.value = false
    })
  }

  /**
   * The analysis pair, on the same terms — and with the same flag, because the two restores happen
   * in one breath and a watcher that fired between them would push half a chain.
   */
  function applyStoredAnalysis(stored: StoredGeneratorFilter | null | undefined) {
    const left = fromStoredChain(stored?.left, () => nextId++)
    const right = fromStoredChain(stored?.right, () => nextId++)
    restoringGenerator.value = true
    chains.value = { ...chains.value, analysisLeft: left.blocks, analysisRight: right.blocks }
    bypassAll.value = { ...bypassAll.value, analysisLeft: left.bypassed, analysisRight: right.bypassed }
    void Promise.resolve().then(() => {
      restoringGenerator.value = false
    })
  }

  return {
    chains,
    bypassAll,
    add,
    remove,
    update,
    toggle,
    toggleAll,
    reset,
    generatorRequest,
    analysisRequest,
    applyStoredGenerator,
    applyStoredAnalysis,
    restoringGenerator,
  }
}
