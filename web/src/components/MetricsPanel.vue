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
import { channelTiles, stimulusSummary, type MetricTile } from '../metrics'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useGeneratorStimulus } from '../composables/useGeneratorStimulus'
import { useLoadOhms } from '../composables/useLoadOhms'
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

// Shared with the other channel — see useLoadOhms.ts. Edited in the Generator pane, not here; the
// DUT gain likewise (useChartDisplay, under the unit dropdown in ChartDisplayPanel).
const { loadOhms } = useLoadOhms()
const { dutGainDb } = useChartDisplay()
const { selectedMetrics, removeMetric } = useMetricSelection()

// The *staged* stimulus, not DeviceStatus's generatorTones above: those are silenced by Stop (see
// useGeneratorStimulus.ts), and a SINGLE capture of a two-tone pair would then go back to printing
// its meaningless noise figures the moment the generator went quiet. Every number still comes from
// the frames; this decides two things about how they are read — whether the noise figures have a
// single fundamental to reference, and (through StimulusSummary.fundamentalHz) what frequency the
// Freq Hz reading is checked against. Stop silences the generator for that second one too, which is
// why it has to be the staged form: a warning that vanished when you stopped to read the capture
// would be worse than no warning.
const { kind, tones, multitone: multitoneSettings } = useGeneratorStimulus()
const stimulus = computed(() => stimulusSummary(kind.value, tones, multitoneSettings))

const allTiles = computed(() =>
  channelTiles(
    props.meters, props.generatorTones, loadOhms.value, props.imd ?? null, props.imdUnresolved ?? false, props.noise ?? null, dutGainDb.value,
    props.multitone ?? null, stimulus.value,
  ),
)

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
