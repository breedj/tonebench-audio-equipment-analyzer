<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, nextPaint, type ChartExportOptions } from '../charts/exportChart'
import type { ZoomWindow } from '../charts/zoomHistory'
import { useAppTheme } from '../composables/useAppTheme'
import { useZoomBounds } from '../composables/useZoomBounds'
import { mergeGrids } from '../charts/chartGrid'
import { resampleImpulse } from '../measurements/impulseOverlay'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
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
import { exportGridTheme } from '../charts/palette'
import { useChartLines } from '../composables/useChartLines'
import type { LineStyleOverrides } from '../charts/lineStyles'

/**
 * The impulse screen's two analysis views — the step response and the energy decay — on a linear
 * time axis from the impulse. One chart for both: each is one curve per run on screen (the live run,
 * then every ticked History item in its own dash), which is exactly what a curve chart draws and a
 * decay surface cannot. The impulse chart beside it is not reused, being built round the impulse's
 * own volts and its own notes.
 *
 * <p>Every curve is resampled onto the union of their columns, null outside its own span, so a
 * shorter stored decay stops where it stops rather than being drawn flat to the edge.</p>
 */
export interface AnalysisCurve {
  key: string
  label: string
  /** Seconds from the impulse peak. */
  timeS: readonly number[]
  values: readonly number[]
  /** Each column's minimum, where the curve is a decimated waveform; drawn as a band under it. */
  minValues?: readonly number[]
  /**
   * The run's dash, resolved by the caller (`impulse.run.N` for a stored run; `[]` is solid). Absent
   * is the `impulse.trace` line's own style, which is what the live run and a report's one curve take.
   */
  dash?: number[]
}

/** A straight line over the curves — a reverberation fit, in ms and the y unit. */
export interface AnalysisLine {
  key: string
  label: string
  x: [number, number]
  y: [number, number]
}

const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

const props = withDefaults(defineProps<{
    chrome?: boolean
    annotationNumbers?: boolean
    /** Which of the two this is — its annotation view, and what its axes say. */
    view: 'Step' | 'EnergyDecay'
    curves: AnalysisCurve[]
    lines?: AnalysisLine[]
    thickLines: boolean
    /** The time window, ms from the impulse; null fits the curves. */
    timeFromMs?: number | null
    timeToMs?: number | null
    /** What the chart says while there is nothing to draw. */
    emptyText?: string
    /** The measurement's own line styles: a report passes the printed measurement's; absent reads the store. */
    lineStyleOverrides?: LineStyleOverrides
  }>(), { annotationNumbers: true, lines: () => [], timeFromMs: null, timeToMs: null, emptyText: 'Nothing to draw yet.', lineStyleOverrides: undefined })

const { isDark } = useAppTheme()
const lineStyles = useChartLines(() => props.lineStyleOverrides)
const root = ref<HTMLElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const chartHeight = useResultChartHeight(root, container)
const plot = shallowRef<uPlot | null>(null)

// The curve and the fit are the `impulse.trace` and `impulse.fit` line roles (charts/lineStyles.ts);
// the marker is not a line.
const THEME = {
  dark: { axis: '#a3a3a3', grid: '#404040', gridWidth: 1, marker: '#f59e0b' },
  light: { axis: '#525252', grid: '#e5e5e5', gridWidth: 1, marker: '#b45309' },
} as const
type Theme = { axis: string; grid: string; gridWidth: number; marker: string; trace: string; fit: string; dark: boolean }
/** A palette with the two lines' colours resolved: a new object, so `dark` says which one it is. */
function styled(dark: boolean): Theme {
  return {
    ...(dark ? THEME.dark : THEME.light),
    trace: lineStyles.color('impulse.trace', dark),
    fit: lineStyles.color('impulse.fit', dark),
    dark,
  }
}
const theme = (): Theme => styled(isDark.value)

const yLabel = computed(() => (props.view === 'Step' ? 'Step (V/V)' : 'Energy decay (dB)'))

/** Every curve and line on one time grid, in ms. */
const series = computed(() => {
  const curveMs = props.curves.map((c) => c.timeS.map((t) => t * 1000))
  const lineMs = props.lines.map((l) => l.x)
  const grid = Array.from(mergeGrids(curveMs[0] ?? [], [...curveMs.slice(1), ...lineMs]))
  return {
    timeMs: grid,
    curves: props.curves.map((c, i) => resampleImpulse(curveMs[i], [...c.values], grid)),
    band: props.curves[0]?.minValues
      ? resampleImpulse(curveMs[0], [...props.curves[0].minValues], grid)
      : null,
    lines: props.lines.map((l) => resampleImpulse(l.x, l.y, grid)),
  }
})

/** The window when nothing is zoomed: the props' time window or the curves' span, and the values' span. */
const fitWindow = computed(() => {
  const { timeMs, curves, band } = series.value
  let xMin = props.timeFromMs ?? timeMs[0] ?? 0
  let xMax = props.timeToMs ?? timeMs[timeMs.length - 1] ?? 1
  if (!(xMax > xMin)) xMax = xMin + 1

  let lo = Number.POSITIVE_INFINITY
  let hi = Number.NEGATIVE_INFINITY
  const note = (v: number | null, t: number) => {
    if (v === null || !Number.isFinite(v) || t < xMin || t > xMax) return
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  for (const c of curves) c.forEach((v, i) => note(v, timeMs[i]))
  band?.forEach((v, i) => note(v, timeMs[i]))

  if (props.view === 'EnergyDecay') {
    // 0 dB is the decay's own start, so the top is fixed; the bottom follows the deepest curve, as
    // far as a reader could want and no further.
    const bottom = Number.isFinite(lo) ? Math.max(-120, Math.floor((lo - 5) / 10) * 10) : -60
    return { xMin, xMax, yMin: bottom, yMax: 5 }
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { xMin, xMax, yMin: -0.2, yMax: 1.2 }
  const pad = (hi - lo) * 0.08 || 0.1
  return { xMin, xMax, yMin: lo - pad, yMax: hi + pad }
})

const { zoomed, noteScale, resetZoom, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot.value,
  () => fitWindow.value,
)

/** Set axis on these two views is a zoom of this chart: neither has a window stored with the measurement. */
function zoomTo(w: ZoomWindow) {
  const u = plot.value
  if (!u) return
  const now = currentWindow()
  if (Number.isFinite(w.xMin) && Number.isFinite(w.xMax) && w.xMax > w.xMin) u.setScale('x', { min: w.xMin, max: w.xMax })
  if (Number.isFinite(w.yMin) && Number.isFinite(w.yMax) && w.yMax > w.yMin) u.setScale('y', { min: w.yMin, max: w.yMax })
  if (now) noteZoomGesture(u)
}

const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

function minMaxBandPlugin(t: Theme): uPlot.Plugin {
  return {
    hooks: {
      drawAxes: [
        (u) => {
          const { band, curves, timeMs } = series.value
          if (!band || curves.length === 0) return
          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()
          const path = new Path2D()
          for (let i = 0; i < timeMs.length; i++) {
            const lo = band[i]
            const hi = curves[0][i]
            if (lo === null || hi === null) continue
            const x = u.valToPos(timeMs[i], 'x', true)
            path.moveTo(x, u.valToPos(lo, 'y', true))
            path.lineTo(x, u.valToPos(hi, 'y', true))
          }
          ctx.strokeStyle = t.trace
          ctx.globalAlpha = 0.35
          ctx.lineWidth = 1
          ctx.stroke(path)
          ctx.restore()
        },
      ],
    },
  }
}

/** The impulse's own time, and on the step view the settled level a reader compares against. */
function markerPlugin(t: Theme): uPlot.Plugin {
  return {
    hooks: {
      drawAxes: [
        (u) => {
          const ctx = u.ctx
          ctx.save()
          ctx.setLineDash([4, 4])
          ctx.strokeStyle = t.marker
          ctx.lineWidth = 1
          const x = u.valToPos(0, 'x', true)
          if (x >= u.bbox.left && x <= u.bbox.left + u.bbox.width) {
            ctx.beginPath()
            ctx.moveTo(x, u.bbox.top)
            ctx.lineTo(x, u.bbox.top + u.bbox.height)
            ctx.stroke()
          }
          ctx.restore()
        },
      ],
    },
  }
}

function buildOptions(width: number, height: number, t: Theme, interactive: boolean): uPlot.Options {
  const w = props.thickLines ? 2 : 1
  return {
    width,
    height,
    scales: {
      x: { time: false, auto: false, range: (_u, min, max) => [min ?? fitWindow.value.xMin, max ?? fitWindow.value.xMax] },
      y: { auto: false, range: (_u, min, max) => [min ?? fitWindow.value.yMin, max ?? fitWindow.value.yMax] },
    },
    axes: [
      { label: 'Time (ms)', stroke: t.axis, grid: { stroke: t.grid, width: t.gridWidth }, ticks: { stroke: t.grid, width: t.gridWidth } },
      { label: yLabel.value, size: 64, stroke: t.axis, grid: { stroke: t.grid, width: t.gridWidth }, ticks: { stroke: t.grid, width: t.gridWidth } },
    ],
    series: [
      { label: 'Time (ms)' },
      ...props.curves.map((c) => ({
        label: c.label,
        stroke: t.trace,
        width: w,
        dash: c.dash ?? lineStyles.dash('impulse.trace'),
        points: { show: false },
        alpha: c.dash !== undefined && props.curves.length > 1 ? 0.75 : 1,
      })),
      ...props.lines.map((l) => ({ label: l.label, stroke: t.fit, width: 1, dash: lineStyles.dash('impulse.fit'), points: { show: false } })),
    ],
    plugins: [
      minMaxBandPlugin(t),
      markerPlugin(t),
      annotationsPlugin(annotationOverlay, ANNOTATION_AXES.value, () => annotationTheme(t.dark), interactive),
    ],
    cursor: interactive ? { drag: { x: true, ...DRAG_RESTING } } : { show: false },
    legend: { show: false },
    hooks: interactive
      ? { setScale: [(u: uPlot) => noteScale(u)], setSelect: [(u: uPlot) => noteZoomGesture(u)] }
      : {},
  }
}

function dataOf(): uPlot.AlignedData {
  const { timeMs, curves, lines } = series.value
  return [timeMs, ...curves, ...lines] as unknown as uPlot.AlignedData
}

async function exportPng({ width, height, captureZoom = false }: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${plotHeight}px;pointer-events:none`
  document.body.appendChild(host)
  const live = plot.value
  const win =
    captureZoom && live?.scales.x.min != null && live.scales.y.min != null
      ? { xMin: live.scales.x.min!, xMax: live.scales.x.max!, yMin: live.scales.y.min!, yMax: live.scales.y.max! }
      : fitWindow.value
  let u: uPlot | null = null
  try {
    const blank = [[], ...props.curves.map(() => []), ...props.lines.map(() => [])] as unknown as uPlot.AlignedData
    u = new uPlot(buildOptions(width, plotHeight, exportGridTheme(styled(false)), false), blank, host)
    u.setData(dataOf())
    u.setScale('x', { min: win.xMin, max: win.xMax })
    u.setScale('y', { min: win.yMin, max: win.yMax })
    await nextPaint()
    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: props.view === 'Step' ? 'Step response' : 'Energy decay (Schroeder)',
      legend: [
        ...props.curves.map((c) => ({ label: c.label, color: lineStyles.color('impulse.trace', false), dash: c.dash ?? lineStyles.dash('impulse.trace') })),
        ...props.lines.map((l) => ({ label: l.label, color: lineStyles.color('impulse.fit', false), dash: lineStyles.dash('impulse.fit') })),
      ],
    })
  } finally {
    u?.destroy()
    host.remove()
  }
}

defineExpose({ exportPng, zoomTo, resetZoom })

function rebuild() {
  const el = container.value
  if (!el) return
  plot.value?.destroy()
  const width = el.getBoundingClientRect().width || 600
  const blank = [[], ...props.curves.map(() => []), ...props.lines.map(() => [])] as unknown as uPlot.AlignedData
  plot.value = new uPlot(buildOptions(width, chartHeight.value, theme(), true), blank, el)
  attachAnnotationListeners(plot.value, annotationOverlay)
  syncBoxDragMode(plot.value, annotationOverlay.armedForBox.value, DRAG_RESTING)
  plot.value.over.addEventListener('dblclick', resetZoom)
  refresh()
}

function refresh() {
  const p = plot.value
  if (!p) return
  p.setData(dataOf())
  // Empty construction, then setData, then the window: what makes the x axis honour the window
  // rather than the data's own span (see the uPlot x-scale note in CLAUDE.md).
  p.setScale('x', { min: fitWindow.value.xMin, max: fitWindow.value.xMax })
  p.setScale('y', { min: fitWindow.value.yMin, max: fitWindow.value.yMax })
}

function fit() {
  const el = container.value
  if (el && plot.value) plot.value.setSize({ width: el.getBoundingClientRect().width, height: chartHeight.value })
}
watch(chartHeight, fit)

/** Time in ms across; the step in V/V or the decay in dB up — quantities of their own, so a note is not redrawn on another view. */
const ANNOTATION_AXES = computed<UplotAnnotationAxes>(() => ({
  x: { quantity: 'ms' },
  y: { quantity: props.view === 'Step' ? 'stepRatio' : 'decayDb' },
}))

const annotationOverlay = useAnnotationOverlay({
  view: () => props.view,
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: () => (plot.value ? cssAnnotationPlot(plot.value, ANNOTATION_AXES.value) : null),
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

let observer: ResizeObserver | null = null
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

// Series are baked in at construction: a change in how many there are, or in the view, rebuilds.
watch(
  [
    isDark,
    () => props.view,
    () => props.thickLines,
    () => props.curves.map((c) => `${c.key}:${(c.dash ?? []).join('.')}`).join(','),
    () => props.lines.map((l) => l.key).join(','),
    () => lineStyles.key.value,
  ],
  rebuild,
)
watch([() => props.curves, () => props.lines, () => props.timeFromMs, () => props.timeToMs], refresh)
</script>

<template>
  <section ref="root" class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-1 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack, back: zoomBack, reset: resetZoom, root, currentWindow }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-1 px-3 pb-3' : 'contents'">
      <div v-if="!props.chrome" class="min-h-6 text-xs text-neutral-500 dark:text-neutral-400">
        {{ props.view === 'Step' ? 'Step response' : 'Energy decay (Schroeder)' }}
      </div>
      <div class="relative" :class="annotationArmed ? 'cursor-crosshair' : ''">
        <div ref="container" class="w-full"></div>
        <ChartAnnotationOverlay :controller="annotationOverlay" />
        <p
          v-if="props.curves.length === 0"
          class="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-neutral-500 dark:text-neutral-400"
        >
          {{ props.emptyText }}
        </p>
      </div>
    </div>
  </section>
</template>
