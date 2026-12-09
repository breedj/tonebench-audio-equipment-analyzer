<script setup lang="ts">
/**
 * The 64 px column of buttons on the left of the narrow-design frame: SETUP (what the next run does —
 * the old settings rail) above a divider, VIEW (how the result is drawn — the old display rail)
 * below it. Each button is a tinted 30 px tile over a 10.5 px label, in the panel's own accent, so a
 * panel is recognised by colour before its name is read (HANDOVER.md §2.2).
 *
 * <p>The tile's colours are the kind-chip variables every panel header already uses, so a rail
 * button and the header of the panel it opens are one hue in both themes with no second palette to
 * keep in step. The active state is that chip background over the whole button with a 3 px inset bar
 * in the accent, and the tile turned to the panel surface — the handover's "white icon tile".</p>
 */
import { computed } from 'vue'
import { PANEL_GLYPHS } from '../panels/panelIcons'
import {
  placementOf,
  railItemsInOrder,
  railShortcutAria,
  railShortcutLabel,
  type RailItemSpec,
  type RailShortcutModifier,
  type RailState,
} from '../layout/iconRail'

const props = defineProps<{ items: readonly RailItemSpec[]; state: RailState; modifier: RailShortcutModifier }>()
const emit = defineEmits<{ press: [id: string] }>()

const ordered = computed(() => railItemsInOrder(props.items))
const groups = computed(() =>
  (['setup', 'view'] as const)
    .map((group) => ({ group, items: ordered.value.filter((item) => item.group === group) }))
    .filter((entry) => entry.items.length > 0),
)

/** The 1-based shortcut digit, or null past the ninth button. */
function shortcutOf(id: string): number | null {
  const index = ordered.value.findIndex((item) => item.id === id)
  return index >= 0 && index < 9 ? index + 1 : null
}

function tooltip(item: RailItemSpec): string {
  const placement = placementOf(props.state, item.id)
  const digit = shortcutOf(item.id)
  const key = digit === null ? '' : ` (${railShortcutLabel(props.modifier)}+${digit})`
  if (placement === 'pinned') return `${item.title}${key} — pinned beside the chart`
  return `${item.title}${key}`
}

const lastShortcut = computed(() => Math.min(9, ordered.value.length))
</script>

<template>
  <nav
    class="panel-surface flex w-16 shrink-0 flex-col items-center gap-0.5 overflow-y-auto overflow-x-hidden rounded-xl border border-neutral-200 px-0.5 py-2 dark:border-neutral-800"
    aria-label="Measurement panels"
  >
    <template v-for="(entry, groupIndex) in groups" :key="entry.group">
      <span
        v-if="groupIndex > 0"
        class="my-1.5 h-px w-9 shrink-0 bg-neutral-200 dark:bg-neutral-800"
        aria-hidden="true"
      ></span>
      <span class="mb-0.5 mt-0.5 shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
        {{ entry.group === 'setup' ? 'Setup' : 'View' }}
      </span>
      <button
        v-for="item in entry.items"
        :key="item.id"
        type="button"
        class="flex w-14 shrink-0 flex-col items-center gap-1 rounded-lg px-0.5 pb-1.5 pt-1.5 text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
        :class="placementOf(state, item.id) !== 'hidden' ? 'font-semibold' : ''"
        :style="
          placementOf(state, item.id) !== 'hidden'
            ? {
                backgroundColor: `var(--kind-${item.tone}-chip-bg)`,
                boxShadow: `inset 3px 0 0 0 var(--kind-${item.tone}-chip-fg)`,
                color: `var(--kind-${item.tone}-chip-fg)`,
              }
            : undefined
        "
        :title="tooltip(item)"
        :aria-label="item.title"
        :aria-expanded="placementOf(state, item.id) !== 'hidden'"
        :aria-keyshortcuts="shortcutOf(item.id) === null ? undefined : railShortcutAria(modifier, shortcutOf(item.id)!)"
        :data-rail-button="item.id"
        @click="emit('press', item.id)"
      >
        <span
          class="flex h-[30px] w-[30px] items-center justify-center rounded-lg"
          :style="{
            backgroundColor: placementOf(state, item.id) !== 'hidden' ? 'var(--surface-panel)' : `var(--kind-${item.tone}-chip-bg)`,
            color: `var(--kind-${item.tone}-chip-fg)`,
          }"
          aria-hidden="true"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path v-for="(d, i) in PANEL_GLYPHS[item.icon].paths" :key="i" :d="d" />
            <circle v-for="(c, i) in PANEL_GLYPHS[item.icon].circles ?? []" :key="`c${i}`" :cx="c.cx" :cy="c.cy" :r="c.r" />
          </svg>
        </span>
        <span class="max-w-full truncate text-[10.5px] leading-tight">{{ item.label }}</span>
      </button>
    </template>
    <span class="mt-auto shrink-0 pt-2 text-[10px] text-neutral-400 dark:text-neutral-500" aria-hidden="true">
      {{ railShortcutLabel(modifier) }} 1–{{ lastShortcut }}
    </span>
  </nav>
</template>
