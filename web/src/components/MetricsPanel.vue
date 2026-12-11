<script setup lang="ts">
/**
 * One channel's selected readouts, as chips on the FFT screen's one-strip header (see
 * MetricChip.vue, and Joost's "A · one strip" mockup of 2026-11-28). It was a row of 66 px tiles
 * above the chart until then; the figures, their order and the way a × removes one are unchanged —
 * only the shape is, so the row costs 30 px inside the chart card rather than 66 px above it.
 *
 * <p>It renders the chips as a **fragment**, with no wrapper of its own: the strip puts the Gen
 * chip and both channels' chips in one scrolling group, and a wrapper per channel would make them
 * two groups that scroll apart.</p>
 */
import { computed } from 'vue'
import type { IntermodulationFrame, MetersFrame, MultitoneFrame, NoiseFiguresFrame } from '../streaming/protocol'
import type { GeneratorTone } from '../api/client'
import type { MetricTile } from '../metrics'
import { useChannelTiles } from '../composables/useChannelTiles'
import { useMetricSelection } from '../composables/useMetricSelection'
import MetricChip from './MetricChip.vue'

const props = defineProps<{
  channelLabel: 'L' | 'R'
  meters: MetersFrame | null
  generatorTones: GeneratorTone[]
  /** This channel's two-tone IMD figure, when the pipeline is measuring one — adds the IMD chips. */
  imd?: IntermodulationFrame | null
  /** The pipeline has an IMD spec but could not resolve it at this FFT size — the chips show a dash. */
  imdUnresolved?: boolean
  /** This channel's band RMS / noise density / weighting frame — adds the noise chips and the weighting qualifier. */
  noise?: NoiseFiguresFrame | null
  /** This channel's multitone figure, while the generator plays a comb — adds the TD+N chips. */
  multitone?: MultitoneFrame | null
}>()

const { selectedMetrics, removeMetric } = useMetricSelection()

// Every reading this channel has; the Readouts tab reads the same computation (useChannelTiles.ts,
// which also says why the stimulus is the staged one).
const allTiles = useChannelTiles(() => props)

// Selected fixed metrics, in the order they were picked — see metrics.ts's AVAILABLE_METRIC_LABELS.
// The generator summary is a separate, channel-independent chip (see GeneratorMetricsPanel.vue).
const tiles = computed(() => {
  const byLabel = new Map(allTiles.value.map((t) => [t.label, t]))
  return selectedMetrics.value.map((label) => byLabel.get(label)).filter((t): t is MetricTile => t !== undefined)
})

// The mockup's separator, where the tiles wrote "L: THD %".
const accent = computed(() => (props.channelLabel === 'L' ? 'left' : 'right') as 'left' | 'right')
</script>

<template>
  <MetricChip
    v-for="tile in tiles"
    :key="tile.label"
    :accent="accent"
    :label="`${channelLabel} · ${tile.label}`"
    :value="tile.value"
    :qualifier="tile.qualifier"
    :band="tile.band"
    :caveat="tile.caveat"
    :warning="tile.warning"
    :remove-label="tile.label"
    @remove="removeMetric(tile.label)"
  />
</template>
