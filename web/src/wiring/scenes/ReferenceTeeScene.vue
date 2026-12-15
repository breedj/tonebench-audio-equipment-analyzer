<script setup lang="ts">
/**
 * A device under test with the right input as the reference, taken by a T-piece at its input.
 * Drawn once, for the manual's wiring page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: "Left out to right in. The T-piece belongs at the DUT's input, not at the panel.",
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="390"
    alt="Output L plus goes through a T-piece at the device's input: one leg on to the device, one leg across to Input R plus as the reference. The device's output returns to Input L plus. Shorting plugs on both minus inputs, and Output R left empty."
    :caption="caption"
  >
    <template #default="{ cable }">
      <rect x="200" y="285" width="290" height="60" rx="4" class="w-block-fill" />
      <text x="345" y="313" text-anchor="middle" class="w-label">Device under test</text>
      <text x="345" y="330" text-anchor="middle" class="w-note">preamp, filter, power amp…</text>

      <path class="w-cable w-drive" :d="cable('out-l+', 285, [242, 285])" />
      <path class="w-cable w-measure" :d="cable('in-l+', 285, [445, 285])" />
      <path class="w-cable w-reference" :d="cable('in-r+', 258, [242, 258])" />
      <circle cx="242" cy="258" r="3.8" class="w-node" />
      <circle cx="242" cy="285" r="3" class="w-node" />
      <circle cx="445" cy="285" r="3" class="w-node" />

      <text x="250" y="208" class="w-label w-drive">Drive</text>
      <text x="453" y="208" class="w-label w-measure">Measure</text>
      <text x="258" y="250" class="w-label w-reference">Reference — the T-piece</text>
      <text x="345" y="376" text-anchor="middle" class="w-note">
        One node: the left output, the DUT's input and the right input are the same point.
      </text>
    </template>
  </WiringDiagram>
</template>
