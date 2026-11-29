<script setup lang="ts">
import { computed } from 'vue'
import { generatorTile, GEN_METRIC_LABEL } from '../metrics'
import { useGeneratorStimulus } from '../composables/useGeneratorStimulus'
import { useStagedSampleRate } from '../composables/useStagedSampleRate'
import { useMetricSelection } from '../composables/useMetricSelection'
import MetricChip from './MetricChip.vue'

// One chip for both channels — Left and Right always play the same stimulus (see
// GeneratorPanel.vue), so a per-channel "L · Gen"/"R · Gen" pair would just be the same values
// twice. Reads the *staged* form (useGeneratorStimulus.ts), not DeviceStatus, so this keeps
// showing the configured stimulus after Stop instead of blanking out with the silenced generator.
const { kind, tones, multitone, noise, wave } = useGeneratorStimulus()
// The square/triangle frequency is quantised against the rate Run would ask for, so the chip needs
// it to report what is really on the output rather than what was typed.
const { stagedSampleRateHz } = useStagedSampleRate()
const { selectedMetrics, removeMetric } = useMetricSelection()

const tile = computed(() =>
  selectedMetrics.value.includes(GEN_METRIC_LABEL)
    ? generatorTile(kind.value, tones, multitone, noise, wave, stagedSampleRateHz.value)
    : null,
)
</script>

<template>
  <!-- A chip on the one-strip header since 2026-11-28, where it was a tile above the chart. One
       line per tone makes this the longest readout on the row the moment a stimulus has more than
       a couple, so the chip shows the first and carries the rest on its tooltip — the collapse
       asked for on the tile (splitTileLines), in the shape a fixed-height strip allows. -->
  <MetricChip
    v-if="tile"
    accent="gen"
    :label="tile.label"
    :value="tile.value"
    :remove-label="GEN_METRIC_LABEL"
    @remove="removeMetric(GEN_METRIC_LABEL)"
  />
</template>
