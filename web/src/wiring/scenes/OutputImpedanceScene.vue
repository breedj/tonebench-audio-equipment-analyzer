<script setup lang="ts">
/**
 * Output impedance: an amplifier with two loads in turn and a looped reference. Drawn once, for
 * the manual's wiring page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: 'Load 1 first. When the run pauses, swap it for Load 2 and press Continue.',
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="430"
    alt="Output L plus drives the amplifier; its plus terminal goes to Input L plus and its minus terminal is the cable's shell; Output R plus loops to Input R plus as a reference; the load is fitted at the output terminals and swapped part way through."
    :caption="caption"
  >
    <template #default="{ cable, link, path }">
      <rect x="190" y="270" width="210" height="70" rx="4" class="w-block-fill" />
      <text x="295" y="300" text-anchor="middle" class="w-label">Power amplifier</text>
      <text x="295" y="318" text-anchor="middle" class="w-note">one channel</text>

      <!-- Output terminals -->
      <path class="w-thin" :d="path([[400, 290], [530, 290]])" />
      <path class="w-thin" :d="path([[400, 330], [530, 330]])" />

      <!-- Load 1, fitted -->
      <path class="w-thin" :d="path([[530, 290], [530, 297]])" />
      <path class="w-thin" :d="path([[530, 323], [530, 330]])" />
      <rect x="518" y="297" width="24" height="26" class="w-block" />
      <text x="530" y="352" text-anchor="middle" class="w-note">Load 1</text>

      <!-- Load 2, in its place later -->
      <path class="w-thin w-dashed" :d="path([[530, 290], [600, 290], [600, 297]])" />
      <path class="w-thin w-dashed" :d="path([[530, 330], [600, 330], [600, 323]])" />
      <rect x="588" y="297" width="24" height="26" class="w-block w-dashed" />
      <text x="600" y="352" text-anchor="middle" class="w-note">Load 2</text>

      <path class="w-cable w-drive" :d="cable('out-l+', 270, [242, 270])" />
      <path class="w-cable w-measure" :d="cable('in-l+', 290, [445, 290])" />
      <circle cx="445" cy="290" r="3.2" class="w-node" />
      <text x="452" y="284" class="w-note">+ terminal</text>

      <!-- The − terminal is the same cable's shell, i.e. the analyzer's ground. -->
      <circle cx="470" cy="330" r="3.2" class="w-node" />
      <path class="w-thin" :d="path([[470, 330], [470, 360]])" />
      <path class="w-thin" :d="path([[460, 360], [480, 360]])" />
      <path class="w-thin" :d="path([[464, 365], [476, 365]])" />
      <path class="w-thin" :d="path([[467, 370], [473, 370]])" />
      <text x="452" y="324" class="w-note">− terminal</text>
      <text x="470" y="384" text-anchor="middle" class="w-note">the cable's shell</text>

      <path class="w-cable w-reference" :d="link('out-r+', 'in-r+', 190)" />
      <text x="478" y="186" class="w-label w-reference">Reference</text>

      <text x="250" y="216" class="w-label w-drive">Drive</text>
      <text x="330" y="246" text-anchor="end" class="w-label w-measure">Measure</text>
      <text x="320" y="412" text-anchor="middle" class="w-note">
        Take the measuring cable from the terminals; fit the load on top of it.
      </text>
    </template>
  </WiringDiagram>
</template>
