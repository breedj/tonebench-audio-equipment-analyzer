<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { useAnnotationOverlay } from '../charts/useAnnotationOverlay'
import { annotationTheme } from '../charts/annotationPainter'
import { SWEEP_ANNOTATION_VIEW } from '../charts/annotationViews'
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
import { nearestIndexOnScreen } from '../sweep/nearestOnScreen'
import 'uplot/dist/uPlot.min.css'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import {
  CHART_EXPORT_HEADER_PX,
  composeChartPng,
  nextPaint,
  axisLabel,
  type ChartExportOptions,
  type ExportLegendEntry,
} from '../charts/exportChart'
import ExpandToggle from './ExpandToggle.vue'
import ChartZoomControls from './ChartZoomControls.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import ToolbarPopover from './ToolbarPopover.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import SweepSetAxisPopover from './SweepSetAxisPopover.vue'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { sweepReadoutChips } from '../sweep/readoutChips'
import type { SweepTraceColorKey } from '../sweep/traceColors'
import { resolveLineStyle, resolvedDashName, resultLineKey, LINE_ROLES, type LineStyleOverride, type LineStyleOverrides } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import LineStylePicker from './LineStylePicker.vue'
import { useMeasurements } from '../composables/useMeasurements'
import type { ZoomWindow } from '../charts/zoomHistory'
import { useAppTheme } from '../composables/useAppTheme'
import { useLoadOhms } from '../composables/useLoadOhms'
import { SWEEP_POINTS_KEY, useSweep } from '../composables/useSweep'
import {
  percentToDb,
  sweepDistortionDb,
  sweepTraceLabel,
  sweepTraceValue,
  type SweepTraceFamily,
  type SweepTraceKey,
} from '../sweep/points'
import { SWEEP_TRACE_COLORS } from '../sweep/traceColors'
import { imdHighestOrder, sweepLoadOhmsFromParams, sweepMetricColumnColors, sweepMetricColumns, sweepMetricRow, sweepReadoutLines, type SweepUnit } from '../sweep/readings'
import { isSuspect, suspectSentence } from '../sweep/suspect'
import {
  dbvToVolt,
  decadeOrFallbackSplits,
  freqMinorGridAxis,
  logMinorGridAxis,
  sweepXAxis,
  sweepXLabel,
  sweepXUnit,
  sweepXValue,
  type SweepXAxis,
} from '../sweep/xAxis'
import { interpolateOnGrid } from '../sweep/align'
import type { OverlayEntry } from '../composables/useMeasurements'
import { dashAttr, overlayRunIndex, sweepLineDash, sweepLineStyle, sweepOverlays, sweepRunDashName } from '../measurements/sweepOverlayStyles'
import { sweepOverlayScreen } from '../measurements/overlayScope'
import { useZoomBounds } from '../composables/useZoomBounds'
import type { ThdMethodName, ThdSweepPoint } from '../api/client'
import { exportGridStroke, exportGridTheme } from '../charts/palette'
import {
  findMaxOutput,
  formatMaxOutputInput,
  formatMaxOutputPower,
  formatMaxOutputVolt,
  maxOutputCriterionLabel,
  maxOutputSentence,
  type MaxOutputResult,
  type MaxOutputSpec,
} from '../sweep/maxOutput'
import { gainDeviations, gainReferenceDb } from '../sweep/linearity'

/**
 * The sweep result chart, for both sweep axes.
 *
 * Structurally a trimmed SpectrumChart: one uPlot instance created once and fed through setData(),
 * rebuilt only on a theme/series-shape change, and the same shared log x-axis from freqAxis.ts so a
 * sweep and a spectrum tick their frequency axis identically. What it drops is everything tied to a
 * streaming min/max spectrum — no band plugin, no peak hold, no viewport reporting — because a sweep
 * point is a single value, not a decimated column.
 *
 * What varies along x is a prop (see sweep/xAxis.ts): frequency for a THD-vs-frequency sweep, and
 * one of output voltage / output power / input voltage for a THD-vs-amplitude one. Everything below
 * is written against "the point's x value" rather than against its frequency, because on the two
 * output-referred axes the left and right channels land on *different* x values — that is a real
 * property of the measurement, not a grid mismatch, and the shared-x union already built for
 * overlays is what absorbs it.
 *
 * The y axis has two modes, and they are not two views of one number. Percent is logarithmic
 * (distr: 3) and is the distortion as a fraction of the DUT's own output: it spans four or five
 * decades across a sweep, and a linear axis renders all of it as a flat line on zero. dB is linear
 * and gain-compensated — the ratio in dBc plus the point's gain, i.e. referred to the generator
 * rather than to the DUT (see sweepDistortionDb, and toY, which is the only place it is applied).
 * That matches ARTA's `dB V/V` plot and the previous app's two graph types, whose percent plot is
 * likewise uncompensated.
 */

const annotationArmed = defineModel<AnnotationStyle | null>('annotationArmed', { default: null })
/** The measurement's notes, across its charts; this one draws the sweep's. See FrequencyResponseChart. */
const annotationList = defineModel<ChartAnnotation[]>('annotations', { default: () => [] })

// `annotationNumbers` is defaulted rather than left absent: Vue casts an absent Boolean prop
// with no default to `false`, which silently turned the ordinal badges off on every chart but
// the FFT's -- see AnnotationOverlayOptions.numbers for the whole of it.
const props = withDefaults(defineProps<{
  /** Whether the ordinal badges are drawn; off in a report whose Annotations table was not included. */
  annotationNumbers?: boolean
  /**
   * Where the readings table goes, as a Teleport target selector. On the screens in the icon-rail
   * frame it is the results drawer's Live sweep tab (HANDOVER.md §3.5), so the table is out from under
   * the chart without moving the arithmetic that builds it; left out — a report, every caller before
   * the port — it stays under the plot.
   */
  readingsTo?: string
  /**
   * The narrow-design chart card (HANDOVER.md §2.4–2.6, the FFT chart's three rows): a status strip,
   * a toolbar with the readout chips, the % / dB / SINAD switch, Autofit, Set axis, the zoom buttons
   * and View, and a legend row whose chips switch the traces, the channels and the stored results.
   * The switches are emitted as `update:*`, so the screen binds them with `v-model` to the same refs
   * the rail's Display panel writes — a shortcut, never a copy. Left out — a report — the chart keeps
   * its old one-line header and the legend under the plot. `autofit` is emitted for the fit, which
   * lives in SweepDisplayPanel beside the axis models it writes.
   */
  chrome?: boolean
  /** The status strip's run state, as MeasurementStatusBar took it. Only read with `chrome`. */
  runTone?: RunTone
  runLabel?: string
  runDone?: number
  runTotal?: number
  runDetail?: string | null
  runSettings?: string | null
  /** For the View menu's "Autofit when measurement done"; emitted, never read elsewhere here. */
  autofitOnDone?: boolean
  /** Per-trace visibility. Every trace is individually switchable from the display panel. */
  showMagnitude: boolean
  showThd: boolean
  showD2: boolean
  showD3: boolean
  showD4: boolean
  showD5: boolean
  showD6Plus: boolean
  showNoiseFloor: boolean
  showThdN: boolean
  showSnr: boolean
  showLeft: boolean
  showRight: boolean
  /**
   * `sinad` draws SINAD alone on a linear axis of its own, counting upward, and `linearity` the gain's
   * deviation from its run's own reference -- see sweep/readings.ts.
   */
  unit: SweepUnit
  thickLines: boolean
  showDataPoints: boolean
  /**
   * Axis bounds, set from the display panel rather than fitted to the data.
   *
   * The two y axes carry their own pair. They are not two views of one window: the percent axis
   * bottoms out at a distortion figure and its top is 100 % at most, while the dB axis has to
   * reach *above* 0 dB for the Magnitude trace, which no percentage can express. Deriving one
   * from the other through percentToDb made the dB top unreachable.
   */
  yMaxPercent: number
  yMinPercent: number
  yTopDb: number
  yBottomDb: number
  /**
   * The SINAD axis' own window, in dB -- a third pair, for the reason the first two are separate.
   * Optional so a caller that never offers SINAD (the IMD screen) need not pass it.
   */
  ySinadTopDb?: number
  ySinadBottomDb?: number
  /** The gain-linearity axis' window, in dB of deviation -- a fourth pair, the THD-vs-amplitude screen's alone. */
  yLinearityTopDb?: number
  yLinearityBottomDb?: number
  /** Whether the unit switch offers Gain dev. -- the THD-vs-amplitude screen only. */
  linearityOffered?: boolean
  /** X bounds, in whatever unit `xAxis` is in — hertz, volts or watts. */
  xFrom: number
  xTo: number
  /** Which quantity x plots. See sweep/xAxis.ts. */
  xAxis: SweepXAxis
  /**
   * Stored sweeps plotted alongside the live one, checked on in the History list — the same
   * OverlayEntry list SpectrumChart draws, filtered to the ones that actually carry sweep points.
   */
  overlays: OverlayEntry[]
  /**
   * The point currently "selected" per channel — the last one measured while a sweep runs, or the
   * one nearest the chart cursor once it's done (App.vue's selectedSweepPointFor, the same state
   * that drives the small FFT/scope preview charts). Drives the metrics pane below the chart, which
   * replaces the legend's old per-series hover values with the full reading at one frequency: F,
   * THD, Magnitude, D2..D6+, power and noise floor, one row per channel that has data.
   */
  selectedLeft: ThdSweepPoint | null
  selectedRight: ThdSweepPoint | null
  /**
   * The same selection, per history result checked on in the checklist — App.vue's
   * selectedSweepPointForOverlay, in the order sweepOverlays() puts them so a group here lines up
   * with the run of the same name in the legend above. Each one gets its own block in the metrics
   * table, so a stored sweep can be read off at the cursor frequency next to the live one instead
   * of only being compared as a line on the chart.
   */
  overlaySelections: { id: number; name: string; left: ThdSweepPoint | null; right: ThdSweepPoint | null }[]
  /**
   * Which measurement the live points came from — only the trace *labels* depend on it (THD/D2..
   * or IMD/IM2..); the IMD sweep maps its figures onto the same point slots (imd/points.ts) so
   * everything else here is shared. Defaults to the THD family for the two THD screens.
   */
  traceFamily?: SweepTraceFamily
  /**
   * The open measurement's kind, which decides *which stored runs may be drawn here*: only that
   * kind's. All three sweep kinds store their points in one shape, so without this a
   * THD-vs-frequency result landed on a THD-vs-amplitude chart (see overlayScope.ts). Distinct
   * from `traceFamily`, which only names the traces.
   */
  kind: string
  /**
   * The measurement's own line styles (charts/lineStyles.ts). Left out on screen, where the open
   * measurement's are read from the store; a report passes the stored measurement's.
   */
  lineStyleOverrides?: LineStyleOverrides
  /**
   * The pinned cursor's x value, or null when nothing is pinned — one of this chart's own grid
   * values, emitted by `cursorPin` below and owned by the parent (App.vue), which is what makes it
   * survive the pointer leaving the plot. Drawn here as a vertical line; everything that *reads*
   * it — the metrics table's rows, the small FFT/scope previews — gets it through `selectedLeft`/
   * `selectedRight` as before, so there is one answer to "which point is selected" and not two.
   *
   * Absent on the report's headless render, which has no cursor and draws no line.
   */
  pinnedX?: number | null
  /**
   * The maximum-output reading's threshold (sweep/maxOutput.ts), or null where it is not read: a
   * frequency sweep, the IMD sweep, or the reading switched off. Applied to every run on the chart,
   * a stored one included -- it is a judgement of points already taken, not a measurement.
   */
  maxOutput?: MaxOutputSpec | null
  /** Whether the maximum output is marked and quoted -- the Display panel's switch, which the View menu also flips. */
  showMaxOutput?: boolean
}>(), { annotationNumbers: true, maxOutput: null, showMaxOutput: true, ySinadTopDb: 120, ySinadBottomDb: 0, yLinearityTopDb: 1, yLinearityBottomDb: -3, linearityOffered: false, runTone: 'idle', runLabel: 'Idle', runDone: 0, runTotal: 0, runDetail: null, runSettings: null, autofitOnDone: false })

const family = computed(() => props.traceFamily ?? 'thd')
/** The chart's heading, which the PNG export repeats. SINAD is not a distortion figure, so it says so. */
const chartTitle = computed(
  () => `${props.unit === 'sinad' ? 'SINAD' : props.unit === 'linearity' ? 'Gain linearity' : 'Distortion'} vs ${sweepXLabel(props.xAxis).toLowerCase()}`,
)

/** An overlay's own family, off its stored kind — a stored IMD sweep reads IM2 whichever screen draws it. */
function familyOf(overlay: OverlayEntry): SweepTraceFamily {
  return overlay.sweepFamily ?? 'thd'
}

/**
 * The x value under the pointer, or null once it leaves the plot area — App.vue uses this to drive
 * the small FFT/scope preview charts once a sweep is done ("nearest point to the cursor"). It is a
 * value from the shared x array built in update() — the one nearest the pointer on screen
 * (sweep/nearestOnScreen.ts) — so it names a value something on the chart was measured at, not an
 * interpolated pixel position — though with overlays
 * on that grid it may be one only an *overlay* measured, which is why the consumer (App.vue's
 * selectedSweepPointFor) resolves it through nearestSweepPoint.
 */
/**
 * `cursorX` is the hover; `cursorPin` is a click.
 *
 * <p>Two events rather than one because they mean different things to the consumer: a hover is
 * transient and is dropped the moment the pointer leaves the plot area, where a pin is a choice that
 * has to outlive that — which is the whole bug it fixes. Reaching for the expand button on one of
 * the small FFT/oscilloscope previews takes the pointer off the chart, so the previews reset to the
 * last point measured just as the user goes to look at them more closely (Joost, 2026-10-10).</p>
 *
 * <p>The pin is a <b>grid value, not a pixel</b>: the x in the data nearest the click on screen, read
 * from the click's own position (sweep/nearestOnScreen.ts — it was uPlot's `cursor.idx`, which is
 * the nearest by value and leans low on a log axis, and is wherever the last mouse move left it). So
 * a click lands on the nearest measurement by construction and the line below is drawn through a
 * point rather than between two. Null unpins.</p>
 */
/**
 * This chart's own drag-zoom, and what the Box gesture puts back when it is disarmed — one constant
 * so `cursor.drag` and `syncBoxDragMode` cannot disagree. See BoxDragResting.
 */
const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

const emit = defineEmits<{
  cursorX: [x: number | null]
  cursorPin: [x: number | null]
  axisWindow: [window: ZoomWindow]
  autofit: []
  'update:unit': [unit: SweepUnit]
  'update:showMagnitude': [on: boolean]
  'update:showThd': [on: boolean]
  'update:showD2': [on: boolean]
  'update:showD3': [on: boolean]
  'update:showD4': [on: boolean]
  'update:showD5': [on: boolean]
  'update:showD6Plus': [on: boolean]
  'update:showNoiseFloor': [on: boolean]
  'update:showThdN': [on: boolean]
  'update:showSnr': [on: boolean]
  'update:showLeft': [on: boolean]
  'update:showRight': [on: boolean]
  'update:thickLines': [on: boolean]
  'update:showDataPoints': [on: boolean]
  'update:autofitOnDone': [on: boolean]
  'update:showMaxOutput': [on: boolean]
}>()

/** One of the boolean switches the card's chips and View menu flip -- emitted, the screen owning the ref. */
type CardToggle = TraceToggle | 'showLeft' | 'showRight' | 'thickLines' | 'showDataPoints' | 'autofitOnDone' | 'showMaxOutput'
function setToggle(key: CardToggle, on: boolean) {
  ;(emit as unknown as (event: string, value: boolean) => void)(`update:${key}`, on)
}
function setUnit(unit: SweepUnit) {
  emit('update:unit', unit)
}

/** Set axis, applied: the window goes to the panel's boxes, then the zoom gives way to it. */
function applySetAxis(w: ZoomWindow) {
  emit('axisWindow', w)
  // The boxes reach this chart as props on the parent's next render; reset to them after it.
  void nextTick(() => resetZoom())
}


/** "Set axis": hands the window on screen up, for the display panel's own boxes to take it on. */
function applyZoomToAxis() {
  const w = currentWindow()
  if (w) emit('axisWindow', w)
}


function clearPin() {
  emit('cursorPin', null)
}

// The screen's run from the shared store, or a stored result's when a report renders this chart
// headless — see SWEEP_POINTS_KEY.
const { points, thdMethod } = inject(SWEEP_POINTS_KEY, null) ?? useSweep()
const { isDark } = useAppTheme()
const { loadOhms } = useLoadOhms()

const rootRef = ref<HTMLElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)

// Fitted to the view — see charts/useResultChartHeight.ts. uPlot sizes the container itself, so a
// new height is applied through setSize, the same call a width change makes in handleResize.
const chartHeight = useResultChartHeight(rootRef, containerRef)

/**
 * One entry per drawn trace. Order is fixed and shared by buildOptions and update() — the series
 * array and the data array have to agree slot for slot, and deriving both from this list is what
 * keeps them from drifting apart when a trace is added.
 *
 * Hue identifies the *quantity*, matching the previous app's palette (THD black, D2 blue, D3
 * orange, D4 green, D5 red, D6+ purple) so a trace is recognisable at a glance from either app.
 * Channel and run are carried by lightness, width and dash instead — see sweepLineStyle in
 * measurements/sweepOverlayStyles.ts, which owns all three. Each colour is a light/dark pair
 * because near-black THD is invisible on a dark background and the saturated harmonic hues are
 * hard to read against one.
 */
const TRACES = [
  // Magnitude is the measured fundamental relative to the generator setpoint, i.e. the DUT's
  // frequency response riding along with the sweep. It is already a dB quantity, so it has no
  // meaning on the percent axis and `dbOnly` keeps it off it -- the previous app greys its
  // checkbox out on the D% graph for the same reason.
  // The hues live in sweep/traceColors.ts, because the display rail draws a swatch beside each of
  // these checkboxes and the two must not drift.
  { key: 'magnitude', label: 'Magn', width: 1, color: SWEEP_TRACE_COLORS.magnitude, show: 'showMagnitude', dbOnly: true },
  { key: 'thd', label: 'THD', width: 1, color: SWEEP_TRACE_COLORS.thd, show: 'showThd' },
  { key: 'd2', label: 'D2', width: 0.8, color: SWEEP_TRACE_COLORS.d2, show: 'showD2' },
  { key: 'd3', label: 'D3', width: 0.8, color: SWEEP_TRACE_COLORS.d3, show: 'showD3' },
  { key: 'd4', label: 'D4', width: 0.8, color: SWEEP_TRACE_COLORS.d4, show: 'showD4' },
  { key: 'd5', label: 'D5', width: 0.8, color: SWEEP_TRACE_COLORS.d5, show: 'showD5' },
  { key: 'd6plus', label: 'D6+', width: 0.8, color: SWEEP_TRACE_COLORS.d6plus, show: 'showD6Plus' },
  { key: 'noise', label: 'Noise', width: 0.8, color: SWEEP_TRACE_COLORS.noise, show: 'showNoiseFloor' },
  // THD+N at THD's weight, being the same quantity with the noise left in. SNR is drawn as the
  // noise it measures -- see sweepTraceValue, which is the one place that convention lives.
  { key: 'thdn', label: 'THD+N', width: 1, color: SWEEP_TRACE_COLORS.thdn, show: 'showThdN' },
  { key: 'snr', label: 'SNR', width: 0.8, color: SWEEP_TRACE_COLORS.snr, show: 'showSnr' },
  // Drawn on the SINAD axis and nowhere else, and there alone: its toggle is the unit, so `show`
  // names THD+N only to satisfy the table's shape -- activeTraces never reads it for this row.
  { key: 'sinad', label: 'SINAD', width: 1, color: SWEEP_TRACE_COLORS.sinad, show: 'showThdN' },
  // The gain's deviation, on the linearity axis alone for SINAD's reason; `show` is again only shape.
  { key: 'linearity', label: 'Gain dev.', width: 1, color: SWEEP_TRACE_COLORS.linearity, show: 'showMagnitude' },
] as const

type TraceKey = (typeof TRACES)[number]['key'] & SweepTraceKey
type TraceToggle = (typeof TRACES)[number]['show']

/**
 * The method a stored run's figures are read under — see sweepTraceValue. Conventional for a row
 * saved before the method existed, which is what useMeasurements.addOverlay resolves it to.
 */
function methodOf(overlay: OverlayEntry): ThdMethodName {
  return overlay.sweepMethod ?? 'Conventional'
}

const CHANNEL_LABELS = ['L', 'R']

// `grid` is the weight every axis has always drawn at. `gridMajor`/`gridMinor` are the decade
// split used by the volt and watt x axes: the decades are what the labels name, so they carry the
// stronger line, and the 2..9 positions between them sit back far enough to read as structure
// rather than as data.
interface Theme {
  axis: string
  grid: string
  /** The decade lines, drawn stronger than the 2..9 positions between them. */
  gridMajor: string
  gridMinor: string
  /** Device pixels a grid line is drawn at — wider on an export, which is shown scaled down. */
  gridWidth: number
  /**
   * The pinned cursor's vertical — deliberately the inverse of the gridline it crosses, so it is the
   * highest-contrast line on the plot in either theme. Neutral rather than a colour, and the same
   * pair FrequencyResponseChart's pin uses: the pin is chrome, not a reading, and a colour would
   * read as one more trace on a chart that already carries up to seven.
   */
  pinned: string
}

// Not `as const`: an export darkens each grey, so the greys are strings rather than literals.
const THEME: { dark: Theme; light: Theme } = {
  dark: { axis: '#a3a3a3', grid: '#404040', gridMajor: '#585858', gridMinor: '#333333', gridWidth: 1, pinned: '#e5e5e5' },
  light: { axis: '#525252', grid: '#e5e5e5', gridMajor: '#c8c8c8', gridMinor: '#ededed', gridWidth: 1, pinned: '#404040' },
}

// Threaded through as an argument (which theme, via `dark`) rather than read at draw time — the
// export builds a second, light plot while the screen may be dark. See charts/palette.ts.
function themeFor(dark: boolean, forExport = false): Theme {
  const theme = dark ? THEME.dark : THEME.light
  // All three tiers, not just `grid`: darkening one of them would close the gap the decade lines
  // rely on to read as stronger than the 2..9 positions between them.
  return forExport
    ? {
        ...exportGridTheme(theme),
        gridMajor: exportGridStroke(theme.gridMajor),
        gridMinor: exportGridStroke(theme.gridMinor),
      }
    : theme
}

/** Minimum pixels between two labelled distortion ticks, for the sub-decade fallback. Tighter than the x axis': a number is far shorter than it is tall. */
const Y_AXIS_SPACE = 30

/**
 * One label-less axis whose only job is the thin 2..9 gridlines of a log scale.
 *
 * `base` is where those positions come from: {@link logMinorGridAxis} for a decade-labelled scale
 * (the level and distortion axes), {@link freqMinorGridAxis} for the frequency axis, whose labels
 * are freqAxis' 1/2/5 ladder and so already own some of the mantissas.
 */
function minorGridAxis(
  scale: 'x' | 'y',
  side: 1 | 2 | 3,
  theme: Theme,
  base: Pick<uPlot.Axis, 'space' | 'splits' | 'filter' | 'values'> = logMinorGridAxis(),
): uPlot.Axis {
  return {
    ...base,
    scale,
    side,
    size: 0,
    gap: 0,
    stroke: theme.axis,
    grid: { stroke: theme.gridMinor, width: theme.gridWidth },
    ticks: { show: false },
  }
}

/**
 * How one line looks, for a run (0 = live, 1-based = history slot), a channel and a trace. The one
 * place stroke/width/dash is decided, shared with the legend below the chart so the two can never
 * disagree about what a line looks like — see sweepLineStyle's own note on why that matters.
 */
function styleOf(runIdx: number, channel: number, trace: (typeof TRACES)[number], dark: boolean, resultId: number | null = null) {
  const color = traceColor(trace.key, dark)
  return sweepLineStyle({
    runIdx,
    channel,
    color: [color, color],
    traceWidth: trace.width,
    thickLines: props.thickLines,
    isDark: dark,
    dash: sweepLineDash(runIdx, `sweep.${trace.key}`, resultId, dark, lineStyleSettings.value, lineStyleOverridesNow.value),
  })
}

/**
 * The line styles (charts/lineStyles.ts): a quantity's colour from `sweep.<key>`, its style for the
 * curve being read, and each stored run's dash from `sweep.run.N` or the result's own. Hue still
 * means the quantity and dash the run; only what the hues and dashes are became a setting.
 */
const { settings: lineStyleSettings, overrides: storedLineStyleOverrides, setOverride } = useLineStyles()
const lineStyleOverridesNow = computed(() => props.lineStyleOverrides ?? storedLineStyleOverrides.value)
function traceColor(key: SweepTraceColorKey, dark: boolean): string {
  return resolveLineStyle(`sweep.${key}`, dark, lineStyleSettings.value, lineStyleOverridesNow.value).color
}
function changeLine(key: string, override: LineStyleOverride) {
  setOverride(key, { ...storedLineStyleOverrides.value[key], ...override })
}
function traceDash(key: SweepTraceColorKey) {
  return resolveLineStyle(`sweep.${key}`, isDark.value, lineStyleSettings.value, lineStyleOverridesNow.value).dash
}
function traceDashName(key: SweepTraceColorKey) {
  return resolvedDashName(`sweep.${key}`, lineStyleSettings.value, lineStyleOverridesNow.value)
}

/**
 * The readings table's host, found once it exists. Not a selector handed to Teleport: the host is in
 * the results drawer's Live sweep tab, which may itself be teleported out — mounted after this
 * component, since a tab that is out is deferred — and a Teleport whose selector finds nothing at
 * mount mounts its content nowhere and then throws on every later update of it (found 2026-12-11 as
 * "Cannot read properties of null" on every measurement switch with Live sweep moved above the
 * chart). So the table waits, a frame at a time, until the element is there.
 */
const readingsHost = ref<HTMLElement | null>(null)
let readingsFrame = 0
function findReadingsHost(triesLeft: number) {
  if (!props.readingsTo) return
  const found = document.querySelector<HTMLElement>(props.readingsTo)
  if (found) {
    readingsHost.value = found
    return
  }
  if (triesLeft > 0) readingsFrame = requestAnimationFrame(() => findReadingsHost(triesLeft - 1))
}
onMounted(() => findReadingsHost(120))
watch(
  () => props.readingsTo,
  () => {
    readingsHost.value = null
    cancelAnimationFrame(readingsFrame)
    void nextTick(() => findReadingsHost(120))
  },
)
onBeforeUnmount(() => cancelAnimationFrame(readingsFrame))

const activeChannels = computed(() => {
  const channels: number[] = []
  if (props.showLeft) channels.push(0)
  if (props.showRight) channels.push(1)
  return channels
})

/** The traces that are their own axis, drawn alone when that axis is the unit and never otherwise. */
const SOLE_TRACES: readonly string[] = ['sinad', 'linearity']

const activeTraces = computed(() =>
  props.unit === 'sinad' || props.unit === 'linearity'
    ? TRACES.filter((t) => t.key === props.unit)
    : TRACES.filter((t) => !SOLE_TRACES.includes(t.key) && props[t.show as TraceToggle] && (!('dbOnly' in t) || props.unit === 'db')),
)

/**
 * Every drawn point's gain deviation (sweep/linearity.ts), each run measured from its own
 * reference -- the live sweep's and each stored run's -- so the runs are compared by shape. Keyed by
 * the point objects toY is handed, which are these same reactive proxies.
 */
const gainDeviationByPoint = computed(() => {
  const map = new Map<ThdSweepPoint, number>()
  gainDeviations(points.value, map)
  for (const overlay of activeOverlays.value) gainDeviations(overlay.sweepPoints ?? [], map)
  return map
})

/**
 * The overlays actually drawable here: visible, carrying stored sweep points, and of this screen's
 * own kind. An FFT result checked on while the sweep screen is open has no points and is skipped
 * rather than drawn empty; a sweep of another kind has points that mean nothing on this axis and is
 * skipped too (see overlayScope.ts). Shared with the History tab's swatches so both derive a
 * run's dash from the same slot order.
 */
const activeOverlays = computed(() => sweepOverlays(props.overlays, sweepOverlayScreen(props.kind)))

/**
 * Whether the live sweep occupies run 0 — the solid line. With no live sweep (a stored result opened
 * from History, or a report of one) the first checked run is promoted into it instead, so the chart
 * is not a set of dashes with nothing solid to read them against. See runDash.
 */
const liveDrawn = computed(() => points.value.length > 0)

/** The run index the chart styles an overlay as, which is its slot plus one only while a live sweep is drawn. */
function overlayRun(overlayIdx: number): number {
  return overlayRunIndex(overlayIdx, liveDrawn.value)
}

/** This point's position on the axis currently selected — the one number everything below sorts, indexes and plots by. */
function xOf(point: ThdSweepPoint): number {
  return sweepXValue(point, props.xAxis)
}

/**
 * Distinct x values, ascending — the shared array every series is aligned to.
 *
 * The union of the live sweep's grid and every visible overlay's, not just the live one: a stored
 * sweep run at different start/end/steps lands on different values, and uPlot aligns all series to
 * one x array, so anything missing from it simply would not be drawn. On the output-referred
 * amplitude axes the two *channels* of one sweep contribute different values for the same reason —
 * each channel's x is its own measured output level.
 *
 * A trace does *not* read back as a gap at the values it has no point at — see sweep/align.ts. Two
 * grids that interleave rather than coincide (adaptive vs fixed, 4 vs 5 points per decade) would
 * otherwise leave every series as value/null/value/null, which uPlot draws as disconnected stubs.
 * Each trace is interpolated along its own measured points instead, within its own range only.
 *
 * Non-positive values are dropped rather than clamped: the axis is logarithmic, and a point whose
 * fundamental was never found reports an output voltage of 0, which has no position on it.
 */
const xValues = computed(() => {
  const all = new Set<number>()
  const add = (point: ThdSweepPoint) => {
    const x = xOf(point)
    if (x > 0 && Number.isFinite(x)) all.add(x)
  }
  points.value.forEach(add)
  for (const overlay of activeOverlays.value) (overlay.sweepPoints ?? []).forEach(add)
  return [...all].sort((a, b) => a - b)
})

const hasData = computed(() => xValues.value.length > 0)

/** x value -> its slot in the shared array. The grid is built from these very numbers, so this is exact. */
const gridIndexByX = computed(() => {
  const index = new Map<number, number>()
  xValues.value.forEach((x, i) => index.set(x, i))
  return index
})

/**
 * Which x slots each series was actually *measured* at, by series index — what the data-point
 * markers are drawn at. Rebuilt by update() alongside the data itself.
 *
 * Without this, turning "show data points" on would put a marker on every interpolated slot too,
 * so a 4-points-per-decade sweep would appear to have as many points as whatever else is on the
 * chart. The interpolated line is a drawing convenience; the markers are the measurement, and they
 * have to stay honest about where it happened.
 */
let measuredIdxBySeries: (number[] | null)[] = []

/**
 * One point's value for a trace, under the method its run used. Delegated to sweep/points.ts so
 * the display panel's Autofit reads the very same figure — a frequency-normalized run shows its
 * normalized figures, and never falls back to the conventional ones where those are absent.
 */
function valueOf(point: ThdSweepPoint, key: TraceKey, method: ThdMethodName): number {
  return sweepTraceValue(point, key, method)
}

/**
 * A percentage as the y axis currently wants it. Non-positive values become null (a gap) rather
 * than 0: on the log percent axis 0 has no position at all, and on the dB axis it would plunge the
 * whole scale to the -infinity floor and flatten every real trace against the top.
 */
function toY(point: ThdSweepPoint, key: TraceKey, method: ThdMethodName): number | null {
  // First, and not through valueOf: the deviation needs its run's reference, which valueOf has not
  // got and so answers NaN -- read there, the whole trace was a gap.
  if (key === 'linearity') {
    const deviation = gainDeviationByPoint.value.get(point)
    return deviation !== undefined && Number.isFinite(deviation) ? deviation : null
  }
  const value = valueOf(point, key, method)
  if (!Number.isFinite(value)) return null

  // Magnitude is a gain in dB and goes straight onto the axis -- it is legitimately negative or
  // zero, so it must not go through the percent guard below, and there is nothing to convert. SINAD
  // is already in dB too (sweepTraceValue), and is drawn on its own axis.
  if (key === 'magnitude' || key === 'sinad') return value

  if (value <= 0) return null
  if (props.unit !== 'db') return value

  // The dB axis is gain-compensated: see sweepDistortionDb, which is where that is decided and
  // why. It takes the point rather than the bare figure for exactly this -- the gain is the
  // point's own. A point with no stored gain comes back NaN, i.e. a gap, like any other figure
  // this run does not have.
  const db = sweepDistortionDb(value, point.gainDb)
  return Number.isFinite(db) ? db : null
}

/** The y window in axis units, always [bottom, top]. */
function yRange(): [number, number] {
  if (props.unit === 'sinad') return [props.ySinadBottomDb, props.ySinadTopDb]
  if (props.unit === 'linearity') return [props.yLinearityBottomDb, props.yLinearityTopDb]
  return props.unit === 'db' ? [props.yBottomDb, props.yTopDb] : [props.yMinPercent, props.yMaxPercent]
}

/**
 * True while either axis shows something other than the window the display panel's dropdowns ask
 * for — i.e. the user has dragged a zoom. Drives the Reset zoom button, which is the only visible
 * cue that the axes are no longer the ones the dropdowns name.
 */
const { zoomed, noteScale, resetZoom, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot,
  () => {
    const [yMin, yMax] = yRange()
    return { xMin: props.xFrom, xMax: props.xTo, yMin, yMax }
  },
)

/**
 * Whether any currently-checked trace/channel, live or on a visible overlay, has a plotted value
 * within the current x window that sits above or below the y window — the cue that there is real
 * data off the top or bottom of the chart.
 */
const outOfRange = computed(() => {
  let above = false
  let below = false
  const [yMin, yMax] = yRange()
  const channels = activeChannels.value
  const traces = activeTraces.value
  if (channels.length === 0 || traces.length === 0) return { above, below }

  function consider(pts: ThdSweepPoint[], method: ThdMethodName) {
    for (const p of pts) {
      if (!channels.includes(p.channel)) continue
      const x = xOf(p)
      if (!(x > 0) || x < props.xFrom || x > props.xTo) continue
      for (const trace of traces) {
        const y = toY(p, trace.key, method)
        if (y == null) continue
        if (y > yMax) above = true
        if (y < yMin) below = true
      }
      if (above && below) return
    }
  }
  consider(points.value, thdMethod.value)
  for (const overlay of activeOverlays.value) consider(overlay.sweepPoints ?? [], methodOf(overlay))
  return { above, below }
})

/**
 * An amber ring on every live point the server flagged (sweep/suspect.ts): retaken once and still
 * not trustworthy. On the total trace -- THD, or the IMD total -- because that is the trace every
 * reading of the point is about; with that trace hidden, a tick on the top edge at the point's x so
 * the flag is not lost with it. Drawn on the export too, the ring being what a screenshot of a run
 * with a bad point has to carry.
 *
 * <p>A draw hook and not a points filter: a filter is what decides uPlot's own markers, which must
 * answer the Show data points checkbox (CLAUDE.md, "uPlot draws points when show || idxs"), and a
 * flag that disappeared with the markers would be one a reader turns off by accident.</p>
 */
function suspectPointsPlugin(): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u) => {
          const flagged = points.value.filter((p) => isSuspect(p) && activeChannels.value.includes(p.channel))
          if (flagged.length === 0) return

          const ctx = u.ctx
          const ratio = u.bbox.width / Math.max(1, u.over.clientWidth || u.bbox.width)
          ctx.save()
          ctx.strokeStyle = '#d97706'
          ctx.lineWidth = 2 * ratio
          for (const point of flagged) {
            const x = u.valToPos(xOf(point), 'x', true)
            if (!(x >= u.bbox.left && x <= u.bbox.left + u.bbox.width)) continue

            const yValue = props.showThd ? toY(point, 'thd', thdMethod.value) : null
            const y = yValue == null ? null : u.valToPos(yValue, 'y', true)
            ctx.beginPath()
            if (y != null && y >= u.bbox.top && y <= u.bbox.top + u.bbox.height) {
              ctx.arc(x, y, 7 * ratio, 0, 2 * Math.PI)
            } else {
              ctx.moveTo(x, u.bbox.top)
              ctx.lineTo(x, u.bbox.top + 8 * ratio)
            }
            ctx.stroke()
          }
          ctx.restore()
        },
      ],
    },
  }
}

/**
 * The pinned cursor's vertical line — a dashed amber rule through the point the previews and the
 * metrics table are frozen on.
 *
 * <p>In `draw` rather than `drawAxes` (where the impulse chart's t = 0 marker lives): this is a
 * reading of the chart rather than part of its frame, and at the low end of a dense sweep a line
 * drawn under the traces disappears beneath them. Drawn on the export too, so a screenshot shows
 * what the figures beneath it are quoting.</p>
 *
 * <p>Out-of-window is skipped rather than clamped to the edge: a line parked against the axis
 * would claim a point that is not there. The pin itself survives the zoom — it is a value, not a
 * position — so zooming back out brings the line back.</p>
 */
function pinnedCursorPlugin(theme: Theme): uPlot.Plugin {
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
          ctx.strokeStyle = theme.pinned
          ctx.lineWidth = 1.5 * theme.gridWidth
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

/** The threshold in force: the screen's, while the reading is switched on. */
const maxOutputSpec = computed<MaxOutputSpec | null>(() => (props.showMaxOutput ? props.maxOutput : null))

/** One channel of one run's maximum output, with what the marker and the table need to name it. */
interface MaxOutputEntry {
  key: string
  /** The run's name, or null for the live sweep. */
  name: string | null
  /** 0 for the live sweep, else the overlay's run index -- what styles the marker as that run's. */
  runIdx: number
  channel: number
  result: MaxOutputResult | null
  /** The run's gain reference on this channel (sweep/linearity.ts): where the marker sits on the linearity axis. */
  referenceDb: number
}

/**
 * Every run's maximum output, per channel it measured, the live sweep first -- read with the one
 * threshold the open measurement holds, so a stored run is judged against the same figure as the live
 * one and the two can be compared. Empty where the reading is not offered.
 */
const maxOutputEntries = computed<MaxOutputEntry[]>(() => {
  const spec = maxOutputSpec.value
  if (!spec || props.xAxis === 'frequency') return []
  const entries: MaxOutputEntry[] = []
  const add = (key: string, name: string | null, runIdx: number, runPoints: ThdSweepPoint[], method: ThdMethodName) => {
    for (const channel of [0, 1]) {
      if (!runPoints.some((p) => p.channel === channel)) continue
      entries.push({
        key: `${key}-${channel}`,
        name,
        runIdx,
        channel,
        result: findMaxOutput(runPoints, channel, spec, method),
        referenceDb: gainReferenceDb(runPoints, channel),
      })
    }
  }
  if (liveDrawn.value) add('live', null, 0, points.value, thdMethod.value)
  activeOverlays.value.forEach((overlay, i) =>
    add(`o${overlay.id}`, overlay.detail.name, overlayRun(i), overlay.sweepPoints ?? [], methodOf(overlay)),
  )
  return entries
})

/** Where a crossing sits on the x axis on screen -- the same three quantities `sweepXValue` reads off a point. */
function maxOutputX(result: MaxOutputResult): number {
  if (result.state === 'neverBelow') return Number.NaN
  switch (props.xAxis) {
    case 'outputWatt':
      return result.powerWatt
    case 'outputVolt':
      return dbvToVolt(result.outputDbv)
    case 'inputVolt':
      return dbvToVolt(result.generatorDbv)
    case 'frequency':
      return Number.NaN
  }
}

/**
 * Where the threshold sits on the y axis the chart is on, at a crossing: the threshold itself in
 * percent, gain-compensated in dB exactly as every distortion trace is (sweepDistortionDb), turned
 * over on the SINAD axis -- and on the linearity axis the gain's deviation there, which is how much
 * the DUT had compressed by its maximum output.
 */
function maxOutputY(result: MaxOutputResult, spec: MaxOutputSpec, referenceDb: number): number {
  if (result.state !== 'reached') return Number.NaN
  switch (props.unit) {
    case 'linearity':
      return result.gainDb - referenceDb
    case 'percent':
      return spec.percent
    case 'db':
      return sweepDistortionDb(spec.percent, result.gainDb)
    case 'sinad':
      return -percentToDb(spec.percent)
  }
}

/**
 * A diamond at each run's maximum output, on the threshold, in its channel's ink: filled for the live
 * sweep with its power written beside it and a dotted drop to the axis, hollow for a stored run so the
 * two can be told apart without a legend. Only a crossing is marked -- a lower bound has no place on
 * the threshold, and is quoted in the toolbar and the Live sweep tab instead. Drawn on the export too,
 * the figure being the point of a printed level sweep.
 */
function maxOutputPlugin(theme: Theme, dark: boolean): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u) => {
          const spec = maxOutputSpec.value
          if (!spec) return
          const ctx = u.ctx
          const ratio = u.bbox.width / Math.max(1, u.over.clientWidth || u.bbox.width)
          const left = u.bbox.left
          const right = left + u.bbox.width
          const top = u.bbox.top
          const bottom = top + u.bbox.height
          ctx.save()
          for (const entry of maxOutputEntries.value) {
            if (!activeChannels.value.includes(entry.channel) || entry.result?.state !== 'reached') continue
            const xv = maxOutputX(entry.result)
            const yv = maxOutputY(entry.result, spec, entry.referenceDb)
            if (!(xv > 0) || !Number.isFinite(yv)) continue
            const x = u.valToPos(xv, 'x', true)
            const y = u.valToPos(yv, 'y', true)
            if (!(x >= left && x <= right && y >= top && y <= bottom)) continue

            const ink = CHANNEL_COLOR[entry.channel] ?? CHANNEL_COLOR[0]
            const live = entry.runIdx === 0 && entry.name === null
            if (live) {
              ctx.setLineDash([2 * ratio, 3 * ratio])
              ctx.strokeStyle = ink
              ctx.globalAlpha = 0.6
              ctx.lineWidth = theme.gridWidth * ratio
              ctx.beginPath()
              ctx.moveTo(x, y)
              ctx.lineTo(x, bottom)
              ctx.stroke()
              ctx.globalAlpha = 1
              ctx.setLineDash([])
            }

            const r = 6 * ratio
            ctx.beginPath()
            ctx.moveTo(x, y - r)
            ctx.lineTo(x + r, y)
            ctx.lineTo(x, y + r)
            ctx.lineTo(x - r, y)
            ctx.closePath()
            ctx.lineWidth = 2 * ratio
            ctx.strokeStyle = ink
            ctx.fillStyle = live ? ink : dark ? '#171717' : '#ffffff'
            ctx.fill()
            ctx.stroke()

            if (live) {
              const text = `max ${formatMaxOutputPower(entry.result)}`
              ctx.font = `600 ${11 * ratio}px system-ui, sans-serif`
              ctx.fillStyle = ink
              const width = ctx.measureText(text).width
              // Right of the marker, or left of it where that would run off the plot.
              const tx = x + r + 4 * ratio + width <= right ? x + r + 4 * ratio : x - r - 4 * ratio - width
              ctx.textBaseline = 'bottom'
              ctx.fillText(text, tx, y - 2 * ratio)
            }
          }
          ctx.restore()
        },
      ],
    },
  }
}

/** The live sweep's maximum output as toolbar chips, one per channel drawn. */
const maxOutputChips = computed(() => {
  const spec = maxOutputSpec.value
  if (!spec) return []
  const live = maxOutputEntries.value.filter((e) => e.name === null && activeChannels.value.includes(e.channel))
  const both = live.length > 1
  return live.map((e) => ({
    key: e.key,
    channel: both ? (e.channel === 0 ? 'L' : 'R') : null,
    value: formatMaxOutputPower(e.result),
    at: maxOutputCriterionLabel(spec),
    title: `Maximum output${both ? ` (${e.channel === 0 ? 'left' : 'right'})` : ''} at ${maxOutputCriterionLabel(spec)}: ${maxOutputSentence(e.result, spec)}`,
    color: traceColor(spec.criterion, isDark.value),
  }))
})

/** The Live sweep tab's maximum-output table: every run on the chart, a row per channel. */
const maxOutputRows = computed(() =>
  maxOutputEntries.value.map((e) => ({
    key: e.key,
    run: e.name ?? 'Live sweep',
    channel: e.channel === 0 ? 'Left' : 'Right',
    colorClass: e.channel === 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400',
    power: formatMaxOutputPower(e.result),
    volt: formatMaxOutputVolt(e.result),
    input: formatMaxOutputInput(e.result),
    note: maxOutputSpec.value ? maxOutputSentence(e.result, maxOutputSpec.value) : '',
    flagged: e.result?.state !== 'reached' || e.result.suspect,
  })),
)

// The marker reads the threshold at draw time, so a change of threshold needs a repaint only.
watch(
  () => [maxOutputSpec.value?.criterion, maxOutputSpec.value?.percent],
  () => plot?.redraw(false),
)

/**
 * @param dark Which theme to build with — see themeFor.
 * @param interactive False for the export's offscreen plot: no cursor, and none of the hooks that
 *   feed the zoom flag and the preview charts.
 */
function buildOptions(width: number, height: number, dark: boolean, interactive: boolean, forExport = false): uPlot.Options {
  const theme = themeFor(dark, forExport)
  // Decade emphasis on x is for the level axes only. The frequency axis is shared with the FFT
  // screen (freqAxis), where the 1/2/5 ladder and its kHz labels are long-standing.
  const decadeGridX = props.xAxis !== 'frequency'

  // On y it follows the unit, not the screen: percent is logarithmic and has decades to emphasise,
  // dB is linear and does not -- 10 dB apart is 10 dB apart wherever you are on that axis.
  const decadeGridY = props.unit === 'percent'
  // filter names the indices to mark; uPlot draws points when `show || idxs` is truthy, so it must
  // return null (not []) when markers are off, or the "off" state would draw them again via idxs.
  const points = {
    show: props.showDataPoints,
    size: props.thickLines ? 7 : 5,
    filter: (_u: uPlot, seriesIdx: number) =>
      props.showDataPoints ? (measuredIdxBySeries[seriesIdx] ?? null) : null,
  }

  const series: uPlot.Series[] = [{}]
  for (const ch of activeChannels.value) {
    for (const trace of activeTraces.value) {
      series.push({
        label: `${CHANNEL_LABELS[ch]} ${sweepTraceLabel(trace.key, thdMethod.value, family.value)}`,
        ...styleOf(0, ch, trace, dark),
        points,
        scale: 'y',
      })
    }
  }

  // Overlays keep this chart's own convention rather than SpectrumChart's: colour still means
  // "which quantity", exactly as it does for the live sweep, and the dash pattern identifies the
  // stored run. Giving each run a hue of its own (the old behaviour) painted a whole measurement —
  // THD, D2, D3, D4, D5, D6+ — in one violet, so the comparison a history overlay exists for, the
  // *same* quantity then versus now, was the one thing it could not show. Same colour, different
  // pattern puts the two D3 traces side by side and lets the eye do the subtraction.
  //
  // The loop nesting here is load-bearing: update()/pushSeriesData walks the same channel-then-trace
  // order to fill each slot, so the series array and the data array agree position for position.
  activeOverlays.value.forEach((overlay, overlayIdx) => {
    for (const ch of activeChannels.value) {
      for (const trace of activeTraces.value) {
        series.push({
          label: `${overlay.detail.name} ${CHANNEL_LABELS[ch]} ${sweepTraceLabel(trace.key, methodOf(overlay), familyOf(overlay))}`,
          ...styleOf(overlayRun(overlayIdx), ch, trace, dark, overlay.id),
          points,
          scale: 'y',
        })
      }
    }
  })

  return {
    width,
    height,
    scales: {
      // Both axes *start* pinned to the dropdowns rather than fitted to the data. auto:false is
      // what makes that stick -- otherwise every setData() re-fits, and a sweep calls setData once
      // per point, so the axes would crawl as it ran.
      //
      // The range callbacks pass their arguments through rather than always handing back the
      // dropdown bounds, and that is what lets a drag-zoom survive. uPlot re-derives the x scale
      // through this very callback on every setScale -- including the exact window a drag just
      // requested -- so the original version, which ignored the arguments, fed the zoom request
      // back in and got the full span out again, undoing every zoom the instant it was made. The
      // arguments are null only when nothing is pending (notably on the empty construction data),
      // which is where the dropdown bounds seed the axis — and that empty construction is
      // load-bearing, not incidental. This chart builds the plot with empty arrays and only then
      // calls setData, so x is still dataless when the callback first runs and does receive nulls.
      // A chart that hands real data straight to the constructor gets the data's own span here
      // instead and its x bounds are silently discarded, which is exactly what happened to the
      // frequency-response and impedance charts. See the uPlot range-callback rule in CLAUDE.md. y in practice never sees a non-null pair
      // -- uPlot assigns a pending y window directly and skips the callback -- but it is written
      // the same way so neither axis depends on which branch uPlot takes.
      x: {
        time: false,
        distr: 3,
        log: 10,
        auto: false,
        range: (_u, min, max) => [min ?? props.xFrom, max ?? props.xTo],
      },
      // Percent is log (distr 3) across up to seven decades; dB is linear and carries its own
      // window (see the yTopDb/yBottomDb props), so there is no conversion between the two here --
      // only a choice of which pair yRange() hands back.
      y:
        props.unit !== 'percent'
          ? { auto: false, range: (_u, min, max) => [min ?? yRange()[0], max ?? yRange()[1]] }
          : {
              distr: 3,
              log: 10,
              auto: false,
              range: (_u, min, max) => [min ?? yRange()[0], max ?? yRange()[1]],
            },
    },
    axes: [
      {
        ...sweepXAxis(props.xAxis),
        ...axisLabel(true, interactive, `${sweepXLabel(props.xAxis)} (${sweepXUnit(props.xAxis)})`),
        stroke: theme.axis,
        grid: { stroke: decadeGridX ? theme.gridMajor : theme.grid, width: (decadeGridX ? 1.5 : 1) * theme.gridWidth },
        ticks: { stroke: theme.grid, width: theme.gridWidth },
      },
      {
        scale: 'y',
        size: 62,
        ...axisLabel(
          true,
          interactive,
          props.unit === 'percent'
            ? 'Distortion (%)'
            : props.unit === 'sinad'
              ? 'SINAD (dB)'
              : props.unit === 'linearity'
                ? 'Gain deviation (dB)'
                : 'Distortion (dB V/V)',
        ),
        ...(decadeGridY
          ? {
              splits: (u, axisIdx, scaleMin, scaleMax) =>
                decadeOrFallbackSplits(u, axisIdx, scaleMin, scaleMax, Y_AXIS_SPACE),
              // Same reason as the x axis: uPlot's own log filter keeps only round mantissas, which
              // on a sub-decade zoom is none of them.
              filter: (_u, splits) => splits,
            }
          : {}),
        values: (_u, vals) => vals.map((v) => (v == null ? null : formatYTick(v))),
        stroke: theme.axis,
        grid: { stroke: decadeGridY ? theme.gridMajor : theme.grid, width: (decadeGridY ? 1.5 : 1) * theme.gridWidth },
        ticks: { stroke: theme.grid, width: theme.gridWidth },
      },
      // The 2..9 lines of each log axis, as their own label-less axis on the same scale -- see
      // logMinorGridAxis on why this cannot be folded into the axis above. Listed after both, so
      // the lighter strokes are drawn over nothing; the two sets of positions never coincide (on
      // the frequency axis that is freqMinorSplits' job, since its labels are not decades).
      minorGridAxis('x', 2, theme, decadeGridX ? logMinorGridAxis() : freqMinorGridAxis()),
      ...(decadeGridY ? [minorGridAxis('y', 3, theme)] : []),
    ],
    series,
    // Last: whatever draws after the annotations paints over their labels.
    plugins: [pinnedCursorPlugin(theme), suspectPointsPlugin(), maxOutputPlugin(theme, dark), annotationsPlugin(annotationOverlay, ANNOTATION_AXES.value, () => annotationTheme(dark), interactive)],
    cursor: interactive
      ? {
          points: { show: false },
          // Both axes draggable, with `uni` making a drag unidirectional unless it is a real box: a
          // drag that stays under 12 px in one direction zooms the other axis only, across the full
          // span of this one. Frequency-only is the common case on a sweep (narrowing to an octave
          // around a rise in THD), but a distortion window matters just as much when four harmonic
          // traces sit within a few dB of each other, and demanding a pixel-accurate horizontal drag
          // to get one without the other would make both awkward.
          drag: { x: true, ...DRAG_RESTING },
        }
      : { show: false },
    // Replaced by the SVG legend in this component's own template. uPlot's marker is a CSS border
    // and legend.markers.dash only understands "solid"/"dashed", so it could not show *which* of
    // the three history dash patterns a row used -- the one thing this chart's legend most needs to
    // say. Its rows also toggle their series on click, which would silently desync the display
    // panel's checkboxes; the replacement is inert markup with no such trap.
    legend: { show: false },
    hooks: interactive
      ? {
          // Drives the Reset zoom button. Fires on setData too (the x scale is auto:false, so setData
          // re-applies the same min/max every point of a running sweep), hence the change-gate inside
          // noteScale -- writing an unchanged `false` 50 times per sweep would be harmless but
          // pointless.
          setScale: [(u: uPlot) => noteScale(u)],
          // Remembers the window each drag leaves behind, for the Back button -- uPlot fires this
          // before it applies the drag's own scales, so the plot still holds the window to return to.
          setSelect: [(u: uPlot) => noteZoomGesture(u)],
          // The point nearest the pointer on screen, not uPlot's cursor.idx, which is the nearest by
          // value and leans to the lower neighbour on a log axis (sweep/nearestOnScreen.ts). Null once
          // the pointer leaves the plot area, which uPlot reports as a negative left — the "nothing
          // hovered" state the small preview charts fall back from.
          setCursor: [(u: uPlot) => emit('cursorX', xAtPointer(u, u.cursor.left ?? -1))],
        }
      : {},
  }
}

/**
 * 0.001 / 0.01 / 0.1 / 1 / 10 for percent (no trailing-zero noise across five decades), plain
 * integers for dB.
 *
 * The extra digit over the decade's own exponent, then trimmed, is what makes this right for a tick
 * that is *not* a decade — 0.25 would otherwise print as "0.3". Those only appear on a zoom inside
 * one decade, where the axis falls back to 1/2/5 ticks (see decadeOrFallbackSplits); at every other
 * zoom the trim takes the padding straight back off and the label is the decade, unchanged.
 */
function formatYTick(v: number): string {
  if (props.unit !== 'percent') return `${v}`
  if (v >= 1) return `${v}`

  const text = v.toFixed(Math.min(8, Math.max(0, Math.ceil(-Math.log10(v)) + 1)))
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

/**
 * The metrics table's columns and rows come from sweep/readings.ts — the same functions the
 * report's sweep chapter tabulates every point with, so a figure on paper is the figure on screen.
 * The load a Power cell is quoted against is the shared one SweepConfigPanel's own load input edits.
 */
function metricColumns(method: ThdMethodName, traceFamily: SweepTraceFamily, highestImdOrder: number): string[] {
  return sweepMetricColumns(method, traceFamily, props.xAxis, highestImdOrder)
}

/** Which columns go on each of the readout's two lines — see sweepReadoutLines for why there are two. */
function metricLines(method: ThdMethodName, traceFamily: SweepTraceFamily, highestImdOrder: number): number[][] {
  return sweepReadoutLines(method, traceFamily, props.xAxis, highestImdOrder)
}

/**
 * One channel's row of values for the metrics table, in metricColumns order, under its run's method
 * and against its run's load: a stored run's power was worked out against the load it ran into, so
 * its "(n Ω)" has to name that one and not the live panel's.
 */
function metricsFor(
  point: ThdSweepPoint,
  method: ThdMethodName,
  runLoadOhms: number,
  traceFamily: SweepTraceFamily,
  highestImdOrder: number,
): string[] {
  return sweepMetricRow(point, method, props.xAxis, props.unit, runLoadOhms, traceFamily, highestImdOrder)
}

/**
 * The metrics table, one block per run: the live sweep first, then one per checked history result.
 * A block is a header row plus a row per channel that actually has a point at the selected
 * frequency — a mono sweep gets one row, not an empty second one. Colours match the small preview
 * charts' own left-blue/right-red convention.
 */
const metricGroups = computed(() => {
  const groups: {
    key: string
    name: string | null
    columns: string[]
    /** Each column's trace colour, or null -- its header is drawn in its line's colour. */
    colors: (string | null)[]
    /** Indices into `columns`/`values`, one array per readout line — see sweepReadoutLines. */
    lines: number[][]
    rows: { key: string; label: string; colorClass: string; values: string[]; suspect: string }[]
  }[] = []

  function add(
    key: string,
    name: string | null,
    method: ThdMethodName,
    left: ThdSweepPoint | null,
    right: ThdSweepPoint | null,
    traceFamily: SweepTraceFamily,
    runLoadOhms: number,
  ) {
    // One header per run, so both channels' rows share one set of IMD order columns.
    const highestOrder = imdHighestOrder([left, right])
    const rows = [
      // "Left", not "Left channel": the column the dot sits in is the channel column (its header
      // says so to a screen reader), and the word was 40 px of a readout that already does not fit.
      { key: `${key}-L`, label: 'Left', colorClass: 'text-blue-600 dark:text-blue-400', point: left },
      { key: `${key}-R`, label: 'Right', colorClass: 'text-red-600 dark:text-red-400', point: right },
    ]
      .filter((r) => r.point !== null)
      .map((r) => ({
        key: r.key,
        label: r.label,
        colorClass: r.colorClass,
        values: metricsFor(r.point!, method, runLoadOhms, traceFamily, highestOrder),
        // Empty for a clean point. The figures stay as measured; this is what says not to lean on them.
        suspect: suspectSentence(r.point!.suspect),
      }))
    if (rows.length > 0)
      groups.push({
        key,
        name,
        columns: metricColumns(method, traceFamily, highestOrder),
        colors: sweepMetricColumnColors(method, traceFamily, props.xAxis, highestOrder).map((c) => (c ? traceColor(c, isDark.value) : null)),
        lines: metricLines(method, traceFamily, highestOrder),
        rows,
      })
  }

  add('live', null, thdMethod.value, props.selectedLeft, props.selectedRight, family.value, loadOhms.value)
  for (const sel of props.overlaySelections) {
    const overlay = activeOverlays.value.find((o) => o.id === sel.id)
    add(
      `o${sel.id}`,
      sel.name,
      overlay ? methodOf(overlay) : 'Conventional',
      sel.left,
      sel.right,
      overlay ? familyOf(overlay) : family.value,
      sweepLoadOhmsFromParams(overlay?.detail.paramsJson),
    )
  }
  return groups
})

/**
 * The legend, one group per run and one swatch per drawn line, built from the same styleOf() the
 * series are — so a swatch is the line, not an approximation of it. Grouping by run is what makes
 * the dash readable as an identity: every entry under "before mod" shares one pattern, and the
 * heading names it.
 */
function legendGroupsFor(dark: boolean) {
  // No "Live sweep" group when none was measured: it would name a run with no line on the chart.
  const groups: { key: string; name: string; runIdx: number; method: typeof thdMethod.value; family: typeof family.value; resultId: number | null }[] = liveDrawn.value
    ? [{ key: 'live', name: 'Live sweep', runIdx: 0, method: thdMethod.value, family: family.value, resultId: null }]
    : []
  activeOverlays.value.forEach((overlay, i) =>
    groups.push({ key: `o${overlay.id}`, name: overlay.detail.name, runIdx: overlayRun(i), method: methodOf(overlay), family: familyOf(overlay), resultId: overlay.id }),
  )

  return groups.map((group) => ({
    ...group,
    entries: activeChannels.value.flatMap((ch) =>
      activeTraces.value.map((trace) => {
        const style = styleOf(group.runIdx, ch, trace, dark, group.resultId)
        // nTHD, nD2 … on a frequency-normalized run: the figures are a different measurement
        // from a conventional run's, and the legend is where the two are told apart.
        const label = sweepTraceLabel(trace.key, group.method, group.family)
        return {
          key: `${group.key}-${ch}-${trace.key}`,
          // Only worth naming the channel when both are drawn — a mono sweep's legend would
          // otherwise read "L THD, L D2, L D3" with nothing to contrast against.
          label: activeChannels.value.length > 1 ? `${CHANNEL_LABELS[ch]} ${label}` : label,
          stroke: style.stroke,
          width: style.width,
          dash: dashAttr(style.dash),
          dashArray: style.dash,
        }
      }),
    ),
  }))
}

const legendGroups = computed(() => legendGroupsFor(isDark.value))

// ---- the chart card's three rows (`chrome`) --------------------------------------------------
const runLook = computed(() => runToneLook(props.runTone))
const runFraction = computed(() => progressFraction(props.runTone, props.runDone, props.runTotal))

/** THD / THD+N / SINAD at the selected point -- sweep/readoutChips.ts. */
const readoutChips = computed(() =>
  sweepReadoutChips(props.selectedLeft, props.selectedRight, thdMethod.value, family.value, props.unit, props.xAxis, (point) =>
    gainDeviationByPoint.value.get(point) ?? Number.NaN,
  ),
)

/** The toolbar's view switch: SINAD only where a point carries THD+N, i.e. not on the IMD screen. */
const UNIT_OPTIONS: { value: SweepUnit; label: string; title: string }[] = [
  { value: 'percent', label: '%', title: 'Distortion as a percentage of the fundamental, on a log axis.' },
  { value: 'db', label: 'dB', title: 'Distortion in dB below the fundamental. Magnitude can be drawn on this axis.' },
  { value: 'sinad', label: 'SINAD', title: 'SINAD in dB, counting upward: signal over noise and distortion, i.e. THD+N turned over. Drawn alone on its own axis.' },
  {
    value: 'linearity',
    label: 'Gain dev.',
    title: "Gain linearity: the gain's deviation in dB from the DUT's small-signal gain, the gain most of the run agrees on. Drawn alone on its own axis.",
  },
]
const unitOptions = computed(() =>
  family.value === 'imd' ? UNIT_OPTIONS.slice(0, 2) : props.linearityOffered ? UNIT_OPTIONS : UNIT_OPTIONS.slice(0, 3),
)

/**
 * The legend row's trace chips: the display panel's Graph data list, in its order and under the
 * same rules -- Magnitude on the dB axis only, THD+N and SNR not on the IMD screen -- each in the
 * colour its line is drawn in.
 */
const legendTraces = computed(() =>
  TRACES.filter(
    (t) =>
      !SOLE_TRACES.includes(t.key) &&
      (t.key !== 'magnitude' || props.unit === 'db') &&
      (family.value !== 'imd' || (t.key !== 'thdn' && t.key !== 'snr')),
  ).map((t) => ({
    key: t.key,
    show: t.show as TraceToggle,
    on: props[t.show as TraceToggle],
    label: sweepTraceLabel(t.key, thdMethod.value, family.value),
    color: traceColor(t.key, isDark.value),
  })),
)
const sinadSwatch = computed(() => traceColor('sinad', isDark.value))
const linearitySwatch = computed(() => traceColor('linearity', isDark.value))

/**
 * One chip per stored result of this screen that is loaded, drawn or not, with the dash its run is
 * drawn in -- the FFT legend's history chips, the sweep chart telling runs apart by dash rather than
 * by colour. Switching one off hides it, as the eye in History does.
 */
const { setOverlayVisible } = useMeasurements()
const THD_TRACE = TRACES.find((t) => t.key === 'thd')!
const historyChips = computed(() => {
  const screen = sweepOverlayScreen(props.kind)
  if (screen === null) return []
  return props.overlays
    .filter((o) => o.sweepPoints?.length && sweepOverlayScreen(o.detail.kind) === screen)
    .map((o) => {
      const i = activeOverlays.value.findIndex((a) => a.id === o.id)
      const style = i >= 0 ? styleOf(overlayRun(i), 0, THD_TRACE, isDark.value, o.id) : null
      const runKey = resultLineKey(o.id, 'run')
      return {
        id: o.id,
        name: o.detail.name,
        visible: o.visible,
        dash: style ? dashAttr(style.dash) : undefined,
        dashArray: style?.dash,
        runKey,
        dashName: sweepRunDashName(i >= 0 ? overlayRun(i) : 1, o.id, lineStyleSettings.value, lineStyleOverridesNow.value),
        overridden: lineStyleOverridesNow.value[runKey] !== undefined,
      }
    })
})

/** The legend row's grey meta at the right: what x plots and how many points the live run has. */
const legendMeta = computed(() =>
  liveDrawn.value ? `${sweepXLabel(props.xAxis)} · ${points.value.length} points · click to pin` : chartTitle.value,
)

/** Set axis opens on the window on screen -- the zoomed one when zoomed -- else the panel's. */
const setAxisSeed = ref<ZoomWindow>({ xMin: 20, xMax: 20000, yMin: 0.0001, yMax: 10 })
function seedSetAxis() {
  const y =
    props.unit === 'percent'
      ? { yMin: props.yMinPercent, yMax: props.yMaxPercent }
      : props.unit === 'sinad'
        ? { yMin: props.ySinadBottomDb, yMax: props.ySinadTopDb }
        : props.unit === 'linearity'
          ? { yMin: props.yLinearityBottomDb, yMax: props.yLinearityTopDb }
          : { yMin: props.yBottomDb, yMax: props.yTopDb }
  setAxisSeed.value = currentWindow() ?? { xMin: props.xFrom, xMax: props.xTo, ...y }
}

const CHIP =
  'inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium disabled:cursor-default'
const CHIP_ON = 'border-blue-200 bg-blue-50/60 text-neutral-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-neutral-100'
const CHIP_OFF = 'border-neutral-200 text-neutral-400 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-500 dark:hover:bg-neutral-800'
/** The sweep chart's own channel inks -- left blue, right red, as its traces and readings table. */
const CHANNEL_COLOR = ['#2563eb', '#dc2626'] as const

let plot: uPlot | null = null

// Everything baked into series/axes at construction time — uPlot has no live setter for any of it,
// so a change here has to destroy and rebuild rather than go through setData().
let plotSignature = ''
function signature(): string {
  return [
    activeChannels.value.join(','),
    activeTraces.value.map((t) => t.key).join(','),
    // Series count and colours are baked in at construction, so checking an overlay on or off has
    // to rebuild the plot the same way adding a trace does.
    activeOverlays.value.map((o) => o.id).join(','),
    props.unit,
    props.thickLines,
    props.showDataPoints,
    isDark.value,
    // Colours and dashes are baked into the series too: a change on Configuration ▸ Chart lines or a
    // legend sample rebuilds the plot, as a theme change does.
    JSON.stringify(lineStyleSettings.value),
    JSON.stringify(lineStyleOverridesNow.value),
    // The range functions above close over props and would return the new bounds on their own, but
    // uPlot only calls them on setData/setScale -- so a dropdown change has to force a rebuild to
    // be visible. A sweep is ~50 points; rebuilding costs nothing next to tracking scale updates.
    props.yMaxPercent,
    props.yMinPercent,
    props.xFrom,
    props.xTo,
    props.yTopDb,
    props.yBottomDb,
    props.ySinadTopDb,
    props.ySinadBottomDb,
    props.yLinearityTopDb,
    props.yLinearityBottomDb,
    // The whole x grid is rebuilt from a different quantity, so switching axis is a data change as
    // much as an axis one -- and the axis config itself is baked in at construction.
    props.xAxis,
    // Series labels name the method (THD vs nTHD) and are baked in too.
    thdMethod.value,
  ].join('|')
}

/**
 * The two halves of signature() that describe the *axis windows* specifically. A rebuild triggered
 * by anything else — a theme flip, a trace or overlay checkbox, thick lines — has to give the user
 * back the zoom they were looking at, exactly as SpectrumChart does across an overlay change. A
 * rebuild triggered by one of these must not: the dropdown is the user saying which window they
 * want, and reapplying the old zoom over it would make the dropdown look broken.
 *
 * The unit belongs to the y key rather than the x one: percent and dB are not two views of one
 * window (see the yMaxPercent/yTopDb prop docs), so a zoom made on one axis means nothing on the
 * other — but the frequency window is the same either way and is worth keeping across the toggle.
 */
function xWindowKey(): string {
  return `${props.xAxis}|${props.xFrom}|${props.xTo}`
}
function yWindowKey(): string {
  return `${props.unit}|${props.yMinPercent}|${props.yMaxPercent}|${props.yBottomDb}|${props.yTopDb}|${props.ySinadBottomDb}|${props.ySinadTopDb}|${props.yLinearityBottomDb}|${props.yLinearityTopDb}`
}
let plotXWindowKey = ''
let plotYWindowKey = ''

// Set by ensurePlot when a rebuild should restore the zoom that was on screen before it, consumed
// by update() right after its own setData(). It cannot be applied inside ensurePlot: uPlot defers a
// setScale, so a call made before update()'s setData just gets clobbered by the scale reapplication
// setData does synchronously — the same ordering SpectrumChart's own zoom restore needs.
type ScaleWindow = { min: number; max: number }
let pendingScaleRestore: { x: ScaleWindow | null; y: ScaleWindow | null } | null = null

/** A live scale's window, or null while it is still unset (empty construction data). */
function windowOf(scale: uPlot.Scale | undefined): ScaleWindow | null {
  return scale?.min != null && scale.max != null ? { min: scale.min, max: scale.max } : null
}

function ensurePlot() {
  const el = containerRef.value
  if (!el) return

  const next = signature()
  if (plot && plotSignature === next) return

  const nextX = xWindowKey()
  const nextY = yWindowKey()
  pendingScaleRestore = plot
    ? {
        x: plotXWindowKey === nextX ? windowOf(plot.scales.x) : null,
        y: plotYWindowKey === nextY ? windowOf(plot.scales.y) : null,
      }
    : null

  plot?.destroy()
  plotSignature = next
  plotXWindowKey = nextX
  plotYWindowKey = nextY

  const width = el.getBoundingClientRect().width || 800
  const blocks = 1 + activeOverlays.value.length // the live sweep, plus one block per overlay
  const slots = 1 + blocks * activeChannels.value.length * activeTraces.value.length
  // Same AlignedData typing wrinkle as SpectrumChart: a runtime-sized array cannot be contextually
  // typed against uPlot's tuple type. The runtime shape is correct; only the static type needs it.
  const empty = Array.from({ length: slots }, () => [] as number[]) as unknown as uPlot.AlignedData
  plot = new uPlot(buildOptions(width, chartHeight.value, isDark.value, true), empty, el)

  // uPlot's own double-click resets the x axis to the *data* extent, which on an auto:false chart
  // is whatever the zoom already shows — a no-op, and no way back out. Ours runs after it.
  plot.over.addEventListener('dblclick', resetZoom)

  // Pinning. Both listeners go on uPlot's own `over` element, which is the plot area and nothing
  // else, so a click on an axis or a label is not a click on a point.
  plot.over.addEventListener('mousedown', notePressOrigin)
  plot.over.addEventListener('click', onPlotClick)

  // Click-to-annotate, and the drag mode an armed Box needs. Re-applied on every rebuild: a fresh
  // instance carries uPlot's own defaults, so an armed chart would silently go back to zooming.
  attachAnnotationListeners(plot, annotationOverlay)
  syncBoxDragMode(plot, annotationOverlay.armedForBox.value, DRAG_RESTING)
}

/**
 * What this chart's two axes are, in annotation terms — and the case the whole quantity design
 * exists for.
 *
 * <p>Its <b>x is one of four unrelated quantities of the same point</b>: hertz on a frequency
 * sweep, and output volts, output watts or input volts on an amplitude one. A note placed against
 * watts is stored in watts, so switching the axis to volts hides it rather than redrawing it at
 * the same number in another unit — and switching back brings it out again.</p>
 *
 * <p>Its y is always stored as the distortion <b>percentage</b>, whichever unit the axis shows,
 * which is the same decision the spectrum's dBV levels make. The dB conversion is a display one,
 * and because percent is a ratio quantity a label's offset is a ratio too: a ratio in percent is a
 * constant difference in dB, so a label stays exactly where it was put across the unit switch.</p>
 */
const ANNOTATION_AXES = computed<UplotAnnotationAxes>(() => ({
  x: { quantity: props.xAxis === 'frequency' ? 'hz' : props.xAxis },
  y:
    props.unit === 'db'
      ? {
          quantity: 'pct',
          toDisplay: (percent) => percentToDb(percent),
          fromDisplay: (db) => 100 * Math.pow(10, db / 20),
        }
      : props.unit === 'sinad'
        ? {
            // The SINAD axis is the same ratio counted the other way up, so a note keeps its
            // stored percentage and lands where that figure's SINAD is.
            quantity: 'pct',
            toDisplay: (percent) => -percentToDb(percent),
            fromDisplay: (db) => 100 * Math.pow(10, -db / 20),
          }
        : props.unit === 'linearity'
          ? // A different quantity altogether: a note set here is a deviation, and is drawn on this axis only.
            { quantity: 'deviationDb' }
          : { quantity: 'pct' },
}))

const annotationOverlay = useAnnotationOverlay({
  view: () => SWEEP_ANNOTATION_VIEW,
  list: annotationList,
  armed: annotationArmed,
  numbers: () => props.annotationNumbers !== false,
  cssPlot: () => (plot ? cssAnnotationPlot(plot, ANNOTATION_AXES.value) : null),
  surface: () => plot?.over ?? null,
  overlayRect: () => (plot ? annotationOverlayRect(plot) : null),
  redraw: () => plot?.redraw(),
  onArmedChange: () => syncBoxDragMode(plot, annotationOverlay.armedForBox.value, DRAG_RESTING),
})

function onWindowMouseUp() {
  finishBoxGesture(plot, annotationOverlay, DRAG_RESTING)
}

function onWindowKeyDown(event: KeyboardEvent) {
  annotationOverlay.onWindowKeyDown(event)
}

// A redraw, never a rebuild: annotations are draw-hook state, and a rebuild throws the zoom away.
watch(
  () => [annotationList.value, props.annotationNumbers] as const,
  () => plot?.redraw(),
  { deep: true },
)

/**
 * Where the button went down, so a drag-zoom can be told from a click.
 *
 * A zoom gesture ends with a `click` on the same element, so without this every zoom would also
 * move the pin. The threshold is in CSS pixels and deliberately small: uPlot's own drag threshold
 * is a pixel, so anything bigger here would swallow a very short drag — but a hand is never
 * perfectly still on a press either, which is what the few pixels are for.
 */
const CLICK_SLOP_PX = 4
let pressOrigin: { x: number; y: number } | null = null

function notePressOrigin(event: MouseEvent) {
  pressOrigin = { x: event.clientX, y: event.clientY }
}

/**
 * A click pins the nearest measurement, moves the pin there if one is already up somewhere else,
 * or releases it when it is already on that point — the three behaviours Joost asked for, and the
 * last of them is why this compares values rather than just writing the new one. Both sides come
 * from the same `xValues` array, so the comparison is exact: there is no tolerance to tune.
 */
function onPlotClick(event: MouseEvent) {
  const origin = pressOrigin
  pressOrigin = null
  if (!plot) return
  if (origin && (Math.abs(event.clientX - origin.x) > CLICK_SLOP_PX || Math.abs(event.clientY - origin.y) > CLICK_SLOP_PX)) {
    return
  }

  // Where the click is, not where the cursor last moved (sweep/nearestOnScreen.ts).
  const x = xAtPointer(plot, event.clientX - plot.over.getBoundingClientRect().left)
  if (x == null) return

  emit('cursorPin', props.pinnedX === x ? null : x)
}

/** The x value of the point nearest a pointer `leftPx` into the plot, on screen; null off the plot or with nothing drawn. */
function xAtPointer(u: uPlot, leftPx: number): number | null {
  const xs = xValues.value
  const i = nearestIndexOnScreen(xs, leftPx, (x) => u.valToPos(x, 'x'), u.over.clientWidth)
  return i >= 0 ? (xs[i] ?? null) : null
}

/** Reapplies a zoom carried across a plot rebuild. Called after setData, never before — see pendingScaleRestore. */
function applyPendingScaleRestore() {
  const pending = pendingScaleRestore
  pendingScaleRestore = null
  if (!plot || !pending) return

  if (pending.x) plot.setScale('x', pending.x)
  if (pending.y) plot.setScale('y', pending.y)
}

/**
 * Every series' data on the shared x grid, in buildOptions' series order — live block first, then
 * one block per active overlay in the same iteration order. Null with nothing to plot. Refills
 * measuredIdxBySeries as a side effect, which buildOptions' point filter reads.
 */
function buildData(): uPlot.AlignedData | null {
  const xs = xValues.value
  if (xs.length === 0) {
    measuredIdxBySeries = []
    return null
  }

  measuredIdxBySeries = [null] // slot 0 is the x series
  const data: (number | null)[][] = [xs]
  pushSeriesData(data, xs, points.value, thdMethod.value)
  for (const overlay of activeOverlays.value) pushSeriesData(data, xs, overlay.sweepPoints ?? [], methodOf(overlay))
  return data as unknown as uPlot.AlignedData
}

function update() {
  ensurePlot()
  if (!plot) return

  const data = buildData()
  if (!data) {
    plot.setData([[]] as unknown as uPlot.AlignedData)
    // Nothing plotted, so nothing to hold a zoom against — drop it rather than reapply it to an
    // empty chart, where the next real data would arrive already zoomed into a window chosen for
    // a sweep that is gone.
    pendingScaleRestore = null
    return
  }

  plot.setData(data)
  applyPendingScaleRestore()
}

/**
 * The chart as a PNG of exactly the requested size, drawn with the light theme whatever the screen's
 * — the same arrangement as FrequencyResponseChart.exportPng, which explains it. This chart's own
 * ordering is kept: empty construction, then setData, so the x range callback seeds the axis from the
 * dropdowns (see buildOptions). The legend is the same one the SVG legend under the chart draws.
 */
async function exportPng({ width, height, captureZoom = false, primaryLabel }: ChartExportOptions): Promise<Blob> {
  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header

  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${plotHeight}px;pointer-events:none`
  document.body.appendChild(host)

  const restore = captureZoom && plot ? { x: windowOf(plot.scales.x), y: windowOf(plot.scales.y) } : null

  let u: uPlot | null = null
  try {
    const blocks = 1 + activeOverlays.value.length
    const slots = 1 + blocks * activeChannels.value.length * activeTraces.value.length
    const empty = Array.from({ length: slots }, () => [] as number[]) as unknown as uPlot.AlignedData
    u = new uPlot(buildOptions(width, plotHeight, false, false, true), empty, host)
    const data = buildData()
    if (data) u.setData(data)
    if (restore?.x) u.setScale('x', restore.x)
    if (restore?.y) u.setScale('y', restore.y)
    await nextPaint()

    const legend: ExportLegendEntry[] = legendGroupsFor(false).flatMap((group) =>
      group.entries.map((entry) => ({
        label: group.runIdx === 0 ? (primaryLabel ? `${primaryLabel} ${entry.label}` : entry.label) : `${group.name} ${entry.label}`,
        color: entry.stroke,
        dash: entry.dashArray,
      })),
    )

    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: chartTitle.value,
      legend,
    })
  } finally {
    u?.destroy()
    host.remove()
  }
}

defineExpose({ exportPng })

/**
 * Appends one channel x trace block of y arrays for a set of sweep points, aligned to `xs`.
 * Shared by the live sweep and every overlay so a stored sweep goes through the same valueOf/toY
 * conversion the running one does.
 *
 * Each series is expressed on the shared grid by interpolating between this block's own measured
 * x values (sweep/align.ts) rather than by an exact per-value lookup — a block measured on a
 * different grid than the one on screen would otherwise be all gaps except where the two grids
 * happen to collide.
 */
function pushSeriesData(data: (number | null)[][], xs: number[], sweepPoints: ThdSweepPoint[], method: ThdMethodName) {
  // Index the points once per block rather than searching per series per frequency: a stereo
  // sweep with nine traces would otherwise be O(traces x freqs x points).
  const byChannel = new Map<number, ThdSweepPoint[]>()
  for (const point of sweepPoints) {
    const list = byChannel.get(point.channel)
    if (list) list.push(point)
    else byChannel.set(point.channel, [point])
  }

  // The percent axis is logarithmic and the dB axis is linear, so a straight on-screen segment is
  // a log interpolation in the first case and a linear one in the second. Magnitude is dB-only, so
  // one flag per update covers every trace.
  const logY = props.unit === 'percent'
  const index = gridIndexByX.value

  for (const ch of activeChannels.value) {
    // Ascending grid slots this channel has a measurement at. Sorted explicitly: a running sweep
    // appends points as they are measured, and the union grid may reorder them anyway. On an
    // output-referred axis the sort is also not free -- a compressing DUT can measure a *lower*
    // output at a higher drive, so the points are not guaranteed monotonic in x.
    const channelPoints = (byChannel.get(ch) ?? []).slice().sort((a, b) => xOf(a) - xOf(b))
    const anchorIdx: number[] = []
    const anchorPoints: ThdSweepPoint[] = []
    for (const point of channelPoints) {
      const idx = index.get(xOf(point))
      if (idx === undefined) continue
      anchorIdx.push(idx)
      anchorPoints.push(point)
    }

    for (const trace of activeTraces.value) {
      const anchorValues = anchorPoints.map((p) => toY(p, trace.key, method))
      data.push(interpolateOnGrid(xs, anchorIdx, anchorValues, logY))
      // Markers belong at the measured frequencies only, and only where there is a value to mark.
      measuredIdxBySeries.push(anchorIdx.filter((_, k) => anchorValues[k] != null))
    }
  }
}

watch(points, update)
watch(
  () => signature(),
  () => update(),
)

// The line is drawn by a hook, so moving the pin needs a repaint and nothing else — redraw(false)
// skips rebuilding the series paths, which have not changed. Not part of signature(): a pin must
// not destroy and rebuild the plot, which would throw away the zoom on every click.
watch(
  () => props.pinnedX,
  () => plot?.redraw(false),
)

// Observes the container rather than the window: the column this chart sits in also changes width
// when the measurement sidebar is pinned or unpinned, which is not a window resize — measured, the
// canvas stayed at 432 px inside a column that had grown to 661 px. Same mechanism as the
// ResizeObserver in FrequencyResponseChart.
let resizeObserver: ResizeObserver | null = null
function handleResize() {
  if (plot && containerRef.value)
    plot.setSize({ width: containerRef.value.getBoundingClientRect().width, height: chartHeight.value })
}
watch(chartHeight, handleResize)

onMounted(() => {
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('keydown', onWindowKeyDown)
  resizeObserver = new ResizeObserver(handleResize)
  if (containerRef.value) resizeObserver.observe(containerRef.value)
  update()
})

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('keydown', onWindowKeyDown)
  resizeObserver?.disconnect()
  plot?.destroy()
  plot = null
})
</script>

<template>
  <!-- With `chrome` (the sweep screens in the icon-rail frame, 2026-12-09): the FFT chart card's three
       rows above the plot -- the 28 px status strip, the 44 px toolbar and the 36 px legend row
       (HANDOVER.md §2.4–2.6, §3.5). Every switch on them is emitted as `update:*`, the screen binding
       it to the same ref the rail's Display panel writes. Without it -- a report -- the old one-line
       header and the legend under the plot. -->
  <section
    ref="rootRef"
    class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800"
    :class="props.chrome ? '' : 'gap-2 p-3'"
  >
    <template v-if="props.chrome">
      <!-- STATUS STRIP: the state in its colour, the counter, a 3 px bar filling the free space, and
           the run's figures in mono at the right. -->
      <div
        class="flex h-7 shrink-0 items-center gap-2 border-b border-slate-100 px-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
        data-chart-status-strip
      >
        <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold" :class="runLook.label">
          <span class="h-[7px] w-[7px] shrink-0 rounded-full" :class="[runLook.dot, props.runTone === 'busy' ? 'animate-pulse' : '']"></span>
          <span>{{ props.runLabel }}</span>
        </span>
        <span v-if="props.runDetail" class="shrink-0 whitespace-nowrap text-[12px] text-neutral-600 dark:text-neutral-300">{{ props.runDetail }}</span>
        <span v-else-if="!hasData" class="shrink-0 whitespace-nowrap">No sweep data yet — press Run sweep.</span>
        <div
          class="h-[3px] min-w-[40px] flex-1 overflow-hidden rounded-full"
          style="background-color: var(--surface-progress)"
          role="progressbar"
          :aria-label="props.runLabel"
          :aria-valuemin="0"
          :aria-valuemax="props.runTotal || 100"
          :aria-valuenow="props.runTotal ? props.runDone : Math.round((runFraction ?? 0) * 100)"
        >
          <div class="h-full rounded-full transition-[width] duration-200" :class="runLook.fill" :style="{ width: `${(runFraction ?? 0) * 100}%` }"></div>
        </div>
        <span v-if="props.runSettings" class="min-w-0 max-w-[45%] shrink truncate font-mono text-[11.5px]" :title="props.runSettings">{{ props.runSettings }}</span>
      </div>

      <!-- TOOLBAR: the readouts at the selected point on the left, wrapping rather than scrolling;
           the view switch and the chart's actions on the right, in the handover's order. -->
      <div class="flex min-h-[44px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
        <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-sweep-readouts>
          <span
            v-for="chip in readoutChips"
            :key="chip.key"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 px-2 dark:border-neutral-700"
            :style="{ borderLeftColor: traceColor(chip.color, isDark) }"
            :title="`${chip.label}${chip.channel ? ` (${chip.channel === 'L' ? 'left' : 'right'})` : ''} at the selected point: the one being measured while a sweep runs, else the one under the cursor or pinned.`"
          >
            <span class="text-[11px] font-semibold" :style="{ color: traceColor(chip.color, isDark) }">
              <span v-if="chip.channel" :style="{ color: CHANNEL_COLOR[chip.channel === 'L' ? 0 : 1] }">{{ chip.channel }} </span>{{ chip.label }}
            </span>
            <span class="font-mono text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
            <span class="font-mono text-[11px] text-neutral-400">{{ chip.at }}</span>
          </span>
          <span v-if="readoutChips.length === 0" class="py-1.5 text-[12px] text-neutral-400 dark:text-neutral-500">
            THD, THD+N and SINAD at the selected point appear here.
          </span>
          <!-- The run's maximum output, which is the whole sweep's figure rather than the selected
               point's, so it sits after the point's chips with a rule between. -->
          <template v-if="maxOutputChips.length > 0">
            <span class="mx-0.5 h-5 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
            <span
              v-for="chip in maxOutputChips"
              :key="chip.key"
              class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 px-2 dark:border-neutral-700"
              :style="{ borderLeftColor: chip.color }"
              :title="chip.title"
              data-sweep-max-output
            >
              <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <span v-if="chip.channel" :style="{ color: CHANNEL_COLOR[chip.channel === 'L' ? 0 : 1] }">{{ chip.channel }} </span>Max
              </span>
              <span class="font-mono text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
              <span class="font-mono text-[11px] text-neutral-400">@ {{ chip.at }}</span>
            </span>
          </template>
        </div>

        <div class="flex h-[30px] shrink-0 items-center gap-1.5">
          <div class="inline-flex h-[30px] rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700" role="radiogroup" aria-label="Units">
            <button
              v-for="option in unitOptions"
              :key="option.value"
              type="button"
              role="radio"
              class="rounded-md px-2.5 text-[12.5px] font-medium"
              :class="
                props.unit === option.value
                  ? 'bg-[var(--surface-control)] font-semibold text-red-600 shadow-sm dark:text-red-400'
                  : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
              "
              :aria-checked="props.unit === option.value"
              :title="option.title"
              @click="setUnit(option.value)"
            >
              {{ option.label }}
            </button>
          </div>

          <button
            type="button"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
            :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
            title="Fits both axes to every currently-checked trace: the sweep axis to the measured span, and the distortion axis to the highest and lowest value in it."
            @click="emit('autofit')"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 20 20 4M14 4h6v6M10 20H4v-6" />
            </svg>
            Autofit
          </button>

          <ToolbarPopover label="Set axis" role="dialog" :width="300" @opened="seedSetAxis">
            <template #button="{ open, toggle }">
              <button
                type="button"
                class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-semibold"
                :class="
                  open
                    ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-950/40'
                "
                :aria-expanded="open"
                aria-haspopup="dialog"
                title="Type the distortion and x-axis window. Opens on the window on screen, so zoom first and Apply to keep a zoom."
                @click="toggle"
              >
                <ToolbarIcon name="set-axis" />
                Set axis
              </button>
            </template>
            <template #default="{ close }">
              <SweepSetAxisPopover :seed="setAxisSeed" :unit="props.unit" :x-axis="props.xAxis" @apply="applySetAxis" @autofit="emit('autofit')" @close="close" />
            </template>
          </ToolbarPopover>

          <ChartZoomControls
            icons
            :zoomed="zoomed"
            :can-go-back="canGoBack"
            reset-title="Back to the window set in the Level and x-axis panels."
            @back="zoomBack"
            @reset="resetZoom"
          />

          <ToolbarPopover label="View" role="menu" :width="260">
            <template #button="{ open, toggle }">
              <button
                type="button"
                class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200"
                :class="open ? 'border-neutral-300 bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800' : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'"
                :aria-expanded="open"
                aria-haspopup="menu"
                title="Line style and Autofit when measurement done. The same switches as the rail's Display panel."
                @click="toggle"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                  <path d="M4 6h16M4 12h16M4 18h10" />
                </svg>
                View
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </template>
            <div class="flex flex-col p-1.5" data-sweep-view-menu>
              <div class="px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Lines</div>
              <ToggleSwitch :model-value="props.thickLines" @update:model-value="setToggle('thickLines', $event)">Thick lines</ToggleSwitch>
              <ToggleSwitch :model-value="props.showDataPoints" @update:model-value="setToggle('showDataPoints', $event)">Show data points</ToggleSwitch>
              <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
              <ToggleSwitch :model-value="props.autofitOnDone" @update:model-value="setToggle('autofitOnDone', $event)">Autofit when measurement done</ToggleSwitch>
              <!-- Only where the reading exists: a level sweep of THD. The threshold is the Display panel's. -->
              <template v-if="props.maxOutput">
                <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
                <ToggleSwitch :model-value="props.showMaxOutput" @update:model-value="setToggle('showMaxOutput', $event)">
                  Maximum output at {{ maxOutputCriterionLabel(props.maxOutput) }}
                </ToggleSwitch>
              </template>
            </div>
          </ToolbarPopover>

          <ExpandToggle :target="rootRef" />
        </div>
      </div>

      <!-- LEGEND ROW: what is drawn, and the switches that draw it, as one thing. -->
      <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-sweep-legend>
        <span class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Show</span>
        <button
          v-for="ch in [0, 1]"
          :key="ch"
          type="button"
          class="flex h-[26px] w-[30px] shrink-0 items-center justify-center rounded-md border text-[12px] font-bold"
          :style="
            (ch === 0 ? props.showLeft : props.showRight)
              ? { backgroundColor: CHANNEL_COLOR[ch], borderColor: CHANNEL_COLOR[ch], color: '#ffffff' }
              : { color: CHANNEL_COLOR[ch] }
          "
          :class="(ch === 0 ? props.showLeft : props.showRight) ? '' : 'border-neutral-200 dark:border-neutral-700'"
          :aria-pressed="ch === 0 ? props.showLeft : props.showRight"
          :aria-label="ch === 0 ? 'Show the left channel' : 'Show the right channel'"
          :title="`Draws the ${ch === 0 ? 'left' : 'right'} channel's traces. Which channels are measured is the Sweep panel's Left and Right.`"
          @click="ch === 0 ? setToggle('showLeft', !props.showLeft) : setToggle('showRight', !props.showRight)"
        >
          {{ ch === 0 ? 'L' : 'R' }}
        </button>

        <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>

        <span
          v-if="props.unit === 'sinad'"
          :class="[CHIP, CHIP_ON]"
          title="The SINAD axis draws SINAD alone; switch the units back to % or dB to choose the distortion traces."
        >
          <span class="h-[3px] w-4 rounded-full" :style="{ backgroundColor: sinadSwatch }" aria-hidden="true"></span>
          SINAD
        </span>
        <span
          v-else-if="props.unit === 'linearity'"
          :class="[CHIP, CHIP_ON]"
          title="The gain-linearity axis draws the gain's deviation alone; switch the units back to % or dB to choose the distortion traces."
        >
          <span class="h-[3px] w-4 rounded-full" :style="{ backgroundColor: linearitySwatch }" aria-hidden="true"></span>
          Gain dev.
        </span>
        <template v-else>
          <span v-for="trace in legendTraces" :key="trace.key" :class="[CHIP, trace.on ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
            <LineStylePicker
              v-if="lineStyleOverrides === undefined"
              :label="LINE_ROLES[`sweep.${trace.key}`]?.label ?? trace.label"
              :color="trace.color"
              :dash="traceDash(trace.key)"
              :dash-name="traceDashName(trace.key)"
              :overridden="storedLineStyleOverrides[`sweep.${trace.key}`] !== undefined"
              @change="changeLine(`sweep.${trace.key}`, $event)"
              @reset="setOverride(`sweep.${trace.key}`, null)"
            />
            <button
              type="button"
              class="ml-1 h-full"
              :aria-pressed="trace.on"
              :title="`${trace.on ? 'Hide' : 'Draw'} ${trace.label}.`"
              @click="setToggle(trace.show, !trace.on)"
            >
              {{ trace.label }}
            </button>
          </span>
        </template>

        <template v-if="historyChips.length > 0">
          <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
          <span v-for="chip in historyChips" :key="chip.id" :class="[CHIP, chip.visible ? CHIP_ON : CHIP_OFF, 'max-w-[240px] gap-0 pl-1']">
            <LineStylePicker
              v-if="lineStyleOverrides === undefined && chip.visible"
              :label="chip.name"
              color="currentColor"
              :dash="chip.dashArray"
              :dash-name="chip.dashName"
              style-only
              :overridden="chip.overridden"
              @change="changeLine(chip.runKey, { dash: $event.dash })"
              @reset="setOverride(chip.runKey, null)"
            />
            <svg v-else width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="mx-1 shrink-0 overflow-visible">
              <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="chip.dash" />
            </svg>
            <button
              type="button"
              class="ml-1 h-full min-w-0 truncate"
              :aria-pressed="chip.visible"
              :title="`${chip.name} — a stored result on the chart, drawn in its own dash. ${chip.visible ? 'Hide' : 'Show'} it; History in the drawer adds and removes them.`"
              @click="setOverlayVisible(chip.id, !chip.visible)"
            >
              {{ chip.name }}
            </button>
          </span>
        </template>

        <!-- Only while something is pinned, and it is also the way out. -->
        <button
          v-if="props.pinnedX != null"
          type="button"
          :class="[CHIP, CHIP_ON, 'ml-1']"
          title="The readings and the Live sweep previews are held at this point, and hovering the chart no longer moves them. Click here, or the pinned line itself, to release."
          @click="clearPin"
        >
          <ToolbarIcon name="pin" />
          Pinned
        </button>

        <span class="min-w-0 flex-1 basis-0 truncate pl-2 text-right text-[11.5px] text-slate-400 dark:text-neutral-500" data-legend-meta>
          {{ legendMeta }}
        </span>
      </div>
    </template>
    <template v-else>
      <ExpandToggle class="absolute right-3 top-3" :target="rootRef" />
      <div class="min-h-6 pr-9 flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
        <span class="flex items-center gap-2">
          <span>{{ chartTitle }}</span>
          <!-- Only shown while something is pinned, and it is also the way out: the pin is released
               by clicking its own line, which is discoverable once you know it and not before. -->
          <button
            v-if="props.pinnedX != null"
            type="button"
            class="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 btn-action"
            title="The readings below and the FFT/oscilloscope previews are held at this point, and hovering the chart no longer moves them. Click here, or the pinned line itself, to release."
            @click="clearPin"
          >
            <ToolbarIcon name="pin" />
            Pinned
          </button>
        </span>
        <span class="flex items-center gap-2">
        <span v-if="!hasData">No sweep data yet — press Run sweep.</span>
        <!-- The only visible sign that the axes are no longer the window the display panel's
             dropdowns name — double-clicking the plot does the same thing, but nothing on screen
             would say so. The hint takes its place while unzoomed rather than sitting alongside it,
             so the header never carries two competing messages about the same gesture. -->
        <ChartZoomControls
          v-else-if="zoomed"
          :zoomed="zoomed"
          :can-go-back="canGoBack"
          reset-title="Back to the From/To and distortion-range window set in the display panel."
          apply-title="Write this window into the display panel's From/To and distortion-range boxes."
          @back="zoomBack"
          @apply="applyZoomToAxis"
          @reset="resetZoom"
        />
        <span v-else>Click a point to pin · drag to zoom</span>
        </span>
      </div>
    </template>
    <div class="relative" :class="[annotationArmed ? 'cursor-crosshair' : '', props.chrome ? 'px-3 pb-3' : '']">
      <div ref="containerRef" class="sweep-chart w-full"></div>
      <ChartAnnotationOverlay :controller="annotationOverlay" />
      <!-- Off-scale cue: a checked trace has a value above/below the currently visible y window. -->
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
    </div>

    <!-- Replaces uPlot's own legend, which could only draw a solid or dashed marker and so could
         never say which of the three history patterns a row belonged to. Every swatch is drawn
         from the same styleOf() that built the series, so it shows the actual line. -->
    <div v-if="hasData && !props.chrome" class="flex flex-col gap-1.5 border-t border-neutral-200 pt-2 dark:border-neutral-800">
      <div v-for="group in legendGroups" :key="group.key" class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="w-28 shrink-0 truncate text-xs text-neutral-500 dark:text-neutral-400" :title="group.name">
          {{ group.name }}
        </span>
        <span
          v-for="entry in group.entries"
          :key="entry.key"
          class="flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-300"
        >
          <svg width="20" height="6" viewBox="0 0 20 6" aria-hidden="true" class="shrink-0 overflow-visible">
            <line
              x1="0"
              y1="3"
              x2="20"
              y2="3"
              :stroke="entry.stroke"
              :stroke-width="entry.width"
              :stroke-dasharray="entry.dash"
            />
          </svg>
          {{ entry.label }}
        </span>
      </div>
    </div>

    <!-- The full reading at the selected frequency: one header, then one line per channel, and the
         same block again for every history result checked on. Replaces the label-above-value
         columns this used to be, which repeated all ten labels for each channel and again for each
         run — unreadable as a comparison, which is the only reason to show two runs at once. -->
    <!--
      Sized to fit the chart column rather than to scroll out of it, and that took two goes. Fourteen
      columns at 12 px with 16 px of padding came to 1010 px in a 693 px column; 11 px, 8 px of
      padding and no forced `whitespace-nowrap` — so "Output voltage", "Noise floor",
      "1 V (0.00 dBV)" and "498 mW (8 Ω)" break at their spaces and each column falls back to its own
      widest word — took that to 652 px, which still scrolled at any window under about 1560 px
      (reported twice, 2026-10-17). The rest is sweepReadoutLines: the columns are written on **two
      lines**, the level and noise figures above the distortion orders. The numbers themselves carry
      no spaces, so none of them can be broken; `overflow-x-auto` stays as the backstop for a very
      narrow window, where this is taller rather than wider.
    -->
    <Teleport v-if="!props.readingsTo || readingsHost" :to="readingsHost ?? 'body'" :disabled="!props.readingsTo">
    <!-- The maximum output of every run on the chart, above the selected point's readings: it is
         the whole sweep's figure, and the comparison between runs is what it is most often read for. -->
    <div v-if="maxOutputRows.length > 0 && maxOutputSpec" class="mb-3 overflow-x-auto" data-sweep-max-output-table>
      <table class="min-w-full text-[11px]">
        <thead>
          <tr class="text-neutral-400 dark:text-neutral-500">
            <th class="py-0.5 pr-2 text-left font-semibold text-neutral-600 dark:text-neutral-300" colspan="2">
              Maximum output at {{ maxOutputCriterionLabel(maxOutputSpec) }}
            </th>
            <th class="py-0.5 pr-2 text-left font-normal">Power</th>
            <th class="py-0.5 pr-2 text-left font-normal">Output</th>
            <th class="py-0.5 pr-2 text-left font-normal" title="The generator level that produced it -- the input sensitivity for this output.">Drive</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in maxOutputRows" :key="row.key" class="border-t border-neutral-100 dark:border-neutral-800" :title="row.note">
            <td class="max-w-[160px] truncate py-0.5 pr-2 text-neutral-500 dark:text-neutral-400">{{ row.run }}</td>
            <td class="py-0.5 pr-2 whitespace-nowrap" :class="row.colorClass">
              <span class="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-current align-middle"></span>{{ row.channel
              }}<span v-if="row.flagged" class="ml-0.5 text-amber-600 dark:text-amber-400">*</span>
            </td>
            <td class="py-0.5 pr-2 font-mono font-semibold text-neutral-900 dark:text-neutral-100">{{ row.power }}</td>
            <td class="py-0.5 pr-2 font-mono text-neutral-800 dark:text-neutral-100">{{ row.volt }}</td>
            <td class="py-0.5 pr-2 font-mono text-neutral-800 dark:text-neutral-100">{{ row.input }}</td>
          </tr>
          <tr v-for="row in maxOutputRows.filter((r) => r.flagged)" :key="`${row.key}-note`">
            <td colspan="5" class="pb-0.5 text-amber-600 dark:text-amber-400">* {{ row.run }}, {{ row.channel.toLowerCase() }}: {{ row.note }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div
      v-if="metricGroups.length"
      class="overflow-x-auto"
      :class="props.readingsTo ? '' : 'border-t border-neutral-200 pt-2 dark:border-neutral-800'"
      data-sweep-readings
    >
      <table class="min-w-full text-[11px]">
        <!-- One table for every run, a tbody each, rather than a table per run: a browser sizes a
             table's columns across all of its rows, so this is what makes THD sit under THD when
             the live sweep reads 22 Hz and a history result reads 90 kHz. Separate tables each
             sized their own columns and the blocks came out staggered. The run's name is a
             full-width row for the same reason — a heading outside the table would not be part of
             the column grid, and the group would drift from it.

             The two readout lines share that one grid as well, which is also why they are rows of
             one table and not two tables stacked: the channel column is then the same column on
             both, so a run's "Left" sits above its own "Left" instead of drifting from it. The
             widths they share cost a little — a column holds the wider of the two lines' cells —
             and that is the price of the one thing a split readout has to keep. -->
        <tbody v-for="group in metricGroups" :key="group.key">
          <tr v-if="group.name">
            <td
              :colspan="group.columns.length + 1"
              class="truncate pt-2 pb-0.5 text-neutral-500 dark:text-neutral-400"
              :title="group.name"
            >
              {{ group.name }}
            </td>
          </tr>
          <template v-for="(line, lineIdx) in group.lines" :key="lineIdx">
            <tr class="text-neutral-400 dark:text-neutral-500">
              <th class="py-0.5 pr-2 text-left font-normal"><span class="sr-only">Channel</span></th>
              <th
                v-for="i in line"
                :key="i"
                class="py-0.5 pr-2 text-left"
                :class="group.colors[i] ? 'font-semibold' : 'font-normal'"
                :style="group.colors[i] ? { color: group.colors[i]! } : undefined"
              >
                {{ group.columns[i] }}
              </th>
            </tr>
            <tr
              v-for="row in group.rows"
              :key="`${row.key}-${lineIdx}`"
              class="border-t border-neutral-100 dark:border-neutral-800"
            >
              <td class="py-0.5 pr-2 whitespace-nowrap" :class="row.colorClass" :title="row.suspect || undefined">
                <span class="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-current align-middle"></span>
                {{ row.label }}<span v-if="row.suspect" class="ml-0.5 text-amber-600 dark:text-amber-400">*</span>
              </td>
              <td
                v-for="i in line"
                :key="i"
                class="py-0.5 pr-2 font-mono text-neutral-800 dark:text-neutral-100"
              >
                {{ row.values[i] }}
              </td>
            </tr>
          </template>
          <!-- Once per flagged row, after both readout lines: the star beside the channel says
               which, this says why -- a tooltip alone would be invisible to a reader who does not
               hover, and the reason is the half that decides whether the figure can be used. -->
          <tr v-for="row in group.rows.filter((r) => r.suspect)" :key="`${row.key}-suspect`">
            <td :colspan="group.columns.length + 1" class="pb-1 text-amber-600 dark:text-amber-400">
              * {{ row.label }}: {{ row.suspect }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="props.readingsTo" class="text-[12px] text-neutral-500 dark:text-neutral-400">
      No readings yet. While a sweep runs they follow the point being measured; afterwards, the point under the cursor.
    </p>
    </Teleport>
  </section>
</template>

