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
 * <p>A tile has a place of its own on the grid and is moved there by its grip, anywhere, a gap
 * left beside it (Joost, 2026-12-11: every tile in one column however wide the window); a tile it
 * lands on is pushed down (readouts/widgets.ts, placement). Both gestures are pointer drags with
 * pointer capture, previewed while dragged and written once on release. <b>Not HTML drag and
 * drop</b>, which is what the move used until 2026-12-11: in a panel window its
 * <code>instanceof Element</code> test was against the main window's <code>Element</code>, so no
 * drop target was ever accepted and Firefox followed the dragged text — a tile id — as an address,
 * replacing the window with an error page for <code>http://w3</code>.</p>
 */
import { computed, ref, shallowRef, triggerRef, watch } from 'vue'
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
import { useHostResizeObserver, usePanelHost } from '../composables/usePanelHost'
import {
  READOUT_ROW_PX,
  READOUT_GRID_COLUMNS,
  FFT_READOUT_CATALOGUE,
  READOUT_COL_PX,
  cellForDrag,
  columnsFor,
  fitToColumns,
  defaultReadoutWidgets,
  gridBottom,
  moveWidgetTo,
  nextWidgetId,
  normaliseWidgets,
  placeWidgets,
  removeWidget,
  resizeWidgetTo,
  spanAfterResize,
  updateWidget,
  type PlacedWidget,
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
  // Against the stored layout, not the one a narrow panel is drawing: an edit or an addition must
  // not write a reflow over the arrangement the wide panel shows.
  const list = stored.value
  const id = editing.value?.id
  // An edit keeps the tile's place and pushes down whatever a new size now covers; a new tile takes
  // the first free place, top row first. Either way every tile is written with its place.
  write(
    id
      ? resizeWidgetTo(updateWidget(list, id, fields) as PlacedWidget[], id, fields.cols, fields.rows)
      : placeWidgets([...list, { id: nextWidgetId(list), ...fields }]),
  )
  dialogOpen.value = false
}

function onRemove(widget: ReadoutWidget) {
  // The gap it leaves is kept: nothing else moves.
  write(removeWidget(stored.value, widget.id))
}

function restoreDefaults() {
  write(defaultReadoutWidgets(currentKind.value))
}

// ---- the place of every tile, and the preview a drag draws ------------------------------------
const grid = ref<HTMLElement | null>(null)
/** The layout as stored, every tile with its place. */
const stored = computed(() => placeWidgets(widgets.value))

/**
 * How many fixed-width columns the panel holds right now (readouts/widgets.ts, columnsFor), measured
 * in whatever window the panel is in; the full grid until it has been measured once.
 */
const frame = ref<HTMLElement | null>(null)
const frameWidth = ref<number | null>(null)
useHostResizeObserver(usePanelHost(), frame, () => {
  // 0 is a panel not on screen (a drawer tab not open), not a narrow one: keep what was measured.
  const width = frame.value?.clientWidth ?? 0
  if (width > 0) frameWidth.value = width
})
const columns = computed(() => (frameWidth.value === null ? READOUT_GRID_COLUMNS : columnsFor(frameWidth.value, GAP_PX)))
/**
 * What is drawn, and what a drag starts from: the stored layout where it fits, else flowed on to the
 * next rows with every tile at its own size (fitToColumns). A move or resize made while narrow writes
 * what is on screen.
 */
const placed = computed(() => fitToColumns(stored.value, columns.value))
/** While a tile is dragged or resized: the layout as it would be on release, drawn instead. */
const preview = shallowRef<PlacedWidget[] | null>(null)
const drawn = computed(() => preview.value ?? placed.value)
/**
 * The drawn tiles in the stored list's order, which a drag never changes — never reading order: the
 * grid places each tile itself, so the order of the elements is free, and keeping it fixed is what
 * keeps a dragged tile's element (and its pointer capture) where it is while the others move.
 */
const ordered = computed(() => {
  const byId = new Map(drawn.value.map((w) => [w.id, w]))
  return widgets.value.map((w) => byId.get(w.id)).filter((w): w is PlacedWidget => w !== undefined)
})
const dragging = ref<string | null>(null)

/** One grid column and one grid row in pixels, gap included: the step a drag snaps to. */
function cellPx(): { colPx: number; rowPx: number; box: DOMRect } | null {
  const box = grid.value?.getBoundingClientRect()
  if (!box) return null
  return { colPx: READOUT_COL_PX + GAP_PX, rowPx: READOUT_ROW_PX + GAP_PX, box }
}

/**
 * Follows a pointer captured on `handle` until it is released: `onMove` gets the pointer's offset from
 * where it went down, and the preview it returns is what is drawn; on release that preview is written
 * if it differs. Escape puts everything back. Listeners on the handle itself and on its own document,
 * so it works the same in a panel window.
 */
function track(handle: HTMLElement, event: PointerEvent, id: string, onMove: (dx: number, dy: number, e: PointerEvent) => PlacedWidget[]) {
  event.preventDefault()
  const pointerId = event.pointerId
  const startX = event.clientX
  const startY = event.clientY
  const before = placed.value
  dragging.value = id
  preview.value = before
  // Captured so the pointer is still followed outside the tile and the window; listened for on the
  // handle's own document, so a release is heard even where the capture was lost. The capture is
  // lost if the captured element is moved in the DOM — which is why the tiles are drawn in a fixed
  // order (`ordered`): drawn in reading order, a drag that changed the order moved the dragged
  // tile's element, the release never reached it and the drag stayed open, its preview frozen
  // (Joost, 2026-12-12: a tile left ringed, and a narrowed window still drawing the wide layout).
  try {
    handle.setPointerCapture(pointerId)
  } catch {
    // A pointer the browser no longer knows: the document listeners still end the drag.
  }
  const doc = handle.ownerDocument
  let done = false
  const move = (e: PointerEvent) => {
    if (e.pointerId === pointerId) preview.value = onMove(e.clientX - startX, e.clientY - startY, e)
  }
  const finish = (commit: boolean) => {
    if (done) return
    done = true
    doc.removeEventListener('pointermove', move, true)
    doc.removeEventListener('pointerup', up, true)
    doc.removeEventListener('pointercancel', cancel, true)
    handle.removeEventListener('lostpointercapture', lost)
    doc.removeEventListener('keydown', key, true)
    const result = preview.value
    preview.value = null
    dragging.value = null
    if (commit && result && changed(before, result)) write(result)
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId === pointerId) finish(true)
  }
  const cancel = (e: PointerEvent) => {
    if (e.pointerId === pointerId) finish(false)
  }
  // The capture ends with the release, and with nothing else now the element never moves: a release
  // the document did not hear (outside the window, say) still ends the drag where it is.
  const lost = () => finish(true)
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    finish(false)
  }
  doc.addEventListener('pointermove', move, true)
  doc.addEventListener('pointerup', up, true)
  doc.addEventListener('pointercancel', cancel, true)
  handle.addEventListener('lostpointercapture', lost)
  doc.addEventListener('keydown', key, true)
}

function changed(a: readonly PlacedWidget[], b: readonly PlacedWidget[]): boolean {
  const byId = new Map(a.map((w) => [w.id, w]))
  return b.some((w) => {
    const o = byId.get(w.id)
    return !o || o.x !== w.x || o.y !== w.y || o.cols !== w.cols || o.rows !== w.rows
  })
}

// ---- move by the grip ------------------------------------------------------------------------
function onMoveStart(widget: PlacedWidget, event: PointerEvent) {
  const handle = event.currentTarget as HTMLElement | null
  const cells = cellPx()
  if (!handle || !cells || event.button !== 0) return
  // Where in the tile the grip was taken: the tile's corner follows the pointer at that offset.
  const grabX = event.clientX - cells.box.left - widget.x * cells.colPx
  const grabY = event.clientY - cells.box.top - widget.y * cells.rowPx
  track(handle, event, widget.id, (_dx, _dy, e) => {
    const now = cellPx() ?? cells
    const cell = cellForDrag(e.clientX - now.box.left, e.clientY - now.box.top, grabX, grabY, now.colPx, now.rowPx)
    return moveWidgetTo(placed.value, widget.id, cell.x, cell.y, columns.value)
  })
}

function onNudge(widget: PlacedWidget, dx: number, dy: number) {
  const next = moveWidgetTo(placed.value, widget.id, widget.x + dx, widget.y + dy, columns.value)
  if (changed(placed.value, next)) write(next)
}

// ---- resize by the corner --------------------------------------------------------------------
function onResizeStart(widget: PlacedWidget, event: PointerEvent) {
  const handle = event.currentTarget as HTMLElement | null
  const cells = cellPx()
  if (!handle || !cells) return
  track(handle, event, widget.id, (dx, dy) => {
    const span = spanAfterResize(widget, dx, dy, cells.colPx, cells.rowPx)
    return resizeWidgetTo(placed.value, widget.id, span.cols, span.rows, columns.value)
  })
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
    <!-- Measured for how many fixed-width columns fit (`columns`); always there, the grid inside it not. -->
    <div ref="frame" class="min-w-0">
    <div
      v-if="widgets.length > 0"
      ref="grid"
      class="grid"
      :style="{
        gridTemplateColumns: `repeat(${columns}, ${READOUT_COL_PX}px)`,
        gridAutoRows: `${READOUT_ROW_PX}px`,
        gridTemplateRows: `repeat(${gridBottom(drawn)}, ${READOUT_ROW_PX}px)`,
        gap: `${GAP_PX}px`,
      }"
    >
      <ReadoutTile
        v-for="widget in ordered"
        :key="widget.id"
        :widget="widget"
        :tile="tileOf(widget, widget.metric)"
        :secondary-tile="tileOf(widget, widget.secondary)"
        :x="widget.x"
        :y="widget.y"
        :cols="widget.cols"
        :rows="widget.rows"
        :lifted="dragging === widget.id"
        :show-channel="catalogue.channels"
        :spark="sparkOf(widget)"
        @move-start="onMoveStart(widget, $event)"
        @nudge="(dx: number, dy: number) => onNudge(widget, dx, dy)"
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
    </div>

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
