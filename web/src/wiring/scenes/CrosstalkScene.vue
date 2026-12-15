<script setup lang="ts">
/**
 * Crosstalk: one channel driven, both outputs loaded and measured. Drawn once, for the manual's
 * wiring page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: 'Left as aggressor. Straight through: OUT L with IN L, OUT R with IN R.',
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="430"
    alt="Output L plus drives the amplifier's left input; the left output returns to Input L plus and the right output to Input R plus. The right input is shorted to ground and both outputs are loaded."
    :caption="caption"
  >
    <template #default="{ cable, path }">
      <rect x="270" y="250" width="160" height="80" rx="4" class="w-block-fill" />
      <path class="w-thin" :d="path([[270, 290], [430, 290]])" />
      <text x="350" y="276" text-anchor="middle" class="w-label">Left — aggressor</text>
      <text x="350" y="316" text-anchor="middle" class="w-label">Right — victim</text>

      <!-- Drive into the aggressor's input -->
      <path class="w-cable w-drive" :d="cable('out-l+', 270, [270, 270], { arrive: 'side' })" />
      <text x="250" y="212" class="w-label w-drive">Drive</text>

      <!-- The victim's input, shorted -->
      <path class="w-thin" :d="path([[270, 310], [230, 310], [230, 350]])" />
      <path class="w-thin" :d="path([[220, 350], [240, 350]])" />
      <path class="w-thin" :d="path([[224, 355], [236, 355]])" />
      <path class="w-thin" :d="path([[227, 360], [233, 360]])" />
      <text x="200" y="378" class="w-note">victim's input shorted</text>

      <!-- Both outputs, both loaded -->
      <path class="w-thin" :d="path([[430, 270], [610, 270], [610, 300]])" />
      <rect x="598" y="300" width="24" height="26" class="w-block" />
      <path class="w-thin" :d="path([[610, 326], [610, 392]])" />
      <path class="w-thin" :d="path([[430, 310], [560, 310], [560, 340]])" />
      <rect x="548" y="340" width="24" height="26" class="w-block" />
      <path class="w-thin" :d="path([[560, 366], [560, 392]])" />
      <text x="592" y="317" text-anchor="end" class="w-note">8 Ω</text>
      <text x="542" y="357" text-anchor="end" class="w-note">8 Ω</text>
      <path class="w-thin" :d="path([[560, 392], [610, 392]])" />
      <path class="w-thin" :d="path([[585, 392], [585, 399]])" />
      <path class="w-thin" :d="path([[575, 399], [595, 399]])" />
      <path class="w-thin" :d="path([[579, 404], [591, 404]])" />

      <!-- Both outputs measured -->
      <path class="w-cable w-measure" :d="cable('in-l+', 270, [445, 270])" />
      <path class="w-cable w-measure" :d="cable('in-r+', 310, [530, 310], { exitDx: -25 })" />
      <circle cx="445" cy="270" r="3.2" class="w-node" />
      <circle cx="530" cy="310" r="3.2" class="w-node" />

      <text x="320" y="418" text-anchor="middle" class="w-note">
        Load both outputs at the rated impedance — 8 Ω here.
      </text>
    </template>
  </WiringDiagram>
</template>
