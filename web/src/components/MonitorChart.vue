<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import type { MonitorPoint } from '../api/client'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, nextPaint, type ChartExportOptions } from '../charts/exportChart'
import { exportGridTheme } from '../charts/palette'
import { useAppTheme } from '../composables/useAppTheme'
import type { OverlayEntry } from '../composables/useMeasurements'
import { useZoomBounds } from '../composables/useZoomBounds'
import { useChartLines } from '../composables/useChartLines'
import type { LineStyleOverrides } from '../charts/lineStyles'
import type { MonitorDisplay } from '../monitor/display'
import { annotationQuantityOf, monitorMetric } from '../monitor/readings'
import { columnExtent, MIN_SPAN, monitorChartSeries, paddedWindow, timeUnitFor, type MonitorColumn } from '../monitor/series'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { MONITOR_ANNOTATION_VIEW } from '../charts/annotationViews'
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
 * A monitor run against time: the chosen figure on the left axis for each input, an optional second
 * figure on the right axis for the live run, every ticked stored run in its own dash, a ring on a
 * reading that is suspect and a dotted line where the input range stepped.
 *
 * <p><b>The time axis is in seconds and labelled in the unit the run is read in</b> — seconds,
 * minutes or hours by its length — so a note placed on it keeps its seconds whatever the run grows
 * to. Each run is on its own clock: the x array is the union of every run's times, and a curve is
 * null where it has no reading (monitor/series.ts).</p>
 *
 * <p><b>The value axis fits itself</b> until a window is set — a zoom, Set axis or the Range item —
 * because nobody knows in advance which figure a DUT will drift in or by how much; the fitted window
 * is never less than about what a reader would call no change (MIN_SPAN), or a level steady to a
 * millidecibel would fill the plot with its own noise.</p>
 */
const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

const props = withDefaults(defineProps<{
  /** Drawn inside the screen's chart card (MonitorChartChrome, through the `chrome` slot). */
  chrome?: boolean
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  points: readonly MonitorPoint[]
  overlays: OverlayEntry[]
  display: Readonly<MonitorDisplay>
  /** The run's interval, s: the x axis is at least this wide, so one reading is not drawn edge to edge. */
  intervalS?: number
  /** The measurement's own line styles; absent on screen, where the store's are read. A report passes its type's. */
  lineStyleOverrides?: LineStyleOverrides
}>(), { chrome: false, annotationNumbers: true, intervalS: 60 })

// The line colours and dashes (charts/lineStyles.ts): each input's `curve.left`/`curve.right`, the
// right-axis figure's `monitor.second`, a stored run's `curve.run.N` on both of its axes.
const lines = useChartLines(() => props.lineStyleOverrides)

const { isDark } = useAppTheme()

const root = ref<HTMLElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const chartHeight = useResultChartHeight(root, container)
const plot = shallowRef<uPlot | null>(null)

const THEME = {
  dark: {
    axis: '#a3a3a3', grid: '#404040', gridWidth: 1,
    suspect: '#fbbf24', range: '#a3a3a3',
  },
  light: {
    axis: '#525252', grid: '#e5e5e5', gridWidth: 1,
    suspect: '#b45309', range: '#737373',
  },
} as const

type Theme = (typeof THEME)[keyof typeof THEME]

function theme(): Theme {
  return isDark.value ? THEME.dark : THEME.light
}

/** The stored results this chart draws: the caller has filtered them to this screen. */
const storedRuns = computed(() =>
  props.overlays.filter((o) => o.monitor != null).map((o) => ({ id: o.id, name: o.detail.name, points: o.monitor!.points })),
)

const series = computed(() =>
  monitorChartSeries({
    live: props.points,
    stored: storedRuns.value,
    metric: props.display.metric,
    metric2: props.display.metric2,
    showLeft: props.display.showLeft,
    showRight: props.display.showRight,
  }),
)

/** The column layout uPlot is built with: rebuild when it changes, setData when only the values do. */
const layoutKey = computed(() => series.value.columns.map((c) => `${c.run}:${c.channel}:${c.axis}`).join('|'))

const hasY2 = computed(() => series.value.columns.some((c) => c.axis === 'y2'))

/** The window when nothing is zoomed: x the run's span, y fitted or the display's own. */
const window_ = computed(() => {
  const x = series.value.x
  const xMax = Math.max(x.length > 0 ? x[x.length - 1] : 0, props.intervalS)
  const fitted = paddedWindow(columnExtent(series.value.columns, 'y'), MIN_SPAN[props.display.metric])
  const y = props.display.yAuto ? fitted : { min: props.display.yBottom, max: props.display.yTop }
  return { xMin: 0, xMax, yMin: y.min, yMax: y.max }
})

const y2Window = computed(() =>
  props.display.metric2 ? paddedWindow(columnExtent(series.value.columns, 'y2'), MIN_SPAN[props.display.metric2]) : { min: 0, max: 1 },
)

const { zoomed, noteScale, resetZoom, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot.value,
  () => window_.value,
)

/** Rings on the live run's suspect readings, and a dotted line where its input range stepped. */
function markerPlugin(t: Theme): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u) => {
          const { suspect, rangeSteps, columns } = series.value
          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          ctx.strokeStyle = t.range
          ctx.lineWidth = 1 * devicePixelRatio
          ctx.setLineDash([2 * devicePixelRatio, 3 * devicePixelRatio])
          ctx.fillStyle = t.range
          ctx.font = `${11 * devicePixelRatio}px system-ui, sans-serif`
          for (const step of rangeSteps) {
            const x = u.valToPos(step.atS, 'x', true)
            ctx.beginPath()
            ctx.moveTo(x, u.bbox.top)
            ctx.lineTo(x, u.bbox.top + u.bbox.height)
            ctx.stroke()
            ctx.fillText(`range ${step.rangeDbv} dBV`, x + 4 * devicePixelRatio, u.bbox.top + 14 * devicePixelRatio)
          }
          ctx.setLineDash([])

          const live = columns.filter((c) => c.run === 'live' && c.axis === 'y')
          ctx.strokeStyle = t.suspect
          ctx.lineWidth = 2 * devicePixelRatio
          for (const i of suspect) {
            const value = live.map((c) => c.data[i]).find((v) => v != null)
            if (value == null) continue
            ctx.beginPath()
            ctx.arc(u.valToPos(series.value.x[i], 'x', true), u.valToPos(value, 'y', true), 6 * devicePixelRatio, 0, 2 * Math.PI)
            ctx.stroke()
          }
          ctx.restore()
        },
      ],
    },
  }
}

const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

/** Seconds on x; the figure on the left axis in its own quantity, so a note keeps its meaning across a figure switch. */
function annotationAxes(): UplotAnnotationAxes {
  return { x: { quantity: 'elapsedS' }, y: { quantity: annotationQuantityOf(props.display.metric) } }
}

/** The tick steps the time axis may take, s: whole seconds, then minutes, then hours. */
const TIME_INCRS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400]

function timeLabels(spanS: number) {
  const { unit, divisor } = timeUnitFor(spanS)
  return {
    label: `Elapsed (${unit})`,
    values: (_u: uPlot, splits: number[]) =>
      splits.map((v) => {
        const value = v / divisor
        return Number.isInteger(value) ? String(value) : value.toFixed(unit === 's' ? 0 : 1)
      }),
  }
}

function dashOf(c: MonitorColumn, liveDrawn: boolean): number[] | undefined {
  const role = `curve.${c.channel}`
  if (c.run !== 'live') return lines.runDash(props.overlays, c.run, liveDrawn, role)
  return lines.dash(c.axis === 'y2' ? 'monitor.second' : role)
}

function columnLabel(c: MonitorColumn): string {
  const name = c.run === 'live' ? 'This run' : (storedRuns.value.find((r) => r.id === c.run)?.name ?? 'Stored')
  const meta = monitorMetric(c.metric)
  return `${name} · ${c.channel === 'left' ? 'L' : 'R'} · ${meta.label}`
}

function buildOptions(width: number, height: number, t: Theme, interactive: boolean): uPlot.Options {
  const lineWidth = props.display.thickLines ? 2 : 1
  const meta = monitorMetric(props.display.metric)
  const meta2 = props.display.metric2 ? monitorMetric(props.display.metric2) : null
  const time = timeLabels(window_.value.xMax)
  const liveDrawn = props.points.length > 0

  return {
    width,
    height,
    scales: {
      x: { time: false, auto: false, range: (_u, min, max) => [min ?? window_.value.xMin, max ?? window_.value.xMax] },
      y: { auto: false, range: (_u, min, max) => [min ?? window_.value.yMin, max ?? window_.value.yMax] },
      y2: { auto: false, range: () => [y2Window.value.min, y2Window.value.max] },
    },
    axes: [
      {
        label: time.label,
        stroke: t.axis,
        incrs: TIME_INCRS,
        values: time.values,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
      },
      {
        label: `${meta.label} (${meta.unit})`,
        size: 72,
        stroke: t.axis,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
      },
      ...(meta2 && hasY2.value
        ? [{
            scale: 'y2',
            side: 1,
            label: `${meta2.label} (${meta2.unit})`,
            size: 72,
            stroke: t.axis,
            grid: { show: false },
            ticks: { stroke: t.grid, width: t.gridWidth },
          }]
        : []),
    ],
    series: [
      { label: 'Elapsed (s)' },
      ...series.value.columns.map((c) => {
        const stroke = lines.color(`curve.${c.channel}`, interactive && isDark.value)
        const stored = c.run !== 'live'
        return {
          label: columnLabel(c),
          scale: c.axis ?? 'y',
          stroke,
          width: c.axis === 'y2' ? Math.max(1, lineWidth - 0.5) : lineWidth,
          spanGaps: true,
          dash: dashOf(c, liveDrawn),
          alpha: stored && liveDrawn ? 0.7 : 1,
          points: { show: props.display.showPoints && !stored, size: 4, fill: stroke, stroke },
        }
      }),
    ],
    plugins: [
      markerPlugin(t),
      annotationsPlugin(annotationOverlay, annotationAxes(), () => annotationTheme(t === THEME.dark), interactive),
    ],
    cursor: interactive ? { drag: { x: true, ...DRAG_RESTING } } : { show: false },
    legend: { show: false },
    hooks: interactive
      ? {
          setScale: [(u: uPlot) => noteScale(u)],
          setSelect: [(u: uPlot) => noteZoomGesture(u)],
        }
      : {},
  }
}

function dataOf(): uPlot.AlignedData {
  const { x, columns } = series.value
  return [x, ...columns.map((c) => c.data)] as unknown as uPlot.AlignedData
}

function blankData(): uPlot.AlignedData {
  return [[], ...series.value.columns.map(() => [])] as unknown as uPlot.AlignedData
}

/** The chart as a PNG in the light theme, whatever the screen's -- see FrequencyResponseChart.exportPng. */
async function exportPng({ width, height, captureZoom = false, primaryLabel }: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header

  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${plotHeight}px;pointer-events:none`
  document.body.appendChild(host)

  const w = captureZoom && plot.value ? (currentWindow() ?? window_.value) : window_.value
  const meta = monitorMetric(props.display.metric)

  let u: uPlot | null = null
  try {
    u = new uPlot(buildOptions(width, plotHeight, exportGridTheme(THEME.light), false), blankData(), host)
    u.setData(dataOf())
    u.setScale('x', { min: w.xMin, max: w.xMax })
    u.setScale('y', { min: w.yMin, max: w.yMax })
    await nextPaint()

    const liveDrawn = props.points.length > 0
    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: `Monitor — ${meta.label} against time`,
      legend: series.value.columns.map((c) => ({
        label: c.run === 'live' && primaryLabel ? `${primaryLabel} · ${c.channel === 'left' ? 'L' : 'R'}` : columnLabel(c),
        color: lines.color(`curve.${c.channel}`, false),
        dash: dashOf(c, liveDrawn),
      })),
    })
  } finally {
    u?.destroy()
    host.remove()
  }
}

/** A window from a zoom or Set axis, put on the plot without touching the display. */
function zoomTo(w: { xMin: number; xMax: number; yMin: number; yMax: number }) {
  const u = plot.value
  if (!u) return
  u.setScale('x', { min: w.xMin, max: w.xMax })
  u.setScale('y', { min: w.yMin, max: w.yMax })
}

defineExpose({ exportPng, currentWindow, resetZoom, zoomTo })

function rebuild() {
  const el = container.value
  if (!el) return

  plot.value?.destroy()
  const width = el.getBoundingClientRect().width || 600
  plot.value = new uPlot(buildOptions(width, chartHeight.value, theme(), true), blankData(), el)
  attachAnnotationListeners(plot.value, annotationOverlay)
  syncBoxDragMode(plot.value, annotationOverlay.armedForBox.value, DRAG_RESTING)
  plot.value.over.addEventListener('dblclick', resetZoom)
  refresh()
}

function refresh() {
  const p = plot.value
  if (!p) return

  // The window put back explicitly: a zoom survives the next reading, the fitted window follows it.
  const zoom = zoomed.value ? currentWindow() : null
  p.setData(dataOf(), false)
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
  view: () => MONITOR_ANNOTATION_VIEW,
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: () => (plot.value ? cssAnnotationPlot(plot.value, annotationAxes()) : null),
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

// Series, axes, labels and line widths are baked in at construction; new readings are a setData.
// The time unit is in the key too: a run growing past three minutes relabels the axis in minutes.
watch(
  [
    isDark,
    layoutKey,
    lines.key,
    () => props.display.thickLines,
    () => props.display.showPoints,
    () => props.display.metric,
    () => props.display.metric2,
    () => timeUnitFor(window_.value.xMax).unit,
    () => props.points.length > 0,
  ],
  rebuild,
)
watch([() => props.points, () => props.overlays], refresh)
// A new window from the Range item replaces any zoom, as on every other chart.
watch(
  () => [props.display.yAuto, props.display.yTop, props.display.yBottom],
  () => resetZoom(),
)
</script>

<template>
  <section ref="root" class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-1 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack, back: zoomBack, reset: resetZoom, root, currentWindow }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-1 px-3 pb-3' : 'contents'">
      <div v-if="!props.chrome" class="min-h-6 text-xs text-neutral-500 dark:text-neutral-400">Monitor</div>
      <div class="relative" :class="annotationArmed ? 'cursor-crosshair' : ''">
        <div ref="container" class="w-full" data-monitor-plot></div>
        <ChartAnnotationOverlay :controller="annotationOverlay" />
      </div>
    </div>
  </section>
</template>
