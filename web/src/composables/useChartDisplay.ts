import { nextTick, ref, watch, type InjectionKey, type Ref } from 'vue'
import {
  DEFAULT_HARMONIC_MARKER_UNIT,
  DEFAULT_SPECTRUM_UNIT,
  parseHarmonicMarkerUnit,
  parseSpectrumUnit,
  type HarmonicMarkerUnit,
  type SpectrumUnit,
} from '../spectrumUnits'
import { formatPeakSort, parsePeakSort, type PeakSort } from '../measurements/peakSort'
import type { AnnotationStyle, ChartAnnotation } from '../measurements/chartAnnotations'
import { useProjects } from './useProjects'
import { useAnnotations } from './useAnnotations'
import {
  clampRippleDivider,
  DEFAULT_RIPPLE_DIVIDER,
  DEFAULT_RIPPLE_SUPPLY_CHANNEL,
  parseRippleSupplyChannel,
  type RippleSupplyChannel,
} from '../ripple/psrr'
import { defaultGoniometerSettings, parseGoniometerSettings, type GoniometerSettings } from '../goniometer/settings'
import { defaultLevelMeterSettings, parseLevelMeterSettings, type LevelMeterSettings } from '../levelMeters/settings'
import { DEFAULT_HARMONICS_UNIT, parseHarmonicsUnit, type HarmonicsUnit } from '../measurements/harmonicsCard'

// Module-level singleton, same pattern as useMeasurements.ts / useSpectrumConfig.ts — the chart
// itself and the display-options column (a separate sibling in the layout, not nested inside the
// chart's own card) both need to see the same state.
const DEFAULT_Y_TOP = 20
const DEFAULT_Y_BOTTOM = -150
const DEFAULT_X_FROM = 20
const DEFAULT_X_TO = 20000

const yTop = ref(DEFAULT_Y_TOP)
const yBottom = ref(DEFAULT_Y_BOTTOM)
const xFrom = ref(DEFAULT_X_FROM)
const xTo = ref(DEFAULT_X_TO)
const thickLines = ref(false)
const showDataPoints = ref(false)
const visibleL = ref(true)
const visibleR = ref(true)
const showMinMax = ref(true)
const showPeakHold = ref(false)
/**
 * Draw each column's mean alongside its maximum.
 *
 * <p>The solid trace is a column's <em>maximum</em>, which on a noise floor sits 2 to 4 dB above
 * the level the noise-density readout reports -- more at the right-hand end, where one column
 * stands for hundreds of bins. That gap is what makes "the floor looks worse than the number says"
 * a recurring question. The mean lands where the number is, which is the curve a published noise
 * graph wants.</p>
 *
 * <p>Off by default: the maximum is what finds a spur, and it is what every reading taken off this
 * chart so far has been.</p>
 */
const showMean = ref(false)
// The live spectrum line itself (per channel: the max of each decimated column). On by default, and
// the one trace here that is normally the whole point of the screen -- it is a checkbox because
// peak-hold is readable on its own: with the live capture off, the peak-hold trace is a still
// picture of the worst case so far, with nothing redrawn over the top of it twenty times a second.
// It takes the min/max band with it (see the watcher below); only peak-hold is left.
const showFftTrace = ref(true)
// Off by default so nothing changes for a type saved before this existed -- the SINGLE/STOP
// running->not-running transition that drives it is watched in App.vue, which already holds
// device status; see requestAutofitY/requestAutofitX below, which it calls into.
const autofitOnDone = ref(false)

// Which of the FFT screen's secondary panels are drawn at all. Every one of them is fed by the same
// live stream as the spectrum chart, so hiding one is purely about how much of the screen a
// measurement is allowed to take -- nothing here reaches the pipeline.
//
// The Oscilloscope and Harmonics default to on; the Spectrogram and Other peaks default to *off*
// (Joost, 2026-09-29) -- they are the two a bench measurement least often wants, and between them
// they push the harmonics table off the bottom of the screen. Note what a default means here: a
// stored type carries an explicit boolean per panel, so only a row saved before these fields existed
// (null) picks the default up, and those two now come back hidden rather than shown.
const showSpectrogram = ref(false)
const showOscilloscope = ref(true)
const showHarmonics = ref(true)
const showOtherPeaks = ref(false)
// The Ripple tab -- power-supply rejection off the mains lines of an output and a supply rail (see
// ripple/psrr.ts). Off by default, like Other peaks: it needs a probe on a rail to mean anything.
// Which input carries the rail and the probe's ratio are the tab's own settings and are stored with
// the measurement, the cabling being part of how it was taken.
const showRipple = ref(false)
const rippleSupplyChannel = ref<RippleSupplyChannel>(DEFAULT_RIPPLE_SUPPLY_CHANNEL)
const rippleDivider = ref(DEFAULT_RIPPLE_DIVIDER)
// The Dynamic range tab -- AES17, read off the THD+N of a tone 60 dB below full scale (see
// dynamicRange/aes17.ts). Off by default. The full scale is the DUT's and is stored with the
// measurement; null until somebody sets it, since no default would be the DUT's.
const showDynamicRange = ref(false)
const dynamicRangeFullScaleDbv = ref<number | null>(null)
// The Meters tab: dBFS, dBV, VU and programme meters on the live stream (levelMeters/). Off by
// default, the server running their ballistics only while it is on.
const showMeters = ref(false)
const levelMeterSettings = ref<LevelMeterSettings>(defaultLevelMeterSettings())
// The Goniometer tab, on the same terms (goniometer/).
const showGoniometer = ref(false)
const goniometerSettings = ref<GoniometerSettings>(defaultGoniometerSettings())

// The chart's level unit (see spectrumUnits.ts) and the DUT gain the input-referred unit and the
// "Noise in" tile divide by. Both are edited in ChartDisplayPanel's Level range section, the gain
// directly under the unit dropdown and only while it does something (see showDutGain there), and both
// are per-type settings with exactly this composable's lifecycle: restored with the type, marking it
// dirty when edited. Both default to what a type saved
// before they existed means -- dBV, and a DUT of unity gain.
const spectrumUnit = ref<SpectrumUnit>(DEFAULT_SPECTRUM_UNIT)
const dutGainDb = ref(0)
// Draw the weighting in effect as a dashed curve over the spectrum -- shape only, hung from a fixed
// level (see SpectrumChart's weightingCurvePlugin). Off by default: it is a teaching aid, and a
// second line on a busy chart otherwise.
const showWeightingCurve = ref(false)
// The vertical lines at H2, H3 ... on the spectrum, each labelled with its dBc. On by default --
// they are how a harmonic is found by eye -- but at the low end of a log axis the first few orders
// land within a handful of pixels of one another, and over a dense trace the lines hide more than
// they point at. The harmonics *table* is the separate `showHarmonics` flag above and reads the
// same numbers either way.
const showHarmonicMarkers = ref(true)
// What those markers are labelled with -- each harmonic's level re the fundamental, or its own
// absolute level. See HARMONIC_MARKER_UNITS; dBc is what they always showed.
const harmonicMarkerUnit = ref<HarmonicMarkerUnit>(DEFAULT_HARMONIC_MARKER_UNIT)

// How the two peak tables are sorted, one setting each, shared by their L and R instances -- see
// HarmonicsTable.vue and measurements/peakSort.ts. Null is each table's own natural order (order
// 1, 2, 3 ... for the harmonics; the server's strongest-first ranking for the peaks), which is
// also what a type saved before this existed means.
const harmonicsSort = ref<PeakSort | null>(null)
// The Harmonics tab's dBc / dBV / % switch: the unit of its last column. Shared by the L and R cards
// and stored with the measurement like the sort beside it (measurements/harmonicsCard.ts).
const harmonicsUnit = ref<HarmonicsUnit>(DEFAULT_HARMONICS_UNIT)
const otherPeaksSort = ref<PeakSort | null>(null)

// The notes drawn on the chart -- see measurements/chartAnnotations.ts. Persisted with the
// measurement like every other chart setting, so the labels placed on a trace survive a measurement
// switch, a reload and a restart; a *saved result* keeps its own frozen copy, which is the one thing
// here a result does not take from its type (see MeasurementSaveService.SaveAsync and the report's
// loadStoredData). Replaced, never mutated in place, or the dirty watcher below would not see it.
//
// The refs themselves live in useAnnotations, shared with every other measurement kind: a
// measurement keeps one list across all of its charts, and only one measurement is on screen at a
// time. They are re-exported here so the FFT screen's own panels and SpectrumDisplaySource keep
// their shape.
//
// Two of them, deliberately: `live` is this measurement's own working set -- what the staged config
// writes to its type, and what the dirty watcher below has to watch -- while `annotations` is
// whatever is being *drawn*, which may be a saved result's frozen set instead. Watching the drawn
// one would mark the measurement dirty because somebody looked at a result's notes.
const {
  shown: annotations,
  live: liveAnnotations,
  armed: annotationArmed,
  numbers: annotationNumbers,
  isRestoringLive: annotationsRestoring,
} = useAnnotations()

// Suppresses the dirty watcher below while applyLoaded writes these refs from a loaded type's
// stored params — loading is the opposite of an unsaved edit. Same pattern as
// SweepConfigPanel.vue's own `restoring` flag.
let restoring = false

// These eight are the ones persisted (see FftSpectrumParameters.ChartYTopDbv etc); activeXRange/
// the trigger counters are transient chart-owned state, never saved. No setter functions to route
// through (ChartDisplayPanel.vue binds straight to the refs via v-model), so this watches the
// values themselves instead — same effect as useSpectrumConfig.ts's apply() marking dirty, just
// triggered by the ref changing rather than a function call.
watch([
  yTop, yBottom, xFrom, xTo, thickLines, showDataPoints, showMinMax, showPeakHold, showMean, showFftTrace,
  autofitOnDone,
  showSpectrogram, showOscilloscope, showHarmonics, showOtherPeaks, showRipple, rippleSupplyChannel, rippleDivider,
  showDynamicRange, dynamicRangeFullScaleDbv, showMeters, levelMeterSettings, showGoniometer, goniometerSettings,
  spectrumUnit, dutGainDb, showWeightingCurve,
  showHarmonicMarkers, harmonicMarkerUnit,
  harmonicsSort, harmonicsUnit, otherPeaksSort, liveAnnotations,
], () => {
  // `annotationsRestoring` as well as this module's own flag, because the annotations are not this
  // module's to restore: they belong to whichever measurement is open, of whatever kind, and are
  // written back by the one kind-gated seam in App.vue -- outside the window `restoring` covers.
  if (!restoring && !annotationsRestoring()) useProjects().markDirty()
})

// Unchecking `FFT data` takes Min/max with it, and re-checking gives it back (Joost, 2026-09-30).
// The band IS that trace's own data -- the *minimum* of each decimated column, where the line above
// it is the maximum -- so leaving it drawn is not "hiding the FFT", and what is wanted in that state
// is the peak-hold trace on its own. The remembered value is put back only if Min/max is still off
// when the trace returns: a user who ticked the band back on while the line was hidden has made the
// newer choice, and restoring over it would undo something they just did. `restoring` is the same
// guard the dirty watcher uses -- applyLoaded writes both refs itself, and a stored type's Min/max
// must not be overwritten by the order those two writes happen in.
let minMaxBeforeTraceHidden: boolean | null = null
watch(showFftTrace, (shown) => {
  if (restoring) return
  if (!shown) {
    minMaxBeforeTraceHidden = showMinMax.value
    showMinMax.value = false
    return
  }
  if (minMaxBeforeTraceHidden !== null && !showMinMax.value) showMinMax.value = minMaxBeforeTraceHidden
  minMaxBeforeTraceHidden = null
})

// The frequency span the spectrum chart is actually showing right now — the net result of the
// From/To dropdowns above, a drag-zoom on the chart, and the double-click reset, all of which end
// up in the same setScale('x'). Published by SpectrumChart.vue rather than derived here, because
// only the chart knows the full span (it comes off the streamed frames) and therefore what a zoom
// is relative to. Read by SpectrogramChart.vue, which is stacked directly beneath it and has to
// share the exact same axis for the two to be readable as one picture. Null until the first frame
// establishes a span.
const activeXRange = ref<{ min: number; max: number } | null>(null)

// SpectrumChart.vue owns the actual per-bin peak data (module-level there, same reasoning as
// autofit below); this is just the button's "clear it" signal.
const resetPeakHoldTrigger = ref(0)

// "Autofit" needs the currently-plotted data (highest/lowest dBV point, current sample rate) to
// compute a real answer — data this composable doesn't have. The buttons just bump these counters;
// SpectrumChart.vue (which owns the data) watches them and does the actual computation, falling
// back to a plain default reset when nothing's plotted yet.
const autofitYTrigger = ref(0)
const autofitXTrigger = ref(0)


/**
 * The stored chart preferences of an FFT measurement type — the `chart*` half of
 * FftSpectrumParameters. Every field optional: a type saved before one existed falls back to that
 * field's default.
 */
export interface StoredSpectrumDisplay {
  chartYTopDbv?: number | null
  chartYBottomDbv?: number | null
  chartXFromHz?: number | null
  chartXToHz?: number | null
  chartThickLines?: boolean | null
  chartShowDataPoints?: boolean | null
  chartShowMinMax?: boolean | null
  chartShowPeakHold?: boolean | null
  /** Draw each column's mean beside its maximum — see showMean. Null means off. */
  chartShowMean?: boolean | null
  chartShowFftTrace?: boolean | null
  chartAutofitOnDone?: boolean | null
  chartShowSpectrogram?: boolean | null
  chartShowOscilloscope?: boolean | null
  chartShowHarmonics?: boolean | null
  chartShowOtherPeaks?: boolean | null
  /** The Ripple tab, and its two settings: the rail's input (0 left, 1 right) and the probe's N for N:1. */
  chartShowRipple?: boolean | null
  chartRippleSupplyChannel?: number | null
  chartRippleDivider?: number | null
  /** The Dynamic range tab, and the DUT's full scale in dBV. */
  chartShowDynamicRange?: boolean | null
  chartDynamicRangeFullScaleDbv?: number | null
  /** The Meters tab, and its settings in levelMeters/settings.ts's form. */
  chartShowMeters?: boolean | null
  chartMeters?: unknown
  /** The Goniometer tab, and its settings in goniometer/settings.ts's form. */
  chartShowGoniometer?: boolean | null
  chartGoniometer?: unknown
  chartUnit?: string | null
  dutGainDb?: number | null
  chartShowWeightingCurve?: boolean | null
  chartShowHarmonicMarkers?: boolean | null
  /** What the harmonic markers are labelled with, in HARMONIC_MARKER_UNITS's form. Null means dBc. */
  chartHarmonicMarkerUnit?: string | null
  /** How the two peak tables are sorted, in peakSort.ts's stored form. Null is the natural order. */
  chartHarmonicsSort?: string | null
  chartOtherPeaksSort?: string | null
  /** The Harmonics tab's last-column unit, in HarmonicsUnit's form. Null is dBc. */
  chartHarmonicsUnit?: string | null
  /**
   * The chart's annotations. Deliberately `unknown` rather than the typed array: parseStoredDisplay
   * casts a parsed document blindly, so a narrow type here would let a caller trust rows that came
   * out of a `params_json` another build wrote. Every reader goes through parseAnnotations.
   */
  chartAnnotations?: unknown
}

/**
 * What SpectrumChart reads of the display state — the subset of this composable it draws from. The
 * screen's chart takes the singleton below; a headless render for a report (report/renderChart.ts)
 * provides a stored measurement type's own state under SPECTRUM_DISPLAY_KEY, so a report of a stored
 * FFT result is drawn with that type's window and not whichever screen happens to be open.
 */
export interface SpectrumDisplaySource {
  yTop: Ref<number>
  yBottom: Ref<number>
  xFrom: Ref<number>
  xTo: Ref<number>
  thickLines: Ref<boolean>
  showDataPoints: Ref<boolean>
  visibleL: Ref<boolean>
  visibleR: Ref<boolean>
  showMinMax: Ref<boolean>
  showPeakHold: Ref<boolean>
  /** Whether each column's mean is drawn beside its maximum — see showMean. */
  showMean: Ref<boolean>
  /** Whether the live spectrum line itself is drawn — the band and peak-hold have their own flags. */
  showFftTrace: Ref<boolean>
  /** The level unit the chart draws in, and the DUT gain its input-referred unit subtracts -- see spectrumUnits.ts. */
  spectrumUnit: Ref<SpectrumUnit>
  dutGainDb: Ref<number>
  showWeightingCurve: Ref<boolean>
  /** Whether the harmonic markers are drawn over the spectrum -- the harmonics table is separate. */
  showHarmonicMarkers: Ref<boolean>
  /** What those markers are labelled with -- see HARMONIC_MARKER_UNITS. */
  harmonicMarkerUnit: Ref<HarmonicMarkerUnit>
  /** The notes drawn on the chart -- see measurements/chartAnnotations.ts. */
  annotations: Ref<ChartAnnotation[]>
  /** Whether each label carries its ordinal, which ties it to a row of the report's table. */
  annotationNumbers: Ref<boolean>
  activeXRange: Ref<{ min: number; max: number } | null>
  resetPeakHoldTrigger: Ref<number>
  autofitYTrigger: Ref<number>
  autofitXTrigger: Ref<number>
  resetYDefaults(): void
  resetXDefaults(): void
  /**
   * Whether a channel is being processed at all — the acquisition panel's L/R checkboxes on screen.
   * A stored result answers from which channels it holds.
   */
  channelEnabled?: (channel: number) => boolean
}

export const SPECTRUM_DISPLAY_KEY: InjectionKey<SpectrumDisplaySource> = Symbol('spectrumDisplay')

/**
 * A display source of its own, seeded from a stored type's preferences, that shares nothing with
 * the screen's singleton — for rendering a stored FFT result headless. Same defaults as applyLoaded.
 *
 * <p>`annotations` is a separate argument rather than being read off `loaded`, and that is
 * deliberate: a stored result's annotations are <b>its own</b>, out of its own `params_json`, while
 * everything else here is the owning measurement type's. Taking them as a parameter is what stops a
 * caller passing the type's by accident.</p>
 */
export function createSpectrumDisplaySource(
  loaded: StoredSpectrumDisplay | null | undefined,
  channels: readonly number[],
  annotations: readonly ChartAnnotation[] = [],
): SpectrumDisplaySource {
  const yTopRef = ref(loaded?.chartYTopDbv ?? DEFAULT_Y_TOP)
  const yBottomRef = ref(loaded?.chartYBottomDbv ?? DEFAULT_Y_BOTTOM)
  const xFromRef = ref(loaded?.chartXFromHz ?? DEFAULT_X_FROM)
  const xToRef = ref(loaded?.chartXToHz ?? DEFAULT_X_TO)
  return {
    yTop: yTopRef,
    yBottom: yBottomRef,
    xFrom: xFromRef,
    xTo: xToRef,
    thickLines: ref(loaded?.chartThickLines ?? false),
    showDataPoints: ref(loaded?.chartShowDataPoints ?? false),
    visibleL: ref(true),
    visibleR: ref(true),
    showMinMax: ref(loaded?.chartShowMinMax ?? true),
    // Never for a stored result: the peak-hold maps are the screen's own running state.
    showPeakHold: ref(false),
    // Restored, unlike peak-hold above, and the contrast is the point: a column's mean is a
    // property of the capture that the server re-derives from the stored full-resolution blob, so
    // a report draws it exactly as the screen did. A peak-hold map is a history of a live display
    // and nothing stored can bring it back.
    showMean: ref(loaded?.chartShowMean ?? false),
    showFftTrace: ref(loaded?.chartShowFftTrace ?? true),
    spectrumUnit: ref(parseSpectrumUnit(loaded?.chartUnit)),
    dutGainDb: ref(loaded?.dutGainDb ?? 0),
    // Never for a stored result: the curve is fetched for the *live* weighting, which need not be
    // the one the result was captured under.
    showWeightingCurve: ref(false),
    showHarmonicMarkers: ref(loaded?.chartShowHarmonicMarkers ?? true),
    harmonicMarkerUnit: ref(parseHarmonicMarkerUnit(loaded?.chartHarmonicMarkerUnit)),
    annotations: ref(annotations.slice()),
    annotationNumbers: ref(true),
    activeXRange: ref(null),
    resetPeakHoldTrigger: ref(0),
    autofitYTrigger: ref(0),
    autofitXTrigger: ref(0),
    resetYDefaults() {
      yTopRef.value = DEFAULT_Y_TOP
      yBottomRef.value = DEFAULT_Y_BOTTOM
    },
    resetXDefaults() {
      xFromRef.value = DEFAULT_X_FROM
      xToRef.value = DEFAULT_X_TO
    },
    channelEnabled: (channel) => channels.includes(channel),
  }
}

export function useChartDisplay() {
  function resetYDefaults() {
    yTop.value = DEFAULT_Y_TOP
    yBottom.value = DEFAULT_Y_BOTTOM
  }

  function resetXDefaults() {
    xFrom.value = DEFAULT_X_FROM
    xTo.value = DEFAULT_X_TO
  }

  /**
   * Syncs from a loaded measurement type's stored chart preferences (see App.vue's watch on
   * loadedParams). Not a user edit, so it never marks dirty. Null/undefined per field — a type
   * saved before this feature existed, or a freshly created one — falls back to that field's own
   * default, same as resetYDefaults/resetXDefaults.
   */
  function applyLoaded(loaded: StoredSpectrumDisplay | null | undefined) {
    restoring = true
    yTop.value = loaded?.chartYTopDbv ?? DEFAULT_Y_TOP
    yBottom.value = loaded?.chartYBottomDbv ?? DEFAULT_Y_BOTTOM
    xFrom.value = loaded?.chartXFromHz ?? DEFAULT_X_FROM
    xTo.value = loaded?.chartXToHz ?? DEFAULT_X_TO
    thickLines.value = loaded?.chartThickLines ?? false
    showDataPoints.value = loaded?.chartShowDataPoints ?? false
    showMinMax.value = loaded?.chartShowMinMax ?? true
    showPeakHold.value = loaded?.chartShowPeakHold ?? false
    showMean.value = loaded?.chartShowMean ?? false
    showFftTrace.value = loaded?.chartShowFftTrace ?? true
    autofitOnDone.value = loaded?.chartAutofitOnDone ?? false
    showSpectrogram.value = loaded?.chartShowSpectrogram ?? false
    showOscilloscope.value = loaded?.chartShowOscilloscope ?? true
    showHarmonics.value = loaded?.chartShowHarmonics ?? true
    showOtherPeaks.value = loaded?.chartShowOtherPeaks ?? false
    showRipple.value = loaded?.chartShowRipple ?? false
    rippleSupplyChannel.value = parseRippleSupplyChannel(loaded?.chartRippleSupplyChannel)
    rippleDivider.value = typeof loaded?.chartRippleDivider === 'number'
      ? clampRippleDivider(loaded.chartRippleDivider)
      : DEFAULT_RIPPLE_DIVIDER
    showDynamicRange.value = loaded?.chartShowDynamicRange ?? false
    dynamicRangeFullScaleDbv.value = typeof loaded?.chartDynamicRangeFullScaleDbv === 'number' && Number.isFinite(loaded.chartDynamicRangeFullScaleDbv)
      ? loaded.chartDynamicRangeFullScaleDbv
      : null
    showMeters.value = loaded?.chartShowMeters ?? false
    levelMeterSettings.value = parseLevelMeterSettings(loaded?.chartMeters)
    showGoniometer.value = loaded?.chartShowGoniometer ?? false
    goniometerSettings.value = parseGoniometerSettings(loaded?.chartGoniometer)
    spectrumUnit.value = parseSpectrumUnit(loaded?.chartUnit)
    dutGainDb.value = loaded?.dutGainDb ?? 0
    showWeightingCurve.value = loaded?.chartShowWeightingCurve ?? false
    showHarmonicMarkers.value = loaded?.chartShowHarmonicMarkers ?? true
    harmonicMarkerUnit.value = parseHarmonicMarkerUnit(loaded?.chartHarmonicMarkerUnit)
    harmonicsSort.value = parsePeakSort(loaded?.chartHarmonicsSort)
    harmonicsUnit.value = parseHarmonicsUnit(loaded?.chartHarmonicsUnit)
    otherPeaksSort.value = parsePeakSort(loaded?.chartOtherPeaksSort)
    // The annotations are deliberately NOT restored here, although this is the FFT screen's own
    // display state and they are stored beside it. `applyLoaded` runs for *every* kind -- App.vue
    // calls it from the `loadedParams` watcher unconditionally -- while the shared annotation store
    // holds whichever measurement is open. Writing it here therefore overwrote what a response,
    // sweep or impedance screen had just restored from its own params_json, with the empty list
    // ApplyAsync hands back for those kinds (its HasNoLiveConfiguration arm returns live state, and
    // a non-FFT measurement's notes live only on its type). That is the same hazard the Load field
    // beside the call site already carries a comment about, and it cost every non-FFT measurement
    // its notes on reload. The restore is now one kind-gated line in that watcher.
    void nextTick(() => {
      restoring = false
    })
  }

  function requestAutofitY() {
    autofitYTrigger.value++
  }

  function requestAutofitX() {
    autofitXTrigger.value++
  }

  function requestResetPeakHold() {
    resetPeakHoldTrigger.value++
  }

  /** Arms the chart for the next click, or disarms it. */
  function armAnnotation(style: AnnotationStyle | null) {
    annotationArmed.value = style
  }

  return {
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
    autofitOnDone,
    showSpectrogram,
    showOscilloscope,
    showHarmonics,
    showOtherPeaks,
    showRipple,
    rippleSupplyChannel,
    rippleDivider,
    showDynamicRange,
    dynamicRangeFullScaleDbv,
    showMeters,
    levelMeterSettings,
    showGoniometer,
    goniometerSettings,
    spectrumUnit,
    dutGainDb,
    showWeightingCurve,
    showHarmonicMarkers,
    harmonicMarkerUnit,
    harmonicsSort,
    harmonicsUnit,
    otherPeaksSort,
    annotations,
    annotationArmed,
    annotationNumbers,
    armAnnotation,
    /** The two sorts in the form params_json stores them -- see buildStagedConfig in App.vue. */
    storedHarmonicsSort: () => formatPeakSort(harmonicsSort.value),
    storedOtherPeaksSort: () => formatPeakSort(otherPeaksSort.value),
    activeXRange,
    resetPeakHoldTrigger,
    autofitYTrigger,
    autofitXTrigger,
    requestAutofitY,
    requestAutofitX,
    requestResetPeakHold,
    resetYDefaults,
    resetXDefaults,
    applyLoaded,
  }
}
