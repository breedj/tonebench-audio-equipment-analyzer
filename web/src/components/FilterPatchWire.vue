<script setup lang="ts">
/**
 * A wire, with the <b>+</b> that drops a block into the middle of it.
 *
 * <p><b>A custom edge rather than a layer of buttons over the canvas</b>, which is what makes the
 * arithmetic somebody else's: Vue Flow hands an edge its two ends in graph coordinates and
 * `getBezierPath` gives back the path <i>and</i> the point half way along it, while
 * `EdgeLabelRenderer` teleports the button into the viewport layer so it pans and zooms with the
 * patch. Positioning it by hand would mean a second copy of the pan/zoom transform, which is the
 * one thing that can drift from the canvas it is drawn on.</p>
 *
 * <p><b>It does not scale with the zoom</b> (`zoom-independent` is Vue Flow's own counter-scale):
 * a target that shrinks as the patch is zoomed out is hardest to hit exactly when the patch is
 * large enough to need inserting into.</p>
 */
import { computed } from 'vue'
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@vue-flow/core'
import { patchWireOf } from '../filters/graph'
import { useFilterChains } from '../filters/useFilterChains'

const props = defineProps<EdgeProps>()

const { insertAt, armInsert } = useFilterChains()

const geometry = computed(() => {
  const [path, labelX, labelY] = getBezierPath({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
  })
  return { path, labelX, labelY }
})

/**
 * Which wire this is, read from the two node ids rather than from the edge's `data`.
 *
 * <p>See `patchWireOf`: these are the same props the path is drawn from, so the button and the
 * wire it sits on cannot come apart.</p>
 */
const wire = computed(() => patchWireOf(props.source, props.target))

const armed = computed(() => {
  const current = insertAt.value
  return !!current && current.from === wire.value.from && current.to === wire.value.to
})

/**
 * Arm this wire, and nothing more.
 *
 * <p>Where the block lands is <b>not</b> sent from here: `insertionPlace` works it out from the
 * patch when the kind is picked. This button knows only pixels, and pixels are what got that
 * wrong — `sourceX` is the handle rather than the node's own edge, which put the new card on
 * top of the one it was inserted after.</p>
 */
function arm(): void {
  armInsert(wire.value)
}
</script>

<template>
  <!-- No class of our own: Vue Flow puts the edge’s own `class` on the group element around
       this, which is where `.patch-wire-dry .vue-flow__edge-path` is written against. -->
  <BaseEdge :id="props.id" :path="geometry.path" />

  <EdgeLabelRenderer>
    <button
      type="button"
      class="patch-insert nodrag nopan"
      :class="armed ? 'patch-insert-armed' : ''"
      :style="{
        transform: `translate(-50%, -50%) translate(${geometry.labelX}px, ${geometry.labelY}px)`,
      }"
      :data-wire="`${wire.from}:${wire.to}`"
      :aria-pressed="armed"
      :title="
        armed
          ? 'Armed: the next kind you pick from the palette goes here. Press again to cancel.'
          : 'Insert a block into this wire — then pick a kind from the palette'
      "
      aria-label="Insert a block here"
      @click.stop="arm"
    >
      <svg viewBox="0 0 24 24" class="h-[11px] w-[11px]" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </button>
  </EdgeLabelRenderer>
</template>
