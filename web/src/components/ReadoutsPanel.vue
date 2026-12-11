<script setup lang="ts">
/**
 * The Readouts tab: large measurement tiles on a 12-column grid (forum post #90, 2026-12-10; Joost,
 * 2026-12-11). Each tile names a reading the FFT screen already has, an input, a size, and
 * optionally a bar; the rules are in readouts/widgets.ts and the figures come from
 * useChannelTiles, the computation the chart toolbar's chips read.
 *
 * <p>Arranged per measurement kind on this bench (`ui.railPins` → `readouts`), so every FFT
 * measurement shows the same tiles, and a project file sent elsewhere carries none. The FFT screen
 * and the three distortion sweeps carry it; on a sweep the tiles read the record being measured
 * right now, judged against the sweep's own stimulus (`stimulus`).</p>
 *
 * <p>A tile is moved by its grip (HTML drag and drop, armed only while the grip is held, the rail's
 * own rule) and resized by its corner in whole columns and rows, previewed while dragged and
 * written once on release.</p>
 */
import { computed, onBeforeUnmount, reactive, ref, shallowRef, triggerRef, watch } from 'vue'
import { LIVE_SPARK_LENGTH, sparkValue, type SparkValue } from '../readouts/spark'
import CollapsibleSection from './CollapsibleSection.vue'
import ReadoutTile from './ReadoutTile.vue'
import ReadoutTileDialog from './ReadoutTileDialog.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import type { IntermodulationFrame, MetersFrame, MultitoneFrame, NoiseFiguresFrame } from '../streaming/protocol'
import type { GeneratorTone } from '../api/client'
import { type MetricTile, type StimulusSummary } from '../metrics'
import { useChannelTiles } from '../composables/useChannelTiles'
import { useProjects } from '../composables/useProjects'
import { useRailPins } from '../composables/useRailPins'
import {
  READOUT_ROW_PX,
  READOUT_GRID_COLUMNS,
  FFT_READOUT_CATALOGUE,
  defaultReadoutWidgets,
  moveWidget,
  nextWidgetId,
  normaliseWidgets,
  removeWidget,
  spanAfterResize,
  updateWidget,
  type ReadoutCatalogue,
  type ReadoutWidget,
} from '../readouts/widgets'

/** Per channel, 0 left and 1 right: the stream's own channel-keyed records. */
type PerChannel<T> = { readonly [channel: number]: T | null | undefined }

const props = defineProps<{
  meters: PerChannel<MetersFrame>
  captureTones: PerChannel<GeneratorTone[]>
  intermodulation: PerChannel<IntermodulationFrame>
  imdUnresolved: PerChannel<boolean>
  noise: PerChannel<NoiseFiguresFrame>
  multitone: PerChannel<MultitoneFrame>
  /**
   * What the readings are judged against, on a screen that does not play the FFT screen's staged
   * generator — a sweep. Absent on the FFT screen, which reads its own staged form.
   */
  stimulus?: StimulusSummary
  /**
   * Tiles to show instead of the live record's, per channel — a sweep's selected point once the
   * sweep has stopped (sweep/pointTiles.ts), the point the chart's cursor is on or a click pinned.
   * Null or absent: the live record.
   */
  pointTiles?: { L: MetricTile[] | null; R: MetricTile[] | null } | null
  /** What `pointTiles` are of, printed above the tiles: "At the cursor · 1.00 kHz". */
  pointLabel?: string | null
  /**
   * The readings offered: the readout chips' list by default; the frequency response passes its own
   * (response/readoutTiles.ts), always with `pointTiles`, there being no live record to read.
   */
  catalogue?: ReadoutCatalogue
  /**
   * The sweep's points, for the sparklines: each channel's tiles per point in x order, the index of
   * the point the readings are of, and what that point is ("ringed = pinned"). Absent off a sweep,
   * where a sparkline draws the last readings instead — or, where the screen passes `pointTiles`
   * without a series (the frequency response, whose figures change once a run), none at all.
   */
  sparkSeries?: {
    L: MetricTile[][] | null
    R: MetricTile[][] | null
    marked: { L: number | null; R: number | null }
    caption: string
  } | null
}>()

const catalogue = computed(() => props.catalogue ?? FFT_READOUT_CATALOGUE)
const known = computed(() => catalogue.value.labels)
const GAP_PX = 8

function channelInputs(index: number) {
  return () => ({
    meters: props.meters[index] ?? null,
    generatorTones: props.captureTones[index] ?? [],
    imd: props.intermodulation[index] ?? null,
    imdUnresolved: props.imdUnresolved[index] ?? false,
    noise: props.noise[index] ?? null,
    multitone: props.multitone[index] ?? null,
  })
}
const stimulusOverride = props.stimulus === undefined ? undefined : () => props.stimulus ?? null
const tilesL = useChannelTiles(channelInputs(0), stimulusOverride)
const tilesR = useChannelTiles(channelInputs(1), stimulusOverride)
const byLabel = computed(() => {
  const point = props.pointTiles
  return {
    L: new Map((point ? (point.L ?? []) : tilesL.value).map((t) => [t.label, t])),
    R: new Map((point ? (point.R ?? []) : tilesR.value).map((t) => [t.label, t])),
  }
})
function tileOf(widget: ReadoutWidget, label: string | null): MetricTile | undefined {
  // A list with no input choice reads one set, whatever a stored tile's channel says.
  const channel = catalogue.value.channels ? widget.channel : 'L'
  return label ? byLabel.value[channel].get(label) : undefined
}

// ---- sparklines (readouts/spark.ts) ------------------------------------------------------------
/** Where a sparkline's values come from: the sweep's points, the last live readings, or nowhere. */
const sparkSource = computed<'points' | 'live' | 'none'>(() => (props.sparkSeries ? 'points' : props.pointTiles !== undefined ? 'none' : 'live'))

/**
 * The last live readings, per input and reading, one taken every {@link LIVE_SPARK_EVERY_MS} at most
 * whatever rate the frames arrive at — so the line covers a time rather than a number of frames.
 */
const LIVE_SPARK_EVERY_MS = 500
const history = shallowRef(new Map<string, (SparkValue | null)[]>())
let lastSampleMs = 0
watch(byLabel, () => {
  if (sparkSource.value !== 'live') return
  const now = performance.now()
  if (now - lastSampleMs < LIVE_SPARK_EVERY_MS) return
  lastSampleMs = now
  for (const widget of widgets.value) {
    if (!widget.spark) continue
    const key = `${widget.channel}:${widget.metric}`
    const list = history.value.get(key) ?? []
    list.push(sparkValue(tileOf(widget, widget.metric)))
    if (list.length > LIVE_SPARK_LENGTH) list.splice(0, list.length - LIVE_SPARK_LENGTH)
    history.value.set(key, list)
  }
  triggerRef(history)
})

function sparkOf(widget: ReadoutWidget) {
  if (!widget.spark) return null
  if (sparkSource.value === 'points' && props.sparkSeries) {
    const channel = catalogue.value.channels ? widget.channel : 'L'
    const series = props.sparkSeries[channel]
    if (!series || series.length === 0) return null
    const values = series.map((tiles) => sparkValue(tiles.find((t) => t.label === widget.metric)))
    return { values, marked: props.sparkSeries.marked[channel], dots: true, caption: props.sparkSeries.caption }
  }
  if (sparkSource.value === 'live') {
    const values = history.value.get(`${widget.channel}:${widget.metric}`) ?? []
    if (values.length === 0) return null
    return { values, marked: values.length - 1, dots: false, caption: `the last ${Math.round((values.length * LIVE_SPARK_EVERY_MS) / 1000)} s` }
  }
  return null
}

// ---- the stored list -------------------------------------------------------------------------
const { types, currentTypeId } = useProjects()
const currentKind = computed(() => types.value.find((type) => type.id === currentTypeId.value)?.kind ?? null)
const { load, readoutsFor, setReadouts } = useRailPins()
void load()

const widgets = computed<ReadoutWidget[]>(
  () => normaliseWidgets(readoutsFor(currentKind.value), known.value) ?? defaultReadoutWidgets(currentKind.value),
)

function write(next: ReadoutWidget[]) {
  void setReadouts(currentKind.value, next)
}

// ---- add and edit ----------------------------------------------------------------------------
const dialogOpen = ref(false)
const editing = ref<ReadoutWidget | null>(null)

function openAdd() {
  editing.value = null
  dialogOpen.value = true
}
function openEdit(widget: ReadoutWidget) {
  editing.value = widget
  dialogOpen.value = true
}
function onSave(fields: Omit<ReadoutWidget, 'id'>) {
  const list = widgets.value
  write(editing.value ? updateWidget(list, editing.value.id, fields) : [...list, { id: nextWidgetId(list), ...fields }])
  dialogOpen.value = false
}

function onRemove(widget: ReadoutWidget) {
  write(removeWidget(widgets.value, widget.id))
}

function restoreDefaults() {
  write(defaultReadoutWidgets(currentKind.value))
}

// ---- resize by the corner --------------------------------------------------------------------
const grid = ref<HTMLElement | null>(null)
const preview = reactive<{ id: string | null; cols: number; rows: number }>({ id: null, cols: 0, rows: 0 })

function spanOf(widget: ReadoutWidget) {
  return preview.id === widget.id ? { cols: preview.cols, rows: preview.rows } : { cols: widget.cols, rows: widget.rows }
}

function onResizeStart(widget: ReadoutWidget, event: PointerEvent) {
  const handle = event.currentTarget as HTMLElement | null
  const box = grid.value?.getBoundingClientRect()
  if (!handle || !box) return
  event.preventDefault()
  const colPx = (box.width + GAP_PX) / READOUT_GRID_COLUMNS
  const rowPx = READOUT_ROW_PX + GAP_PX
  const startX = event.clientX
  const startY = event.clientY
  preview.id = widget.id
  preview.cols = widget.cols
  preview.rows = widget.rows
  handle.setPointerCapture(event.pointerId)
  const move = (e: PointerEvent) => {
    const span = spanAfterResize(widget, e.clientX - startX, e.clientY - startY, colPx, rowPx)
    preview.cols = span.cols
    preview.rows = span.rows
  }
  const end = () => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', end)
    handle.removeEventListener('pointercancel', end)
    if (preview.cols !== widget.cols || preview.rows !== widget.rows) {
      write(updateWidget(widgets.value, widget.id, { cols: preview.cols, rows: preview.rows }))
    }
    preview.id = null
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', end)
  handle.addEventListener('pointercancel', end)
}

// ---- move by the grip ------------------------------------------------------------------------
const armed = ref<string | null>(null)
const dragging = ref<string | null>(null)
const mark = reactive<{ id: string | null; after: boolean }>({ id: null, after: false })

function disarm() {
  armed.value = null
}
// On the window: a press released outside the tile would otherwise leave it armed for the next drag.
window.addEventListener('mouseup', disarm)
onBeforeUnmount(() => window.removeEventListener('mouseup', disarm))

function tileUnder(event: DragEvent): HTMLElement | null {
  const target = event.target
  return target instanceof Element ? target.closest<HTMLElement>('[data-readout-id]') : null
}

function onDragStart(event: DragEvent, widget: ReadoutWidget) {
  if (armed.value !== widget.id) {
    event.preventDefault()
    return
  }
  dragging.value = widget.id
  event.dataTransfer?.setData('text/plain', widget.id)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDragOver(event: DragEvent) {
  if (!dragging.value) return
  const tile = tileUnder(event)
  const id = tile?.dataset.readoutId ?? null
  if (!tile || id === dragging.value) {
    mark.id = null
    return
  }
  event.preventDefault()
  const box = tile.getBoundingClientRect()
  mark.id = id
  mark.after = event.clientX > box.left + box.width / 2
}

function onDrop(event: DragEvent) {
  if (!dragging.value || !mark.id) return
  event.preventDefault()
  write(moveWidget(widgets.value, dragging.value, mark.id, mark.after))
  mark.id = null
}

function onDragEnd() {
  dragging.value = null
  armed.value = null
  mark.id = null
}

function dropShadow(widget: ReadoutWidget): string | undefined {
  if (mark.id !== widget.id) return undefined
  return mark.after ? 'inset -3px 0 0 var(--kind-blue-chip-fg)' : 'inset 3px 0 0 var(--kind-blue-chip-fg)'
}
</script>

<template>
  <CollapsibleSection title="Readouts" icon="target" tone="green" panel-id="readouts">
    <template #header-right>
      <button
        type="button"
        class="inline-flex h-7 items-center gap-1 rounded-lg border border-neutral-200 px-2 text-[12.5px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
        title="Add a tile showing one reading, large"
        @click="openAdd"
      >
        <ToolbarIcon name="plus" />
        Add measurement
      </button>
    </template>

    <p v-if="pointTiles && pointLabel" class="-mt-1 text-[12px] text-neutral-500 dark:text-neutral-400">{{ pointLabel }}</p>
    <div
      v-if="widgets.length > 0"
      ref="grid"
      class="grid"
      :style="{
        gridTemplateColumns: `repeat(${READOUT_GRID_COLUMNS}, minmax(0, 1fr))`,
        gridAutoRows: `${READOUT_ROW_PX}px`,
        gap: `${GAP_PX}px`,
      }"
      @dragover="onDragOver"
      @drop="onDrop"
    >
      <ReadoutTile
        v-for="widget in widgets"
        :key="widget.id"
        :widget="widget"
        :tile="tileOf(widget, widget.metric)"
        :secondary-tile="tileOf(widget, widget.secondary)"
        :cols="spanOf(widget).cols"
        :rows="spanOf(widget).rows"
        :show-channel="catalogue.channels"
        :spark="sparkOf(widget)"
        :draggable="armed === widget.id ? 'true' : undefined"
        :class="dragging === widget.id ? 'opacity-40' : ''"
        :style="{ boxShadow: dropShadow(widget) }"
        @arm="armed = widget.id"
        @dragstart="onDragStart($event, widget)"
        @dragend="onDragEnd"
        @edit="openEdit(widget)"
        @remove="onRemove(widget)"
        @resize-start="onResizeStart(widget, $event)"
      />
    </div>
    <p v-else class="text-[12.5px] text-neutral-500 dark:text-neutral-400">
      No tiles. Use <b>Add measurement</b> to show a reading large, or
      <button type="button" class="underline hover:text-neutral-900 dark:hover:text-neutral-100" @click="restoreDefaults">
        put the default tiles back</button>.
    </p>

    <ReadoutTileDialog
      :open="dialogOpen"
      :widget="editing"
      :catalogue="catalogue"
      :spark-hint="sparkSource === 'points' ? 'across the sweep’s points' : sparkSource === 'live' ? 'over the last half minute of readings' : null"
      @close="dialogOpen = false"
      @save="onSave"
    />
  </CollapsibleSection>
</template>
