<script setup lang="ts">
/**
 * Adds a Readouts tile, or edits one: which reading, on which input, what goes under it, whether it
 * draws a bar and over what range, and how big it is. A dialog rather than a popover on the tile,
 * because a tile sits inside the results drawer's scroll box, which would clip anything hanging off
 * it.
 *
 * <p>Number boxes are `:value` + `@change` and carry no `min` (client conventions: a spinner's step
 * grid is anchored on `min`). A range whose bottom is not below its top is refused with a line
 * rather than saved, a bar that can never fill being the alternative.</p>
 */
import { computed, reactive, watch } from 'vue'
import Modal from './Modal.vue'
import { READOUT_BAR_RANGES } from '../metrics'
import {
  READOUT_GRID_COLUMNS,
  READOUT_MAX_ROWS,
  READOUT_MIN_COLS,
  READOUT_MIN_ROWS,
  FFT_READOUT_CATALOGUE,
  suggestedSecondary,
  type ReadoutCatalogue,
  type ReadoutChannel,
  type ReadoutWidget,
} from '../readouts/widgets'

const props = defineProps<{
  open: boolean
  /** The tile being edited, or null to add a new one. */
  widget: ReadoutWidget | null
  /** The readings offered; the readout chips' list when absent. */
  catalogue?: ReadoutCatalogue
  /** What a sparkline is drawn across on this screen, or null where it has none to draw. */
  sparkHint?: string | null
}>()

const emit = defineEmits<{
  close: []
  save: [widget: Omit<ReadoutWidget, 'id'>]
}>()

const cat = computed(() => props.catalogue ?? FFT_READOUT_CATALOGUE)
const labels = computed(() => cat.value.labels)
const metricBarScale = (label: string) => cat.value.barScale(label)

const draft = reactive({
  metric: 'THD+N %',
  secondary: '' as string,
  channel: 'L' as ReadoutChannel,
  showBar: true,
  barMin: '',
  barMax: '',
  cols: 3,
  rows: 3,
  spark: false,
})

function seed() {
  const w = props.widget
  const metric = w?.metric ?? (labels.value.includes('THD+N %') ? 'THD+N %' : labels.value[0]!)
  const scale = metricBarScale(metric)
  const range = w?.bar ?? (scale ? READOUT_BAR_RANGES[scale] : null)
  draft.metric = metric
  draft.secondary = w ? (w.secondary ?? '') : (suggestedSecondary(metric, labels.value) ?? '')
  draft.channel = w?.channel ?? 'L'
  draft.showBar = w ? w.bar !== null : scale !== null
  draft.barMin = range ? String(range.min) : ''
  draft.barMax = range ? String(range.max) : ''
  draft.cols = w?.cols ?? 3
  draft.rows = w?.rows ?? 3
  draft.spark = w?.spark === true
}

watch(
  () => props.open,
  (open) => {
    if (open) seed()
  },
  { immediate: true },
)

const barScale = computed(() => metricBarScale(draft.metric))

/** A new reading: its own twin underneath and its own scale's range, unless it is the same scale. */
function onMetricChange(event: Event) {
  const before = barScale.value
  draft.metric = (event.target as HTMLSelectElement).value
  if (draft.secondary === draft.metric) draft.secondary = ''
  if (!props.widget || draft.secondary === '') draft.secondary = suggestedSecondary(draft.metric, labels.value) ?? ''
  const after = barScale.value
  if (after === null) draft.showBar = false
  else if (after !== before) {
    draft.barMin = String(READOUT_BAR_RANGES[after].min)
    draft.barMax = String(READOUT_BAR_RANGES[after].max)
    if (!props.widget) draft.showBar = true
  }
}

function resetRange() {
  const scale = barScale.value
  if (!scale) return
  draft.barMin = String(READOUT_BAR_RANGES[scale].min)
  draft.barMax = String(READOUT_BAR_RANGES[scale].max)
}

const rangeError = computed(() => {
  if (!draft.showBar || barScale.value === null) return null
  const min = Number(draft.barMin)
  const max = Number(draft.barMax)
  if (draft.barMin.trim() === '' || draft.barMax.trim() === '' || !Number.isFinite(min) || !Number.isFinite(max)) {
    return 'Give the bar a bottom and a top.'
  }
  return min < max ? null : 'The bar’s bottom has to be below its top.'
})

const unitOfBar = computed(() => {
  switch (barScale.value) {
    case 'ratio':
    case 'snr':
    case 'gain':
      return 'dB'
    case 'level':
      return draft.metric === 'RMS dBu' ? 'dBu' : 'dBV'
    case 'density':
      return 'dBV/√Hz'
    default:
      return ''
  }
})

const colOptions = Array.from({ length: READOUT_GRID_COLUMNS - READOUT_MIN_COLS + 1 }, (_, i) => READOUT_MIN_COLS + i)
const rowOptions = Array.from({ length: READOUT_MAX_ROWS - READOUT_MIN_ROWS + 1 }, (_, i) => READOUT_MIN_ROWS + i)

function save() {
  if (rangeError.value) return
  const bar = draft.showBar && barScale.value !== null ? { min: Number(draft.barMin), max: Number(draft.barMax) } : null
  emit('save', {
    metric: draft.metric,
    secondary: draft.secondary === '' ? null : draft.secondary,
    channel: draft.channel,
    cols: draft.cols,
    rows: draft.rows,
    bar,
    // Always written: an edit merges into the tile it edits, so a switch turned off must say so.
    spark: draft.spark && !!props.sparkHint,
  })
}
</script>

<template>
  <Modal
    :open="open"
    :title="widget ? 'Edit readout' : 'Add a readout'"
    icon="target"
    tone="green"
    @close="emit('close')"
  >
    <div class="flex flex-col gap-3 text-sm">
      <div class="grid gap-3" :class="cat.channels ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-1'">
        <label class="tb-field">
          Reading
          <select class="tb-input" :value="draft.metric" @change="onMetricChange">
            <option v-for="label in labels" :key="label" :value="label">{{ label }}</option>
          </select>
        </label>
        <label v-if="cat.channels" class="tb-field">
          Input
          <select v-model="draft.channel" class="tb-input">
            <option value="L">Left</option>
            <option value="R">Right</option>
          </select>
        </label>
      </div>

      <label class="tb-field">
        Second line
        <select v-model="draft.secondary" class="tb-input">
          <option value="">None</option>
          <option v-for="label in labels.filter((l) => l !== draft.metric)" :key="label" :value="label">{{ label }}</option>
        </select>
      </label>

      <div class="flex flex-col gap-2">
        <label class="flex items-center gap-2" :class="barScale === null ? 'text-neutral-400 dark:text-neutral-500' : ''">
          <input v-model="draft.showBar" type="checkbox" :disabled="barScale === null" />
          Show a bar
          <span v-if="barScale === null" class="text-[12px]">({{ draft.metric }} is not a level, so it has no bar)</span>
        </label>
        <div v-if="draft.showBar && barScale !== null" class="flex items-end gap-3">
          <label class="tb-field w-28">
            Bottom ({{ unitOfBar }})
            <input
              class="tb-input"
              type="number"
              step="1"
              :value="draft.barMin"
              @change="draft.barMin = ($event.target as HTMLInputElement).value"
            />
          </label>
          <label class="tb-field w-28">
            Top ({{ unitOfBar }})
            <input
              class="tb-input"
              type="number"
              step="1"
              :value="draft.barMax"
              @change="draft.barMax = ($event.target as HTMLInputElement).value"
            />
          </label>
          <button type="button" class="btn-secondary h-8 px-3 text-[13px]" @click="resetRange">Default range</button>
        </div>
        <p v-if="rangeError" class="text-[12px] text-red-600 dark:text-red-400">{{ rangeError }}</p>
      </div>

      <label v-if="sparkHint" class="flex items-center gap-2">
        <input v-model="draft.spark" type="checkbox" />
        Show a sparkline
        <span class="text-[12px] text-neutral-500 dark:text-neutral-400">— the reading {{ sparkHint }}</span>
      </label>

      <div class="grid grid-cols-2 gap-3">
        <label class="tb-field">
          Width (columns of {{ READOUT_GRID_COLUMNS }})
          <select v-model.number="draft.cols" class="tb-input">
            <option v-for="n in colOptions" :key="n" :value="n">{{ n }}</option>
          </select>
        </label>
        <label class="tb-field">
          Height (rows)
          <select v-model.number="draft.rows" class="tb-input">
            <option v-for="n in rowOptions" :key="n" :value="n">{{ n }}</option>
          </select>
        </label>
      </div>
    </div>

    <template #footer>
      <span class="flex-1 text-[12px] text-neutral-500 dark:text-neutral-400">
        The tiles are kept for every measurement of this kind, on this bench.
      </span>
      <button type="button" class="btn-secondary" @click="emit('close')">Cancel</button>
      <button type="button" class="btn-primary" :disabled="rangeError !== null" @click="save">{{ widget ? 'Save' : 'Add' }}</button>
    </template>
  </Modal>
</template>
