<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { fitTransform, niceTicks, type Viewport } from '../charts/planeTransform'
import { dragZoomViewport } from '../charts/dragZoom'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, type ChartExportOptions } from '../charts/exportChart'
import ExpandToggle from './ExpandToggle.vue'
import { useAppTheme } from '../composables/useAppTheme'
import { formatHz } from '../response/format'
import { formatOhms } from '../impedance/equivalent'
import { impedanceLocus, type PlanePoint } from '../impedance/locus'
import { signedOhmTickLabel } from '../impedance/ohmAxis'
import { EXPORT_GRID_WIDTH_SCALE, exportGridStroke } from '../charts/palette'
import type { OverlayEntry } from '../composables/useMeasurements'
import { dashAttr, impedanceOverlays, impedanceRunDash, overlayRunIndex } from '../measurements/sweepOverlayStyles'
import { lineStylePair, resolveLineStyle, type LineStyleOverrides } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import { runTint } from '../charts/runTint'

/**
 * The complex-impedance locus: resistance across, reactance up, one point per measured column.
 *
 * <p><b>A canvas rather than uPlot</b>, for the reason ResponsePolarChart sets out: uPlot wants an
 * ascending x array, and this curve is parametric in frequency — R(f) is not monotonic, and for a
 * loudspeaker it doubles back on itself into a circle. The two things this chart needs beyond a
 * polyline, a nearest-point cursor and a true equal aspect, have to be hand-rolled either way.</p>
 *
 * <p><b>Equal aspect is not decoration here.</b> A resonance traces a circle in the R/X plane, and a
 * circle drawn on unequal axes is an ellipse — which reads as a lossy or asymmetric resonance that
 * the driver does not have. `fitTransform` takes the smaller scale on both axes and widens the
 * viewport rather than cropping it, so nothing is ever hidden to keep the aspect.</p>
 *
 * <p>This is the audio-standard view of a complex impedance, and the reason there is no Smith chart:
 * a Smith chart plots reflection coefficient normalised to a reference impedance, which is a
 * transmission-line idea. At audio frequencies there is no line to reflect off, so it would be a
 * curved grid over the same information.</p>
 */
const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
/** The measurement's notes, across its charts; this one draws the locus'. See FrequencyResponseChart. */
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

// `annotationNumbers` is defaulted rather than left absent: Vue casts an absent Boolean prop
// with no default to `false`, which silently turned the ordinal badges off on every chart but
// the FFT's -- see AnnotationOverlayOptions.numbers for the whole of it.
const props = withDefaults(defineProps<{
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  /**
   * The chart card's three rows above the plot, drawn by ImpedanceChartChrome through the `chrome`
   * slot: the chart drops its frame padding, its expand button and the controls the card carries.
   * Left out — the damping-factor screen, a report — it is as it was.
   */
  chrome?: boolean
  traces: ImpedanceTrace[]
  /** The measurement's own line styles; absent on screen, where the store's are read. A report passes its type's. */
  lineStyleOverrides?: LineStyleOverrides
  /**
   * The stored measurements ticked in History, drawn alongside the live locus.
   *
   * <p><b>This chart had no such prop until 2026-12-03, which is the whole of the bug.</b> The Bode
   * view next door has always taken `:overlays`, so a checked history item drew there and vanished
   * the moment the Chart dropdown was set to the complex plane — on an idle screen that is an empty
   * pair of ±1 Ω axes under "No impedance measured yet. Press Run.", which reads as a broken chart
   * rather than as a view that cannot show what is selected. Reported with a Jamo 504 curve ticked
   * and nothing on the plot.</p>
   */
  overlays: OverlayEntry[]
  /** Only points inside the Bode chart's own frequency window are drawn, so the two views agree. */
  xFromHz: number
  xToHz: number
  thickLines: boolean
}>(), { annotationNumbers: true })

import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { useAnnotationOverlay } from '../charts/useAnnotationOverlay'
import { annotationTheme } from '../charts/annotationPainter'
import { NYQUIST_ANNOTATION_VIEW } from '../charts/annotationViews'
import {
  paintPlaneBand,
  planeAnnotationPlot,
  planeGeometryKey,
  usePlaneBoxGesture,
} from '../charts/planeAnnotations'
import ChartAnnotationOverlay from './ChartAnnotationOverlay.vue'

const { isDark } = useAppTheme()

const canvas = ref<HTMLCanvasElement | null>(null)
const overlay = ref<HTMLCanvasElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const root = ref<HTMLDivElement | null>(null)

// Fitted to the view — see charts/useResultChartHeight.ts; set as an inline style on the plot box
// so the ResizeObserver below keeps reading one number whatever changed.
const chartHeight = useResultChartHeight(root, container)
const INSETS = { left: 62, right: 18, top: 16, bottom: 34 }

// The locus is the |Z| line's (`imp.z`, charts/lineStyles.ts): the measurement's own, the bench's,
// then the built-in near-black this was as a constant.
const lineStyles = useLineStyles()
const lineOverrides = computed(() => props.lineStyleOverrides ?? lineStyles.overrides.value)
const CURVE_COLOR = computed(() => lineStylePair('imp.z', lineStyles.settings.value, lineOverrides.value))
const AXIS_COLOR = ['#4b5563', '#9ca3af'] as const
const GRID_COLOR = ['#e5e7eb', '#374151'] as const
const ZERO_COLOR = ['#9ca3af', '#6b7280'] as const
const MARKER_COLOR = ['#dc2626', '#f87171'] as const

// Which theme the drawing code reads — the screen's, or light for the duration of an export. Safe as
// module state only because the drawing is synchronous; see ResponsePolarChart's `paint`.
let paintDark = isDark.value
let paintExport = false

function color(pair: readonly string[]): string {
  return paintDark ? pair[1] : pair[0]
}

/**
 * The grid as this paint should draw it. An export is shown scaled down (see charts/palette.ts), so
 * its grid is darkened and widened; on screen both are left exactly as they were.
 */
function gridStroke(): string {
  return paintExport ? exportGridStroke(color(GRID_COLOR)) : color(GRID_COLOR)
}

function gridLineWidth(base = 1): number {
  return paintExport ? base * EXPORT_GRID_WIDTH_SCALE : base
}


const trace = computed(() => props.traces.find((t) => t.kind === 'Impedance') ?? null)

/**
 * The locus of one trace. One function for the live measurement and for every stored one, so a
 * history curve cannot be drawn from a different reading of the same columns than the measurement
 * beside it — see `impedance/locus.ts`, which holds the arithmetic and its tests.
 */
function locusOf(t: ImpedanceTrace | null): PlanePoint[] {
  return impedanceLocus(t, props.xFromHz, props.xToHz)
}

const points = computed<PlanePoint[]>(() => locusOf(trace.value))

/** Whether there is a live measurement on the plot, which is what decides run 0. */
const liveDrawn = computed(() => points.value.length > 0)

interface PlaneCurve {
  /** The overlay's id, or null for the live measurement. */
  id: number | null
  name: string
  points: PlanePoint[]
  /** Which drawn run this is, for `runTint` — 0 is the curve you are meant to read. */
  run: number
  /** Empty for a solid line — the live curve, and a promoted overlay when nothing live is drawn. */
  dash: number[]
}

/**
 * Every locus on the plot, live first.
 *
 * <p><b>The dash is the primary signal and the tint a second, weaker one</b>, exactly as on the Bode
 * view — and the run index both come from is the same helper that view uses, so a run is the same
 * colour and the same pattern whichever chart the dropdown is showing. A second, local rule here is
 * how two views of one measurement come to disagree about which curve is which.</p>
 *
 * <p>It carries the <i>run</i> rather than a colour deliberately: the painter mixes the colour from
 * `CURVE_COLOR` through `color()`, which reads the module-level `paintDark` an export flips for the
 * length of its render. A colour resolved in a computed would be cached at the screen's theme and
 * the export would draw the dark palette onto its white page.</p>
 */
const curves = computed<PlaneCurve[]>(() => {
  const out: PlaneCurve[] = []

  if (liveDrawn.value) out.push({
      id: null,
      name: 'Measured',
      points: points.value,
      run: 0,
      dash: resolveLineStyle('imp.z', false, lineStyles.settings.value, lineOverrides.value).dash ?? [],
    })

  const drawable = impedanceOverlays(props.overlays)
  for (let slot = 0; slot < drawable.length; slot++) {
    const overlay = drawable[slot]
    const locus = locusOf(overlay.impedanceTraces?.find((t) => t.kind === 'Impedance') ?? null)
    if (locus.length === 0) continue

    out.push({
      id: overlay.id,
      name: overlay.detail.name,
      points: locus,
      run: overlayRunIndex(slot, liveDrawn.value),
      dash: impedanceRunDash(props.overlays, overlay.id, liveDrawn.value, lineStyles.settings.value, lineOverrides.value) ?? [],
    })
  }

  return out
})

/** The ink one curve is drawn in, resolved at paint time — see `curves` for why not in the computed. */
function curveColor(curve: PlaneCurve): string {
  return runTint(color(CURVE_COLOR.value), curve.run)
}

/** Every point drawn, live and stored, which is what a fit has to contain. */
const allPoints = computed<PlanePoint[]>(() => curves.value.flatMap((c) => c.points))

/** Null means unzoomed — the natural extent of the data. */
const zoomViewport = ref<Viewport | null>(null)

const dataViewport = computed<Viewport>(() => {
  // Every drawn curve, not just the live one: a stored measurement on its own is the whole plot, and
  // fitting to the live trace alone left it off a pair of +/-1 ohm axes.
  const p = allPoints.value
  if (p.length === 0) return { xMin: -1, xMax: 1, yMin: -1, yMax: 1 }

  let xMin = Infinity
  let xMax = -Infinity
  let yMin = Infinity
  let yMax = -Infinity

  for (const point of p) {
    xMin = Math.min(xMin, point.resistanceOhms)
    xMax = Math.max(xMax, point.resistanceOhms)
    yMin = Math.min(yMin, point.reactanceOhms)
    yMax = Math.max(yMax, point.reactanceOhms)
  }

  // The X = 0 line is the reference every reading is taken against, so it is always in view even for
  // a curve that never crosses it.
  yMin = Math.min(yMin, 0)
  yMax = Math.max(yMax, 0)

  const padX = Math.max((xMax - xMin) * 0.08, 1e-3)
  const padY = Math.max((yMax - yMin) * 0.08, 1e-3)

  return { xMin: xMin - padX, xMax: xMax + padX, yMin: yMin - padY, yMax: yMax + padY }
})

const viewport = computed<Viewport>(() => zoomViewport.value ?? dataViewport.value)
const zoomed = computed(() => zoomViewport.value !== null)

/**
 * The windows a drag or a typed Set axis left behind, newest last, for the card's Back button; null
 * is the fit. Cleared by Reset and whenever the zoom is dropped.
 */
const zoomStack = ref<(Viewport | null)[]>([])
const canGoBack = computed(() => zoomStack.value.length > 0)

/** Moves to a new window, remembering the one being left for Back. */
function setWindow(next: Viewport) {
  zoomStack.value = [...zoomStack.value, zoomViewport.value]
  zoomViewport.value = next
  hover.value = null
  draw()
}

function zoomBack() {
  const stack = zoomStack.value
  if (stack.length === 0) return
  zoomViewport.value = stack[stack.length - 1] ?? null
  zoomStack.value = stack.slice(0, -1)
  hover.value = null
  draw()
}

function resetZoom() {
  zoomViewport.value = null
  zoomStack.value = []
  hover.value = null
  draw()
}

/**
 * The window on screen for Set axis to open on: what the equal-aspect fit actually shows, which is
 * the requested window widened on one axis, so the boxes name what the reader is looking at.
 */
function currentWindow(): Viewport | null {
  const box = container.value
  if (!box) return null
  const width = box.clientWidth || 800
  const height = box.clientHeight || chartHeight.value
  return fitTransform(viewport.value, width, height, INSETS, true).viewport
}

/**
 * The nearest point to the pointer, and which locus it belongs to.
 *
 * <p>The curve travels with the point because the plot can now hold several, and a readout saying
 * "R 6.2 Ω at 48 Hz" over four loci names a reading the reader cannot attribute. It is also what
 * makes a stored measurement readable at all when it is the only thing on the plot, which is the
 * case the overlays were missing from.</p>
 */
const hover = ref<{ point: PlanePoint; curve: PlaneCurve } | null>(null)

function draw() {
  const el = canvas.value
  const box = container.value
  if (!el || !box) return

  const ratio = window.devicePixelRatio || 1
  const width = box.clientWidth || 800
  const height = box.clientHeight || chartHeight.value

  for (const c of [el, overlay.value]) {
    if (!c) continue
    c.width = Math.round(width * ratio)
    c.height = Math.round(height * ratio)
    c.style.width = `${width}px`
    c.style.height = `${height}px`
  }

  const ctx = el.getContext('2d')
  if (!ctx) return

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  renderScene(ctx, width, height, isDark.value)
  drawMarker()
}

/** The hovered point, on its own canvas so a mousemove costs one small redraw rather than the whole plot. */
/** The whole picture — grid, axes, the locus — onto any context, in CSS pixels. */
function renderScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dark: boolean,
  forExport = false,
  requested: Viewport = viewport.value,
) {
  paintDark = dark
  paintExport = forExport

  const transform = fitTransform(requested, width, height, INSETS, true)
  const view = transform.viewport

  ctx.font = '11px ui-monospace, monospace'
  ctx.textBaseline = 'middle'

  // Grid and tick labels.
  ctx.strokeStyle = gridStroke()
  ctx.fillStyle = color(AXIS_COLOR)
  ctx.lineWidth = gridLineWidth()

  // Placed before the grid loop only so `transform` is in scope for the annotation paint at the
  // end; the painting itself is the last thing this function does.
  for (const x of niceTicks(view.xMin, view.xMax, 6)) {
    const px = transform.toScreenX(x)
    ctx.beginPath()
    ctx.moveTo(px, INSETS.top)
    ctx.lineTo(px, height - INSETS.bottom)
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.fillText(signedOhmTickLabel(x) ?? '', px, height - INSETS.bottom + 14)
  }

  for (const y of niceTicks(view.yMin, view.yMax, 6)) {
    const py = transform.toScreenY(y)
    ctx.beginPath()
    ctx.moveTo(INSETS.left, py)
    ctx.lineTo(width - INSETS.right, py)
    ctx.stroke()

    ctx.textAlign = 'right'
    ctx.fillText(signedOhmTickLabel(y) ?? '', INSETS.left - 6, py)
  }

  // The X = 0 line, drawn harder than the grid: above it a point is inductive, below it capacitive.
  if (view.yMin < 0 && view.yMax > 0) {
    const py = transform.toScreenY(0)
    ctx.strokeStyle = color(ZERO_COLOR)
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(INSETS.left, py)
    ctx.lineTo(width - INSETS.right, py)
    ctx.stroke()
  }

  // Axis labels.
  ctx.fillStyle = color(AXIS_COLOR)
  ctx.textAlign = 'center'
  ctx.fillText('Resistance R (Ω)', (INSETS.left + width - INSETS.right) / 2, height - 8)
  ctx.save()
  ctx.translate(12, (INSETS.top + height - INSETS.bottom) / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.fillText('Reactance X (Ω)', 0, 0)
  ctx.restore()

  // The loci. Stored curves first and the live one last, so where they cross the measurement being
  // taken is the one on top -- the same painter's order the oscilloscope's reference traces use.
  const drawn = curves.value.filter((c) => c.points.length > 1)
  if (drawn.length > 0) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(INSETS.left, INSETS.top, width - INSETS.left - INSETS.right, height - INSETS.top - INSETS.bottom)
    ctx.clip()
    ctx.lineWidth = props.thickLines ? 2 : 1.25

    for (const curve of [...drawn].reverse()) {
      const p = curve.points
      ctx.strokeStyle = curveColor(curve)
      ctx.setLineDash(curve.dash)
      ctx.beginPath()
      ctx.moveTo(transform.toScreenX(p[0].resistanceOhms), transform.toScreenY(p[0].reactanceOhms))
      for (let i = 1; i < p.length; i++) {
        ctx.lineTo(transform.toScreenX(p[i].resistanceOhms), transform.toScreenY(p[i].reactanceOhms))
      }
      ctx.stroke()
    }

    ctx.setLineDash([])
    ctx.restore()
  }

  // The annotations go last, over everything: a label under the locus cannot be read. This one call
  // puts them on the screen, in exportPng's canvas, in the Screenshot dialog and in the report --
  // all four end in this function.
  annotationOverlay.noteGeometry(planeGeometryKey({ width, height }, transform))
  annotationOverlay.paint(
    ctx,
    planeAnnotationPlot(transform, { width, height }, INSETS, { x: 'resistanceOhm', y: 'reactanceOhm' }, ctx),
    annotationTheme(dark),
  )
}

/**
 * The chart as a PNG of exactly the requested size, light whatever the theme — see
 * ResponsePolarChart.exportPng, which explains the arrangement for a canvas chart.
 */
async function exportPng({ width, height, captureZoom = false }: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header
  const plot = document.createElement('canvas')
  plot.width = width
  plot.height = plotHeight
  const ctx = plot.getContext('2d')
  if (!ctx) throw new Error('Could not get a 2D context for the chart export.')

  try {
    renderScene(ctx, width, plotHeight, false, true, captureZoom ? viewport.value : dataViewport.value)
  } finally {
    paintDark = isDark.value
    paintExport = false
  }

  return composeChartPng({
    width,
    height,
    plotCanvas: plot,
    headerHeight: header,
    title: 'Impedance locus — resistance vs reactance (Ω)',
    // One row per curve rather than the fixed "|Z| locus" this carried while the plot could only
    // ever hold one: with stored measurements on it, a legend that names none of them is a picture
    // of several loci with nothing to say which DUT each is. The light palette's ink, picked here
    // rather than through `color()`, because the export is always light whatever the screen is.
    legend: curves.value.map((curve) => ({
      label: curve.name,
      color: runTint(CURVE_COLOR.value[0], curve.run),
      dash: curve.dash.length > 0 ? curve.dash : undefined,
    })),
  })
}

defineExpose({ exportPng })

function drawMarker() {
  const el = overlay.value
  const box = container.value
  if (!el || !box) return

  const ratio = window.devicePixelRatio || 1
  const width = box.clientWidth || 800
  const height = box.clientHeight || chartHeight.value

  const ctx = el.getContext('2d')
  if (!ctx) return

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)

  // The rubber band a box gesture is sweeping rides this overlay too: it repaints on every move
  // already, where the scene behind it does not.
  paintPlaneBand(ctx, boxGesture.band.value ?? zoomBand.value, color(AXIS_COLOR))

  const point = hover.value?.point
  if (!point) return

  const transform = fitTransform(viewport.value, width, height, INSETS, true)
  const px = transform.toScreenX(point.resistanceOhms)
  const py = transform.toScreenY(point.reactanceOhms)

  ctx.fillStyle = color(MARKER_COLOR)
  ctx.beginPath()
  ctx.arc(px, py, 4, 0, Math.PI * 2)
  ctx.fill()
}

/**
 * The annotation adapter for this plane.
 *
 * <p>Resistance against reactance, both in ohms and both <b>linear</b> — unlike the Bode plot's
 * |Z|, which is a ratio quantity on a log axis. This plane runs through zero and a measured real
 * part can legitimately be negative (ImpedanceMath.NegativeRealFraction exists because one is), so
 * a ratio offset would have no meaning here.</p>
 *
 * <p>Everything else is free: the chart draws in CSS pixels through one renderScene the export
 * calls at 1:1, so one adapter serves the painting and the DOM handles alike.</p>
 */
function annotationPlot() {
  const box = container.value
  if (!box) return null
  const width = box.clientWidth || 800
  const height = box.clientHeight || chartHeight.value
  const transform = fitTransform(viewport.value, width, height, INSETS, true)
  return planeAnnotationPlot(
    transform,
    { width, height },
    INSETS,
    { x: 'resistanceOhm', y: 'reactanceOhm' },
    canvas.value?.getContext('2d') ?? null,
  )
}

const annotationOverlay = useAnnotationOverlay({
  view: () => NYQUIST_ANNOTATION_VIEW,
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: annotationPlot,
  surface: () => container.value,
  overlayRect: () => {
    const box = container.value
    if (!box) return null
    return { left: 0, top: 0, width: box.clientWidth || 800, height: box.clientHeight || chartHeight.value }
  },
  redraw: () => draw(),
})

const boxGesture = usePlaneBoxGesture(annotationOverlay, () => drawMarker())

/**
 * The zoom drag, unarmed: a box swept on the plane becomes the window (charts/dragZoom.ts). Armed
 * for an annotation the press is the annotation's, as on every chart here.
 */
let zoomOrigin: { x: number; y: number } | null = null
const zoomBand = ref<{ x: number; y: number; w: number; h: number } | null>(null)

function pointerIn(event: MouseEvent): { x: number; y: number } | null {
  const box = container.value
  if (!box) return null
  const rect = box.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function onAnnotationDown(event: MouseEvent) {
  annotationOverlay.notePress(event)
  const pos = pointerIn(event)
  if (!pos) return
  if (annotationArmed.value === null) {
    if (event.button !== 0 || allPoints.value.length === 0) return
    zoomOrigin = pos
    zoomBand.value = { x: pos.x, y: pos.y, w: 0, h: 0 }
    event.preventDefault()
    return
  }
  boxGesture.onPointerDown(pos)
}

function onWindowMouseMove(event: MouseEvent) {
  if (!zoomOrigin) return
  const pos = pointerIn(event)
  if (!pos) return
  zoomBand.value = {
    x: Math.min(zoomOrigin.x, pos.x),
    y: Math.min(zoomOrigin.y, pos.y),
    w: Math.abs(pos.x - zoomOrigin.x),
    h: Math.abs(pos.y - zoomOrigin.y),
  }
  drawMarker()
}

function onWindowMouseUp(event: MouseEvent) {
  if (zoomOrigin) {
    const origin = zoomOrigin
    const pos = pointerIn(event)
    zoomOrigin = null
    zoomBand.value = null
    const box = container.value
    if (pos && box) {
      const width = box.clientWidth || 800
      const height = box.clientHeight || chartHeight.value
      // Null for a click rather than a drag — too small a box would zoom to a meaningless sliver.
      const selected = dragZoomViewport(origin, pos, fitTransform(viewport.value, width, height, INSETS, true))
      if (selected) {
        setWindow(selected)
        return
      }
    }
    drawMarker()
    return
  }
  // Ends a swept region. The click handler below is a no-op while armed for a box, so the two
  // cannot both fire for one gesture.
  boxGesture.onWindowUp()
}

function onWindowKeyDown(event: KeyboardEvent) {
  annotationOverlay.onWindowKeyDown(event)
}

watch(
  () => [annotationList.value, props.annotationNumbers, annotationArmed.value] as const,
  () => draw(),
  { deep: true },
)

function onMove(event: MouseEvent) {
  const pos = pointerIn(event)
  if (pos) boxGesture.onPointerMove(pos)
  const box = container.value
  if (!box || allPoints.value.length === 0) return

  const rect = box.getBoundingClientRect()
  const width = box.clientWidth || 800
  const height = box.clientHeight || chartHeight.value
  const transform = fitTransform(viewport.value, width, height, INSETS, true)

  const mx = event.clientX - rect.left
  const my = event.clientY - rect.top

  // Across every drawn locus, not just the live one. Ties go to the curve listed first, which is the
  // live measurement where there is one -- the same precedence the painter's order gives.
  let best: { point: PlanePoint; curve: PlaneCurve } | null = null
  let bestDistance = Infinity
  for (const curve of curves.value) {
    for (const point of curve.points) {
      const dx = transform.toScreenX(point.resistanceOhms) - mx
      const dy = transform.toScreenY(point.reactanceOhms) - my
      const distance = dx * dx + dy * dy
      if (distance < bestDistance) {
        bestDistance = distance
        best = { point, curve }
      }
    }
  }

  // Only within reach — otherwise the readout names a point nowhere near the pointer.
  hover.value = bestDistance <= 30 * 30 ? best : null
  drawMarker()
}

function onLeave() {
  hover.value = null
  drawMarker()
}

const hoverText = computed(() => {
  const point = hover.value?.point
  if (!point) return null

  const magnitude = Math.hypot(point.resistanceOhms, point.reactanceOhms)
  const kind = point.reactanceOhms > 0 ? 'inductive' : point.reactanceOhms < 0 ? 'capacitive' : 'resistive'

  return {
    // Named only where there is something to tell it from: on the ordinary one-curve plot the name
    // would be a word in front of every reading saying what the screen already says.
    name: curves.value.length > 1 ? hover.value?.curve.name ?? null : null,
    freq: formatHz(point.freqHz),
    r: formatOhms(point.resistanceOhms),
    x: formatOhms(point.reactanceOhms),
    magnitude: formatOhms(magnitude),
    kind,
  }
})

/**
 * The on-screen key, which exists only once there is more than one locus to tell apart.
 *
 * <p>It reads `isDark` rather than `color()`: this is a computed feeding the DOM, where the module
 * `paintDark` the painter uses is not reactive and is flipped for the length of an export — the
 * same trap `curves` carries a run index to avoid.</p>
 */
const legend = computed(() =>
  curves.value.length > 1
    ? curves.value.map((curve) => ({
        id: curve.id,
        name: curve.name,
        color: runTint(isDark.value ? CURVE_COLOR.value[1] : CURVE_COLOR.value[0], curve.run),
        dash: dashAttr(curve.dash),
      }))
    : [],
)

let observer: ResizeObserver | null = null

onMounted(() => {
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('mousemove', onWindowMouseMove)
  window.addEventListener('keydown', onWindowKeyDown)
  draw()
  observer = new ResizeObserver(() => draw())
  if (container.value) observer.observe(container.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('keydown', onWindowKeyDown)
  observer?.disconnect()
  observer = null
})

// The zoom is dropped when the frequency window changes, which moves which stretch of the locus is
// drawn. Not when the data does: a continuous run publishes a curve every pass, and a zoom thrown
// away on each one could never be read (the trap CLAUDE.md records for the plane charts). A new
// curve or a ticked history item redraws inside the zoom; Reset and Autofit go back to the fit.
watch([() => props.xFromHz, () => props.xToHz], () => {
  zoomViewport.value = null
  zoomStack.value = []
  hover.value = null
  draw()
})
watch([() => props.traces, () => props.overlays], () => {
  hover.value = null
  draw()
})

watch([isDark, () => props.thickLines, CURVE_COLOR, () => JSON.stringify(lineOverrides.value), () => JSON.stringify(lineStyles.settings.value)], () => draw())
</script>

<template>
  <!-- With the card's rows (chrome) the chart is the card, as the |Z| view is; without, it stays the
       bare plot it has always been in a report. -->
  <div
    ref="root"
    class="relative flex flex-col"
    :class="props.chrome ? 'panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800' : 'gap-2'"
  >
    <slot name="chrome" v-bind="{ zoomed, canGoBack, back: zoomBack, reset: resetZoom, root, currentWindow: () => null, planeWindow: currentWindow, setPlaneWindow: setWindow }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-2 px-3 pb-3' : 'contents'">
    <ExpandToggle v-if="!props.chrome" class="absolute right-0 top-0" :target="root" />
    <div class="min-h-6 flex items-start justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400" :class="props.chrome ? '' : 'pr-9'">
      <span v-if="hoverText" class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 font-mono">
        <span v-if="hoverText.name" class="truncate text-neutral-800 dark:text-neutral-100">{{ hoverText.name }}</span>
        <span class="text-neutral-800 dark:text-neutral-100">{{ hoverText.freq }}</span>
        <span>R <span class="text-neutral-800 dark:text-neutral-100">{{ hoverText.r }}</span></span>
        <span>X <span class="text-neutral-800 dark:text-neutral-100">{{ hoverText.x }}</span></span>
        <span>|Z| <span class="text-neutral-800 dark:text-neutral-100">{{ hoverText.magnitude }}</span></span>
        <span>{{ hoverText.kind }}</span>
      </span>
      <span v-else>Hover the curve for R, X and |Z| at a frequency · drag a box to zoom</span>
      <span v-if="!props.chrome" class="shrink-0">Above the line is inductive, below is capacitive</span>
    </div>

    <div
      ref="container"
      class="plot-surface relative w-full"
      :class="annotationArmed ? 'cursor-crosshair' : ''"
      :style="{ height: `${chartHeight}px` }"
      @mousemove="onMove"
      @mouseleave="onLeave"
      @mousedown="onAnnotationDown"
      @dblclick="resetZoom"
      @click="annotationOverlay.onClick"
    >
      <canvas ref="canvas" class="absolute inset-0" />
      <canvas ref="overlay" class="pointer-events-none absolute inset-0" />
      <ChartAnnotationOverlay :controller="annotationOverlay" />
    </div>

    <!--
      The key, below the plot like the Bode view's legend and shown only where there is more than
      one locus: the dash says which run and the tint repeats it, exactly as on that view.
    -->
    <div v-if="legend.length > 0" class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600 dark:text-neutral-300">
      <span v-for="entry in legend" :key="entry.id ?? 'live'" class="flex min-w-0 items-center gap-1.5">
        <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden="true" class="shrink-0">
          <line
            x1="0" y1="4" x2="22" y2="4"
            :stroke="entry.color" stroke-width="2" :stroke-dasharray="entry.dash"
          />
        </svg>
        <span class="truncate">{{ entry.name }}</span>
      </span>
    </div>

    <p v-if="curves.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">
      No impedance measured yet. Press Run.
    </p>
    </div>
  </div>
</template>
