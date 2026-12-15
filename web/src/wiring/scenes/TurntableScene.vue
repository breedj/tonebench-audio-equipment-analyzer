<script setup lang="ts">
/**
 * Wow and flutter from a turntable, through a phono stage. Drawn once, for the manual's wiring
 * page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: "Through a phono stage: the analyzer cannot take a cartridge's millivolts and its RIAA curve directly.",
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="420"
    alt="The turntable's cartridge into a phono stage; the phono stage's left output to Input L plus and its right output to Input R plus."
    :caption="caption"
  >
    <template #default="{ cable, path }">
      <!-- The turntable: platter, spindle, tonearm -->
      <circle cx="120" cy="300" r="52" class="w-block" />
      <circle cx="120" cy="300" r="4" class="w-node" />
      <path class="w-thin" :d="path([[195, 245], [185, 315], [150, 330]])" />
      <circle cx="195" cy="245" r="5" class="w-block" />
      <text x="120" y="378" text-anchor="middle" class="w-label">Turntable</text>
      <text x="120" y="394" text-anchor="middle" class="w-note">test record, 3150 Hz</text>

      <!-- The tonearm lead to the phono stage -->
      <path class="w-thin" :d="path([[195, 245], [230, 245], [230, 300], [250, 300]])" />

      <rect x="250" y="270" width="130" height="60" rx="4" class="w-block-fill" />
      <text x="315" y="298" text-anchor="middle" class="w-label">Phono stage</text>
      <text x="315" y="314" text-anchor="middle" class="w-note">or the amplifier's tape out</text>

      <path class="w-cable w-measure" :d="cable('in-l+', 0, [380, 285], { arrive: 'side' })" />
      <path class="w-cable w-measure" :d="cable('in-r+', 0, [380, 318], { arrive: 'side' })" />
      <text x="398" y="278" class="w-note">L</text>
      <text x="398" y="340" class="w-note">R</text>
    </template>
  </WiringDiagram>
</template>
