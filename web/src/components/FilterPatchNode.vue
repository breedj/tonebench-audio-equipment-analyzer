<script setup lang="ts">
/**
 * One block as a node on the patch canvas: a grip, two handles, and the block card itself.
 *
 * <p><b>The card is `FilterBlockCard`, unchanged</b> — which is what made building the chain editor
 * first free rather than a detour. A Vue Flow node body is an ordinary component, so the card that
 * was designed and tuned against the artboards became the node without an edit.</p>
 *
 * <p><b>It reads the store rather than taking the block in its node data</b>, and that is not a
 * style choice: the canvas rebuilds its node array whenever anything in the patch changes, so a
 * block carried <em>in</em> that array would travel through Vue Flow's own diff on every slider
 * step. Here the array changes only when a node is added, removed or moved, and a figure being
 * dragged is a re-render of this component and nothing else.</p>
 *
 * <p><b>Only the grip starts a drag</b> (the node's `dragHandle`), which is this project's own rule
 * from the measurement sidebar and the panel rail: a card full of sliders that could be dragged
 * from anywhere would move instead of being adjusted.</p>
 */
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import FilterBlockCard from './FilterBlockCard.vue'
import { nodeWidthFor } from '../filters/graph'
import type { FilterPosition } from '../filters/chain'
import { useFilterChains } from '../filters/useFilterChains'

const props = defineProps<{
  /** Vue Flow's own node id — this block's editor id, as a string. */
  id: string
  data: { position: FilterPosition; sampleRateHz: number }
}>()

const { chains, selectedId, update, toggle, remove } = useFilterChains()

const blockId = computed(() => Number(props.id))
const blocks = computed(() => chains.value[props.data.position])
const index = computed(() => blocks.value.findIndex((b) => b.id === blockId.value))
const block = computed(() => blocks.value[index.value])

/** As wide as this kind's body needs — see `nodeWidthFor`, which the layout reads too. */
const width = computed(() => (block.value ? nodeWidthFor(block.value) : 0))

function select() {
  selectedId.value = selectedId.value === blockId.value ? null : blockId.value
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
        class="patch-grip absolute -top-2 left-1/2 z-10 h-4 w-12 -translate-x-1/2 cursor-grab rounded-full border"
        :class="
          block.bypassed
            ? 'border-neutral-300 dark:border-neutral-600'
            : 'border-neutral-300 dark:border-neutral-600'
        "
        :style="{ background: 'var(--surface-control)' }"
        title="Drag to move this block"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 8" class="h-full w-full opacity-60">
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
    </div>
  </div>
</template>
