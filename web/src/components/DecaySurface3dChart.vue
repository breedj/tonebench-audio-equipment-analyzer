<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { DecayChartMode, DecayPalette, DecaySurface } from '../api/client'
import { formatHz } from '../measurements/decay'
import {
  decayAcrossLabel,
  decayCameraAngles,
  decayCameraDistance,
  decayCenterPercent,
  decayColormap,
  decayDepthLabel,
  decayExportTitle,
  decayMeshAxes,
  decayPointFrequencyHz,
  decayPointTime,
  decayPoints,
  decayVerticalRatio,
  type DecayPoint,
  type DecayPointCloud,
} from '../measurements/decay3d'
import { DecayGlScene, type DecayGlCamera, type DecayGlLayout } from '../charts/decayGl'
import {
  decayAxisFontPx,
  decayAxisPlan,
  decayDragCamera,
  decayWheelDistance,
  type DecayAxisLabelling,
  type DecayAxisPlan,
} from '../charts/decayGlAxes'
import { paintDecayOverlay } from '../charts/decayGlOverlay'
import { CHART_EXPORT_HEADER_PX, composeChartPng, type ChartExportOptions } from '../charts/exportChart'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { useAppTheme } from '../composables/useAppTheme'
import ExpandToggle from './ExpandToggle.vue'

/**
 * <p>The decay surface as a turnable, zoomable 3D box, drawn on WebGL through three.js
 * (charts/decayGl.ts) with its labels and colour key on a 2D canvas laid over it
 * (charts/decayGlOverlay.ts).</p>
 *
 * <p>It takes the same props as <c>DecaySurfaceChart</c> and exposes the same <c>exportPng</c>, so
 * the two are interchangeable at the call site; <c>App.vue</c> and <c>report/render.ts</c> pick
 * between them on the user's own <b>Decay surfaces</b> preference, on whether the mode is a
 * waterfall at all, and on whether the browser has WebGL (<c>webglAvailable</c>).</p>
 *
 * <p><b>It replaced vis-graph3d on 2026-12-09, for speed alone.</b> That library painted each cell
 * on a 2D canvas in a depth-sorted loop, 50–300 ms a frame at a burst decay's 18 000 cells, so a
 * drag moved at a few frames a second and every slider had to wait for release. Here a frame is a
 * fraction of a millisecond of script. Everything a reader sees was carried over on purpose — the
 * geometry, the camera, the shading, where each label sits, the drag and the wheel — so a stored
 * view opens on the picture it was saved with.</p>
 *
 * <p>The arithmetic is in <c>measurements/decay3d.ts</c>, which reads the surface through the same
 * <c>orientSurface</c> and <c>levelAt</c> the Canvas 2D chart uses, so the two cannot disagree
 * about which way round a waterfall goes or where a ragged slice begins.</p>
 */
const props = defineProps<{
  /** Drawn inside the impulse screen's chart card (ImpulseChartChrome, through the `chrome` slot). */
  chrome?: boolean
  surface: DecaySurface | null
  mode: DecayChartMode
  palette: DecayPalette
  /** Accepted so the two charts are prop-compatible; the Canvas 2D painter's, and unread here. */
  coloredCurves: boolean
  filled: boolean
  /**
   * Rule the surface along its cell edges. Each names a <em>quantity</em>, not an axis: the
   * by-period waterfall swaps which floor axis is which, so `decayMeshAxes` is what turns the pair
   * into a direction. See `charts/surfaceMesh.ts`.
   */
  meshFrequency: boolean
  meshTime: boolean
  rotationDeg: number
  depthPercent: number
  /**
   * The four view controls of the panel's own collapsed section — where the surface sits and how
   * large and how tall it is drawn. See `measurements/decay3d.ts` for their ranges; all four are
   * stored with the measurement, which is what lets an awkward view be kept.
   */
  moveX: number
  moveY: number
  magnification: number
  /** How tall the box is drawn against its own floor; see DECAY_EXPLODE_Z. */
  explodeZ: number
  rangeDb: number
  /** The Canvas 2D painter's, and unread here. */
  thickLines: boolean
  computing: boolean
  error: string | null
  emptyMessage: string
  /**
   * A fixed drawing height, for a chart that is one of several stacked in the view. Left undefined
   * by the one chart that is the view's own, which then fits it.
   */
  pageHeightPx?: number
}>()

/**
 * <p><b>This chart does not emit its view back, and the Canvas 2D one does.</b> The panel's
 * Rotation is a lean bounded to ±60°, while a drag here turns the camera right round the circle;
 * writing a dragged angle back through the panel's field would clamp it, and the surface would
 * spring back part way through every turn. So the fields set the view, and from the first drag the
 * chart's own camera owns it — until a field changes again. An export reads the <em>live</em>
 * camera, so a screenshot is the picture on screen.</p>
 */

const container = ref<HTMLDivElement | null>(null)
const host = ref<HTMLDivElement | null>(null)
const glCanvas = ref<HTMLCanvasElement | null>(null)
/** Labels, level ticks and the colour key, over the WebGL canvas. */
const overlayCanvas = ref<HTMLCanvasElement | null>(null)
// First in setup, so the chart is built at the height it will keep — see the composable.
const card = ref<HTMLDivElement | null>(null)
const fitRoot = computed<HTMLElement | null>(() => (props.chrome ? card.value : container.value))
const chartHeight = useResultChartHeight(fitRoot, host, { pageHeightPx: () => props.pageHeightPx })

const { isDark } = useAppTheme()

const failure = ref<string | null>(null)
/** Whether a surface is on screen — what decides whether the empty well is drawn instead. */
const drawn = ref(false)
const tooltip = ref<{ x: number; y: number; text: string } | null>(null)
const dragging = ref(false)

const MIN_WIDTH = 240
/** How long the pointer has to rest before the readout appears — the old chart's delay. */
const TOOLTIP_DELAY_MS = 120

let scene: DecayGlScene | null = null
let cloud: DecayPointCloud | null = null
let camera: DecayGlCamera = cameraFromProps()
let plan: DecayAxisPlan | null = null
/** Which corner the level axis and the facing edges are on, so the lines are rebuilt only on a change. */
let appliedLinesKey = ''
let frame = 0
let pendingWhileHidden = false
let onScreen = true
let observer: ResizeObserver | null = null
let visibility: IntersectionObserver | null = null
let tooltipTimer = 0
let dragStart: { x: number; y: number; camera: DecayGlCamera } | null = null

/**
 * The inks the box is drawn in. The chart paints its own well rather than taking
 * <c>--surface-plot</c>, for the reason the Canvas 2D chart does: an export forces the light theme
 * while the app may be dark.
 */
function theme(dark: boolean) {
  return {
    ink: dark ? '#d4d4d4' : '#404040',
    grid: dark ? '#3f3f46' : '#d4d4d4',
    back: dark ? '#15181d' : '#ffffff',
  }
}

/** The well the empty placeholder paints, so it and the drawn chart cannot differ. */
const wellColour = computed(() => theme(isDark.value).back)

function plotWidth(): number {
  return Math.max(MIN_WIDTH, Math.round(container.value?.clientWidth ?? MIN_WIDTH))
}

function timeUnit(): string {
  return props.surface?.sliceAxis === 'Periods' ? 'periods' : 'ms'
}

function cameraFromProps(): DecayGlCamera {
  return {
    ...decayCameraAngles(props.rotationDeg, props.depthPercent),
    distance: decayCameraDistance(props.magnification),
  }
}

function layoutFromProps(): DecayGlLayout {
  const centre = decayCenterPercent(props.moveX, props.moveY)
  return {
    centerX: parseFloat(centre.xCenter) / 100,
    centerY: parseFloat(centre.yCenter) / 100,
    verticalRatio: decayVerticalRatio(props.explodeZ),
  }
}

/** Which directions the surface is ruled in, for this view — see `decayMeshAxes`. */
function meshFor(points: DecayPointCloud | null) {
  return decayMeshAxes(points ?? { acrossIsFrequency: true, depthIsFrequency: false }, {
    frequency: props.meshFrequency,
    time: props.meshTime,
  })
}

function surfaceCloud(): DecayPointCloud | null {
  const surface = props.surface
  if (!surface || surface.slices.length === 0) return null
  const points = decayPoints(surface, props.mode, props.rangeDb)
  // A surface whose every cell went unmeasured is as empty as no surface at all. Reachable: a burst
  // decay leaves out every column whose periods run past the record.
  return points.points.length > 0 ? points : null
}

/**
 * What the axes say. Whole decades on a frequency axis, which carries its own logarithm — see
 * `decayAxisCoordinate` — and a pretty fifth of the range on the others.
 */
function labellingFor(points: DecayPointCloud): DecayAxisLabelling {
  const across = points.acrossIsFrequency
  const depthIsFrequency = points.depthIsFrequency
  const timeLabel = `Time (${timeUnit()})`
  return {
    x: { label: across ? 'Frequency (Hz)' : timeLabel, step: across ? 1 : undefined, format: (v) => decayAcrossLabel(v, across) },
    y: { label: depthIsFrequency ? 'Frequency (Hz)' : timeLabel, step: depthIsFrequency ? 1 : undefined, format: (v) => decayDepthLabel(v, depthIsFrequency) },
    z: { label: 'dB', format: (v) => v.toFixed(0) },
  }
}

/** The plan for a scene at a camera, and its lines handed to the scene when they have moved. */
function planFor(target: DecayGlScene, points: DecayPointCloud, at: DecayGlCamera, dark: boolean, force: boolean): DecayAxisPlan {
  const next = decayAxisPlan(target.dataRanges, labellingFor(points), at.horizontal, 5 / at.distance)
  const key = `${Math.cos(at.horizontal) > 0}|${Math.sin(at.horizontal) > 0}`
  if (force || key !== appliedLinesKey || target !== scene) {
    target.setAxisLines(next, theme(dark))
    if (target === scene) appliedLinesKey = key
  }
  return next
}

/**
 * <p>The tooltip's text: frequency, then time, then level — the order the Canvas 2D chart's
 * readout uses. Read back through the cloud rather than off the coordinates directly, because
 * which floor axis carries the frequency is the view's business and both carry a logarithm when
 * they do.</p>
 */
function tooltipFor(point: DecayPoint, points: DecayPointCloud): string {
  const hz = decayPointFrequencyHz(point, points)
  const time = decayPointTime(point, points)
  const where = Number.isFinite(hz) ? `${formatHz(hz)} Hz, ` : ''
  return `${where}${time.toFixed(2)} ${timeUnit()} → ${point.z.toFixed(1)} dB`
}

/** The whole surface again: a new pass, a new mode, a new range. */
function rebuildSurface() {
  cloud = surfaceCloud()
  failure.value = null
  hideTooltip()
  if (!scene || !cloud) {
    drawn.value = false
    requestFrame()
    return
  }
  const ink = theme(isDark.value)
  scene.setSurface(cloud, props.rangeDb, { colourAt: decayColormap(props.palette, isDark.value), ...ink })
  scene.setMesh(meshFor(cloud))
  plan = planFor(scene, cloud, camera, isDark.value, true)
  drawn.value = true
  requestFrame()
}

/**
 * One frame on the next animation frame, however many changes asked for it. A chart off screen —
 * several are stacked when History results are ticked — keeps the request until it scrolls in.
 */
function requestFrame() {
  if (!onScreen) {
    pendingWhileHidden = true
    return
  }
  if (frame !== 0) return
  frame = requestAnimationFrame(() => {
    frame = 0
    drawFrame()
  })
}

function drawFrame() {
  if (!scene) return
  scene.setCamera(camera)
  if (cloud) plan = planFor(scene, cloud, camera, isDark.value, false)
  scene.render()
  paintOverlay()
}

function paintOverlay() {
  const element = overlayCanvas.value
  if (!element) return
  const width = plotWidth()
  const height = chartHeight.value
  const dpr = window.devicePixelRatio || 1
  if (element.width !== Math.round(width * dpr) || element.height !== Math.round(height * dpr)) {
    element.width = Math.round(width * dpr)
    element.height = Math.round(height * dpr)
    element.style.width = `${width}px`
    element.style.height = `${height}px`
  }
  const ctx = element.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (!drawn.value || !scene || !plan) return
  const target = scene
  paintDecayOverlay(ctx, {
    plan,
    project: (p) => target.project(p),
    fontPx: decayAxisFontPx(camera.distance),
    ink: theme(isDark.value).ink,
    plotHeight: height,
    rangeDb: props.rangeDb,
    colourAt: decayColormap(props.palette, isDark.value),
  })
}

function resize() {
  if (!scene) return
  scene.setSize(plotWidth(), chartHeight.value)
  requestFrame()
}

function hideTooltip() {
  window.clearTimeout(tooltipTimer)
  tooltipTimer = 0
  tooltip.value = null
}

function localPoint(event: PointerEvent | WheelEvent) {
  const rect = glCanvas.value!.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0 || !drawn.value) return
  hideTooltip()
  dragging.value = true
  dragStart = { x: event.clientX, y: event.clientY, camera: { ...camera } }
  glCanvas.value?.setPointerCapture?.(event.pointerId)
  event.preventDefault()
}

function onPointerMove(event: PointerEvent) {
  if (dragStart) {
    const turned = decayDragCamera(dragStart.camera, event.clientX - dragStart.x, event.clientY - dragStart.y)
    camera = { ...turned, distance: camera.distance }
    requestFrame()
    return
  }
  if (!drawn.value) return
  // The readout: once the pointer has rested, the measured point under it.
  window.clearTimeout(tooltipTimer)
  tooltip.value = null
  const at = localPoint(event)
  tooltipTimer = window.setTimeout(() => {
    tooltipTimer = 0
    if (!scene || !cloud) return
    const index = scene.pick(at.x, at.y)
    tooltip.value = index === null ? null : { x: at.x, y: at.y, text: tooltipFor(cloud.points[index], cloud) }
  }, TOOLTIP_DELAY_MS)
}

function onPointerUp(event: PointerEvent) {
  if (!dragStart) return
  dragStart = null
  dragging.value = false
  glCanvas.value?.releasePointerCapture?.(event.pointerId)
}

/** The wheel zooms, as it always has here — and so is not left to scroll the page. */
function onWheel(event: WheelEvent) {
  if (!drawn.value) return
  event.preventDefault()
  hideTooltip()
  const deltaPx = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY
  camera = { ...camera, distance: decayWheelDistance(camera.distance, deltaPx) }
  requestFrame()
}

onMounted(() => {
  const canvas = glCanvas.value
  if (canvas) {
    try {
      scene = new DecayGlScene(canvas)
      scene.setLayout(layoutFromProps())
      scene.setSize(plotWidth(), chartHeight.value)
    } catch (e) {
      scene = null
      failure.value = e instanceof Error ? `The 3D view needs WebGL: ${e.message}` : 'The 3D view needs WebGL, which this browser did not provide.'
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
  }
  rebuildSurface()
  if (!container.value) return
  observer = new ResizeObserver(() => resize())
  observer.observe(container.value)
  visibility = new IntersectionObserver((entries) => {
    const was = onScreen
    onScreen = entries.some((entry) => entry.isIntersecting)
    if (onScreen && !was && pendingWhileHidden) {
      pendingWhileHidden = false
      requestFrame()
    }
  })
  visibility.observe(container.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  visibility?.disconnect()
  if (frame !== 0) cancelAnimationFrame(frame)
  hideTooltip()
  glCanvas.value?.removeEventListener('wheel', onWheel)
  // Several of these can be on screen at once and a browser keeps only a dozen or so WebGL
  // contexts, so a chart going away gives its context back rather than waiting for the collector.
  scene?.dispose(true)
  scene = null
})

watch(chartHeight, () => resize())

/** The surface itself: a new pass, a mode that reorients it, a range that rescales it. */
watch(() => [props.surface, props.mode, props.rangeDb], () => rebuildSurface())

/** The camera: the three sliders that move it. A change takes the view back from a drag. */
watch(
  () => [props.rotationDeg, props.depthPercent, props.magnification],
  () => {
    camera = cameraFromProps()
    requestFrame()
  },
)

/** Where the box sits and how tall it is drawn. */
watch(
  () => [props.moveX, props.moveY, props.explodeZ],
  () => {
    scene?.setLayout(layoutFromProps())
    requestFrame()
  },
)

/** The palette and the page's own theme: a new texture, and the axes in the theme's inks. */
watch(
  () => [props.palette, isDark.value],
  () => {
    if (scene) {
      scene.setPalette(decayColormap(props.palette, isDark.value), theme(isDark.value).back)
      if (cloud) plan = planFor(scene, cloud, camera, isDark.value, true)
    }
    requestFrame()
  },
)

/** The two mesh checkboxes. */
watch(
  () => [props.meshFrequency, props.meshTime],
  () => {
    scene?.setMesh(meshFor(cloud))
    requestFrame()
  },
)

/**
 * The chart as a PNG of the requested size, light whatever the theme — drawn by a second scene on a
 * canvas of its own, which is what lets a 700 × 400 dark chart yield a 1600 × 900 light picture,
 * from the <em>live</em> camera so a dragged view exports as seen. The throwaway context is given
 * back the moment the picture is copied off it.
 */
async function exportPng({ width, height }: ChartExportOptions): Promise<Blob> {
  const plotHeight = height - CHART_EXPORT_HEADER_PX
  const surface = props.surface
  const plot = document.createElement('canvas')
  plot.width = width
  plot.height = plotHeight
  const ctx = plot.getContext('2d')
  if (!ctx) throw new Error('Could not get a 2D context for the chart export.')
  const ink = theme(false)
  ctx.fillStyle = ink.back
  ctx.fillRect(0, 0, width, plotHeight)

  const points = cloud ?? surfaceCloud()
  if (points) {
    const glCopy = document.createElement('canvas')
    const copy = new DecayGlScene(glCopy, { preserve: true, pixelRatio: 1 })
    try {
      const colourAt = decayColormap(props.palette, false)
      copy.setSize(width, plotHeight)
      copy.setSurface(points, props.rangeDb, { colourAt, ...ink })
      copy.setMesh(meshFor(points))
      copy.setLayout(layoutFromProps())
      copy.setCamera(camera)
      const copyPlan = planFor(copy, points, camera, false, true)
      copy.render()
      ctx.drawImage(glCopy, 0, 0, width, plotHeight)
      paintDecayOverlay(ctx, {
        plan: copyPlan,
        project: (p) => copy.project(p),
        fontPx: decayAxisFontPx(camera.distance),
        ink: ink.ink,
        plotHeight,
        rangeDb: props.rangeDb,
        colourAt,
      })
    } finally {
      copy.dispose(true)
    }
  }
  // Nothing measured: the well and the title, as the flat projection gives for the same state.

  return await composeChartPng({
    width,
    height,
    plotCanvas: plot,
    headerHeight: CHART_EXPORT_HEADER_PX,
    title: decayExportTitle(surface, props.mode, props.rangeDb),
  })
}

defineExpose({ exportPng })
</script>

<template>
  <!-- The impulse screen's chart card when `chrome` (ImpulseChartChrome through the slot): the card
       is then the root the height fit and the expand button work on, and this chart's own expand
       button goes. Otherwise both wrappers are `contents`, and the chart is as it was. -->
  <div ref="card" :class="props.chrome ? 'relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800' : 'contents'">
  <slot name="chrome" v-bind="{ root: card }" />
  <div :class="props.chrome ? 'px-3 pb-3' : 'contents'">
  <div ref="container" class="relative w-full">
    <!-- z-[5]: below the sticky measurement bar (z-10), above the overlay canvas. -->
    <ExpandToggle v-if="!props.chrome" class="absolute right-2 top-2 z-[5]" :target="container" />

    <!-- <p><b>The host is the plot box, and the empty well when there is nothing to draw.</b>
         `useResultChartHeight` measures the chart's furniture as root minus <em>this</em> box, so
         it carries the chart's height in every state — a placeholder beside it would be counted as
         furniture and the fit would clamp the chart to its minimum.</p> -->
    <div
      ref="host"
      class="relative block w-full"
      :style="{ height: `${chartHeight}px`, backgroundColor: wellColour }"
    >
      <canvas
        ref="glCanvas"
        class="block h-full w-full touch-none"
        :class="[drawn ? '' : 'invisible', dragging ? 'cursor-grabbing' : 'cursor-grab']"
        data-decay-3d-canvas
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @pointerleave="hideTooltip"
      ></canvas>
      <!-- Labels, level ticks and the key: above the surface, and never in the pointer's way. -->
      <canvas ref="overlayCanvas" class="pointer-events-none absolute left-0 top-0 block"></canvas>
      <div
        v-if="tooltip"
        class="pointer-events-none absolute z-[4] whitespace-nowrap rounded border border-neutral-300 bg-white/95 px-2 py-1 text-xs text-neutral-800 shadow dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-200"
        :style="{ left: `${tooltip.x + 12}px`, top: `${tooltip.y - 30}px` }"
        data-decay-3d-tooltip
      >
        {{ tooltip.text }}
      </div>
    </div>

    <p
      v-if="computing"
      class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded border border-neutral-300 bg-white/95 px-4 py-2 text-center text-xs text-neutral-700 shadow dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-300"
    >
      Analysing…
    </p>
    <p
      v-else-if="error || failure"
      class="absolute inset-x-16 top-1/2 -translate-y-1/2 rounded border border-red-300 bg-white/95 px-3 py-2 text-center text-xs text-red-700 dark:border-red-800 dark:bg-neutral-900/95 dark:text-red-400"
    >
      {{ error || failure }}
    </p>
    <p
      v-else-if="!surface"
      class="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xs text-neutral-500 dark:text-neutral-400"
    >
      {{ emptyMessage }}
    </p>
  </div>
  </div>
  </div>
</template>
