<script setup lang="ts">
/**
 * One block as a node on the patch canvas: a grip, two handles, and the block card itself.
 *
 * <p><b>The card is `FilterBlockCard`, unchanged</b> — which is what made building the chain editor
 * first free rather than a detour. A Vue Flow node body is an ordinary component, so the card that
 * was designed and tuned against the artboards became the node without an edit.</p>
 *
 * <p><b>It reads the store rather than taking the block in its node data</b>, and that is not a
 * style choice: a block carried <em>in</em> the node array would travel through Vue Flow's own
 * diff on every slider step. The canvas keeps each node object while its block stays put, so Vue
 * Flow's wrappers do not re-render for a slider at all (measured 4 → 0 a step, 2026-12-02).</p>
 *
 * <p><b>What reading the store costs</b>, measured the same day: every one of these re-renders on
 * every step of every slider, since each reads the whole patch to find its own block — 4 a step
 * with four blocks. That is cheap, because the card below it re-renders only for the block that
 * changed (its props being the same object otherwise), so the one figure being dragged is the only
 * card redrawn.</p>
 *
 * <p><b>Only the grip starts a drag</b> (the node's `dragHandle`), which is this project's own rule
 * from the measurement sidebar and the panel rail: a card full of sliders that could be dragged
 * from anywhere would move instead of being adjusted.</p>
 */
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import FilterBlockCard from './FilterBlockCard.vue'
import { allowedTargets, isTerminal, nodeWidthFor, TERMINAL, wireIsAllowed } from '../filters/graph'
import { kindSpec, type FilterPosition } from '../filters/chain'
import { useFilterChains } from '../filters/useFilterChains'

const props = defineProps<{
  /** Vue Flow's own node id — this block's editor id, as a string. */
  id: string
  data: { position: FilterPosition; sampleRateHz: number }
}>()

const { chains, wires, selectedId, update, toggle, remove, move, connect } = useFilterChains()

const blockId = computed(() => Number(props.id))
const blocks = computed(() => chains.value[props.data.position])
const index = computed(() => blocks.value.findIndex((b) => b.id === blockId.value))
const block = computed(() => blocks.value[index.value])

/** As wide as this kind's body needs — see `nodeWidthFor`, which the layout reads too. */
const width = computed(() => (block.value ? nodeWidthFor(block.value) : 0))

function select() {
  selectedId.value = selectedId.value === blockId.value ? null : blockId.value
}

/**
 * The grip from the keyboard (2026-12-02): the arrows move the card ten pixels, twice that with
 * Shift, as one Undo step however many presses — see `move`'s `fold`. Until then the grip was an
 * `aria-hidden` div, so a card could only be moved with a pointer.
 */
function onGripKey(event: KeyboardEvent): void {
  const current = block.value
  if (!current) return
  const step = event.shiftKey ? 40 : 10
  const delta: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  const by = delta[event.key]
  if (!by) return
  event.preventDefault()
  event.stopPropagation()
  move(props.data.position, blockId.value, current.x + by[0], current.y + by[1], true)
}

/**
 * Where this block's output may be wired, for the keyboard — a list rather than a drag between
 * two handles. Each entry is named by its kind and its number on the card, two blocks of one kind
 * being otherwise indistinguishable in a list. `allowedTargets` is the drag's own test, so the
 * list offers exactly the wires the gesture would accept.
 */
const wireTargets = computed(() => {
  const patch = blocks.value
  const targets = allowedTargets(patch, wires.value[props.data.position], blockId.value)
  return targets.map((to) => {
    if (isTerminal(to)) return { value: String(to), label: 'the patch output' }
    const at = patch.findIndex((b) => b.id === to)
    return { value: String(to), label: `${kindSpec(patch[at].kind).label} (block ${at + 1})` }
  })
})

/** Whether the source may feed this block — the one wire that ends here rather than starting here. */
const sourceCanFeed = computed(
  () => wireIsAllowed(blocks.value, wires.value[props.data.position], { from: TERMINAL, to: blockId.value }) === null,
)

function wireFromList(event: Event): void {
  const select = event.target as HTMLSelectElement
  const value = select.value
  select.value = ''
  if (value === '') return
  if (value === 'source') connect(props.data.position, { from: TERMINAL, to: blockId.value })
  else connect(props.data.position, { from: blockId.value, to: Number(value) })
}
</script>

<template>
  <!-- A node whose block has gone renders nothing rather than throwing: Vue Flow removes the node
       on the next tick, and one frame of a hole is better than a render error. -->
  <div v-if="block" :style="{ width: `${width}px` }">
    <Handle type="target" :position="Position.Left" title="Input — wires arriving here are summed" />
    <Handle type="source" :position="Position.Right" title="Output — drag to another block's input" />

    <!-- The grip, laid over the card's own top edge rather than in the flow, so the card is the
         card: the same arrangement the rail's panel grips use, and for the same reason. -->
    <div class="relative">
      <div
        class="patch-grip nopan absolute -top-2 left-1/2 z-10 h-4 w-12 -translate-x-1/2 cursor-grab rounded-full border border-neutral-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--kind-violet-chip-fg)] dark:border-neutral-600"
        :style="{ background: 'var(--surface-control)' }"
        role="button"
        tabindex="0"
        :aria-label="`Move ${kindSpec(block.kind).label} block ${index + 1} with the arrow keys`"
        title="Drag to move this block, or focus it and use the arrow keys"
        @keydown="onGripKey"
      >
        <svg viewBox="0 0 24 8" class="h-full w-full opacity-60" aria-hidden="true">
          <g fill="currentColor">
            <circle cx="8" cy="4" r="1" />
            <circle cx="12" cy="4" r="1" />
            <circle cx="16" cy="4" r="1" />
          </g>
        </svg>
      </div>

      <FilterBlockCard
        :block="block"
        :index="index + 1"
        :selected="selectedId === blockId"
        :sample-rate-hz="props.data.sampleRateHz"
        @select="select"
        @toggle="toggle(props.data.position, blockId)"
        @remove="remove(props.data.position, blockId)"
        @update="update(props.data.position, blockId, $event)"
      />

      <!-- The keyboard's wire (2026-12-02). Visually hidden until it has focus, and then laid
           under the card rather than in its flow: the card's height is what the layout and the
           terminals' derived places are measured against, so a control that took room would move
           every node on the canvas. `nodrag nopan` so a click on it is a click, not a drag. -->
      <select
        class="nodrag nopan tb-input sr-only absolute left-0 top-full z-20 mt-1 w-full text-[11px] focus:not-sr-only"
        :value="''"
        :aria-label="`Wire ${kindSpec(block.kind).label} block ${index + 1}`"
        @change="wireFromList"
      >
        <option value="">Wire this block…</option>
        <option v-if="sourceCanFeed" value="source">Feed it from the source</option>
        <option v-for="target in wireTargets" :key="target.value" :value="target.value">
          Its output to {{ target.label }}
        </option>
      </select>
    </div>
  </div>
</template>
