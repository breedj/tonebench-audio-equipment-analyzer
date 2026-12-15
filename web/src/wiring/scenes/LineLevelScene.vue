<script setup lang="ts">
/**
 * A line-level device under test: one output drives it, one input measures it. Drawn once, for the
 * manual's wiring page and the run list's wiring prompt.
 */
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, type Bench } from '../bench'

withDefaults(defineProps<{ bench?: Bench; caption?: string }>(), {
  bench: () => QA40X_BENCH,
  caption: 'One cable out, one cable back. Everything else is plugged.',
})
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-', 'in-r+', 'in-r-']"
    :height="360"
    alt="Output L plus drives the device under test; the device's output returns to Input L plus. The remaining three inputs carry shorting plugs."
    :caption="caption"
  >
    <template #default="{ cable }">
      <rect x="200" y="280" width="290" height="60" rx="4" class="w-block-fill" />
      <text x="345" y="308" text-anchor="middle" class="w-label">Device under test</text>
      <text x="345" y="325" text-anchor="middle" class="w-note">preamp, filter, phono stage…</text>

      <path class="w-cable w-drive" :d="cable('out-l+', 280, [242, 280])" />
      <path class="w-cable w-measure" :d="cable('in-l+', 280, [445, 280])" />
      <circle cx="242" cy="280" r="3" class="w-node" />
      <circle cx="445" cy="280" r="3" class="w-node" />

      <text x="250" y="208" class="w-label w-drive">Drive</text>
      <text x="453" y="208" class="w-label w-measure">Measure</text>
    </template>
  </WiringDiagram>
</template>
