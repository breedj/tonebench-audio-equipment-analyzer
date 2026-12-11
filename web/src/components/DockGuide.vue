<script setup lang="ts">
/**
 * The dock guide (layout/dock.ts): while a panel is being dragged, a small floating diagram of the
 * chart column — the zone above the chart, the chart, the zone under it, the drawer's tabs, the zone
 * under those — with a target for each place the panel can go. Visual Studio's docking compass,
 * reduced to one column.
 *
 * <p><b>Why a guide rather than targets in the column itself:</b> targets in the flow appear when
 * the drag starts, and appearing moves everything under them — measured 2026-12-11, a 44 px target
 * plus its gap shifted the column by 56 px (and scroll anchoring moved it again), so a target was
 * never where the pointer had been aimed. A fixed overlay moves nothing, and is in view however the
 * column is scrolled, which a target above a scrolled-away chart is not.</p>
 *
 * <p>The hit test is the drag's own (`data-dock-drop`, layout/dockDrag.ts); this only draws.</p>
 */
import { computed } from 'vue'
import { ZONE_LABELS, windowAllowedFor, zoneOf, type DockZone } from '../layout/dock'
import { dockDragKey, dockHoverZone, liveDock } from '../layout/dockDrag'

/** "In its own window" is offered only to a panel that can be one (layout/dock.ts, WINDOW_TABS). */
const windowAllowed = computed(() => dockDragKey.value !== null && windowAllowedFor(dockDragKey.value))

const from = computed<DockZone | null>(() => (dockDragKey.value ? zoneOf(liveDock.value, dockDragKey.value) : null))

interface Row {
  zone: DockZone | null
  label: string
  /** A slot of the column that is not a target: drawn so the targets read as places around it. */
  solid?: boolean
  tall?: boolean
}

const rows = computed<Row[]>(() => [
  { zone: 'center-top', label: ZONE_LABELS['center-top'] },
  { zone: null, label: 'Chart', solid: true, tall: true },
  { zone: 'center-mid', label: ZONE_LABELS['center-mid'] },
  { zone: 'home', label: 'Back to the tabs' },
  { zone: 'center-bottom', label: ZONE_LABELS['center-bottom'] },
  ...(windowAllowed.value ? [{ zone: 'window' as DockZone, label: 'In its own window — or drop outside the page' }] : []),
])
</script>

<template>
  <div
    v-if="dockDragKey !== null"
    class="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center"
    aria-hidden="true"
  >
    <div class="pointer-events-auto w-[280px] rounded-2xl border border-neutral-200 p-2.5 shadow-xl dark:border-neutral-700" :style="{ backgroundColor: 'var(--surface-panel)' }">
      <p class="px-1 pb-2 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">Drop on a place to move the panel there</p>
      <div class="flex flex-col gap-1.5">
        <template v-for="row in rows" :key="row.label">
          <div
            v-if="row.solid"
            class="flex items-center justify-center rounded-lg bg-neutral-100 text-[11.5px] text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500"
            :class="row.tall ? 'h-14' : 'h-8'"
          >
            {{ row.label }}
          </div>
          <div
            v-else
            :data-dock-drop="row.zone"
            class="flex h-9 items-center justify-center rounded-lg border-2 border-dashed px-2 text-center text-[12px] font-medium leading-tight transition-colors"
            :class="
              dockHoverZone === row.zone
                ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-400/15 dark:text-blue-200'
                : from === row.zone
                  ? 'border-neutral-300 text-neutral-400 dark:border-neutral-700 dark:text-neutral-500'
                  : 'border-neutral-300 text-neutral-600 dark:border-neutral-600 dark:text-neutral-300'
            "
          >
            {{ from === row.zone ? `${row.label} (here now)` : row.label }}
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
