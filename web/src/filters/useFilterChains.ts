import { ref } from 'vue'
import { defaultBlock, FILTER_POSITIONS, type FilterBlockState, type FilterKind, type FilterPosition } from './chain'

/**
 * The chains being edited, one per position.
 *
 * <p><b>A module singleton rather than a per-measurement setting, deliberately, and only for this
 * phase.</b> Nothing here reaches the device yet: the editor's whole purpose at this point is to
 * settle the gesture — whether a log slider beside a live curve is the right way to tune a filter —
 * and a chain that was stored per measurement would have to be migrated the moment the UI review
 * changes what a block carries. So it lives for the session, the dialog says so on screen, and the
 * storage decision (`params_json`, per kind, per screen) is taken with phase 2, when there is
 * something applied for it to be a record <em>of</em>.</p>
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

  return { chains, bypassAll, add, remove, update, toggle, toggleAll, reset }
}
