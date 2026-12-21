<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import {
  STREAM_FLAG_ZOOMED,
  columnFreqHz,
  columnMax,
  columnMean,
  columnMin,
  type MetersFrame,
  type MultitoneFrame,
  type SpectrumFrame,
} from '../streaming/protocol'
import { useSpectrumConfig } from '../composables/useSpectrumConfig'
import { SPECTRUM_DISPLAY_KEY, useChartDisplay, type SpectrumDisplaySource } from '../composables/useChartDisplay'
import {
  CHART_EXPORT_HEADER_PX,
  composeChartPng,
  nextPaint,
  axisLabel,
  type ChartExportOptions,
  type ExportLegendEntry,
} from '../charts/exportChart'
import { useZoomBounds } from '../composables/useZoomBounds'
import { useGeneratorStimulus } from '../composables/useGeneratorStimulus'
import { useAppTheme } from '../composables/useAppTheme'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import ExpandToggle from './ExpandToggle.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import ChartZoomControls from './ChartZoomControls.vue'
import ToolbarPopover from './ToolbarPopover.vue'
import FftSetAxisPopover from './FftSetAxisPopover.vue'
import FftViewMenu from './FftViewMenu.vue'
import SpectrumLegendRow from './SpectrumLegendRow.vue'
import type { AxisWindow } from '../charts/setAxis'
import type { ZoomWindow } from '../charts/zoomHistory'
import { freqAxis } from '../freqAxis'
import { resampleColumnMax } from '../measurements/resample'
import type { OverlayEntry } from '../composables/useMeasurements'
import { fftOverlayColor, fftOverlayStyle, soleBandOverlay, spectrumAxisOverlay } from '../measurements/spectrumOverlayColors'
import { resolveLineStyle, type LineStyleOverrides, type ResolvedLineStyle } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import { overviewSpan, spanFrom } from '../measurements/overviewSpan'
import { api, type MeasurementChannel, type MeasurementDetail, type WeightingCurveResponse } from '../api/client'
import { harmonicMarkerLabel, unitAxisLabel, unitOffsetDb, unitSuffix } from '../spectrumUnits'
import { liveSensitivityMvPerPa, storedSensitivityMvPerPa } from '../microphone/splReference'
import { splMissingNote } from '../microphone/spl'
import { useUserWeighting } from '../composables/useUserWeighting'
import { exportGridTheme } from '../charts/palette'
import type { AnnotationStyle } from '../measurements/chartAnnotations'
import { SPECTRUM_ANNOTATION_VIEW } from '../charts/annotationViews'
import { useAnnotationOverlay, type AnnotationReadAt } from '../charts/useAnnotationOverlay'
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
import { peakSnapIndex } from '../measurements/spectrumPeakSnap'

const props = withDefaults(
  defineProps<{
    spectrum: Record<number, SpectrumFrame>
    meters: Record<number, MetersFrame>
    /** Each channel's multitone figure while a comb plays — its resolved gaps' highest lines are marked, the way harmonics are for a sine. */
    multitone?: Record<number, MultitoneFrame>
    /** Stored measurements loaded onto the chart, in add order — see useMeasurements.ts. */
    overlays: OverlayEntry[]
    /**
     * The run's state, for the dot, the word beside it and the 3 px line along the card's top edge.
     *
     * <p>The FFT screen has no runner — the pipeline is simply on or off — so App.vue derives these
     * four from the device status and the averager, exactly as it did while they fed a
     * MeasurementStatusBar of their own above the chart. They are props rather than a composable
     * because this chart is also rendered headlessly for a report, where there is no live run at
     * all and `idle` is the honest answer.</p>
     */
    runTone?: RunTone
    /** The word beside the dot: "Acquiring", "Single capture", "Stopped", "Idle". */
    runLabel?: string
    /** How many averages are in, out of how many are asked for. Zero total = an empty track. */
    runDone?: number
    runTotal?: number
    /** The few characters after the word — "7/7 avg". See metrics.ts's formatAveragingShort. */
    runDetail?: string | null
    /** The whole of what that shortened: the averaging mode and the record length, on the tooltip. */
    runDetailTitle?: string | null
    /**
     * The key settings at the right end of the status strip, in mono — "262 144 pts · 0.73 Hz/bin ·
     * 192 kS/s" (HANDOVER.md §2.4). Null draws nothing, which is what a report's headless render
     * passes.
     */
    runSettings?: string | null
    /**
     * The weighting in effect, as the annunciator names it ("A-weighted", "ITU-R 468 + User 1 (x)"),
     * or null when the trace is unweighted. Shown in the header and in the PNG export's title, so a
     * weighted trace is never mistaken for a flat one. See weighting.ts's weightingLabel.
     */
    weightingLabel?: string | null
    /**
     * The measurement's own line styles (charts/lineStyles.ts). Left out on screen, where the open
     * measurement's are read from the store; a report passes the stored measurement's, so it can
     * never draw the open one's.
     */
    lineStyleOverrides?: LineStyleOverrides
  }>(),
  // The report renders this chart headlessly, with no live run behind it — `idle` and an empty
  // track are the honest answer there, and a required prop would throw on the one path that has
  // nothing to pass. See the runTone block above.
  { runTone: 'idle', runLabel: 'Idle', runDone: 0, runTotal: 0, runDetail: null, runDetailTitle: null, runSettings: null },
)

/**
 * This chart's own drag-zoom, and what the Box gesture puts back when it is disarmed — one constant
 * so `cursor.drag` and `syncBoxDragMode` cannot disagree. See BoxDragResting.
 */
const DRAG_RESTING: BoxDragResting = { y: true, uni: 12 }

const emit = defineEmits<{
  /** The frequency range now on screen, or null when zoomed all the way out. */
  viewportChange: [viewport: { loFreqHz: number; hiFreqHz: number } | null]
  /** "Set axis": the zoomed window, for the display panel's From/To and dBV boxes to take on. */
  axisWindow: [window: ZoomWindow]
}>()

// Shared singleton (see useSpectrumConfig.ts) — reads whatever SpectrumConfigPanel's L/R checkboxes
// last set, so a channel that's been turned off doesn't keep showing its last frame forever (the
// spectrum stream only ever adds entries per channel, never removes a stale one).
const { config: spectrumConfig } = useSpectrumConfig()

function channelEnabledOnScreen(ch: number): boolean {
  if (!spectrumConfig.value) return true
  return ch === 0 ? spectrumConfig.value.processLeft : spectrumConfig.value.processRight
}

// Client-side "show this trace" toggles for the two live channels, driven by the checkboxes in
// the display-options column (a sibling in the layout, see ChartDisplayPanel.vue) — deliberately
// not uPlot's built-in legend-click-to-hide. That used to toggle only uPlot's own series line,
// leaving minMaxBandPlugin's band (a separate canvas draw, unaware of uPlot's per-series `show`
// flag) painted on regardless. Routing both live-line and band visibility through these two refs
// instead of two independently-toggleable mechanisms is what keeps them from drifting out of sync
// again.
//
// The screen's shared display state, or a stored measurement type's own when a report renders this
// chart headless — see SPECTRUM_DISPLAY_KEY.
const injectedDisplay = inject(SPECTRUM_DISPLAY_KEY, null)
const display: SpectrumDisplaySource = injectedDisplay ?? useChartDisplay()
// Which style the next click places, and which label's text box is open. Transient editing state,
// so it is taken from the screen's own singleton and never from an injected source -- a headless
// report render has no mouse, and the same guard as refreshWeightingCurve below says so.
const screenState = injectedDisplay === null ? useChartDisplay() : null
const annotationArmed = screenState?.annotationArmed ?? ref<AnnotationStyle | null>(null)
const {
  yTop,
  yBottom,
  xFrom,
  xTo,
  thickLines,
  showDataPoints,
  visibleL,
  visibleR,
  showMinMax,
  showPeakHold,
  showMean,
  showFftTrace,
  spectrumUnit,
  dutGainDb,
  showWeightingCurve,
  showHarmonicMarkers,
  harmonicMarkerUnit,
  annotations,
  annotationNumbers,
  activeXRange,
  resetPeakHoldTrigger,
  autofitYTrigger,
  autofitXTrigger,
  resetYDefaults,
  resetXDefaults,
} = display

// The weighting curve overlay: the weighting in effect, fetched from the server (the curves and
// the user tables live there — see /api/acquisition/weighting-curve) and drawn as a dashed line
// with its 0 dB hung WEIGHTING_CURVE_ANCHOR_DB below the top of the level range. Shape only: a
// weighting is a gain, not a level, so there is no right height for it, and a fixed one keeps it
// out of the trace's way while the range is sensible. Only the screen's own chart fetches it (a
// headless report render of a stored result would otherwise draw the *live* weighting next to a
// trace captured under another).
const WEIGHTING_CURVE_ANCHOR_DB = 20
const WEIGHTING_CURVE_COLOR = 'rgba(245, 158, 11, 0.9)'
const weightingCurve = shallowRef<WeightingCurveResponse | null>(null)
const userWeighting = useUserWeighting()
let weightingCurveRequest = 0

async function refreshWeightingCurve() {
  if (injectedDisplay !== null || !showWeightingCurve.value) {
    weightingCurve.value = null
    plot?.redraw()
    return
  }
  const request = ++weightingCurveRequest
  try {
    const curve = await api.getWeightingCurve(5, 100_000)
    if (request !== weightingCurveRequest) return
    weightingCurve.value = curve.weighted ? curve : null
  } catch {
    if (request !== weightingCurveRequest) return
    weightingCurve.value = null
  }
  plot?.redraw()
}

watch(
  () => [
    showWeightingCurve.value,
    spectrumConfig.value?.weighting?.standard,
    spectrumConfig.value?.weighting?.user1,
    spectrumConfig.value?.weighting?.user2,
    userWeighting.user1.value?.importedUtc,
    userWeighting.user2.value?.importedUtc,
  ],
  // Not immediate: `plot` is declared further down and refreshWeightingCurve touches it, so the
  // first fetch waits for onMounted.
  () => void refreshWeightingCurve(),
)

function weightingCurvePlugin(): uPlot.Plugin {
  return {
    hooks: {
      draw: [
        (u) => {
          const curve = weightingCurve.value
          if (!showWeightingCurve.value || !curve) return
          const anchorDb = yTop.value - WEIGHTING_CURVE_ANCHOR_DB
          const ctx = u.ctx
          ctx.save()
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          ctx.strokeStyle = WEIGHTING_CURVE_COLOR
          ctx.lineWidth = 1.5
          ctx.setLineDash([6, 4])
          ctx.beginPath()
          let started = false
          for (let i = 0; i < curve.freqHz.length; i++) {
            const f = curve.freqHz[i]
            if (!(f > 0)) continue
            const x = u.valToPos(f, 'x', true)
            const y = u.valToPos(anchorDb + curve.gainDb[i], 'y', true)
            if (!Number.isFinite(x) || !Number.isFinite(y)) continue
            if (started) ctx.lineTo(x, y)
            else ctx.moveTo(x, y)
            started = true
          }
          ctx.stroke()

          // The anchor: a short tick and "0 dB" at the left edge, so the curve reads as a gain
          // around that line rather than as a level.
          ctx.setLineDash([])
          const yAnchor = u.valToPos(anchorDb, 'y', true)
          ctx.beginPath()
          ctx.moveTo(u.bbox.left, yAnchor)
          ctx.lineTo(u.bbox.left + 8, yAnchor)
          ctx.stroke()
          ctx.fillStyle = WEIGHTING_CURVE_COLOR
          ctx.font = '10px ui-monospace, monospace'
          ctx.fillText('0 dB', u.bbox.left + 11, yAnchor + 3)
          ctx.restore()
        },
      ],
    },
  }
}

// The chart's unit is a per-frame constant added to every dBV value at draw time — see
// spectrumUnits.ts. A live frame carries its tick's ENBW (stamped from the noise frame); a stored
// channel carries its own, so an overlay recorded with a different window converts correctly.
// Null means the value cannot be converted (no ENBW yet under a density unit, no microphone
// sensitivity on that channel under dB SPL): that frame is skipped rather than drawn in the wrong
// unit. Under dB SPL a live frame converts with the microphone in force on its input and a stored
// channel with the sensitivity its result recorded -- see microphone/splReference.ts for why those
// are different answers.
function frameOffset(frame: SpectrumFrame): number | null {
  return unitOffsetDb(spectrumUnit.value, frame.enbwHz, dutGainDb.value, liveSensitivityMvPerPa(frame.header.channel))
}
function channelOffset(channel: MeasurementChannel, detail: MeasurementDetail): number | null {
  return unitOffsetDb(spectrumUnit.value, channel.enbwHz, dutGainDb.value, storedSensitivityMvPerPa(detail, channel.channel))
}
const channelEnabled = display.channelEnabled ?? channelEnabledOnScreen
function channelVisible(ch: number): boolean {
  return channelEnabled(ch) && (ch === 0 ? visibleL.value : visibleR.value)
}

// Fundamental/harmonic markers only mean something relative to a single fundamental tone —
// Multitone's comb and White noise have none, so the peak-bin search behind ch0.harmonics would
// just label whichever tone (or noise bin) happens to read loudest that tick.
const { kind: stimulusKind } = useGeneratorStimulus()

const CHANNEL_LABELS = ['L', 'R']
/**
 * How many series slots the live capture owns before the overlays start: x, L, R, L peak, R peak,
 * L mean, R mean. Named because three places have to agree about it and a fourth reads past it —
 * `readoutSeries` indexes the live traces directly.
 */
const LIVE_SLOTS = 7
// Color now identifies *which measurement* a trace is — the live capture, or one of up to
// MAX_VISIBLE_OVERLAYS history items (see spectrumOverlayColors.ts for the fixed palette and why
// it's fixed rather than tinted). Channel is told apart by dash instead: L solid, R dashed, the
// same split ThdSweepChart uses for its own live L/R.
// The colours and dashes themselves live in charts/lineStyles.ts (roles fft.live.*, fft.mean.*,
// fft.peakHold, fft.result.N), where Configuration ▸ Chart lines and a measurement's own legend
// chips can change them; `lineStyle` below resolves one for this chart.
const { settings: lineStyleSettings, overrides: storedLineStyleOverrides } = useLineStyles()
const lineStyleOverridesNow = computed(() => props.lineStyleOverrides ?? storedLineStyleOverrides.value)
function lineStyle(role: string, dark: boolean): ResolvedLineStyle {
  return resolveLineStyle(role, dark, lineStyleSettings.value, lineStyleOverridesNow.value)
}
/**
 * The max line's colour at a third opacity while the mean is drawn — derived from the line's own
 * colour, so the two cannot drift apart whatever it is set to. Why the max dims and stays: see the
 * `fft.mean.*` roles in charts/lineStyles.ts.
 */
function dimmed(color: string): string {
  return `${color}59`
}
// The min/max band is live-only (see minMaxBandPlugin — it never reads overlay data) and is drawn
// as a filled stroke per column rather than a uPlot series, so it can't carry a dash the way the
// line above it now does. It keeps its own two-hue blue/orange distinction rather than switching to
// the live line's colour for both, which is the only way left to tell an overlapping L band from an R band.
const CHANNEL_BAND_COLORS = ['rgba(59, 130, 246, 0.35)', 'rgba(249, 115, 22, 0.35)']
// A stored overlay's band, when it earns one, is drawn in that run's own (opaque) colour with
// this alpha instead — the live colours bake 0.35 in, and an overlay's comes from
// fftOverlayColor, which has no translucent form. A shade lighter than the live band so the
// two are still told apart where they cross.
const OVERLAY_BAND_ALPHA = 0.3
// Peak-hold: running per-bin maximum, keyed by that bin's column frequency (as broadcast — stable
// across ticks for a given FFT size/zoom window, since the server's log-decimation always picks
// the same center bin for the same range/budget). Cleared only by the Reset button (see
// resetPeakHoldTrigger) — switching FFT size etc. just leaves old keys unused rather than an
// explicit clear, since the new frequency grid won't match them anyway.
const peakHoldMaps: [Map<number, number>, Map<number, number>] = [new Map(), new Map()]
// Series layout: x, then L, R, L peak, R peak (always present, live — the peak pair just fills
// null when Peak-hold is off, same convention as an idle/hidden L or R), then two slots per
// overlay (its L and R channel, in add order) — see buildOptions and every setData call below.
// The overlay portion's
// *length* changes only when an overlay is added/removed (ensurePlot rebuilds for that, preserving
// zoom explicitly — see ensurePlot), never on a streaming tick or a visibility toggle, which is
// what keeps this from repeating the old channelCount-keyed rebuild-every-frame bug.

// uPlot draws axis labels, ticks and grid onto a canvas, so Tailwind's `dark:` classes can't reach
// them — left unset it falls back to its own near-black defaults, which are unreadable on the dark
// background. These are canvas colours, chosen to match the surrounding Tailwind neutral palette:
// neutral-400/neutral-700 on dark, neutral-600/neutral-200 on light.
const THEME = {
  dark: {
    axis: '#a3a3a3',
    grid: '#404040',
    gridWidth: 1,
    markerLine: 'rgba(234, 179, 8, 0.45)',
    markerText: 'rgba(250, 204, 21, 0.95)',
    annotationLine: 'rgba(148, 163, 184, 0.8)',
    annotationText: '#e5e5e5',
    annotationFill: 'rgba(27, 30, 35, 0.92)',
    annotationBorder: '#525252',
    annotationShadow: 'rgba(0, 0, 0, 0.55)',
  },
  light: {
    axis: '#525252',
    grid: '#e5e5e5',
    gridWidth: 1,
    markerLine: 'rgba(234, 179, 8, 0.5)',
    markerText: 'rgba(161, 98, 7, 0.95)',
    annotationLine: 'rgba(82, 82, 82, 0.75)',
    annotationText: '#171717',
    annotationFill: 'rgba(255, 255, 255, 0.93)',
    annotationBorder: '#d4d4d4',
    annotationShadow: 'rgba(15, 23, 42, 0.3)',
  },
} as const

// Canvas colours can't follow Tailwind's `dark:` classes (see THEME's own remarks above), so this
// reads the same Auto/Light/Dark state as everything else — see useAppTheme.ts.
const { isDark } = useAppTheme()
type Theme = (typeof THEME)[keyof typeof THEME]
// The screen's theme; the export builds a light plot and hands its theme in as an argument rather
// than reading this at draw time — see charts/palette.ts for why.
function currentTheme(): Theme {
  return isDark.value ? THEME.dark : THEME.light
}

const rootRef = ref<HTMLElement | null>(null)
const containerRef = ref<HTMLDivElement>()
// Fitted to the view — see charts/useResultChartHeight.ts. uPlot sizes the container itself, so a
// new height is applied through setSize, the same call a width change makes in handleResize.
//
// Nothing is reserved above the chart any more: the metrics row that used to stand there is the
// header strip inside this card since 2026-11-28, so it is part of the chart's own furniture and
// the fit — root height less the plot box — counts it without being told. That is also what keeps
// it bounded: the strip is one fixed-height row whatever is on it, where the tile row grew a line
// at a time and had to be reserved at one line of it by hand.
const chartHeight = useResultChartHeight(rootRef, containerRef)

// The run's colour, and how full the line along the top edge is. The same two functions the other
// screens' MeasurementStatusBar reads, so one state is one colour everywhere — this screen simply
// draws them as a 3 px rule across the card rather than as a track on a bar of its own.
const runLook = computed(() => runToneLook(props.runTone))
const runFraction = computed(() => progressFraction(props.runTone, props.runDone ?? 0, props.runTotal ?? 0))

const cursorReadout = ref<{ freqHz: number; dbv: number } | null>(null)

// uPlot instance is created exactly once and reused via setData()/setSize() for the component's
// whole lifetime — re-instantiating per frame is the single biggest perf mistake for a
// streaming chart like this.
let plot: uPlot | null = null
// The full-span edges, taken only from overview frames. A zoomed frame's x0/dx describe the zoom
// window, so sizing the axis from one would shrink the axis to the zoom and make zooming out
// impossible. See STREAM_FLAG_ZOOMED.
let fullLoFreqHz = 10
let fullHiFreqHz = -1
let plotNyquistHz = -1
// Axis colours are baked into the options at construction, so a theme flip is one of the few
// things that legitimately requires rebuilding the instance.
let plotIsDark = isDark.value

// The server sends min *and* max per decimated column; plotting only the max threw away half of
// what decimation deliberately preserved, and made our noise floor read as a thin line ~6 dB above
// where QuantAsylum's app draws a thick band. QA403 draws every bin, so each screen column becomes a
// vertical stroke from that column's min to its max — this reproduces that directly from the min/max
// pair rather than trying to fake it from the max alone.
//
// Drawn in `drawAxes` (fires after the grid, before the series) so the band sits above the gridlines
// and under each channel's max trace. One Path2D per channel, stroked once — 1600 columns × 2
// channels per frame is fine as a single batched path, but not as 3200 individual stroke calls.
function minMaxBandPlugin(
  getSpectrum: () => Record<number, SpectrumFrame>,
  getOverlays: () => OverlayEntry[],
  dark: boolean,
): uPlot.Plugin {
  return {
    hooks: {
      drawAxes: [
        (u) => {
          if (!showMinMax.value) return
          const spectrum = getSpectrum()
          const ctx = u.ctx
          ctx.save()

          // Clip to the plot area: a column whose min falls below the y-scale would otherwise
          // paint over the axis labels.
          ctx.beginPath()
          ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height)
          ctx.clip()

          for (let ch = 0; ch < CHANNEL_LABELS.length; ch++) {
            if (!channelVisible(ch)) continue
            const frame = spectrum[ch]
            if (!frame) continue
            const offset = frameOffset(frame)
            if (offset === null) continue

            const path = new Path2D()
            const { header } = frame
            for (let i = 0; i < header.nPoints; i++) {
              const freqHz = columnFreqHz(frame, i)
              const minDb = columnMin(frame, i) + offset
              const maxDb = columnMax(frame, i) + offset
              // Column 0 can sit at or below the log x-scale minimum, where valToPos is -Infinity.
              if (!(freqHz > 0)) continue

              const x = u.valToPos(freqHz, 'x', true)
              path.moveTo(x, u.valToPos(minDb, 'y', true))
              path.lineTo(x, u.valToPos(maxDb, 'y', true))
            }

            ctx.strokeStyle = CHANNEL_BAND_COLORS[ch]
            ctx.lineWidth = 1
            ctx.stroke(path)
          }

          // And the stored overlay's band, when it is the only one on screen — see
          // soleBandOverlay for why only then, and why it is worth drawing at all. In that run's
          // own colour rather than the live blue/orange, because here hue identifies the *run*;
          // both its channels share it, so an overlay with L and R on draws two bands the same
          // colour, which is the price of not spending hue on channel.
          const overlays = getOverlays()
          const banded = soleBandOverlay(overlays)
          if (banded) {
            ctx.globalAlpha = OVERLAY_BAND_ALPHA
            ctx.strokeStyle = fftOverlayColor(overlays, banded.id, dark, lineStyleSettings.value, lineStyleOverridesNow.value)
            ctx.lineWidth = 1

            for (let ch = 0; ch < CHANNEL_LABELS.length; ch++) {
              const channel = channelByIndex(banded.detail, ch)
              if (!channel) continue
              const offset = channelOffset(channel, banded.detail)
              if (offset === null) continue

              const path = new Path2D()
              for (const column of channel.columns) {
                if (!(column.freqHz > 0)) continue
                const x = u.valToPos(column.freqHz, 'x', true)
                path.moveTo(x, u.valToPos(column.minDbv + offset, 'y', true))
                path.lineTo(x, u.valToPos(column.maxDbv + offset, 'y', true))
              }
              ctx.stroke(path)
            }
          }

          ctx.restore()
        },
      ],
    },
  }
}

// Reporting the visible range upstream is what lets the server spend its whole column budget on
// what's actually on screen. Debounced and change-gated because uPlot fires setScale on every
// setData too (the x scale is auto:false, so setData re-applies the same min/max every frame) —
// without both guards this would emit 20 times a second saying nothing new.
let viewportTimer: ReturnType<typeof setTimeout> | undefined
// Seeded `undefined`, not NaN: NaN is what a full-span report *is* below, so seeding it meant a
// fresh plot's first report of "not zoomed" was deduplicated away as already said. It had not been
// said — the viewport is remembered per *client* on the server and this component is remounted by
// every measurement switch, so after a zoom the server went on serving the old window and the
// chart came back holding that slice alone, with no gesture left to correct it. The other half of
// the same bug is in overviewSpan.ts's spanFrom.
let lastReportedLo: number | undefined
let lastReportedHi: number | undefined

function reportViewport(u: uPlot) {
  const min = u.scales.x.min
  const max = u.scales.x.max
  if (min == null || max == null) return

  // Published before (and independently of) the server-facing viewport below: the spectrogram
  // stacked underneath has to track *every* x change, zoomed or not and debounced or not, or its
  // columns stop lining up with the spectrum's for 150 ms after each one. See useChartDisplay.ts.
  if (activeXRange.value?.min !== min || activeXRange.value?.max !== max)
    activeXRange.value = { min, max }

  if (fullHiFreqHz <= 0) return

  // Treat "essentially the whole span" as not zoomed, so nudging the edges doesn't leave the
  // server encoding a private frame that buys nothing.
  const atFullSpan = min <= fullLoFreqHz * 1.001 && max >= fullHiFreqHz * 0.999
  const lo = atFullSpan ? Number.NaN : min
  const hi = atFullSpan ? Number.NaN : max
  if (Object.is(lo, lastReportedLo) && Object.is(hi, lastReportedHi)) return

  lastReportedLo = lo
  lastReportedHi = hi

  clearTimeout(viewportTimer)
  viewportTimer = setTimeout(
    () => emit('viewportChange', atFullSpan ? null : { loFreqHz: min, hiFreqHz: max }),
    150,
  )
}

/**
 * The multitone markers: a short tick at the highest line of every resolved gap of the first drawn
 * channel, labelled with its level re the comb. Ticks from the bottom rather than full-height lines
 * — a 60-tone comb has 59 gaps, and 59 full lines would be a curtain over the trace.
 */
function drawMultitoneMarkers(u: uPlot, theme: Theme) {
  const frame = props.multitone?.[0] ?? props.multitone?.[1]
  if (!frame) return

  const ctx = u.ctx
  ctx.save()
  ctx.strokeStyle = theme.markerLine
  ctx.fillStyle = theme.markerText
  ctx.font = '10px ui-monospace, monospace'
  ctx.lineWidth = 1
  const bottom = u.bbox.top + u.bbox.height
  const tickHeight = Math.min(28, u.bbox.height * 0.12)

  let lastLabelX = -Infinity
  for (const band of frame.bands) {
    if (!band.resolved || band.highestFreqHz <= 0) continue
    const x = u.valToPos(band.highestFreqHz, 'x', true)
    if (x < u.bbox.left || x > u.bbox.left + u.bbox.width) continue

    ctx.beginPath()
    ctx.moveTo(x, bottom)
    ctx.lineTo(x, bottom - tickHeight)
    ctx.stroke()
    // Labels only where they fit: adjacent gaps at the low end are a few pixels apart on a log axis.
    if (x - lastLabelX >= 34) {
      ctx.fillText(`${band.highestDbr.toFixed(0)}`, x + 2, bottom - tickHeight - 3)
      lastLabelX = x
    }
  }

  ctx.restore()
}

/**
 * The constant this chart is adding to every dBV value right now, which is what converts a stored
 * annotation's level to the one on screen: the live frame's, an overlay's where there is no live
 * frame, and the unit's own answer where there is neither. Null when the unit cannot be converted at
 * all — which the axis spec below turns into a non-finite position, i.e. "do not draw this", exactly
 * as computeFrame skips a frame it cannot convert rather than drawing it in the wrong unit.
 */
function annotationLevelOffsetDb(): number | null {
  if (spectrumUnit.value === 'dBSPL') return annotationSplOffsetDb()
  const live = props.spectrum[0] ?? props.spectrum[1]
  if (live) return frameOffset(live)
  for (const overlay of props.overlays) {
    if (!overlay.visible) continue
    const channel = overlay.detail.channelsData[0]
    if (channel) return channelOffset(channel, overlay.detail)
  }
  return unitOffsetDb(spectrumUnit.value, undefined, dutGainDb.value)
}

/**
 * Under dB SPL the offset is per channel, and a note has none of its own to convert by — so notes are
 * read against *the* microphone: the one channel that has a sensitivity, or both where they share
 * one. Where the two inputs carry microphones of different sensitivity there is no single answer,
 * and the notes are not drawn (never drawn at the wrong height). Taken from what is on the chart,
 * in the same order as every other unit: the live frames, else the first shown stored result, else
 * the microphones in force now.
 */
function annotationSplOffsetDb(): number | null {
  let offsets: (number | null)[]
  if (props.spectrum[0] || props.spectrum[1]) {
    offsets = [0, 1].map((ch) => (props.spectrum[ch] ? frameOffset(props.spectrum[ch]!) : null))
  } else {
    const overlay = props.overlays.find((o) => o.visible && o.detail.channelsData.length > 0)
    offsets = overlay
      ? overlay.detail.channelsData.map((c) => channelOffset(c, overlay.detail))
      : [0, 1].map((ch) => unitOffsetDb('dBSPL', undefined, 0, liveSensitivityMvPerPa(ch)))
  }
  const distinct = [...new Set(offsets.filter((db): db is number => db !== null).map((db) => db.toFixed(6)))]
  return distinct.length === 1 ? Number(distinct[0]) : null
}

/**
 * What this chart's two axes are, in annotation terms: a log frequency against a level stored in
 * <b>dBV</b> whatever the axis is showing.
 *
 * <p>The y conversion is the whole reason an axis can declare one: the chart's unit is a per-frame
 * constant add (spectrumUnits.ts), so a stored annotation stays glued to its spot on the trace
 * across a unit switch and a DUT-gain edit. Under a density unit with no ENBW to convert by there is
 * no honest figure either way, and a non-finite answer is how that is said.</p>
 */
const ANNOTATION_AXES: UplotAnnotationAxes = {
  x: { quantity: 'hz' },
  y: {
    quantity: 'dbv',
    toDisplay: (dbv) => {
      const offset = annotationLevelOffsetDb()
      return offset === null ? Number.NaN : dbv + offset
    },
    fromDisplay: (plotted) => {
      const offset = annotationLevelOffsetDb()
      return offset === null ? Number.NaN : plotted - offset
    },
  },
}

/**
 * What a click records: the peak it was obviously aimed at — the same snap the cursor readout uses,
 * so the label quotes the figure the readout was showing at that moment — and the level of the trace
 * under it.
 *
 * <p>A null level means "no trace here", which the composable answers by taking the pointer's own
 * level instead; the frequency is still snapped, because clicking near the third harmonic should
 * rule exactly on it. The pointer position is unused: `cursor.idx` is where the readout is, and
 * those two must agree.</p>
 */
function readAnnotationAt(): AnnotationReadAt | null {
  const u = plot
  if (!u) return null
  const xs = u.data[0]
  const idx = u.cursor.idx
  if (idx == null || xs?.[idx] == null) return null

  const snapped = snapToPeak(u, idx)
  const freqHz = xs[snapped] as number
  const read = readoutSeries(u)
  const plotted = read?.values[snapped]
  const offset = annotationLevelOffsetDb()
  if (plotted != null && offset !== null) {
    return { x: freqHz, y: plotted - offset, channel: read?.channel ?? null }
  }
  return { x: freqHz, y: null, channel: null }
}

const annotationOverlay = useAnnotationOverlay({
  view: () => SPECTRUM_ANNOTATION_VIEW,
  list: annotations,
  armed: annotationArmed,
  numbers: () => annotationNumbers.value,
  cssPlot: () => (plot ? cssAnnotationPlot(plot, ANNOTATION_AXES) : null),
  surface: () => plot?.over ?? null,
  overlayRect: () => (plot ? annotationOverlayRect(plot) : null),
  redraw: () => plot?.redraw(),
  onArmedChange: () => syncBoxDragMode(plot, annotationOverlay.armedForBox.value, DRAG_RESTING),
  readAt: () => readAnnotationAt(),
})

/**
 * Which live series the cursor readout and a click both read: the channel that is drawn, and its
 * live line or — with `FFT data` off — its peak-hold trace, which is the only curve left under the
 * cursor then. Series layout is x, L, R, L peak, R peak, L mean, R mean (see buildOptions and
 * LIVE_SLOTS), so the live line is `1 + channel` and its peak-hold `3 + channel`.
 *
 * <p>One helper rather than two copies, because the readout and an annotation placed by clicking
 * have to agree about the level of the column they are both looking at: a label that recorded a
 * different figure from the one the readout was showing at the moment of the click would be wrong
 * about the chart it is drawn on.</p>
 *
 * <p><b>The mean slots are deliberately never read here</b>, prominent though that curve is while
 * it is on. This figure is also what a click stores in an annotation, so sourcing it from a
 * <em>display</em> toggle would make a saved note's level depend on which curve happened to be
 * showing when it was placed — two notes on one column disagreeing by the several decibels that
 * separate a maximum from a mean.</p>
 */
function readoutSeries(u: uPlot): { channel: number; values: (number | null | undefined)[] } | null {
  const channel = channelVisible(0) ? 0 : channelVisible(1) ? 1 : null
  if (channel === null) return null
  const values = u.data[(showFftTrace.value ? 1 : 3) + channel] as (number | null | undefined)[] | undefined
  return values ? { channel, values } : null
}

/** The column the cursor is obviously aimed at — see measurements/spectrumPeakSnap.ts. */
function snapToPeak(u: uPlot, idx: number): number {
  const xs = u.data[0]
  const read = readoutSeries(u)
  if (!read) return idx
  return peakSnapIndex({
    count: xs.length,
    posAt: (i) => u.valToPos(xs[i] as number, 'x', false),
    valueAt: (i) => (xs[i] == null ? null : read.values[i] ?? null),
    cursorPx: u.cursor.left ?? -1,
    startIdx: idx,
  })
}

function harmonicMarkersPlugin(theme: Theme, interactive: boolean): uPlot.Plugin {
  const drawHook = (u: uPlot) => {
    // A comb has no single fundamental to hang harmonics on; its markers are the highest line of
    // each resolved gap between tones, labelled in dBr — the multitone table's "highest above".
    if (stimulusKind.value === 'Multitone') {
      drawMultitoneMarkers(u, theme)
      return
    }
    if (stimulusKind.value !== 'Tones') return
    // The display panel's "Harmonic markers". Only the harmonic lines: a comb's gap markers above
    // are the multitone table's own reading, not harmonics of anything, and have no checkbox.
    if (!showHarmonicMarkers.value) return
    const ch0 = props.meters[0]
    if (!ch0 || ch0.harmonics.length === 0) return

    const ctx = u.ctx
    ctx.save()
    ctx.strokeStyle = theme.markerLine
    ctx.fillStyle = theme.markerText
    ctx.font = '10px ui-monospace, monospace'
    ctx.lineWidth = 1

    for (const h of ch0.harmonics) {
      if (h.freqHz <= 0) continue
      const x = u.valToPos(h.freqHz, 'x', true)
      if (x < u.bbox.left || x > u.bbox.left + u.bbox.width) continue

      ctx.beginPath()
      ctx.moveTo(x, u.bbox.top)
      ctx.lineTo(x, u.bbox.top + u.bbox.height)
      ctx.stroke()
      // The line is drawn whatever the label says: it marks where the order falls, which is the
      // half of the marker that cannot be missing. Only the text waits on a fundamental.
      const label = harmonicMarkerLabel(harmonicMarkerUnit.value, h.dbc, ch0.fundamentalDbv)
      if (label !== null) ctx.fillText(label, x + 3, u.bbox.top + 10)
    }

    ctx.restore()
  }

  // The offscreen export plot draws the markers and nothing else: no viewport to report, no zoom
  // to note, no readout to feed.
  if (!interactive) return { hooks: { draw: [drawHook] } }

  return {
    hooks: {
      draw: [drawHook],
      setSelect: [
        // The window each drag leaves behind, for the Back button -- uPlot fires this before it
        // applies the drag's own scales, so the plot still holds the window to return to.
        (u) => noteZoomGesture(u),
      ],
      setScale: [
        (u, key) => {
          if (key === 'x') {
            reportViewport(u)
            noteScaleIfReady(u)
          }
        },
      ],
      setCursor: [
        (u) => {
          const idx = u.cursor.idx
          const xs = u.data[0]
          const read = readoutSeries(u)
          if (idx == null || read === null || xs[idx] == null || read.values[idx] == null) {
            cursorReadout.value = null
            return
          }
          const snapped = snapToPeak(u, idx)
          cursorReadout.value = { freqHz: xs[snapped] as number, dbv: read.values[snapped] as number }
        },
      ],
    },
  }
}

function formatDbTick(v: number | null): string | null {
  return v == null ? null : `${v}`
}

/**
 * @param theme Which theme to build with — see currentTheme.
 * @param interactive False for the export's offscreen plot: no cursor, and none of the hooks that
 *   report the viewport, note the zoom or feed the readout.
 */
function buildOptions(
  width: number,
  height: number,
  overlays: OverlayEntry[],
  theme: Theme,
  interactive: boolean,
): uPlot.Options {
  const liveWidth = thickLines.value ? 3 : 1.5
  const overlayWidth = thickLines.value ? 2.5 : 1.25
  const points = { show: showDataPoints.value }
  // With the mean drawn, the max line steps back: the mean is then the curve being read, and two
  // lines of equal weight a few decibels apart over a noise floor is a smear rather than a
  // comparison. The max stays visible because it is what finds a spur -- see `dimmed`.
  // The export draws in the light theme whatever the screen is in -- the theme it is handed says so.
  const dark = interactive && isDark.value
  const liveL = lineStyle('fft.live.left', dark)
  const liveR = lineStyle('fft.live.right', dark)
  const meanL = lineStyle('fft.mean.left', dark)
  const meanR = lineStyle('fft.mean.right', dark)
  const peak = lineStyle('fft.peakHold', dark)
  const maxStroke = (c: string) => (showMean.value ? dimmed(c) : c)
  const series: uPlot.Series[] = [
    {},
    { label: CHANNEL_LABELS[0], stroke: maxStroke(liveL.color), width: liveWidth, dash: liveL.dash, points },
    { label: CHANNEL_LABELS[1], stroke: maxStroke(liveR.color), width: liveWidth, dash: liveR.dash, points },
    { label: `${CHANNEL_LABELS[0]} peak`, stroke: peak.color, width: 1, dash: peak.dash, points: { show: false } },
    { label: `${CHANNEL_LABELS[1]} peak`, stroke: peak.color, width: 1, dash: peak.dash && [...peak.dash], points: { show: false } },
    { label: `${CHANNEL_LABELS[0]} mean`, stroke: meanL.color, width: liveWidth, dash: meanL.dash, points },
    { label: `${CHANNEL_LABELS[1]} mean`, stroke: meanR.color, width: liveWidth, dash: meanR.dash, points },
  ]
  // Per-run color (fftOverlayStyle), not per-channel — see the comment above LIVE_SLOTS. `overlays`
  // here is ensurePlot's full, possibly-mixed-kind list; fftOverlayStyle filters to FFT-kind and
  // visible-only internally, so a stray sweep-kind entry just gets the hidden-swatch gray back
  // (harmless — its line stays null-filled regardless, same as before this change).
  for (const overlay of overlays) {
    const left = fftOverlayStyle(overlays, overlay.id, 0, dark, lineStyleSettings.value, lineStyleOverridesNow.value)
    const right = fftOverlayStyle(overlays, overlay.id, 1, dark, lineStyleSettings.value, lineStyleOverridesNow.value)
    series.push(
      { label: `${overlay.detail.name} L`, stroke: left.color, width: overlayWidth, dash: left.dash, points },
      { label: `${overlay.detail.name} R`, stroke: right.color, width: overlayWidth, dash: right.dash, points },
    )
  }

  return {
    width,
    height,
    scales: {
      // auto:false — uPlot's x scale defaults to auto-ranging from each setData() call's own
      // data, which re-fits the view to the incoming frame on every one of these (up to
      // targetFrameRateHz times a second) and silently overwrites any zoom/pan the user just did.
      // With auto:false, setData() re-applies the scale's own current min/max instead (see
      // uPlot's setData: `xsc.auto(...) ? autoScaleX() : _setScale(xScaleKey, xsc.min, xsc.max)`).
      //
      // `range` (a callback), not `min`/`max` directly: the plot is first constructed with empty
      // data (see ensurePlot below), and uPlot only ever seeds a scale's live min/max from `range`
      // — static `min`/`max` fields are read *by* the default range fn, they aren't a substitute
      // for one. With no `range` callback, the built-in log-range fn hands back [null, null] for
      // zero data, and since auto:false means nothing ever recomputes it later, the x scale would
      // stay stuck at null forever — every point maps to an invalid position and the chart never
      // draws again once real data replaces the empty construction data.
      //
      // Passing dataMin/dataMax straight through (only substituting when null) matters just as
      // much as auto:false itself: setScales() unconditionally re-derives the x-series' range by
      // calling this same fn with whatever's pending — including the exact min/max a user's drag-
      // zoom just requested via uPlot's own setScale(). A version that ignored those args and
      // always returned the fixed default (tried first) fed the zoomed request straight back into
      // range() and got the full range back, silently overriding every zoom the instant it was
      // set — the same bug as before, just moved one level down.
      //
      // **The null branch is the panel's From/To, not the full span, and that is the whole of what
      // the Frequency range dropdowns do at construction.** It is the only moment the window is
      // decided: this callback runs with nulls exactly once, on the empty construction above, and
      // after that auto:false means setData only ever feeds the scale's own current min/max back
      // through here. The watcher on [xFrom, xTo] below is a *change* handler, so a window chosen
      // while no plot existed -- which is the ordinary case, since the plot is first built by the
      // frame RUN produces -- never reached uPlot at all. Seeded at 10..Nyquist the chart then
      // reported that as its viewport, the server spent its column budget on the full span, and
      // the data span fed straight back in: self-consistent, and 10 Hz to 96 kHz whatever the
      // panel said. Reported as "when FFT starts the frequency axis does not look at the set
      // Frequency range -- it resets to about 90 kHz when Run is pressed".
      x: { time: false, distr: 3, log: 10, auto: false, range: (_u, dataMin, dataMax) => [dataMin ?? xFrom.value, dataMax ?? xTo.value] },
      // Initial range only — the dBV range fields in the display-options column (ChartDisplayPanel)
      // adjust it live afterward via the watcher below, without rebuilding the plot.
      // The arguments are passed through rather than the panel's window always handed back, which
      // is what lets a drag-zoom of the level axis survive: uPlot re-derives the scale through this
      // callback on the very commit carrying the drag's own window, so a callback that ignored them
      // fed the request back in and undid the zoom as it was made. They are null only when nothing
      // is pending, which is where the panel's dBV boxes seed the axis.
      y: { auto: false, range: (_u, min, max) => [min ?? yBottom.value, max ?? yTop.value] },
    },
    axes: [
      {
        // Ticks and labels come from freqAxis.ts, shared with the spectrogram stacked underneath so
        // the two axes agree column for column — see the reasoning there for why uPlot's own
        // log-axis ticking isn't usable once you zoom in.
        ...freqAxis(),
        ...axisLabel(true, interactive, 'Frequency (Hz)'),
        stroke: theme.axis,
        grid: { stroke: theme.grid, width: theme.gridWidth },
        ticks: { stroke: theme.grid, width: theme.gridWidth },
      },
      {
        values: (_u, vals) => vals.map(formatDbTick),
        size: 50,
        ...axisLabel(true, interactive, unitAxisLabel(spectrumUnit.value)),
        stroke: theme.axis,
        grid: { stroke: theme.grid, width: theme.gridWidth },
        ticks: { stroke: theme.grid, width: theme.gridWidth },
      },
    ],
    series,
    cursor: interactive
      ? {
          points: { show: false },
          // Both axes since 2026-10-18 (Joost: "make the level axis draggable too"): a spectrum is
          // read as much down the level axis as along the frequency one, and the dBV boxes in the
          // rail were the only way to narrow it. `uni` makes a drag unidirectional unless it is a
          // real box -- under 12 px in one direction zooms the other across its full span -- so the
          // frequency-only gesture this chart has always had still costs nothing. The armed box
          // gesture is unaffected: syncBoxDragMode turns `uni` off while it is armed, so a region
          // still sweeps a true rectangle, and puts DRAG_RESTING back afterwards.
          drag: { x: true, ...DRAG_RESTING },
        }
      : { show: false },
    // uPlot's built-in legend doubles as a click-to-hide-series control — that's what caused a
    // channel's band to keep drawing after its line was hidden (the band plugin didn't know about
    // uPlot's internal per-series `show`). Visibility is now this component's own checkboxes
    // (live L/R) and the overlay list (each stored trace), both driving null-fill instead of
    // uPlot's `show`, so there's exactly one place that decides what's visible.
    legend: { show: false },
    plugins: [
      minMaxBandPlugin(() => props.spectrum, () => props.overlays, dark),
      harmonicMarkersPlugin(theme, interactive),
      weightingCurvePlugin(),
      annotationsPlugin(annotationOverlay, ANNOTATION_AXES, () => theme, interactive),
    ],
  }
}

// The wire payload interleaves (freqHz,min,max) per column. The uPlot series is the max — it never
// misses a harmonic spike the way a mean would (see docs/tonebench-stack-spec.md §3.1) — and it is
// what the legend and cursor readout report. The min is drawn by minMaxBandPlugin above rather than
// as a second series, which keeps one legend row per channel and the cursor on the trace people
// actually read values off.
// freqHz comes from the server per-column (never reconstructed from a spacing formula — see
// streaming/protocol.ts for why that was tried and broke at small FFT sizes).
function freqTrace(frame: SpectrumFrame, nPoints: number): Float64Array {
  const out = new Float64Array(nPoints)
  for (let i = 0; i < nPoints; i++) out[i] = columnFreqHz(frame, i)
  return out
}

/** The column maxima in the chart's unit — `offset` is frameOffset's, already known to be non-null. */
function maxTrace(frame: SpectrumFrame, nPoints: number, offset: number): Float64Array {
  const out = new Float64Array(nPoints)
  for (let i = 0; i < nPoints; i++) out[i] = columnMax(frame, i) + offset
  return out
}

/**
 * The column means in the chart's unit, or null on a frame that carries none.
 *
 * <p>This is the curve a published noise graph wants: a column's bins averaged in power, which is
 * the level the noise-density readout reports, where maxTrace above is a maximum and sits above
 * it — by 2 to 4 dB on a noise floor, more at the right-hand end where a column stands for
 * hundreds of bins. On a <em>tone</em> it reads far below the peak, which is correct and
 * surprising: a tone is a handful of bins out of a column's hundreds.</p>
 */
function meanTrace(frame: SpectrumFrame, nPoints: number, offset: number): Float64Array | null {
  if (!frame.hasMeans) return null
  const out = new Float64Array(nPoints)
  for (let i = 0; i < nPoints; i++) out[i] = (columnMean(frame, i) ?? 0) + offset
  return out
}

/** Folds this tick's column maxima into the running per-bin peak-hold map — see peakHoldMaps. */
function updatePeakHold(map: Map<number, number>, frame: SpectrumFrame): void {
  const { header } = frame
  for (let i = 0; i < header.nPoints; i++) {
    const freqHz = columnFreqHz(frame, i)
    const maxDb = columnMax(frame, i)
    const prev = map.get(freqHz)
    if (prev === undefined || maxDb > prev) map.set(freqHz, maxDb)
  }
}

/**
 * The peak-hold map resampled onto the active x grid — a plain lookup, not resample()'s
 * interpolation, since a bin the map hasn't seen yet (a fresh key from a just-changed zoom/FFT
 * size) has no peak to interpolate from; it just stays null until this tick's updatePeakHold has
 * a chance to populate it.
 */
function peakTrace(map: Map<number, number>, xs: Float64Array | number[], offset: number): (number | null)[] {
  const out = new Array<number | null>(xs.length)
  for (let i = 0; i < xs.length; i++) {
    const v = map.get(xs[i])
    // The maps hold dBV (what the frames carry); the unit is applied on the way out, like the
    // live trace's, so a unit switch does not need the maps rebuilt -- the owner clears them anyway.
    out[i] = v === undefined ? null : v + offset
  }
  return out
}

// Deliberately not keyed on the frame's point count or on channelCount: nothing in buildOptions
// depends on either, and including the point count meant a zoom window with fewer bins than
// columns tore the plot down and rebuilt it — losing the very zoom that produced the frame.
// setData handles a changing length by itself.
//
// The overlay list *does* rebuild the plot (its series count is baked into buildOptions, unlike
// L/R which are always present) — on an explicit add/remove, and now also on a visibility toggle:
// fftOverlayColor's color assignment is a *position among the currently visible* FFT overlays (see
// its own comment for why), so showing or hiding one can change what color every other visible one
// should draw in, and that's baked into the series at construction the same as the color itself.
// None of this happens per streaming tick, so it's rare enough that the rebuild cost doesn't
// matter. What does matter is not silently discarding the user's zoom every time they add one more
// overlay to compare — the min/max is saved before destroy and reapplied after, same idea as
// resetZoom below just round-tripped through a rebuild instead of a click.
let plotOverlaySignature = ''
function overlaySignature(overlays: OverlayEntry[]): string {
  return overlays.map((o) => `${o.id}:${o.visible ? 1 : 0}`).join(',')
}
// Set by ensurePlot when a rebuild needs to reapply the zoom the user had before it; consumed by
// update() right after its own setData() call. It can't be applied inside ensurePlot itself: uPlot
// defers a setScale() call's effect (confirmed live — reading u.scales.x right after setScale still
// showed the pre-call value), so calling it before update()'s subsequent setData() just gets that
// deferred change clobbered by setData()'s own scale reapplication, which runs synchronously.
let pendingZoomRestore: { min: number; max: number } | null = null
// Thick-lines/show-data-points are baked into each series at construction (uPlot has no live
// setter for stroke width or point visibility), so — like the overlay signature above — a change
// has to go through the same destroy/recreate ensurePlot already does for those, not a setData.
let plotStyleKey = ''
function styleKey(): string {
  // The unit is in the axis label, which is baked into the options: a switch rebuilds the plot.
  //
  // `showMean` is here and `showMinMax`/`showPeakHold` are deliberately not: those two only gate a
  // canvas draw or a null-fill, where this one changes buildOptions itself -- the max line's
  // stroke dims while the mean is drawn. A flag that changes the options but is missing from this
  // key ticks and does nothing until something else happens to rebuild.
  //
  // The line styles are baked into the series the same way, so both stores are in the key: a colour
  // changed on the configuration page or a legend chip rebuilds the plot rather than waiting.
  return `${thickLines.value}|${showDataPoints.value}|${spectrumUnit.value}|${showMean.value}|${JSON.stringify(lineStyleSettings.value)}|${JSON.stringify(lineStyleOverridesNow.value)}`
}

// nyquistHz is a rebuild *key*, not something buildOptions reads any more — the x window comes
// from the panel now, and nothing else in the options depends on the analysed span. It is kept
// because a sample-rate change is still a change of what the plot is drawing, and the rebuild is
// rare, cheap and round-trips the current window through savedScale.
function ensurePlot(nyquistHz: number, overlays: OverlayEntry[]) {
  const el = containerRef.value
  if (!el) return

  const signature = overlaySignature(overlays)
  const style = styleKey()
  if (plot && plotNyquistHz === nyquistHz && plotIsDark === isDark.value && plotOverlaySignature === signature && plotStyleKey === style)
    return

  const savedScale = plot ? { min: plot.scales.x.min, max: plot.scales.x.max } : null
  plot?.destroy()
  const width = el.getBoundingClientRect().width || 800
  // Same AlignedData-typing wrinkle as setData below: a literal tuple like `[[], [], []]` gets
  // contextually typed against uPlot's tuple type, but a dynamically-sized array built via
  // Array.from can't be, since its length (and therefore its tuple shape) isn't known until
  // runtime. The runtime shape is fine — every slot is a plain empty array — only the static type
  // needs the assertion.
  const dataSlots = LIVE_SLOTS + overlays.length * 2
  const emptyData = Array.from({ length: dataSlots }, () => [] as number[]) as unknown as uPlot.AlignedData
  plot = new uPlot(buildOptions(width, chartHeight.value, overlays, currentTheme(), true), emptyData, el)

  // uPlot's own double-click handler calls autoScaleX(), which fits the axis to the *data* extent.
  // While a zoomed frame is on screen that extent is the zoom window, so its reset would be a
  // no-op and there'd be no way back out. Ours runs after it (added later on the same element) and
  // restores the real full span.
  plot.over.addEventListener('dblclick', resetZoom)

  // Click-to-annotate. Both listeners are no-ops unless the Annotations panel has armed the chart
  // (see onPlotClick), so an unarmed plot behaves exactly as it did before they existed — uPlot's
  // own cursor drag and the reset above are untouched.
  attachAnnotationListeners(plot, annotationOverlay)

  // A rebuild (theme, overlay count, style key) hands back a fresh instance carrying uPlot's own
  // defaults, so an armed chart would silently go back to zooming on the next drag.
  syncBoxDragMode(plot, annotationOverlay.armedForBox.value, DRAG_RESTING)

  pendingZoomRestore = savedScale && savedScale.min != null && savedScale.max != null ? { min: savedScale.min, max: savedScale.max } : null

  plotNyquistHz = nyquistHz
  plotIsDark = isDark.value
  plotOverlaySignature = signature
  plotStyleKey = style
}

/**
 * "Not zoomed" here means "showing the data's own full span" — resetZoom restores fullLoFreqHz/
 * fullHiFreqHz, not the display panel's From/To (unlike the sweep and response charts). Y is never
 * actually draggable (no `drag.y` below), so its half of the check is trivially always true; it's
 * still supplied so useZoomBounds has one consistent shape across all three charts.
 */
const { zoomed, noteScale, resetZoom: resetZoomToFullSpan, noteZoomGesture, zoomBack, currentWindow, canGoBack } = useZoomBounds(
  () => plot,
  () => ({ xMin: fullLoFreqHz, xMax: fullHiFreqHz, yMin: yBottom.value, yMax: yTop.value }),
)

function resetZoom() {
  if (fullHiFreqHz > 0) resetZoomToFullSpan()
}

/** "Set axis": hands the window on screen up, for the display panel's own boxes to take it on. */
function applyZoomToAxis() {
  const w = currentWindow()
  if (w) emit('axisWindow', w)
}

/**
 * What the Set axis popover opens on: the window on screen, which is the zoom when there is one —
 * so zooming and then opening Set axis is how a zoom is kept, the job the old "write this window
 * into the panel" button did. Taken when it opens, not watched: the boxes are the user's from then.
 */
const setAxisSeed = ref<AxisWindow>({ top: 0, bottom: -100, fromHz: 10, toHz: 20000 })
function seedSetAxis() {
  const w = zoomed.value ? currentWindow() : null
  setAxisSeed.value = w
    ? { top: w.yMax, bottom: w.yMin, fromHz: w.xMin, toHz: w.xMax }
    : { top: yTop.value, bottom: yBottom.value, fromHz: xFrom.value, toHz: xTo.value }
}

/** "10 Hz", "50 kHz", "1.5 kHz": an axis end as the legend row's meta writes it. */
function axisHz(hz: number): string {
  const short = (v: number) => String(Number(v.toPrecision(3)))
  return hz >= 1000 ? `${short(hz / 1000)} kHz` : `${short(hz)} Hz`
}

/** The legend row's grey meta: the unit and the frequency window the panel asks for. */
const legendMeta = computed(() => {
  const base = `${unitSuffix(spectrumUnit.value)} · ${axisHz(xFrom.value)} – ${axisHz(xTo.value)}`
  if (spectrumUnit.value !== 'dBSPL') return base
  // Under dB SPL a live channel with no microphone sensitivity is not drawn; say so here, where the
  // unit is, or the missing trace reads as a dead input.
  const missing = splMissingNote(
    [liveSensitivityMvPerPa(0), liveSensitivityMvPerPa(1)],
    [0, 1].map((ch) => Boolean(props.spectrum[ch]) && channelVisible(ch)),
  )
  return missing ? `${base} · ${missing}` : base
})
const legendCursor = computed(() =>
  cursorReadout.value
    ? `${cursorReadout.value.freqHz.toFixed(1)} Hz · ${cursorReadout.value.dbv.toFixed(1)} ${unitSuffix(spectrumUnit.value)}`
    : null,
)


/** Guards noteScale the same way resetZoom guards its own reset -- before a real span is known, fullHiFreqHz is a placeholder and would read as a bogus zoom. */
function noteScaleIfReady(u: uPlot) {
  if (fullHiFreqHz > 0) noteScale(u)
}


// Annotations: placing, dragging, resizing and editing all live in
// charts/useAnnotationOverlay.ts, which every annotated chart shares. What stays here is the two
// things only this chart can answer -- its axis spec and what a click reads off its traces, both
// above -- plus the window listener below, which needs this plot's own `select` rectangle.

/**
 * Finishes a box gesture on a bubble-phase `mouseup` on `window`. Both halves of that are
 * load-bearing and the reasons are in finishBoxGesture; the listener is bound here because it is
 * this component that owns the uPlot instance.
 */
function onWindowMouseUp() {
  finishBoxGesture(plot, annotationOverlay, DRAG_RESTING)
}

function nullFill(n: number): (number | null)[] {
  return new Array<number | null>(n).fill(null)
}

/** An overlay's stored channel by index (0=L, 1=R) — absent when that channel wasn't captured (e.g. a single-channel result). */
function channelByIndex(detail: OverlayEntry['detail'], ch: number): MeasurementChannel | undefined {
  return detail.channelsData.find((c) => c.channel === ch)
}

/** A stored channel's own frequency axis, for use as the active x grid when nothing is streaming. */
function channelFreqs(channel: MeasurementChannel): Float64Array {
  return Float64Array.from(channel.columns, (c) => c.freqHz)
}

/**
 * A stored channel as a resample()-ready trace. maxDbv only, matching what the live series plots
 * (the max, not the full min/max band — minMaxBandPlugin stays live-only, see its own remarks;
 * a band per stored trace would make a four-trace comparison unreadable).
 */
function toTrace(channel: MeasurementChannel, offset: number) {
  return { freqHz: channel.columns.map((c) => c.freqHz), value: channel.columns.map((c) => c.maxDbv + offset) }
}

/**
 * Highest/lowest dBV across whatever is actually plotted right now — visible live channels plus
 * visible overlays — for the dBV range "Autofit" button. Reads straight from the same sources
 * update() draws from, not from uPlot's own data (which nulls out hidden series rather than
 * omitting them, and would need unpacking back out of the flat setData arrays).
 */
function computeYExtent(): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity

  function consider(v: number) {
    if (!Number.isFinite(v)) return
    if (v > max) max = v
    if (v < min) min = v
  }

  for (let ch = 0; ch < 2; ch++) {
    if (!channelVisible(ch)) continue
    const frame = props.spectrum[ch]
    if (!frame) continue
    const offset = frameOffset(frame)
    if (offset === null) continue
    const { header } = frame
    for (let i = 0; i < header.nPoints; i++) consider(columnMax(frame, i) + offset)
  }

  for (const overlay of props.overlays) {
    if (!overlay.visible) continue
    for (const ch of [0, 1]) {
      const channel = channelByIndex(overlay.detail, ch)
      if (!channel) continue
      const offset = channelOffset(channel, overlay.detail)
      if (offset === null) continue
      for (const c of channel.columns) consider(c.maxDbv + offset)
    }
  }

  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
}

/**
 * Whether a visible live channel or overlay has a plotted point, within the current frequency
 * window, above or below the current dBV window — the cue that there is real data off the top or
 * bottom of the chart. Unlike computeYExtent (which the Autofit button uses and deliberately reads
 * the whole span), this is scoped to what's actually in view on the frequency axis.
 */
const outOfRange = computed(() => {
  let above = false
  let below = false

  function consider(freqHz: number, min: number, max: number) {
    if (freqHz < xFrom.value || freqHz > xTo.value) return
    if (Number.isFinite(max) && max > yTop.value) above = true
    if (Number.isFinite(min) && min < yBottom.value) below = true
  }

  for (let ch = 0; ch < 2; ch++) {
    if (!channelVisible(ch)) continue
    const frame = props.spectrum[ch]
    if (!frame) continue
    const offset = frameOffset(frame)
    if (offset === null) continue
    const { header } = frame
    for (let i = 0; i < header.nPoints; i++)
      consider(columnFreqHz(frame, i), columnMin(frame, i) + offset, columnMax(frame, i) + offset)
  }

  for (const overlay of props.overlays) {
    if (!overlay.visible) continue
    for (const ch of [0, 1]) {
      const channel = channelByIndex(overlay.detail, ch)
      if (!channel) continue
      const offset = channelOffset(channel, overlay.detail)
      if (offset === null) continue
      for (const c of channel.columns) consider(c.freqHz, c.minDbv + offset, c.maxDbv + offset)
    }
  }

  return { above, below }
})

/** The Frequency range "Autofit" target's upper edge — a fixed step above the current sample
 * rate's Nyquist frequency, not a true data-driven autofit (unlike the dBV range button): 48 kHz
 * -> 25 kHz, 96 kHz -> 50 kHz, 192 kHz -> 100 kHz, 384 kHz -> 200 kHz, and reasonable buckets for
 * anything else. The 384 kHz arm is not optional decoration: without it Autofit at that rate shows
 * 0-100 kHz of a 0-192 kHz band, which on screen is indistinguishable from the sample rate not
 * having applied at all. */
function autofitFreqToFor(sampleRateHz: number): number {
  if (sampleRateHz <= 48000) return 25000
  if (sampleRateHz <= 96000) return 50000
  if (sampleRateHz <= 192000) return 100000
  return 200000
}

watch(autofitYTrigger, () => {
  const extent = computeYExtent()
  if (extent) {
    // +10/-10 headroom, then rounded out to the nearest multiple of 10 (up for Top, down for
    // Bottom) so the range lines up with the Top/Bottom fields' own step-10 spinners.
    yTop.value = Math.ceil((extent.max + 10) / 10) * 10
    yBottom.value = Math.floor((extent.min - 10) / 10) * 10
  } else {
    resetYDefaults()
  }
})

watch(autofitXTrigger, () => {
  if (fullHiFreqHz > 0) {
    xFrom.value = 10
    xTo.value = autofitFreqToFor(fullHiFreqHz * 2)
  } else {
    resetXDefaults()
  }
})

/** What one tick draws: the full span the axis is sized from, and every series on the active x grid, in buildOptions' order. */
interface FrameData {
  fullLoFreqHz: number
  fullHiFreqHz: number
  data: uPlot.AlignedData
}

/**
 * The plot's data for the current props, or null when there is nothing to draw — no live frame and
 * no overlay to fall back to. Shared by update() and the export, so the PNG is exactly this tick.
 * The full span carries over from the previous call for a zoomed frame, which only describes its
 * window; peak-hold folds this tick's columns into the running maps as a side effect (a maximum,
 * so calling it twice for one tick is harmless).
 */
function computeFrame(): FrameData | null {
  const ch0 = props.spectrum[0]
  const ch1 = props.spectrum[1]
  // The frame that drives the x grid this tick — L when it's being processed, otherwise R. A
  // measurement with only Right enabled (SpectrumConfigPanel's Left checkbox off) never populates
  // spectrum[0] at all, so gating everything below on ch0 specifically left the chart permanently
  // on "Waiting for data…" while Spectrogram/Oscilloscope (which have no such L-only assumption) kept
  // working off the very same stream.
  const primary = ch0 ?? ch1
  // The overlay the x grid falls back to when nothing is streaming — deliberately not `overlays[0]`,
  // see spectrumAxisOverlay for what that cost.
  const firstOverlayEntry = spectrumAxisOverlay(props.overlays)
  const firstOverlay = firstOverlayEntry?.detail
  const firstOverlayChannel = firstOverlay && (channelByIndex(firstOverlay, 0) ?? channelByIndex(firstOverlay, 1))

  if (!primary && !firstOverlayChannel) return null

  // Only an overview frame describes the whole spectrum; a zoomed one describes the zoom window.
  // The axis must always be built from the former, or zooming would redefine "fully zoomed out".
  // With no live data at all (viewing loaded overlays before ever streaming), fall back to the
  // first overlay — recomputed every call, so switching overlays re-fits it.
  let lo = fullLoFreqHz
  let hi = fullHiFreqHz
  if (primary) {
    // `spanFrom` rather than "overview frames only", because this plot's span is its own: the two
    // module-level edges above are reset by every remount, and switching measurement away and back
    // remounts this component. With only a zoomed frame in the store at that moment — which is the
    // ordinary state of a stopped capture, see ResendRetainedTo — refusing its span left the chart
    // with nothing to scale to and it drew its empty state over a capture it was holding. The band
    // kept being painted, since minMaxBandPlugin reads the frames and not the plot's data.
    ;({ lo, hi } = spanFrom(
      { lo, hi },
      { lo: primary.loFreqHz, hi: primary.hiFreqHz },
      (primary.header.flags & STREAM_FLAG_ZOOMED) !== 0,
    ))
  } else if (firstOverlayEntry && firstOverlayChannel) {
    // `spectrumWindow` is the overlay's STREAM_FLAG_ZOOMED. The rule, and the request loop that
    // not applying it here produced, are written out in overviewSpan -- which is where it lives so
    // it can be tested, nothing in a .vue being testable here.
    ;({ lo, hi } = overviewSpan({ lo, hi }, firstOverlayChannel.columns, firstOverlayEntry.spectrumWindow))
  }

  if (hi <= 0) return null

  // The active x grid: whichever of L/R is actually streaming (L preferred when both are, matching
  // the original single-channel assumption everywhere else in this file), otherwise the first
  // overlay's — everything else gets resampled onto this, since uPlot draws one x array per plot.
  // See measurements/resample.ts.
  const xs = primary ? freqTrace(primary, primary.header.nPoints) : channelFreqs(firstOverlayChannel!)
  const nPoints = xs.length

  // Only real data for channels actually streaming, enabled, and toggled visible — an idle,
  // disabled, or hidden channel must not show up as a phantom trace (idle: single-channel
  // acquisition; disabled: the Acquisition panel's L/R checkbox turned off, but the stream record
  // for it never gets cleared — see useSpectrumStream.ts; hidden: this component's own L/R
  // checkboxes, see channelVisible). Everything else fills with null rather than being omitted:
  // the series themselves are always present (see buildOptions), only their data varies per tick.
  const ch0Offset = ch0 ? frameOffset(ch0) : null
  const ch1Offset = ch1 ? frameOffset(ch1) : null
  // `showFftTrace` hides these two lines here; the min/max band is drawn by minMaxBandPlugin off the
  // frames themselves, and goes with them because useChartDisplay's watcher clears `showMinMax` at
  // the same time — one checkbox, both halves of the same capture. Peak-hold below is deliberately
  // not gated on it: leaving that trace legible on its own is the point of the toggle.
  const left = showFftTrace.value && ch0 && channelVisible(0) && ch0Offset !== null ? maxTrace(ch0, ch0.header.nPoints, ch0Offset) : nullFill(nPoints)

  // R can only be drawn when it was decimated over the same span as whatever xs came from (the
  // one frame after a zoom where L has already switched and R has not, is the case this guards).
  // When R is itself the primary (xs) source — L not being processed — it's trivially comparable
  // to itself, so the ch0 side of the check is skipped rather than required.
  const rComparable =
    ch1 && channelVisible(1) && ch1.header.nPoints === nPoints && ch1Offset !== null &&
    (!ch0 || (ch1.header.flags & STREAM_FLAG_ZOOMED) === (ch0.header.flags & STREAM_FLAG_ZOOMED))
  const right = showFftTrace.value && rComparable ? maxTrace(ch1!, ch1!.header.nPoints, ch1Offset!) : nullFill(nPoints)

  // The per-column mean, on the same gates as the max line above it -- it is the same capture read
  // a second way, so a channel that is idle, disabled or hidden has no mean either. A frame from
  // before the means existed (or a preview frame, which carries none) null-fills, so the curve is
  // simply absent rather than drawn at zero.
  const leftMean =
    showMean.value && showFftTrace.value && ch0 && channelVisible(0) && ch0Offset !== null
      ? meanTrace(ch0, ch0.header.nPoints, ch0Offset) ?? nullFill(nPoints)
      : nullFill(nPoints)
  const rightMean =
    showMean.value && showFftTrace.value && rComparable
      ? meanTrace(ch1!, ch1!.header.nPoints, ch1Offset!) ?? nullFill(nPoints)
      : nullFill(nPoints)

  // Peak-hold: fold this tick's columns into the running maps (only while enabled — leaving it off
  // is how a user keeps yesterday's peak run from bleeding into today's), then read the maps back
  // out onto the same x grid as everything else. Gated the same way as left/right above (visible,
  // channel present) so a hidden or idle channel's peak trace disappears along with its live one.
  if (showPeakHold.value) {
    if (ch0 && channelVisible(0)) updatePeakHold(peakHoldMaps[0], ch0)
    if (rComparable) updatePeakHold(peakHoldMaps[1], ch1!)
  }
  const leftPeak = showPeakHold.value && ch0 && channelVisible(0) && ch0Offset !== null ? peakTrace(peakHoldMaps[0], xs, ch0Offset) : nullFill(nPoints)
  const rightPeak = showPeakHold.value && rComparable ? peakTrace(peakHoldMaps[1], xs, ch1Offset!) : nullFill(nPoints)

  // Passed to setData as a literal rather than being accumulated in a pre-typed local array:
  // uPlot's AlignedData permits a TypedArray x with y-series that are TypedArray *or*
  // (number|null)[], but only through its tuple form. Annotating an intermediate array collapses
  // that to a plain union-element array, which matches neither branch — and `vue-tsc -b` (what
  // `npm run build` runs) rejects it even though a bare `vue-tsc --noEmit` lets it through.
  //
  // The 1-arg setData is also deliberate: passing resetScales=false looks like the way to stop
  // zoom-reset (see the x scale's `auto:false` above for the actual fix), but in this uPlot build
  // setData()'s commit() — the call that actually repaints the canvas — only runs inside the same
  // `if (_resetScales !== false)` branch as the scale reset. Passing false skips both: the chart
  // would freeze on frame one and never draw again.
  const overlayData = props.overlays.flatMap((overlay) => {
    const chL = channelByIndex(overlay.detail, 0)
    const chR = channelByIndex(overlay.detail, 1)
    const offL = chL ? channelOffset(chL, overlay.detail) : null
    const offR = chR ? channelOffset(chR, overlay.detail) : null
    return [
      // Max per column, not interpolation: a one-bin harmonic between two live columns otherwise
      // reads the noise either side of it -- see resampleColumnMax.
      overlay.visible && chL && offL !== null ? resampleColumnMax(toTrace(chL, offL), xs) : nullFill(nPoints),
      overlay.visible && chR && offR !== null ? resampleColumnMax(toTrace(chR, offR), xs) : nullFill(nPoints),
    ]
  })
  return { fullLoFreqHz: lo, fullHiFreqHz: hi, data: [xs, left, right, leftPeak, rightPeak, leftMean, rightMean, ...overlayData] }
}

/**
 * The chart with nothing in it: axes on the panel's own frequency and level windows, and no trace
 * between them. This is the state before the very first frame of a session and after the Clear
 * button, and it used to *destroy* the plot — which left the panel collapsed to its title row, so
 * an FFT screen that had not been run yet was three header strips rather than three charts and
 * pressing RUN made the whole column jump. Destroying was right about one thing, and that half is
 * kept: whatever the last setData painted must not stay on the canvas, so every series is emptied
 * rather than simply left alone.
 *
 * The span is the panel's From/To, because there is no data to have a span of its own — which is
 * also what the x scale's `range` callback falls back to, so the two agree and `zoomed` reads
 * false on an untouched chart. Any zoom saved across a rebuild is dropped for the same reason:
 * there is nothing left to be zoomed into.
 */
/** Whether what is on the canvas is the empty state — see the [xFrom, xTo] watcher, its one reader. */
let showingEmpty = false

function drawEmpty() {
  showingEmpty = true
  fullLoFreqHz = xFrom.value
  fullHiFreqHz = xTo.value
  ensurePlot(fullHiFreqHz, props.overlays)
  if (!plot) return
  // Same AlignedData-typing wrinkle as ensurePlot's own empty construction — see its comment.
  const dataSlots = LIVE_SLOTS + props.overlays.length * 2
  plot.setData(Array.from({ length: dataSlots }, () => [] as number[]) as unknown as uPlot.AlignedData)
  pendingZoomRestore = null
}

function update() {
  const frame = computeFrame()

  // Nothing to draw — no live frame and no overlay to fall back to (the Clear button, or before
  // the very first frame ever arrives).
  if (!frame) {
    drawEmpty()
    return
  }

  showingEmpty = false
  fullLoFreqHz = frame.fullLoFreqHz
  fullHiFreqHz = frame.fullHiFreqHz

  ensurePlot(fullHiFreqHz, props.overlays)
  if (!plot) return

  plot.setData(frame.data)

  // See ensurePlot's pendingZoomRestore comment — must run after setData, not before.
  if (pendingZoomRestore) {
    plot.setScale('x', pendingZoomRestore)
    pendingZoomRestore = null
  }
}

/**
 * The chart as a PNG of exactly the requested size, drawn with the light theme whatever the screen's
 * — the same arrangement as FrequencyResponseChart.exportPng, which explains it. This chart's own
 * ordering is kept: empty construction, then setData — which seeds x from the panel's From/To, see
 * the scale's own comment. The explicit setScale below is still needed even so: with captureZoom it
 * is the live plot's window rather than the panel's, and a headless render of a stored result holds
 * the whole stored span rather than the server-cut live one.
 */
async function exportPng({ width, height, captureZoom = false, primaryLabel }: ChartExportOptions): Promise<Blob> {
  const frame = computeFrame()
  if (!frame) throw new Error('There is no spectrum to export.')

  const header = CHART_EXPORT_HEADER_PX
  const plotHeight = height - header

  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${plotHeight}px;pointer-events:none`
  document.body.appendChild(host)

  const live = plot
  const xWindow =
    captureZoom && live?.scales.x.min != null && live.scales.x.max != null
      ? { min: live.scales.x.min, max: live.scales.x.max }
      : { min: xFrom.value, max: xTo.value }

  let u: uPlot | null = null
  try {
    const dataSlots = LIVE_SLOTS + props.overlays.length * 2
    const emptyData = Array.from({ length: dataSlots }, () => [] as number[]) as unknown as uPlot.AlignedData
    u = new uPlot(buildOptions(width, plotHeight, props.overlays, exportGridTheme(THEME.light), false), emptyData, host)
    u.setData(frame.data)
    u.setScale('x', xWindow)
    await nextPaint()

    const own = (label: string) => (primaryLabel ? `${primaryLabel} — ${label}` : label)
    const legend: ExportLegendEntry[] = []
    const liveL = lineStyle('fft.live.left', false)
    const liveR = lineStyle('fft.live.right', false)
    const peak = lineStyle('fft.peakHold', false)
    if (showFftTrace.value && props.spectrum[0] && channelVisible(0)) legend.push({ label: own('L'), color: liveL.color, dash: liveL.dash })
    if (showFftTrace.value && props.spectrum[1] && channelVisible(1)) legend.push({ label: own('R'), color: liveR.color, dash: liveR.dash })
    if (showPeakHold.value) legend.push({ label: own('Peak hold'), color: peak.color, dash: peak.dash })
    // On paper the mean needs naming more than it does on screen: without a legend entry two
    // blue-ish curves a few decibels apart say nothing about which is which.
    if (showMean.value) {
      const mean = lineStyle('fft.mean.left', false)
      legend.push({ label: own('Column mean'), color: mean.color, dash: mean.dash })
    }
    if (showWeightingCurve.value && weightingCurve.value) legend.push({ label: 'Weighting curve (0 dB at top − 20 dB)', color: WEIGHTING_CURVE_COLOR, dash: [6, 4] })
    for (const overlay of props.overlays) {
      if (!overlay.visible) continue
      const style = fftOverlayStyle(props.overlays, overlay.id, 0, false, lineStyleSettings.value, lineStyleOverridesNow.value)
      legend.push({ label: overlay.detail.name, color: style.color, dash: style.dash })
    }

    return await composeChartPng({
      width,
      height,
      plotCanvas: u.ctx.canvas,
      headerHeight: header,
      title: `Spectrum (${unitSuffix(spectrumUnit.value)})${props.weightingLabel ? ` · ${props.weightingLabel}` : ''}`,
      legend,
    })
  } finally {
    u?.destroy()
    host.remove()
  }
}

/**
 * Puts the chart back to the display panel's own window, dropping a drag-zoom.
 *
 * <p>Called when the live display is handed from one measurement to another (App.vue's
 * swapFftDisplay): the two measurements may well store the same From/To, in which case the
 * `[xFrom, xTo]` watcher above never fires and the second one would be drawn inside the first one's
 * zoom. Goes through the panel's window rather than the data's full span, because that is the
 * window the arriving measurement stored; the Reset button's own answer is deliberately the data's
 * span instead (see resetZoom).</p>
 */
function resetToPanelWindow() {
  plot?.setScale('x', { min: xFrom.value, max: xTo.value })
  plot?.setScale('y', { min: yBottom.value, max: yTop.value })
  if (showingEmpty) drawEmpty()
}

defineExpose({ exportPng, resetToPanelWindow })

watch(() => props.spectrum, update)
// What this chart reads off an overlay, and nothing more: its id, whether it is shown, and its
// detail -- which useMeasurements always *replaces* (a zoom re-fetch, a rename) and never edits in
// place. It was `{ deep: true }`, which walks every column of every overlay on each run: two
// channels of 1600 column objects each, so with three overlays about 10 000 reactive objects, and
// measured at 100-160 ms of main thread per run (0.02-0.8 ms now) -- on every visibility toggle and
// every re-fetch a drag-zoom asks for. A fresh array every time is deliberate: the getter only
// re-runs when one of those reads changes, and then the chart has to redraw.
watch(() => props.overlays.map((o) => [o.id, o.visible, o.detail]), update)
watch(visibleL, update)
// Under dB SPL a microphone's sensitivity is part of every live offset, and editing it in the
// library moves no correction -- so the server sends nothing new and only this can redraw.
watch(() => [liveSensitivityMvPerPa(0), liveSensitivityMvPerPa(1)], update)
watch(visibleR, update)
watch(showMinMax, update)
watch(showPeakHold, update)
watch(showMean, update)
// A line's colour or style, from Configuration ▸ Chart lines or a legend chip: baked into the series,
// so it is in styleKey and `update` rebuilds -- but nothing else would call it while stopped.
watch(() => [lineStyleSettings.value, lineStyleOverridesNow.value], update)
watch(showFftTrace, update)
watch(showWeightingCurve, () => plot?.redraw())
// A draw-hook-only flag, like the weighting curve's: nothing about the data or the scales changes,
// so a redraw is the whole update.
watch([showHarmonicMarkers, harmonicMarkerUnit], () => plot?.redraw())
// Annotations are draw-hook-only state as well, and they must *never* reach styleKey() or
// overlaySignature(): a rebuild there would destroy the plot on every edit and throw the zoom away,
// so a flicker while editing a label means one of them has grown an annotation.
watch(annotations, () => plot?.redraw())
watch(annotationNumbers, () => plot?.redraw())
watch(yTop, () => plot?.redraw())
watch(thickLines, update)
watch(showDataPoints, update)

watch(resetPeakHoldTrigger, () => {
  peakHoldMaps[0].clear()
  peakHoldMaps[1].clear()
  update()
})

// dBV range: a live setScale, not a rebuild — uPlot has no per-call range override, but the scale
// itself can be nudged directly and takes effect on the next paint.
watch([yTop, yBottom], ([top, bottom]) => {
  plot?.setScale('y', { min: bottom, max: top })
})

// Frequency range: same idea, driven by the From/To dropdowns in ChartDisplayPanel rather than a
// mouse drag on the chart.
watch([xFrom, xTo], ([from, to]) => {
  plot?.setScale('x', { min: from, max: to })
  // An empty chart's full span *is* the panel's window (see drawEmpty), so moving the window moves
  // the span with it. Without this the chart would read as zoomed the moment the dropdowns were
  // touched before a run, and offer a Reset that changed nothing.
  if (showingEmpty) drawEmpty()
})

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

// Rebuilds with the new palette on a Light/Dark/Auto change (OS or the Configuration dialog).
// Rebuilding is only acceptable because this fires on a theme change, not per frame —
// ensurePlot's identity check keeps every other path on setData().
function handleThemeChange() {
  if (!plot) return
  const nyquistHz = plotNyquistHz
  plot.destroy()
  plot = null
  plotNyquistHz = -1
  ensurePlot(nyquistHz, props.overlays)
  update()
}
watch(isDark, handleThemeChange)

/** Escape disarms, which is what a hand reaches for mid-gesture; the panel's Cancel does the same. */
function onWindowKeyDown(event: KeyboardEvent) {
  // Gated on the inline editor being closed, or this would fight its own Escape handler.
  annotationOverlay.onWindowKeyDown(event)
}

onMounted(() => {
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('keydown', onWindowKeyDown)
  resizeObserver = new ResizeObserver(handleResize)
  if (containerRef.value) resizeObserver.observe(containerRef.value)
  void refreshWeightingCurve()
  // Draw what the store already holds. Every path into `update` is a watcher on changing data, so a
  // remount with *unchanged* data drew nothing: leaving an FFT measurement and coming back showed
  // empty charts until the next frame, although the spectrum was still in the store the whole time.
  update()
})
onBeforeUnmount(() => {
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('keydown', onWindowKeyDown)
  resizeObserver?.disconnect()
  clearTimeout(viewportTimer)
  plot?.destroy()
  plot = null
})
</script>

<template>
  <!-- THREE ROWS above the plot (the narrow-design "chart card", HANDOVER.md §2.4–2.6, 2026-12-09):
       the 28 px status strip, the 44 px toolbar and the 36 px legend row. They replaced the
       2026-11-28 one-strip header, which carried the state, every readout and the actions on one
       46 px row and the trace switches nowhere at all — those were checkboxes on a rail.

       Everything in here is the chart's own furniture, so useResultChartHeight counts it without
       being told. The card is still the first thing in its column. A report renders this chart
       headless with no display store of its own, so the toolbar's Set axis and View and the whole
       legend row are drawn only on screen (`screenState`). -->
  <section ref="rootRef" class="relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800">
    <!-- STATUS STRIP: the state in its colour, the short counter, the weighting annunciator, a 3 px
         bar filling the free space, and the key settings in mono at the right. -->
    <div
      class="flex h-7 shrink-0 items-center gap-2 border-b border-slate-100 px-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
      data-chart-status-strip
    >
      <span
        class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold"
        :class="runLook.label"
        :title="runDetailTitle ?? undefined"
      >
        <span class="h-[7px] w-[7px] shrink-0 rounded-full" :class="[runLook.dot, runTone === 'busy' ? 'animate-pulse' : '']"></span>
        <span>{{ runLabel }}</span>
      </span>
      <span v-if="runDetail" class="shrink-0 whitespace-nowrap text-[12px] text-neutral-600 dark:text-neutral-300" :title="runDetailTitle ?? undefined">{{
        runDetail
      }}</span>
      <span v-else-if="!spectrum[0] && !spectrum[1]" class="shrink-0 whitespace-nowrap">Waiting for data…</span>

      <!-- The weighting annunciator: a weighted trace and its noise figures read differently from
           flat ones, and nothing else on the chart would say which it is. -->
      <span
        v-if="props.weightingLabel"
        data-weighting-annunciator
        class="shrink-0 rounded bg-amber-100 px-1.5 text-[11px] font-medium leading-[18px] text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
        :title="`The trace and the noise figures are weighted: ${props.weightingLabel}. The fundamental, harmonics and THD are not.`"
      >
        {{ props.weightingLabel }}
      </span>

      <!-- The progress bar fills whatever is left. A track behind it rather than bare card, or a
           part-filled line reads as a line that stops rather than as a bar part of the way along. -->
      <div
        class="h-[3px] min-w-[40px] flex-1 overflow-hidden rounded-full"
        style="background-color: var(--surface-progress)"
        role="progressbar"
        :aria-label="runLabel"
        :aria-valuemin="0"
        :aria-valuemax="runTotal || 100"
        :aria-valuenow="runTotal ? (runDone ?? 0) : Math.round((runFraction ?? 0) * 100)"
      >
        <div class="h-full rounded-full transition-[width] duration-200" :class="runLook.fill" :style="{ width: `${(runFraction ?? 0) * 100}%` }"></div>
      </div>

      <span v-if="runSettings" class="min-w-0 max-w-[45%] shrink truncate font-mono text-[11.5px]" :title="runSettings">{{ runSettings }}</span>
    </div>

    <!-- TOOLBAR: the readout chips on the left — wrapping onto a second row rather than scrolling,
         Joost's call of 2026-11-28 against a scrollbar that cropped the chips it was there to reach
         — and the chart's actions on the right, on the first row whatever the chips do. -->
    <div class="flex min-h-[44px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <slot name="readouts" />
      </div>

      <div class="flex h-[30px] shrink-0 items-center gap-1.5">
        <!-- The chart's one Autofit (Joost, 2026-09-30: one per chart, fitting every axis). -->
        <button
          v-if="screenState"
          type="button"
          class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
          :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
          title="Fits both axes to everything currently plotted: the level range to the highest and lowest point with 10 dB of headroom, and the frequency range to the full measured span."
          @click="screenState.requestAutofitX(); screenState.requestAutofitY()"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 20 20 4M14 4h6v6M10 20H4v-6" />
          </svg>
          Autofit
        </button>

        <ToolbarPopover v-if="screenState" label="Set axis" role="dialog" :width="300" @opened="seedSetAxis">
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
              title="Type the level and frequency window. Opens on the window on screen, so zoom first and Apply to keep a zoom."
              @click="toggle"
            >
              <ToolbarIcon name="set-axis" />
              Set axis
            </button>
          </template>
          <template #default="{ close }">
            <FftSetAxisPopover :seed="setAxisSeed" @applied="resetZoom" @close="close" />
          </template>
        </ToolbarPopover>

        <!-- Back and Reset, while zoomed. The old third button, which wrote the zoom into the
             panel's boxes, is Set axis now: it opens on the zoomed window. -->
        <ChartZoomControls
          icons
          :zoomed="zoomed"
          :can-go-back="canGoBack"
          reset-title="Back to the full frequency span."
          :apply-title="screenState ? undefined : 'Write this window into the display panel\'s frequency and dBV boxes.'"
          @back="zoomBack"
          @apply="applyZoomToAxis"
          @reset="resetZoom"
        />

        <ToolbarPopover v-if="screenState" label="View" role="menu" :width="260">
          <template #button="{ open, toggle }">
            <button
              type="button"
              class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200"
              :class="open ? 'border-neutral-300 bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800' : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'"
              :aria-expanded="open"
              aria-haspopup="menu"
              title="Line style, overlays on the spectrum, the extra views under it, and Autofit when measurement done. The same switches as the rail's Display panel."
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
          <FftViewMenu :weighting-label="props.weightingLabel ?? null" />
        </ToolbarPopover>

        <ExpandToggle :target="rootRef" />
      </div>
    </div>

    <!-- LEGEND ROW: what is drawn, and the switches that draw it, as one thing. -->
    <SpectrumLegendRow v-if="screenState" :meta="legendMeta" :cursor="legendCursor" />

    <!-- L/R/min-max/thick-lines/show-points/dBV-range/frequency-range controls now live in
         ChartDisplayPanel.vue, a sibling column next to the chart — see App.vue — all reading and
         writing the same useChartDisplay() state this component reacts to. -->
    <div class="relative px-3 pb-3" :class="annotationArmed ? 'cursor-crosshair' : ''">
      <div ref="containerRef" class="w-full"></div>
      <ChartAnnotationOverlay :controller="annotationOverlay" />
      <!-- Off-scale cue: a visible channel or overlay has a value above/below the current dBV window. -->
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
  </section>
</template>
