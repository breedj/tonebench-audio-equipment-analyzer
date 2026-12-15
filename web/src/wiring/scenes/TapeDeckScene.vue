<script setup lang="ts">
/**
 * Wow and flutter from a tape deck. Drawn once, for the manual's wiring page and the run list's
 * wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: 'The line outputs to the inputs; the drive cable only for a three-head deck that records the tone itself.',
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="420"
    alt="Output L plus to the tape deck's line input, for a deck that records the tone itself; the deck's left line output to Input L plus and its right line output to Input R plus."
    :caption="caption"
  >
    <template #default="{ cable }">
      <rect x="250" y="260" width="140" height="80" rx="4" class="w-block-fill" />
      <circle cx="290" cy="290" r="14" class="w-block" />
      <circle cx="350" cy="290" r="14" class="w-block" />
      <text x="320" y="328" text-anchor="middle" class="w-label">Tape deck</text>

      <!-- The drive, for a three-head deck: OUT L+ to the line input -->
      <path class="w-cable w-drive" :d="cable('out-l+', 215, [270, 260])" />
      <text x="190" y="207" class="w-label w-drive">Line in</text>
      <text x="190" y="223" class="w-note">three-head deck only</text>

      <path class="w-cable w-measure" :d="cable('in-l+', 0, [390, 285], { arrive: 'side' })" />
      <path class="w-cable w-measure" :d="cable('in-r+', 0, [390, 318], { arrive: 'side' })" />
      <text x="404" y="278" class="w-note">L</text>
      <text x="404" y="340" class="w-note">R</text>
    </template>
  </WiringDiagram>
</template>
