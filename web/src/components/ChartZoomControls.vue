<script setup lang="ts">
import ToolbarIcon from './ToolbarIcon.vue'

/**
 * The three things a zoomed chart offers: step back one zoom, make the zoom the axis window, and
 * drop back to the display panel's own window.
 *
 * <p>One component because six charts carried the same Reset zoom button with the same classes and
 * three different spellings of its title, and because the two added on 2026-10-18 would otherwise
 * have been copied six times each. Each chart keeps its own notion of "zoomed" and its own history
 * — there are two of the former, for the reason `useZoomBounds` documents — and passes them in.</p>
 */
defineProps<{
  /** Whether the axes show anything other than the window the display panel asks for. */
  zoomed: boolean
  /** Whether there is a previous zoom to step back to (`useZoomHistory`). */
  canGoBack: boolean
  /** What this chart's Reset goes back to, in its own words — "the full frequency span", "the time and level window set in the display panel". */
  resetTitle: string
  /** What Set axis writes into, in its own words. Left out where the chart has no panel boxes to write. */
  applyTitle?: string
  /**
   * Icon-only buttons, for a header that is a strip rather than a line of text.
   *
   * <p>The FFT screen's header carries the run's state, every readout and these actions on one
   * 46 px row (Joost's "A · one strip" mockup, 2026-11-28), where three labelled buttons are most
   * of the width the readouts need. The word each one loses is on its own `title` and its
   * `aria-label`, so nothing is lost to a reader who hovers or to a screen reader — only to one
   * who is scanning, which is the trade the strip is.</p>
   */
  icons?: boolean
}>()

defineEmits<{ back: []; apply: []; reset: [] }>()
</script>

<template>
  <!-- One group, pushed to the right end by `ml-auto`, and both halves of that are the fix for
       what `contents` did (reported 2026-10-18 from the IMD sweep, and true of every chart whose
       header is a plain `justify-between` row). Laid out as `contents` the three buttons became
       three flex children of that row, so it spread them evenly across the header — Back in the
       middle, Set axis two thirds along — instead of keeping them together. The FFT screen was the
       exception only because its header has a `flex-1` readout that absorbs the free space, which
       is exactly the arrangement this makes unnecessary. -->
  <span v-if="zoomed && icons" class="flex shrink-0 items-center gap-1">
    <button
      v-if="canGoBack"
      type="button"
      class="flex h-7 w-7 shrink-0 items-center justify-center rounded border btn-action"
      title="Back to the previous zoom."
      aria-label="Back to the previous zoom"
      @click="$emit('back')"
    >
      <ToolbarIcon name="zoom-back" />
    </button>
    <button
      v-if="applyTitle"
      type="button"
      class="flex h-7 w-7 shrink-0 items-center justify-center rounded border btn-action"
      :title="applyTitle"
      aria-label="Set axis"
      @click="$emit('apply')"
    >
      <ToolbarIcon name="set-axis" />
    </button>
    <button
      type="button"
      class="flex h-7 w-7 shrink-0 items-center justify-center rounded border btn-action"
      :title="resetTitle"
      aria-label="Reset zoom"
      @click="$emit('reset')"
    >
      <ToolbarIcon name="reset-zoom" />
    </button>
  </span>
  <span v-else-if="zoomed" class="ml-auto flex shrink-0 items-center gap-2">
    <button
      v-if="canGoBack"
      type="button"
      class="inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 btn-action"
      title="Back to the previous zoom."
      @click="$emit('back')"
    >
      <ToolbarIcon name="zoom-back" />
      Back
    </button>
    <button
      v-if="applyTitle"
      type="button"
      class="inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 btn-action"
      :title="applyTitle"
      @click="$emit('apply')"
    >
      <ToolbarIcon name="set-axis" />
      Set axis
    </button>
    <button
      type="button"
      class="inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 btn-action"
      :title="resetTitle"
      @click="$emit('reset')"
    >
      <ToolbarIcon name="reset-zoom" />
      Reset zoom
    </button>
  </span>
</template>
