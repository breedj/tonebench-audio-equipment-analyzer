<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { OverlayEntry } from '../composables/useMeasurements'
import type { ResponsePhaseKindName, SurfaceModeName as SurfaceMode } from '../api/client'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, type ChartExportOptions } from '../charts/exportChart'
import ExpandToggle from './ExpandToggle.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import { fitTransform, thinPositions, type PlaneInsets, type PlaneTransform, type Viewport } from '../charts/planeTransform'
import { dragZoomViewport } from '../charts/dragZoom'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { useAnnotationOverlay } from '../charts/useAnnotationOverlay'
import { annotationTheme } from '../charts/annotationPainter'
import { planeAnnotationPlot, planeGeometryKey } from '../charts/planeAnnotations'
import { SPLANE_ANNOTATION_VIEW } from '../charts/annotationViews'
import ChartAnnotationOverlay from './ChartAnnotationOverlay.vue'
import { useResponseComplexCurve } from '../composables/useResponseComplexCurve'
import { useSurfaceSlices, MAX_ADDED_SLICES } from '../composables/useSurfaceSlices'
import { fitRootPoints, nearestRoot, visibleRoots, type RootPoint } from '../response/poleZeroMap'
import { fitRational, suggestOrder, POOR_FIT_DB, type FitResult } from '../response/rationalFit'
import { evaluateField, modelLevelDb, passbandReferenceDb, type SurfaceField } from '../response/surfaceField'
import { mappedRadius, sPlaneMap, surfaceViewport, toHz, toMapped, type SPlaneScale } from '../response/splaneScale'
import {
  decadeRings,
  linearRings,
  niceStep,
  ORIGIN_HZ,
  planeRootTone,
  rootTooltip,
  roundHzLabel,
  type FrequencyRing,
  type PlaneRootTone,
} from '../response/planeDecor'
import {
  bandLabel,
  clampLevel,
  DEFAULT_SLICE_ZETAS,
  decadeTickLabel,
  facetShade,
  fitOrderLabel,
  parseZeta,
  polesOnRay,
  reliefHeight,
  reliefProjector,
  rhpWarning,
  shadeHex,
  SLICE_DB_WINDOW,
  sliceFrequencyRange,
  slicePoint,
  SURFACE_BANDS,
  surfaceBandIndex,
  surfaceBandLut,
  zetaLabel,
  type SurfaceInk,
} from '../response/surfaceDesign'
import { formatHz } from '../response/format'
import { useAppTheme } from '../composables/useAppTheme'

/**
 * |H(s)| over the s-plane, from the fitted rational model — three views of one field, redrawn to the
 * designer's "H(s) · Map, Slice and Relief" (docs/design/Bode/, 2026-12-06):
 *
 * - **Map** — the plane seen from above in fixed 12 dB bands re passband, with the pole–zero map's
 *   own furniture: decade rings, the right half-plane tinted red, the measured band green on the jω
 *   axis, the roots in the map's tones;
 * - **Slice** — |H| along rays of constant damping, on log f and dB axes. ζ 0 is the jω axis, i.e.
 *   the Bode magnitude, and the measurement is drawn on it: the one line where model and measurement
 *   are the same thing, so it is where a bad fit shows;
 * - **Relief** — the same bands as a shaded surface, the jω axis a ridge across the front, peaks
 *   clipped at +40 dB.
 *
 * **A separate component from `ResponsePolarChart`** because it differs in every pass of the scene;
 * what the two share is factored out — `planeTransform`, `dragZoom`, `useResponseComplexCurve`,
 * `splaneScale`, `surfaceField`, `planeDecor` — and the new arithmetic is in `surfaceDesign.ts`, where
 * it is tested, nothing in a `.vue` being testable here.
 *
 * **What is on screen is the model, not the measurement.** There is no measured value off the jω
 * axis, so the header always says what the fit is, and the amber line under the chart says why a
 * picture should not be believed when it should not — naming the right-half-plane roots, since a
 * surface is a far more persuasive picture than a table.
 */

const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
/** The measurement's notes, across its charts; this one draws the map's. */
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })
/** Map / Relief / Slice — on the chart's own header, as the design has it. */
const mode = defineModel<SurfaceMode>('mode', { required: true })

// `annotationNumbers` is defaulted rather than left absent: Vue casts an absent Boolean prop
// with no default to `false` -- see AnnotationOverlayOptions.numbers.
const props = withDefaults(defineProps<{
  annotationNumbers?: boolean
  /**
   * The chart card's three rows above the plot (status strip, toolbar, legend), drawn by
   * ResponseChartChrome through the `chrome` slot: the chart drops its own frame padding, its expand
   * button and the header controls the chrome now carries. Left out — a report — it is as it was.
   */
  chrome?: boolean
  traces: ResponseTrace[]
  overlays: OverlayEntry[]
  /** The panel's fit, so the picture and the pole/zero table can never disagree. */
  fit?: FitResult | null
  /** The stored order, for a headless report render where no panel exists. */
  fitOrder?: { poles: number; zeros: number } | null
  scale: SPlaneScale
  /** Style only, shared with the other response charts. */
  thickLines: boolean
  hideOutOfBandRoots: boolean
  invertSign: boolean
  restoreDelay: boolean
  latencySamples: number | null
  sampleRateHz: number | null
  phaseKind: ResponsePhaseKindName
  xFromHz: number
  xToHz: number
  runLabel?: string
}>(), { annotationNumbers: true })

const { isDark } = useAppTheme()

const root = ref<HTMLDivElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

// Fitted to the view — see charts/useResultChartHeight.ts. First in setup, so a first paint on mount
// happens at the right height.
const chartHeight = useResultChartHeight(root, container)

const SURFACE_MODES: { value: SurfaceMode; label: string; title: string }[] = [
  { value: 'Heatmap', label: 'Map', title: 'The plane seen from above, in 12 dB bands re passband. The bands are the contours.' },
  { value: 'Relief', label: 'Relief', title: 'The same bands as a shaded surface, where a pole is a spike and the jω axis is the ridge across the front.' },
  { value: 'Slice', label: 'Slice', title: '|H| along rays of constant damping, on log f and dB. ζ 0 is the jω axis — the Bode magnitude, and the one line the measurement can check.' },
]

/** The colour key's column, beside the plot rather than over it. */
const KEY_WIDTH = 150

/** The plot box's distance from the canvas edges, per view. */
function insetsFor(m: SurfaceMode): PlaneInsets {
  if (m === 'Slice') return { left: 52, right: 16, top: 30, bottom: 44 }
  if (m === 'Relief') return { left: 12, right: KEY_WIDTH, top: 30, bottom: 10 }
  return { left: 12, right: KEY_WIDTH, top: 12, bottom: 12 }
}

// --- colours ----------------------------------------------------------------------------------
// Light first, dark second. The light values are the design's.

const AXIS_INK = ['#334155', '#cbd5e1'] as const
const BAND_GREEN = ['#16a34a', '#4ade80'] as const
const GREEN_TEXT = ['#15803d', '#86efac'] as const
const RED_TEXT = ['#b91c1c', '#fca5a5'] as const
const RHP_TINT = ['rgba(239, 68, 68, 0.10)', 'rgba(248, 113, 113, 0.12)'] as const
const PILL = ['rgba(255, 255, 255, 0.8)', 'rgba(21, 24, 29, 0.8)'] as const
const HALO = ['rgba(255, 255, 255, 0.85)', 'rgba(21, 24, 29, 0.85)'] as const
const GROUND = ['#ffffff', '#15181d'] as const
const POLE_COLOR = ['#7c3aed', '#a78bfa'] as const
const ZERO_COLOR = ['#0d9488', '#2dd4bf'] as const
const OUT_COLOR = ['#b45309', '#fbbf24'] as const
const RHP_COLOR = ['#dc2626', '#f87171'] as const
const POLE_LABEL = ['#6d28d9', '#c4b5fd'] as const
const KEY_LABEL = ['#64748b', '#9ca3af'] as const
const PASSBAND_LABEL = ['#b45309', '#fbbf24'] as const
const GRID = ['#eef2f7', '#262a31'] as const
const GRID_ZERO = ['#cbd5e1', '#4b5563'] as const
const OUT_FILL = ['#f8fafc', 'rgba(255, 255, 255, 0.035)'] as const
const OUT_TEXT = ['#94a3b8', '#6b7280'] as const
const PASSBAND_FILL = ['rgba(253, 230, 138, 0.45)', 'rgba(202, 138, 4, 0.2)'] as const
const MEASURED = ['#dc2626', '#f87171'] as const
const JW_SLICE = ['#0f172a', '#f1f5f9'] as const
const RIDGE = ['#0f172a', '#f8fafc'] as const
/** The design's three purples, for its three default rays, lightest for the least damped. */
const DEFAULT_SLICE_INK: Record<string, readonly [string, string]> = {
  '0.26': ['#a78bfa', '#c4b5fd'],
  '0.5': ['#8b5cf6', '#a78bfa'],
  '0.707': ['#6d28d9', '#8b5cf6'],
}
/** Added rays: hues the defaults and the measurement do not use. */
const ADDED_SLICE_INK: readonly (readonly [string, string])[] = [
  ['#db2777', '#f472b6'],
  ['#0891b2', '#22d3ee'],
  ['#65a30d', '#a3e635'],
  ['#ea580c', '#fb923c'],
]

const MONO = 'ui-monospace, "IBM Plex Mono", SFMono-Regular, Menlo, Consolas, monospace'
const SANS = 'ui-sans-serif, system-ui, sans-serif'

/**
 * What the drawing code reads instead of the DOM: the theme, the canvas size in CSS pixels and the
 * device pixel ratio, set for one synchronous paint — the screen's, or the export's, which draws the
 * scene light at a fixed size and a ratio of 1. The ratio travels this way because `putImageData`
 * works in backing-store pixels and the export's canvas has none of the window's.
 */
let paint = { dark: isDark.value, width: 800, height: 400, dpr: 1 }
let paintExport = false
/** A black-and-white export: the band scale's grey ramp rather than its hues. */
let paintMono = false
let insets: PlaneInsets = insetsFor(mode.value)

function color(pair: readonly string[]): string {
  return paint.dark ? pair[1]! : pair[0]!
}

/** The same pair for the DOM, which follows the live theme. */
function themed(pair: readonly string[]): string {
  return isDark.value ? pair[1]! : pair[0]!
}

function ink(): SurfaceInk {
  if (paintMono) return 'mono'
  return paint.dark ? 'dark' : 'light'
}

function setFont(ctx: CanvasRenderingContext2D, px: number, weight: number, family: string) {
  ctx.font = `${weight} ${px}px ${family}`
}

// --- the model -----------------------------------------------------------------------------------

const { readCurve, fitRuns, fitRun, fitRunLabel, band } = useResponseComplexCurve(() => ({
  traces: props.traces,
  overlays: props.overlays,
  xFromHz: props.xFromHz,
  xToHz: props.xToHz,
  invertSign: props.invertSign,
  restoreDelay: props.restoreDelay,
  latencySamples: props.latencySamples,
  sampleRateHz: props.sampleRateHz,
}))

/**
 * The fit the surface draws: the panel's when there is one, and otherwise — a report rendering a
 * stored result, where no panel exists — the same fit the panel would have made. Mirrors
 * `ResponsePolarChart.effectiveFit`, including its properness clamp.
 */
const effectiveFit = computed<FitResult | null>(() => {
  if (props.fit) return props.fit
  if (readCurve.value.length < 6) return null
  if (props.fitOrder) {
    const poles = Math.max(1, Math.min(10, props.fitOrder.poles))
    return fitRational(readCurve.value, Math.max(0, Math.min(poles, props.fitOrder.zeros)), poles)
  }
  const order = suggestOrder(readCurve.value, 8).order
  return fitRational(readCurve.value, order, order)
})

const map = computed(() => sPlaneMap(props.scale, band.value))
const allRoots = computed<RootPoint[]>(() => (effectiveFit.value ? fitRootPoints(effectiveFit.value) : []))
const roots = computed<RootPoint[]>(() => visibleRoots(allRoots.value, band.value, props.hideOutOfBandRoots))
const hiddenRootCount = computed(() => allRoots.value.length - roots.value.length)

/** The 0 dB of every band: the model's median level across the measured band. */
const referenceDb = computed(() => {
  const fit = effectiveFit.value
  return fit ? passbandReferenceDb(fit.model, band.value) : 0
})

/** The header's three facts: order, residual, band — always on screen, never hover-gated. */
const fitSummary = computed(() => {
  const fit = effectiveFit.value
  if (!fit) return null
  return {
    order: fitOrderLabel(fit),
    rms: `${fit.rmsErrorDb.toFixed(3)} dB rms`,
    poor: fit.rmsErrorDb > POOR_FIT_DB,
    band: bandLabel(band.value),
  }
})

/** Warned about under the chart, because a surface is a far more persuasive picture than a table. */
const warning = computed(() => {
  const fit = effectiveFit.value
  if (!fit) return null
  if (fit.rmsErrorDb > POOR_FIT_DB) {
    return `The model is ${fit.rmsErrorDb.toFixed(2)} dB rms from the measurement, so this surface describes the fit rather than the DUT.`
  }
  if (allRoots.value.length > 0 && roots.value.length === 0) {
    return 'Every fitted root is outside the measured band, so the whole surface is extrapolation.'
  }
  const rhp = rhpWarning(allRoots.value, band.value)
  if (rhp) return rhp
  if (!props.restoreDelay && props.latencySamples !== null) {
    return `The chirp's removed delay (${props.latencySamples} samples) is still out, so the curve being fitted carries a phase lead that is not rational in s. Tick Restore removed delay before reading these roots.`
  }
  return null
})

function toneOf(r: RootPoint): PlaneRootTone {
  return planeRootTone(r.singularity, r.kind, band.value)
}

// --- the slices ----------------------------------------------------------------------------------

const slices = useSurfaceSlices()

function sliceInk(zeta: number): readonly [string, string] {
  if (zeta === 0) return JW_SLICE
  const preset = DEFAULT_SLICE_INK[String(zeta)]
  if (preset) return preset
  const i = slices.added.value.indexOf(zeta)
  return ADDED_SLICE_INK[(i < 0 ? 0 : i) % ADDED_SLICE_INK.length]!
}

const adding = ref(false)
const addText = ref('')
const addInvalid = ref(false)
const addInput = ref<HTMLInputElement | null>(null)

async function openAdd() {
  adding.value = true
  addText.value = ''
  addInvalid.value = false
  await nextTick()
  addInput.value?.focus()
}

function commitAdd() {
  const zeta = parseZeta(addText.value)
  if (zeta === null || !slices.add(zeta)) {
    addInvalid.value = true
    return
  }
  adding.value = false
}

function cancelAdd() {
  adding.value = false
  addInvalid.value = false
}

// --- windows and zoom ----------------------------------------------------------------------------

/** The map's window before any zoom: square, origin-centred, fitted to the roots and the band. */
function baseViewport(): Viewport {
  return surfaceViewport(map.value, roots.value, band.value)
}

/** The slice's window: whole decades of log f across, the design's −60 … +30 dB re passband up. */
function sliceViewport(): Viewport {
  const range = sliceFrequencyRange(band.value, roots.value)
  return {
    xMin: Math.log10(range.lowHz),
    xMax: Math.log10(range.highHz),
    yMin: SLICE_DB_WINDOW.bottom,
    yMax: SLICE_DB_WINDOW.top,
  }
}

/**
 * The unzoomed window for whichever view is on screen. Every caller that wants a base window comes
 * through here, the slice's axes being log frequency and dB where the map's are σ and jω — a dragged
 * box stored in one view's numbers would otherwise be thrown away by the next paint of the other.
 */
function baseViewportForMode(): Viewport {
  return mode.value === 'Slice' ? sliceViewport() : baseViewport()
}

/** Null while unzoomed; a dragged box replaces it, and Reset clears it. */
const zoomViewport = ref<Viewport | null>(null)
const zoomed = computed(() => zoomViewport.value !== null)

function resetZoom() {
  zoomViewport.value = null
  draw()
}

/**
 * A zoom belongs to the window it was drawn in. Cleared when that window moves: the view (whose axes
 * differ), the radius scale, the sign, the delay, the plotted window, and the measured **band** — not
 * the traces themselves, whose values change on every pass of a continuous run without moving the
 * plane. Joined into a string so an unchanged band compares equal (a fresh array never would).
 */
watch(
  () =>
    [
      mode.value,
      props.scale,
      props.invertSign,
      props.restoreDelay,
      props.xFromHz,
      props.xToHz,
      band.value?.lowHz ?? null,
      band.value?.highHz ?? null,
    ].join('|'),
  () => {
    zoomViewport.value = null
  },
)

let transform: PlaneTransform | null = null

// --- the field -----------------------------------------------------------------------------------

/** CSS pixels per evaluated cell on the map; the bands are interpolated between cells. */
const MAP_CELL_CSS_PX = 3
/** Samples per side of the relief's mesh — odd, so a column falls exactly on the jω axis. */
const RELIEF_GRID = 81

let cachedField: { key: string; field: SurfaceField } | null = null

/**
 * The evaluated field for one window, cached: the pointer redraws on every move so a drag box
 * follows it, but the window does not change until the drag is released.
 */
function fieldFor(viewport: Viewport, cols: number, rows: number): SurfaceField | null {
  const fit = effectiveFit.value
  if (!fit) return null
  const m = map.value
  const key = [
    fit.model.num.join(','),
    fit.model.den.join(','),
    fit.model.omegaScale,
    viewport.xMin,
    viewport.xMax,
    viewport.yMin,
    viewport.yMax,
    cols,
    rows,
    m.scale,
    m.refHz,
  ].join('|')
  if (cachedField && cachedField.key === key) return cachedField.field
  const field = evaluateField(fit.model, m, viewport, cols, rows)
  cachedField = { key, field }
  return field
}

// --- drawing -------------------------------------------------------------------------------------

function draw() {
  const el = canvas.value
  const box = container.value
  if (!el || !box) return

  const dpr = window.devicePixelRatio || 1
  const width = box.clientWidth || 800
  const height = box.clientHeight || chartHeight.value

  // Only resize when it actually changed: assigning width/height clears the canvas.
  if (el.width !== Math.round(width * dpr) || el.height !== Math.round(height * dpr)) {
    el.width = Math.round(width * dpr)
    el.height = Math.round(height * dpr)
    el.style.width = `${width}px`
    el.style.height = `${height}px`
  }

  const ctx = el.getContext('2d')
  if (!ctx) return

  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  transform = renderScene(ctx, width, height, isDark.value, zoomViewport.value ?? baseViewportForMode(), true, false, dpr)
  ctx.restore()
}

/**
 * Whether this view can carry a note: the map only. The relief is a projection where a point has a
 * height as well, and the slice is another pair of axes that would need a view id of its own. Notes
 * stay stored and listed in those modes and are simply not drawn.
 */
const annotatable = computed(() => mode.value === 'Heatmap')

/** The scene, plus the annotations over it. */
function renderScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dark: boolean,
  viewport: Viewport,
  showHover: boolean,
  forExport: boolean,
  dpr: number,
): PlaneTransform {
  const t = renderSceneCore(ctx, width, height, dark, viewport, showHover, forExport, dpr)
  if (annotatable.value) {
    const plot = planeAnnotationPlot(t, { width, height }, insets, { x: 'sigmaHz', y: 'jwHz' }, ctx)
    annotationOverlay.noteGeometry(planeGeometryKey({ width, height }, t))
    annotationOverlay.paint(ctx, plot, annotationTheme(dark))
  }
  return t
}

function renderSceneCore(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dark: boolean,
  viewport: Viewport,
  showHover: boolean,
  forExport: boolean,
  dpr: number,
): PlaneTransform {
  paint = { dark, width, height, dpr }
  paintExport = forExport
  insets = insetsFor(mode.value)

  if (mode.value === 'Slice') {
    const st = fitTransform(viewport, width, height, insets, false)
    drawSlice(ctx, st, showHover)
    return st
  }

  const t = fitTransform(viewport, width, height, insets, true)
  if (!effectiveFit.value) return t

  if (mode.value === 'Relief') {
    drawRelief(ctx)
  } else {
    drawMapRaster(ctx, t)
    drawRhpTint(ctx, t)
    drawRings(ctx, t)
    drawMapAxes(ctx, t)
    drawMapBand(ctx, t)
    drawMapRoots(ctx, t)
    if (showHover) drawRootHover(ctx, t)
  }
  drawColourKey(ctx)
  return t
}

function plotBox() {
  return {
    x: insets.left,
    y: insets.top,
    w: Math.max(1, paint.width - insets.left - insets.right),
    h: Math.max(1, paint.height - insets.top - insets.bottom),
  }
}

function clipToPlot(ctx: CanvasRenderingContext2D) {
  const box = plotBox()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
}

// --- the map -------------------------------------------------------------------------------------

/**
 * The bands, smooth at screen resolution. The model is evaluated every few pixels and its level
 * **interpolated** between cells before a band is picked, so a band edge is a line across the cells
 * rather than a staircase of them — the design's "render it smoothly instead of in blocky cells" —
 * at a fraction of the cost of evaluating the rational function at every pixel.
 *
 * `putImageData` works in backing-store pixels and ignores the canvas transform, so the image is built
 * at `plot × dpr`; and it overwrites alpha, harmless because every pixel is filled opaque.
 */
function drawMapRaster(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const { dpr } = paint
  const box = plotBox()
  const pxW = Math.max(1, Math.round(box.w * dpr))
  const pxH = Math.max(1, Math.round(box.h * dpr))
  const cellPx = Math.max(1, MAP_CELL_CSS_PX * dpr)
  const cols = Math.max(2, Math.ceil(pxW / cellPx))
  const rows = Math.max(2, Math.ceil(pxH / cellPx))

  const field = fieldFor(t.viewport, cols, rows)
  if (!field) return

  // Relative and clamped once per cell, not once per pixel.
  const ref0 = referenceDb.value
  const rel = new Float32Array(field.levelDb.length)
  for (let i = 0; i < rel.length; i++) rel[i] = clampLevel(field.levelDb[i]! - ref0)

  // Each pixel's place in cell units, centres at integers, computed once per column and per row.
  const x0s = new Int32Array(pxW)
  const x1s = new Int32Array(pxW)
  const txs = new Float32Array(pxW)
  for (let px = 0; px < pxW; px++) {
    const fx = Math.min(cols - 1, Math.max(0, ((px + 0.5) / pxW) * cols - 0.5))
    const x0 = Math.floor(fx)
    x0s[px] = x0
    x1s[px] = Math.min(cols - 1, x0 + 1)
    txs[px] = fx - x0
  }

  const lut = surfaceBandLut(ink())
  const image = ctx.createImageData(pxW, pxH)
  const data = image.data
  for (let py = 0; py < pxH; py++) {
    const fy = Math.min(rows - 1, Math.max(0, ((py + 0.5) / pxH) * rows - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(rows - 1, y0 + 1)
    const ty = fy - y0
    const r0 = y0 * cols
    const r1 = y1 * cols
    let offset = py * pxW * 4
    for (let px = 0; px < pxW; px++) {
      const a = x0s[px]!
      const b = x1s[px]!
      const tx = txs[px]!
      const top = rel[r0 + a]! + (rel[r0 + b]! - rel[r0 + a]!) * tx
      const bottom = rel[r1 + a]! + (rel[r1 + b]! - rel[r1 + a]!) * tx
      const index = surfaceBandIndex(top + (bottom - top) * ty) * 3
      data[offset++] = lut[index]!
      data[offset++] = lut[index + 1]!
      data[offset++] = lut[index + 2]!
      data[offset++] = 255
    }
  }
  ctx.putImageData(image, Math.round(box.x * dpr), Math.round(box.y * dpr))
}

/** The right half-plane, red-tinted: a pole there is an unstable system, a zero a non-minimum-phase one. */
function drawRhpTint(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const box = plotBox()
  const ox = Math.max(box.x, Math.min(box.x + box.w, t.toScreenX(0)))
  if (ox >= box.x + box.w) return
  ctx.save()
  ctx.fillStyle = color(RHP_TINT)
  ctx.fillRect(ox, box.y, box.x + box.w - ox, box.h)
  ctx.restore()
}

function farthestRadius(t: PlaneTransform): number {
  const v = t.viewport
  return Math.max(Math.hypot(v.xMin, v.yMin), Math.hypot(v.xMin, v.yMax), Math.hypot(v.xMax, v.yMin), Math.hypot(v.xMax, v.yMax))
}

/** "1 Hz", "10", "100", "1 kHz", "10k" — the design's ring labels, the prefixes spelled on the majors. */
function ringLabel(ring: FrequencyRing): string {
  return ring.major ? roundHzLabel(ring.hz) : decadeTickLabel(ring.hz)
}

/**
 * The rings of constant |s| — a decade apart on a log radius, every half tick on a linear one — thinned
 * on screen so the decades a log radius crowds into the origin by design do not draw as one blot.
 */
function frequencyRings(t: PlaneTransform): { ring: FrequencyRing; labelled: boolean }[] {
  const maxR = farthestRadius(t)
  const scale = Math.min(Math.abs(t.scaleX), Math.abs(t.scaleY))
  let rings: FrequencyRing[]
  if (props.scale === 'LogModulus') {
    rings = decadeRings(map.value, maxR)
  } else {
    const v = t.viewport
    rings = linearRings(maxR, niceStep(Math.max(Math.abs(v.xMin), Math.abs(v.xMax), Math.abs(v.yMin), Math.abs(v.yMax)), 3))
  }
  const out: { ring: FrequencyRing; labelled: boolean }[] = []
  let lastPx = -Infinity
  let lastLabelPx = -Infinity
  for (const ring of rings) {
    const px = ring.radius * scale
    if (px < 5 || px - lastPx < 6) continue
    const labelled = px - lastLabelPx >= 15
    out.push({ ring, labelled })
    lastPx = px
    if (labelled) lastLabelPx = px
  }
  return out
}

function drawRings(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const box = plotBox()
  const ox = t.toScreenX(0)
  const oy = t.toScreenY(0)
  const rings = frequencyRings(t)
  ctx.save()
  clipToPlot(ctx)
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  for (const { ring } of rings) {
    ctx.globalAlpha = ring.major ? 0.45 : 0.2
    ctx.strokeStyle = color(AXIS_INK)
    ctx.beginPath()
    ctx.ellipse(ox, oy, Math.abs(ring.radius * t.scaleX), Math.abs(ring.radius * t.scaleY), 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  // The labels sit just right of the +jω axis, above the ring they name, on a pill so a band behind
  // them does not take the number with it.
  setFont(ctx, 9.5, 600, MONO)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  // Clear of the green band's 5 px stroke on the axis.
  const labelX = Math.min(Math.max(ox, box.x), box.x + box.w - 50) + 6
  for (const { ring, labelled } of rings) {
    if (!labelled) continue
    const y = oy - Math.abs(ring.radius * t.scaleY)
    if (y < box.y + 14 || y > box.y + box.h) continue
    const text = ringLabel(ring)
    const w = ctx.measureText(text).width + 6
    ctx.fillStyle = color(PILL)
    ctx.beginPath()
    ctx.roundRect(labelX, y - 15, w, 13, 3)
    ctx.fill()
    ctx.fillStyle = color(AXIS_INK)
    ctx.fillText(text, labelX + 3, y - 5)
  }
  ctx.restore()
}

function drawMapAxes(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const box = plotBox()
  const ox = t.toScreenX(0)
  const oy = t.toScreenY(0)
  const right = box.x + box.w
  const bottom = box.y + box.h
  ctx.save()
  ctx.strokeStyle = color(AXIS_INK)
  ctx.lineWidth = 1
  ctx.beginPath()
  if (oy >= box.y && oy <= bottom) {
    ctx.moveTo(box.x, Math.round(oy) + 0.5)
    ctx.lineTo(right, Math.round(oy) + 0.5)
  }
  if (ox >= box.x && ox <= right) {
    ctx.moveTo(Math.round(ox) + 0.5, box.y)
    ctx.lineTo(Math.round(ox) + 0.5, bottom)
  }
  ctx.stroke()

  setFont(ctx, 12, 600, SANS)
  ctx.fillStyle = color(AXIS_INK)
  ctx.textBaseline = 'alphabetic'
  if (oy >= box.y && oy <= bottom) {
    ctx.textAlign = 'right'
    ctx.fillText('σ', right - 6, oy - 6)
  }
  if (ox >= box.x && ox <= right - 24) {
    ctx.textAlign = 'left'
    ctx.fillText('jω', ox + 8, box.y + 6 + 10)
  }

  // Which half is which, in the corners — said in words because the tint alone is a colour.
  setFont(ctx, 11.5, 600, SANS)
  if (ox > box.x + 100) {
    ctx.textAlign = 'left'
    ctx.fillStyle = color(GREEN_TEXT)
    ctx.fillText('LHP · stable', box.x + 8, box.y + 14)
  }
  if (ox < right - 110) {
    ctx.textAlign = 'right'
    ctx.fillStyle = color(RED_TEXT)
    ctx.fillText('RHP · unstable', right - 8, box.y + 14)
  }
  ctx.restore()
}

/** The measured band: the green stretch of the jω axis, mirrored, where the data actually spoke. */
function drawMapBand(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const b = band.value
  if (!b) return
  const m = map.value
  const ox = t.toScreenX(0)
  const lowRho = mappedRadius(m, b.lowHz)
  const highRho = mappedRadius(m, b.highHz)
  ctx.save()
  clipToPlot(ctx)
  ctx.strokeStyle = color(BAND_GREEN)
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const sign of [1, -1]) {
    ctx.moveTo(ox, t.toScreenY(sign * lowRho))
    ctx.lineTo(ox, t.toScreenY(sign * highRho))
  }
  ctx.stroke()
  ctx.restore()
}

function rootStroke(r: RootPoint, tone: PlaneRootTone): readonly [string, string] {
  return tone === 'rhp' ? RHP_COLOR : tone === 'out' ? OUT_COLOR : r.kind === 'pole' ? POLE_COLOR : ZERO_COLOR
}

/** A root's glyph — × or ○ in its tone — on a halo, so a marker in a saturated band stays readable. */
function drawRootGlyph(ctx: CanvasRenderingContext2D, r: RootPoint, px: number, py: number, halo = true) {
  const tone = toneOf(r)
  ctx.save()
  if (halo) {
    ctx.fillStyle = color(HALO)
    ctx.beginPath()
    ctx.arc(px, py, 9, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = color(rootStroke(r, tone))
  ctx.lineCap = 'round'
  ctx.beginPath()
  if (r.kind === 'pole') {
    ctx.lineWidth = 2.6
    ctx.moveTo(px - 5.5, py - 5.5)
    ctx.lineTo(px + 5.5, py + 5.5)
    ctx.moveTo(px + 5.5, py - 5.5)
    ctx.lineTo(px - 5.5, py + 5.5)
    ctx.stroke()
  } else {
    ctx.lineWidth = 2.4
    ctx.arc(px, py, 6, 0, Math.PI * 2)
    ctx.fillStyle = color(GROUND)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * The roots, then a label on each in-band pole pair and each right-half-plane root — the ones a reader
 * reads the map for — dropped rather than drawn over one already placed. A pair is labelled once, by
 * its upper conjugate.
 */
function drawMapRoots(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const box = plotBox()
  ctx.save()
  clipToPlot(ctx)
  const order: Record<PlaneRootTone, number> = { out: 0, zero: 1, pole: 2, rhp: 3 }
  const drawn = roots.value
    .map((r) => ({ r, tone: toneOf(r), p: toMapped(map.value, r.re, r.im) }))
    .sort((a, b) => order[a.tone] - order[b.tone])
  for (const { r, p } of drawn) drawRootGlyph(ctx, r, t.toScreenX(p.x), t.toScreenY(p.y))

  setFont(ctx, 10.5, 700, MONO)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'right'
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = []
  for (const { r, tone, p } of drawn) {
    if (r.im <= 0) continue
    const labelled = (tone === 'pole' && r.singularity.isPair) || tone === 'rhp'
    if (!labelled) continue
    const text = r.singularity.freqHz < ORIGIN_HZ ? '0 Hz' : formatHz(r.singularity.freqHz)
    const x = t.toScreenX(p.x) - 12
    const y = t.toScreenY(p.y) - 10
    const w = ctx.measureText(text).width
    const boxed = { x0: x - w - 2, y0: y - 11, x1: x + 2, y1: y + 3 }
    if (boxed.x0 < box.x || boxed.y0 < box.y) continue
    if (placed.some((q) => boxed.x0 < q.x1 && q.x0 < boxed.x1 && boxed.y0 < q.y1 && q.y0 < boxed.y1)) continue
    placed.push(boxed)
    ctx.fillStyle = color(tone === 'rhp' ? RED_TEXT : POLE_LABEL)
    ctx.fillText(text, x, y)
  }
  ctx.restore()
}

function drawRootHover(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const r = hoverRoot.value
  if (!r) return
  const p = toMapped(map.value, r.re, r.im)
  ctx.save()
  clipToPlot(ctx)
  ctx.strokeStyle = color(rootStroke(r, toneOf(r)))
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(t.toScreenX(p.x), t.toScreenY(p.y), 12, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

/**
 * The band key, in its own column beside the plot: the same nine bands, top band first, the passband
 * named in words and in its own colour. One key for the map and the relief, which use one scale.
 */
function drawColourKey(ctx: CanvasRenderingContext2D) {
  const box = plotBox()
  const x = paint.width - KEY_WIDTH + 14
  const n = SURFACE_BANDS.length
  const swatchH = Math.max(14, Math.min(30, (box.h - 24) / n))
  const total = swatchH * n
  const top = box.y + Math.max(18, (box.h - total) / 2)
  ctx.save()
  setFont(ctx, 10.5, 600, SANS)
  ctx.fillStyle = color(AXIS_INK)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('dB re passband', x, top - 8)
  for (let i = 0; i < n; i++) {
    const bandDef = SURFACE_BANDS[n - 1 - i]!
    const y = top + i * swatchH
    ctx.fillStyle = bandDef.colors[ink()]
    ctx.fillRect(x, y, 14, swatchH)
    ctx.strokeStyle = color(GROUND)
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, 13, swatchH - 1)
    setFont(ctx, 10, bandDef.passband ? 600 : 500, MONO)
    ctx.fillStyle = color(bandDef.passband ? PASSBAND_LABEL : KEY_LABEL)
    ctx.textBaseline = 'middle'
    ctx.fillText(bandDef.label, x + 20, y + swatchH / 2 + 0.5)
  }
  ctx.restore()
}

// --- the relief ----------------------------------------------------------------------------------

/** The painter's order of the relief's quads, which depends only on the grid and the view. */
let reliefOrder: { key: string; quads: Int32Array } | null = null

/**
 * The relief: the map's bands as a shaded surface, turned so the −jω half faces the viewer.
 *
 * Hidden surfaces are the painter's algorithm — every quad sorted by depth and filled back to front —
 * which needs no depth buffer on a height field seen from above. Each quad takes the band of its own
 * mean level, lit from the upper left, and the jω axis is drawn as a ridge along the column that falls
 * exactly on it: black, green over the measured band, heavier on the near half. Each ridge segment is
 * painted straight after the quads beside it, so a nearer peak still hides the part behind it.
 */
function drawRelief(ctx: CanvasRenderingContext2D) {
  const fit = effectiveFit.value
  if (!fit) return
  const viewport = baseViewport()
  const field = fieldFor(viewport, RELIEF_GRID, RELIEF_GRID)
  if (!field) return

  const box = plotBox()
  const proj = reliefProjector(box)
  const g = RELIEF_GRID
  const ref0 = referenceDb.value
  const heights = new Float32Array(g * g)
  const rel = new Float32Array(g * g)
  for (let i = 0; i < g * g; i++) {
    rel[i] = clampLevel(field.levelDb[i]! - ref0)
    heights[i] = reliefHeight(rel[i]!)
  }
  // Plane coordinates of a sample: the cell centres the field was evaluated at, so the middle column
  // is σ = 0 exactly.
  const uAt = (c: number) => -1 + (2 * (c + 0.5)) / g
  const vAt = (r: number) => 1 - (2 * (r + 0.5)) / g

  const orderKey = `${g}|${proj.depth(1, 0)}|${proj.depth(0, 1)}`
  if (!reliefOrder || reliefOrder.key !== orderKey) {
    const quads = Array.from({ length: (g - 1) * (g - 1) }, (_, i) => i)
    const depthOf = (i: number) => proj.depth((uAt(i % (g - 1)) + uAt((i % (g - 1)) + 1)) / 2, (vAt(Math.floor(i / (g - 1))) + vAt(Math.floor(i / (g - 1)) + 1)) / 2)
    quads.sort((a, b) => depthOf(a) - depthOf(b))
    reliefOrder = { key: orderKey, quads: Int32Array.from(quads) }
  }

  const surfaceInk = ink()
  const mid = (g - 1) / 2
  const du = 2 / g
  const m = map.value
  const b = band.value

  // The floor's outline first, so a deep stopband still shows where the plane is.
  ctx.save()
  const corners = [proj.project(uAt(0), vAt(0), 0), proj.project(uAt(g - 1), vAt(0), 0), proj.project(uAt(g - 1), vAt(g - 1), 0), proj.project(uAt(0), vAt(g - 1), 0)]
  ctx.strokeStyle = color(GRID_ZERO)
  ctx.lineWidth = 1
  ctx.beginPath()
  corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  ctx.closePath()
  ctx.stroke()

  const ridgeAfter = new Map<number, number>()
  // Each ridge segment r → r+1 is painted after the later of the two quads either side of it.
  {
    const rank = new Int32Array((g - 1) * (g - 1))
    reliefOrder.quads.forEach((q, i) => (rank[q] = i))
    for (let r = 0; r < g - 1; r++) {
      const left = rank[r * (g - 1) + mid - 1]!
      const right = rank[r * (g - 1) + mid]!
      ridgeAfter.set(Math.max(left, right), r)
    }
  }

  ctx.lineJoin = 'round'
  const quads = reliefOrder.quads
  for (let i = 0; i < quads.length; i++) {
    const q = quads[i]!
    const c = q % (g - 1)
    const r = Math.floor(q / (g - 1))
    const i00 = r * g + c
    const i01 = i00 + 1
    const i10 = i00 + g
    const i11 = i10 + 1
    const p00 = proj.project(uAt(c), vAt(r), heights[i00]!)
    const p01 = proj.project(uAt(c + 1), vAt(r), heights[i01]!)
    const p11 = proj.project(uAt(c + 1), vAt(r + 1), heights[i11]!)
    const p10 = proj.project(uAt(c), vAt(r + 1), heights[i10]!)
    const meanRel = (rel[i00]! + rel[i01]! + rel[i10]! + rel[i11]!) / 4
    const dhdu = ((heights[i01]! - heights[i00]!) + (heights[i11]! - heights[i10]!)) / (2 * du)
    // v runs up the plane while r runs down it, hence the sign.
    const dhdv = ((heights[i00]! - heights[i10]!) + (heights[i01]! - heights[i11]!)) / (2 * du)
    const fill = shadeHex(SURFACE_BANDS[surfaceBandIndex(meanRel)]!.colors[surfaceInk], facetShade(dhdu, dhdv))
    ctx.fillStyle = fill
    ctx.strokeStyle = fill
    ctx.lineWidth = 0.6
    ctx.beginPath()
    ctx.moveTo(p00.x, p00.y)
    ctx.lineTo(p01.x, p01.y)
    ctx.lineTo(p11.x, p11.y)
    ctx.lineTo(p10.x, p10.y)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    const ridgeRow = ridgeAfter.get(i)
    if (ridgeRow !== undefined) {
      const a = proj.project(0, vAt(ridgeRow), heights[ridgeRow * g + mid]!)
      const z = proj.project(0, vAt(ridgeRow + 1), heights[(ridgeRow + 1) * g + mid]!)
      const yMapped = viewport.yMax - ((viewport.yMax - viewport.yMin) * (ridgeRow + 1)) / g
      const fHz = Math.abs(toHz(m, 0, yMapped).imHz)
      const measured = b !== null && fHz >= b.lowHz && fHz <= b.highHz
      const near = vAt(ridgeRow) + vAt(ridgeRow + 1) < 0
      ctx.strokeStyle = color(measured ? BAND_GREEN : RIDGE)
      ctx.lineWidth = near ? 3 : 1.8
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(z.x, z.y)
      ctx.stroke()
      ctx.lineCap = 'butt'
    }
  }

  // The roots where they are in the plane, on the surface as drawn there: a pole on the top of its
  // spike, a zero at the foot of its pit. Marked on the floor instead they read as sitting on whatever
  // slope is painted over that spot, which is most of them; and at the model's own level a pole floats
  // above a mesh that samples its spike either side of the peak.
  const meshHeight = (u: number, v: number) => {
    const fc = Math.min(g - 1, Math.max(0, ((u + 1) * g) / 2 - 0.5))
    const fr = Math.min(g - 1, Math.max(0, ((1 - v) * g) / 2 - 0.5))
    const c0 = Math.floor(fc)
    const r0 = Math.floor(fr)
    const c1 = Math.min(g - 1, c0 + 1)
    const r1 = Math.min(g - 1, r0 + 1)
    const tc = fc - c0
    const tr = fr - r0
    const top = heights[r0 * g + c0]! * (1 - tc) + heights[r0 * g + c1]! * tc
    const low = heights[r1 * g + c0]! * (1 - tc) + heights[r1 * g + c1]! * tc
    return top * (1 - tr) + low * tr
  }
  const extent = viewport.xMax
  for (const r of roots.value) {
    const p = toMapped(m, r.re, r.im)
    const u = p.x / extent
    const v = p.y / extent
    if (Math.abs(u) > 1 || Math.abs(v) > 1) continue
    const s = proj.project(u, v, meshHeight(u, v))
    drawRootGlyph(ctx, r, s.x, s.y)
  }

  // Which way is which.
  setFont(ctx, 11, 600, SANS)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const left = proj.project(-1, 0, 0)
  const right = proj.project(1, 0, 0)
  const front = proj.project(0, -1, 0)
  ctx.fillStyle = color(GREEN_TEXT)
  ctx.fillText('−σ (LHP)', left.x + 30, left.y - 8)
  ctx.fillStyle = color(RED_TEXT)
  ctx.fillText('+σ (RHP)', right.x - 30, right.y + 18)
  ctx.fillStyle = color(AXIS_INK)
  ctx.fillText('−jω (mirror of +jω)', front.x, Math.min(front.y + 18, paint.height - 4))

  setFont(ctx, 11.5, 600, SANS)
  ctx.textAlign = 'left'
  ctx.fillText(
    'Black ridge = the jω axis, i.e. the Bode magnitude; green = the measured band on it. Peaks clipped at +40 dB.',
    insets.left + 12,
    20,
    Math.max(80, paint.width - insets.left - KEY_WIDTH - 12),
  )
  ctx.restore()
}

// --- the slice -----------------------------------------------------------------------------------

/** Samples per slice across the window — one every couple of pixels is past what a screen shows. */
const SLICE_SAMPLES = 700

/**
 * |H| along rays of constant damping, against log frequency, in dB re passband.
 *
 * ζ 0 is the jω axis: the Bode magnitude, drawn dashed over the measurement so a gap between the two
 * — a bad fit — shows. Every other ray is the model alone; a ray at a pole's own damping runs straight
 * through it, and the spike that makes is named, since a curve leaving the top reads as a fault
 * otherwise. The roots are marked along the bottom at their natural frequencies.
 */
function drawSlice(ctx: CanvasRenderingContext2D, t: PlaneTransform, showHover: boolean) {
  const fit = effectiveFit.value
  const box = plotBox()
  const right = box.x + box.w
  const bottom = box.y + box.h
  const v = t.viewport
  const b = band.value
  const ref0 = referenceDb.value

  ctx.save()
  // Out of band, greyed; the passband strip across the measured band.
  if (b) {
    const bx0 = Math.max(box.x, Math.min(right, t.toScreenX(Math.log10(b.lowHz))))
    const bx1 = Math.max(box.x, Math.min(right, t.toScreenX(Math.log10(b.highHz))))
    ctx.fillStyle = color(OUT_FILL)
    if (bx0 > box.x) ctx.fillRect(box.x, box.y, bx0 - box.x, box.h)
    if (bx1 < right) ctx.fillRect(bx1, box.y, right - bx1, box.h)
    const y3 = Math.max(box.y, t.toScreenY(3))
    const yM3 = Math.min(bottom, t.toScreenY(-3))
    if (bx1 > bx0 && yM3 > y3) {
      ctx.fillStyle = color(PASSBAND_FILL)
      ctx.fillRect(bx0, y3, bx1 - bx0, yM3 - y3)
    }
  }

  // Grid: every 10 dB up, every decade across; 0 dB darker.
  const yTicks: number[] = []
  const yStep = (v.yMax - v.yMin) / 10 > 15 ? 20 : (v.yMax - v.yMin) > 30 ? 10 : 5
  for (let y = Math.ceil(v.yMin / yStep) * yStep; y <= v.yMax + 1e-9; y += yStep) yTicks.push(Number(y.toFixed(6)))
  const xTicks: number[] = []
  for (let d = Math.ceil(v.xMin - 1e-9); d <= v.xMax + 1e-9; d++) xTicks.push(d)
  ctx.lineWidth = 1
  for (const y of yTicks) {
    const py = Math.round(t.toScreenY(y)) + 0.5
    ctx.strokeStyle = color(y === 0 ? GRID_ZERO : GRID)
    ctx.beginPath()
    ctx.moveTo(box.x, py)
    ctx.lineTo(right, py)
    ctx.stroke()
  }
  ctx.strokeStyle = color(GRID)
  ctx.beginPath()
  for (const x of xTicks) {
    const px = Math.round(t.toScreenX(x)) + 0.5
    ctx.moveTo(px, box.y)
    ctx.lineTo(px, bottom)
  }
  ctx.stroke()

  setFont(ctx, 10, 500, MONO)
  ctx.fillStyle = color(KEY_LABEL)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const tick of thinPositions(yTicks.map((y) => ({ at: t.toScreenY(y), v: y })), 14)) {
    ctx.fillText(tick.v > 0 ? `+${tick.v}` : tick.v < 0 ? `−${Math.abs(tick.v)}` : '0', box.x - 8, tick.at)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  for (const tick of thinPositions(xTicks.map((x) => ({ at: t.toScreenX(x), v: x })), 30)) {
    ctx.fillText(decadeTickLabel(Math.pow(10, tick.v)), tick.at, bottom + 16)
  }

  // The band's and the stretches' own words, along the top.
  if (b) {
    const bx0 = t.toScreenX(Math.log10(b.lowHz))
    const bx1 = t.toScreenX(Math.log10(b.highHz))
    setFont(ctx, 10.5, 600, SANS)
    ctx.fillStyle = color(GREEN_TEXT)
    const cx = (Math.max(box.x, bx0) + Math.min(right, bx1)) / 2
    if (Math.min(right, bx1) - Math.max(box.x, bx0) > 90) ctx.fillText('measured band', cx, box.y + 14)
    setFont(ctx, 10, 500, SANS)
    ctx.fillStyle = color(OUT_TEXT)
    if (bx0 - box.x > 30) ctx.fillText('out', (box.x + bx0) / 2, box.y + 14)
    if (right - bx1 > 30) ctx.fillText('out', (bx1 + right) / 2, box.y + 14)
  }

  ctx.save()
  clipToPlot(ctx)
  // The measurement first, so the jω slice is read over it: where the fit is good, the dashes sit on it.
  const measured = readCurve.value
  if (measured.length > 1) {
    ctx.strokeStyle = color(MEASURED)
    ctx.lineWidth = paintExport ? 2.5 : props.thickLines ? 2.6 : 2
    ctx.beginPath()
    let started = false
    for (const p of measured) {
      if (!(p.freqHz > 0)) continue
      const x = t.toScreenX(Math.log10(p.freqHz))
      const y = t.toScreenY(p.magDb - ref0)
      if (!started) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
      started = true
    }
    ctx.stroke()
  }

  if (fit) {
    // Least damped last, so the jω axis — the one that can be checked — is on top.
    const shown = [...slices.shown.value].sort((a, z) => z - a)
    for (const zeta of shown) {
      ctx.strokeStyle = color(sliceInk(zeta))
      ctx.lineWidth = (zeta === 0 ? 2.2 : 1.8) * (paintExport ? 1.25 : props.thickLines ? 1.3 : 1)
      ctx.setLineDash(zeta === 0 ? [7, 4] : [])
      ctx.beginPath()
      for (let i = 0; i <= SLICE_SAMPLES; i++) {
        const lx = v.xMin + ((v.xMax - v.xMin) * i) / SLICE_SAMPLES
        const p = slicePoint(zeta, Math.pow(10, lx))
        const level = modelLevelDb(fit.model, p.sigmaHz, p.omegaHz) - ref0
        // Held just past the window, so a spike leaves the top as a spike rather than as a gap.
        const y = t.toScreenY(Math.max(v.yMin - 40, Math.min(v.yMax + 40, Number.isFinite(level) ? level : v.yMax + 40)))
        const x = t.toScreenX(lx)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
  }
  ctx.restore()

  if (fit) {
    // The roots along the bottom, at their natural frequencies; a right-half-plane root gets a dashed
    // tick up from the axis, as the design has it, so it is found among the others.
    const rowY = bottom - 14
    const seen = new Set<unknown>()
    for (const r of roots.value) {
      if (r.im < 0 || seen.has(r.singularity)) continue
      seen.add(r.singularity)
      const f = r.singularity.freqHz
      if (!(f >= ORIGIN_HZ)) continue
      const lx = Math.log10(f)
      if (lx < v.xMin || lx > v.xMax) continue
      const x = t.toScreenX(lx)
      if (toneOf(r) === 'rhp') {
        ctx.strokeStyle = color(RHP_COLOR)
        ctx.globalAlpha = 0.4
        ctx.setLineDash([2, 2])
        ctx.beginPath()
        ctx.moveTo(x, bottom)
        ctx.lineTo(x, rowY + 8)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.globalAlpha = 1
      }
      drawRootGlyph(ctx, r, x, rowY, false)
    }

    // A ray through a pole spikes; say so beside the spike.
    setFont(ctx, 10.5, 600, SANS)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'alphabetic'
    let line = 0
    for (const zeta of slices.shown.value) {
      if (zeta === 0) continue
      const pole = polesOnRay(roots.value, zeta)[0]
      if (!pole) continue
      const lx = Math.log10(pole.singularity.freqHz)
      if (lx < v.xMin || lx > v.xMax) continue
      const x = Math.max(box.x + 160, t.toScreenX(lx) - 14)
      const y = box.y + 37 + line * 32
      ctx.fillStyle = color(sliceInk(zeta))
      ctx.fillText(`${zetaLabel(zeta)} runs through`, x, y)
      ctx.fillText(`the ${formatHz(pole.singularity.freqHz)} pole → spike`, x, y + 14)
      line++
    }
  }

  // The frame and the captions.
  ctx.strokeStyle = color(GRID_ZERO)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(box.x + 0.5, box.y)
  ctx.lineTo(box.x + 0.5, bottom + 0.5)
  ctx.lineTo(right, bottom + 0.5)
  ctx.stroke()
  setFont(ctx, 11, 600, SANS)
  ctx.fillStyle = color(AXIS_INK)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('frequency (Hz, log)', right, bottom + 34)
  ctx.save()
  ctx.translate(14, box.y + box.h / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.textAlign = 'center'
  ctx.fillText('|H| (dB re passband)', 0, 0)
  ctx.restore()

  if (showHover && hoverSlice.value && fit) {
    const x = t.toScreenX(Math.log10(hoverSlice.value.freqHz))
    if (x >= box.x && x <= right) {
      ctx.strokeStyle = color(GRID_ZERO)
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.moveTo(Math.round(x) + 0.5, box.y)
      ctx.lineTo(Math.round(x) + 0.5, bottom)
      ctx.stroke()
      ctx.setLineDash([])
      for (const reading of hoverSlice.value.levels) {
        if (!Number.isFinite(reading.relDb) || reading.relDb < v.yMin || reading.relDb > v.yMax) continue
        ctx.fillStyle = color(sliceInk(reading.zeta))
        ctx.beginPath()
        ctx.arc(x, t.toScreenY(reading.relDb), 3.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.restore()
}

// --- hover and zoom ------------------------------------------------------------------------------

const hoverRoot = ref<RootPoint | null>(null)
const hoverPoint = ref<{ sigmaHz: number; omegaHz: number; relDb: number } | null>(null)
const hoverSlice = ref<{ freqHz: number; levels: { zeta: number; relDb: number }[] } | null>(null)
const dragStart = ref<{ x: number; y: number } | null>(null)
const dragNow = ref<{ x: number; y: number } | null>(null)

function localPoint(event: PointerEvent) {
  const el = canvas.value!
  const rect = el.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

const annotationOverlay = useAnnotationOverlay({
  view: () => SPLANE_ANNOTATION_VIEW,
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: () => {
    const box = container.value
    if (!box || !transform || !annotatable.value) return null
    const width = box.clientWidth || 800
    const height = box.clientHeight || chartHeight.value
    return planeAnnotationPlot(transform, { width, height }, insetsFor('Heatmap'), { x: 'sigmaHz', y: 'jwHz' }, canvas.value?.getContext('2d') ?? null)
  },
  surface: () => container.value,
  overlayRect: () => {
    const box = container.value
    if (!box) return null
    return { left: 0, top: 0, width: box.clientWidth || 800, height: box.clientHeight || chartHeight.value }
  },
  redraw: () => draw(),
})

function onWindowKeyDown(event: KeyboardEvent) {
  annotationOverlay.onWindowKeyDown(event)
}

watch(
  () => [annotationList.value, props.annotationNumbers, annotationArmed.value, mode.value] as const,
  () => draw(),
  { deep: true },
)

/** The relief has no plane to drag a box on: its window is the map's, unzoomed. */
const zoomable = computed(() => mode.value !== 'Relief')

function onPointerDown(event: PointerEvent) {
  if (!zoomable.value && !(annotatable.value && annotationArmed.value)) return
  const point = localPoint(event)
  dragStart.value = point
  dragNow.value = point
  canvas.value?.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  const point = localPoint(event)
  if (dragStart.value) {
    dragNow.value = point
    draw()
    drawDragBox()
    return
  }
  updateHover(point)
  draw()
}

function clearHover() {
  hoverRoot.value = null
  hoverPoint.value = null
  hoverSlice.value = null
}

function onPointerLeave() {
  clearHover()
  draw()
}

function updateHover(point: { x: number; y: number }) {
  const t = transform
  const fit = effectiveFit.value
  clearHover()
  if (!t || !fit || mode.value === 'Relief') return
  const box = { x: insets.left, y: insets.top, w: paint.width - insets.left - insets.right, h: paint.height - insets.top - insets.bottom }
  if (point.x < box.x || point.x > box.x + box.w || point.y < box.y || point.y > box.y + box.h) return

  if (mode.value === 'Slice') {
    const freqHz = Math.pow(10, t.toWorldX(point.x))
    hoverSlice.value = {
      freqHz,
      levels: slices.shown.value.map((zeta) => {
        const p = slicePoint(zeta, freqHz)
        return { zeta, relDb: modelLevelDb(fit.model, p.sigmaHz, p.omegaHz) - referenceDb.value }
      }),
    }
    return
  }
  hoverRoot.value = nearestRoot(roots.value, point.x, point.y, (r) => {
    const p = toMapped(map.value, r.re, r.im)
    return { x: t.toScreenX(p.x), y: t.toScreenY(p.y) }
  })
  if (hoverRoot.value) return
  const s = toHz(map.value, t.toWorldX(point.x), t.toWorldY(point.y))
  hoverPoint.value = { sigmaHz: s.reHz, omegaHz: s.imHz, relDb: modelLevelDb(fit.model, s.reHz, s.imHz) - referenceDb.value }
}

function onPointerUp(event: PointerEvent) {
  const start = dragStart.value
  const point = localPoint(event)
  dragStart.value = null
  dragNow.value = null
  // Armed on the map, the drag this chart already rubber-bands becomes the annotation gesture;
  // unarmed, or in a view that carries no notes, it falls through to the zoom.
  if (start && annotatable.value && annotationArmed.value === 'box') {
    annotationOverlay.placeBoxFrom({
      left: Math.min(start.x, point.x),
      top: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    })
    draw()
    return
  }
  if (start && annotatable.value && annotationArmed.value !== null) {
    const moved = Math.abs(point.x - start.x) > 4 || Math.abs(point.y - start.y) > 4
    if (!moved) {
      annotationOverlay.placeAt(point, annotationArmed.value)
      draw()
      return
    }
  }

  if (start && transform && zoomable.value) {
    const selected = dragZoomViewport(start, point, transform)
    if (selected) zoomViewport.value = selected
  }
  draw()
}

function drawDragBox() {
  const el = canvas.value
  const start = dragStart.value
  const now = dragNow.value
  if (!el || !start || !now) return
  const ctx = el.getContext('2d')
  if (!ctx) return
  const dpr = window.devicePixelRatio || 1
  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.strokeStyle = color(AXIS_INK)
  ctx.setLineDash([4, 3])
  ctx.lineWidth = 1
  ctx.strokeRect(start.x, start.y, now.x - start.x, now.y - start.y)
  ctx.restore()
}

/** "−12.3 dB" re passband, or ∞ at a pole. */
function relLabel(relDb: number): string {
  if (!Number.isFinite(relDb)) return relDb > 0 ? '∞' : '−∞'
  const v = Number(relDb.toFixed(1)) + 0
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`
}

function signedHz(hz: number): string {
  return `${hz < 0 ? '−' : ''}${formatHz(Math.abs(hz))}`
}

const hoverRootText = computed(() => (hoverRoot.value ? rootTooltip(hoverRoot.value.singularity, hoverRoot.value.kind, band.value) : null))

/** Where the hover pill sits: the plot's bottom-left corner, clear of the corner captions. */
const pillStyle = computed(() => {
  const i = insetsFor(mode.value)
  return { left: `${i.left + 8}px`, bottom: `${i.bottom + (mode.value === 'Slice' ? 30 : 8)}px` }
})

// --- the legend ----------------------------------------------------------------------------------

const hasRhp = computed(() => allRoots.value.some((r) => r.singularity.isRhp))
const hasOut = computed(() => roots.value.some((r) => toneOf(r) === 'out'))

// --- export --------------------------------------------------------------------------------------

/**
 * The chart as a PNG, light whatever the theme and at a device ratio of 1. `monochrome` is honoured
 * here rather than left to the report's post-process: the band scale has its own grey ramp, which
 * keeps every band distinct where a desaturated hue would merge neighbours.
 */
async function exportPng({
  width,
  height,
  captureZoom = false,
  monochrome = false,
  primaryLabel,
}: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header
  const plot = document.createElement('canvas')
  plot.width = width
  plot.height = plotHeight
  const ctx = plot.getContext('2d')
  if (!ctx) throw new Error('Could not get a 2D context for the chart export.')

  try {
    paintMono = monochrome
    renderScene(
      ctx,
      width,
      plotHeight,
      false,
      (captureZoom ? zoomViewport.value : null) ?? baseViewportForMode(),
      false,
      true,
      1,
    )
  } finally {
    paintMono = false
    paint = { ...paint, dark: isDark.value, dpr: window.devicePixelRatio || 1 }
    // The cache now holds the export's geometry; drop it so the next on-screen paint evaluates its own.
    cachedField = null
  }

  const fit = effectiveFit.value
  const order = fit ? `, ${fitOrderLabel(fit)}` : ''
  const scaleName = props.scale === 'LogModulus' ? 'log-modulus' : 'linear'
  const view = mode.value === 'Slice' ? 'slices along constant ζ' : mode.value === 'Relief' ? 'relief' : 'map'
  const of = fitRunLabel.value ? ` of ${fitRunLabel.value}` : ''
  const title = `|H(s)| ${view}${of} — s-plane in Hz, ${scaleName} radius${order}`
  const legend =
    mode.value === 'Slice'
      ? [
          ...slices.shown.value.map((zeta) => ({
            label: zeta === 0 ? 'ζ 0 · jω axis (Bode)' : zetaLabel(zeta),
            color: sliceInk(zeta)[0],
            ...(zeta === 0 ? { dash: [7, 4] } : {}),
          })),
          ...(readCurve.value.length > 1
            ? [{ label: fitRun.value === 'live' ? (primaryLabel ?? 'Measured') : (fitRunLabel.value ?? primaryLabel ?? 'Measured'), color: MEASURED[0] }]
            : []),
        ]
      : [
          { label: 'Pole', color: POLE_COLOR[0] },
          { label: 'Zero', color: ZERO_COLOR[0] },
          { label: 'Measured band on jω', color: BAND_GREEN[0] },
          ...(hasRhp.value ? [{ label: 'Right half-plane', color: RHP_COLOR[0] }] : []),
        ]
  return composeChartPng({ width, height, plotCanvas: plot, headerHeight: header, title, legend })
}

// --- lifecycle -----------------------------------------------------------------------------------

let observer: ResizeObserver | null = null

onMounted(() => {
  window.addEventListener('keydown', onWindowKeyDown)
  draw()
  observer = new ResizeObserver(() => draw())
  if (container.value) observer.observe(container.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeyDown)
  observer?.disconnect()
  observer = null
})

watch(
  () => [
    props.traces,
    props.overlays,
    props.fit,
    props.fitOrder,
    mode.value,
    props.scale,
    props.thickLines,
    props.hideOutOfBandRoots,
    props.invertSign,
    props.restoreDelay,
    props.xFromHz,
    props.xToHz,
    slices.shown.value,
    isDark.value,
  ],
  () => draw(),
  { deep: true },
)

// `curve` is the *read* curve: the pole-zero panel fits whatever the plot presents as run 0.
defineExpose({ curve: readCurve, fitRuns, fitRun, exportPng })
</script>

<template>
  <!-- A card like every other chart: header, plot, legend, then the amber line when there is one. -->
  <div ref="root" class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-2 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack: false, back: resetZoom, reset: resetZoom, root, currentWindow: () => null }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-2 px-3 pb-3' : 'contents'">
    <div class="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-neutral-500 dark:text-neutral-400">
      <span v-if="fitSummary" class="min-w-0 text-[12.5px] text-neutral-700 dark:text-neutral-300">
        Fitted model<template v-if="fitRunLabel"> of <span class="font-medium">{{ fitRunLabel }}</span></template> · {{ fitSummary.order }} ·
        <span :class="fitSummary.poor ? 'text-amber-700 dark:text-amber-400' : 'text-green-700 dark:text-green-400'">{{ fitSummary.rms }}</span>
        <template v-if="fitSummary.band"> · {{ fitSummary.band }}</template>
      </span>
      <span v-else class="min-w-0">No fitted model to draw</span>
      <span class="flex-1" />
      <span class="flex shrink-0 flex-wrap items-center gap-2">
        <button
          v-if="zoomed && !props.chrome"
          type="button"
          class="inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 btn-action"
          title="Back to the window this view opens on."
          @click="resetZoom"
        >
          <ToolbarIcon name="reset-zoom" />
          Reset zoom
        </button>
        <span class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">Surface</span>
        <SegmentedToggle v-model="mode" :options="SURFACE_MODES" group-label="Surface" />
        <ExpandToggle v-if="!props.chrome" :target="root" />
      </span>
    </div>

    <!-- The slice's rays: a chip each, on and off; "+ add" puts another damping ratio on the plot. -->
    <div v-if="mode === 'Slice'" class="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
      Slices
      <span class="inline-flex flex-wrap items-center gap-1">
        <span
          v-for="zeta in slices.all.value"
          :key="zeta"
          class="hs-chip"
          :class="slices.shown.value.includes(zeta) ? 'hs-chip-on' : ''"
        >
          <button
            type="button"
            class="inline-flex items-center gap-1.5"
            :aria-pressed="slices.shown.value.includes(zeta)"
            :title="zeta === 0 ? 'The jω axis: the Bode magnitude, the one slice the measurement can check.' : `|H| along the ray of damping ${zeta} (Q ${(1 / (2 * zeta)).toPrecision(2)}).`"
            @click="slices.toggle(zeta)"
          >
            <span class="inline-block h-0.5 w-2.5 rounded" :style="{ background: themed(sliceInk(zeta)) }" />
            {{ zetaLabel(zeta) }}
          </button>
          <button
            v-if="!DEFAULT_SLICE_ZETAS.includes(zeta)"
            type="button"
            class="-mr-1 px-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            :aria-label="`Remove ${zetaLabel(zeta)}`"
            title="Remove this slice"
            @click="slices.remove(zeta)"
          >×</button>
        </span>
        <span v-if="adding" class="hs-chip hs-chip-on">
          ζ
          <input
            ref="addInput"
            v-model="addText"
            type="text"
            inputmode="decimal"
            class="w-12 bg-transparent font-mono outline-none"
            :class="addInvalid ? 'text-red-600 dark:text-red-400' : ''"
            :title="addInvalid ? `A damping ratio from 0 to 1${slices.added.value.length >= MAX_ADDED_SLICES ? `, and at most ${MAX_ADDED_SLICES} added` : ''}.` : 'A damping ratio from 0 to 1 — Enter adds it, Esc cancels.'"
            placeholder="0.3"
            @keydown.enter.prevent="commitAdd"
            @keydown.esc.prevent="cancelAdd"
            @input="addInvalid = false"
            @blur="cancelAdd"
          />
        </span>
        <button
          v-else
          type="button"
          class="hs-chip"
          title="Add a slice along another damping ratio."
          @click="openAdd"
        >ζ + add</button>
      </span>
      <span class="flex-1" />
      <span>log f · dB</span>
    </div>

    <div ref="container" class="plot-surface relative w-full" :style="{ height: `${chartHeight}px` }">
      <canvas
        ref="canvas"
        class="h-full w-full touch-none"
        :class="annotationArmed && annotatable ? 'cursor-crosshair' : ''"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointerleave="onPointerLeave"
        @click="annotationOverlay.onClick"
      />
      <ChartAnnotationOverlay :controller="annotationOverlay" />

      <!-- The reading under the pointer, in the plot's corner rather than in the header, which says
           what the fit is and must not flicker away while the pointer moves. -->
      <div
        v-if="hoverRoot || hoverPoint || hoverSlice"
        class="pointer-events-none absolute flex max-w-[80%] flex-wrap gap-x-3 gap-y-0.5 rounded-md border border-neutral-200 bg-white/90 px-2 py-1 font-mono text-[11px] text-neutral-600 shadow-sm dark:border-neutral-700 dark:bg-neutral-900/90 dark:text-neutral-300"
        :style="pillStyle"
      >
        <template v-if="hoverRoot && hoverRootText">
          <span class="text-neutral-900 dark:text-neutral-100">{{ hoverRootText.title }}</span>
          <span>{{ hoverRootText.detail }}</span>
        </template>
        <template v-else-if="hoverPoint">
          <span class="text-neutral-900 dark:text-neutral-100">{{ relLabel(hoverPoint.relDb) }}</span>
          <span>σ/2π {{ signedHz(hoverPoint.sigmaHz) }}</span>
          <span>jω/2π {{ signedHz(hoverPoint.omegaHz) }}</span>
        </template>
        <template v-else-if="hoverSlice">
          <span class="text-neutral-900 dark:text-neutral-100">{{ formatHz(hoverSlice.freqHz) }}</span>
          <span v-for="reading in hoverSlice.levels" :key="reading.zeta" :style="{ color: themed(sliceInk(reading.zeta)) }">
            {{ zetaLabel(reading.zeta) }} {{ relLabel(reading.relDb) }}
          </span>
        </template>
      </div>
    </div>

    <!-- The legend, under the plot, in the DOM so it costs the plot nothing. -->
    <div
      v-if="effectiveFit && mode === 'Heatmap'"
      class="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-neutral-100 px-1 pt-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
    >
      <span class="inline-flex items-center gap-1.5">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" :stroke="themed(POLE_COLOR)" stroke-width="2.4" stroke-linecap="round" /></svg>
        pole
      </span>
      <span class="inline-flex items-center gap-1.5">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="none" :stroke="themed(ZERO_COLOR)" stroke-width="2.2" /></svg>
        zero
      </span>
      <span v-if="hasOut" class="inline-flex items-center gap-1.5">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" :stroke="themed(OUT_COLOR)" stroke-width="2.4" stroke-linecap="round" /></svg>
        out of band
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="inline-block h-[5px] w-3.5 rounded-[3px]" :style="{ background: themed(BAND_GREEN) }" />
        measured band on jω
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="pz-swatch-rhp inline-block h-2.5 w-3.5 rounded-[3px]" />
        RHP
      </span>
      <span class="inline-flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" :stroke="themed(AXIS_INK)" stroke-width="2.4" stroke-dasharray="3 3" /></svg>
        {{ props.scale === 'LogModulus' ? 'decade rings' : 'frequency rings' }}
      </span>
      <span v-if="hiddenRootCount > 0" class="pz-legend-hidden">{{ hiddenRootCount }} out of band, hidden</span>
    </div>
    <div
      v-else-if="effectiveFit && mode === 'Slice'"
      class="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-neutral-100 px-1 pt-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
    >
      <span v-for="zeta in slices.shown.value" :key="zeta" class="inline-flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true">
          <path d="M1 4h20" :stroke="themed(sliceInk(zeta))" stroke-width="2.4" :stroke-dasharray="zeta === 0 ? '7 4' : undefined" />
        </svg>
        {{ zeta === 0 ? 'ζ 0 · jω axis (Bode)' : zetaLabel(zeta) }}
      </span>
      <span v-if="readCurve.length > 1" class="inline-flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" :stroke="themed(MEASURED)" stroke-width="2.4" /></svg>
        measured
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="inline-block h-2.5 w-3.5 rounded-[3px]" :style="{ background: themed(PASSBAND_FILL) }" />
        passband ±3 dB
      </span>
    </div>

    <p v-if="effectiveFit && mode === 'Slice'" class="px-1 text-xs text-neutral-500 dark:text-neutral-400">
      A slice is |H| along one ray of the s-plane. ζ 0 is the jω axis: that is the Bode magnitude, and the
      only one the measurement can check.
    </p>

    <div
      v-if="warning"
      class="-mx-3 -mb-3 flex items-start gap-2 rounded-b-xl border-t border-amber-100 bg-amber-50 px-4 py-2.5 text-xs text-orange-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="mt-px shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true">
        <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      </svg>
      <span>{{ warning }}</span>
    </div>

    <p v-if="readCurve.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">
      <template v-if="traces.length === 0 && overlays.length === 0">
        No response measured yet. Press {{ props.runLabel ?? 'Run' }}.
      </template>
      <template v-else-if="phaseKind === 'None'">
        This run measured no phase, so it has no complex response to model. Turn the right-channel
        generator on and make it the reference.
      </template>
      <template v-else-if="phaseKind === 'ChannelDifference'">
        This run's gain is measured against the generator while its phase is measured against the
        right input — two different ratios, which cannot be combined into one complex response. Make
        the right channel the reference.
      </template>
      <template v-else> Nothing inside the plotted frequency window. </template>
    </p>
    </div>
  </div>
</template>
