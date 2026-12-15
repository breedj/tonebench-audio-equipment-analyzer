<script setup lang="ts">
/**
 * CMRR, the common-mode pass: hot and cold tied together and driven together. Drawn once, for the
 * manual's wiring page and the run list's wiring prompt.
 */
import { computed } from 'vue'
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, hasConnector, type Bench } from '../bench'

const props = withDefaults(
  defineProps<{
    bench?: Bench
    caption?: string
    /** Whether the differential pass drove cold from OUT−; see CmrrDifferentialScene. */
    balanced?: boolean
  }>(),
  {
    bench: () => QA40X_BENCH,
    caption: 'Hot and cold tied together and driven from OUT+ alone.',
    balanced: true,
  },
)

const droveCold = computed(() => props.balanced && hasConnector(props.bench, 'out-l-'))
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-']"
    :height="400"
    alt="Output L plus to a junction feeding both the DUT's hot and cold inputs; Output L minus unconnected; the DUT's output to Input L plus."
    :caption="caption"
  >
    <template #default="{ cable, path }">
      <rect x="220" y="250" width="200" height="80" rx="4" class="w-block-fill" />
      <text x="320" y="296" text-anchor="middle" class="w-label">DUT</text>
      <text x="320" y="312" text-anchor="middle" class="w-note">balanced input</text>
      <text x="252" y="244" text-anchor="end" class="w-note">hot</text>
      <text x="308" y="244" class="w-note">cold</text>

      <path class="w-cable w-drive" :d="cable('out-l+', 216, [280, 216])" />
      <circle cx="280" cy="216" r="3.2" class="w-node" />
      <path class="w-thin" :d="path([[280, 216], [260, 216], [260, 250]])" />
      <path class="w-thin" :d="path([[280, 216], [300, 216], [300, 250]])" />
      <text x="306" y="208" class="w-label w-drive">Both legs</text>

      <path class="w-cable w-measure" :d="cable('in-l+', 0, [420, 290], { arrive: 'side' })" />
      <text x="430" y="282" class="w-note">output</text>

      <text x="320" y="375" text-anchor="middle" class="w-note">
        {{
          droveCold
            ? 'OUT L− unplugged. The shield and ground stay as they were.'
            : 'Cold lifted off ground and tied to hot. The shield stays as it was.'
        }}
      </text>
    </template>
  </WiringDiagram>
</template>
