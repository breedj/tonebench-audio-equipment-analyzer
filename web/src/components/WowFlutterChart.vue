<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import type { WowFlutterChannel } from '../api/client'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, nextPaint, type ChartExportOptions } from '../charts/exportChart'
import { exportGridTheme } from '../charts/palette'
import { useAppTheme } from '../composables/useAppTheme'
import type { OverlayEntry } from '../composables/useMeasurements'
import { useZoomBounds } from '../composables/useZoomBounds'
import { useChartLines } from '../composables/useChartLines'
import type { LineStyleOverrides } from '../charts/lineStyles'
import { freqAxis } from '../freqAxis'
import { RPM_HZ, type WowFlutterDisplay } from '../wowFlutter/display'
import { wowFlutterChartSeries, wowFlutterWindow, type WowFlutterColumn, type WowFlutterRun } from '../wowFlutter/series'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { FLUTTER_SPECTRUM_ANNOTATION_VIEW, WOW_FLUTTER_ANNOTATION_VIEW } from '../charts/annotationViews'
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
 * A wow and flutter run, two ways: the speed deviation against time -- each input a band from its
 * lowest to its highest reading per column, weighted or not -- or the spectrum of that deviation,
 * with the turntable's rotation and its harmonics marked where the display names a speed. Every
 * ticked stored run in its own dash.
 */
const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

const props = withDefaults(defineProps<{
  /** Drawn inside the screen's chart card (WowFlutterChartChrome, through the `chrome` slot). */
  chrome?: boolean
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  left: WowFlutterChannel | null
  right: WowFlutterChannel | null
  overlays: OverlayEntry[]
  display: Readonly<WowFlutterDisplay>
  /** The measurement's own line styles; absent on screen, where the store's are read. A report passes its type's. */
  lineStyleOverrides?: LineStyleOverrides
}>(), { chrome: false, annotationNumbers: true })

// The line colours and dashes (charts/lineStyles.ts): each input's `curve.left`/`curve.right`, a
// stored run's `curve.run.N`.
const lines = useChartLines(() => props.lineStyleOverrides)

const { isDark } = useAppTheme()

const root = ref<HTMLElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const chartHeight = useResultChartHeight(root, container)
const plot = shallowRef<uPlot | null>(null)

const THEME = {
  dark: { axis: '#a3a3a3', grid: '#404040', gridWidth: 1, marker: '#a78bfa' },
  light: { axis: '#525252', grid: '#e5e5e5', gridWidth: 1, marker: '#7c3aed' },
} as const

type Theme = (typeof THEME)[keyof typeof THEME]

function theme(): Theme {
  return isDark.value ? THEME.dark : THEME.light
}

const live = computed(() => props.left != null || props.right != null)
const spectrum = computed(() => props.display.view === 'spectrum')

/** The stored results this chart draws: the caller has filtered them to this screen. */
const storedRuns = computed(() =>
  props.overlays.filter((o) => o.wowFlutter != null).map((o) => ({ id: o.id, name: o.detail.name, result: o.wowFlutter! })),
)

const runs = computed<WowFlutterRun[]>(() => [
  ...(live.value ? [{ run: 'live' as const, left: props.left, right: props.right }] : []),
  ...storedRuns.value.map((r) => ({ run: r.id, left: r.result.left, right: r.result.right })),
])

const series = computed(() => wowFlutterChartSeries(runs.value, props.display))

const layoutKey = computed(() => series.value.columns.map((c) => `${c.run}:${c.channel}:${c.kind}`).join('|'))

const window_ = computed(() => wowFlutterWindow(series.value.x, series.value.columns, props.display))

const { zoomed, noteScale, resetZoom, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot.value,
  () => window_.value,
)

const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

function annotationAxes(): UplotAnnotationAxes {
  return spectrum.value
    ? { x: { quantity: 'hz' }, y: { quantity: 'flutterPct' } }
    : { x: { quantity: 'elapsedS' }, y: { quantity: 'flutterPct' } }
}

function columnLabel(c: WowFlutterColumn): string {
  const name = c.run === 'live' ? 'This run' : (storedRuns.value.find((r) => r.id === c.run)?.name ?? 'Stored')
  const what = c.kind === 'spectrum' ? 'spectrum' : c.kind === 'max' ? 'highest' : 'lowest'
  return `${name} · ${c.channel === 'left' ? 'L' : 'R'} · ${what}`
}

function dashOf(c: WowFlutterColumn): number[] | undefined {
  const role = `curve.${c.channel}`
  if (c.run === 'live') return lines.dash(role)
  return lines.runDash(props.overlays, c.run, live.value, role)
}

/** The rotation rate's harmonics inside the window, for the markers. */
function markerFrequencies(): number[] {
  if (!spectrum.value || props.display.rpm === 'none') return []
  const base = RPM_HZ[props.display.rpm]
  return Array.from({ length: 8 }, (_, k) => (k + 1) * base)
}

/** Dashed verticals at the rotation rate and its harmonics, with "1×", "2×" over them. */
function markersPlugin(t: Theme): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u: uPlot) => {
          const marks = markerFrequencies()
          if (marks.length === 0) return
          const ctx = u.ctx
          const { left, top, width, height } = u.bbox
          ctx.save()
          ctx.strokeStyle = t.marker
          ctx.fillStyle = t.marker
          ctx.lineWidth = Math.max(1, devicePixelRatio)
          ctx.setLineDash([4 * devicePixelRatio, 4 * devicePixelRatio])
          ctx.font = `${11 * devicePixelRatio}px system-ui, sans-serif`
          ctx.textAlign = 'center'
          marks.forEach((f, i) => {
            const x = u.valToPos(f, 'x', true)
            if (x < left || x > left + width) return
            ctx.beginPath()
            ctx.moveTo(x, top)
            ctx.lineTo(x, top + height)
            ctx.stroke()
            ctx.fillText(`${i + 1}×`, x, top + 12 * devicePixelRatio)
          })
          ctx.restore()
        },
      ],
    },
  }
}

function buildOptions(width: number, height: number, t: Theme, interactive: boolean): uPlot.Options {
  const lineWidth = props.display.thickLines ? 2 : 1
  const columns = series.value.columns
  // The screen's theme on screen; an export is always light.
  const dark = interactive && isDark.value

  // Each min/max pair is filled between: the band is the picture, its two edges the outline.
  const bands: uPlot.Band[] = []
  columns.forEach((c, i) => {
    if (c.kind !== 'max') return
    const min = columns.findIndex((o, j) => j > i && o.kind === 'min' && o.run === c.run && o.channel === c.channel)
    if (min < 0) return
    const stroke = lines.color(`curve.${c.channel}`, dark)
    bands.push({ series: [i + 1, min + 1], fill: `${stroke}${c.run === 'live' ? '55' : '22'}` })
  })

  return {
    width,
    height,
    scales: spectrum.value
      ? {
          x: { time: false, distr: 3, log: 10, auto: false, range: (_u, min, max) => [min ?? window_.value.xMin, max ?? window_.value.xMax] },
          y: { auto: false, range: (_u, min, max) => [min ?? window_.value.yMin, max ?? window_.value.yMax] },
        }
      : {
          x: { time: false, auto: false, range: (_u, min, max) => [min ?? window_.value.xMin, max ?? window_.value.xMax] },
          y: { auto: false, range: (_u, min, max) => [min ?? window_.value.yMin, max ?? window_.value.yMax] },
        },
    axes: [
      spectrum.value
        ? {
            ...freqAxis(),
            label: 'Frequency of the speed variation (Hz)',
            stroke: t.axis,
            grid: { stroke: t.grid, width: t.gridWidth },
            ticks: { stroke: t.grid, width: t.gridWidth },
          }
        : {
            label: 'Time (s)',
            stroke: t.axis,
            grid: { stroke: t.grid, width: t.gridWidth },
            ticks: { stroke: t.grid, width: t.gridWidth },
          },
      {
        label: spectrum.value ? 'Peak deviation (%)' : props.display.weighted ? 'Weighted deviation (%)' : 'Deviation (%)',
        size: 64,
        stroke: t.axis,
        grid: { stroke: t.grid, width: t.gridWidth },
        ticks: { stroke: t.grid, width: t.gridWidth },
      },
    ],
    series: [
      { label: spectrum.value ? 'Frequency (Hz)' : 'Time (s)' },
      ...columns.map((c) => {
        const stroke = lines.color(`curve.${c.channel}`, dark)
        const stored = c.run !== 'live'
        return {
          label: columnLabel(c),
          stroke,
          width: c.kind === 'spectrum' ? lineWidth : Math.max(1, lineWidth - 0.5),
          spanGaps: false,
          dash: dashOf(c),
          alpha: stored && live.value ? 0.7 : 1,
          points: { show: false },
        }
      }),
    ],
    bands,
    plugins: [markersPlugin(t), annotationsPlugin(annotationOverlay, annotationAxes(), () => annotationTheme(t === THEME.dark), interactive)],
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

    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: spectrum.value ? 'Flutter spectrum' : props.display.weighted ? 'Speed deviation, weighted' : 'Speed deviation',
      legend: series.value.columns
        .filter((c) => c.kind !== 'min')
        .map((c) => ({
          label: (c.run === 'live' && primaryLabel ? `${primaryLabel} · ${c.channel === 'left' ? 'L' : 'R'}` : columnLabel(c)).replace(/ · highest$/, ''),
          color: lines.color(`curve.${c.channel}`, false),
          dash: dashOf(c),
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
  view: () => (spectrum.value ? FLUTTER_SPECTRUM_ANNOTATION_VIEW : WOW_FLUTTER_ANNOTATION_VIEW),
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

// Series, axes, bands and line styles are baked in at construction; new readings are a setData.
watch([isDark, layoutKey, lines.key, () => props.display.thickLines, () => props.display.view, () => props.display.weighted, live], rebuild)
watch([() => props.left, () => props.right, () => props.overlays], refresh)
// The markers are drawn from the display on every paint.
watch(() => props.display.rpm, () => plot.value?.redraw())
// A new window from the Range item replaces any zoom, as on every other chart.
watch(
  () => [props.display.yAuto, props.display.yPercent, props.display.spectrumAuto, props.display.spectrumTopPercent, props.display.freqFromHz, props.display.freqToHz],
  () => resetZoom(),
)
</script>

<template>
  <section ref="root" class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-1 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack, back: zoomBack, reset: resetZoom, root, currentWindow }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-1 px-3 pb-3' : 'contents'">
      <div v-if="!props.chrome" class="min-h-6 text-xs text-neutral-500 dark:text-neutral-400">
        {{ spectrum ? 'Flutter spectrum' : props.display.weighted ? 'Speed deviation, weighted' : 'Speed deviation' }}
      </div>
      <div class="relative" :class="annotationArmed ? 'cursor-crosshair' : ''">
        <div ref="container" class="w-full" data-wow-flutter-plot></div>
        <ChartAnnotationOverlay :controller="annotationOverlay" />
      </div>
    </div>
  </section>
</template>
