<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import type { InputNoiseCurves } from '../api/client'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, nextPaint, type ChartExportOptions } from '../charts/exportChart'
import { exportGridTheme } from '../charts/palette'
import { useAppTheme } from '../composables/useAppTheme'
import type { OverlayEntry } from '../composables/useMeasurements'
import { useZoomBounds } from '../composables/useZoomBounds'
import { useChartLines } from '../composables/useChartLines'
import type { LineStyleOverrides } from '../charts/lineStyles'
import { freqAxis } from '../freqAxis'
import type { InputNoiseDisplay } from '../inputNoise/display'
import { densityWindow, gainWindow, inputNoiseChartSeries, type InputNoiseColumn, type InputNoiseRun } from '../inputNoise/series'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { INPUT_NOISE_ANNOTATION_VIEW } from '../charts/annotationViews'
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
 * An input-noise run against frequency: the density -- referred to the input or as it came out,
 * in dBV/√Hz or nV/√Hz -- for each input on the left axis, the analyzer's floor dotted beside it,
 * and the gain the density was divided by on the right. Every ticked stored run in its own dash.
 *
 * <p><b>nV/√Hz is drawn on a log axis</b>, a density being read in decades; dBV/√Hz on a linear
 * one, being a logarithm already. The Range item's window is in dBV/√Hz whatever the unit, and
 * converted here, so switching the unit keeps the window.</p>
 */
const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

const props = withDefaults(defineProps<{
  /** Drawn inside the screen's chart card (InputNoiseChartChrome, through the `chrome` slot). */
  chrome?: boolean
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  curves: InputNoiseCurves | null
  overlays: OverlayEntry[]
  display: Readonly<InputNoiseDisplay>
  /** The measurement's own line styles; absent on screen, where the store's are read. A report passes its type's. */
  lineStyleOverrides?: LineStyleOverrides
}>(), { chrome: false, annotationNumbers: true })

// The line colours and dashes (charts/lineStyles.ts): each input's `curve.left`/`curve.right`, the
// gain's `noise.gain`, the analyzer floor's `noise.floor`, a stored run's `curve.run.N`.
const lines = useChartLines(() => props.lineStyleOverrides)

const { isDark } = useAppTheme()

const root = ref<HTMLElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const chartHeight = useResultChartHeight(root, container)
const plot = shallowRef<uPlot | null>(null)

const THEME = {
  dark: { axis: '#a3a3a3', grid: '#404040', gridWidth: 1 },
  light: { axis: '#525252', grid: '#e5e5e5', gridWidth: 1 },
} as const

type Theme = (typeof THEME)[keyof typeof THEME]

function theme(): Theme {
  return isDark.value ? THEME.dark : THEME.light
}

/** The stored results this chart draws: the caller has filtered them to this screen. */
const storedRuns = computed(() =>
  props.overlays.filter((o) => o.inputNoise != null).map((o) => ({ id: o.id, name: o.detail.name, curves: o.inputNoise!.curves })),
)

const runs = computed<InputNoiseRun[]>(() => [
  ...(props.curves ? [{ run: 'live' as const, curves: props.curves }] : []),
  ...storedRuns.value.map((r) => ({ run: r.id, curves: r.curves })),
])

const series = computed(() => inputNoiseChartSeries(runs.value, props.display))

const layoutKey = computed(() => series.value.columns.map((c) => `${c.run}:${c.channel}:${c.kind}`).join('|'))

const hasGain = computed(() => series.value.columns.some((c) => c.kind === 'gain'))

const window_ = computed(() => {
  const y = densityWindow(series.value.columns, props.display)
  return { xMin: props.display.freqFromHz, xMax: props.display.freqToHz, yMin: y.min, yMax: y.max }
})

const y2Window = computed(() => gainWindow(series.value.columns))

const { zoomed, noteScale, resetZoom, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot.value,
  () => window_.value,
)

const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

function annotationAxes(): UplotAnnotationAxes {
  return { x: { quantity: 'hz' }, y: { quantity: props.display.unit === 'nv' ? 'nvPerRootHz' : 'noiseDensity' } }
}

function densityLabel(): string {
  const what = props.display.trace === 'input' ? 'Input-referred noise' : 'Output noise'
  return `${what} (${props.display.unit === 'nv' ? 'nV/√Hz' : 'dBV/√Hz'})`
}

function columnLabel(c: InputNoiseColumn): string {
  const name = c.run === 'live' ? 'This run' : (storedRuns.value.find((r) => r.id === c.run)?.name ?? 'Stored')
  const what = c.kind === 'gain' ? 'gain' : c.kind === 'floor' ? 'analyzer floor' : props.display.trace === 'input' ? 'input noise' : 'output noise'
  return `${name} · ${c.channel === 'left' ? 'L' : 'R'} · ${what}`
}

/** A tick on the nV/√Hz axis: 1, 2, 5, 10 ... as plain figures, below 1 with two significant ones. uPlot hands a log axis null for a split it leaves unlabelled. */
function formatNvTick(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return ''
  return v >= 1 ? String(+v.toPrecision(3)) : String(+v.toPrecision(2))
}

function dashOf(c: InputNoiseColumn, liveDrawn: boolean): number[] | undefined {
  if (c.kind === 'floor') return lines.dash('noise.floor')
  if (c.kind === 'gain') return lines.dash('noise.gain')
  const role = `curve.${c.channel}`
  if (c.run === 'live') return lines.dash(role)
  return lines.runDash(props.overlays, c.run, liveDrawn, role)
}

function inkOf(c: InputNoiseColumn, dark: boolean): string {
  return lines.color(c.kind === 'floor' ? 'noise.floor' : `curve.${c.channel}`, dark)
}

function buildOptions(width: number, height: number, t: Theme, interactive: boolean): uPlot.Options {
  const lineWidth = props.display.thickLines ? 2 : 1
  const liveDrawn = props.curves != null
  // The screen's theme on screen; an export is always light.
  const dark = interactive && isDark.value
  const nv = props.display.unit === 'nv'

  return {
    width,
    height,
    scales: {
      x: { time: false, distr: 3, log: 10, auto: false, range: (_u, min, max) => [min ?? window_.value.xMin, max ?? window_.value.xMax] },
      y: nv
        ? { distr: 3, log: 10, auto: false, range: (_u, min, max) => [min ?? window_.value.yMin, max ?? window_.value.yMax] }
        : { auto: false, range: (_u, min, max) => [min ?? window_.value.yMin, max ?? window_.value.yMax] },
      y2: { auto: false, range: () => [y2Window.value.min, y2Window.value.max] },
    },
    axes: [
      {
        ...freqAxis(),
        label: 'Frequency (Hz)',
        stroke: t.axis,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
      },
      {
        label: densityLabel(),
        size: 72,
        stroke: t.axis,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
        ...(nv ? { values: (_u: uPlot, splits: (number | null)[]) => splits.map(formatNvTick) } : {}),
      },
      ...(hasGain.value
        ? [{
            scale: 'y2',
            side: 1,
            label: 'Gain (dB)',
            size: 60,
            stroke: t.axis,
            grid: { show: false },
            ticks: { stroke: t.grid, width: t.gridWidth },
          }]
        : []),
    ],
    series: [
      { label: 'Frequency (Hz)' },
      ...series.value.columns.map((c) => {
        const stroke = inkOf(c, dark)
        const stored = c.run !== 'live'
        return {
          label: columnLabel(c),
          scale: c.kind === 'gain' ? 'y2' : 'y',
          stroke,
          width: c.kind === 'density' ? lineWidth : 1,
          spanGaps: true,
          dash: dashOf(c, liveDrawn),
          alpha: stored && liveDrawn ? 0.7 : 1,
          points: { show: c.kind === 'gain' && !stored, size: 4, fill: stroke, stroke },
        }
      }),
    ],
    plugins: [annotationsPlugin(annotationOverlay, annotationAxes(), () => annotationTheme(t === THEME.dark), interactive)],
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

  let u: uPlot | null = null
  try {
    u = new uPlot(buildOptions(width, plotHeight, exportGridTheme(THEME.light), false), blankData(), host)
    u.setData(dataOf())
    u.setScale('x', { min: w.xMin, max: w.xMax })
    u.setScale('y', { min: w.yMin, max: w.yMax })
    u.setScale('y2', { min: y2Window.value.min, max: y2Window.value.max })
    await nextPaint()

    const liveDrawn = props.curves != null
    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: `Input-referred noise — ${densityLabel()}`,
      legend: series.value.columns.map((c) => ({
        label: c.run === 'live' && primaryLabel ? `${primaryLabel} · ${columnLabel(c).split(' · ').slice(1).join(' · ')}` : columnLabel(c),
        color: inkOf(c, false),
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

  // The window put back explicitly -- a uPlot x scale is handed the data's own span, never null.
  const zoom = zoomed.value ? currentWindow() : null
  p.setData(dataOf(), false)
  const w = zoom ?? window_.value
  p.setScale('x', { min: w.xMin, max: w.xMax })
  p.setScale('y', { min: w.yMin, max: w.yMax })
  // The gain axis fits itself on every refresh: a scale with auto off keeps whatever range it was
  // last given, so the gain points arriving one by one would otherwise stay on the first window.
  p.setScale('y2', { min: y2Window.value.min, max: y2Window.value.max })
}

let observer: ResizeObserver | null = null

function fit() {
  const el = container.value
  if (el && plot.value) plot.value.setSize({ width: el.getBoundingClientRect().width, height: chartHeight.value })
}
watch(chartHeight, fit)

const annotationOverlay = useAnnotationOverlay({
  view: () => INPUT_NOISE_ANNOTATION_VIEW,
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

// Series, axes and line styles are baked in at construction; new curves are a setData.
watch(
  [
    isDark,
    layoutKey,
    lines.key,
    () => props.display.thickLines,
    () => props.display.trace,
    () => props.display.unit,
    () => props.curves != null,
  ],
  rebuild,
)
watch([() => props.curves, () => props.overlays], refresh)
// A new window from the Range item replaces any zoom, as on every other chart.
watch(
  () => [props.display.yAuto, props.display.yTop, props.display.yBottom, props.display.freqFromHz, props.display.freqToHz],
  () => resetZoom(),
)
</script>

<template>
  <section ref="root" class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-1 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack, back: zoomBack, reset: resetZoom, root, currentWindow }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-1 px-3 pb-3' : 'contents'">
      <div v-if="!props.chrome" class="min-h-6 text-xs text-neutral-500 dark:text-neutral-400">Input-referred noise</div>
      <div class="relative" :class="annotationArmed ? 'cursor-crosshair' : ''">
        <div ref="container" class="w-full" data-input-noise-plot></div>
        <ChartAnnotationOverlay :controller="annotationOverlay" />
      </div>
    </div>
  </section>
</template>
