<script setup lang="ts">
/**
 * A loopback: each output straight into the input of the same name. Drawn once, for the manual's
 * wiring page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: 'Single-ended loopback, both channels. The unused − inputs still need their plugs.',
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r-']"
    :height="310"
    alt="Output L plus wired to Input L plus, Output R plus to Input R plus, with shorting plugs on both minus inputs."
    :caption="caption"
  >
    <template #default="{ link }">
      <path class="w-cable w-measure" :d="link('out-r+', 'in-r+', 205)" />
      <path class="w-cable w-measure" :d="link('out-l+', 'in-l+', 252)" />
      <text x="345" y="185" text-anchor="end" class="w-label">Right</text>
      <text x="255" y="232" text-anchor="end" class="w-label">Left</text>
      <text x="320" y="292" text-anchor="middle" class="w-note">
        One BNC cable per channel. Nothing else connected.
      </text>
    </template>
  </WiringDiagram>
</template>
