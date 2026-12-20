<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CursorReadout from './CursorReadout.vue'
import CollapsedSideColumn from './CollapsedSideColumn.vue'
import {
  floatingCardPlacement,
  signedReading,
  type ReadoutColumn,
  type ReadoutMode,
  type ReadoutRow,
} from '../charts/cursorReadout'
import { useChartReadout, type NicholsPhaseMode } from '../composables/useChartReadout'
import { evaluateModel } from '../response/rationalFit'
import { wrap180 } from '../response/margins'
import type { OverlayEntry } from '../composables/useMeasurements'
import type { ResponsePhaseKindName } from '../api/client'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { CHART_EXPORT_HEADER_PX, composeChartPng, type ChartExportOptions } from '../charts/exportChart'
import ExpandToggle from './ExpandToggle.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import { fitTransform, niceTicks, thinPositions, type PlaneTransform, type Viewport } from '../charts/planeTransform'
import { dragZoomViewport } from '../charts/dragZoom'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { useAnnotationOverlay } from '../charts/useAnnotationOverlay'
import { annotationTheme } from '../charts/annotationPainter'
import { planeAnnotationPlot, planeGeometryKey } from '../charts/planeAnnotations'
import ChartAnnotationOverlay from './ChartAnnotationOverlay.vue'
import {
  mappedRadius,
  mappedWindow,
  plainRadius,
  sPlaneMap,
  surfaceViewport,
  toMapped,
  windowHz,
  type SPlaneScale,
} from '../response/splaneScale'
import type { ResponseAutoWindow } from '../response/autoWindow'
import { useResponseComplexCurve } from '../composables/useResponseComplexCurve'
import type { ComplexPoint } from '../response/complexPlane'
import { stabilityMargins } from '../response/margins'
import { fitRational, suggestOrder, type FitResult } from '../response/rationalFit'
import {
  fitRootPoints,
  nearestRoot,
  visibleRoots,
  type RootPoint,
} from '../response/poleZeroMap'
import {
  MIN_LINEAR_EXTENT,
  criticalPhases,
  nicholsPoint,
  nicholsViewport,
  nyquistPoint,
  symmetricExtent,
  type NyquistRadiusMode,
  type PlanePoint,
} from '../response/projection'
import { formatHz } from '../response/format'
import { useAppTheme } from '../composables/useAppTheme'
import { EXPORT_GRID_WIDTH_SCALE, exportGridStroke } from '../charts/palette'
import { responseResultPair } from '../measurements/responseOverlayColors'
import { lineStylePair, resolveLineStyle, type LineStyleOverrides } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import SegmentedToggle from './SegmentedToggle.vue'
import type { SegmentedOption } from '../panels/segmented'
import type { PlaneInsets } from '../charts/planeTransform'
import {
  crowdedRoots,
  decadeFrequencies,
  decadeRings,
  gainRings,
  insetExtentHz,
  linearRings,
  nearestInFrequency,
  isCriticalPhase,
  nicholsCrossing,
  nicholsPhaseTicks,
  nicholsWrapDeg,
  niceStep,
  onePlusGContour,
  planeRootTone,
  rootMapLabel,
  rootTooltip,
  sampleModel,
  signedDegLabel,
  thinByDistance,
  traceCrossing,
  unityCrossings,
  zetaRayDirection,
  zetaRayLabel,
  ZETA_RAYS,
  type FrequencyRing,
  type PlaneRootTone,
  roundHzLabel,
} from '../response/planeDecor'

/**
 * The complex-plane views of a response measurement: Nyquist (Re/Im), Nichols (phase/gain) and
 * the pole–zero map (the fitted model's roots in the s-plane, in hertz).
 *
 * Hand-drawn on a canvas rather than built on uPlot, and that is forced rather than chosen. uPlot
 * wants an ascending x array — `FrequencyResponseChart` gives it log frequency and its cursor
 * indexes `u.data[0]` by x — while both of these curves are *parametric* in frequency: Re(f) is not
 * monotonic, and neither is unwrapped phase. A custom `paths` builder can draw the polyline, but the
 * two things this chart actually needs beyond that — a nearest-point cursor and a true equal aspect
 * — have to be hand-rolled either way, which leaves a uPlot instance with a fake x axis and its own
 * cursor. So: a canvas.
 *
 * One component for all three projections. Nyquist and Nichols differ in exactly three things — the
 * point map, the decorations, and whether the aspect is locked — and share the polyline, the
 * overlays, the hover readout, the zoom and the theme. The pole–zero map draws no contour at all:
 * it is a different plane (s, not G(jω) — see response/poleZeroMap.ts), so it shares the canvas,
 * the grid, the zoom and the legend, and draws the roots where the others draw the curve.
 */
const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
/** The measurement's notes, across its charts; this one draws the open projection's. */
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

// `annotationNumbers` is defaulted rather than left absent: Vue casts an absent Boolean prop
// with no default to `false`, which silently turned the ordinal badges off on every chart but
// the FFT's -- see AnnotationOverlayOptions.numbers for the whole of it.
const props = withDefaults(defineProps<{
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  /**
   * The measurement's own line styles (charts/lineStyles.ts). Left out on screen, where the open
   * measurement's are read from the store; a report passes the stored measurement's.
   */
  lineStyleOverrides?: LineStyleOverrides
  /**
   * The chart card's three rows above the plot (status strip, toolbar, legend), drawn by
   * ResponseChartChrome through the `chrome` slot: the chart drops its own frame padding, its expand
   * button and the header controls the chrome now carries. Left out — a report — it is as it was.
   */
  chrome?: boolean
  traces: ResponseTrace[]
  overlays: OverlayEntry[]
  projection: 'Nyquist' | 'Nichols' | 'PoleZero'
  radiusMode: NyquistRadiusMode
  radiusFloorDb: number
  /**
   * How the **pole–zero map** lays out radius; Nyquist and Nichols ignore it, since neither is an
   * s-plane. Shared with the |H(s)| surface so the two s-plane views cannot disagree about where a
   * root sits — see `response/splaneScale.ts` for why a DUT with decades of roots needs it.
   */
  scale: SPlaneScale
  /**
   * **Nichols**: whether the gain axis is fitted to the curve, and the dB window it uses when it is
   * not. The phase axis is always fitted — see `nicholsViewport` for why it has no pair of its own.
   */
  nicholsAutoGain: boolean
  nicholsTopDb: number
  nicholsBottomDb: number
  /**
   * **Pole–zero map**: whether the window is fitted to the roots, and the window in hertz when it
   * is not — σ/2π along x, jω/2π up y, signed, and warped by `scale` like everything else on that
   * plane. See `equalAspect`: a hand-set window is honoured exactly rather than squared off.
   */
  poleZeroAutoWindow: boolean
  poleZeroXMinHz: number
  poleZeroXMaxHz: number
  poleZeroYMinHz: number
  poleZeroYMaxHz: number
  /** Adds 180°: the summing-junction inversion the measurement cannot see. */
  invertSign: boolean
  /**
   * Draw the fitted model over the measurement on Nyquist and Nichols. The pole-zero map ignores
   * it: there the fit is not an overlay on the measurement, it is the content.
   */
  showFittedModel: boolean
  /** Pole-zero map: leave out the roots the fit placed outside the measured band - see visibleRoots. */
  hideOutOfBandRoots: boolean
  /** Puts back the bulk delay the chirp estimator removed. Null latency means there is none. */
  restoreDelay: boolean
  latencySamples: number | null
  sampleRateHz: number | null
  phaseKind: ResponsePhaseKindName
  xFromHz: number
  xToHz: number
  thickLines: boolean
  showDataPoints: boolean
  runLabel?: string
  /**
   * The fit order to use when no panel is mounted — a report render. Null keeps the automatic order,
   * which is what every report did before the orders were stored. Passing the stored pair is what
   * keeps a chapter's map the same map the screen showed: the order is a judgement the user made by
   * reading the residual, and a report that quietly re-fits at a different one describes a different
   * model.
   */
  fitOrder?: { poles: number; zeros: number } | null
  /**
   * The fitted rational model — the pole/zero panel's — drawn over the measurement as a dashed
   * curve on Nyquist and Nichols, and as the roots themselves on the pole–zero map. The dashed
   * curve is what makes the pole/zero table falsifiable: a list of roots whose model does not track
   * the measured contour is a description of nothing, and only the residual shows it. Null when no
   * panel is mounted (a report render); the map then fits its own, see `effectiveFit`.
   */
  fit?: FitResult | null
}>(), { annotationNumbers: true })

/**
 * The two radius switches, on the chart's own header as the 2026-12-06 design draws them. The panel
 * keeps its copies; these write the same refs, so the two cannot disagree. A report mounts the chart
 * with no listener and never shows the header, so nothing is lost there.
 */
const emit = defineEmits<{
  'update:scale': [value: SPlaneScale]
  'update:radiusMode': [value: NyquistRadiusMode]
}>()

const SCALE_OPTIONS: readonly SegmentedOption<SPlaneScale>[] = [
  { value: 'Linear', label: 'Linear' },
  { value: 'LogModulus', label: 'Log' },
]
const RADIUS_OPTIONS: readonly SegmentedOption<NyquistRadiusMode>[] = [
  { value: 'Linear', label: 'Linear' },
  { value: 'Db', label: 'dB' },
]
const scaleModel = computed<SPlaneScale>({
  get: () => props.scale,
  set: (value) => emit('update:scale', value),
})
const radiusModel = computed<NyquistRadiusMode>({
  get: () => props.radiusMode,
  set: (value) => emit('update:radiusMode', value),
})

/**
 * The cursor readout's form (the Bode design's two, offered here too), whether the side column is
 * folded, and Nichols' phase axis — viewer preferences shared with every chart that has them; see
 * composables/useChartReadout.ts.
 */
const { mode: readoutMode, sidebarCollapsed, nicholsPhase } = useChartReadout()

const READOUT_OPTIONS: readonly SegmentedOption<ReadoutMode>[] = [
  { value: 'Floating', label: 'Floating', title: 'A card beside the cursor, over the chart: nothing moves.' },
  { value: 'Docked', label: 'Docked', title: 'In the column beside the chart, above the crossings.' },
]
const NICHOLS_PHASE_OPTIONS: readonly SegmentedOption<NicholsPhaseMode>[] = [
  { value: 'Wrapped', label: 'Wrapped', title: 'One turn, −360° to 0°: a curve that runs past it jumps back in at the other side.' },
  { value: 'Unwrapped', label: 'Unwrapped', title: 'Every turn the phase makes, so a curve never jumps at ±180°.' },
]

/** The pinned cursor's frequency on Nyquist and Nichols — a click on the plot; null when nothing is pinned. */
const pinnedHz = ref<number | null>(null)

/** Whether the side column is drawn: the two contour views, which carry the crossings in it. */
const hasSideColumn = computed(() => props.projection === 'Nyquist' || props.projection === 'Nichols')

const { isDark } = useAppTheme()

const root = ref<HTMLDivElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

// Fitted to the view — see charts/useResultChartHeight.ts; set as an inline style on the plot box
// so the ResizeObserver below keeps reading one number whatever changed.
// The s-plane carries its legend under the plot and Nyquist its Crossings panel beside it, so a
// projection switch rearranges the card in place; the key makes the fit measure the new one.
const chartHeight = useResultChartHeight(root, container, {
  // The side column also folds, and docks a readout: under the plot on a narrow card, either changes
  // the card's height without resizing <main>.
  layoutKey: () =>
    `${props.projection}|${props.projection === 'PoleZero' && allRoots.value.length > 0}|${readoutMode.value}|${sidebarCollapsed.value}`,
})
/**
 * Nichols keeps a framed plot with its tick labels along the edges. The two complex planes have their
 * axes through the origin and their scale on rings, as the 2026-12-06 design draws them, so the plot
 * runs to within a few pixels of the card.
 */
// Bottom: a row of phase ticks and, under it, the axis caption.
const NICHOLS_INSETS: PlaneInsets = { left: 56, right: 16, top: 16, bottom: 44 }
const PLANE_INSETS: PlaneInsets = { left: 14, right: 14, top: 14, bottom: 14 }

function plotInsets(): PlaneInsets {
  return props.projection === 'Nichols' ? NICHOLS_INSETS : PLANE_INSETS
}

/**
 * The curve's colour and dash: the Bode view's Gain line (`resp.gain`, charts/lineStyles.ts), the
 * curve here being the gain. Read through the line styles like every curve on the response views.
 */
const { settings: lineStyleSettings, overrides: storedLineStyleOverrides } = useLineStyles()
const lineStyleOverridesNow = computed(() => props.lineStyleOverrides ?? storedLineStyleOverrides.value)
const CURVE_COLOR_PAIR = computed(() => lineStylePair('resp.gain', lineStyleSettings.value, lineStyleOverridesNow.value))
const curveDash = computed(() => resolveLineStyle('resp.gain', false, lineStyleSettings.value, lineStyleOverridesNow.value).dash ?? [])
/** Nichols' grid line on a critical phase, −180° + 360k. */
const CRITICAL_GRID = ['#fecaca', 'rgba(248, 113, 113, 0.4)'] as const
const UNIT_COLOR = ['#2563eb', '#60a5fa'] as const
const GRID_COLOR = ['#e5e7eb', '#374151'] as const
const AXIS_COLOR = ['#4b5563', '#9ca3af'] as const
/** The fitted model: near-black dashed in the light theme, as the design draws it over the coloured taps. */
const FIT_COLOR = ['#0f172a', '#f1f5f9'] as const

// The planes' own furniture, from the 2026-12-06 design. Light values are the design's; the dark ones
// keep each hue and lift it off the dark plot well.
const PLANE_AXIS = ['#334155', '#cbd5e1'] as const
const RING_MAJOR = ['#94a3b8', '#64748b'] as const
const RING_MINOR = ['#cbd5e1', '#3f4654'] as const
const RING_LABEL_MAJOR = ['#64748b', '#94a3b8'] as const
const RING_LABEL_MINOR = ['#94a3b8', '#6b7280'] as const
const RAY_COLOR = ['#94a3b8', '#5b6474'] as const
const TICK_LABEL = ['#64748b', '#9ca3af'] as const
const RHP_TINT = ['rgba(239, 68, 68, 0.085)', 'rgba(239, 68, 68, 0.09)'] as const
const BAND_FILL = ['rgba(187, 247, 208, 0.75)', 'rgba(74, 222, 128, 0.14)'] as const
const BAND_LINE = ['rgba(22, 163, 74, 0.55)', 'rgba(74, 222, 128, 0.5)'] as const
const STABLE_TEXT = ['#15803d', '#86efac'] as const
const UNSTABLE_TEXT = ['#b91c1c', '#fca5a5'] as const
const POLE_COLOR = ['#7c3aed', '#a78bfa'] as const
const ZERO_COLOR = ['#0d9488', '#2dd4bf'] as const
const OUT_COLOR = ['#94a3b8', '#6b7280'] as const
const RHP_COLOR = ['#dc2626', '#f87171'] as const
const LABEL_COLOR: Record<PlaneRootTone, readonly [string, string]> = {
  pole: ['#6d28d9', '#c4b5fd'],
  zero: ['#0f766e', '#5eead4'],
  out: ['#b45309', '#fbbf24'],
  rhp: ['#b91c1c', '#fca5a5'],
}
/** The plot well, which a zero's ring is filled with so a line under it does not show through. */
const PLOT_GROUND = ['#ffffff', '#15181d'] as const
const UNIT_FILL = ['rgba(220, 252, 231, 0.6)', 'rgba(74, 222, 128, 0.12)'] as const
const CRITICAL_DISC = ['rgba(239, 68, 68, 0.16)', 'rgba(248, 113, 113, 0.18)'] as const
const CRITICAL_LABEL = ['#b91c1c', '#fca5a5'] as const
const UNITY_MARK = ['#ea580c', '#fb923c'] as const
const TOOLTIP_GROUND = ['#0f172a', '#e5e7eb'] as const
const TOOLTIP_TITLE = ['#ffffff', '#0f172a'] as const
const TOOLTIP_DETAIL = ['#c4b5fd', '#5b21b6'] as const

const MONO = 'ui-monospace, "IBM Plex Mono", SFMono-Regular, Menlo, Consolas, monospace'
const SANS = 'ui-sans-serif, system-ui, sans-serif'

/**
 * What the drawing code reads instead of the DOM: which theme, and the canvas size in CSS pixels.
 * Set by renderScene for the duration of one synchronous paint — the screen's, or the export's,
 * which draws the same scene light and at a fixed size onto a canvas of its own. Safe as module
 * state only because everything here draws synchronously; see charts/palette.ts for the uPlot case.
 */
let paint = { dark: isDark.value, width: 800, height: 400 }
let paintExport = false

function color(pair: readonly string[]): string {
  return paint.dark ? pair[1] : pair[0]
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


/**
 * The complex curve, derived by `useResponseComplexCurve` rather than here.
 *
 * Shared with `ResponseSPlaneChart` because `ResponsePoleZeroPanel` takes its curve from whichever of
 * the two is mounted, so both have to produce the identical points for the table and the picture to
 * agree. See that composable for why each step is the way it is.
 */
const { liveDrawn, curve, overlayCurves, readCurve, fitRuns, fitRun, fitRunLabel, band } = useResponseComplexCurve(() => ({
  traces: props.traces,
  overlays: props.overlays,
  xFromHz: props.xFromHz,
  xToHz: props.xToHz,
  invertSign: props.invertSign,
  restoreDelay: props.restoreDelay,
  latencySamples: props.latencySamples,
  sampleRateHz: props.sampleRateHz,
}))

const margins = computed(() => stabilityMargins(readCurve.value))

/**
 * The fit the map draws. The panel's when there is one, so the map and the table can never
 * disagree; otherwise — a report rendering a stored result, where no panel exists — the same fit
 * the panel would make at its automatic order, from the same curve.
 */
const effectiveFit = computed<FitResult | null>(() => {
  if (props.fit) return props.fit
  if (props.projection !== 'PoleZero' || readCurve.value.length < 6) return null
  if (props.fitOrder) {
    // Never more zeros than poles, the same properness rule the panel applies.
    const poles = Math.max(1, Math.min(10, props.fitOrder.poles))
    return fitRational(readCurve.value, Math.max(0, Math.min(poles, props.fitOrder.zeros)), poles)
  }
  const order = suggestOrder(readCurve.value, 8).order
  return fitRational(readCurve.value, order, order)
})

/** Every root of the fit; `roots` is what the map actually draws. */
const allRoots = computed<RootPoint[]>(() => (effectiveFit.value ? fitRootPoints(effectiveFit.value) : []))
const roots = computed<RootPoint[]>(() => visibleRoots(allRoots.value, band.value, props.hideOutOfBandRoots))
const hiddenRootCount = computed(() => allRoots.value.length - roots.value.length)

/**
 * The fitted model sampled across the measured band — drawn dashed on Nyquist and Nichols, and read
 * for its |G| = 1 points. Empty with no model, or with the model switched off.
 */
const modelCurve = computed<ComplexPoint[]>(() => {
  const model = props.showFittedModel ? props.fit?.model : null
  const measured = readCurve.value
  if (!model || measured.length < 2) return []
  return sampleModel(model, measured[0].freqHz, measured[measured.length - 1].freqHz)
})

const liveName = computed(() => (props.runLabel === 'Run sweep' ? 'Measured (stepped)' : 'Measured'))

/**
 * Where the loop gain is one: the fitted model's crossings when it is drawn — a smooth curve with
 * one answer per crossing, where ripple on a measured one gives several — and the measurement's
 * otherwise, so the box beside the plot is never empty for want of a fit.
 */
const unity = computed(() => {
  const fromModel = modelCurve.value.length > 1
  return {
    source: fromModel ? 'fitted model' : 'measured',
    points: unityCrossings(fromModel ? modelCurve.value : readCurve.value),
  }
})

/**
 * The plot's own heading, top left: what is drawn, and over which band — and on Nichols which way
 * its phase axis is drawn, the one thing about that chart a reader cannot see from the curve.
 */
const plotTitle = computed(() => {
  const parts: string[] = []
  if (liveDrawn.value && curve.value.length > 0) parts.push('Measured')
  const n = overlayCurves.value.length
  if (n > 0) parts.push(`${n} from history`)
  if (modelCurve.value.length > 1) parts.push(fitRunLabel.value ? `model of ${fitRunLabel.value}` : 'model')
  const b = band.value
  if (parts.length === 0 || !b) return ''
  const head = `${parts.join(' + ')} · ${formatHz(b.lowHz)} – ${formatHz(b.highHz)}`
  if (props.projection !== 'Nichols') return head
  return `${head} · phase ${nicholsPhase.value === 'Wrapped' ? 'wrapped' : 'unwrapped'}`
})

/** The Crossings table: each drawn trace's −180° point and the gain margin read there. */
const crossingRows = computed(() =>
  drawnTraces().map((trace) => {
    const crossing = traceCrossing(trace.points)
    return {
      key: trace.id === null ? 'live' : String(trace.id),
      name: trace.name,
      css: trace.css,
      re: crossing ? signedFixed(crossing.re, 2) : '—',
      // Nichols' column: the gain where the curve meets −180°, which is the gain margin's negative.
      gain: crossing ? plusSignedDb(crossing.magDb, 1) : '—',
      margin: crossing ? `${signedFixed(crossing.gainMarginDb, 1)} dB` : '—',
      unstable: crossing !== null && crossing.gainMarginDb < 0,
    }
  }),
)

/** A number with a real minus sign, the way every other figure in this app is printed. */
function signedFixed(value: number, digits: number): string {
  const text = (value + 0).toFixed(digits)
  return text.startsWith('-') ? `−${text.slice(1)}` : text
}

/** The s-plane's legend under the plot: only what is drawn, in the words the design uses. */
const poleZeroLegend = computed(() => {
  const b = band.value
  const log = props.scale === 'LogModulus'
  return {
    out: roots.value.some((r) => toneOf(r) === 'out'),
    rhp: allRoots.value.some((r) => r.singularity.isRhp),
    band: b
      ? log
        ? `measured band ${formatHz(b.lowHz)} – ${formatHz(b.highHz)}`
        : 'measured band (jω axis)'
      : null,
    rings: log ? 'decade rings' : 'constant frequency',
    hidden: hiddenRootCount.value,
  }
})

function toPlane(point: ComplexPoint): PlanePoint {
  if (props.projection === 'Nyquist') return nyquistPoint(point, props.radiusMode, props.radiusFloorDb)
  return { ...nicholsPoint(point), x: nicholsPhaseOf(point) }
}

/**
 * A point's phase as the Nichols axis draws it: unwrapped as measured, or folded into the one turn
 * (−360°, 0°] the design's Wrapped option shows. Wrapping is the display's only — the curve, its
 * crossings and every figure in the column are the same either way.
 */
function nicholsPhaseOf(point: { phaseDeg: number }): number {
  return nicholsPhase.value === 'Wrapped' ? nicholsWrapDeg(point.phaseDeg) : point.phaseDeg
}

/** Whether Nichols is folding its phase into one turn, where a curve that crosses 0° or −360° jumps. */
const nicholsWrapped = computed(() => props.projection === 'Nichols' && nicholsPhase.value === 'Wrapped')

/** The Nichols window fitted to its points, pinned to the one turn while the phase is wrapped. */
function nicholsWindow(gain: { topDb: number; bottomDb: number } | null): Viewport {
  const points = allPoints.value.map((p) => ({ phaseDeg: nicholsPhaseOf(p), magDb: p.magDb }))
  const v = nicholsViewport(points, gain)
  return nicholsWrapped.value ? { ...v, xMin: -360, xMax: 0 } : v
}

/** How the map lays out radius. Rebuilt when the plotted window moves, since its reference is the band. */
const sMap = computed(() => sPlaneMap(props.scale, band.value))

/** A root's place on the map: σ/2π along x, ω/2π up y, through the radius warp. */
function rootToPlane(root: RootPoint): PlanePoint {
  const p = toMapped(sMap.value, root.re, root.im)
  return { x: p.x, y: p.y, clamped: false }
}

/**
 * Equal pixels per unit on both axes — on Nyquist always, and on the pole–zero map only while its
 * window is fitted.
 *
 * On Nyquist it is not cosmetic: the content of the picture is how close the contour passes to −1.
 * On the map it is what lets ζ and Q be read as an angle from the origin, which is the affordance
 * `response/splaneScale.ts` is built around — so the fitted window, the default, keeps it.
 *
 * A **hand-set** window drops it, because `fitTransform` honours an equal-aspect request by
 * *widening* the roomier axis: an x range typed in beside a taller y range would silently grow to
 * several times what the box said, which is precisely the "the dropdowns appear inert" failure the
 * uPlot range callbacks in CLAUDE.md describe. Angles tilt instead, and the panel's tooltip says so.
 * Nichols has no business being square at all — its axes are degrees and decibels.
 */
const equalAspect = computed(() => {
  if (props.projection === 'Nichols') return false
  if (props.projection === 'PoleZero' && !props.poleZeroAutoWindow) return false
  return true
})

/** Every point drawn, live run and visible overlays, which is what a fit has to contain. */
const allPoints = computed<ComplexPoint[]>(() => [
  ...curve.value,
  ...overlayCurves.value.flatMap((o) => o.points),
])

/**
 * The window each projection fits to its own data — the chart's default, what the panel's **Auto**
 * means, and (through `autoWindow`) what seeds its boxes when Auto is turned off.
 *
 * Nyquist fits the data, floored at ±MIN_LINEAR_EXTENT so a curve that lives near the unit circle
 * still shows it and the −1 marker. It opened on a *fixed* ±2 at first, and that drew an empty pair
 * of axes for the ordinary case: an amplifier measured input-to-output sits at |G| = its gain, so a
 * 26.8 dB stage put every point ~22 units out and clipped the lot. See MIN_LINEAR_EXTENT.
 *
 * Nichols needs no floor of its own: both of its axes are already logarithmic in the physical
 * quantity, so it fits to the data with a margin.
 */
const autoViewport = computed<Viewport>(() => {
  // `surfaceViewport` with no band is the warped equivalent of `poleZeroViewport` — square, fitted to
  // the roots and not to the measured band, so the band segment still clips the way it is meant to.
  // Under `Linear` the two are identical by construction, which `splaneScale.test.ts` pins.
  if (props.projection === 'PoleZero') return surfaceViewport(sMap.value, roots.value, null)

  if (props.projection === 'Nyquist') {
    // Measured in *plane* coordinates, so the dB radius map's own compression is accounted for
    // rather than the raw |G| it was applied to.
    const e = symmetricExtent(allPoints.value.map(toPlane), MIN_LINEAR_EXTENT)
    return { xMin: -e, xMax: e, yMin: -e, yMax: e }
  }

  return nicholsWindow(null)
})

/**
 * That fitted window in the panel's own units, so unticking Auto starts from where the curve is.
 * Null under Nyquist, whose window is a single symmetric extent with no control over it.
 */
const autoWindow = computed<ResponseAutoWindow | null>(() => {
  if (props.projection === 'Nichols') {
    const v = autoViewport.value
    return { kind: 'Nichols', topDb: v.yMax, bottomDb: v.yMin }
  }
  if (props.projection === 'PoleZero') {
    return { kind: 'PoleZero', ...windowHz(sMap.value, autoViewport.value) }
  }
  return null
})

/** The window the chart opens on, before any zoom: the fit, or whatever the panel's boxes say. */
function baseViewport(): Viewport {
  if (props.projection === 'Nichols' && !props.nicholsAutoGain) {
    return nicholsWindow({ topDb: props.nicholsTopDb, bottomDb: props.nicholsBottomDb })
  }
  if (props.projection === 'PoleZero' && !props.poleZeroAutoWindow) {
    return mappedWindow(sMap.value, {
      xMinHz: props.poleZeroXMinHz,
      xMaxHz: props.poleZeroXMaxHz,
      yMinHz: props.poleZeroYMinHz,
      yMaxHz: props.poleZeroYMaxHz,
    })
  }
  return autoViewport.value
}

/** Null while unzoomed; a dragged box replaces it, and Reset clears it. */
const zoomViewport = ref<Viewport | null>(null)
const zoomed = computed(() => zoomViewport.value !== null)

function resetZoom() {
  zoomViewport.value = null
  draw()
}

// A zoom belongs to the window it was drawn in. Changing projection, radius map or sign moves every
// point, so a box dragged around the old contour frames nothing in the new one.
watch(
  () => [
    props.projection,
    props.radiusMode,
    props.radiusFloorDb,
    props.invertSign,
    props.restoreDelay,
    // The radius warp moves every root, and its own reference comes from the measured band — so the
    // plotted window changing re-warps the map even though no root moved.
    props.scale,
    props.xFromHz,
    props.xToHz,
    // Setting an axis window by hand moves the window the box was dragged inside of, so the box
    // frames a different part of the plot than it was drawn around.
    props.nicholsAutoGain,
    props.nicholsTopDb,
    props.nicholsBottomDb,
    props.poleZeroAutoWindow,
    props.poleZeroXMinHz,
    props.poleZeroXMaxHz,
    props.poleZeroYMinHz,
    props.poleZeroYMaxHz,
    // Folding the phase moves every point on the Nichols axis.
    nicholsPhase.value,
  ],
  () => {
    zoomViewport.value = null
  },
)

let transform: PlaneTransform | null = null

// --- drawing ---------------------------------------------------------------

function draw() {
  const el = canvas.value
  const box = container.value
  if (!el || !box) return

  const dpr = window.devicePixelRatio || 1
  const width = box.clientWidth || 800
  const height = box.clientHeight || chartHeight.value

  // Only resize when it actually changed: assigning width/height clears the canvas, so doing it
  // every frame is both a wasted allocation and a guaranteed flash.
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
  transform = renderScene(ctx, width, height, isDark.value, zoomViewport.value ?? baseViewport(), true)
  ctx.restore()
  noteCursorAnchor(transform, width, height)
}

/** The whole picture — grid, decorations, overlays, the curve, the fit, the crossings — onto any context. */
/**
 * What each projection's two axes are, in annotation terms.
 *
 * <p>Three different planes behind one component, which is why the annotation `view` and the
 * quantities both follow the projection: a note on the Nyquist plot is a real and an imaginary
 * part, one on Nichols a phase in degrees against a gain in dB, one on the pole–zero map a sigma
 * and a jω in hertz. All six are <b>linear</b> and signed — these planes run through zero.</p>
 */
function annotationQuantities(): { x: string; y: string } {
  switch (props.projection) {
    case 'Nyquist':
      return { x: 're', y: 'im' }
    case 'Nichols':
      return { x: 'deg', y: 'db' }
    default:
      return { x: 'sigmaHz', y: 'jwHz' }
  }
}

/**
 * The scene, plus the annotations over it.
 *
 * <p>A wrapper rather than a paint before each of the core's several returns — one seam cannot be
 * forgotten by a fourth projection, and this is the one function the screen, `exportPng`, the
 * Screenshot dialog and the report all go through.</p>
 */
function renderScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dark: boolean,
  viewport: Viewport,
  showHover: boolean,
  forExport = false,
): PlaneTransform {
  const t = renderSceneCore(ctx, width, height, dark, viewport, showHover, forExport)
  const plot = planeAnnotationPlot(t, { width, height }, plotInsets(), annotationQuantities(), ctx)
  annotationOverlay.noteGeometry(`${props.projection}|${planeGeometryKey({ width, height }, t)}`)
  annotationOverlay.paint(ctx, plot, annotationTheme(dark))
  return t
}

function renderSceneCore(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dark: boolean,
  viewport: Viewport,
  showHover: boolean,
  forExport = false,
): PlaneTransform {
  paint = { dark, width, height }
  paintExport = forExport
  const t = fitTransform(viewport, width, height, plotInsets(), equalAspect.value)

  if (props.projection === 'PoleZero') {
    drawSPlaneGround(ctx, t)
    drawPoleZeroMap(ctx, t)
    if (showHover) drawRootHover(ctx, t)
    return t
  }

  if (props.projection === 'Nyquist') drawNyquistGround(ctx, t)
  else drawNicholsGround(ctx, t)

  // Each history item in its History colour, solid — the colour the History rail's swatch and the
  // Bode view already give it — so a curve here can be found on the other view and in the list.
  // The live run keeps the near-black every other view draws "now" in.
  const thick = props.thickLines
  for (const overlay of overlayCurves.value) {
    drawCurve(ctx, overlay.points, t, {
      stroke: overlayColor(overlay.id),
      width: thick ? 2.4 : 1.8,
      dash: [],
      alpha: 0.9,
      points: false,
    })
  }
  drawCurve(ctx, curve.value, t, {
    stroke: color(CURVE_COLOR_PAIR.value),
    width: thick ? 2.6 : 1.8,
    dash: curveDash.value,
    alpha: 1,
    points: props.showDataPoints,
  })
  drawFittedModel(ctx, t)
  if (props.projection === 'Nyquist') drawTraceCrossings(ctx, t)
  else drawNicholsCrossings(ctx, t)
  drawUnityPoints(ctx, t)
  drawPlotTitle(ctx)
  // The cursor's marks are the screen's alone: a report or a screenshot shows the measurement, not
  // where the pointer happened to be.
  if (showHover) {
    drawCursorMarkers(ctx, t)
    drawHover(ctx, t)
  }
  return t
}

/** A history item's colour, by its place in the overlay list — `FrequencyResponseChart.historyColor`'s rule. */
function overlayColor(id: number): string {
  return color(overlayPair(id))
}

/** A history item's `[light, dark]` pair — `FrequencyResponseChart.historyColor`'s, through the line styles. */
function overlayPair(id: number): [string, string] {
  return responseResultPair(props.overlays, id, lineStyleSettings.value, lineStyleOverridesNow.value)
}

/** The same, for the DOM, which has no paint in progress to read the theme from. */
function overlayCss(id: number): string {
  const pair = overlayPair(id)
  return isDark.value ? pair[1] : pair[0]
}

function themed(pair: readonly string[]): string {
  return isDark.value ? pair[1] : pair[0]
}

/**
 * The chart as a PNG of exactly the requested size, light whatever the theme — the same arrangement
 * as FrequencyResponseChart.exportPng. A canvas chart needs no offscreen component: the scene is
 * drawn straight onto the export's own canvas at 1:1.
 */
async function exportPng({ width, height, captureZoom = false, primaryLabel }: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header
  const plot = document.createElement('canvas')
  plot.width = width
  plot.height = plotHeight
  const ctx = plot.getContext('2d')
  if (!ctx) throw new Error('Could not get a 2D context for the chart export.')

  try {
    renderScene(ctx, width, plotHeight, false, (captureZoom ? zoomViewport.value : null) ?? baseViewport(), false, true)
  } finally {
    paint = { ...paint, dark: isDark.value }
  }

  const title =
    props.projection === 'Nyquist'
      ? `Nyquist — real vs imaginary (${props.radiusMode === 'Linear' ? 'linear' : 'log'} radius)`
      : props.projection === 'Nichols'
        ? `Nichols — gain (dB) vs phase (°, ${nicholsPhase.value === 'Wrapped' ? 'wrapped' : 'unwrapped'})`
        : `Poles and zeros — s-plane in Hz, ${props.scale === 'LogModulus' ? 'log-modulus' : 'linear'} radius` +
          (effectiveFit.value ? `, order ${effectiveFit.value.denominatorOrder}` : '') +
          (hiddenRootCount.value > 0 ? `, ${hiddenRootCount.value} out of band hidden` : '')
  // The legends on screen are DOM, under the plot and beside it, so the export carries its own in the
  // header line — light, like the rest of the export.
  const legend =
    props.projection === 'PoleZero'
      ? [
          { label: 'Pole', color: POLE_COLOR[0] },
          { label: 'Zero', color: ZERO_COLOR[0] },
          { label: 'Measured band', color: '#16a34a' },
          ...(allRoots.value.some((r) => r.singularity.isRhp) ? [{ label: 'Right half-plane', color: RHP_COLOR[0] }] : []),
        ]
      : [
          ...(liveDrawn.value ? [{ label: primaryLabel ?? 'Response', color: CURVE_COLOR_PAIR.value[0] }] : []),
          ...overlayCurves.value.map((o) => ({
            label: o.name,
            color: overlayPair(o.id)[0],
          })),
          ...(props.fit && props.showFittedModel ? [{ label: 'Fitted model', color: FIT_COLOR[0], dash: [7, 4] }] : []),
        ]
  return composeChartPng({ width, height, plotCanvas: plot, headerHeight: header, title, legend })
}

// --- the two planes' ground ----------------------------------------------------

/** The plot area in CSS pixels, from the insets this projection uses. */
function plotRect(): { left: number; top: number; right: number; bottom: number } {
  const i = plotInsets()
  return { left: i.left, top: i.top, right: paint.width - i.right, bottom: paint.height - i.bottom }
}

/** The farthest the window reaches from the origin, in drawing units — how far out rings are wanted. */
function farthestRadius(t: PlaneTransform): number {
  const v = t.viewport
  return Math.max(Math.hypot(v.xMin, v.yMin), Math.hypot(v.xMin, v.yMax), Math.hypot(v.xMax, v.yMin), Math.hypot(v.xMax, v.yMax))
}

function setFont(ctx: CanvasRenderingContext2D, px: number, weight: number, family: string) {
  ctx.font = `${weight} ${px}px ${family}`
}

/** A ring about the origin, of radius `r` in drawing units — an ellipse only when a hand-set window is not square. */
function ringPath(ctx: CanvasRenderingContext2D, t: PlaneTransform, cx: number, cy: number, r: number) {
  ctx.beginPath()
  ctx.ellipse(t.toScreenX(cx), t.toScreenY(cy), Math.abs(r * t.scaleX), Math.abs(r * t.scaleY), 0, 0, Math.PI * 2)
}

/**
 * The axes through the origin, with tick marks and their labels on the axis itself rather than along
 * the frame — the design's arrangement, which keeps the numbers beside the line they measure. A tick
 * row whose axis has been zoomed out of view is held at the plot's edge, so the scale is still read.
 */
function drawOriginAxes(
  ctx: CanvasRenderingContext2D,
  t: PlaneTransform,
  captions: { x: string; y: string; size: number; yTop?: number },
  ticks: boolean,
) {
  const r = plotRect()
  const ox = t.toScreenX(0)
  const oy = t.toScreenY(0)
  const v = t.viewport

  ctx.strokeStyle = color(PLANE_AXIS)
  ctx.lineWidth = 1.2
  ctx.beginPath()
  if (oy >= r.top && oy <= r.bottom) {
    ctx.moveTo(r.left, Math.round(oy) + 0.5)
    ctx.lineTo(r.right, Math.round(oy) + 0.5)
  }
  if (ox >= r.left && ox <= r.right) {
    ctx.moveTo(Math.round(ox) + 0.5, r.top)
    ctx.lineTo(Math.round(ox) + 0.5, r.bottom)
  }
  ctx.stroke()

  const axisY = Math.min(Math.max(oy, r.top + 4), r.bottom - 22)
  const axisX = Math.min(Math.max(ox, r.left + 44), r.right - 4)

  if (ticks) {
    const step = niceStep(Math.max(Math.abs(v.xMin), Math.abs(v.xMax), Math.abs(v.yMin), Math.abs(v.yMax)), 3)
    if (step > 0) {
      const xs: number[] = []
      for (let k = Math.ceil(v.xMin / step); k * step <= v.xMax && xs.length < 60; k++) if (k !== 0) xs.push(Number((k * step).toPrecision(12)))
      const ys: number[] = []
      for (let k = Math.ceil(v.yMin / step); k * step <= v.yMax && ys.length < 60; k++) if (k !== 0) ys.push(Number((k * step).toPrecision(12)))

      ctx.lineWidth = 1
      ctx.beginPath()
      for (const x of xs) {
        const px = Math.round(t.toScreenX(x)) + 0.5
        ctx.moveTo(px, axisY - 4)
        ctx.lineTo(px, axisY + 4)
      }
      for (const y of ys) {
        const py = Math.round(t.toScreenY(y)) + 0.5
        ctx.moveTo(axisX - 4, py)
        ctx.lineTo(axisX + 4, py)
      }
      ctx.stroke()

      setFont(ctx, 10, 500, MONO)
      ctx.fillStyle = color(TICK_LABEL)
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'center'
      for (const tick of thinPositions(xs.map((x) => ({ at: t.toScreenX(x), v: x })), 44)) {
        ctx.fillText(tickLabel(tick.v), tick.at, axisY + 18)
      }
      ctx.textAlign = 'right'
      for (const tick of thinPositions(ys.map((y) => ({ at: t.toScreenY(y), v: y })), 16)) {
        ctx.fillText(tickLabel(tick.v), axisX - 8, tick.at + 4)
      }
    }
  }

  setFont(ctx, captions.size, 600, SANS)
  ctx.fillStyle = color(PLANE_AXIS)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'right'
  ctx.fillText(captions.x, r.right - 4, axisY - 6)
  ctx.textAlign = 'left'
  ctx.fillText(captions.y, axisX + 8, r.top + (captions.yTop ?? 12))
}

/**
 * The rings of constant frequency the map's scale is read from: a ring every decade on a log radius,
 * every half tick on a linear one. Thinned on screen, so the decades a log radius crowds into the
 * origin by design do not draw as one grey blot.
 */
function frequencyRings(t: PlaneTransform): { ring: FrequencyRing; labelled: boolean }[] {
  const maxR = farthestRadius(t)
  const scale = Math.min(Math.abs(t.scaleX), Math.abs(t.scaleY))
  let rings: FrequencyRing[]
  if (props.scale === 'LogModulus') {
    rings = decadeRings(sMap.value, maxR)
  } else {
    const v = t.viewport
    const step = niceStep(Math.max(Math.abs(v.xMin), Math.abs(v.xMax), Math.abs(v.yMin), Math.abs(v.yMax)), 3)
    rings = linearRings(maxR, step)
  }
  const out: { ring: FrequencyRing; labelled: boolean }[] = []
  let lastPx = -Infinity
  let lastLabelPx = -Infinity
  for (const ring of rings) {
    const px = ring.radius * scale
    if (px < 5 || px - lastPx < 6) continue
    const labelled = ring.label !== null && px - lastLabelPx >= 14
    out.push({ ring, labelled })
    lastPx = px
    if (labelled) lastLabelPx = px
  }
  return out
}

/**
 * Everything on the s-plane that is not a root: the unstable half tinted, the measured band, the
 * rings and the damping rays, the axes and the corner captions.
 */
function drawSPlaneGround(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const r = plotRect()
  const ox = t.toScreenX(0)
  const oy = t.toScreenY(0)
  const log = props.scale === 'LogModulus'

  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)

  // The right half-plane, where a pole means an unstable system and a zero a non-minimum-phase one.
  if (ox < r.right) {
    const x0 = Math.max(r.left, ox)
    ctx.fillStyle = color(RHP_TINT)
    ctx.fillRect(x0, r.top, r.right - x0, r.bottom - r.top)
  }

  // The measured band. On a log radius every frequency is a ring, so the band is the half-annulus
  // between its two ends on the stable side; on a linear one it is the segment of the jω axis the
  // sweep covered, drawn after the rings so they do not cut it.
  const b = band.value
  const lowR = b ? mappedRadius(sMap.value, b.lowHz) : 0
  const highR = b ? mappedRadius(sMap.value, b.highHz) : 0
  if (b && log && highR > lowR) {
    ctx.fillStyle = color(BAND_FILL)
    ctx.beginPath()
    ctx.ellipse(ox, oy, highR * t.scaleX, highR * t.scaleY, 0, Math.PI / 2, (3 * Math.PI) / 2)
    ctx.ellipse(ox, oy, lowR * t.scaleX, lowR * t.scaleY, 0, (3 * Math.PI) / 2, Math.PI / 2, true)
    ctx.closePath()
    ctx.fill()
  }

  // Rings of constant |s|/2π.
  const rings = frequencyRings(t)
  ctx.setLineDash([3, 3])
  for (const { ring } of rings) {
    ctx.strokeStyle = color(ring.major ? RING_MAJOR : RING_MINOR)
    ctx.lineWidth = ring.major ? 1 : 0.8
    ringPath(ctx, t, 0, 0, ring.radius)
    ctx.stroke()
  }
  ctx.setLineDash([])
  setFont(ctx, 10, 500, MONO)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  for (const { ring, labelled } of rings) {
    if (!labelled || !ring.label) continue
    ctx.fillStyle = color(ring.major ? RING_LABEL_MAJOR : RING_LABEL_MINOR)
    if (log) {
      // On the jω axis just inside the ring, the design's place: up the axis is where a reader
      // looks for a frequency.
      const y = oy - ring.radius * t.scaleY + 12
      if (y > r.top + 10 && y < r.bottom - 2) ctx.fillText(ring.label, ox + 4, y)
    } else {
      const x = ox + ring.radius * t.scaleX * Math.SQRT1_2 + 4
      const y = oy + ring.radius * t.scaleY * Math.SQRT1_2 + 12
      if (x < r.right - 40 && y < r.bottom - 2) ctx.fillText(ring.label, x, y)
    }
  }

  // Rays of constant damping. Straight under either radius scale, LogModulus keeping arg(s) exactly,
  // so a root on a ray has exactly that ζ whatever the scale. All end on one radius, as the design
  // draws them, so their labels fan out along an arc instead of piling up on the plot's top edge;
  // a label that would still land on another is left off.
  const originInside = ox > r.left + 4 && ox < r.right - 4 && oy > r.top + 4 && oy < r.bottom - 4
  if (originInside) {
    const common = Math.min(oy - r.top - 30, r.bottom - oy - 6, ox - r.left - 6)
    const placedLabels: Box[] = [{ x0: r.left, y0: r.top, x1: r.left + 110, y1: r.top + 24 }]
    ctx.strokeStyle = color(RAY_COLOR)
    ctx.lineWidth = 0.9
    setFont(ctx, 9.5, 500, MONO)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'alphabetic'
    for (const zeta of ZETA_RAYS) {
      const d = zetaRayDirection(zeta)
      for (const sign of [1, -1]) {
        let dx = d.x * t.scaleX
        let dy = -sign * d.y * t.scaleY
        const len = Math.hypot(dx, dy)
        if (!(len > 0)) continue
        dx /= len
        dy /= len
        const toEdgeX = dx < 0 ? (ox - r.left) / -dx : dx > 0 ? (r.right - ox) / dx : Infinity
        const toEdgeY = dy < 0 ? (oy - r.top) / -dy : dy > 0 ? (r.bottom - oy) / dy : Infinity
        const toEdge = Math.min(toEdgeX, toEdgeY) - 6
        const reach = common > 40 ? Math.min(common, toEdge) : toEdge
        if (!(reach > 20)) continue
        ctx.setLineDash([2, 4])
        ctx.beginPath()
        ctx.moveTo(ox, oy)
        ctx.lineTo(ox + dx * reach, oy + dy * reach)
        ctx.stroke()
        ctx.setLineDash([])
        if (sign > 0) {
          const label = zetaRayLabel(zeta)
          const lx = ox + dx * reach - 2
          const ly = oy + dy * reach - 4
          const width = ctx.measureText(label).width
          const box: Box = { x0: lx - width - 2, y0: ly - 10, x1: lx + 2, y1: ly + 3 }
          if (box.x0 > r.left + 2 && box.y0 > r.top && !placedLabels.some((p) => overlaps(p, box))) {
            placedLabels.push(box)
            ctx.fillStyle = color(RING_LABEL_MINOR)
            ctx.fillText(label, lx, ly)
          }
        }
      }
    }
  }

  if (b && !log && highR > lowR && ox >= r.left && ox <= r.right) {
    ctx.strokeStyle = color(BAND_LINE)
    ctx.lineWidth = 5
    ctx.beginPath()
    for (const sign of [1, -1]) {
      ctx.moveTo(ox, t.toScreenY(sign * lowR))
      ctx.lineTo(ox, t.toScreenY(sign * highR))
    }
    ctx.stroke()
  }

  drawOriginAxes(
    ctx,
    t,
    log ? { x: 'σ', y: 'jω', size: 13 } : { x: 'σ / 2π (Hz)', y: 'jω / 2π (Hz)', size: 11.5 },
    !log,
  )

  // Which half is which, in words: the tint alone does not say what it means.
  setFont(ctx, 11.5, 600, SANS)
  ctx.textBaseline = 'alphabetic'
  if (ox > r.left + 120) {
    ctx.textAlign = 'left'
    ctx.fillStyle = color(STABLE_TEXT)
    ctx.fillText('LHP · stable', r.left + 8, r.top + 18)
  }
  if (ox < r.right - 130) {
    ctx.textAlign = 'right'
    ctx.fillStyle = color(UNSTABLE_TEXT)
    ctx.fillText('RHP · unstable', r.right - 8, r.top + 18)
  }

  // The band's own caption, in the band.
  if (b && highR > lowR) {
    setFont(ctx, 11, 600, SANS)
    ctx.fillStyle = color(STABLE_TEXT)
    if (log) {
      const mid = (lowR + highR) / 2
      const x = ox - Math.cos(Math.PI / 6) * mid * t.scaleX
      const y = oy + 0.5 * mid * t.scaleY
      if ((highR - lowR) * t.scaleX > 16 && x > r.left + 50 && x < r.right - 50 && y > r.top + 10 && y < r.bottom - 6) {
        ctx.textAlign = 'center'
        ctx.fillText('measured band', x, y)
      }
    } else if (ox + 10 < r.right - 170) {
      ctx.textAlign = 'left'
      const y = Math.min(Math.max(t.toScreenY(-highR), r.top + 30), r.bottom - 8)
      ctx.fillText('measured band on the jω axis', ox + 10, y)
    }
  }

  ctx.restore()
}

// --- pole–zero map -----------------------------------------------------------

/** A root's tone on the map: the frequency map's and the table's four colours, one rule. */
function toneOf(root: RootPoint): PlaneRootTone {
  return planeRootTone(root.singularity, root.kind, band.value)
}

/**
 * One root's glyph: × for a pole, ○ for a zero, in its tone. Out of band is grey and faded — the
 * fit's extrapolation, drawn so it is not mistaken for a measured feature — and a ring that is
 * extrapolated or unstable is dashed, so the difference survives a monochrome screenshot.
 */
function drawRootGlyph(ctx: CanvasRenderingContext2D, px: number, py: number, kind: 'pole' | 'zero', tone: PlaneRootTone, size = 1) {
  const stroke = tone === 'rhp' ? RHP_COLOR : tone === 'out' ? OUT_COLOR : kind === 'pole' ? POLE_COLOR : ZERO_COLOR
  ctx.save()
  ctx.globalAlpha = tone === 'out' ? 0.75 : 1
  ctx.strokeStyle = color(stroke)
  ctx.lineCap = 'round'
  ctx.beginPath()
  if (kind === 'pole') {
    const h = 5.5 * size
    ctx.lineWidth = 2.6 * size
    ctx.moveTo(px - h, py - h)
    ctx.lineTo(px + h, py + h)
    ctx.moveTo(px + h, py - h)
    ctx.lineTo(px - h, py + h)
    ctx.stroke()
  } else {
    ctx.lineWidth = 2.4 * size
    ctx.setLineDash(tone === 'out' || tone === 'rhp' ? [3, 2] : [])
    ctx.arc(px, py, 6 * size, 0, Math.PI * 2)
    ctx.fillStyle = color(PLOT_GROUND)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

type Box = { x0: number; y0: number; x1: number; y1: number }

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
}

/**
 * The roots, then the labels the map owes a reader — the unstable ones first, the extrapolated ones
 * next, then the in-band pairs — each dropped rather than drawn over one already placed. A pair is
 * labelled once, above its upper conjugate.
 */
function drawPoleZeroMap(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  const r = plotRect()
  const ox = t.toScreenX(0)

  const order: Record<PlaneRootTone, number> = { out: 0, zero: 1, pole: 2, rhp: 3 }
  const drawn = roots.value
    .map((root) => ({ root, tone: toneOf(root), plane: rootToPlane(root) }))
    .sort((a, b) => order[a.tone] - order[b.tone])
  for (const { root, tone, plane } of drawn) {
    drawRootGlyph(ctx, t.toScreenX(plane.x), t.toScreenY(plane.y), root.kind, tone)
  }

  const priority: Record<PlaneRootTone, number> = { rhp: 0, out: 1, pole: 2, zero: 3 }
  const labelled = new Set<unknown>()
  const placed: Box[] = []
  setFont(ctx, 10.5, 600, MONO)
  ctx.textBaseline = 'alphabetic'
  for (const { root, tone, plane } of [...drawn].sort((a, b) => priority[a.tone] - priority[b.tone])) {
    if (labelled.has(root.singularity) || root.im < 0) continue
    const text = rootMapLabel(root.singularity, tone)
    if (!text) continue
    const px = t.toScreenX(plane.x)
    const py = t.toScreenY(plane.y)
    const width = ctx.measureText(text).width
    let x: number
    let y: number
    let align: CanvasTextAlign
    if (root.im > 0 && Math.abs(py - t.toScreenY(0)) > 4) {
      align = 'center'
      x = px
      y = py - 13
    } else if (px < ox - 1) {
      align = 'right'
      x = px - 4
      y = py + 16
    } else {
      align = 'left'
      x = px + 10
      y = py + 18
    }
    const x0 = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x
    const box: Box = { x0: x0 - 2, y0: y - 11, x1: x0 + width + 2, y1: y + 3 }
    if (box.x0 < r.left || box.x1 > r.right || box.y0 < r.top || box.y1 > r.bottom) continue
    if (placed.some((p) => overlaps(p, box))) continue
    placed.push(box)
    labelled.add(root.singularity)
    ctx.textAlign = align
    ctx.fillStyle = color(LABEL_COLOR[tone])
    ctx.fillText(text, x, y)
  }
  ctx.restore()

  if (props.scale === 'Linear') drawOriginInset(ctx, t)
}

/**
 * The roots a linear plane crowds into its origin, magnified in an inset — a 12 Hz coupling pole
 * beside a 78 kHz pair is 0.015 % of the way out, inside the origin marker, and the only honest way to
 * show both on one linear picture is a second scale. Not under a log radius, which exists to make
 * this unnecessary.
 */
function drawOriginInset(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const r = plotRect()
  if (r.right - r.left < 380 || r.bottom - r.top < 300) return
  const v = t.viewport
  const halfExtent = Math.max(Math.abs(v.xMin), Math.abs(v.xMax), Math.abs(v.yMin), Math.abs(v.yMax))
  const crowded = crowdedRoots(roots.value, halfExtent)
  if (crowded.length === 0) return

  const ox = t.toScreenX(0)
  const oy = t.toScreenY(0)
  if (ox < r.left || ox > r.right || oy < r.top || oy > r.bottom) return

  const extent = insetExtentHz(crowded)
  const hiddenNear = allRoots.value.filter(
    (root) => !roots.value.includes(root) && Math.hypot(root.re, root.im) <= extent,
  )
  const hiddenCount = new Set(hiddenNear.map((root) => root.singularity)).size

  const w = 190
  const h = hiddenCount > 0 ? 130 : 112
  // On whichever side of the origin has the room, at the bottom, out of the way of the top captions.
  const bx = ox - r.left > r.right - ox ? r.left + 12 : r.right - 12 - w
  const by = r.bottom - 12 - h

  ctx.save()
  // The origin ringed, and a leader to the box that magnifies it.
  ctx.strokeStyle = color(PLANE_AXIS)
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(ox, oy, 9, 0, Math.PI * 2)
  ctx.stroke()
  const cornerX = bx + w / 2 < ox ? bx + w - 10 : bx + 10
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  ctx.beginPath()
  const lead = Math.atan2(by - oy, cornerX - ox)
  ctx.moveTo(ox + Math.cos(lead) * 9, oy + Math.sin(lead) * 9)
  ctx.lineTo(cornerX, by)
  ctx.stroke()
  ctx.setLineDash([])

  ctx.fillStyle = color(PLOT_GROUND)
  ctx.strokeStyle = color(PLANE_AXIS)
  ctx.lineWidth = 1.2
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, w, h, 8)
  else ctx.rect(bx, by, w, h)
  ctx.fill()
  ctx.stroke()

  setFont(ctx, 10.5, 600, SANS)
  ctx.fillStyle = color(PLANE_AXIS)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('near the origin · σ/2π (Hz)', bx + 10, by + 18)

  let maxRe = 0
  let maxIm = 0
  for (const root of crowded) {
    maxRe = Math.max(maxRe, root.re)
    maxIm = Math.max(maxIm, Math.abs(root.im))
  }
  const yExtent = maxIm > 0 ? maxIm * 1.4 : extent * 0.3
  const viewport = { xMin: -extent, xMax: maxRe > 0 ? extent : extent * 0.12, yMin: -yExtent, yMax: yExtent }
  const plotBottom = by + h - (hiddenCount > 0 ? 34 : 22)
  const mt = fitTransform(
    viewport,
    paint.width,
    paint.height,
    { left: bx + 12, right: paint.width - (bx + w - 12), top: by + 26, bottom: paint.height - plotBottom },
    true,
  )

  ctx.beginPath()
  ctx.rect(bx + 1, by + 22, w - 2, h - 23)
  ctx.clip()

  const iy = mt.toScreenY(0)
  ctx.strokeStyle = color(PLANE_AXIS)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(bx + 8, iy)
  ctx.lineTo(bx + w - 8, iy)
  ctx.stroke()

  const ticks = niceTicks(mt.viewport.xMin, mt.viewport.xMax, 4)
  ctx.strokeStyle = color(RING_MAJOR)
  ctx.beginPath()
  for (const x of ticks) {
    const px = Math.round(mt.toScreenX(x)) + 0.5
    ctx.moveTo(px, iy - 4)
    ctx.lineTo(px, iy + 4)
  }
  ctx.stroke()
  setFont(ctx, 9.5, 500, MONO)
  ctx.fillStyle = color(RING_LABEL_MINOR)
  ctx.textAlign = 'center'
  for (const tick of thinPositions(ticks.map((x) => ({ at: mt.toScreenX(x), v: x })), 30)) {
    ctx.fillText(tickLabel(tick.v), tick.at, iy + 18)
  }

  for (const root of crowded) {
    drawRootGlyph(ctx, mt.toScreenX(root.re), mt.toScreenY(root.im), root.kind, toneOf(root), 0.9)
  }

  if (hiddenCount > 0) {
    setFont(ctx, 10, 500, SANS)
    ctx.fillStyle = color(LABEL_COLOR.out)
    ctx.textAlign = 'left'
    ctx.fillText(`+ ${hiddenCount} out of band here, hidden`, bx + 10, by + h - 12)
  }
  ctx.restore()
}

function clipToPlot(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const insets = plotInsets()
  ctx.beginPath()
  ctx.rect(insets.left, insets.top, width - insets.left - insets.right, height - insets.top - insets.bottom)
  ctx.clip()
}

// --- Nyquist -------------------------------------------------------------------

/**
 * The Nyquist plane's furniture: rings of constant |G| labelled in dB, the unit circle filled — the
 * region where the loop gain is below one — the disc around −1 the design marks as too close, and the
 * axes through the origin.
 */
function drawNyquistGround(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const r = plotRect()
  const ox = t.toScreenX(0)
  const oy = t.toScreenY(0)
  const scale = Math.min(Math.abs(t.scaleX), Math.abs(t.scaleY))
  const unitPx = scale

  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)

  const rings = gainRings(props.radiusMode, props.radiusFloorDb, farthestRadius(t))
  let lastPx = -Infinity
  let lastLabelPx = -Infinity
  const kept: { radius: number; label: string; labelled: boolean }[] = []
  for (const ring of rings) {
    const px = ring.radius * scale
    if (px < 6 || px - lastPx < 8 || Math.abs(px - unitPx) < 8) continue
    const labelled = px - lastLabelPx >= 18 && Math.abs(px - unitPx) >= 14
    kept.push({ radius: ring.radius, label: ring.label, labelled })
    lastPx = px
    if (labelled) lastLabelPx = px
  }
  ctx.strokeStyle = color(RING_MINOR)
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  for (const ring of kept) {
    ringPath(ctx, t, 0, 0, ring.radius)
    ctx.stroke()
  }
  ctx.setLineDash([])
  setFont(ctx, 9.5, 500, MONO)
  ctx.fillStyle = color(RING_LABEL_MINOR)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const ring of kept) {
    if (!ring.labelled) continue
    const x = ox + ring.radius * t.scaleX * Math.SQRT1_2 + 3
    const y = oy + ring.radius * t.scaleY * Math.SQRT1_2 + 12
    if (x < r.right - 60 && y < r.bottom - 2) ctx.fillText(ring.label, x, y)
  }

  // |G| = 1 under either radius map, so it always means the gain crossover.
  ringPath(ctx, t, 0, 0, 1)
  ctx.fillStyle = color(UNIT_FILL)
  ctx.fill()
  ctx.strokeStyle = color(UNIT_COLOR)
  ctx.lineWidth = 1.6
  ctx.setLineDash([5, 3])
  ctx.stroke()
  ctx.setLineDash([])

  // |1 + G| < 0.5 — a distance, which only the linear radius keeps.
  if (props.radiusMode === 'Linear') {
    ringPath(ctx, t, -1, 0, 0.5)
    ctx.fillStyle = color(CRITICAL_DISC)
    ctx.fill()
    ctx.strokeStyle = color(RHP_COLOR)
    ctx.lineWidth = 1
    ctx.setLineDash([2, 2])
    ctx.stroke()
    ctx.setLineDash([])
  }

  // The plot's own title runs along the top from the left; where it reaches the imaginary axis the
  // axis caption steps down a line rather than being written over.
  setFont(ctx, 11.5, 600, SANS)
  const titleRight = r.left + 8 + ctx.measureText(plotTitle.value).width
  const yTop = plotTitle.value && titleRight + 6 > ox ? 34 : 12
  drawOriginAxes(ctx, t, { x: 'Re', y: 'Im', size: 12, yTop }, props.radiusMode === 'Linear')
  ctx.restore()
}

/** −1, after the curves so none of them is drawn across it. */
function drawCriticalPoint(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const px = t.toScreenX(-1)
  const py = t.toScreenY(0)
  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  ctx.strokeStyle = color(RHP_COLOR)
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(px - 6, py - 6)
  ctx.lineTo(px + 6, py + 6)
  ctx.moveTo(px + 6, py - 6)
  ctx.lineTo(px - 6, py + 6)
  ctx.stroke()
  setFont(ctx, 11, 700, MONO)
  ctx.fillStyle = color(CRITICAL_LABEL)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('−1', px, py - 13)
  ctx.restore()
}

/** Every drawn trace, the live run first: its points, name and colour — what the crossings table lists. */
interface DrawnTrace {
  id: number | null
  name: string
  points: ComplexPoint[]
  color: string
  css: string
}

function drawnTraces(): DrawnTrace[] {
  const out: DrawnTrace[] = []
  if (liveDrawn.value && curve.value.length > 0) {
    out.push({ id: null, name: liveName.value, points: curve.value, color: color(CURVE_COLOR_PAIR.value), css: themed(CURVE_COLOR_PAIR.value) })
  }
  for (const o of overlayCurves.value) {
    out.push({ id: o.id, name: o.name, points: o.points, color: overlayColor(o.id), css: overlayCss(o.id) })
  }
  return out
}

/** A ▲ where each trace crosses −180°, in that trace's colour — the point its gain margin is read at. */
function drawTraceCrossings(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  drawCriticalPoint(ctx, t)
  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  for (const trace of drawnTraces()) {
    const crossing = traceCrossing(trace.points)
    if (!crossing) continue
    const plane = toPlane({ freqHz: crossing.freqHz, re: crossing.re, im: 0, magDb: crossing.magDb, phaseDeg: 180 })
    const px = t.toScreenX(plane.x)
    const py = t.toScreenY(plane.y)
    ctx.fillStyle = trace.color
    ctx.beginPath()
    ctx.moveTo(px, py - 7)
    ctx.lineTo(px - 5, py + 2)
    ctx.lineTo(px + 5, py + 2)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** The |G| = 1 points of the fitted model — or of the measurement, with no model drawn. */
function drawUnityPoints(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  for (const p of unity.value.points) {
    const rad = (p.phaseDeg * Math.PI) / 180
    const plane =
      props.projection === 'Nichols'
        ? { x: nicholsPhaseOf({ phaseDeg: unityDrawnPhase(p) }), y: 0 }
        : toPlane({ freqHz: p.freqHz, re: Math.cos(rad), im: Math.sin(rad), magDb: 0, phaseDeg: p.phaseDeg })
    ctx.beginPath()
    ctx.arc(t.toScreenX(plane.x), t.toScreenY(plane.y), 5, 0, Math.PI * 2)
    ctx.fillStyle = color(PLOT_GROUND)
    ctx.fill()
    ctx.strokeStyle = color(UNITY_MARK)
    ctx.lineWidth = 2.2
    ctx.stroke()
  }
  ctx.restore()
}

function drawPlotTitle(ctx: CanvasRenderingContext2D) {
  const text = plotTitle.value
  if (!text) return
  const r = plotRect()
  ctx.save()
  setFont(ctx, 11.5, 600, SANS)
  ctx.fillStyle = color(PLANE_AXIS)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, r.left + 8, r.top + 18)
  ctx.restore()
}

function tickLabel(v: number): string {
  if (v === 0) return '0'
  // Under a warped radius the tick's own coordinate is a ρ and means nothing to a reader; the label is
  // the frequency it stands for, so the axis reads in hertz whichever scale is in force.
  if (props.projection === 'PoleZero' && props.scale !== 'Linear') {
    const hz = plainRadius(sMap.value, Math.abs(v))
    const sign = v < 0 ? '−' : ''
    return hz >= 1000 ? `${sign}${Number((hz / 1000).toPrecision(3))}k` : `${sign}${Number(hz.toPrecision(3))}`
  }
  const abs = Math.abs(v)
  // The map's axes are hertz, and "1e+4" is not how anyone reads a frequency axis.
  if (props.projection === 'PoleZero' && abs >= 1000) return `${Number((v / 1000).toPrecision(3))}k`
  if (abs >= 1000 || abs < 0.01) return v.toExponential(0)
  return String(Number(v.toPrecision(3)))
}

// --- Nichols -------------------------------------------------------------------

/** How many pixels one turn of phase takes on the Nichols axis. */
function nicholsTurnPx(t: PlaneTransform): number {
  return Math.abs(t.scaleX) * 360
}

/** Below this a turn cannot hold the zones and contours legibly, so they are not drawn. */
const NICHOLS_ZONE_MIN_TURN_PX = 120

/** "−405°", "0°" — a phase tick, with a real minus. */
function phaseTickLabel(deg: number): string {
  return signedReading(deg, 0, '°')
}

/** "+10", "0", "−20" — a gain tick, signed both ways as the design writes it. */
function gainTickLabel(db: number): string {
  const v = Number(db.toPrecision(3)) + 0
  if (v === 0) return '0'
  return v > 0 ? `+${v}` : `−${Math.abs(v)}`
}

/** A gain in dB signed both ways, "+14.0 dB" — the crossings column, where a sign is the whole verdict. */
function plusSignedDb(db: number, digits: number): string {
  const text = signedReading(db, digits)
  return text.startsWith('−') || Number(text) === 0 ? `${text} dB` : `+${text} dB`
}

/**
 * Nichols' ground, in line with the Nyquist view (the 2026-12-06 design): the region below 0 dB
 * tinted green as the inside of the unit circle is there, the critical phases as red grid lines, the
 * Nyquist view's disc |1 + G| < 0.5 mapped into these coordinates around each (−180° + 360k, 0 dB),
 * and the |1 + G| = 1 and 2 contours dotted — so switching projection keeps a reader's bearings.
 */
function drawNicholsGround(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const r = plotRect()
  const { viewport } = t
  const y0 = t.toScreenY(0)

  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)

  // Below 0 dB: |G| < 1, the green the unit circle's inside is on the Nyquist view.
  const zoneTop = Math.max(r.top, Math.min(r.bottom, y0))
  if (zoneTop < r.bottom) {
    ctx.fillStyle = color(UNIT_FILL)
    ctx.fillRect(r.left, zoneTop, r.right - r.left, r.bottom - zoneTop)
  }

  // Grid. A critical phase is drawn in red and slightly heavier, the way the design marks it.
  const xTicks = nicholsPhaseTicks(viewport.xMin, viewport.xMax, r.right - r.left)
  const yTicks = niceTicks(viewport.yMin, viewport.yMax, 6)
  ctx.lineWidth = gridLineWidth()
  ctx.strokeStyle = gridStroke()
  ctx.beginPath()
  for (const x of xTicks) {
    if (isCriticalPhase(x)) continue
    const px = Math.round(t.toScreenX(x)) + 0.5
    ctx.moveTo(px, r.top)
    ctx.lineTo(px, r.bottom)
  }
  for (const y of yTicks) {
    const py = Math.round(t.toScreenY(y)) + 0.5
    ctx.moveTo(r.left, py)
    ctx.lineTo(r.right, py)
  }
  ctx.stroke()
  ctx.strokeStyle = color(CRITICAL_GRID)
  ctx.lineWidth = gridLineWidth(1.4)
  ctx.beginPath()
  for (const x of xTicks) {
    if (!isCriticalPhase(x)) continue
    const px = Math.round(t.toScreenX(x)) + 0.5
    ctx.moveTo(px, r.top)
    ctx.lineTo(px, r.bottom)
  }
  ctx.stroke()

  // The zones and contours around each critical point in (or just beside) the window. A contour of
  // |1 + G| = 2 spans a whole turn either side of its centre, so the search reaches a turn past each
  // edge; none at all when the window holds so many turns that `criticalPhases` gives up.
  // Only where a turn is wide enough to hold them: with many turns in view each zone is a sliver and
  // two dozen of them overlap into a tint.
  const centres = nicholsTurnPx(t) >= NICHOLS_ZONE_MIN_TURN_PX ? criticalPhases(viewport.xMin - 180, viewport.xMax + 180) : []
  for (const centre of centres) {
    for (const c of [2, 1]) {
      for (const line of onePlusGContour(c)) {
        ctx.beginPath()
        line.forEach((p, i) => {
          const px = t.toScreenX(centre + p.thetaDeg)
          const py = t.toScreenY(p.magDb)
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        })
        ctx.strokeStyle = color(RING_MINOR)
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
    for (const line of onePlusGContour(0.5)) {
      ctx.beginPath()
      line.forEach((p, i) => {
        const px = t.toScreenX(centre + p.thetaDeg)
        const py = t.toScreenY(p.magDb)
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      })
      ctx.closePath()
      ctx.fillStyle = color(CRITICAL_DISC)
      ctx.fill()
      ctx.strokeStyle = color(RHP_COLOR)
      ctx.lineWidth = 1
      ctx.setLineDash([2, 2])
      ctx.stroke()
      ctx.setLineDash([])
    }
    // Each contour named at its top, θ = 0, where it is 20·log10(1 + c) above the critical point.
    setFont(ctx, 9.5, 500, MONO)
    ctx.fillStyle = color(RING_LABEL_MINOR)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const cx = t.toScreenX(centre)
    for (const c of [1, 2]) {
      const py = t.toScreenY(20 * Math.log10(1 + c))
      if (cx > r.left && cx < r.right - 60 && py > r.top + 30 && py < r.bottom) ctx.fillText(`|1+G| = ${c}`, cx + 4, py - 4)
    }
  }

  // 0 dB, the gain crossover, as on Nyquist the unit circle.
  if (y0 >= r.top && y0 <= r.bottom) {
    ctx.strokeStyle = color(UNIT_COLOR)
    ctx.lineWidth = 1.6
    ctx.setLineDash([5, 3])
    ctx.beginPath()
    ctx.moveTo(r.left, y0)
    ctx.lineTo(r.right, y0)
    ctx.stroke()
    ctx.setLineDash([])
    setFont(ctx, 10.5, 600, SANS)
    ctx.fillStyle = color(UNIT_COLOR)
    ctx.textAlign = 'right'
    ctx.fillText('0 dB · |G| = 1', r.right - 4, y0 - 6)
    if (r.bottom - y0 > 36) {
      setFont(ctx, 11, 600, SANS)
      ctx.fillStyle = color(STABLE_TEXT)
      ctx.fillText('|G| < 1', r.right - 6, r.bottom - 10)
    }
  }
  ctx.restore()

  // Tick labels and captions, outside the clip.
  ctx.save()
  setFont(ctx, 10, 500, MONO)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  for (const x of xTicks) {
    const px = t.toScreenX(x)
    if (px < r.left - 1 || px > r.right + 1) continue
    const critical = isCriticalPhase(x)
    setFont(ctx, 10, critical ? 700 : 500, MONO)
    ctx.fillStyle = color(critical ? CRITICAL_LABEL : RING_LABEL_MINOR)
    ctx.fillText(phaseTickLabel(x), px, r.bottom + 15)
  }
  setFont(ctx, 10, 500, MONO)
  ctx.fillStyle = color(RING_LABEL_MINOR)
  ctx.textAlign = 'right'
  for (const tick of thinPositions(yTicks.map((y) => ({ at: t.toScreenY(y), v: y })), 14)) {
    ctx.fillText(gainTickLabel(tick.v), r.left - 8, tick.at + 4)
  }
  setFont(ctx, 11, 600, SANS)
  ctx.fillStyle = color(TICK_LABEL)
  ctx.textAlign = 'right'
  ctx.fillText('Phase (°)', r.right, r.bottom + 31)
  ctx.translate(16, (r.top + r.bottom) / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.textAlign = 'center'
  ctx.fillText('Gain (dB)', 0, 0)
  ctx.restore()
}

/**
 * After the curves: the × at each critical point, then a ▸ on the −180° line where each trace meets
 * it, in that trace's colour — the point its gain margin is read at, as the ▲ marks it on Nyquist.
 */
function drawNicholsCrossings(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const r = plotRect()
  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  const y0 = t.toScreenY(0)
  const turnPx = nicholsTurnPx(t)
  // A × every few pixels says nothing; a label needs the room a zone does.
  const marks = turnPx >= 24 ? criticalPhases(t.viewport.xMin, t.viewport.xMax) : []
  for (const phase of marks) {
    const px = t.toScreenX(phase)
    ctx.strokeStyle = color(RHP_COLOR)
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(px - 6, y0 - 6)
    ctx.lineTo(px + 6, y0 + 6)
    ctx.moveTo(px + 6, y0 - 6)
    ctx.lineTo(px - 6, y0 + 6)
    ctx.stroke()
    if (turnPx < NICHOLS_ZONE_MIN_TURN_PX) continue
    setFont(ctx, 10.5, 700, MONO)
    ctx.fillStyle = color(CRITICAL_LABEL)
    ctx.textAlign = px > r.right - 90 ? 'right' : 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(`${phaseTickLabel(phase)}, 0 dB`, px + (px > r.right - 90 ? -8 : 8), y0 + 18)
  }
  for (const trace of drawnTraces()) {
    const crossing = nicholsCrossing(trace.points, nicholsPhaseOf)
    if (!crossing) continue
    const px = t.toScreenX(crossing.phaseDeg) - 4
    const py = t.toScreenY(crossing.magDb)
    ctx.fillStyle = trace.color
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px - 7, py - 5)
    ctx.lineTo(px - 7, py + 5)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/**
 * A curve's path, with a break wherever a wrapped Nichols phase jumps a turn: joined straight across,
 * that jump would be a line from one side of the plot to the other that no part of the response took.
 */
function tracePath(ctx: CanvasRenderingContext2D, points: readonly ComplexPoint[], t: PlaneTransform) {
  const wrapped = nicholsWrapped.value
  let prevX: number | null = null
  for (const point of points) {
    const plane = toPlane(point)
    const px = t.toScreenX(plane.x)
    const py = t.toScreenY(plane.y)
    if (prevX === null || (wrapped && Math.abs(plane.x - prevX) > 180)) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
    prevX = plane.x
  }
}

interface CurveStyle {
  stroke: string
  width: number
  dash: number[]
  alpha: number
  points: boolean
}

function drawCurve(ctx: CanvasRenderingContext2D, points: ComplexPoint[], t: PlaneTransform, style: CurveStyle) {
  if (points.length === 0) return

  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  ctx.globalAlpha = style.alpha
  ctx.strokeStyle = style.stroke
  ctx.lineWidth = style.width
  ctx.setLineDash(style.dash)
  ctx.lineJoin = 'round'

  ctx.beginPath()
  tracePath(ctx, points, t)
  ctx.stroke()
  ctx.setLineDash([])

  if (style.points) {
    ctx.fillStyle = style.stroke
    for (const point of points) {
      const plane = toPlane(point)
      ctx.beginPath()
      ctx.arc(t.toScreenX(plane.x), t.toScreenY(plane.y), 1.75, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  drawDirectionArrow(ctx, points, t, style.stroke)
  ctx.restore()
}

/**
 * One arrowhead at the middle of the curve, pointing the way frequency increases.
 *
 * A Nyquist contour is unreadable without it: the encirclement count is a *signed* quantity, and
 * nothing else on the picture says which way round the curve was traversed.
 */
function drawDirectionArrow(
  ctx: CanvasRenderingContext2D,
  points: ComplexPoint[],
  t: PlaneTransform,
  stroke: string,
) {
  if (points.length < 4) return
  const mid = Math.floor(points.length / 2)
  const a = toPlane(points[mid - 1])
  const b = toPlane(points[mid + 1])
  const ax = t.toScreenX(a.x)
  const ay = t.toScreenY(a.y)
  const bx = t.toScreenX(b.x)
  const by = t.toScreenY(b.y)
  const angle = Math.atan2(by - ay, bx - ax)
  if (!Number.isFinite(angle)) return
  // Astride a wrapped Nichols jump the two neighbours are a turn apart, and the dart would point across the plot.
  if (nicholsWrapped.value && Math.abs(b.x - a.x) > 180) return

  const px = t.toScreenX(toPlane(points[mid]).x)
  const py = t.toScreenY(toPlane(points[mid]).y)
  // 11 px from apex to base rather than the 7 it was drawn at: on a Nichols contour, which is a
  // long gentle sweep rather than a Nyquist loop, a 7 px dart on a 1.5 px line reads as a kink in
  // the curve rather than as a direction. Reported 2026-10-23. The half-angle is unchanged, so it
  // stays a dart (8.6 px across, 10.1 long) and not a blob sitting on the trace.
  const size = 11

  ctx.save()
  ctx.fillStyle = stroke
  ctx.beginPath()
  ctx.moveTo(px, py)
  ctx.lineTo(px - size * Math.cos(angle - 0.4), py - size * Math.sin(angle - 0.4))
  ctx.lineTo(px - size * Math.cos(angle + 0.4), py - size * Math.sin(angle + 0.4))
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/**
 * The fitted model, sampled on its own dense log grid across the measured band (`modelCurve`), drawn
 * near-black and dashed over the coloured traces, with a dot and a label at every decade so a point
 * on the contour can be found on the Bode plot.
 */
function drawFittedModel(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const points = modelDrawn.value
  if (points.length < 2) return

  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  ctx.strokeStyle = color(FIT_COLOR)
  ctx.lineWidth = 2.2
  ctx.setLineDash([7, 4])
  ctx.lineJoin = 'round'
  ctx.beginPath()
  tracePath(ctx, points, t)
  ctx.stroke()
  ctx.setLineDash([])

  const ticks = decadeFrequencies(points[0]!.freqHz, points[points.length - 1]!.freqHz)
    .map((hz) => ({ hz, point: nearestInFrequency(points, hz) }))
    .filter((tick): tick is { hz: number; point: ComplexPoint } => tick.point !== null)
    .map((tick) => {
      const plane = toPlane(tick.point)
      return { hz: tick.hz, x: t.toScreenX(plane.x), y: t.toScreenY(plane.y) }
    })
  ctx.fillStyle = color(FIT_COLOR)
  setFont(ctx, 10, 600, MONO)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const tick of thinByDistance(ticks, (k) => k, 30)) {
    ctx.beginPath()
    ctx.arc(tick.x, tick.y, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillText(roundHzLabel(tick.hz), tick.x + 6, tick.y - 6)
  }
  ctx.restore()
}

// --- hover -----------------------------------------------------------------

/** The point under the pointer, and which trace it is on — any trace, the history items included. */
interface HoverPoint {
  point: ComplexPoint
  name: string
  css: string
  color: string
}

const hover = ref<HoverPoint | null>(null)
const hoverRoot = ref<RootPoint | null>(null)

/** The hovered root ringed, with the design's dark tooltip: what it is, where, and how damped. */
function drawRootHover(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const root = hoverRoot.value
  if (!root) return
  const plane = rootToPlane(root)
  const px = t.toScreenX(plane.x)
  const py = t.toScreenY(plane.y)
  const r = plotRect()

  ctx.save()
  ctx.strokeStyle = color(PLANE_AXIS)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(px, py, 10, 0, Math.PI * 2)
  ctx.stroke()

  const tip = rootTooltip(root.singularity, root.kind, band.value)
  setFont(ctx, 12, 600, SANS)
  const titleWidth = ctx.measureText(tip.title).width
  setFont(ctx, 11, 500, MONO)
  const detailWidth = ctx.measureText(tip.detail).width
  const w = Math.max(titleWidth, detailWidth) + 20
  const h = 46
  let x = px + 14
  let y = py - 20 - h / 2
  if (x + w > r.right - 4) x = px - 14 - w
  if (y < r.top + 4) y = r.top + 4
  if (y + h > r.bottom - 4) y = r.bottom - 4 - h

  ctx.fillStyle = color(TOOLTIP_GROUND)
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, 8)
  else ctx.rect(x, y, w, h)
  ctx.fill()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  setFont(ctx, 12, 600, SANS)
  ctx.fillStyle = color(TOOLTIP_TITLE)
  ctx.fillText(tip.title, x + 10, y + 18)
  setFont(ctx, 11, 500, MONO)
  ctx.fillStyle = color(TOOLTIP_DETAIL)
  ctx.fillText(tip.detail, x + 10, y + 35)
  ctx.restore()
}

function drawHover(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const h = hover.value
  if (!h) return
  const plane = toPlane(h.point)

  ctx.save()
  ctx.fillStyle = h.color
  ctx.strokeStyle = color(PLOT_GROUND)
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(t.toScreenX(plane.x), t.toScreenY(plane.y), 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

/**
 * Nearest point by *screen* distance, over every drawn trace — the curve doubles back on itself, so
 * nearest-in-x is meaningless here, and a reading over several curves has to say which it is on.
 */
function nearestPoint(px: number, py: number): HoverPoint | null {
  if (!transform) return null
  let best: HoverPoint | null = null
  let bestDistance = Infinity

  for (const trace of drawnTraces()) {
    for (const point of trace.points) {
      const plane = toPlane(point)
      const dx = transform.toScreenX(plane.x) - px
      const dy = transform.toScreenY(plane.y) - py
      const distance = dx * dx + dy * dy
      if (distance < bestDistance) {
        bestDistance = distance
        best = { point, name: trace.name, css: trace.css, color: trace.color }
      }
    }
  }

  // Beyond about 30 px the "nearest" point is not what the pointer is over.
  return bestDistance <= 900 ? best : null
}

// --- cursor readout ----------------------------------------------------------------

/**
 * The fitted model as Nichols draws it. `sampleModel` returns its phase as `atan2` does, folded into
 * ±180°, which on an unwrapped axis is a curve that jumps a turn wherever it passes −180° — so here it
 * is unwrapped along the sweep and then shifted by whole turns onto the measured curve at its first
 * frequency, the turn a reader sees the measurement on. Elsewhere the model's points pass unchanged:
 * Nyquist reads only Re and Im.
 */
const modelDrawn = computed<ComplexPoint[]>(() => {
  const points = modelCurve.value
  if (points.length < 2 || props.projection !== 'Nichols') return points
  const out: ComplexPoint[] = []
  let prev = points[0]!.phaseDeg
  let offset = 0
  for (const p of points) {
    let phase = p.phaseDeg + offset
    while (phase - prev > 180) {
      phase -= 360
      offset -= 360
    }
    while (phase - prev < -180) {
      phase += 360
      offset += 360
    }
    prev = phase
    out.push({ ...p, phaseDeg: phase })
  }
  const anchor = nearestInFrequency(readCurve.value, out[0]!.freqHz)
  const turns = anchor ? Math.round((anchor.phaseDeg - out[0]!.phaseDeg) / 360) : 0
  return turns === 0 ? out : out.map((p) => ({ ...p, phaseDeg: p.phaseDeg + 360 * turns }))
})

/**
 * Where a |G| = 1 point sits on the Nichols phase axis. `unityCrossings` reports it folded into ±180°;
 * the curve it lies on may be several turns away on an unwrapped axis, so the phase is moved by whole
 * turns to the drawn curve's own at that frequency.
 */
function unityDrawnPhase(p: { freqHz: number; phaseDeg: number }): number {
  const source = modelCurve.value.length > 1 ? modelDrawn.value : readCurve.value
  const near = nearestInFrequency(source, p.freqHz)
  const drawn = nicholsPhaseOf(near ?? p)
  return p.phaseDeg + 360 * Math.round((drawn - p.phaseDeg) / 360)
}

/** The |G| = 1 box's lines: on Nichols the phase as the axis draws it, as the design quotes "−337.1°". */
const unityLines = computed(() =>
  unity.value.points.map((p) => ({
    key: p.freqHz,
    text: `${formatHz(p.freqHz)} · ${props.projection === 'Nichols' ? '' : 'phase '}${signedDegLabel(
      props.projection === 'Nichols' ? unityDrawnPhase(p) : p.phaseDeg,
    )}`,
  })),
)

/** The frequency the readout is at: the pin while there is one, else the point under the pointer. */
const cursorHz = computed<number | null>(() => {
  if (props.projection === 'PoleZero') return null
  return pinnedHz.value ?? hover.value?.point.freqHz ?? null
})

/** One readout row: a curve, and its point at the cursor's frequency. */
interface CursorHit {
  key: string
  name: string
  /** The canvas colour (it follows the paint in progress) and the DOM's. */
  color: string
  css: string
  dashed: boolean
  point: ComplexPoint
}

/** Whether a frequency is inside a curve's own sweep — a reading off its end would be its last point. */
function spans(points: readonly ComplexPoint[], freqHz: number): boolean {
  if (points.length === 0) return false
  const a = points[0]!.freqHz
  const b = points[points.length - 1]!.freqHz
  return freqHz >= Math.min(a, b) * 0.999 && freqHz <= Math.max(a, b) * 1.001
}

/**
 * Every curve's point at one frequency: each drawn trace's nearest measured point, and the fitted
 * model evaluated there exactly — its phase moved onto the drawn model's turn on Nichols.
 */
function cursorHitsAt(freqHz: number | null): CursorHit[] {
  if (freqHz == null) return []
  const hits: CursorHit[] = []
  for (const trace of drawnTraces()) {
    if (!spans(trace.points, freqHz)) continue
    const point = nearestInFrequency(trace.points, freqHz)
    if (!point) continue
    hits.push({
      key: trace.id === null ? 'live' : String(trace.id),
      name: trace.name,
      color: trace.color,
      css: trace.css,
      dashed: false,
      point,
    })
  }
  const model = props.showFittedModel ? props.fit?.model : null
  if (model && modelDrawn.value.length > 1 && spans(modelDrawn.value, freqHz)) {
    const g = evaluateModel(model, freqHz)
    if (Number.isFinite(g.re) && Number.isFinite(g.im)) {
      const folded = (Math.atan2(g.im, g.re) * 180) / Math.PI
      const near = nearestInFrequency(modelDrawn.value, freqHz)
      const phaseDeg = near ? folded + 360 * Math.round((near.phaseDeg - folded) / 360) : folded
      hits.push({
        key: 'model',
        name: 'Fitted model',
        color: color(FIT_COLOR),
        css: themed(FIT_COLOR),
        dashed: true,
        point: { freqHz, re: g.re, im: g.im, magDb: 20 * Math.log10(Math.hypot(g.re, g.im)), phaseDeg },
      })
    }
  }
  return hits
}

const cursorHits = computed(() => cursorHitsAt(cursorHz.value))

const readoutFreqLabel = computed(() => (cursorHz.value != null && cursorHits.value.length > 0 ? formatHz(cursorHz.value) : null))

/**
 * The columns: gain and phase on both, and on Nyquist the two coordinates the plot is drawn in. The
 * phase is the plot's own — folded to ±180° on Nyquist, as drawn on Nichols.
 */
const readoutColumns = computed<ReadoutColumn[]>(() => {
  const columns: ReadoutColumn[] = [
    { key: 'db', label: 'dB', title: '|G| in dB.' },
    {
      key: 'phase',
      label: 'phase',
      title: props.projection === 'Nichols' ? 'The phase as the axis draws it.' : 'The phase, folded into ±180°.',
    },
  ]
  if (props.projection === 'Nyquist') {
    columns.push({ key: 're', label: 'Re', title: 'Re G.' }, { key: 'im', label: 'Im', title: 'Im G.' })
  }
  return columns
})

const readoutRows = computed<ReadoutRow[]>(() =>
  cursorHits.value.map((hit) => {
    const p = hit.point
    const phase = props.projection === 'Nichols' ? nicholsPhaseOf(p) : wrap180(p.phaseDeg)
    const cells: ReadoutRow['cells'] = [
      { text: signedReading(p.magDb, 2) },
      { text: signedReading(phase, 1, '°'), tone: 'phase' },
    ]
    if (props.projection === 'Nyquist') {
      // Two decimals, as the Crossings table reads Re — a third is width the trace names need.
      cells.push({ text: signedReading(p.re, 2), tone: 'muted' }, { text: signedReading(p.im, 2), tone: 'muted' })
    }
    return { key: hit.key, name: hit.name, color: hit.css, dashed: hit.dashed, separated: hit.dashed, cells }
  }),
)

/** Nyquist carries four figures a row, so its card is wider than Bode's and Nichols'. */
const readoutCardWidth = computed(() => (props.projection === 'Nyquist' ? 340 : 270))

/**
 * Where the cursor is on screen, in the plot container's pixels, and the container's size — written
 * by `draw` from the transform it has just drawn with, the card's position depending on both.
 */
const cursorAnchor = ref<{ x: number; y: number; width: number; height: number } | null>(null)

function noteCursorAnchor(t: PlaneTransform, width: number, height: number) {
  const hit = hover.value && pinnedHz.value == null ? hover.value.point : cursorHits.value[0]?.point
  if (!hit || props.projection === 'PoleZero') {
    if (cursorAnchor.value !== null) cursorAnchor.value = null
    return
  }
  const plane = toPlane(hit)
  const next = { x: t.toScreenX(plane.x), y: t.toScreenY(plane.y), width, height }
  const prev = cursorAnchor.value
  if (!prev || prev.x !== next.x || prev.y !== next.y || prev.width !== next.width || prev.height !== next.height) {
    cursorAnchor.value = next
  }
}

/** The floating card's place: beside the cursor's point, flipped to the other side near an edge. */
const cardStyle = computed(() => {
  const a = cursorAnchor.value
  if (!a || readoutRows.value.length === 0) return null
  const width = readoutCardWidth.value
  // Measured afterwards would be a second layout per pointer move; the rows are a fixed height.
  const height = 46 + 24 * (readoutRows.value.length + 1) + (pinnedHz.value != null ? 18 : 0)
  const insets = plotInsets()
  const placement = floatingCardPlacement({
    anchorX: a.x,
    anchorY: a.y - height / 2,
    cardWidth: width,
    cardHeight: height,
    boxLeft: insets.left + 4,
    boxRight: a.width - insets.right - 4,
    boxTop: insets.top + 4,
    boxBottom: a.height - insets.bottom - 4,
  })
  return { left: `${placement.left}px`, top: `${placement.top}px` }
})

/** The card's pin button and the column's chip: pin the frequency under the pointer, or let go of it. */
function toggleReadoutPin() {
  if (pinnedHz.value != null) pinnedHz.value = null
  else if (hover.value) pinnedHz.value = hover.value.point.freqHz
  draw()
}

/** A ring on every curve at the cursor's frequency, so each row of the readout has a place on the plot. */
function drawCursorMarkers(ctx: CanvasRenderingContext2D, t: PlaneTransform) {
  const hits = cursorHitsAt(cursorHz.value)
  if (hits.length === 0) return
  ctx.save()
  clipToPlot(ctx, paint.width, paint.height)
  for (const hit of hits) {
    const plane = toPlane(hit.point)
    ctx.beginPath()
    ctx.arc(t.toScreenX(plane.x), t.toScreenY(plane.y), 5, 0, Math.PI * 2)
    ctx.fillStyle = color(PLOT_GROUND)
    ctx.fill()
    ctx.strokeStyle = hit.color
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.restore()
}

// --- zoom ------------------------------------------------------------------

const dragStart = ref<{ x: number; y: number } | null>(null)
const dragNow = ref<{ x: number; y: number } | null>(null)

function localPoint(event: PointerEvent): { x: number; y: number } {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

const annotationOverlay = useAnnotationOverlay({
  view: () => props.projection,
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: () => {
    const box = container.value
    if (!box || !transform) return null
    const width = box.clientWidth || 800
    const height = box.clientHeight || chartHeight.value
    return planeAnnotationPlot(transform, { width, height }, plotInsets(), annotationQuantities(), canvas.value?.getContext('2d') ?? null)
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
  () => [annotationList.value, props.annotationNumbers, annotationArmed.value] as const,
  () => draw(),
  { deep: true },
)

function onPointerDown(event: PointerEvent) {
  const point = localPoint(event)
  dragStart.value = point
  dragNow.value = point
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  const point = localPoint(event)
  if (dragStart.value) {
    dragNow.value = point
    draw()
    drawDragBox()
    return
  }
  if (props.projection === 'PoleZero') {
    hoverRoot.value = transform
      ? nearestRoot(roots.value, point.x, point.y, (r) => { const p = rootToPlane(r); return { x: transform!.toScreenX(p.x), y: transform!.toScreenY(p.y) } })
      : null
    hover.value = null
  } else {
    hover.value = nearestPoint(point.x, point.y)
    hoverRoot.value = null
  }
  draw()
}

function onPointerUp(event: PointerEvent) {
  const start = dragStart.value
  const point = localPoint(event)
  dragStart.value = null
  dragNow.value = null

  // Armed, the drag this chart already rubber-bands becomes the annotation gesture instead of a
  // zoom, and a still click places a marker. Unarmed, both fall through to the zoom exactly as
  // before. The band itself is drawDragBox's and needed no change.
  if (start && annotationArmed.value === 'box') {
    annotationOverlay.placeBoxFrom({
      left: Math.min(start.x, point.x),
      top: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    })
    draw()
    return
  }
  if (start && annotationArmed.value !== null) {
    const moved = Math.abs(point.x - start.x) > 4 || Math.abs(point.y - start.y) > 4
    if (!moved) {
      annotationOverlay.placeAt(point, annotationArmed.value)
      draw()
      return
    }
  }

  if (start && transform) {
    // Null for a click rather than a drag — too small a box would zoom to a meaningless sliver.
    const selected = dragZoomViewport(start, point, transform)
    if (selected) zoomViewport.value = selected
    // A still click on Nyquist or Nichols pins the readout at the frequency under the pointer, or
    // lets go of the pin there is — the Bode chart's gesture.
    else if (props.projection !== 'PoleZero' && annotationArmed.value === null) {
      if (pinnedHz.value != null) pinnedHz.value = null
      else if (hover.value) pinnedHz.value = hover.value.point.freqHz
    }
  }
  draw()
}

function onPointerLeave() {
  hover.value = null
  hoverRoot.value = null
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
  ctx.strokeStyle = color(AXIS_COLOR)
  ctx.setLineDash([4, 3])
  ctx.lineWidth = 1
  ctx.strokeRect(start.x, start.y, now.x - start.x, now.y - start.y)
  ctx.restore()
}

// --- lifecycle -------------------------------------------------------------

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
    props.projection,
    props.radiusMode,
    props.radiusFloorDb,
    props.scale,
    props.invertSign,
    props.restoreDelay,
    props.xFromHz,
    props.xToHz,
    props.thickLines,
    props.showDataPoints,
    props.fit,
    props.showFittedModel,
    props.hideOutOfBandRoots,
    props.nicholsAutoGain,
    props.nicholsTopDb,
    props.nicholsBottomDb,
    props.poleZeroAutoWindow,
    props.poleZeroXMinHz,
    props.poleZeroXMaxHz,
    props.poleZeroYMinHz,
    props.poleZeroYMaxHz,
    nicholsPhase.value,
    pinnedHz.value,
    isDark.value,
    lineStyleSettings.value,
    lineStyleOverridesNow.value,
  ],
  () => draw(),
  { deep: true },
)

// `curve` is the *read* curve: the pole-zero panel fits whatever the plot presents as run 0.
// `autoWindow` goes the same way round — App.vue hands it to the display panel, which seeds its own
// boxes from it; see response/autoWindow.ts.
defineExpose({ margins, curve: readCurve, fitRuns, fitRun, autoWindow, exportPng })
</script>

<template>
  <!-- The chart is a card like every settings and display panel beside it (the 2026-10-12
       mockups): one surface, one 12 px radius, with the cursor readout and the plot inside it
       rather than the readout floating on the page ground above a bare plot. A container, so the
       Nyquist Crossings panel can sit beside the plot where the card is wide and under it where it
       is not. -->
  <div ref="root" class="@container relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-2 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack: false, back: resetZoom, reset: resetZoom, root, currentWindow: () => null }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-2 px-3 pb-3' : 'contents'">
    <ExpandToggle v-if="!props.chrome" class="absolute right-3 top-3" :target="root" />
    <div v-if="!props.chrome || props.projection === 'PoleZero'" class="min-h-6 pr-9 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-neutral-500 dark:text-neutral-400">
      <template v-if="props.projection === 'PoleZero'">
        <span v-if="hoverRoot" class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 font-mono">
          <span class="text-neutral-800 dark:text-neutral-100">{{ hoverRoot.kind === 'pole' ? 'Pole' : 'Zero' }} {{ formatHz(hoverRoot.singularity.freqHz) }}</span>
          <span v-if="hoverRoot.singularity.q !== null">Q {{ hoverRoot.singularity.q.toFixed(3) }}</span>
          <span>ζ {{ hoverRoot.singularity.zeta.toFixed(3) }}</span>
          <span>σ/2π {{ formatHz(hoverRoot.re) }}</span>
          <span v-if="hoverRoot.im !== 0">jω/2π {{ hoverRoot.im < 0 ? '−' : '' }}{{ formatHz(Math.abs(hoverRoot.im)) }}</span>
          <span v-if="hoverRoot.singularity.isRhp" class="text-red-600 dark:text-red-400">right half-plane</span>
        </span>
        <span v-else>
          {{
            roots.length > 0
              ? 'Hover a root for f, Q and ζ · drag a box to zoom'
              : allRoots.length === 0
                ? 'No fitted roots to plot'
                : 'Every fitted root is outside the measured band'
          }}
        </span>
      </template>
      <!-- The readout is the card or the column now, so the header only says how to drive it — and
           only where there is room, the controls beside it being what must not wrap away. -->
      <span v-else class="hidden min-w-0 truncate @3xl:inline">
        Hover any trace for values at a frequency · click to pin · drag a box to zoom
      </span>

      <span v-if="!props.chrome" class="flex shrink-0 flex-wrap items-center gap-2">
        <button
          v-if="zoomed"
          type="button"
          class="inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 btn-action"
          title="Back to the window this projection opens on."
          @click="resetZoom"
        >
          <ToolbarIcon name="reset-zoom" />
          Reset zoom
        </button>
        <!-- The radius switch on the chart's own header, as the design has it; the display panel
             keeps its copy, and both write the same setting. -->
        <template v-if="props.projection !== 'Nichols'">
          <span class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">
            {{ props.projection === 'PoleZero' ? 's-plane radius' : 'Radius' }}
          </span>
          <SegmentedToggle
            v-if="props.projection === 'PoleZero'"
            v-model="scaleModel"
            :options="SCALE_OPTIONS"
            group-label="s-plane radius"
          />
          <SegmentedToggle v-else v-model="radiusModel" :options="RADIUS_OPTIONS" group-label="Nyquist radius" />
        </template>
        <template v-else>
          <span class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">Phase</span>
          <SegmentedToggle v-model="nicholsPhase" :options="NICHOLS_PHASE_OPTIONS" group-label="Nichols phase" />
        </template>
        <template v-if="hasSideColumn">
          <span class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">Readout</span>
          <SegmentedToggle v-model="readoutMode" :options="READOUT_OPTIONS" group-label="Cursor readout" />
        </template>
      </span>
    </div>

    <div
      class="flex flex-col"
      :class="hasSideColumn ? '@3xl:flex-row' : ''"
    >
      <div ref="container" class="plot-surface relative w-full min-w-0 flex-auto" :style="{ height: `${chartHeight}px` }">
        <canvas
          ref="canvas"
          class="h-full w-full touch-none"
          :class="annotationArmed ? 'cursor-crosshair' : ''"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointerleave="onPointerLeave"
          @click="annotationOverlay.onClick"
        />
        <ChartAnnotationOverlay :controller="annotationOverlay" />

        <!-- A: the floating card beside the cursor's point. Clicks pass through it to the plot until
             it is pinned, so the pointer can sweep along a trace with the card riding beside it. -->
        <CursorReadout
          v-if="hasSideColumn && readoutMode === 'Floating' && cardStyle && readoutFreqLabel"
          class="absolute z-20"
          :class="pinnedHz != null ? '' : 'pointer-events-none'"
          :style="cardStyle"
          variant="floating"
          :card-width="readoutCardWidth"
          :freq-label="readoutFreqLabel"
          :pinned="pinnedHz != null"
          :can-pin="true"
          :columns="readoutColumns"
          :rows="readoutRows"
          :footnote="pinnedHz != null ? 'Pinned · click the plot or the pin to release' : undefined"
          @toggle-pin="toggleReadoutPin"
        />
      </div>

      <!-- The side column: the docked readout when that is the form chosen, then what each trace's
           −180° crossing says, the |G| = 1 points and the legend. Beside the plot on a wide card —
           positioned absolutely inside its column there, so it never adds height the chart's own fit
           would then take off the plot — and under it on a narrow one. Folds to a strip. -->
      <template v-if="hasSideColumn">
        <CollapsedSideColumn
          v-if="sidebarCollapsed"
          class="shrink-0 border-t border-neutral-100 @3xl:border-l @3xl:border-t-0 dark:border-neutral-800"
          :label="readoutMode === 'Docked' ? 'Cursor · crossings' : 'Crossings'"
          :beside="true"
          @expand="sidebarCollapsed = false"
        />
        <aside
          v-else
          class="relative border-t border-neutral-100 dark:border-neutral-800 @3xl:w-[340px] @3xl:shrink-0 @3xl:border-l @3xl:border-t-0"
        >
          <div class="flex flex-col @3xl:absolute @3xl:inset-0 @3xl:overflow-y-auto">
            <CursorReadout
              v-if="readoutMode === 'Docked'"
              class="!h-auto shrink-0 border-b border-neutral-100 dark:border-neutral-800"
              variant="docked"
              :freq-label="readoutFreqLabel"
              :pinned="pinnedHz != null"
              :can-pin="true"
              :columns="readoutColumns"
              :rows="readoutRows"
              empty-text="Hover any trace for the value of every curve at that frequency; click to pin it."
              @toggle-pin="toggleReadoutPin"
              @collapse="sidebarCollapsed = true"
            />

            <div class="flex flex-1 flex-col gap-3 p-3.5">
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-500 dark:text-neutral-400">Crossings</span>
                <span class="flex-1"></span>
                <!-- The fold, here while the readout floats; docked, its own header carries it. -->
                <button
                  v-if="readoutMode === 'Floating'"
                  type="button"
                  class="flex size-6 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  aria-label="Collapse the side column"
                  title="Fold this column away, giving its width to the chart."
                  @click="sidebarCollapsed = true"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
              </div>
              <table v-if="crossingRows.length > 0" class="w-full border-collapse">
                <thead>
                  <tr class="text-left text-[10.5px] text-neutral-400 dark:text-neutral-500">
                    <th class="px-2 py-1 font-semibold">Trace</th>
                    <th
                      v-if="props.projection === 'Nyquist'"
                      class="w-px whitespace-nowrap px-2 py-1 text-right font-semibold"
                      title="Re G where the curve crosses the negative real axis."
                    >
                      −180° at Re
                    </th>
                    <th
                      v-else
                      class="w-px whitespace-nowrap px-2 py-1 text-right font-semibold"
                      title="|G| in dB where the curve crosses −180° (+ 360k)."
                    >
                      gain at −180°
                    </th>
                    <th class="w-px whitespace-nowrap px-2 py-1 text-right font-semibold" title="−20·log10|G| at that crossing: positive below 0 dB (inside −1), negative above it.">gain margin</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in crossingRows" :key="row.key" class="border-t border-neutral-100 dark:border-neutral-800">
                    <td class="max-w-0 px-2 py-1.5">
                      <span class="inline-flex max-w-full items-center gap-[7px] text-[12.5px] text-neutral-800 dark:text-neutral-100">
                        <span class="inline-block h-[3px] w-4 shrink-0 rounded-sm" :style="{ backgroundColor: row.css }"></span>
                        <span class="truncate" :title="row.name">{{ row.name }}</span>
                      </span>
                    </td>
                    <td class="w-px whitespace-nowrap px-2 py-1.5 text-right font-mono text-[12.5px] tabular-nums text-neutral-800 dark:text-neutral-100">
                      {{ props.projection === 'Nyquist' ? row.re : row.gain }}
                    </td>
                    <td
                      class="w-px whitespace-nowrap px-2 py-1.5 text-right font-mono text-[12.5px] tabular-nums"
                      :class="row.unstable ? 'text-red-700 dark:text-red-400' : 'text-neutral-800 dark:text-neutral-100'"
                    >
                      {{ row.margin }}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p v-else class="text-xs text-neutral-500 dark:text-neutral-400">Nothing drawn yet.</p>

              <div v-if="unityLines.length > 0" class="nq-unity flex flex-col gap-1 rounded-[10px] border px-3 py-2.5 text-xs">
                <span class="font-semibold">{{ props.projection === 'Nichols' ? '0 dB' : '|G| = 1' }} · {{ unity.source }}</span>
                <span v-for="line in unityLines" :key="line.key" class="font-mono">{{ line.text }}</span>
              </div>

              <div class="flex flex-col gap-1.5 text-xs text-neutral-700 dark:text-neutral-300">
                <span v-if="modelCurve.length > 1" class="inline-flex items-center gap-2">
                  <svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" :stroke="themed(FIT_COLOR)" stroke-width="2.4" stroke-dasharray="7 4" /></svg>
                  Fitted model, with frequency ticks
                </span>
                <template v-if="props.projection === 'Nyquist'">
                  <span class="inline-flex items-center gap-2">
                    <span class="nq-swatch-unit inline-block h-2.5 w-3.5 rounded-[3px]"></span>
                    inside the unit circle, |G| &lt; 1
                  </span>
                  <span v-if="props.radiusMode === 'Linear'" class="inline-flex items-center gap-2">
                    <span class="nq-swatch-critical inline-block h-2.5 w-3.5 rounded-[3px]"></span>
                    within 0.5 of −1 (|1+G| &lt; 0.5)
                  </span>
                  <span class="inline-flex items-center gap-2">
                    <svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" :stroke="themed(RING_MAJOR)" stroke-width="2.4" stroke-dasharray="3 3" /></svg>
                    |G| rings in dB
                  </span>
                  <span class="inline-flex items-center gap-2">
                    <svg width="22" height="10" aria-hidden="true"><path d="M7 1 l-5 8 h10z" :fill="themed(PLANE_AXIS)" /></svg>
                    −180° crossing · ▸ direction of rising f
                  </span>
                </template>
                <template v-else>
                  <span class="inline-flex items-center gap-2">
                    <span class="nq-swatch-unit inline-block h-2.5 w-3.5 rounded-[3px]"></span>
                    below 0 dB, |G| &lt; 1
                  </span>
                  <span class="inline-flex items-center gap-2">
                    <span class="nq-swatch-critical inline-block h-2.5 w-3.5 rounded-[3px]"></span>
                    |1+G| &lt; 0.5 around the critical point
                  </span>
                  <span class="inline-flex items-center gap-2">
                    <svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" :stroke="themed(RING_MAJOR)" stroke-width="2.4" stroke-dasharray="3 3" /></svg>
                    |1+G| = 1 and 2 contours
                  </span>
                  <span class="inline-flex items-center gap-2">
                    <svg width="22" height="10" aria-hidden="true"><path d="M14 5 l-7 -5 v10z" :fill="themed(PLANE_AXIS)" /></svg>
                    −180° crossing · ▸ direction of rising f
                  </span>
                </template>
                <span v-if="unity.points.length > 0" class="inline-flex items-center gap-2">
                  <svg width="22" height="12" aria-hidden="true"><circle cx="11" cy="6" r="4.2" fill="none" :stroke="themed(UNITY_MARK)" stroke-width="2" /></svg>
                  {{ props.projection === 'Nichols' ? '0 dB point' : '|G| = 1 point' }}
                </span>
              </div>

              <span class="mt-auto text-[11.5px] text-neutral-400 dark:text-neutral-500">
                {{
                  props.projection === 'Nichols'
                    ? 'Same colours, zones and crossing table as the Nyquist view, so switching projection keeps your bearings.'
                    : 'Click a trace to pin the readout at that frequency. Trace colours match History.'
                }}
              </span>
            </div>
          </div>
        </aside>
      </template>
    </div>

    <!-- The s-plane's legend: under the plot, in the DOM, so it costs the plot nothing it needs. -->
    <div
      v-if="props.projection === 'PoleZero' && allRoots.length > 0"
      class="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-neutral-100 px-1 pt-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
    >
      <span class="inline-flex items-center gap-1.5">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" :stroke="themed(POLE_COLOR)" stroke-width="2.4" stroke-linecap="round" /></svg>
        Pole
      </span>
      <span class="inline-flex items-center gap-1.5">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="none" :stroke="themed(ZERO_COLOR)" stroke-width="2.2" /></svg>
        Zero
      </span>
      <span v-if="poleZeroLegend.out" class="inline-flex items-center gap-1.5">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" :stroke="themed(OUT_COLOR)" stroke-width="2.4" stroke-linecap="round" /></svg>
        out of band (shown faded)
      </span>
      <span v-if="poleZeroLegend.band" class="inline-flex items-center gap-1.5">
        <span class="pz-swatch-band inline-block h-2.5 w-3.5 rounded-[3px]"></span>
        {{ poleZeroLegend.band }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="pz-swatch-rhp inline-block h-2.5 w-3.5 rounded-[3px]"></span>
        right half-plane
      </span>
      <span class="inline-flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" :stroke="themed(RING_MAJOR)" stroke-width="2.4" stroke-dasharray="3 3" /></svg>
        {{ poleZeroLegend.rings }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" :stroke="themed(RING_MAJOR)" stroke-width="2.4" stroke-dasharray="2 3" /></svg>
        constant ζ / Q
      </span>
      <span v-if="poleZeroLegend.hidden > 0" class="pz-legend-hidden">{{ poleZeroLegend.hidden }} out of band, hidden</span>
    </div>

    <p v-if="curve.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">
      <template v-if="traces.length === 0 && overlays.length === 0">
        No response measured yet. Press {{ props.runLabel ?? 'Run' }}.
      </template>
      <template v-else-if="phaseKind === 'None'">
        This run measured no phase, so it has no complex response to plot. Turn the right-channel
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
