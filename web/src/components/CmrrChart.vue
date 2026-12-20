<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import type { CmrrCurves } from '../api/client'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, nextPaint, type ChartExportOptions } from '../charts/exportChart'
import { exportGridTheme } from '../charts/palette'
import { useAppTheme } from '../composables/useAppTheme'
import type { OverlayEntry } from '../composables/useMeasurements'
import { useZoomBounds } from '../composables/useZoomBounds'
import { useChartLines } from '../composables/useChartLines'
import type { LineStyleOverrides } from '../charts/lineStyles'
import { freqAxis } from '../freqAxis'
import type { CmrrDisplay } from '../cmrr/display'
import { cmrrChartSeries, cmrrWindow, type CmrrColumn, type CmrrRun } from '../cmrr/series'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { CMRR_ANNOTATION_VIEW } from '../charts/annotationViews'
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
 * A CMRR run against frequency: the rejection -- differential gain less common-mode gain, larger
 * is better -- for each input, or the two gains it is the difference of. A point whose common-mode
 * reading sat at the analyzer's floor is a lower bound and is ringed: the line through it is what
 * the run could see, not what the DUT does. Every ticked stored run in its own dash.
 */
const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

const props = withDefaults(defineProps<{
  /** Drawn inside the screen's chart card (CmrrChartChrome, through the `chrome` slot). */
  chrome?: boolean
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  curves: CmrrCurves | null
  overlays: OverlayEntry[]
  display: Readonly<CmrrDisplay>
  /** The measurement's own line styles; absent on screen, where the store's are read. A report passes its type's. */
  lineStyleOverrides?: LineStyleOverrides
}>(), { chrome: false, annotationNumbers: true })

// The line colours and dashes (charts/lineStyles.ts): each input's `curve.left`/`curve.right`, the
// common-mode gain's `cmrr.commonMode`, a stored run's `curve.run.N`.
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
  props.overlays.filter((o) => o.cmrr != null).map((o) => ({ id: o.id, name: o.detail.name, curves: o.cmrr!.curves })),
)

const runs = computed<CmrrRun[]>(() => [
  ...(props.curves ? [{ run: 'live' as const, curves: props.curves }] : []),
  ...storedRuns.value.map((r) => ({ run: r.id, curves: r.curves })),
])

const series = computed(() => cmrrChartSeries(runs.value, props.display))

const layoutKey = computed(() => series.value.columns.map((c) => `${c.run}:${c.channel}:${c.kind}`).join('|'))

const window_ = computed(() => {
  const y = cmrrWindow(series.value.columns, props.display)
  return { xMin: props.display.freqFromHz, xMax: props.display.freqToHz, yMin: y.min, yMax: y.max }
})

const { zoomed, noteScale, resetZoom, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot.value,
  () => window_.value,
)

const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

function annotationAxes(): UplotAnnotationAxes {
  return { x: { quantity: 'hz' }, y: { quantity: props.display.trace === 'cmrr' ? 'cmrrDb' : 'db' } }
}

function axisLabel(): string {
  return props.display.trace === 'cmrr' ? 'CMRR (dB)' : 'Gain (dB)'
}

function columnLabel(c: CmrrColumn): string {
  const name = c.run === 'live' ? 'This run' : (storedRuns.value.find((r) => r.id === c.run)?.name ?? 'Stored')
  const what = c.kind === 'cmrr' ? 'CMRR' : c.kind === 'bound' ? 'at the floor (≥)' : c.kind === 'differential' ? 'differential gain' : 'common-mode gain'
  return `${name} · ${c.channel === 'left' ? 'L' : 'R'} · ${what}`
}

function dashOf(c: CmrrColumn, liveDrawn: boolean): number[] | undefined {
  if (c.kind === 'commonMode') return lines.dash('cmrr.commonMode')
  const role = `curve.${c.channel}`
  if (c.run === 'live') return lines.dash(role)
  return lines.runDash(props.overlays, c.run, liveDrawn, role)
}

function inkOf(c: CmrrColumn, dark: boolean): string {
  return lines.color(`curve.${c.channel}`, dark)
}

function buildOptions(width: number, height: number, t: Theme, interactive: boolean): uPlot.Options {
  const lineWidth = props.display.thickLines ? 2 : 1
  const liveDrawn = props.curves != null
  // The screen's theme on screen; an export is always light.
  const dark = interactive && isDark.value

  return {
    width,
    height,
    scales: {
      x: { time: false, distr: 3, log: 10, auto: false, range: (_u, min, max) => [min ?? window_.value.xMin, max ?? window_.value.xMax] },
      y: { auto: false, range: (_u, min, max) => [min ?? window_.value.yMin, max ?? window_.value.yMax] },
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
        label: axisLabel(),
        size: 60,
        stroke: t.axis,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
      },
    ],
    series: [
      { label: 'Frequency (Hz)' },
      ...series.value.columns.map((c) => {
        const stroke = inkOf(c, dark)
        const stored = c.run !== 'live'
        if (c.kind === 'bound') {
          // A lower bound is a ring on the point, never a line of its own: the CMRR line already passes through it.
          return {
            label: columnLabel(c),
            stroke,
            width: 0,
            paths: () => null,
            points: { show: true, size: 9, width: 1.5, fill: 'transparent', stroke },
          }
        }
        return {
          label: columnLabel(c),
          stroke,
          width: c.kind === 'commonMode' ? 1.5 : lineWidth,
          spanGaps: true,
          dash: dashOf(c, liveDrawn),
          alpha: stored && liveDrawn ? 0.7 : 1,
          points: { show: !stored, size: 4, fill: stroke, stroke },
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
    await nextPaint()

    const liveDrawn = props.curves != null
    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: props.display.trace === 'cmrr' ? 'Common-mode rejection' : 'Differential and common-mode gain',
      legend: series.value.columns
        .filter((c) => c.kind !== 'bound')
        .map((c) => ({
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
}

let observer: ResizeObserver | null = null

function fit() {
  const el = container.value
  if (el && plot.value) plot.value.setSize({ width: el.getBoundingClientRect().width, height: chartHeight.value })
}
watch(chartHeight, fit)

const annotationOverlay = useAnnotationOverlay({
  view: () => CMRR_ANNOTATION_VIEW,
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
watch([isDark, layoutKey, lines.key, () => props.display.thickLines, () => props.display.trace, () => props.curves != null], rebuild)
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
      <div v-if="!props.chrome" class="min-h-6 text-xs text-neutral-500 dark:text-neutral-400">Common-mode rejection</div>
      <div class="relative" :class="annotationArmed ? 'cursor-crosshair' : ''">
        <div ref="container" class="w-full" data-cmrr-plot></div>
        <ChartAnnotationOverlay :controller="annotationOverlay" />
      </div>
    </div>
  </section>
</template>
