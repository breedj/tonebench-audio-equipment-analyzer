<script setup lang="ts">
/**
 * One icon-rail panel's place in the frame (IconRailLayout.vue): the element that is hidden, floated
 * over the chart, or stacked in the docked column — and never moved, which is the whole point. Every
 * host sits in the docked column's DOM in every state; only its classes change. See
 * layout/iconRail.ts for why a panel must not be remounted to change where it is drawn.
 *
 * <p>It is also the component that renders the panel's slot, which is what lets it
 * <code>provide</code> the panel its placement — see layout/railItemContext.ts.</p>
 *
 * <p><b>The fly-out is positioned against the frame, not against this host's parent.</b> The docked
 * column is a scroll container, and a scroll container clips its descendants — except those whose
 * containing block is outside it. The column is deliberately left <i>static</i>, so an absolutely
 * positioned fly-out's containing block is the frame, and the column's overflow neither clips it nor
 * scrolls it. Make the column `relative` and every fly-out vanishes behind its 0 px width.</p>
 */
import { computed, provide, shallowRef } from 'vue'
import { PANEL_COLUMN_WIDTH_PX, type RailItemSpec, type RailPlacement } from '../layout/iconRail'
import { RAIL_ITEM_KEY } from '../layout/railItemContext'

const props = defineProps<{
  item: RailItemSpec
  placement: RailPlacement
  /** Place in the docked stack, when pinned. */
  order: number
  /** The fly-out's left edge, measured from the frame's. */
  flyoutLeftPx: number
}>()

const emit = defineEmits<{ pin: []; close: [] }>()

const placement = computed(() => props.placement)

/** The sections that have claimed the chrome, oldest first; the first one holds it. */
const claimants = shallowRef<readonly symbol[]>([])
provide(RAIL_ITEM_KEY, {
  placement,
  claim() {
    const token = Symbol('railSection')
    claimants.value = [...claimants.value, token]
    return {
      owns: computed(() => claimants.value[0] === token),
      release: () => {
        claimants.value = claimants.value.filter((t) => t !== token)
      },
    }
  },
  togglePin: () => emit('pin'),
  close: () => emit('close'),
})

const style = computed(() => {
  if (props.placement === 'flyout') {
    return { left: `${props.flyoutLeftPx}px`, width: `${PANEL_COLUMN_WIDTH_PX}px` }
  }
  if (props.placement === 'pinned') return { order: String(props.order) }
  return {}
})
</script>

<template>
  <!-- Hidden is `display: none` rather than `v-if`, for the reason in the header. A dialog a panel
       opened is inside this element, so it is only on screen while the panel is — which is also why
       a click inside an open dialog never closes the fly-out (IconRailLayout's outside test). -->
  <div
    :data-rail-item="item.id"
    :data-rail-placement="placement"
    :class="
      placement === 'hidden'
        ? 'hidden'
        : placement === 'flyout'
          ? 'rail-flyout panel-surface absolute bottom-0 top-0 z-30 flex flex-col overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800'
          : 'shrink-0'
    "
    :style="style"
    role="region"
    :aria-label="item.title"
  >
    <div :class="placement === 'flyout' ? 'min-h-0 flex-1 overflow-y-auto' : 'contents'">
      <slot />
    </div>
    <!-- The handover's footer line. On the fly-out only: the docked column carries one of its own
         at the foot of the stack, rather than one under every pinned panel saying the same thing. -->
    <p
      v-if="placement === 'flyout'"
      class="shrink-0 border-t border-neutral-200 px-3.5 py-2 text-[11px] leading-snug text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
      :style="{ backgroundColor: 'var(--surface-ground)' }"
    >
      Floats over the graph · Esc or click outside to close · pin to keep it open
    </p>
  </div>
</template>
