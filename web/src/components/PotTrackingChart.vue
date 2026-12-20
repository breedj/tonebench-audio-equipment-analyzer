<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import type { PotTrackingBinJson, PotTrackingLiveReading } from '../api/client'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, nextPaint, type ChartExportOptions } from '../charts/exportChart'
import { exportGridTheme } from '../charts/palette'
import { useAppTheme } from '../composables/useAppTheme'
import type { OverlayEntry } from '../composables/useMeasurements'
import { useZoomBounds } from '../composables/useZoomBounds'
import { useChartLines } from '../composables/useChartLines'
import type { LineStyleOverrides } from '../charts/lineStyles'
import { hexRgb } from '../response/surfaceDesign'
import type { PotTrackingDisplay } from '../potTracking/display'
import { potTrackingSeries } from '../potTracking/series'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { POT_TRACKING_ANNOTATION_VIEW } from '../charts/annotationViews'
import { useAnnotationOverlay } from '../charts/useAnnotationOverlay'
import { annotationTheme } from '../charts/annotationPainter'
import {
  annotationOverlayRect,
  annotationsPlugin,
  attachAnnotationListeners,
  cssAnnotationPlot,
  finishBoxGesture,
  syncBoxDragMode,
  type BoxDragResting,
  type UplotAnnotationAxes,
} from '../charts/uplotAnnotations'
import ChartAnnotationOverlay from './ChartAnnotationOverlay.vue'

/**
 * The tracking error against attenuation: each bin's mean as the line, the band of what the
 * strokes disagreed by round it, the tolerance as two dashed lines down to the depth it applies
 * to, a marker on the newest record, and the depth where the trace stops.
 *
 * <p><b>Both axes are linear dB</b>, which is what sets it apart from every other chart here, and
 * the attenuation axis runs <b>right to left in value</b> -- 0 dB at the left and the deepest at the
 * right -- so turning the pot down moves the marker the way a hand turns it, left to right.</p>
 *
 * <p>Stored results are drawn as a line each in their own dash, as on the response charts, with no
 * band: three overlapping bands are mud, and the band belongs to the run being read.</p>
 *
 * <p><b>The cursor</b> is the response chart's pair: `cursorAt` is the hover, `cursorPin` a click,
 * both naming a column of the shared x array, and the pin is owned by the parent so it outlives the
 * pointer leaving the plot. The Readouts tab reads them (potTracking/readoutTiles.ts).</p>
 */
const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
/** The measurement's notes; this chart draws the ones whose view is the tracking chart's. */
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

// `annotationNumbers` is defaulted rather than left absent: Vue casts an absent Boolean prop with no
// default to `false` -- see AnnotationOverlayOptions.numbers.
const props = withDefaults(defineProps<{
  /** Drawn inside the screen's chart card (PotTrackingChartChrome, through the `chrome` slot). */
  chrome?: boolean
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  bins: readonly PotTrackingBinJson[]
  live: PotTrackingLiveReading | null
  /** Where the live trace stops: the deepest valid reading. */
  deepestValidDb: number | null
  overlays: OverlayEntry[]
  display: Readonly<PotTrackingDisplay>
  /** The pinned cursor's attenuation, dB, owned by the parent; undefined on a chart that offers no pin. */
  pinnedDb?: number | null
  /** The measurement's own line styles; absent on screen, where the store's are read. A report passes its type's. */
  lineStyleOverrides?: LineStyleOverrides
}>(), { chrome: false, annotationNumbers: true, pinnedDb: undefined })

// The line colours and dashes (charts/lineStyles.ts): the error line's `pot.trace` -- its spread band
// a wash of the same colour -- the tolerance's `pot.tolerance`, a stored run's `curve.run.N`.
const lines = useChartLines(() => props.lineStyleOverrides)

const emit = defineEmits<{
  /** The column under the pointer, dB of attenuation; null once it leaves the plot. */
  cursorAt: [attenuationDb: number | null]
  /** A click: pin this column, or null to release the pin. */
  cursorPin: [attenuationDb: number | null]
}>()

const { isDark } = useAppTheme()

const root = ref<HTMLElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const chartHeight = useResultChartHeight(root, container)
const plot = shallowRef<uPlot | null>(null)

const THEME = {
  dark: {
    axis: '#a3a3a3', grid: '#404040', gridWidth: 1, floor: '#a3a3a3', marker: '#fbbf24', invalid: '#737373',
    // The pinned cursor, a cursor and not a line: outside the line styles, like every chart's cursors.
    pin: '#60a5fa',
  },
  light: {
    axis: '#525252', grid: '#e5e5e5', gridWidth: 1, floor: '#737373', marker: '#b45309', invalid: '#a3a3a3',
    pin: '#2563eb',
  },
} as const

type Theme = { [K in keyof (typeof THEME)['light']]: (typeof THEME)['light'][K] extends number ? number : string } & {
  /** The error line and its tolerance, from `pot.trace` and `pot.tolerance`; the two washes from them. */
  trace: string
  band: string
  tolerance: string
  toleranceFill: string
  toleranceDash: number[] | undefined
  /** Which palette this is, `styled` making a new object so an identity test against THEME.dark cannot say. */
  dark: boolean
}

/** One rgba() of a #rrggbb at an alpha, for the washes drawn under a line in that line's colour. */
function wash(hex: string, alpha: number): string {
  const [r, g, b] = hexRgb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}

/**
 * The theme with the line styles put in: the band and the tolerance fill take their line's colour
 * at the alpha each always had (0.22 / 0.07 dark, 0.18 / 0.06 light).
 */
function styled(base: (typeof THEME)['light'] | (typeof THEME)['dark'], dark: boolean): Theme {
  const trace = lines.color('pot.trace', dark)
  const tolerance = lines.color('pot.tolerance', dark)
  return {
    ...base,
    trace,
    band: wash(trace, dark ? 0.22 : 0.18),
    tolerance,
    toleranceFill: wash(tolerance, dark ? 0.07 : 0.06),
    toleranceDash: lines.dash('pot.tolerance'),
    dark,
  }
}

function theme(): Theme {
  return isDark.value ? styled(THEME.dark, true) : styled(THEME.light, false)
}

/** The stored results this chart draws -- visible ones carrying a curve; the caller has filtered them to this screen. */
const storedRuns = computed(() =>
  props.overlays
    .filter((o) => o.potTracking != null)
    .map((o) => ({ id: o.id, name: o.detail.name, bins: o.potTracking!.bins })),
)

const series = computed(() => potTrackingSeries(props.bins, storedRuns.value.map((r) => r.bins)))

/** The window when nothing is zoomed: the Range item's. uPlot's x scale min is the deepest, the axis being reversed. */
const window_ = computed(() => ({
  xMin: Math.min(props.display.xFromDb, props.display.xToDb),
  xMax: Math.max(props.display.xFromDb, props.display.xToDb),
  yMin: props.display.yBottomDb,
  yMax: props.display.yTopDb,
}))

const { zoomed, noteScale, resetZoom, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot.value,
  () => window_.value,
)

/** The ±tolerance lines from 0 dB down to the depth they apply to, over a faint fill of the allowed band. */
function tolerancePlugin(t: Theme): uPlot.Plugin {
  return {
    hooks: {
      drawAxes: [
        (u) => {
          if (!props.display.showTolerance) return
          const tol = props.display.toleranceDb
          const x0 = u.valToPos(0, 'x', true)
          const x1 = u.valToPos(props.display.toleranceDownToDb, 'x', true)
          const yTop = u.valToPos(tol, 'y', true)
          const yBottom = u.valToPos(-tol, 'y', true)

          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          ctx.fillStyle = t.toleranceFill
          ctx.fillRect(Math.min(x0, x1), Math.min(yTop, yBottom), Math.abs(x1 - x0), Math.abs(yBottom - yTop))

          ctx.strokeStyle = t.tolerance
          ctx.lineWidth = 1.5 * devicePixelRatio
          ctx.setLineDash((t.toleranceDash ?? []).map((d) => d * devicePixelRatio))
          ctx.beginPath()
          ctx.moveTo(x0, yTop)
          ctx.lineTo(x1, yTop)
          ctx.moveTo(x0, yBottom)
          ctx.lineTo(x1, yBottom)
          ctx.moveTo(x1, yTop)
          ctx.lineTo(x1, yBottom)
          ctx.stroke()
          ctx.restore()
        },
      ],
    },
  }
}

/**
 * The band round the live curve, one joined region per run of neighbouring bins -- a stroke per
 * bin draws nothing where min equals max, which on a single reading it always does.
 */
function bandPlugin(t: Theme): uPlot.Plugin {
  return {
    hooks: {
      drawSeries: [
        (u, seriesIdx) => {
          if (seriesIdx !== 1 || !props.display.showBand) return
          const { runs } = series.value
          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()
          ctx.fillStyle = t.band
          const halfPx = 1.5 * devicePixelRatio
          for (const run of runs) {
            ctx.beginPath()
            run.forEach((b, i) => {
              const x = u.valToPos(b.attenuationDb, 'x', true)
              const y = u.valToPos(b.maxErrorDb, 'y', true) - halfPx
              if (i === 0) ctx.moveTo(x, y)
              else ctx.lineTo(x, y)
            })
            for (let i = run.length - 1; i >= 0; i--) {
              const b = run[i]
              ctx.lineTo(u.valToPos(b.attenuationDb, 'x', true), u.valToPos(b.minErrorDb, 'y', true) + halfPx)
            }
            ctx.closePath()
            ctx.fill()
          }
          ctx.restore()
        },
      ],
    },
  }
}

/** The depth the trace stops at, and the newest record -- filled where it counts, hollow where it is under the floor margin. */
function markerPlugin(t: Theme, interactive: boolean): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u) => {
          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          if (props.deepestValidDb !== null && props.bins.length > 0) {
            const x = u.valToPos(props.deepestValidDb, 'x', true)
            ctx.strokeStyle = t.floor
            ctx.lineWidth = 1 * devicePixelRatio
            ctx.setLineDash([2 * devicePixelRatio, 3 * devicePixelRatio])
            ctx.beginPath()
            ctx.moveTo(x, u.bbox.top)
            ctx.lineTo(x, u.bbox.top + u.bbox.height)
            ctx.stroke()
            ctx.setLineDash([])
          }

          const pinned = props.pinnedDb
          if (interactive && pinned != null) {
            const x = u.valToPos(pinned, 'x', true)
            ctx.strokeStyle = t.pin
            ctx.lineWidth = 1.5 * devicePixelRatio
            ctx.beginPath()
            ctx.moveTo(x, u.bbox.top)
            ctx.lineTo(x, u.bbox.top + u.bbox.height)
            ctx.stroke()
            const idx = series.value.x.findIndex((v) => Math.abs(v - pinned) < 1e-6)
            // The curve the readouts read: the live one, else the first stored result drawn.
            const errorDb = idx >= 0 ? (series.value.live[idx] ?? series.value.stored[0]?.[idx] ?? null) : null
            if (errorDb != null) {
              const y = u.valToPos(Math.max(window_.value.yMin, Math.min(window_.value.yMax, errorDb)), 'y', true)
              ctx.beginPath()
              ctx.arc(x, y, 4.5 * devicePixelRatio, 0, 2 * Math.PI)
              ctx.lineWidth = 2 * devicePixelRatio
              ctx.stroke()
            }
          }

          const live = props.live
          if (interactive && live && live.attenuationDb !== null && live.errorDb !== null) {
            const x = u.valToPos(live.attenuationDb, 'x', true)
            const y = u.valToPos(Math.max(window_.value.yMin, Math.min(window_.value.yMax, live.errorDb)), 'y', true)
            const r = 5 * devicePixelRatio
            ctx.beginPath()
            ctx.arc(x, y, r, 0, 2 * Math.PI)
            ctx.lineWidth = 2 * devicePixelRatio
            if (live.valid) {
              ctx.fillStyle = t.marker
              ctx.fill()
            } else {
              ctx.strokeStyle = t.invalid
              ctx.stroke()
            }
          }
          ctx.restore()
        },
      ],
    },
  }
}

/**
 * This chart's own drag-zoom, and what the Box gesture puts back when it is disarmed -- one constant
 * so `cursor.drag` and `syncBoxDragMode` cannot disagree. See BoxDragResting.
 */
const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

/**
 * Attenuation against tracking error, both linear dB. The attenuation axis is reversed on screen,
 * which the annotation layer needs no telling about: it reads positions through uPlot's own
 * valToPos and lays a box out from its edges' minimum and maximum.
 */
const ANNOTATION_AXES: UplotAnnotationAxes = { x: { quantity: 'attenuationDb' }, y: { quantity: 'trackingErrorDb' } }

function buildOptions(width: number, height: number, t: Theme, interactive: boolean): uPlot.Options {
  const width_ = props.display.thickLines ? 2 : 1
  return {
    width,
    height,
    scales: {
      // Reversed: 0 dB at the left. The panel's window is put on by refresh()'s setScale; the
      // fallback here only matters before there is data -- see ImpulseResponseChart.
      x: { time: false, auto: false, dir: -1, range: (_u, min, max) => [min ?? window_.value.xMin, max ?? window_.value.xMax] },
      y: { auto: false, range: (_u, min, max) => [min ?? window_.value.yMin, max ?? window_.value.yMax] },
    },
    axes: [
      {
        label: 'Attenuation (dB)',
        stroke: t.axis,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
      },
      {
        label: 'Tracking error, L − R (dB)',
        size: 64,
        stroke: t.axis,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
      },
    ],
    series: [
      { label: 'Attenuation (dB)' },
      {
        label: 'Tracking error',
        stroke: t.trace,
        width: width_,
        spanGaps: true,
        dash: lines.dash('pot.trace'),
        points: { show: true, size: 4, fill: t.trace, stroke: t.trace },
      },
      ...storedRuns.value.map((run) => ({
        label: run.name,
        stroke: t.trace,
        width: width_,
        spanGaps: true,
        dash: lines.runDash(props.overlays, run.id, props.bins.length > 0, 'pot.trace'),
        points: { show: false },
        alpha: props.bins.length > 0 ? 0.7 : 1,
      })),
    ],
    // The annotations last: whatever draws after them paints over their labels.
    plugins: [
      tolerancePlugin(t),
      bandPlugin(t),
      markerPlugin(t, interactive),
      annotationsPlugin(annotationOverlay, ANNOTATION_AXES, () => annotationTheme(t.dark), interactive),
    ],
    cursor: interactive ? { drag: { x: true, ...DRAG_RESTING } } : { show: false },
    legend: { show: false },
    hooks: interactive
      ? {
          setScale: [(u: uPlot) => noteScale(u)],
          setSelect: [(u: uPlot) => noteZoomGesture(u)],
          setCursor: [(u: uPlot) => emitCursorAt(columnAt(u))],
        }
      : {},
  }
}

function dataOf(): uPlot.AlignedData {
  const { x, live, stored } = series.value
  return [x, live, ...stored] as unknown as uPlot.AlignedData
}

/** The chart as a PNG in the light theme, whatever the screen's -- see FrequencyResponseChart.exportPng. */
async function exportPng({ width, height, captureZoom = false, primaryLabel }: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header

  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${plotHeight}px;pointer-events:none`
  document.body.appendChild(host)

  const live = plot.value
  const w = captureZoom && live ? (currentWindow() ?? window_.value) : window_.value

  let u: uPlot | null = null
  try {
    const blank = [[], [], ...storedRuns.value.map(() => [])] as unknown as uPlot.AlignedData
    u = new uPlot(buildOptions(width, plotHeight, exportGridTheme(styled(THEME.light, false)), false), blank, host)
    u.setData(dataOf())
    u.setScale('x', { min: w.xMin, max: w.xMax })
    u.setScale('y', { min: w.yMin, max: w.yMax })
    await nextPaint()

    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: `Potentiometer tracking — tolerance ±${props.display.toleranceDb} dB down to ${String(props.display.toleranceDownToDb).replace('-', '−')} dB`,
      // The stored runs by name and dash, as on the plot: a report that overlays several results
      // has to say which line is which, and the live curve is first.
      legend: [
        ...(props.bins.length > 0
          ? [{ label: primaryLabel ?? 'Tracking error (L − R)', color: lines.color('pot.trace', false), dash: lines.dash('pot.trace') }]
          : []),
        ...storedRuns.value.map((run) => ({
          label: run.name,
          color: lines.color('pot.trace', false),
          dash: lines.runDash(props.overlays, run.id, props.bins.length > 0, 'pot.trace'),
        })),
      ],
    })
  } finally {
    u?.destroy()
    host.remove()
  }
}

defineExpose({ exportPng, currentWindow, resetZoom })

/** The x column uPlot's cursor names, or null off the plot. */
function columnAt(u: uPlot): number | null {
  const idx = u.cursor.idx
  return idx != null && idx >= 0 ? ((u.data[0]?.[idx] as number | undefined) ?? null) : null
}

let lastCursorAt: number | null = null
/** Emitted only on a change of column: setCursor fires on every pointer move. */
function emitCursorAt(db: number | null) {
  if (db === lastCursorAt) return
  lastCursorAt = db
  emit('cursorAt', db)
}

/** A press that travels further than this is a drag-zoom, not a click. */
const CLICK_SLOP_PX = 4
let pressOrigin: { x: number; y: number } | null = null
function notePressOrigin(event: MouseEvent) {
  pressOrigin = { x: event.clientX, y: event.clientY }
}

/** A click pins the column under the pointer, moves the pin there, or releases it when it is already on it. */
function onPlotClick(event: MouseEvent) {
  const origin = pressOrigin
  pressOrigin = null
  const u = plot.value
  if (!u || props.pinnedDb === undefined) return
  if (origin && (Math.abs(event.clientX - origin.x) > CLICK_SLOP_PX || Math.abs(event.clientY - origin.y) > CLICK_SLOP_PX)) return
  // Armed, the click places a note instead: one click cannot sensibly do both.
  if (annotationArmed.value !== null) return
  const db = columnAt(u)
  if (db == null) return
  emit('cursorPin', props.pinnedDb !== null && Math.abs(props.pinnedDb - db) < 1e-6 ? null : db)
}

function rebuild() {
  const el = container.value
  if (!el) return

  plot.value?.destroy()
  const width = el.getBoundingClientRect().width || 600
  const blank = [[], [], ...storedRuns.value.map(() => [])] as unknown as uPlot.AlignedData
  plot.value = new uPlot(buildOptions(width, chartHeight.value, theme(), true), blank, el)
  // Click-to-annotate, and the drag mode an armed Box needs. Re-applied on every rebuild: a fresh
  // instance carries uPlot's own defaults, so an armed chart would silently go back to zooming.
  attachAnnotationListeners(plot.value, annotationOverlay)
  syncBoxDragMode(plot.value, annotationOverlay.armedForBox.value, DRAG_RESTING)
  plot.value.over.addEventListener('dblclick', resetZoom)
  plot.value.over.addEventListener('mousedown', notePressOrigin)
  plot.value.over.addEventListener('click', onPlotClick)
  refresh()
}

function refresh() {
  const p = plot.value
  if (!p) return

  // setData on the existing instance; the window put back explicitly, which is what keeps a zoom
  // from being undone by the next point only when it is not zoomed.
  const zoom = zoomed.value ? currentWindow() : null
  p.setData(dataOf())
  const w = zoom ?? window_.value
  p.setScale('x', { min: w.xMin, max: w.xMax })
  p.setScale('y', { min: w.yMin, max: w.yMax })
}

let observer: ResizeObserver | null = null

function fit() {
  const el = container.value
  if (el && plot.value) plot.value.setSize({ width: el.getBoundingClientRect().width, height: chartHeight.value })
}
watch(chartHeight, fit)

const annotationOverlay = useAnnotationOverlay({
  view: () => POT_TRACKING_ANNOTATION_VIEW,
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: () => (plot.value ? cssAnnotationPlot(plot.value, ANNOTATION_AXES) : null),
  surface: () => plot.value?.over ?? null,
  overlayRect: () => (plot.value ? annotationOverlayRect(plot.value) : null),
  redraw: () => plot.value?.redraw(),
  onArmedChange: () => syncBoxDragMode(plot.value, annotationOverlay.armedForBox.value, DRAG_RESTING),
})

function onWindowMouseUp() {
  finishBoxGesture(plot.value, annotationOverlay, DRAG_RESTING)
}

function onWindowKeyDown(event: KeyboardEvent) {
  annotationOverlay.onWindowKeyDown(event)
}

// A redraw, never a rebuild: annotations are draw-hook state, and a rebuild throws the zoom away.
watch(
  () => [annotationList.value, props.annotationNumbers] as const,
  () => plot.value?.redraw(),
  { deep: true },
)

onMounted(() => {
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('keydown', onWindowKeyDown)
  rebuild()
  observer = new ResizeObserver(fit)
  if (container.value) observer.observe(container.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('keydown', onWindowKeyDown)
  observer?.disconnect()
  observer = null
  plot.value?.destroy()
  plot.value = null
})

// Series count and line width are baked in at construction; new data is a setData.
watch(
  [isDark, lines.key, () => props.display.thickLines, () => storedRuns.value.map((r) => r.id).join(','), () => props.bins.length > 0],
  rebuild,
)
watch([() => props.bins, () => props.live, () => props.overlays, () => props.deepestValidDb], refresh)
// A new window from the Range item replaces any zoom, as on every other chart.
watch(
  () => [window_.value.xMin, window_.value.xMax, window_.value.yMin, window_.value.yMax],
  () => resetZoom(),
)
watch(
  () => [props.display.showBand, props.display.showTolerance, props.display.toleranceDb, props.display.toleranceDownToDb, props.pinnedDb],
  () => plot.value?.redraw(),
)
</script>

<template>
  <section ref="root" class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-1 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack, back: zoomBack, reset: resetZoom, root, currentWindow }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-1 px-3 pb-3' : 'contents'">
      <div v-if="!props.chrome" class="min-h-6 text-xs text-neutral-500 dark:text-neutral-400">Potentiometer tracking</div>
      <div class="relative" :class="annotationArmed ? 'cursor-crosshair' : ''">
        <div ref="container" class="w-full" data-pot-tracking-plot></div>
        <ChartAnnotationOverlay :controller="annotationOverlay" />
      </div>
    </div>
  </section>
</template>
