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
  decayPointFrequencyHz,
  decayPointTime,
  decayMeshAxes,
  decayOptionsKey,
  decayPoints,
  decayVerticalRatio,
  type DecayPointCloud,
} from '../measurements/decay3d'
import {
  applySurfaceMesh,
  applyVerticalRatio,
  createGraph3d,
  destroyGraph3d,
  setDraftPainting,
  type Graph3dInstance,
  type Graph3dOptions,
  type Graph3dPoint,
} from '../charts/graph3d'
import { drawDecayLevelKey } from '../charts/decayLevelKey'
import { nextRedrawDelayMs, SLIDER_SETTLE_MS } from '../charts/redrawPacer'
import { CHART_EXPORT_HEADER_PX, composeChartPng, type ChartExportOptions } from '../charts/exportChart'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { useAppTheme } from '../composables/useAppTheme'
import ExpandToggle from './ExpandToggle.vue'

/**
 * <p>The decay surface as a turnable, zoomable 3D box, drawn by <c>vis-graph3d</c>.</p>
 *
 * <p>It takes the same props as <c>DecaySurfaceChart</c> and exposes the same <c>exportPng</c>, so
 * the two are interchangeable at the call site; <c>App.vue</c> and <c>report/render.ts</c> pick
 * between them on the user's own <b>Decay surfaces</b> preference and on whether the mode is a
 * waterfall at all.</p>
 *
 * <p><b>It replaced a WebGPU engine on 2026-10-30, and the one thing to carry forward from that is
 * why a capability probe is no longer needed:</b> the old engine, handed no GPU adapter, drew a
 * plausible lit surface that was not the data and said nothing about it. This one is a plain 2D
 * canvas with a painter's algorithm, so it draws the same picture everywhere there is a canvas —
 * which is also what lets a PDF report carry it.</p>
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
   * Rule the surface along its cell edges — this chart's counterpart to those two, and two
   * controls rather than one since 2026-11-01. Each names a <em>quantity</em>, not one of the
   * library's axes: the by-period waterfall swaps which floor axis is which, so `decayMeshAxes` is
   * what turns the pair into a direction. See `charts/surfaceMesh.ts`.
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
   * A fixed drawing height, for a chart that is one of several stacked in the view.
   *
   * <p>A decay surface cannot overlay, so comparing runs means a chart each — and fitting every one
   * of them to the view would give four charts four full views. Left undefined by the one chart
   * that is the view's own, which then fits it as before.</p>
   */
  pageHeightPx?: number
}>()

/**
 * <p><b>This chart does not emit its view back, and the Canvas 2D one does.</b> That is not an
 * oversight: the two quantities are not the same. The panel's Rotation is a lean of an oblique
 * projection, bounded to ±60°, while this library's horizontal angle is a camera that turns right
 * round the circle. Writing a dragged angle back through the panel's field would clamp it, and the
 * next prop watcher would write the clamped value into the camera — so the surface would spring
 * back part way through every turn.</p>
 *
 * <p>So the fields set the view, and from the first drag the library's camera owns it. What that
 * costs is one thing and it is paid for in {@link exportPng}: an export reads the <em>live</em>
 * camera rather than rebuilding it from the props, so a screenshot is still the picture on
 * screen.</p>
 */

const container = ref<HTMLDivElement | null>(null)
const host = ref<HTMLDivElement | null>(null)
/** The colour key's own canvas, laid over the library's — see `charts/decayLevelKey.ts`. */
const keyCanvas = ref<HTMLCanvasElement | null>(null)
// First in setup, so the chart is built at the height it will keep rather than resized a frame
// later — see the composable's own remarks.
const card = ref<HTMLDivElement | null>(null)
const fitRoot = computed<HTMLElement | null>(() => (props.chrome ? card.value : container.value))
const chartHeight = useResultChartHeight(fitRoot, host, { pageHeightPx: () => props.pageHeightPx })

const { isDark } = useAppTheme()

const failure = ref<string | null>(null)

const MIN_WIDTH = 240


/** How many whole decades of the frequency axis a tick is put on. */
const FREQUENCY_DECADE_STEP = 1

/**
 * Whether a surface is on screen, which is to say whether `chart` is built — kept as a ref because
 * `chart` is not reactive and the template needs to know, and the one thing that decides whether
 * the empty placeholder below is drawn instead.
 */
const drawn = ref(false)

let chart: Graph3dInstance | null = null
let cloud: DecayPointCloud | null = null
let disposed = false
let observer: ResizeObserver | null = null
let visibility: IntersectionObserver | null = null
let redrawFrame = 0
/** The wait before the next paced redraw — see charts/redrawPacer.ts. */
let redrawTimer = 0
/** The full-quality redraw that ends a drag. */
let settleTimer = 0
let lastRedrawEndMs: number | null = null
let lastRedrawMs = 0
/** A view slider moved within the last SLIDER_SETTLE_MS: redraws are drafts until it stops. */
let interacting = false
/**
 * Whether any of the chart is in the viewport. Several of these are stacked when History results
 * are ticked, each one view tall, so all but one or two sit below the fold — and every one of them
 * redrew on every slider step. Off screen the work is left pending, and done when it scrolls in.
 */
let onScreen = true

/**
 * Repaints the colour key over the chart.
 *
 * <p>Its own canvas rather than the library's: that one is cleared and redrawn by every path in
 * here, so anything painted onto it would have to be repainted after each of them — and the key
 * does not move when the camera does. Called when the chart is built or resized, and when the
 * palette, the theme or the range changes, which is the whole of what it depends on.</p>
 */
function paintKey() {
  const element = keyCanvas.value
  if (!element) return
  const width = plotWidth()
  const height = chartHeight.value
  const dpr = window.devicePixelRatio || 1
  element.width = Math.round(width * dpr)
  element.height = Math.round(height * dpr)
  element.style.width = `${width}px`
  element.style.height = `${height}px`
  const ctx = element.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (!drawn.value) return
  drawDecayLevelKey(ctx, {
    plotHeight: height,
    rangeDb: props.rangeDb,
    colourAt: decayColormap(props.palette, isDark.value),
    ink: theme(isDark.value).ink,
  })
}

function plotWidth(): number {
  return Math.max(MIN_WIDTH, Math.round(container.value?.clientWidth ?? MIN_WIDTH))
}

/**
 * The inks the box is drawn in. The chart paints its own well rather than taking
 * <c>--surface-plot</c>, for the reason the Canvas 2D chart does: an export forces the light theme
 * while the app may be dark.
 */
function theme(dark: boolean) {
  return {
    // <p>The axes and their labels, and theirs alone. The mesh used to take this ink too — the
    // library strokes each cell with `this.axisColor` — which is why a light page drew its mesh in
    // near-black, reported 2026-11-01 as hard to see on Jet's dark blue. The lines are painted by
    // this app now (see `charts/surfaceMesh.ts`), so this ink answers only the question it was
    // ever right for: what reads against the page.</p>
    ink: dark ? '#d4d4d4' : '#404040',
    grid: dark ? '#3f3f46' : '#d4d4d4',
    back: dark ? '#15181d' : '#ffffff',
  }
}

/** The well the empty placeholder paints, so it and the drawn chart cannot differ. */
const wellColour = computed(() => theme(isDark.value).back)

/**
 * <p>Every option the chart is built and updated with. Split out so the live chart, a resize and
 * the export copy cannot come to disagree about anything but the three things they differ in —
 * size, theme and camera.</p>
 */
function buildOptions(
  points: DecayPointCloud | null,
  width: number,
  height: number,
  dark: boolean,
  camera: { horizontal: number; vertical: number; distance: number },
): Graph3dOptions {
  const ink = theme(dark)
  const across = points?.acrossIsFrequency ?? true
  const depthIsFrequency = points?.depthIsFrequency ?? false
  const timeLabel = `Time (${timeUnit()})`
  const centre = decayCenterPercent(props.moveX, props.moveY)

  return {
    style: 'surface',
    width: `${width}px`,
    height: `${height}px`,
    ...centre,
    // False is what draws the floor square: each axis normalises to unit length on its own. True
    // makes the longer-ranged axis longer, which is meaningless where the two are frequency and
    // time — they have no common unit, and the Canvas 2D chart does not preserve a ratio either.
    keepAspectRatio: false,
    verticalRatio: decayVerticalRatio(props.explodeZ),
    // Parallel rather than perspective: a waterfall is read in the near-isometric view, and the
    // previous engine was held at a long lens for the same reason. It is also what makes
    // magnification exactly the reciprocal of the camera's arm.
    showPerspective: false,
    showGrid: true,
    // The library's only shading: a per-quad brightness from the angle the face is seen at, with no
    // light to position. It is what keeps a decay's steps reading as steps rather than as flat
    // colour — the two light-angle sliders went with the old engine, there being nothing to turn.
    showShadow: true,
    // The mesh this app draws is not an option but a field, applied by `applySurfaceMesh` and read
    // by the patched painter, so turning a line on costs one redraw rather than a grid rebuild.
    // The library's own grid is turned off here all the same: its default is true, it rules all
    // four edges of every cell in the axis ink, and the painter patch is allowed not to apply — so
    // this is what stands between a reader and a black grid if it ever does not.
    showSurfaceGrid: false,
    showGrayBottom: false,
    zoomable: true,
    ctrlToZoom: false,
    rotateAxisLabels: true,
    cameraPosition: camera,
    zMin: -Math.abs(props.rangeDb),
    zMax: 0,
    xLabel: across ? 'Frequency (Hz)' : timeLabel,
    yLabel: depthIsFrequency ? 'Frequency (Hz)' : timeLabel,
    zLabel: 'dB',
    // Whole decades on the frequency axis, which carries its own logarithm — see
    // `decayAcrossCoordinate`. The library has no logarithmic scale of its own.
    ...(across ? { xStep: FREQUENCY_DECADE_STEP } : {}),
    ...(depthIsFrequency ? { yStep: FREQUENCY_DECADE_STEP } : {}),
    xValueLabel: (v: number) => decayAcrossLabel(v, across),
    yValueLabel: (v: number) => decayDepthLabel(v, depthIsFrequency),
    zValueLabel: (v: number) => v.toFixed(0),
    colormap: decayColormap(props.palette, dark),
    axisColor: ink.ink,
    gridColor: ink.grid,
    backgroundColor: { fill: ink.back, stroke: ink.back, strokeWidth: 0 },
    // The key, which the library draws for a surface as a gradient bar keyed to the height range.
    // Off: this app draws its own, on the left — see charts/decayLevelKey.ts for why it has to.
    showLegend: false,
    tooltip: (point: Graph3dPoint) => tooltipFor(point, points),
    tooltipDelay: 120,
  }
}

/**
 * Frequency, then time, then level — the order the Canvas 2D chart's readout uses.
 *
 * <p>Read back through the cloud rather than off the coordinates directly, because which floor
 * axis carries the frequency is the view's business and both of them carry a logarithm when they
 * do. A readout that assumed the across axis would print the <em>depth</em> coordinate as hertz
 * on the by-period view, which is a plausible-looking wrong number.</p>
 */
function tooltipFor(point: Graph3dPoint, cloud: DecayPointCloud | null): string {
  if (!cloud) return `${point.z.toFixed(1)} dB`
  const hz = decayPointFrequencyHz(point, cloud)
  const time = decayPointTime(point, cloud)
  const where = Number.isFinite(hz) ? `${formatHz(hz)} Hz, ` : ''
  return `${where}${time.toFixed(2)} ${timeUnit()} → ${point.z.toFixed(1)} dB`
}

function timeUnit(): string {
  return props.surface?.sliceAxis === 'Periods' ? 'periods' : 'ms'
}

/** The camera the props describe. The live one may have been dragged past it; see the block above. */
function cameraFromProps() {
  return {
    ...decayCameraAngles(props.rotationDeg, props.depthPercent),
    distance: decayCameraDistance(props.magnification),
  }
}

/**
 * Which directions the surface is ruled in, for this view. The two checkboxes name quantities and
 * the library names axes — see `decayMeshAxes`, which is where that mapping is tested.
 */
function meshFor(points: DecayPointCloud | null) {
  return decayMeshAxes(points ?? { acrossIsFrequency: true, depthIsFrequency: false }, {
    frequency: props.meshFrequency,
    time: props.meshTime,
  })
}

function surfaceCloud(): DecayPointCloud | null {
  const surface = props.surface
  if (!surface || surface.slices.length === 0) return null
  const cloud = decayPoints(surface, props.mode, props.rangeDb)
  // A surface whose every cell went unmeasured is as empty as no surface at all, and the library
  // can be handed neither — see `refreshSurface`. Reachable rather than theoretical: a burst decay
  // leaves out every column whose periods run past the record, so a short enough one leaves none.
  return cloud.points.length > 0 ? cloud : null
}

function build() {
  const element = host.value
  if (!element) return
  cloud = surfaceCloud()
  // Nothing to draw: no chart at all, and the template's empty state is the whole of what is on
  // screen. See `refreshSurface` for why an empty one is not merely pointless but impossible.
  if (!cloud) {
    failure.value = null
    drawn.value = false
    return
  }
  try {
    chart = createGraph3d(
      element,
      cloud.points,
      buildOptions(cloud, plotWidth(), chartHeight.value, isDark.value, cameraFromProps()),
      meshFor(cloud),
    )
    rememberApplied()
    failure.value = null
  } catch (e) {
    failure.value = e instanceof Error ? e.message : 'Could not draw the 3D surface.'
    chart = null
  }
  drawn.value = chart !== null
  paintKey()
}

function teardown() {
  if (redrawFrame !== 0) {
    cancelAnimationFrame(redrawFrame)
    redrawFrame = 0
  }
  window.clearTimeout(redrawTimer)
  window.clearTimeout(settleTimer)
  redrawTimer = settleTimer = 0
  interacting = false
  chart = null
  cloud = null
  drawn.value = false
  paintKey()
  // All the teardown there is: the library has no `destroy()` and its own source says its listeners
  // are never cleaned up, so emptying the host is what takes its DOM and their bindings with it.
  destroyGraph3d(host.value)
}

onMounted(() => {
  build()
  if (!container.value) return
  observer = new ResizeObserver(() => resize())
  observer.observe(container.value)
  visibility = new IntersectionObserver((entries) => {
    const was = onScreen
    onScreen = entries.some((entry) => entry.isIntersecting)
    // Scrolled into view with work left over from while it was not: do it now.
    if (onScreen && !was && hasPending()) requestRedraw()
  })
  visibility.observe(container.value)
})

onBeforeUnmount(() => {
  disposed = true
  observer?.disconnect()
  observer = null
  visibility?.disconnect()
  visibility = null
  teardown()
})

/**
 * <p><b>Each view control takes the cheapest route the library has for it, and nothing ever
 * redraws twice.</b> Every entry point there ends in a synchronous redraw of its own — a quarter
 * to a third of a second at a cumulative spectral decay's 24 000 vertices (see
 * <c>Graph3dInstance</c> for the figures) — so a handler that calls one of them and then
 * <c>redraw()</c> pays twice. A one-degree nudge of Rotation cost two seconds that way before it
 * was measured.</p>
 *
 * <p>The camera is the cheapest of the three: it moves and redraws without touching the grid.
 * The two centres and the box's height are plain fields the renderer reads on its next pass.
 * Only the palette, the theme and the surface itself go through <c>setOptions</c>, which rebuilds
 * the grid on the way — and none of those three is a slider.</p>
 */
type Pending = { camera: boolean; layout: boolean; options: boolean; mesh: boolean; quality: boolean }
const pending: Pending = { camera: false, layout: false, options: false, mesh: false, quality: false }

function hasPending(): boolean {
  return pending.camera || pending.layout || pending.options || pending.mesh || pending.quality
}

/**
 * <p><b>Three things keep a view slider's drag moving</b> (measured 2026-12-09: a redraw is 50–300
 * ms here and a drag froze for up to 827 ms at a time):</p>
 * <ul>
 *   <li>a chart off screen does nothing until it scrolls in;</li>
 *   <li>redraws are paced so the main thread is free at least half the time
 *       (charts/redrawPacer.ts), and the last value always lands;</li>
 *   <li>while a camera or layout slider moves, cells are painted as flat drafts, and the full
 *       picture follows once it has been still for SLIDER_SETTLE_MS.</li>
 * </ul>
 */
function schedule(what: keyof Pending) {
  pending[what] = true
  if (what === 'camera' || what === 'layout') noteInteraction()
  requestRedraw()
}

function noteInteraction() {
  interacting = true
  window.clearTimeout(settleTimer)
  settleTimer = window.setTimeout(() => {
    settleTimer = 0
    interacting = false
    pending.quality = true
    requestRedraw()
  }, SLIDER_SETTLE_MS)
}

function requestRedraw() {
  if (!onScreen || redrawFrame !== 0 || redrawTimer !== 0) return
  const delay = nextRedrawDelayMs(performance.now(), lastRedrawEndMs, lastRedrawMs)
  if (delay <= 0) {
    // Coalesced onto one animation frame, so a drag that fires its watcher once a step collapses
    // into one redraw per frame rather than queueing a depth sort per step.
    redrawFrame = requestAnimationFrame(runRedraw)
    return
  }
  redrawTimer = window.setTimeout(() => {
    redrawTimer = 0
    requestRedraw()
  }, delay)
}

function runRedraw() {
  redrawFrame = 0
  if (disposed || !chart) return
  // Scrolled out between the request and the frame: keep the work for when it is back.
  if (!onScreen) return
  const startedMs = performance.now()
  const work = { ...pending }
  pending.camera = pending.layout = pending.options = pending.mesh = pending.quality = false
  setDraftPainting(chart, interacting)
  try {
    {
      // First, and never on its own path: it is a field the renderer reads, so whichever of the
      // three below ends up redrawing carries it.
      if (work.mesh) applySurfaceMesh(chart, meshFor(cloud))
      // Most general first, so a pass that needs the options does not then redraw again for the
      // camera: setOptions already carries the camera it is given.
      if (work.options) {
        chart.setOptions(buildOptions(cloud, plotWidth(), chartHeight.value, isDark.value, cameraFromProps()))
      } else {
        // Reset view writes all six fields at once, so both of these pend together — and each
        // ends in a redraw of its own unless the picture is left to exactly one of them.
        let redrawn = false
        if (work.layout) {
          const centre = decayCenterPercent(props.moveX, props.moveY)
          chart.xCenter = centre.xCenter
          chart.yCenter = centre.yCenter
          redrawn = applyVerticalRatio(chart, decayVerticalRatio(props.explodeZ))
        }
        if (work.camera) chart.setCameraPosition(cameraFromProps())
        else if (!redrawn) chart.redraw()
      }
    }
  } catch {
    // A redraw that throws leaves the last picture, which is better than an empty chart.
  }
  lastRedrawEndMs = performance.now()
  lastRedrawMs = lastRedrawEndMs - startedMs
  // A change that arrived while this one was being drawn is drawn next, paced like any other.
  if (hasPending()) requestRedraw()
}

function resize() {
  paintKey()
  if (!chart) return
  chart.setSize(`${plotWidth()}px`, `${chartHeight.value}px`)
}

watch(chartHeight, () => resize())

/**
 * The surface itself.
 *
 * <p><b>A new pass of the same measurement costs one rebuild, not two.</b> The options carry the
 * axis labels and the height range, and <c>setOptions</c> rebuilds the grid itself — on the table
 * it already has — before this hands it the new one. That is two rebuilds for one change, and the
 * way to avoid paying it on every pass of a continuous run is to notice that nothing the options
 * describe has moved.</p>
 *
 * <p><b>The slice axis is part of that test and is the one easy to leave out.</b> It is a
 * property of the <em>surface</em> rather than of a prop: switching the view from the cumulative
 * spectral decay to the burst decay hands over a different surface at the same mode and the same
 * range, and its depth is counted in periods where the other's was in milliseconds. Left out, the
 * burst decay draws with a time axis labelled "Time (ms)" over a scale that is nothing of the
 * kind — which is exactly what it did when this comparison was first written.</p>
 */
let appliedOptionsKey: string | null = null

watch(
  () => [props.surface, props.mode, props.rangeDb],
  () => refreshSurface(),
  { deep: false },
)

/**
 * <p><b>The chart exists only while there is something to draw, and an empty one is not merely
 * pointless but impossible.</b> <c>DataGroup.initializeData</c> returns on its own first lines
 * for a zero-row table — <c>if (data.length == 0) return</c> — which leaves every range unset;
 * <c>_initializeRanges</c> then copies those <c>undefined</c>s onto the instance and ends by
 * calling <c>_setScale</c>, whose first statement is <c>1 / this.xRange.range()</c>. So handing
 * the library an empty array throws <em>"Cannot read properties of undefined (reading
 * 'range')"</em> from inside the constructor, and <c>build</c>'s catch printed that as a red
 * banner across the screen that should have read "Press Single." — reported 2026-10-30, and the
 * state every impulse measurement opens in.</p>
 *
 * <p><b><c>setData([])</c> is the same trap from the other side</b>, which is why a surface going
 * away drops the chart rather than emptying it: that early return also leaves <c>dataPoints</c>
 * undefined for the redraw which follows it.</p>
 */
function refreshSurface() {
  if (!chart) {
    build()
    return
  }
  cloud = surfaceCloud()
  if (!cloud) {
    teardown()
    failure.value = null
    return
  }
  // Before the data, because `setData` redraws — and a mode change hands over a surface whose
  // floor axes have swapped, so which direction the frequency lines run has swapped with it.
  applySurfaceMesh(chart, meshFor(cloud))
  chart.setData(cloud.points)
  if (decayOptionsKey(props.surface, props.mode, props.rangeDb) !== appliedOptionsKey) {
    chart.setOptions(buildOptions(cloud, plotWidth(), chartHeight.value, isDark.value, cameraFromProps()))
    rememberApplied()
  }
}

/** What the options last carried, so the comparison above has one definition rather than two. */
function rememberApplied() {
  appliedOptionsKey = decayOptionsKey(props.surface, props.mode, props.rangeDb)
}

/** The camera: the three sliders that move it, and the cheapest path there is. */
watch(
  () => [props.rotationDeg, props.depthPercent, props.magnification],
  () => schedule('camera'),
)

/** Where the box sits and how tall it is drawn — fields the renderer reads on its next pass. */
watch(
  () => [props.moveX, props.moveY, props.explodeZ],
  () => schedule('layout'),
)

/**
 * The palette and the page's own theme. Neither is a slider, so the rebuild `setOptions` costs is
 * affordable.
 *
 * <p>Every prop `buildOptions` reads has to be in this list. One that is not reaches the chart
 * only when something else happens to rebuild the options, which is to say it silently does
 * nothing — which is what the mesh checkbox did until it was ticked and measured.</p>
 */
watch(
  () => [props.palette, isDark.value],
  () => schedule('options'),
)

/** The two mesh checkboxes, which are a field and so cost a redraw rather than a rebuild. */
watch(
  () => [props.meshFrequency, props.meshTime],
  () => schedule('mesh'),
)

/** The key's own dependencies: what it is made of, rather than where the camera is. */
watch(
  () => [props.palette, isDark.value, props.rangeDb],
  () => paintKey(),
)

/**
 * The chart as a PNG of the requested size, light whatever the theme — built from a second chart in
 * a detached host rather than read off the one on screen, which is how the Canvas 2D chart does it
 * and what lets a 700x400 dark chart yield a 1600x900 light picture.
 *
 * <p>Simpler than the WebGPU engine's version in three ways that are worth naming, because each was
 * a step there: the redraw is synchronous, so no paint turn has to be waited for; each chart owns
 * its own canvas, so the live one is not disturbed; and the live camera is readable through
 * <c>getCameraPosition()</c>, so a dragged view exports as seen without any property snapshotting.</p>
 */
async function exportPng({ width, height }: ChartExportOptions): Promise<Blob> {
  const plotHeight = height - CHART_EXPORT_HEADER_PX
  const surface = props.surface

  const offscreen = document.createElement('div')
  offscreen.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${plotHeight}px;pointer-events:none`
  document.body.appendChild(offscreen)

  let copy: Graph3dInstance | null = null
  try {
    // With no surface this exports the well and the title, which is what the flat projection
    // gives for the same state — and the library cannot be handed an empty one at all, so the
    // copy is built only when there is something in it (see `refreshSurface`).
    const points = cloud ?? surfaceCloud()
    if (points) {
      const camera = chart ? chart.getCameraPosition() : cameraFromProps()
      copy = createGraph3d(
        offscreen,
        points.points,
        buildOptions(points, width, plotHeight, false, camera),
        meshFor(points),
      )

    }

    const plot = document.createElement('canvas')
    plot.width = width
    plot.height = plotHeight
    const ctx = plot.getContext('2d')
    if (!ctx) throw new Error('Could not get a 2D context for the chart export.')
    // <p><b>The well is painted here, because the library's canvas is transparent.</b> It clears
    // rather than fills and puts its background on the frame element's CSS instead, so a copy of
    // the canvas alone carries the surface and nothing behind it. `composeChartPng` happens to
    // fill white first and would hide it, but an export that is right only because something
    // downstream fills in for it is one that breaks the day that changes.</p>
    ctx.fillStyle = theme(false).back
    ctx.fillRect(0, 0, width, plotHeight)
    if (copy) ctx.drawImage(copy.frame.canvas, 0, 0, width, plotHeight)
    // The same key, by the same function, so a picture of the chart cannot put it somewhere else.
    if (points) {
      drawDecayLevelKey(ctx, {
        plotHeight,
        rangeDb: props.rangeDb,
        colourAt: decayColormap(props.palette, false),
        ink: theme(false).ink,
      })
    }

    return await composeChartPng({
      width,
      height,
      plotCanvas: plot,
      headerHeight: CHART_EXPORT_HEADER_PX,
      title: decayExportTitle(surface, props.mode, props.rangeDb),
    })
  } finally {
    destroyGraph3d(offscreen)
    offscreen.remove()
  }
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
    <!-- <p>z-[5], not z-10: the measurement bar at the top of every screen is `sticky z-10`, and
         this chart comes after it in the DOM — so at the same level the button painted *over* the
         bar as the page scrolled under it (reported 2026-11-01). Below the bar and above the
         overlay canvas that follows it here, which is what it needs a level for at all; the other
         thirteen charts' toggles have none, and so already paint under the bar.</p> -->
    <ExpandToggle v-if="!props.chrome" class="absolute right-2 top-2 z-[5]" :target="container" />

    <!-- <p><b>The host is the empty well when there is nothing to draw.</b> The library cannot be
         built with an empty surface at all (see `refreshSurface`), so with nothing measured there
         is no canvas — which left the message below floating in a strip where the chart should be,
         and made the whole column jump the moment a measurement landed. The same reasoning as the
         three FFT charts' `drawEmpty`, except that here the placeholder cannot be a real plot and
         so is a plain box of the height the chart will take, in the chart's own well colour rather
         than `--surface-plot`, so the empty box and the drawn one are one tone in either theme.

         <b>It has to be this element and not a sibling of it</b>, which is the whole of why the
         empty 3D chart came out half the sonogram's height. `useResultChartHeight` measures the
         chart's furniture as root minus *this* box, so a placeholder standing beside it is counted
         as furniture: the fit then has a whole chart's height already spoken for, and what is left
         is clamped to `MIN_RESULT_CHART_HEIGHT_PX` — 360 px against the sonogram's 680 on the same
         screen, and the chart built into it kept that height afterwards. On the host the sum is
         the one the flat chart already gets, its canvas being its own plot box.</p> -->
    <div
      ref="host"
      class="block w-full"
      :style="drawn ? undefined : { height: `${chartHeight}px`, backgroundColor: wellColour }"
    ></div>
    <!-- The colour key, over the library's own canvas and never on it: that one is cleared and
         repainted by every camera move, and the key does not move with the camera. -->
    <canvas ref="keyCanvas" class="pointer-events-none absolute left-0 top-0 block"></canvas>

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
