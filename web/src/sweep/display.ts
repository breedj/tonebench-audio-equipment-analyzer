import { parseAnnotations, type ChartAnnotation } from '../measurements/chartAnnotations'
import type { ThdVsAmplitudeParameters, ThdVsFrequencyParameters } from '../api/client'
import { isAmplitudeSweepKind } from '../measurements/kinds'
import type { SweepXAxis } from './xAxis'
import { DEFAULT_MAX_OUTPUT_SPEC, maxOutputSpecFromStored, type MaxOutputSpec } from './maxOutput'
import type { SweepUnit } from './readings'

/**
 * The THD sweep chart's display state — every prop `ThdSweepChart` takes that is a preference
 * rather than data, plus the amplitude screen's axis choice and its per-axis windows. App.vue holds
 * these as refs for the screen; the report builds one from a stored measurement type's `params_json`
 * to render the same chart headless, and both go through `sweepDisplayFromParams`.
 */
export interface SweepDisplay {
  /**
   * `sinad` draws SINAD alone, in positive dB, on its own window, and `linearity` the gain's
   * deviation on another -- see sweep/readings.ts's SweepUnit.
   */
  unit: SweepUnit
  showNoiseFloor: boolean
  showMagnitude: boolean
  showThd: boolean
  showD2: boolean
  showD3: boolean
  showD4: boolean
  showD5: boolean
  showD6Plus: boolean
  showThdN: boolean
  showSnr: boolean
  showLeft: boolean
  showRight: boolean
  thickLines: boolean
  showDataPoints: boolean
  yMaxPercent: number
  yMinPercent: number
  yTopDb: number
  yBottomDb: number
  /**
   * The SINAD axis' own window, in dB. Its own pair rather than the dB axis' turned over: that one
   * is gain-compensated distortion counting down from the generator's volt, this one a ratio of
   * the output to itself counting up, and a window that was right for one is wrong for the other.
   */
  ySinadTopDb: number
  ySinadBottomDb: number
  /**
   * The gain-linearity axis' window, in dB of deviation (sweep/linearity.ts) -- a fourth pair, a
   * window of a few tenths of a dB being meaningless on any of the other three. THD-vs-amplitude only.
   */
  yLinearityTopDb: number
  yLinearityBottomDb: number
  /** The frequency sweep's x window, in hertz. */
  xFromHz: number
  xToHz: number
  /** The amplitude sweep's axis, and one window per axis in that axis' own unit. */
  amplitudeXAxis: SweepXAxis
  amplitudeBounds: Record<string, { from: number; to: number }>
  /**
   * The notes drawn on this measurement's charts, as stored -- across every view, so one report
   * render can print a table per picture. See measurements/chartAnnotations.ts.
   */
  annotations: ChartAnnotation[]
  /**
   * The maximum-output reading (sweep/maxOutput.ts) -- the THD-vs-amplitude screen's alone, ignored
   * on the other two. Whether the chart marks it, and the threshold it is read at.
   */
  showMaxOutput: boolean
  maxOutput: MaxOutputSpec
}

/** What a fresh sweep measurement shows before anything is stored — the literals App.vue starts from. */
export function defaultSweepDisplay(): SweepDisplay {
  return {
    annotations: [],
    // On: a new reading is worth seeing, and a type stored before it existed reads absent as on too.
    showMaxOutput: true,
    maxOutput: { ...DEFAULT_MAX_OUTPUT_SPEC },
    unit: 'percent',
    showNoiseFloor: false,
    showMagnitude: false,
    showThd: true,
    showD2: true,
    showD3: true,
    showD4: false,
    showD5: false,
    showD6Plus: false,
    // Both off for a new measurement, like every trace past D3: a chart that came up with seven
    // lines would be unreadable, and a stored type without the field keeps this default, so
    // nothing saved before they existed starts drawing them.
    showThdN: false,
    showSnr: false,
    showLeft: true,
    showRight: false,
    thickLines: true,
    showDataPoints: false,
    yMaxPercent: 10,
    yMinPercent: 0.00001,
    yTopDb: 20,
    yBottomDb: -160,
    ySinadTopDb: 120,
    ySinadBottomDb: 0,
    // Room for a compressing knee below and a little expansion above, at a scale where a tenth of a
    // dB is visible.
    yLinearityTopDb: 1,
    yLinearityBottomDb: -3,
    xFromHz: 10,
    xToHz: 20000,
    amplitudeXAxis: 'outputVolt',
    amplitudeBounds: {
      outputVolt: { from: 0.001, to: 10 },
      outputWatt: { from: 0.000001, to: 100 },
      inputVolt: { from: 0.001, to: 10 },
    },
  }
}

type StoredDisplay = Partial<ThdVsFrequencyParameters> & Partial<ThdVsAmplitudeParameters>

/**
 * The display state a sweep measurement type's `params_json` restores, over `base`. The two records
 * share every chart field but the x pair: the frequency sweep stores chartXFromHz/chartXToHz in
 * hertz, the amplitude one chartXFrom/chartXTo in the selected axis' own unit, and each lands on the
 * state that owns it. Every field is guarded, so a type saved before one existed keeps `base`'s.
 */
export function sweepDisplayFromParams(paramsJson: string | null | undefined, base: SweepDisplay = defaultSweepDisplay()): SweepDisplay {
  const display: SweepDisplay = {
    ...base,
    amplitudeBounds: Object.fromEntries(Object.entries(base.amplitudeBounds).map(([k, v]) => [k, { ...v }])),
  }
  if (!paramsJson) return display

  let stored: StoredDisplay
  try {
    stored = JSON.parse(paramsJson) as StoredDisplay
  } catch {
    return display
  }
  if (!stored || typeof stored !== 'object') return display

  if (stored.chartXAxis) display.amplitudeXAxis = stored.chartXAxis
  const bounds = (display.amplitudeBounds[display.amplitudeXAxis] ??= { from: 0.001, to: 10 })
  if (typeof stored.chartXFrom === 'number' && stored.chartXFrom > 0) bounds.from = stored.chartXFrom
  if (typeof stored.chartXTo === 'number' && stored.chartXTo > 0) bounds.to = stored.chartXTo
  if (stored.chartUnit === 'percent' || stored.chartUnit === 'db' || stored.chartUnit === 'sinad' || stored.chartUnit === 'linearity')
    display.unit = stored.chartUnit
  if (typeof stored.chartShowNoiseFloor === 'boolean') display.showNoiseFloor = stored.chartShowNoiseFloor
  if (typeof stored.chartShowMagnitude === 'boolean') display.showMagnitude = stored.chartShowMagnitude
  if (typeof stored.chartShowThd === 'boolean') display.showThd = stored.chartShowThd
  if (typeof stored.chartShowD2 === 'boolean') display.showD2 = stored.chartShowD2
  if (typeof stored.chartShowD3 === 'boolean') display.showD3 = stored.chartShowD3
  if (typeof stored.chartShowD4 === 'boolean') display.showD4 = stored.chartShowD4
  if (typeof stored.chartShowD5 === 'boolean') display.showD5 = stored.chartShowD5
  if (typeof stored.chartShowD6Plus === 'boolean') display.showD6Plus = stored.chartShowD6Plus
  if (typeof stored.chartShowThdN === 'boolean') display.showThdN = stored.chartShowThdN
  if (typeof stored.chartShowSnr === 'boolean') display.showSnr = stored.chartShowSnr
  if (typeof stored.chartShowLeft === 'boolean') display.showLeft = stored.chartShowLeft
  if (typeof stored.chartShowRight === 'boolean') display.showRight = stored.chartShowRight
  if (typeof stored.chartThickLines === 'boolean') display.thickLines = stored.chartThickLines
  if (typeof stored.chartShowDataPoints === 'boolean') display.showDataPoints = stored.chartShowDataPoints
  if (typeof stored.chartYMaxPercent === 'number') display.yMaxPercent = stored.chartYMaxPercent
  if (typeof stored.chartYMinPercent === 'number') display.yMinPercent = stored.chartYMinPercent
  if (typeof stored.chartXFromHz === 'number') display.xFromHz = stored.chartXFromHz
  if (typeof stored.chartXToHz === 'number') display.xToHz = stored.chartXToHz
  if (typeof stored.chartYTopDb === 'number') display.yTopDb = stored.chartYTopDb
  if (typeof stored.chartYBottomDb === 'number') display.yBottomDb = stored.chartYBottomDb
  if (typeof stored.chartSinadTopDb === 'number') display.ySinadTopDb = stored.chartSinadTopDb
  if (typeof stored.chartSinadBottomDb === 'number') display.ySinadBottomDb = stored.chartSinadBottomDb
  if (typeof stored.chartLinearityTopDb === 'number') display.yLinearityTopDb = stored.chartLinearityTopDb
  if (typeof stored.chartLinearityBottomDb === 'number') display.yLinearityBottomDb = stored.chartLinearityBottomDb
  if (typeof stored.chartShowMaxOutput === 'boolean') display.showMaxOutput = stored.chartShowMaxOutput
  display.maxOutput = maxOutputSpecFromStored(stored, base.maxOutput)

  display.annotations = parseAnnotations(
    (stored as { chartAnnotations?: unknown }).chartAnnotations,
    { view: 'Sweep', xQuantity: 'hz', yQuantity: 'pct' },
  )

  return display
}

/** The chart's x axis and window for a kind: the amplitude screen's choice, or plain frequency in hertz. */
export function sweepChartWindow(display: SweepDisplay, kind: string): { xAxis: SweepXAxis; xFrom: number; xTo: number } {
  if (isAmplitudeSweepKind(kind)) {
    const bounds = display.amplitudeBounds[display.amplitudeXAxis] ?? { from: 0.001, to: 10 }
    return { xAxis: display.amplitudeXAxis, xFrom: bounds.from, xTo: bounds.to }
  }
  return { xAxis: 'frequency', xFrom: display.xFromHz, xTo: display.xToHz }
}

/**
 * The percent axis' Top and Bottom: the only values its two dropdowns can show, here so Autofit and
 * Set axis snap to the lists the dropdowns draw — a value not in the list renders as a blank select.
 * The frequency pair's two lists are no longer dropdowns (2026-12-09, any whole number is typed); they
 * stay as the rungs Autofit rounds the measured band out to.
 */
export const SWEEP_Y_MAX_PERCENT_OPTIONS: readonly number[] = [100, 10, 1]
export const SWEEP_Y_MIN_PERCENT_OPTIONS: readonly number[] = [0.1, 0.01, 0.001, 0.0001, 0.00001, 0.000001]
export const SWEEP_X_FROM_HZ_OPTIONS: readonly number[] = [5, 10, 20, 50, 100, 200, 500]
// The top two rungs are for a bench that captures above 192 kHz -- see RESPONSE_X_TO_OPTIONS,
// which carries the reasoning and the same two values, so the frequency ladders on every screen
// end in the same place.
export const SWEEP_X_TO_HZ_OPTIONS: readonly number[] = [1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000]

/** The smallest option that is still >= value, or the largest option if value is above all of them. */
export function smallestOptionAtLeast(options: readonly number[], value: number): number {
  const atLeast = options.filter((o) => o >= value)
  return atLeast.length > 0 ? Math.min(...atLeast) : Math.max(...options)
}

/** The largest option that is still <= value, or the smallest option if value is below all of them. */
export function largestOptionAtMost(options: readonly number[], value: number): number {
  const atMost = options.filter((o) => o <= value)
  return atMost.length > 0 ? Math.max(...atMost) : Math.min(...options)
}

/**
 * A zoomed window as **Set axis** writes it into the sweep panel's boxes. The percent axis' Top and
 * Bottom are dropdowns and snap *outward* to the nearest offered value, so the window written still
 * contains what was zoomed to and the select shows a value it has. The frequency pair is typed
 * since 2026-12-09 (Joost: not snapped onto 5, 10, 20 …) and is rounded outward to whole hertz,
 * which is what its boxes hold. The volt/watt and dB pairs take the window as it is.
 */
export function snapSweepAxisWindow(
  window: { xMin: number; xMax: number; yMin: number; yMax: number },
  xIsFrequency: boolean,
  yIsPercent: boolean,
): { xMin: number; xMax: number; yMin: number; yMax: number } {
  return {
    xMin: xIsFrequency ? Math.max(1, Math.floor(window.xMin)) : window.xMin,
    xMax: xIsFrequency ? Math.max(2, Math.ceil(window.xMax)) : window.xMax,
    yMin: yIsPercent ? largestOptionAtMost(SWEEP_Y_MIN_PERCENT_OPTIONS, window.yMin) : window.yMin,
    yMax: yIsPercent ? smallestOptionAtLeast(SWEEP_Y_MAX_PERCENT_OPTIONS, window.yMax) : window.yMax,
  }
}
