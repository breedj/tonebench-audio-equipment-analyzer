<script setup lang="ts">
import { computed } from 'vue'
import { LINE_DASHES, dashArrayAttr, type LineDash, type LineStyleOverride } from '../charts/lineStyles'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * A line's swatch on a chart's legend, and the colour and style picker it opens — the
 * per-measurement half of charts/lineStyles.ts.
 *
 * <p>The swatch is a button of its own beside the legend chip's label rather than inside it: the
 * chip is already a switch (show or hide the line), and a button cannot sit inside another. So the
 * line is shown or hidden by its name and restyled by its sample, the same thing a reader points at
 * when saying "that orange one".</p>
 *
 * <p>Stateless: it shows what it is given and emits what was picked, the store deciding what that
 * means. A change is applied at once, there being nothing to confirm — Reset puts the line back on
 * the bench's colour, and the measurement's own Save is what keeps it.</p>
 */
const props = defineProps<{
  /** What the line is, for the popover's heading and the button's label: "Left input". */
  label: string
  /** The colour the line is drawn in now. */
  color: string
  /** The pattern it is drawn with now, undefined for solid. */
  dash: number[] | undefined
  /** The named style that pattern is, for the select. */
  dashName: LineDash
  /** Whether this measurement has its own style for the line, which is what Reset takes away. */
  overridden: boolean
  /** A line whose dash is decided by something else — it is offered a colour only. */
  colourOnly?: boolean
  /**
   * A line whose colour is decided by something else — a stored sweep, drawn in each quantity's
   * own hue — so it is offered a style only, and its sample is drawn in the text colour.
   */
  styleOnly?: boolean
}>()

/** What the button changes, said as the line's own popover offers it. */
const what = computed(() => (props.styleOnly ? 'Line style' : props.colourOnly ? 'Colour' : 'Colour and line style'))

const emit = defineEmits<{ change: [override: LineStyleOverride]; reset: [] }>()

const dashAttr = computed(() => dashArrayAttr(props.dash))

function onColor(event: Event) {
  emit('change', { color: (event.target as HTMLInputElement).value })
}
function onDash(event: Event) {
  emit('change', { dash: (event.target as HTMLSelectElement).value as LineDash })
}
</script>

<template>
  <ToolbarPopover :label="`Line style: ${label}`" :width="220" align="left">
    <template #button="{ toggle, open }">
      <button
        type="button"
        class="flex h-[22px] w-[26px] shrink-0 items-center justify-center rounded hover:bg-neutral-100 dark:hover:bg-neutral-800"
        :class="open ? 'bg-neutral-100 dark:bg-neutral-800' : ''"
        :aria-label="`${what} of ${label}`"
        :title="`${label}: change its ${what.toLowerCase()} on this measurement.`"
        :aria-expanded="open"
        @click.stop="toggle"
      >
        <svg width="18" height="6" viewBox="0 0 18 6" aria-hidden="true" class="overflow-visible">
          <line x1="1" y1="3" x2="17" y2="3" :stroke="color" stroke-width="2.5" stroke-linecap="butt" :stroke-dasharray="dashAttr" />
        </svg>
      </button>
    </template>
    <div class="flex flex-col gap-2.5 p-3 text-[12px]" data-line-style-picker>
      <div class="font-semibold text-neutral-800 dark:text-neutral-100">{{ label }}</div>
      <label v-if="!styleOnly" class="flex items-center justify-between gap-2">
        Colour
        <input
          type="color"
          :value="color"
          class="h-7 w-14 cursor-pointer rounded border border-neutral-300 p-0.5 dark:border-neutral-600"
          @change="onColor"
        />
      </label>
      <label v-if="!colourOnly" class="flex items-center justify-between gap-2">
        Line
        <select :value="dashName" class="w-28 rounded border border-neutral-300 px-1.5 py-0.5 dark:border-neutral-700" @change="onDash">
          <option v-for="d in LINE_DASHES" :key="d.id" :value="d.id">{{ d.label }}</option>
        </select>
      </label>
      <div class="flex items-center justify-between gap-2 border-t border-neutral-100 pt-2 dark:border-neutral-800">
        <span class="text-[11px] text-neutral-500 dark:text-neutral-400">
          {{ overridden ? 'Set on this measurement.' : 'The bench default.' }}
        </span>
        <button
          type="button"
          class="rounded border border-neutral-300 px-2 py-0.5 text-[11.5px] disabled:opacity-40 dark:border-neutral-700"
          :disabled="!overridden"
          title="Back to the colour and style set in Configuration ▸ Chart lines."
          @click="emit('reset')"
        >
          Reset
        </button>
      </div>
    </div>
  </ToolbarPopover>
</template>
