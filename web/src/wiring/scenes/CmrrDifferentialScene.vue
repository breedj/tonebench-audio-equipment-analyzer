<script setup lang="ts">
/**
 * CMRR, the differential pass: the DUT driven as it is used. Drawn once, for the manual's wiring
 * page and the run list's wiring prompt.
 */
import { computed } from 'vue'
import WiringDiagram from '../WiringDiagram.vue'
import { QA40X_BENCH, hasConnector, type Bench } from '../bench'

const props = withDefaults(
  defineProps<{
    bench?: Bench
    caption?: string
    /**
     * Whether the output is balanced. An unbalanced one -- a QA40x set to Unbalanced, or any sound
     * card, which has no OUT− -- drives hot alone with cold to ground, which is also how the run
     * drives it: the level is then the voltage on OUT+.
     */
    balanced?: boolean
  }>(),
  {
    bench: () => QA40X_BENCH,
    caption: 'The DUT driven as it is used: hot from OUT+, cold from OUT−.',
    balanced: true,
  },
)

const drivesCold = computed(() => props.balanced && hasConnector(props.bench, 'out-l-'))
</script>

<template>
  <WiringDiagram
    :bench="bench"
    :terminate="['in-l-']"
    :height="400"
    alt="Output L plus to the DUT's hot input and Output L minus to its cold input; the DUT's output to Input L plus."
    :caption="caption"
  >
    <template #default="{ cable, path }">
      <rect x="220" y="250" width="200" height="80" rx="4" class="w-block-fill" />
      <text x="320" y="296" text-anchor="middle" class="w-label">DUT</text>
      <text x="320" y="312" text-anchor="middle" class="w-note">balanced input</text>
      <text x="252" y="244" text-anchor="end" class="w-note">hot</text>
      <text x="308" y="244" class="w-note">cold</text>

      <path class="w-cable w-drive" :d="cable('out-l+', 200, [260, 250])" />
      <path v-if="drivesCold" class="w-cable w-drive" :d="cable('out-l-', 216, [300, 250])" />
      <!-- Unbalanced: cold to ground, beside the DUT rather than under the drive cable. -->
      <template v-else>
        <path class="w-thin" :d="path([[300, 250], [300, 228], [372, 228], [372, 236]])" />
        <path class="w-thin" :d="path([[362, 236], [382, 236]])" />
        <path class="w-thin" :d="path([[366, 241], [378, 241]])" />
        <path class="w-thin" :d="path([[369, 246], [375, 246]])" />
        <text x="388" y="244" class="w-note">cold to ground</text>
      </template>
      <text x="306" y="210" class="w-label w-drive">Drive</text>

      <path class="w-cable w-measure" :d="cable('in-l+', 0, [420, 290], { arrive: 'side' })" />
      <text x="430" y="282" class="w-note">output</text>

      <text x="320" y="375" text-anchor="middle" class="w-note">
        The DUT's ground to the cable shields.
      </text>
    </template>
  </WiringDiagram>
</template>
