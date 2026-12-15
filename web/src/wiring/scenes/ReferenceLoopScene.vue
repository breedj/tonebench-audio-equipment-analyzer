<script setup lang="ts">
/**
 * A device under test with the reference looped from the right output. Drawn once, for the
 * manual's wiring page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: 'The loop: no T-piece, and it cancels slightly less. This is what the output impedance measurement uses.',
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="410"
    alt="Output L plus drives the device and its output returns to Input L plus; separately, Output R plus is looped straight to Input R plus as the reference. Shorting plugs on both minus inputs."
    :caption="caption"
  >
    <template #default="{ cable, link }">
      <rect x="200" y="305" width="290" height="60" rx="4" class="w-block-fill" />
      <text x="345" y="333" text-anchor="middle" class="w-label">Device under test</text>
      <text x="345" y="350" text-anchor="middle" class="w-note">preamp, filter, power amp…</text>

      <path class="w-cable w-reference" :d="link('out-r+', 'in-r+', 228)" />
      <path class="w-cable w-drive" :d="cable('out-l+', 305, [242, 305])" />
      <path class="w-cable w-measure" :d="cable('in-l+', 305, [445, 305])" />
      <circle cx="242" cy="305" r="3" class="w-node" />
      <circle cx="445" cy="305" r="3" class="w-node" />

      <text x="250" y="208" class="w-label w-drive">Drive</text>
      <text x="500" y="222" class="w-label w-reference">Reference</text>
      <text x="453" y="265" class="w-label w-measure">Measure</text>
      <text x="345" y="396" text-anchor="middle" class="w-note">
        The crossing at the right is not a junction — there is no dot on it.
      </text>
    </template>
  </WiringDiagram>
</template>
