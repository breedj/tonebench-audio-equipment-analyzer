<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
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
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import type { OverlayEntry } from '../composables/useMeasurements'
import type { ResponseDelayView, ResponsePhaseKindName } from '../api/client'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { DELAY_INCREMENTS, chooseDelayUnit, delayLabel, delayScale, delayValuesOf, usToUnit } from '../response/delayAxis'
import {
  RESPONSE_HISTORY_DELAY_DASH,
  RESPONSE_HISTORY_PHASE_DASH,
  RESPONSE_HISTORY_WIDTH,
  crosstalkRunDash,
  responseResultPair,
} from '../measurements/responseOverlayColors'
import { lineStylePair, resolveLineStyle, type LineStyleOverrides } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import {
  CHART_EXPORT_HEADER_PX,
  composeChartPng,
  nextPaint,
  type ChartExportOptions,
  type ExportLegendEntry,
} from '../charts/exportChart'
import { makeChartPalette, type ChartPalette } from '../charts/palette'
// The dashed verticals and the double-headed arrow the ±1 dB / −3 dB readings are drawn with —
// shared with the display rail's swatches (charts/bandwidthColors.ts).
import { BANDWIDTH_COLORS } from '../charts/bandwidthColors'
import { axisLabel } from '../charts/exportChart'
import ExpandToggle from './ExpandToggle.vue'
import ChartZoomControls from './ChartZoomControls.vue'
import CursorReadout from './CursorReadout.vue'
import CollapsedSideColumn from './CollapsedSideColumn.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import type { SegmentedOption } from '../panels/segmented'
import {
  commonNamePrefix,
  floatingCardPlacement,
  signedReading,
  stripNamePrefix,
  type ReadoutColumn,
  type ReadoutMode,
  type ReadoutRow,
} from '../charts/cursorReadout'
import { useChartReadout } from '../composables/useChartReadout'
import { freqAxis } from '../freqAxis'
import { formatHz } from '../response/format'
import { useAppTheme } from '../composables/useAppTheme'
import {
  PHASE_AXIS_SPLITS,
  PHASE_SCALE_RANGE,
  phaseColumnUsable,
  phaseFloorDb,
  phaseSeriesUnwrapped,
  wrapPhaseDeg,
  type PhaseDelayRestore,
} from '../response/phaseCurve'
import { measuredColumns, mergeGrids } from '../charts/chartGrid'
import { responseLatencySamplesFromParams } from '../response/display'
import { traceInUnit, inputChannelOf, type ResponseLevelUnit } from '../response/splTrace'
import { liveSensitivityMvPerPa, storedSensitivityMvPerPa } from '../microphone/splReference'
import { useZoomHistory, type ZoomWindow } from '../charts/zoomHistory'
import {
  deviationTrace,
  targetActive,
  targetCurveOnto,
  targetLabel,
  type ResponseTargetSettings,
} from '../response/target'

const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
/**
 * The whole measurement's annotations, across every one of its charts; this one draws those whose
 * `view` is `annotationView` below. A model rather than the shared singleton, because a headless
 * report render draws a *stored* result and must not pick up the screen's own.
 */
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

// `annotationNumbers` is defaulted rather than left absent: Vue casts an absent Boolean prop
// with no default to `false`, which silently turned the ordinal badges off on every chart but
// the FFT's -- see AnnotationOverlayOptions.numbers for the whole of it.
const props = withDefaults(defineProps<{
  /** Which chart of the measurement this instance is -- Bode, Crosstalk, or the impulse screen's Response. */
  annotationView?: string
  /**
   * The measurement's own line styles (charts/lineStyles.ts). Left out on screen, where the open
   * measurement's are read from the store; a report passes the stored measurement's.
   */
  lineStyleOverrides?: LineStyleOverrides
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  /**
   * The chart card's three rows above the plot (status strip, toolbar, legend), drawn by
   * ResponseChartChrome through the `chrome` slot: the chart drops its own frame padding, its expand
   * button and the header controls the chrome now carries. Left out — a report — it is as it was.
   */
  chrome?: boolean
  traces: ResponseTrace[]
  /** Stored measurements checked on in the History list, drawn dashed behind the live curves. */
  overlays: OverlayEntry[]
  /**
   * 'Dbv' shows each input's own level; 'Gain' shows left relative to the reference; 'Crosstalk'
   * shows the crosstalk trace(s) — victim relative to aggressor, one per direction measured — on
   * the Gain (dB) window, with no bandwidth markers (a crosstalk curve has no corners).
   */
  view: 'Dbv' | 'Gain' | 'Crosstalk'
  showLeft: boolean
  showRight: boolean
  showPhase: boolean
  showCoherence: boolean
  showOneDb: boolean
  showThreeDb: boolean
  thickLines: boolean
  showDataPoints: boolean
  /** The Gain (dB) view's own y window — independent of yTopDbv/yBottomDbv below so switching views never clobbers the other one's range. */
  yTopDb: number
  yBottomDb: number
  /** The FR (dBV) view's own y window, in `levelUnit`. */
  yTopDbv: number
  yBottomDbv: number
  /**
   * The FR view's level unit — dBV, or dB SPL from each input's microphone sensitivity (see
   * response/splTrace.ts). Ignored on the Gain and Crosstalk views, a gain being a ratio. Optional so
   * the impulse and crosstalk screens, which never show the FR view, need not say so.
   */
  levelUnit?: ResponseLevelUnit
  xFromHz: number
  xToHz: number
  /** What phase this run measured — decides which curve carries it and what it is called. See ResponsePhaseKind. */
  phaseKind: ResponsePhaseKindName
  /**
   * Which delay curve rides the delay axis, if any, and that axis' window in microseconds. Optional
   * so the crosstalk screen, which has no phase to derive a delay from, need not say so.
   */
  delayView?: ResponseDelayView
  delayTopUs?: number
  delayBottomUs?: number
  /** The button that starts this screen's measurement — RUN on the chirp, RUN SWEEP on the stepped sine. */
  runLabel?: string
  /**
   * Axis titles on screen, not only on the export. Every screen that mounts this chart asks for
   * them: five stacked quantities — dB, degrees, coherence, a delay in µs or ms, and a log
   * frequency — share one plot here, and the display panel beside it names what is *drawn* rather
   * than what each of the three right-hand axes measures. Left out and the dropdowns are the only
   * thing saying which axis is which; reported 2026-09-25. Still a prop rather than a constant, so
   * an embedding with no room for them can say so.
   */
  axisTitles?: boolean
  /**
   * The pinned cursor's frequency, or null when nothing is pinned — one of this chart's own plotted
   * columns, emitted by `cursorPin` below and owned by the parent, which is what makes it survive
   * the pointer leaving the plot. Drawn here as a vertical line and held in the readout above;
   * on the stepped-sine screen it also holds the two preview charts in the rail, which is what it
   * was asked for (Joost, 2026-10-11).
   *
   * Absent on the report's headless render, which has no cursor and draws no line.
   */
  pinnedX?: number | null
  /**
   * Put the chirp's removed bulk delay back on the phase (and so on the delay curves) — the display
   * panel's **Restore removed delay**, which the complex views have always had and the Bode plot
   * gained 2026-10-17.
   *
   * <p>The estimator de-rotates every record by an estimated latency before accumulating, and on a
   * minimum-phase DUT that latency <em>is</em> most of its phase: measured against the simulator's
   * 5th-order Butterworth, the passband reads 8–10° with it removed and the textbook 0 → −450°
   * through the corner with it back. Off by default, because excess phase is the right reading for
   * a DUT whose own delay is the thing being removed — a loudspeaker, a converter, anything behind
   * a buffer.</p>
   *
   * <p>Null latency on a stepped run: `arg(L/R)` comes from two channels of one capture, so the
   * record's arbitrary start offset is common-mode and there is nothing to restore.</p>
   */
  restoreDelay?: boolean
  latencySamples?: number | null
  sampleRateHz?: number | null
  /**
   * The target curve to read the response against (response/target.ts) — drawn over it, or the
   * magnitude curves drawn as the deviation from it on the target's own window. Display only, and
   * ignored on the crosstalk view, which has no shape a target could describe. Absent or None and
   * the chart is exactly as it was.
   */
  target?: ResponseTargetSettings | null
}>(), { annotationNumbers: true })

/**
 * A click on the plot: the nearest plotted column's frequency, or null to release.
 *
 * <p>Separate from the hover (which stays internal to this component, since the readout is drawn
 * here) because a pin is a choice that has to outlive the pointer: the whole point of it is that
 * reaching for a preview chart's expand button, or simply looking away, no longer takes the reading
 * with it.</p>
 */
/**
 * This chart's own drag-zoom, and what the Box gesture puts back when it is disarmed — one constant
 * so `cursor.drag` and `syncBoxDragMode` cannot disagree. See BoxDragResting.
 */
const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

/**
 * `cursorX` is the hover; `cursorPin` is a click — the sweep chart's own pair, for its reasons.
 *
 * <p>A hover is transient and is dropped the moment the pointer leaves the plot (uPlot clears
 * `cursor.idx` on mouseleave); a pin is a choice that has to outlive that, which is what reaching
 * for a preview's expand button does. The stepped screen's rail follows the hover when nothing is
 * pinned, exactly as the sweep screen's does (Joost, 2026-10-23): the chart used to keep its hover
 * to itself, so the two small previews sat on the last point measured until something was pinned.
 * Emitted on every screen this chart serves and read only by the stepped one, since it is the only
 * one with a per-point rail — a chirp has no points.</p>
 *
 * <p>The value is a <b>grid frequency, not a pixel</b>: `cursor.idx` is already snapped to the
 * nearest column in the data. With overlays on, that column may be one only an *overlay* was
 * measured at, which is why the consumer resolves it through `nearestSweepPoint` rather than
 * looking it up.</p>
 */
const emit = defineEmits<{
  cursorX: [freqHz: number | null]
  cursorPin: [freqHz: number | null]
  axisWindow: [window: ZoomWindow]
}>()

const { isDark } = useAppTheme()

const root = ref<HTMLDivElement | null>(null)
const plotBox = ref<HTMLDivElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const plot = shallowRef<uPlot | null>(null)

/**
 * Fitted to the view — see charts/useResultChartHeight.ts. The plot is sized from the box's own
 * height, so this is set as an inline style rather than baked into the uPlot options: the
 * ResizeObserver below then keeps reading one number, whether the change came from here or from
 * the window.
 */
const chartHeight = useResultChartHeight(root, plotBox, {
  // The header's chips can wrap onto a second line as history items are ticked, and a docked column
  // under a narrow plot appears and folds: neither resizes <main>, so the fit is told.
  layoutKey: () => `${headerChips.value.map((c) => c.key).join(',')}|${readoutMode.value}|${sidebarCollapsed.value}`,
})

// --- the cursor readout (2026-12-06 design) ----------------------------------------------------

const { mode: readoutMode, sidebarCollapsed } = useChartReadout()

const READOUT_OPTIONS: readonly SegmentedOption<ReadoutMode>[] = [
  { value: 'Floating', label: 'Floating', title: 'A card beside the cursor, over the chart: nothing moves.' },
  { value: 'Docked', label: 'Docked', title: 'A fixed column beside the chart, always there, filled or not.' },
]

/** Whether this chart's parent keeps a pin at all — a chart with no `pinnedX` binding offers no pin button. */
const canPin = computed(() => props.pinnedX !== undefined)

/**
 * Hue is the quantity, matching the sweep chart's convention: the gain curve is the one the
 * bandwidth markers refer to and gets the neutral colour, the two input curves take the same
 * blue/orange the rest of the app uses for left and right.
 */
const TRACE_ROLES = {
  Gain: 'resp.gain',
  Left: 'resp.left',
  Right: 'resp.right',
  // Coloured by the *aggressor*: blue when the left channel drives, orange when the right does —
  // the same L/R hues, read as "which channel was playing".
  CrosstalkLeftToRight: 'xtalk.lToR',
  CrosstalkRightToLeft: 'xtalk.rToL',
} as const

/**
 * The line styles (charts/lineStyles.ts): every colour and dash below is a role, resolved through
 * the measurement's own choice, then the bench's, then the built-in — which is the constant this
 * chart drew with before. The pairs are `[light, dark]`, the palette picking the half it is in.
 */
const { settings: lineStyleSettings, overrides: storedLineStyleOverrides } = useLineStyles()
const lineStyleOverridesNow = computed(() => props.lineStyleOverrides ?? storedLineStyleOverrides.value)
function rolePair(role: string): [string, string] {
  return lineStylePair(role, lineStyleSettings.value, lineStyleOverridesNow.value)
}
function roleDash(role: string): number[] | undefined {
  return resolveLineStyle(role, false, lineStyleSettings.value, lineStyleOverridesNow.value).dash
}
function tracePair(kind: ResponseTrace['kind']): [string, string] {
  return rolePair(TRACE_ROLES[kind])
}

/** What a curve is called in the legend and the readout. */
function traceLabel(kind: ResponseTrace['kind']): string {
  switch (kind) {
    case 'CrosstalkLeftToRight':
      return 'L→R'
    case 'CrosstalkRightToLeft':
      return 'R→L'
    default:
      return kind
  }
}

function isCrosstalkTrace(kind: ResponseTrace['kind']): boolean {
  return kind === 'CrosstalkLeftToRight' || kind === 'CrosstalkRightToLeft'
}

/** Pink: distinct from the violet phase, the green coherence, the blue/orange inputs and the amber/blue markers. */
/**
 * Teal: the target curve and the tolerance band. A reference, not a measurement — distinct from the
 * inputs' blue and orange, the phase's violet, the delay's pink and the corners' amber.
 */

/**
 * The pinned cursor's vertical — [light, dark] like every pair here, and deliberately the inverse of
 * the gridline it crosses (`#e5e5e5` light / `#404040` dark), so it is the highest-contrast line on
 * the plot in either theme.
 *
 * <p>Neutral rather than a colour, and the same pair the sweep chart uses: the pin is chrome, not a
 * reading. A colour would also have to dodge seven others on this chart — the two inputs, the gain,
 * phase, coherence, delay and the amber ±1 dB markers — and the one it picked would read as an
 * eighth curve.</p>
 */
const PINNED_CURSOR_COLOR = ['#404040', '#e5e5e5'] as const

// See charts/palette.ts for why the palette is an argument and not a module-level flag.
type Palette = ChartPalette
const makePalette = makeChartPalette

/** The screen's palette, following the app theme. */
const palette = computed(() => makePalette(isDark.value))

/** A target is in force on this view — see the `target` prop. */
const targetOn = computed(() => props.view !== 'Crosstalk' && targetActive(props.target))
/** The magnitude curves are drawn as their deviation from the target. */
const deviationOn = computed(() => targetOn.value && props.target!.mode === 'Deviation')
/** The target is drawn as a curve of its own, over the measured one. */
const targetOverlayOn = computed(() => targetOn.value && props.target!.mode === 'Overlay')

/**
 * A magnitude curve as this chart draws it: as measured, or as its deviation from the target. Every
 * magnitude path goes through this one function — the live curves and the stored ones — so the band,
 * the markers, the readout and the off-scale cue all follow the mode with no change of their own.
 */
function shown(trace: ResponseTrace): ResponseTrace {
  return deviationOn.value ? deviationTrace(trace, props.target!) : trace
}

/**
 * The live curves as measured. The phase is read off these and never off the deviation: a target
 * says nothing about the phase here (see response/target.ts), and the phase floor is relative to the
 * curve's own level, which a deviation would move.
 */
const rawGainTrace = computed(() => props.traces.find((t) => t.kind === 'Gain') ?? null)
const rawLeftTrace = computed(() => props.traces.find((t) => t.kind === 'Left') ?? null)
const rawRightTrace = computed(() => props.traces.find((t) => t.kind === 'Right') ?? null)

/** dB SPL is the FR view's alone: every other view draws a ratio, which has no sound pressure. */
const splOn = computed(() => props.view === 'Dbv' && props.levelUnit === 'dBSPL')

/**
 * An input's level curve in the FR view's unit, or null where it has none — under dB SPL an input
 * with no microphone sensitivity is not drawn (the chart card's legend says so). The live run
 * converts with the microphone in force, a stored one with the sensitivity it recorded.
 */
function inViewUnit(trace: ResponseTrace, sensitivityMvPerPa: () => number | null): ResponseTrace | null {
  return splOn.value ? traceInUnit(trace, 'dBSPL', sensitivityMvPerPa()) : trace
}

const gainTrace = computed(() => (rawGainTrace.value ? shown(rawGainTrace.value) : null))
const leftTrace = computed(() => {
  const t = rawLeftTrace.value ? inViewUnit(rawLeftTrace.value, () => liveSensitivityMvPerPa(0)) : null
  return t ? shown(t) : null
})
const rightTrace = computed(() => {
  const t = rawRightTrace.value ? inViewUnit(rawRightTrace.value, () => liveSensitivityMvPerPa(1)) : null
  return t ? shown(t) : null
})

/**
 * The curves currently on screen, in draw order. In gain view there is exactly one; in dBV view
 * there are the two inputs, subject to their checkboxes.
 */
const visibleTraces = computed<ResponseTrace[]>(() => {
  if (props.view === 'Crosstalk') return props.traces.filter((t) => isCrosstalkTrace(t.kind))
  if (props.view === 'Gain') return gainTrace.value ? [gainTrace.value] : []

  const shown: ResponseTrace[] = []
  if (props.showLeft && leftTrace.value) shown.push(leftTrace.value)
  if (props.showRight && rightTrace.value) shown.push(rightTrace.value)
  return shown
})

/**
 * One curve per checked-on stored measurement, of the same kind the live view is showing — a stored
 * gain curve belongs under the live gain curve, not under the dBV one. Dash pattern comes from the
 * shared overlay styling, so a run is identified the same way here as on the sweep screen.
 */
/**
 * Whether the live measurement occupies run 0 — see runDash. With nothing measured, the first
 * checked history item is promoted to the solid line instead of every curve on screen being dashed.
 */
const liveDrawn = computed(() => visibleTraces.value.length > 0)

const overlayCurves = computed(() => {
  // A stored crosstalk result may hold both directions; each is its own curve, coloured by its
  // kind and dashed by the overlay, so two stored runs of both directions are still four
  // distinguishable lines.
  if (props.view === 'Crosstalk') {
    return props.overlays.flatMap((overlay) =>
      (overlay.responseTraces ?? [])
        .filter((t) => isCrosstalkTrace(t.kind))
        .map((trace) => ({ id: overlay.id, name: `${overlay.detail.name} ${traceLabel(trace.kind)}`, trace })),
    )
  }
  return props.overlays
    .map((overlay) => {
      const wanted: ResponseTrace['kind'] = props.view === 'Gain' ? 'Gain' : props.showLeft ? 'Left' : 'Right'
      const stored = overlay.responseTraces?.find((t) => t.kind === wanted)
      const channel = stored ? inputChannelOf(stored.kind) : null
      const trace = stored
        ? inViewUnit(stored, () => (channel === null ? null : storedSensitivityMvPerPa(overlay.detail, channel)))
        : null
      // A stored curve is read against the same target as the live one, each normalised at its own
      // level: comparing two phono stages' RIAA accuracy is what ticking one on is for.
      return trace ? { id: overlay.id, name: overlay.detail.name, trace: shown(trace) } : null
    })
    .filter((entry): entry is { id: number; name: string; trace: ResponseTrace } => entry !== null)
})

/**
 * A history item's own colour for one quantity -- see measurements/responseOverlayColors.ts. Its
 * slot is its position among the drawn overlays, which is the order the History rail's swatches
 * use (both come from `visibleCurveOverlays`). The crosstalk view keeps `fallback`: there a colour
 * says which channel was driving.
 */
function historyColor(p: Palette, id: number, fallback: readonly string[]): string {
  if (props.view === 'Crosstalk') return p.color(fallback)
  return p.color(responseResultPair(props.overlays, id, lineStyleSettings.value, lineStyleOverridesNow.value))
}

/**
 * A stored curve's magnitude dash: none on the run-coloured views, where a colour tells the runs
 * apart, and the run's own on the crosstalk view, where the colour says which channel was driving.
 */
function historyDash(id: number): number[] | undefined {
  if (runColoured.value) return undefined
  return crosstalkRunDash(props.overlays, id, liveDrawn.value, lineStyleSettings.value, lineStyleOverridesNow.value) ?? undefined
}

/**
 * The dash an export legend entry is drawn with, by the readout key `buildReadoutSeries` gives it:
 * the dash its series is drawn with. Until 2026-12-20 it was a fixed list that dashed every stored
 * curve, while the chart drew them solid in their own colours.
 */
function exportLegendDash(key: string): number[] | undefined {
  if (key === 'phase') return roleDash('resp.phase')
  if (key === 'coherence') return roleDash('resp.coherence')
  if (key === 'delay') return roleDash('resp.delay')
  if (key === 'target') return roleDash('resp.target')
  const live = /^live-(.+)$/.exec(key)
  if (live) return roleDash(TRACE_ROLES[live[1] as ResponseTrace['kind']] ?? 'resp.gain')
  const stored = /^overlay-(phase-|delay-)?(\d+)-/.exec(key)
  if (!stored) return undefined
  const id = Number(stored[2])
  if (runColoured.value && stored[1] === 'phase-') return [...RESPONSE_HISTORY_PHASE_DASH]
  if (runColoured.value && stored[1] === 'delay-') return [...RESPONSE_HISTORY_DELAY_DASH]
  return historyDash(id)
}

/** Whether history items are drawn in run colours (everything but the crosstalk view). */
const runColoured = computed(() => props.view !== 'Crosstalk')

/**
 * The curve the bandwidth markers and the readout table describe — whichever one the view is about.
 * Null in the crosstalk view: nothing there has corners, and a primary would only draw arrows.
 */
const primaryTrace = computed<ResponseTrace | null>(() => {
  if (props.view === 'Crosstalk') return null
  if (props.view === 'Gain') return gainTrace.value
  return (props.showLeft ? leftTrace.value : null) ?? rightTrace.value ?? leftTrace.value
})

/**
 * Phase gets its own scale and its own axis on the right, in degrees — the classic Bode layout, and
 * the only way a phase reading can actually be read off the plot. It was previously squeezed onto
 * the dB window, which put a number next to it that meant nothing.
 *
 * <p>The window is <b>fixed</b> and the axis occupies the bottom half of the plot: the curve is
 * wrapped into ±180°, so there is nothing to set and nothing to fit. See `PHASE_SCALE_RANGE`, which
 * is where the geometry and the reasoning live.</p>
 */
/**
 * The y window actually in effect — the FR (dBV) pair or the Gain (dB) pair, whichever `view` is
 * showing. The two are independent so switching views never clobbers the other one's range.
 */
const activeYTop = computed(() =>
  deviationOn.value ? props.target!.topDb : props.view === 'Dbv' ? props.yTopDbv : props.yTopDb,
)
const activeYBottom = computed(() =>
  deviationOn.value ? props.target!.bottomDb : props.view === 'Dbv' ? props.yBottomDbv : props.yBottomDb,
)

/**
 * Whether any currently-visible magnitude trace, within the plotted frequency window, sits above
 * or below the dB/dBV window — the cue that there is real data off the top or bottom of the chart.
 * Scoped to the primary magnitude axis only, not phase/coherence.
 */
const outOfRange = computed(() => {
  let above = false
  let below = false
  for (const trace of visibleTraces.value) {
    for (let i = 0; i < trace.freqHz.length; i++) {
      const freqHz = trace.freqHz[i]
      if (freqHz < props.xFromHz || freqHz > props.xToHz) continue
      if (trace.magnitudeMaxDb[i] > activeYTop.value) above = true
      if (trace.magnitudeMinDb[i] < activeYBottom.value) below = true
      if (above && below) return { above, below }
    }
  }
  return { above, below }
})

/**
 * The curve the phase series is drawn from: <b>always the Gain trace</b>, on every phase kind and
 * in either Bode view.
 *
 * <p>Phase is a property of the measurement, not of whichever magnitude curve is on screen — which
 * is what this used to be, and it cost two reports. It was `primaryTrace`, i.e. what the *view* is
 * about, and for a stepped sine the Left trace's phase is a genuine array of zeros (only Gain is a
 * relationship between the two inputs), drawn as a solid 0° line and indistinguishable from a DUT
 * with no phase shift at all. Narrowing it to the first *visible* trace fixed that one and left the
 * rest: with the right input as the reference, `Left = L/chirp` carries the analyzer's own output
 * path (the DAC reconstruction filter) and its removed rotation is the record's arbitrary start
 * point in the periodic sweep, where `Gain = L/R` is the DUT alone with its real delay taken off.
 * So FR (dBV) and Gain (dB) drew two different phases of one capture and the curve changed as the
 * view was switched — reported 2026-10-23, and Joost's call is that the measurement has one phase.</p>
 *
 * <p>It also settles <b>Restore removed delay</b>, which is handed `latencySamples` — the *gain*
 * estimator's figure. Applied to a Left or Right curve it added back a delay that curve never had
 * removed; now the delay and the phase always come from the same estimate, as they already did on
 * the Nyquist/Nichols/s-plane views, which read `gainTrace` and could never hit it.</p>
 *
 * <p>Null where there is no Gain trace draws no phase at all, deliberately: every response result
 * has one (`ResponseCaptureSupport.BuildTraces` adds it unconditionally, falling back to the left
 * estimate when no reference was measured, and the `.ac` importer writes one too), so a missing one
 * means a kind this axis has nothing to say about — and falling back to a magnitude curve is the
 * very thing above.</p>
 */
const phaseTrace = computed<ResponseTrace | null>(() => rawGainTrace.value)

/**
 * Every trace that contributes a column to the shared x grid: the curves on screen, the one the
 * phase and the bandwidth markers are read from, and each checked-on history item's.
 */
const gridSources = computed<ResponseTrace[]>(() => {
  const sources = [...visibleTraces.value]
  for (const trace of [phaseTrace.value, primaryTrace.value]) {
    if (trace && !sources.includes(trace)) sources.push(trace)
  }
  for (const overlay of overlayCurves.value) sources.push(overlay.trace)
  return sources.filter((t) => t.freqHz.length > 0)
})

/**
 * The shared x grid: every frequency any curve on the chart has a sample at — see
 * `charts/chartGrid.ts`, which holds the merge and its tests, and the impedance chart, which had
 * this reported first.
 *
 * <p>uPlot's AlignedData gives every series one x array, so a curve is drawn only where that array
 * reaches and only as finely as it is spaced there. This used to be the <b>first live trace's grid,
 * verbatim</b>, which made an overlay two things it is not. It was <b>clipped</b> to the live run's
 * band — a stepped sine runs 20 Hz to 20 kHz, so a chirp overlay spanning 2 Hz to 90 kHz simply
 * stopped at both ends — and it was <b>subsampled</b> to the live run's resolution, so the same
 * ~1600-column stored curve was drawn as a smooth line through whichever twenty of its columns a
 * stepped sweep happened to land on. Neither announces itself: the overlay looks like a tidier
 * measurement than it is, which is the opposite of what it is on the chart for.</p>
 *
 * <p>Curves of one measurement share their column boundaries, so for a live run alone this is the
 * grid it always was. What it costs is that the live series are interpolated at an overlay's
 * columns like the overlays are at theirs — the segment uPlot would draw between two measured
 * points either way — so the Data points markers go through `markerColumns` to stay on columns that
 * were actually measured.</p>
 */
const gridHz = computed<Float64Array>(() => {
  const sources = gridSources.value
  if (sources.length === 0) return new Float64Array()
  return mergeGrids(
    sources[0].freqHz,
    sources.slice(1).map((t) => t.freqHz),
  )
})

/**
 * Which columns of the grid each trace was actually measured at, for its Data points markers. One
 * map rather than a filter per draw: uPlot calls `points.filter` on every redraw, and a continuous
 * run redraws several times a second.
 */
const markerColumns = computed(() => {
  const grid = gridHz.value
  const columns = new Map<ResponseTrace, number[]>()
  for (const trace of gridSources.value) {
    if (!columns.has(trace)) columns.set(trace, measuredColumns(grid, trace.freqHz))
  }
  return columns
})

/**
 * The phase series the chart draws: the trace's own phase, the removed delay back on it when the
 * display panel asks for that, and a gap wherever the response is into the noise. The rule lives in
 * `response/phaseCurve.ts` because the panel's Autofit has to size the axis to the very same curve
 * — and because nothing in a `.vue` is testable here.
 *
 * <p>One function for the live curve and for an overlay's, because the order of the three steps is
 * the whole of it: unwrap on the trace's <b>own</b> columns, interpolate onto the shared grid, and
 * only then wrap. Putting a column half way across a ±180° step is a phase the DUT never had, and
 * the gaps have to travel too — a column whose neighbours are below the floor interpolates to NaN,
 * which is drawn as a gap rather than as a zero. `restore` differs between the two: an overlay is
 * restored by its <i>own</i> removed delay, since the two measurements removed different amounts.
 * </p>
 */
function phaseOnGrid(
  trace: ResponseTrace | null,
  restore: PhaseDelayRestore,
  grid: Float64Array,
): (number | null)[] {
  if (!trace) return new Array<number | null>(grid.length).fill(null)

  const own = phaseSeriesUnwrapped(trace, props.phaseKind, restore, trace.freqHz.length)
  const values = own.map((v) => (v === null ? Number.NaN : v))
  return interpolateOnto(trace.freqHz, values, grid).map((v) =>
    v === null || !Number.isFinite(v) ? null : wrapPhaseDeg(v),
  )
}

/** The three props `delayDegPerHz` reads, as one object. */
function restoreOptions() {
  return { restoreDelay: props.restoreDelay, latencySamples: props.latencySamples, sampleRateHz: props.sampleRateHz }
}

/** What the phase curve is entitled to be called — a difference between two measured paths is not a DUT's phase response. */
const phaseLabel = computed(() => (props.phaseKind === 'ChannelDifference' ? 'Phase difference' : 'Phase'))

/**
 * The delay curve, drawn from the same trace as the phase: it is the phase's derivative (group) or
 * its ratio to frequency (phase delay), computed server-side at full resolution, so it belongs to
 * the measurement exactly the way the phase does. One curve at a time on one axis — group delay and
 * phase delay differ by orders of magnitude on a DUT with a high-pass corner and would each need a
 * window of their own.
 *
 * The window is held in microseconds and shown in µs or ms as its size calls for; the unit follows
 * the *window*, not the data, so the axis cannot flip units as a run settles.
 */
const delayView = computed<ResponseDelayView>(() => props.delayView ?? 'None')
const delayShown = computed(() => delayView.value !== 'None')
const delayUnit = computed(() => chooseDelayUnit(props.delayTopUs ?? 1000, props.delayBottomUs ?? -1000))
const delayRange = computed<[number, number]>(() => [
  usToUnit(props.delayBottomUs ?? -1000, delayUnit.value),
  usToUnit(props.delayTopUs ?? 1000, delayUnit.value),
])
const delayLabelText = computed(() => delayLabel(delayView.value, props.phaseKind === 'ChannelDifference'))

/**
 * The selected delay curve of a trace, on the shared grid, in the axis' unit; all-null (a gap, not
 * a zero line) when the trace never recorded one. Blanked column for column with the phase it is
 * the derivative of — where the phase is noise the delay is its slope, which is noise multiplied by
 * the bin spacing.
 *
 * <p>One function for the live curve and for an overlay's, as with the phase. The blanking used to
 * apply to the live curve only, so a stored run's delay was drawn confidently across the very
 * columns where its own phase was a gap; a delay is read off the phase either way.</p>
 */
function delayOnGrid(trace: ResponseTrace | null, grid: Float64Array): (number | null)[] {
  const values = delayValuesOf(trace, delayView.value)
  if (!trace || !values || values.length !== trace.freqHz.length)
    return new Array<number | null>(grid.length).fill(null)

  const floorDb = phaseFloorDb(trace, props.phaseKind)
  const scale = delayScale(delayUnit.value)
  const usable = Array.from(values, (v, i) =>
    Number.isFinite(v) && phaseColumnUsable(trace, i, floorDb) ? v : Number.NaN,
  )
  return interpolateOnto(trace.freqHz, usable, grid).map((v) =>
    v === null || !Number.isFinite(v) ? null : v * scale,
  )
}

/**
 * A stored result's own Gain trace — the overlay counterpart of `phaseTrace`, and it has to move
 * with it. Its phase and its delay both come from this one choice, since a delay is that phase's
 * own derivative, and a live phase read from one estimate drawn on the same axis as an overlay's
 * read from another is worse than either on its own.
 */
function overlayPhaseSource(overlayId: number): ResponseTrace | null {
  const traces = props.overlays.find((o) => o.id === overlayId)?.responseTraces ?? []
  return traces.find((t) => t.kind === 'Gain') ?? null
}

/**
 * A stored result's phase curve, from whichever of its traces carries one under this run's phase
 * kind — the same choice its delay curve makes, since a delay is that phase's own derivative.
 *
 * <p>It is drawn for the same reason the magnitude and the delay are: a stored run carries a phase
 * column and comparing it against the live one, or against another stored run, is what the overlay
 * list is for. Until 2026-10-19 the chart drew the phase of the <i>live</i> traces only, so an
 * imported <c>.ac</c> sweep — which is a history item the moment it arrives, with nothing live
 * beside it — showed a magnitude, a phase axis and no phase curve at all.</p>
 *
 * <p>Interpolated <b>before</b> it is wrapped: putting a column half way across a ±180° step is a
 * phase the DUT never had. The gaps travel too — a column whose neighbours are below the floor
 * interpolates to NaN, which is drawn as a gap rather than as a zero.</p>
 */
function overlayPhaseSeries(overlayId: number, grid: Float64Array): (number | null)[] {
  const overlay = props.overlays.find((o) => o.id === overlayId)
  const source = overlayPhaseSource(overlayId)
  if (!overlay || !source) return new Array<number | null>(grid.length).fill(null)

  // Restored by the overlay's own removed delay, never by the live run's: the two measurements
  // removed different amounts, and the checkbox means "put back what was taken off this curve".
  return phaseOnGrid(
    source,
    {
      restoreDelay: props.restoreDelay,
      latencySamples: responseLatencySamplesFromParams(overlay.detail.paramsJson),
      sampleRateHz: overlay.detail.sampleRateHz,
    },
    grid,
  )
}

/**
 * Draws the band between each column's min and its max as a filled region. Both bounds must be
 * drawn: the line alone is the max over the bins in that column, so a rippled response would be
 * redrawn riding along the top of its own ripple rather than through the middle of it.
 */
function minMaxBandPlugin(p: Palette): uPlot.Plugin {
  return {
    hooks: {
      drawAxes: [
        (u) => {
          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          // One filled region between the two outlines, per unbroken run of columns — never a stroke
          // per column. Strokes read as a band only while the columns are denser than the pixels;
          // zoomed in they came apart into a comb of vertical lines (Joost, 2026-12-14), the same
          // fault the oscilloscope's band had (docs/rules/oscilloscope-display.md).
          for (const trace of visibleTraces.value) {
            const path = new Path2D()
            const n = trace.freqHz.length
            let i = 0
            while (i < n) {
              const ok = (k: number) =>
                trace.freqHz[k] > 0 && Number.isFinite(trace.magnitudeMinDb[k]) && Number.isFinite(trace.magnitudeMaxDb[k])
              if (!ok(i)) {
                i++
                continue
              }
              let end = i
              while (end + 1 < n && ok(end + 1)) end++
              for (let k = i; k <= end; k++) {
                const x = u.valToPos(trace.freqHz[k], 'x', true)
                const y = u.valToPos(trace.magnitudeMaxDb[k], 'y', true)
                if (k === i) path.moveTo(x, y)
                else path.lineTo(x, y)
              }
              for (let k = end; k >= i; k--) path.lineTo(u.valToPos(trace.freqHz[k], 'x', true), u.valToPos(trace.magnitudeMinDb[k], 'y', true))
              path.closePath()
              i = end + 1
            }

            ctx.fillStyle = p.color(tracePair(trace.kind))
            ctx.globalAlpha = 0.25
            ctx.fill(path)
            ctx.globalAlpha = 1
          }

          ctx.restore()
        },
      ],
    },
  }
}

/**
 * The bandwidth markers: a dashed vertical at each corner, a double-headed arrow between them, and
 * a centred label — the previous app's `DrawBandwithLines`, which is what makes a bandwidth
 * readable off the plot rather than only out of the table.
 *
 * A clamped end is drawn at the edge of the measured band and labelled with a "&gt;", because the
 * curve never reached the threshold there: it is where the search stopped, not a corner.
 */
function bandwidthPlugin(p: Palette): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u) => {
          const trace = primaryTrace.value
          // The corners describe the measured curve, not its deviation from a target: drawn over a
          // deviation they would sit at heights that mean nothing.
          if (!trace || deviationOn.value) return

          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          const readings: { label: string; reading: ResponseTrace['oneDb']; palette: readonly string[]; row: number }[] = []
          // The labels are the Measurements panel's own, not "B1"/"B3": the reader has that panel
          // beside the chart, and two names for one reading is one too many. "±" on the 1 dB row
          // because that search is symmetric and the 3 dB one is not — see the bandwidth rules.
          if (props.showOneDb) readings.push({ label: '±1 dB', reading: trace.oneDb, palette: BANDWIDTH_COLORS.oneDb, row: 0 })
          if (props.showThreeDb) readings.push({ label: '−3 dB', reading: trace.threeDb, palette: BANDWIDTH_COLORS.threeDb, row: 1 })

          // Only the corners and the arrow are drawn. The reference level and the thresholds the
          // corners were found against used to be drawn as horizontals too (a grey `ref` line and a
          // dotted line per threshold), and were removed: on a trace with several readings and a
          // phase curve they read as more curves, and the Measurements panel already quotes the
          // reference level in numbers.
          for (const { label, reading, palette, row } of readings) {
            const stroke = p.color(palette)
            const xLow = u.valToPos(Math.max(reading.lowerHz, u.scales.x.min ?? 1), 'x', true)
            const xHigh = u.valToPos(Math.min(reading.upperHz, u.scales.x.max ?? reading.upperHz), 'x', true)

            // Rows are spaced from the top so the two arrows never overlap each other.
            const y = u.bbox.top + u.bbox.height * (0.18 + row * 0.14)

            ctx.strokeStyle = stroke
            ctx.fillStyle = stroke
            ctx.lineWidth = 1

            ctx.setLineDash([4, 3])
            for (const x of [xLow, xHigh]) {
              ctx.beginPath()
              ctx.moveTo(x, y)
              ctx.lineTo(x, u.bbox.top + u.bbox.height)
              ctx.stroke()
            }

            // Dashed, like the drops it joins: the span is a *reading off* the curve, and a solid
            // rule across the plot reads as one more trace (Joost, 2026-10-12). The dash is left
            // set from the drops above.
            ctx.beginPath()
            ctx.moveTo(xLow, y)
            ctx.lineTo(xHigh, y)
            ctx.stroke()
            ctx.setLineDash([])

            const head = 5
            for (const [x, dir] of [
              [xLow, 1],
              [xHigh, -1],
            ] as const) {
              ctx.beginPath()
              ctx.moveTo(x, y)
              ctx.lineTo(x + dir * head, y - head * 0.7)
              ctx.lineTo(x + dir * head, y + head * 0.7)
              ctx.closePath()
              ctx.fill()
            }

            const text = `${label} · ${formatHz(reading.bandwidthHz)}${
              reading.lowerClamped || reading.upperClamped ? ' (partial)' : ''
            }`
            ctx.font = '11px ui-sans-serif, system-ui, sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'

            // A rounded chip on the line rather than a square patch — the same 6 px corner every
            // badge in the app carries, so the reading reads as a label and not as a hole in the
            // plot. `roundRect` is Chromium 99+; the app ships a WebView of its own, and the
            // fallback is there for a browser old enough not to have it rather than as a real case.
            const midX = (xLow + xHigh) / 2
            const width = ctx.measureText(text).width + 14
            const box = [midX - width / 2, y - 9, width, 18] as const
            ctx.beginPath()
            if (typeof ctx.roundRect === 'function') ctx.roundRect(box[0], box[1], box[2], box[3], 6)
            else ctx.rect(box[0], box[1], box[2], box[3])
            ctx.fillStyle = p.labelBackground
            ctx.fill()
            ctx.stroke()
            ctx.fillStyle = stroke
            ctx.fillText(text, midX, y)
          }

          ctx.restore()
        },
      ],
    },
  }
}

/**
 * The deviation view's furniture: the 0 dB line the curve should sit on and the ± tolerance lines,
 * drawn across the band the verdict is judged over and nowhere else, so the picture and the Pass /
 * Fail beside it are about the same frequencies.
 */
function tolerancePlugin(p: Palette): uPlot.Plugin {
  return {
    hooks: {
      drawAxes: [
        (u) => {
          if (!deviationOn.value) return
          const t = props.target!
          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          const lo = Math.min(t.tolFromHz, t.tolToHz)
          const hi = Math.max(t.tolFromHz, t.tolToHz)
          const x0 = u.valToPos(lo, 'x', true)
          const x1 = u.valToPos(hi, 'x', true)
          const tol = Math.abs(t.tolDb)

          // The band itself, faintly, so "inside" reads at a glance.
          const yTop = u.valToPos(tol, 'y', true)
          const yBottom = u.valToPos(-tol, 'y', true)
          ctx.fillStyle = p.color(rolePair('resp.target'))
          ctx.globalAlpha = 0.08
          ctx.fillRect(x0, yTop, x1 - x0, yBottom - yTop)
          ctx.globalAlpha = 1

          ctx.strokeStyle = p.color(rolePair('resp.target'))
          ctx.lineWidth = 1
          ctx.setLineDash([6, 4])
          for (const y of [yTop, yBottom]) {
            ctx.beginPath()
            ctx.moveTo(x0, y)
            ctx.lineTo(x1, y)
            ctx.stroke()
          }
          ctx.setLineDash([])
          ctx.strokeStyle = p.axis
          ctx.globalAlpha = 0.6
          const y0 = u.valToPos(0, 'y', true)
          ctx.beginPath()
          ctx.moveTo(u.bbox.left, y0)
          ctx.lineTo(u.bbox.left + u.bbox.width, y0)
          ctx.stroke()
          ctx.globalAlpha = 1
          ctx.restore()
        },
      ],
    },
  }
}

/** The curve the Overlay mode puts the target on — the one the view is about. */
const targetAnchor = computed<ResponseTrace | null>(() => (targetOverlayOn.value ? primaryTrace.value : null))

function buildData(): uPlot.AlignedData {
  const x = gridHz.value
  if (x.length === 0) return [[], []]

  const series: (Float64Array | (number | null)[])[] = []

  // Through the resampler the overlays use, because `x` now carries their columns too. At a measured
  // frequency this returns that column exactly (the interpolation lands on t = 0), between two of
  // them it interpolates — which is the segment uPlot would draw anyway — and outside the measured
  // band, null, so a 24 kHz run is not drawn as a flat line across a 96 kHz one.
  for (const trace of visibleTraces.value) series.push(resampleOnto(trace, x))

  // Both go out in their own units now that each has its own scale — degrees and 0..1 — so the
  // cursor and the axis agree with each other.
  if (props.showPhase) series.push(phaseOnGrid(phaseTrace.value, restoreOptions(), x))

  if (props.showCoherence) {
    const source = primaryTrace.value
    series.push(
      source
        ? interpolateOnto(source.freqHz, source.coherence, x)
        : new Array<number | null>(x.length).fill(null),
    )
  }

  if (delayShown.value) series.push(delayOnGrid(phaseTrace.value, x))

  // Overlays last, so they draw behind nothing and their series indices are stable against the
  // optional phase/coherence/delay traces above. An overlay's delay curve follows its magnitude,
  // so the two lists stay in the same order buildSeries and buildReadoutSeries walk them.
  for (const overlay of overlayCurves.value) series.push(resampleOnto(overlay.trace, x))
  if (props.showPhase) {
    for (const overlay of overlayCurves.value) series.push(overlayPhaseSeries(overlay.id, x))
  }
  if (delayShown.value) {
    for (const overlay of overlayCurves.value) series.push(delayOnGrid(overlayPhaseSource(overlay.id), x))
  }

  // Last of all, so every index above is untouched by it: the target in the Overlay mode, met with
  // the measured curve at the normalisation frequency. Null outside the anchor's band, like a curve.
  if (targetOverlayOn.value) {
    const anchor = targetAnchor.value
    const lo = anchor?.freqHz[0] ?? Infinity
    const hi = anchor?.freqHz[anchor.freqHz.length - 1] ?? -Infinity
    const curve = anchor ? targetCurveOnto(anchor, props.target!, x) : new Array<number | null>(x.length).fill(null)
    series.push(curve.map((v, i) => (x[i] < lo || x[i] > hi ? null : v)))
  }

  return [x, ...series] as uPlot.AlignedData
}

/** Linear interpolation in log frequency of an arbitrary array onto the live grid; null outside the source's band. */
function interpolateOnto(sourceHz: number[], values: number[], grid: Float64Array): (number | null)[] {
  const out: (number | null)[] = new Array(grid.length)
  let j = 0

  for (let i = 0; i < grid.length; i++) {
    const f = grid[i]
    if (sourceHz.length < 2 || f < sourceHz[0] || f > sourceHz[sourceHz.length - 1]) {
      out[i] = null
      continue
    }

    while (j < sourceHz.length - 2 && sourceHz[j + 1] < f) j++

    const f0 = sourceHz[j]
    const f1 = sourceHz[j + 1]
    const t = f1 > f0 ? (Math.log10(f) - Math.log10(f0)) / (Math.log10(f1) - Math.log10(f0)) : 0
    out[i] = values[j] + t * (values[j + 1] - values[j])
  }

  return out
}

/**
 * A stored curve on the live curve's frequency grid. The two are decimated independently — a
 * different span or resolution puts the columns in different places — so the stored one is linearly
 * interpolated in log frequency rather than assumed to line up. Outside its own measured band it
 * yields null, which uPlot renders as a gap: a stored 24 kHz measurement must not be drawn as a flat
 * line across a 96 kHz one.
 */
function resampleOnto(trace: ResponseTrace, grid: Float64Array): (number | null)[] {
  const out: (number | null)[] = new Array(grid.length)
  const source = trace.freqHz
  let j = 0

  for (let i = 0; i < grid.length; i++) {
    const f = grid[i]
    if (source.length === 0 || f < source[0] || f > source[source.length - 1]) {
      out[i] = null
      continue
    }

    while (j < source.length - 2 && source[j + 1] < f) j++

    const f0 = source[j]
    const f1 = source[j + 1]
    const t = f1 > f0 ? (Math.log10(f) - Math.log10(f0)) / (Math.log10(f1) - Math.log10(f0)) : 0
    out[i] = trace.magnitudeMaxDb[j] + t * (trace.magnitudeMaxDb[j + 1] - trace.magnitudeMaxDb[j])
  }

  return out
}

/**
 * A curve's Data points markers: shown at the columns that curve was measured at and nowhere else.
 *
 * <p>The grid carries every other curve's columns too (see `gridHz`), where this one is an
 * interpolation between two of its own samples rather than a sample — and a marker there would
 * claim a measurement that was never taken, which is the whole thing this option is asked for. A
 * function rather than the array uPlot also accepts, because a stepped sweep's grid grows between
 * rebuilds and a baked array would go stale.</p>
 *
 * <p><b>The filter has to answer `show`, or `show: false` does nothing.</b> uPlot draws points
 * when `show || idxs` (uPlot.esm.js, drawSeries), so a filter that returns its index list
 * unconditionally forces the markers on — and the Data points checkbox on this chart had no
 * effect at all, in either Bode view, on the live curve or an overlay. It only surfaced once the
 * merged grid gave this chart a filter; before that `show` was the only thing deciding it. uPlot
 * passes the resolved `show` as the third argument for exactly this, which is why it is read here
 * rather than `props.showDataPoints` again.</p>
 */
function markerPoints(trace: ResponseTrace): uPlot.Series.Points {
  return {
    show: props.showDataPoints,
    size: 3,
    filter: (_u, _seriesIdx, show) => (show ? markerColumns.value.get(trace) ?? null : null),
  }
}

function buildSeries(p: Palette): uPlot.Series[] {
  const width = props.thickLines ? 2 : 1

  const series: uPlot.Series[] = [{}]

  for (const trace of visibleTraces.value) {
    series.push({
      label: traceLabel(trace.kind),
      stroke: p.color(tracePair(trace.kind)),
      width,
      dash: roleDash(TRACE_ROLES[trace.kind]),
      points: markerPoints(trace),
    })
  }

  if (props.showPhase) {
    series.push({
      label: phaseLabel.value,
      scale: 'phase',
      stroke: p.color(rolePair('resp.phase')),
      width,
      dash: roleDash('resp.phase'),
      points: { show: false },
    })
  }

  if (props.showCoherence) {
    series.push({
      label: 'Coherence',
      scale: 'coh',
      stroke: p.color(rolePair('resp.coherence')),
      width,
      dash: roleDash('resp.coherence'),
      points: { show: false },
    })
  }

  if (delayShown.value) {
    series.push({
      label: delayLabelText.value,
      scale: 'delay',
      stroke: p.color(rolePair('resp.delay')),
      width,
      dash: roleDash('resp.delay'),
      points: { show: false },
    })
  }

  for (const overlay of overlayCurves.value) {
    series.push({
      label: overlay.name,
      // In the crosstalk view a stored curve keeps its direction's colour, so an overlay's L→R
      // reads as an L→R; elsewhere each history item has a colour of its own (historyColor).
      stroke: historyColor(p, overlay.id, tracePair(overlay.trace.kind)),
      // Scaled from the live trace's width, so Thick lines still reaches every curve, but a little
      // thinner: the dark full-width line is "now" and every coloured one a stored run.
      width: runColoured.value ? Math.max(1, width * RESPONSE_HISTORY_WIDTH) : width,
      dash: historyDash(overlay.id),
      points: markerPoints(overlay.trace),
      alpha: runColoured.value ? 1 : liveDrawn.value ? 0.7 : 1,
    })
  }

  if (props.showPhase) {
    for (const overlay of overlayCurves.value) {
      series.push({
        label: `${overlay.name} ${phaseLabel.value.toLowerCase()}`,
        scale: 'phase',
        // The run's own colour, dashed: matched to its magnitude by hue, and told from a
        // magnitude curve by the dash. Markers off, as on the live phase curve.
        stroke: historyColor(p, overlay.id, rolePair('resp.phase')),
        width: runColoured.value ? Math.max(1, width * RESPONSE_HISTORY_WIDTH) : width,
        dash: runColoured.value
          ? [...RESPONSE_HISTORY_PHASE_DASH]
          : historyDash(overlay.id),
        points: { show: false },
        alpha: runColoured.value ? 1 : liveDrawn.value ? 0.7 : 1,
      })
    }
  }

  if (delayShown.value) {
    for (const overlay of overlayCurves.value) {
      series.push({
        label: `${overlay.name} ${delayLabelText.value.toLowerCase()}`,
        scale: 'delay',
        // The run's own colour with a denser dash than the live delay's, so it reads as this run's
        // delay rather than its phase. Markers stay off, as on the live delay curve.
        stroke: historyColor(p, overlay.id, rolePair('resp.delay')),
        width: runColoured.value ? Math.max(1, width * RESPONSE_HISTORY_WIDTH) : width,
        dash: runColoured.value
          ? [...RESPONSE_HISTORY_DELAY_DASH]
          : historyDash(overlay.id),
        points: { show: false },
        alpha: runColoured.value ? 1 : liveDrawn.value ? 0.7 : 1,
      })
    }
  }

  if (targetOverlayOn.value) {
    series.push({
      label: targetLabel(props.target!),
      stroke: p.color(rolePair('resp.target')),
      width,
      dash: roleDash('resp.target'),
      points: { show: false },
    })
  }

  return series
}

/**
 * One value of the cursor readout: a curve's level, phase, delay or coherence at the column under
 * the pointer.
 *
 * Built from the same three lists buildSeries walks, in the same order, because the readout indexes
 * uPlot's own data arrays — entry i is `u.data[i + 1]`. Nothing here can drift from the plot: every
 * input to this list is part of the rebuild signature below, so a change to it replaces the plot
 * whose data the readout is about to index.
 *
 * <p>Each value also names the <b>row</b> it belongs in, because the 2026-12-06 design reads one row
 * per curve with its level and phase side by side — where the old readout was one flat line of
 * every series, which wrapped as overlays were ticked and moved the chart down with it.</p>
 */
type ReadoutColumnKey = 'mag' | 'phase' | 'delay' | 'coh'

interface ReadoutSeries {
  key: string
  row: string
  rowName: string
  rowTitle: string
  rowColor: string
  column: ReadoutColumnKey
  /** The series' own name and colour, for the export legend, which lists every series. */
  label: string
  color: string
  digits: number
}

/** What a live curve's row is called: the measurement on the Gain view, the input on the level view. */
function liveRowName(kind: ResponseTrace['kind']): string {
  return kind === 'Gain' ? 'Measured' : traceLabel(kind)
}

/**
 * The start every history item's name shares — "Traces: TSSE2026 KISS V15 · V(out)" in the header,
 * and "tap=6", "tap=5" on the chips and rows. Over the history items only: the live run is called
 * "Measured" and shares nothing with them.
 */
const namePrefix = computed(() => commonNamePrefix(overlayCurves.value.map((o) => o.name)))

function buildReadoutSeries(p: Palette): ReadoutSeries[] {
  const entries: ReadoutSeries[] = []
  type Row = { row: string; rowName: string; rowTitle: string; rowColor: string }

  const liveRows: Row[] = visibleTraces.value.map((trace) => ({
    row: `live-${trace.kind}`,
    rowName: liveRowName(trace.kind),
    rowTitle: liveRowName(trace.kind),
    rowColor: p.color(tracePair(trace.kind)),
  }))
  visibleTraces.value.forEach((trace, i) => {
    entries.push({ ...liveRows[i], key: `live-${trace.kind}`, column: 'mag', label: traceLabel(trace.kind), color: liveRows[i].rowColor, digits: 2 })
  })

  // The measurement's phase, coherence and delay are the measurement's, not a channel's (see
  // phaseTrace), so they go on its first row rather than one of their own.
  const measurementRow: Row = liveRows[0] ?? { row: 'live', rowName: 'Measured', rowTitle: 'Measured', rowColor: p.color(rolePair('resp.phase')) }
  if (props.showPhase) {
    entries.push({ ...measurementRow, key: 'phase', column: 'phase', label: phaseLabel.value, color: p.color(rolePair('resp.phase')), digits: 1 })
  }
  if (props.showCoherence) {
    entries.push({ ...measurementRow, key: 'coherence', column: 'coh', label: 'Coherence', color: p.color(rolePair('resp.coherence')), digits: 3 })
  }
  const delayDigits = delayUnit.value === 'ms' ? 3 : 1
  if (delayShown.value) {
    entries.push({ ...measurementRow, key: 'delay', column: 'delay', label: delayLabelText.value, color: p.color(rolePair('resp.delay')), digits: delayDigits })
  }

  const prefix = namePrefix.value
  const overlayRow = (overlay: { id: number; name: string; trace: ResponseTrace }): Row => ({
    row: `overlay-${overlay.id}-${overlay.trace.kind}`,
    rowName: stripNamePrefix(overlay.name, prefix),
    rowTitle: overlay.name,
    rowColor: historyColor(p, overlay.id, tracePair(overlay.trace.kind)),
  })

  for (const overlay of overlayCurves.value) {
    const row = overlayRow(overlay)
    entries.push({ ...row, key: `overlay-${overlay.id}-${overlay.trace.kind}`, column: 'mag', label: overlay.name, color: row.rowColor, digits: 2 })
  }

  if (props.showPhase) {
    for (const overlay of overlayCurves.value) {
      entries.push({
        ...overlayRow(overlay),
        key: `overlay-phase-${overlay.id}-${overlay.trace.kind}`,
        column: 'phase',
        label: `${overlay.name} ${phaseLabel.value.toLowerCase()}`,
        color: historyColor(p, overlay.id, rolePair('resp.phase')),
        digits: 1,
      })
    }
  }

  if (delayShown.value) {
    for (const overlay of overlayCurves.value) {
      entries.push({
        ...overlayRow(overlay),
        key: `overlay-delay-${overlay.id}-${overlay.trace.kind}`,
        column: 'delay',
        label: `${overlay.name} ${delayLabelText.value.toLowerCase()}`,
        color: historyColor(p, overlay.id, rolePair('resp.delay')),
        digits: delayDigits,
      })
    }
  }

  // The target's own row, last as its series is.
  if (targetOverlayOn.value) {
    const color = p.color(rolePair('resp.target'))
    const name = 'Target'
    entries.push({ row: 'target', rowName: name, rowTitle: targetLabel(props.target!), rowColor: color, key: 'target', column: 'mag', label: targetLabel(props.target!), color, digits: 2 })
  }

  return entries
}

const readoutSeries = computed<ReadoutSeries[]>(() => buildReadoutSeries(palette.value))

/** The plot area inside the plot box, in CSS pixels — where the card may go and where the badge sits. */
type PlotArea = { left: number; top: number; width: number; height: number }

type CursorReadoutState = {
  freqHz: number
  /** The cursor line's x inside the plot box. */
  anchorX: number
  area: PlotArea
  values: (number | null)[]
}

const cursorReadout = ref<CursorReadoutState | null>(null)

/** uPlot's plot area (`over`) relative to the plot box the card and badge are positioned in. */
function plotArea(u: uPlot): PlotArea | null {
  const box = plotBox.value
  if (!box) return null
  const b = box.getBoundingClientRect()
  const o = u.over.getBoundingClientRect()
  return { left: o.left - b.left, top: o.top - b.top, width: o.width, height: o.height }
}

/**
 * Every curve's value at one plotted column. Null for an index that is not on the plot — which is
 * what uPlot hands over once the pointer leaves it.
 */
function readoutAt(u: uPlot, idx: number): CursorReadoutState | null {
  const xs = u.data[0]
  if (idx < 0 || xs == null || xs[idx] == null) return null
  const area = plotArea(u)
  if (!area) return null

  const freqHz = xs[idx] as number
  return {
    freqHz,
    anchorX: area.left + u.valToPos(freqHz, 'x'),
    area,
    values: readoutSeries.value.map((_series, i) => {
      const value = u.data[i + 1]?.[idx]
      return value == null || !Number.isFinite(value as number) ? null : (value as number)
    }),
  }
}

/**
 * The plotted column nearest a frequency, or -1 when there is nothing plotted.
 *
 * <p>A scan rather than a binary search: the x array is ascending, but this runs once per pin and
 * once per pass, not per pointer move, and a scan cannot be wrong about a grid that is ever not
 * monotone (an overlay measured on another grid is merged into this one, and the merge is what
 * guarantees the order — not this).</p>
 */
function nearestColumn(u: uPlot, freqHz: number): number {
  const xs = u.data[0]
  if (xs == null || xs.length === 0) return -1

  let best = -1
  let bestDistance = Infinity
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]
    if (x == null) continue
    const distance = Math.abs((x as number) - freqHz)
    if (distance < bestDistance) {
      bestDistance = distance
      best = i
    }
  }
  return best
}

/**
 * Puts the readout back on the pinned column — after a pin is made or moved, and after every pass
 * of a continuous run, whose new numbers the frozen row would otherwise not show.
 */
function refreshPinnedReadout() {
  const u = plot.value
  if (!u) return
  cursorReadout.value = props.pinnedX == null ? null : readoutAt(u, nearestColumn(u, props.pinnedX))
}

// --- what the readout shows ------------------------------------------------------------------------

const COLUMN_ORDER: ReadoutColumnKey[] = ['mag', 'phase', 'delay', 'coh']

/** The readout's columns: only those some curve on the chart has a value in. */
const readoutColumns = computed<ReadoutColumn[]>(() => {
  const present = new Set(readoutSeries.value.map((s) => s.column))
  const labels: Record<ReadoutColumnKey, ReadoutColumn> = {
    mag: deviationOn.value
      ? { key: 'mag', label: 'dev', title: 'Deviation from the target, dB' }
      : {
          key: 'mag',
          label: splOn.value ? 'dB SPL' : props.view === 'Dbv' ? 'dBV' : 'dB',
          title: splOn.value ? 'Sound pressure' : props.view === 'Dbv' ? 'Input level' : 'Gain',
        },
    phase: { key: 'phase', label: 'phase', title: phaseLabel.value },
    delay: { key: 'delay', label: delayUnit.value, title: delayLabelText.value },
    coh: { key: 'coh', label: 'coh', title: 'Coherence' },
  }
  return COLUMN_ORDER.filter((c) => present.has(c)).map((c) => labels[c])
})

function formatCell(column: ReadoutColumnKey, value: number | null, digits: number): string {
  if (value == null) return '—'
  if (column === 'phase') return signedReading(value, digits, '°')
  return signedReading(value, digits)
}

/** One row per curve, its values in the columns above. */
const readoutRows = computed<ReadoutRow[]>(() => {
  const r = cursorReadout.value
  if (!r) return []
  const columns = readoutColumns.value.map((c) => c.key as ReadoutColumnKey)
  const rows = new Map<string, ReadoutRow>()

  readoutSeries.value.forEach((series, i) => {
    let row = rows.get(series.row)
    if (!row) {
      row = {
        key: series.row,
        name: series.rowName,
        title: series.rowTitle,
        color: series.rowColor,
        cells: columns.map(() => ({ text: '', tone: 'muted' as const })),
      }
      rows.set(series.row, row)
    }
    const at = columns.indexOf(series.column)
    if (at >= 0) {
      row.cells[at] = {
        text: formatCell(series.column, r.values[i] ?? null, series.digits),
        tone: series.column === 'phase' ? 'phase' : series.column === 'mag' ? 'value' : undefined,
      }
    }
  })

  return [...rows.values()]
})

/** The header's chips: one per magnitude curve on the chart, the shared start of the names taken off. */
const headerChips = computed(() => {
  const p = palette.value
  const live = visibleTraces.value.map((trace) => ({
    key: `live-${trace.kind}`,
    name: liveRowName(trace.kind),
    title: liveRowName(trace.kind),
    color: p.color(tracePair(trace.kind)),
  }))
  const stored = overlayCurves.value.map((overlay) => ({
    key: `overlay-${overlay.id}-${overlay.trace.kind}`,
    name: stripNamePrefix(overlay.name, namePrefix.value),
    title: overlay.name,
    color: historyColor(p, overlay.id, tracePair(overlay.trace.kind)),
  }))
  return [...live, ...stored]
})

const readoutFreqLabel = computed(() => (cursorReadout.value ? formatHz(cursorReadout.value.freqHz) : null))

/** The floating card's place: beside the cursor line near the plot's top, flipped left near the right edge. */
const cardStyle = computed(() => {
  const r = cursorReadout.value
  if (!r) return null
  const placement = floatingCardPlacement({
    anchorX: r.anchorX,
    anchorY: r.area.top + 12,
    cardWidth: 270,
    cardHeight: 0,
    boxLeft: r.area.left + 4,
    boxRight: r.area.left + r.area.width - 4,
    boxTop: r.area.top + 12,
    boxBottom: r.area.top + r.area.height,
  })
  return { left: `${placement.left}px`, top: `${placement.top}px` }
})

/** The frequency badge on the x axis, under the cursor line. */
const badgeStyle = computed(() => {
  const r = cursorReadout.value
  if (!r) return null
  return { left: `${r.anchorX}px`, top: `${r.area.top + r.area.height + 4}px` }
})

/** The card's pin button and the docked column's chip: pin here, or let go of the pin there is. */
function toggleReadoutPin() {
  if (props.pinnedX != null) {
    emit('cursorPin', null)
    return
  }
  const r = cursorReadout.value
  if (r) emit('cursorPin', r.freqHz)
}

/**
 * Whether the user has dragged a zoom. Drives the Reset zoom button, which is the only visible cue
 * that the axes are no longer the ones the panel's From/To and dB boxes name.
 *
 * <p><b>Recorded when the gesture happens</b>, rather than inferred by comparing the live scales
 * against the panel's window the way the shared `useZoomBounds` helper does. That comparison cannot
 * work on this chart, because its x axis was never at the panel's window to begin with — see the
 * range callbacks in `buildOptions`. It read "zoomed" from the first frame instead, which is what
 * put a Reset zoom button on an untouched chart.</p>
 *
 * <p>The x range callback consults it, so it has to be settled <i>before</i> the scale it guards is
 * computed. uPlot obliges: `mouseUp` fires `setSelect` before it calls `setScale` for the drag.</p>
 */
const zoomed = ref(false)

/** The windows each drag left behind, for the Back button — see charts/zoomHistory.ts. */
const zoomHistory = useZoomHistory()

/**
 * Back to the window the display panel asks for — the Reset zoom button, and a double-click.
 *
 * <p>Clearing the flag first is not tidying: the range callback reads it, so a `setScale` made while
 * it was still true would be handed straight back out again.</p>
 */
/**
 * One step out of the zoom: back to the window before the last drag, or — at the bottom of the
 * history, which is the window the panel asks for — the same thing Reset zoom does.
 *
 * <p>The flag is cleared before the scales move for the reason `resetZoom`'s own remarks give: the
 * x range callback reads it, so a `setScale` made while it was still true is handed straight back
 * out again.</p>
 */
function zoomBack() {
  const u = plot.value
  if (!u) return

  const previous = zoomHistory.back()
  if (!previous) {
    resetZoom()
    return
  }

  if (!zoomHistory.canGoBack.value) zoomed.value = false
  u.setScale('x', { min: previous.xMin, max: previous.xMax })
  u.setScale('y', { min: previous.yMin, max: previous.yMax })
}

/** The window on screen, for the chart card's Set axis to open on. Null before the plot exists. */
function currentWindow(): { xMin: number; xMax: number; yMin: number; yMax: number } | null {
  const u = plot.value
  const x = u ? windowOf(u.scales.x) : null
  const y = u ? windowOf(u.scales.y) : null
  return x && y ? { xMin: x.min, xMax: x.max, yMin: y.min, yMax: y.max } : null
}

/** "Set axis": hands the window on screen up, for the display panel's own boxes to take it on. */
function applyZoomToAxis() {
  const u = plot.value
  if (!u) return
  const x = windowOf(u.scales.x)
  const y = windowOf(u.scales.y)
  if (x && y) emit('axisWindow', { xMin: x.min, xMax: x.max, yMin: y.min, yMax: y.max })
}

function resetZoom() {
  const u = plot.value
  if (!u) return

  zoomed.value = false
  zoomHistory.clear()
  u.setScale('x', { min: props.xFromHz, max: props.xToHz })
  u.setScale('y', { min: activeYBottom.value, max: activeYTop.value })
}

/**
 * A signature of everything uPlot cannot be told about without rebuilding — the series list and
 * their styling. Data changes go through setData on the existing instance; only this forces a new
 * plot, per the project's "never re-create the plot per frame" rule.
 *
 * The four axis-window props are in here as well, and that is a consequence of the zoom rather than
 * of anything uPlot needs: the scale range callbacks now pass a pending window through instead of
 * always returning the props (which is what let every drag be undone the instant it was made), so a
 * changed dropdown no longer reaches the axis by itself. A rebuild is how it does — and it is also
 * the right behaviour, since the user moving a bound is the user saying which window they want, and
 * restoring the old zoom over it would make the panel look broken. See windowKey below.
 */
const signature = computed(() =>
  [
    props.view,
    // The level unit is the axis title, baked in at build time like the view itself.
    splOn.value,
    visibleTraces.value.map((t) => t.kind).join(','),
    props.showPhase,
    // The series label is baked in at build time, so a change of kind needs a rebuild rather than a
    // redraw -- and the kind also decides which curve the phase is read from.
    props.phaseKind,
    props.showCoherence,
    // The delay series' label and unit are baked into the series and the axis, so a change of
    // either is a rebuild; the window itself is a refresh (see the delayRange watch).
    delayView.value,
    delayUnit.value,
    overlayCurves.value.map((o) => o.id).join(','),
    props.thickLines,
    props.showDataPoints,
    isDark.value,
    // Colours and dashes are baked into the series: a change of line style is a rebuild.
    JSON.stringify(lineStyleSettings.value),
    JSON.stringify(lineStyleOverridesNow.value),
    props.xFromHz,
    props.xToHz,
    activeYBottom.value,
    activeYTop.value,
    // The target's mode changes the series list (Overlay adds one) and the axis title; its curve
    // and figures are data, refreshed by the watch below.
    deviationOn.value,
    targetOverlayOn.value,
    targetOverlayOn.value ? targetLabel(props.target!) : '',
  ].join('|'),
)

/**
 * The axis-window half of the signature. A rebuild triggered by anything else — a theme flip, an
 * overlay checkbox, thick lines — has to give the user back the zoom they were looking at; a
 * rebuild triggered by one of these must not.
 */
function xWindowKey(): string {
  return `${props.xFromHz}|${props.xToHz}`
}

function yWindowKey(): string {
  return `${activeYBottom.value}|${activeYTop.value}`
}

let plotXWindowKey = ''
let plotYWindowKey = ''

type ScaleWindow = { min: number; max: number }

/** A live scale's window, or null while it is still unset. */
function windowOf(scale: uPlot.Scale | undefined): ScaleWindow | null {
  return scale?.min != null && scale.max != null ? { min: scale.min, max: scale.max } : null
}

/**
 * @param p The palette every colour is taken from — see Palette.
 * @param interactive False for the export's offscreen plot: no cursor, and none of the hooks that
 *   feed the readout and the zoom flag, which would otherwise fire for a plot nobody can see.
 */
function buildOptions(width: number, height: number, p: Palette, interactive: boolean): uPlot.Options {
  return {
    width,
    height,
    scales: {
      // Both windows *start* pinned to the display panel, and auto:false is what makes that stick:
      // otherwise every setData refits the axes to the data, and the response would crawl as the
      // averages came in.
      //
      // The x axis is the panel's window unless a drag is live, and the `zoomed` guard is the whole
      // of what makes both halves of that true.
      //
      // A pass-through — `min ?? props.xFromHz` — was what stood here, and on the *x* scale it is
      // dead code: uPlot never passes null for x once there is data. This chart hands real data
      // straight to the constructor, so the one call this callback gets carries the **data's own
      // span** (measured: 10..96000 on a 10 Hz-96 kHz sweep), which it then passed through. The
      // panel's From/To were discarded on every rebuild and the dropdowns did nothing at all.
      // Charts that seed an empty plot first, or push the window with an explicit setScale
      // afterwards, get nulls here and never showed it — see the note in CLAUDE.md.
      //
      // Ignoring the arguments outright is the opposite bug, and was what stood here before that:
      // uPlot re-derives x through this callback on *every* commit, including the one carrying the
      // window a drag just asked for, so it fed the props back in and undid the zoom as it was
      // made. Hence a flag rather than a `??` — it separates "uPlot is handing me a zoom" from
      // "uPlot is handing me whatever the axis happened to hold".
      x: {
        time: false,
        distr: 3,
        log: 10,
        auto: false,
        range: (_u, min, max) =>
          zoomed.value && min != null && max != null
            ? [min, max]
            : [props.xFromHz, props.xToHz],
      },
      y: {
        auto: false,
        range: (_u, min, max) => [min ?? activeYBottom.value, max ?? activeYTop.value],
      },
      // The two right-hand scales are deliberately left auto-ranged and are not what a y drag
      // zooms (uPlot zooms the scale of the first plotted series, which is a magnitude curve).
      // Phase is already fitted to its own data, and coherence is a 0..1 quantity whose axis means
      // nothing rescaled.
      phase: { range: () => [...PHASE_SCALE_RANGE] as [number, number] },
      coh: { range: () => [0, 1] as [number, number] },
      delay: { range: () => delayRange.value },
    },
    axes: [
      // Axis titles with units on the export, and on screen only where the screen asks for them
      // (`axisTitles`): on paper the picture has to stand on its own.
      {
        ...freqAxis(),
        ...axisLabel(props.axisTitles ?? false, interactive, 'Frequency (Hz)'),
        stroke: p.axis,
        grid: { stroke: p.grid, width: p.gridWidth },
        ticks: { stroke: p.grid, width: p.gridWidth },
      },
      {
        size: 50,
        ...axisLabel(props.axisTitles ?? false, interactive, magnitudeAxisLabel()),
        stroke: p.axis,
        grid: { stroke: p.grid, width: p.gridWidth },
        ticks: { stroke: p.grid, width: p.gridWidth },
      },
      // Right-hand axes, outermost last. Only the visible trace's axis is shown, and neither draws
      // gridlines: a second and third grid over the dB one turns the plot into graph paper, and the
      // dB grid is the one people read a response off.
      {
        scale: 'phase',
        side: 1,
        show: props.showPhase,
        size: 52,
        ...axisLabel(props.axisTitles ?? false, interactive, `${phaseLabel.value} (°)`),
        // Fixed splits rather than `incrs`: the scale is twice the axis' height on purpose, and a
        // tick generator told only about increments would label the empty top half as well.
        splits: () => [...PHASE_AXIS_SPLITS],
        values: (_u, vals) => vals.map((v) => `${v}°`),
        stroke: p.color(rolePair('resp.phase')),
        grid: { show: false },
        ticks: { stroke: p.color(rolePair('resp.phase')), width: 1 },
      },
      {
        scale: 'coh',
        side: 1,
        show: props.showCoherence,
        size: 44,
        ...axisLabel(props.axisTitles ?? false, interactive, 'Coherence'),
        incrs: [0.1, 0.2, 0.25, 0.5],
        values: (_u, vals) => vals.map((v) => v.toFixed(1)),
        stroke: p.color(rolePair('resp.coherence')),
        grid: { show: false },
        ticks: { stroke: p.color(rolePair('resp.coherence')), width: 1 },
      },
      {
        scale: 'delay',
        side: 1,
        show: delayShown.value,
        size: 60,
        ...axisLabel(props.axisTitles ?? false, interactive, `${delayLabelText.value} (${delayUnit.value})`),
        incrs: DELAY_INCREMENTS,
        values: (_u, vals) => vals.map((v) => `${v}`),
        stroke: p.color(rolePair('resp.delay')),
        grid: { show: false },
        ticks: { stroke: p.color(rolePair('resp.delay')), width: 1 },
      },
    ],
    series: buildSeries(p),
    cursor: interactive
      ? {
          // A dot on every curve at the hovered column, so the numbers in the readout above can be
          // told apart when two curves run close together.
          points: { show: true },
          // Both axes draggable, with `uni` making a drag unidirectional unless it is a real box: a
          // drag that stays under 12 px in one direction zooms the other axis across its full span.
          // Frequency-only is the common gesture (narrowing onto a corner), but a dB window matters
          // just as much on a response that is flat to a fraction of a dB, and demanding a
          // pixel-accurate horizontal drag to get one without the other would make both awkward.
          drag: { x: true, ...DRAG_RESTING },
        }
      : { show: false },
    // Same reason as the other charts: uPlot's own legend doubles as a click-to-hide control, which
    // would desync from the display panel's checkboxes — those are the single source of visibility.
    legend: { show: false },
    hooks: interactive
      ? {
          // Drives the Reset zoom button. Fires on a completed drag and nothing else — uPlot suppresses
          // it for the selection it hides afterwards — so it is the one unambiguous "the user zoomed"
          // signal. setScale is not: it fires on every setData as well.
          setSelect: [
            (u: uPlot) => {
              // A box gesture fires this too, and it is not a zoom: without the guard, drawing a
              // region would offer a Reset zoom button for a chart nobody had zoomed.
              if (annotationOverlay.armedForBox.value) return
              if (u.select.width <= 0 && u.select.height <= 0) return
              // The window being left, for Back. uPlot fires this before it applies the drag's own
              // scales, so the plot still holds exactly the window to return to.
              const x = windowOf(u.scales.x)
              const y = windowOf(u.scales.y)
              if (x && y) zoomHistory.push({ xMin: x.min, xMax: x.max, yMin: y.min, yMax: y.max })
              zoomed.value = true
            },
          ],
          // u.cursor.idx indexes the shared x array buildData produced — not a pixel-derived value, so
          // it always names a column something was actually plotted at, and the readout can index every
          // series at it. null once the pointer leaves the plot (uPlot clears idx on mouseleave).
          setCursor: [
            (u: uPlot) => {
              const idx = u.cursor.idx
              // Emitted whether or not something is pinned, and *before* the early return below:
              // the consumer gives the pin precedence anyway, and a hover dropped here would leave
              // the rail holding a stale frequency the moment a pin is released.
              emit('cursorX', idx != null && idx >= 0 ? ((u.data[0]?.[idx] as number | undefined) ?? null) : null)
              // Pinned, the hover is ignored outright rather than restored afterwards: this fires
              // on every pointer move, and recomputing the same frozen row sixty times a second to
              // arrive back where it started is work for nothing.
              if (props.pinnedX != null) return
              cursorReadout.value = readoutAt(u, idx ?? -1)
            },
          ],
        }
      : {},
    // The annotations go last: whatever draws after them paints over the labels.
    plugins: [
      tolerancePlugin(p),
      minMaxBandPlugin(p),
      bandwidthPlugin(p),
      pinnedCursorPlugin(p),
      annotationsPlugin(annotationOverlay, ANNOTATION_AXES.value, () => annotationTheme(p.dark), interactive),
    ],
  }
}

/**
 * What this chart's two axes are, in annotation terms.
 *
 * <p>The y <b>quantity changes with the view</b>, which is the whole reason an annotation carries
 * one: a note placed on the level view is stored in dBV and a note on the gain view in dB, and
 * neither may be redrawn against the other. Switching the view therefore hides the other view's
 * notes rather than moving them, and switching back brings them out again.</p>
 *
 * <p>It binds to the primary magnitude scale and nothing else. The phase, coherence and delay axes
 * are fitted to their own data or fixed, so they have no stable window to clamp a label or a region
 * against -- and what a reader wants to mark there ("the phase flips here") is a rule at an x value,
 * which this chart offers.</p>
 */
const ANNOTATION_AXES = computed<UplotAnnotationAxes>(() => ({
  x: { quantity: 'hz' },
  // A note on the dB SPL view is stored in dB SPL: one stored in dBV is not drawn there (never
  // redrawn 90 dB up), and comes back when the view does.
  y: { quantity: deviationOn.value ? 'deviationDb' : splOn.value ? 'dbspl' : props.view === 'Dbv' ? 'dbv' : 'db' },
}))

const annotationOverlay = useAnnotationOverlay({
  view: () => props.annotationView ?? 'Bode',
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: () => (plot.value ? cssAnnotationPlot(plot.value, ANNOTATION_AXES.value) : null),
  surface: () => plot.value?.over ?? null,
  overlayRect: () => (plot.value ? annotationOverlayRect(plot.value) : null),
  redraw: () => plot.value?.redraw(),
  onArmedChange: () => syncBoxDragMode(plot.value, annotationOverlay.armedForBox.value, DRAG_RESTING),
})

/** Finishes a box gesture -- window, bubble phase, for the reasons in finishBoxGesture. */
function onWindowMouseUp() {
  finishBoxGesture(plot.value, annotationOverlay, DRAG_RESTING)
}

function onWindowKeyDown(event: KeyboardEvent) {
  annotationOverlay.onWindowKeyDown(event)
}

/** The magnitude axis title, by view. */
function magnitudeAxisLabel(): string {
  if (deviationOn.value) return 'Deviation from target (dB)'
  switch (props.view) {
    case 'Gain':
      return 'Gain (dB)'
    case 'Crosstalk':
      return 'Crosstalk (dB)'
    default:
      return splOn.value ? 'Sound pressure (dB SPL)' : 'Level (dBV)'
  }
}

/** What the export's header line calls the plot — which y quantity it shows. */
function exportTitle(): string {
  return `${magnitudeAxisLabel()} vs frequency`
}

/**
 * The chart as a PNG of exactly the requested size, drawn with the light palette whatever the theme.
 *
 * A second uPlot is built offscreen from the same options and data as the visible one, so the
 * export is this chart and not an imitation of it — the min/max band, the bandwidth arrows and
 * every overlay come along, because the plugins are the same functions. The host
 * has to be *attached* (positioned off to the left) rather than detached: uPlot measures its
 * container, and a detached div measures zero. uPlot commits its first draw in a microtask, hence the
 * wait before compositing. The visible plot is never touched.
 *
 * Exposed for the Screenshot button (`captureZoom`, so the file shows the window on screen) and for
 * the report, which mounts this component headless and calls it with the display panel's window.
 */
async function exportPng({ width, height, captureZoom = false, primaryLabel }: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header
  const light = makePalette(false, true)

  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${plotHeight}px;pointer-events:none`
  document.body.appendChild(host)

  const restore =
    captureZoom && plot.value ? { x: windowOf(plot.value.scales.x), y: windowOf(plot.value.scales.y) } : null

  let u: uPlot | null = null
  try {
    u = new uPlot(buildOptions(width, plotHeight, light, false), buildData(), host)
    // Same order as rebuild(): the data goes to the constructor, so a setScale afterwards is not
    // clobbered by a later setData. The x range callback reads `zoomed`, which is this component's
    // own flag, so a captured drag window passes through it the way it does on screen.
    if (restore?.x) u.setScale('x', restore.x)
    if (restore?.y) u.setScale('y', restore.y)
    await nextPaint()

    // The primary curves carry the report's name for this measurement when it shares the chart with
    // history overlays; the overlays already carry theirs.
    const legend: ExportLegendEntry[] = buildReadoutSeries(light).map((entry) => ({
      label: primaryLabel && !entry.key.startsWith('overlay-') ? `${primaryLabel} — ${entry.label}` : entry.label,
      color: entry.color,
      dash: exportLegendDash(entry.key),
    }))

    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: exportTitle(),
      legend,
    })
  } finally {
    u?.destroy()
    host.remove()
  }
}

defineExpose({ exportPng })

/**
 * The pinned cursor's vertical line — a dashed amber rule through the column the readout (and, on
 * the stepped screen, the preview charts) are frozen on.
 *
 * <p>Amber rather than one of the curve colours for the reason the sweep chart's is: it is not a
 * reading, it is the user having frozen one. Drawn in `draw`, after the series, because a line under
 * a dense response disappears beneath it. Out of the current window it is skipped rather than
 * clamped to the edge — a line against the axis would claim a column that is not there — and the pin
 * itself survives, since it is a frequency and not a position.</p>
 */
function pinnedCursorPlugin(p: Palette): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u) => {
          const pinned = props.pinnedX
          if (pinned == null) return

          const x = u.valToPos(pinned, 'x', true)
          if (x < u.bbox.left || x > u.bbox.left + u.bbox.width) return

          const ctx = u.ctx
          ctx.save()
          ctx.setLineDash([5, 4])
          ctx.strokeStyle = p.color(PINNED_CURSOR_COLOR)
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.moveTo(x, u.bbox.top)
          ctx.lineTo(x, u.bbox.top + u.bbox.height)
          ctx.stroke()
          ctx.restore()
        },
      ],
    },
  }
}

/**
 * Where the button went down, so a drag-zoom can be told from a click: a zoom gesture ends with a
 * `click` on the same element, and without this every zoom would also move the pin. The threshold is
 * in CSS pixels and deliberately small — a hand is never perfectly still on a press, and anything
 * larger would swallow a very short drag.
 */
const CLICK_SLOP_PX = 4
let pressOrigin: { x: number; y: number } | null = null

function notePressOrigin(event: MouseEvent) {
  pressOrigin = { x: event.clientX, y: event.clientY }
}

/**
 * A click pins the nearest plotted column, moves the pin there if one is up elsewhere, or releases
 * it when it is already on that column. Both sides of the comparison come from the same x array, so
 * the equality is exact and there is no tolerance to tune.
 */
function onPlotClick(event: MouseEvent) {
  const origin = pressOrigin
  pressOrigin = null

  const u = plot.value
  if (!u) return
  if (origin && (Math.abs(event.clientX - origin.x) > CLICK_SLOP_PX || Math.abs(event.clientY - origin.y) > CLICK_SLOP_PX)) {
    return
  }

  // Armed, the click places a note instead of pinning the cursor: one click cannot sensibly do
  // both, and the panel that armed the chart is the one that asked for this one.
  if (annotationArmed.value !== null) return

  const idx = u.cursor.idx
  const xs = u.data[0]
  const freqHz = idx != null && idx >= 0 ? (xs?.[idx] as number | undefined) : undefined
  if (freqHz == null) return

  emit('cursorPin', props.pinnedX === freqHz ? null : freqHz)
}

function rebuild() {
  const el = container.value
  if (!el) return

  // A rebuild that is not itself an axis-window change hands the zoom back afterwards — a theme
  // flip or an overlay checkbox must not throw away the window the user is reading. A changed window
  // drops it instead, on *both* axes together: the panel is the user saying which window they want,
  // and restoring half a zoom would leave the plot zoomed with no button offering to undo it.
  const nextX = xWindowKey()
  const nextY = yWindowKey()
  const windowChanged = plotXWindowKey !== nextX || plotYWindowKey !== nextY
  const restore =
    plot.value && !windowChanged
      ? { x: windowOf(plot.value.scales.x), y: windowOf(plot.value.scales.y) }
      : null
  plotXWindowKey = nextX
  plotYWindowKey = nextY
  if (windowChanged) {
    zoomed.value = false
    // The remembered windows were steps inside a window that no longer exists.
    zoomHistory.clear()
  }

  plot.value?.destroy()
  cursorReadout.value = null

  const width = el.clientWidth || 800
  const height = el.clientHeight || chartHeight.value
  const u = new uPlot(buildOptions(width, height, palette.value, true), buildData(), el)
  plot.value = u

  // uPlot's own double-click resets the x axis to the data extent, which on an auto:false chart is
  // whatever the zoom already shows. Ours is added afterwards on the same element, so it runs
  // second and actually gets back out. See resetZoom.
  u.over.addEventListener('dblclick', resetZoom)

  // Pinning. Both on uPlot's own `over`, which is the plot area and nothing else, so a click on an
  // axis or a label is not a click on a column.
  u.over.addEventListener('mousedown', notePressOrigin)
  u.over.addEventListener('click', onPlotClick)

  // Click-to-annotate, and the drag mode an armed Box needs. Re-applied on every rebuild: a fresh
  // instance carries uPlot's own defaults, so an armed chart would silently go back to zooming.
  attachAnnotationListeners(u, annotationOverlay)
  syncBoxDragMode(u, annotationOverlay.armedForBox.value, DRAG_RESTING)

  // Safe here, unlike the sweep chart's deferred restore: the data is passed to the constructor, so
  // no setData follows to clobber the scales.
  if (restore?.x) u.setScale('x', restore.x)
  if (restore?.y) u.setScale('y', restore.y)

  // The rebuild above cleared the readout; a pin outlives a rebuild, so put its row back.
  refreshPinnedReadout()
}

// Annotations are draw-hook state: a *redraw*, never a rebuild, or every keystroke in a label
// would throw the zoom away.
watch(
  () => [annotationList.value, props.annotationNumbers, props.annotationView] as const,
  () => plot.value?.redraw(),
  { deep: true },
)

function refresh() {
  if (!plot.value) {
    rebuild()
    return
  }

  plot.value.setData(buildData())
  plot.value.redraw()

  // A continuous run replaces the curves under a pin that has not moved — the frozen row has to
  // show the new pass's numbers, not the pass it was made on.
  refreshPinnedReadout()
}

let observer: ResizeObserver | null = null

onMounted(() => {
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('keydown', onWindowKeyDown)
  rebuild()
  observer = new ResizeObserver(() => {
    const el = container.value
    if (el && plot.value) plot.value.setSize({ width: el.clientWidth, height: el.clientHeight })
    // A pinned card is anchored to a pixel; the resize moved that pixel.
    refreshPinnedReadout()
  })
  if (container.value) observer.observe(container.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('keydown', onWindowKeyDown)
  observer?.disconnect()
  plot.value?.destroy()
  plot.value = null
})

// Moving the pin is a repaint and a readout rebuild, never a plot rebuild: rebuilding would throw
// away the zoom on every click.
watch(
  () => props.pinnedX,
  () => {
    plot.value?.redraw(false)
    refreshPinnedReadout()
  },
)

watch(signature, () => rebuild())
watch([() => props.traces, () => props.overlays], refresh)
// Under dB SPL a microphone's sensitivity is in every live level, and editing it changes no
// measurement -- so nothing else would redraw.
watch(() => (splOn.value ? [liveSensitivityMvPerPa(0), liveSensitivityMvPerPa(1)] : null), refresh, { deep: true })

// The docked column takes width from the plot, and folding it gives the width back: uPlot is
// resized by the observer on its container, and the card's anchor is re-read from the new layout.
watch([readoutMode, sidebarCollapsed], () => nextTick(() => refreshPinnedReadout()))

// The bandwidth markers are drawn straight from the props by their plugin, so toggling one needs a
// redraw and nothing more. The axis bounds are *not* here any more — they are part of the rebuild
// signature now, for the reason its own remarks give.
watch(() => [props.showOneDb, props.showThreeDb], () => refresh())

// Data, not styling: the delay is put back inside the phase series, so a refresh is all it needs.
watch(() => [props.restoreDelay, props.latencySamples, props.sampleRateHz], () => refresh())

// A settings change, not a data change, but still only a re-range: the delay scale is not part of
// the drag-zoom (uPlot zooms the first plotted series, which is the dB one), so nothing about the
// series or their styling needs rebuilding here. The phase scale has no watcher of its own because
// it has no window to change -- see PHASE_SCALE_RANGE.
watch(delayRange, () => refresh())

// A target figure moved — the normalisation frequency, the tolerance, a time constant: the curves are
// data, so a refresh redraws them; the mode and the window are in the signature and rebuild.
watch(() => props.target, () => refresh(), { deep: true })
</script>

<template>
  <!-- The chart is a card like every settings and display panel beside it (the 2026-10-12
       mockups): one surface, one 12 px radius. The 2026-12-06 design moved the cursor readout off
       the header — where it wrapped as history items were ticked and pushed the plot down on every
       hover — into a card over the plot or a column beside it, and gave the header the curves. -->
  <div ref="root" class="@container relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800" :class="props.chrome ? '' : 'gap-2 p-3'">
    <slot name="chrome" v-bind="{ zoomed, canGoBack: zoomHistory.canGoBack.value, back: zoomBack, reset: resetZoom, root, currentWindow }" />
    <div :class="props.chrome ? 'flex min-w-0 flex-col gap-2 px-3 pb-3' : 'contents'">
    <ExpandToggle v-if="!props.chrome" class="absolute right-3 top-3" :target="root" />
    <div v-if="!props.chrome" class="min-h-6 pr-9 flex items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
      <!-- What is on the chart: the start every history item's name shares, then a chip per curve. -->
      <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span v-if="headerChips.length > 0" class="text-[12.5px] text-neutral-700 dark:text-neutral-300">
          <span class="text-neutral-500 dark:text-neutral-400">Traces:</span>
          <b v-if="namePrefix" class="ml-1 font-semibold text-neutral-800 dark:text-neutral-100">{{ namePrefix }}</b>
        </span>
        <span
          v-for="chip in headerChips"
          :key="chip.key"
          class="inline-flex h-[22px] max-w-48 items-center gap-[5px] rounded-full border border-neutral-200 bg-neutral-50 px-2 text-[11.5px] text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-200"
          :title="chip.title"
        >
          <span class="inline-block h-[3px] w-3 shrink-0 rounded-sm" :style="{ backgroundColor: chip.color }"></span>
          <span class="truncate">{{ chip.name }}</span>
        </span>
        <span v-if="headerChips.length === 0">Hover the plot for values at a frequency</span>
      </span>

      <span class="flex shrink-0 items-center gap-2">
        <!-- The only visible sign that the axes are no longer the window the display panel names —
             double-clicking does the same thing, but nothing on screen would say so. The hint takes
             its place while unzoomed, so the header never carries two messages about one gesture. -->
        <ChartZoomControls
          :zoomed="zoomed"
          :can-go-back="zoomHistory.canGoBack.value"
          reset-title="Back to the frequency and dB window set in the display panel."
          apply-title="Write this window into the display panel's frequency and dB boxes."
          @back="zoomBack"
          @apply="applyZoomToAxis"
          @reset="resetZoom"
        />
        <span v-if="!zoomed" class="hidden text-neutral-400 @3xl:inline dark:text-neutral-500">
          {{ canPin ? 'Click to pin · drag to zoom' : 'Drag to zoom' }}
        </span>
        <span class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">Readout</span>
        <SegmentedToggle v-model="readoutMode" :options="READOUT_OPTIONS" group-label="Cursor readout" />
      </span>
    </div>

    <div class="flex flex-col @2xl:flex-row">
      <div
        ref="plotBox"
        class="relative w-full min-w-0 flex-auto"
        :class="annotationArmed ? 'cursor-crosshair' : ''"
        :style="{ height: `${chartHeight}px` }"
      >
        <div ref="container" class="h-full w-full" />
        <ChartAnnotationOverlay :controller="annotationOverlay" />
        <!-- Off-scale cue: real data sits above/below the currently visible dB/dBV window. -->
        <div
          v-if="outOfRange.above"
          class="pointer-events-none absolute right-2 top-2 text-amber-500 dark:text-amber-400"
          title="Data above the visible range"
        >
          ▲
        </div>
        <div
          v-if="outOfRange.below"
          class="pointer-events-none absolute bottom-2 right-2 text-amber-500 dark:text-amber-400"
          title="Data below the visible range"
        >
          ▼
        </div>

        <!-- The cursor's frequency on the x axis, under its line. -->
        <span
          v-if="badgeStyle && readoutFreqLabel"
          class="readout-badge pointer-events-none absolute z-20 -translate-x-1/2 rounded-[5px] px-2 py-0.5 font-mono text-[11px] font-semibold"
          :style="badgeStyle"
        >
          {{ readoutFreqLabel }}
        </span>

        <!-- A: the floating card. Clicks pass through it to the plot until it is pinned, so the
             pointer can sweep across the chart with the card riding beside it. -->
        <CursorReadout
          v-if="readoutMode === 'Floating' && cursorReadout && cardStyle && readoutRows.length > 0"
          class="absolute z-20"
          :class="props.pinnedX != null ? '' : 'pointer-events-none'"
          :style="cardStyle"
          variant="floating"
          :freq-label="readoutFreqLabel"
          :pinned="props.pinnedX != null"
          :can-pin="canPin"
          :columns="readoutColumns"
          :rows="readoutRows"
          :footnote="props.pinnedX != null ? 'Pinned · click the line or the pin to release' : undefined"
          @toggle-pin="toggleReadoutPin"
        />
      </div>

      <!-- B: the docked column — always this width, filled or not, so the chart never resizes when
           the cursor enters; its content is positioned inside it, so it adds no height either. -->
      <template v-if="readoutMode === 'Docked'">
        <CollapsedSideColumn
          v-if="sidebarCollapsed"
          class="shrink-0 border-t border-neutral-100 @2xl:border-l @2xl:border-t-0 dark:border-neutral-800"
          label="Cursor"
          :beside="true"
          @expand="sidebarCollapsed = false"
        />
        <aside
          v-else
          class="relative shrink-0 border-t border-neutral-100 @2xl:w-[306px] @2xl:border-l @2xl:border-t-0 dark:border-neutral-800"
        >
          <div class="@2xl:absolute @2xl:inset-0 @2xl:overflow-y-auto">
            <CursorReadout
              variant="docked"
              :freq-label="readoutFreqLabel"
              :pinned="props.pinnedX != null"
              :can-pin="canPin"
              :columns="readoutColumns"
              :rows="readoutRows"
              :empty-text="canPin ? 'Hover the plot for the value of every curve at one frequency; click to pin it.' : 'Hover the plot for the value of every curve at one frequency.'"
              footnote="Always this width, filled or not — so the chart never resizes when the cursor enters."
              @toggle-pin="toggleReadoutPin"
              @collapse="sidebarCollapsed = true"
            />
          </div>
        </aside>
      </template>
    </div>
    <p v-if="traces.length === 0 && overlays.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">
      No {{ props.view === 'Crosstalk' ? 'crosstalk' : 'frequency response' }} measured yet. Press {{ props.runLabel ?? 'Run' }}.
    </p>
    </div>
  </div>
</template>
