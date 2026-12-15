<script setup lang="ts">
/**
 * The impedance fixture: a reference resistor in series, one input either side of it. Drawn once,
 * for the manual's wiring page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: 'The reference resistor in series, one input either side of it, the DUT to ground.',
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="430"
    alt="Output L plus drives a series reference resistor; Input L plus taps the generator side of it and Input R plus the junction with the device under test, which returns to ground."
    :caption="caption"
  >
    <template #default="{ cable, path }">
      <!-- Reference resistor and the two nodes either side of it -->
      <path class="w-cable w-drive" :d="cable('out-l+', 250, [300, 250])" />
      <rect x="300" y="240" width="80" height="20" class="w-block" />
      <text x="340" y="232" text-anchor="middle" class="w-note">R (reference)</text>
      <path class="w-thin" :d="path([[380, 250], [400, 250]])" />

      <path class="w-cable w-measure" :d="cable('in-l+', 195, [280, 250])" />
      <path class="w-cable w-measure" :d="cable('in-r+', 215, [400, 250])" />
      <circle cx="280" cy="250" r="3.2" class="w-node" />
      <circle cx="400" cy="250" r="3.2" class="w-node" />
      <text x="276" y="190" text-anchor="end" class="w-label w-measure">Left in — V_ref</text>
      <text x="406" y="210" class="w-label w-measure">Right in — V_dut</text>

      <!-- DUT from the junction to ground -->
      <path class="w-thin" :d="path([[400, 250], [400, 292]])" />
      <rect x="380" y="292" width="40" height="56" class="w-block" />
      <text x="428" y="324" class="w-label">DUT</text>
      <path class="w-thin" :d="path([[400, 348], [400, 382]])" />

      <!-- Ground rail back to the shells -->
      <path class="w-thin" :d="path([[400, 382], [250, 382]])" />
      <path class="w-thin" :d="path([[250, 382], [250, 390]])" />
      <path class="w-thin" :d="path([[240, 390], [260, 390]])" />
      <path class="w-thin" :d="path([[244, 395], [256, 395]])" />
      <path class="w-thin" :d="path([[247, 400], [253, 400]])" />
      <text x="268" y="398" class="w-note">the BNC shells</text>

      <text x="238" y="222" text-anchor="end" class="w-label w-drive">Drive</text>
    </template>
  </WiringDiagram>
</template>
