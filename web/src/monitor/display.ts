import { storedAnnotationFrame } from '../charts/annotationViews'
import { parseAnnotations, type ChartAnnotation } from '../measurements/chartAnnotations'
import { MONITOR_KIND } from '../measurements/kinds'
import { MONITOR_METRICS, type MonitorMetric } from './readings'

/**
 * The monitor chart's display state, and the tolerances its settle times are read against. App.vue
 * holds it as one ref; a stored type's `params_json` restores it through `monitorDisplayFromParams`,
 * which a report reads too, so the screen and paper cannot restore a measurement two ways.
 *
 * <p><b>The tolerances live here and not in the run settings</b>, pot tracking's reasoning: a
 * settle time is a reading of the curve rather than a setting of the measurement, and changing the
 * tolerance after a run re-reads the curve on screen without running again.</p>
 */
export interface MonitorDisplay {
  /** The figure on the left axis. */
  metric: MonitorMetric
  /** A second figure on the right axis, live run only; null for none. */
  metric2: MonitorMetric | null
  showLeft: boolean
  showRight: boolean
  /** True: the value axis fits the curves on every reading. False: it holds `yTop`/`yBottom`. */
  yAuto: boolean
  yTop: number
  yBottom: number
  /** How far from its final value a reading may be and still count as settled, per figure. */
  tolerances: Partial<Record<MonitorMetric, number>>
  thickLines: boolean
  /** A marker on every reading, as well as the line between them. */
  showPoints: boolean
}

export const DEFAULT_MONITOR_DISPLAY: Readonly<MonitorDisplay> = Object.freeze({
  metric: 'level' as MonitorMetric,
  metric2: null,
  showLeft: true,
  showRight: true,
  yAuto: true,
  yTop: 0,
  yBottom: -40,
  tolerances: {},
  thickLines: true,
  showPoints: true,
})

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isMetric = (v: unknown): v is MonitorMetric => MONITOR_METRICS.some((m) => m.id === v)

interface Stored {
  chartMetric?: unknown
  chartMetric2?: unknown
  chartShowLeft?: unknown
  chartShowRight?: unknown
  chartYAuto?: unknown
  chartYTop?: unknown
  chartYBottom?: unknown
  chartTolerances?: unknown
  chartThickLines?: unknown
  chartShowPoints?: unknown
}

/** The display state a type's `params_json` restores, over `base`; every field guarded, unparsable JSON restores nothing. */
export function monitorDisplayFromParams(
  paramsJson: string | null | undefined,
  base: Readonly<MonitorDisplay> = DEFAULT_MONITOR_DISPLAY,
): MonitorDisplay {
  const display: MonitorDisplay = { ...base, tolerances: { ...base.tolerances } }
  if (!paramsJson) return display

  let stored: Stored
  try {
    stored = JSON.parse(paramsJson) as Stored
  } catch {
    return display
  }
  if (!stored || typeof stored !== 'object') return display

  if (isMetric(stored.chartMetric)) display.metric = stored.chartMetric
  if (stored.chartMetric2 === null || isMetric(stored.chartMetric2)) display.metric2 = stored.chartMetric2 ?? null
  if (typeof stored.chartShowLeft === 'boolean') display.showLeft = stored.chartShowLeft
  if (typeof stored.chartShowRight === 'boolean') display.showRight = stored.chartShowRight
  if (typeof stored.chartYAuto === 'boolean') display.yAuto = stored.chartYAuto
  if (isNumber(stored.chartYTop)) display.yTop = stored.chartYTop
  if (isNumber(stored.chartYBottom)) display.yBottom = stored.chartYBottom
  if (stored.chartTolerances && typeof stored.chartTolerances === 'object') {
    for (const [key, value] of Object.entries(stored.chartTolerances as Record<string, unknown>)) {
      if (isMetric(key) && isNumber(value) && value > 0) display.tolerances[key] = value
    }
  }
  if (typeof stored.chartThickLines === 'boolean') display.thickLines = stored.chartThickLines
  if (typeof stored.chartShowPoints === 'boolean') display.showPoints = stored.chartShowPoints

  return display
}

/** The notes on the monitor chart a `params_json` carries -- see potTrackingAnnotationsFromParams. */
export function monitorAnnotationsFromParams(paramsJson: string | null | undefined): ChartAnnotation[] {
  if (!paramsJson) return []
  let stored: unknown
  try {
    stored = JSON.parse(paramsJson)
  } catch {
    return []
  }
  if (!stored || typeof stored !== 'object') return []
  return parseAnnotations((stored as { chartAnnotations?: unknown }).chartAnnotations, storedAnnotationFrame(MONITOR_KIND))
}

/** The fields a type's `params_json` carries for `display`, to merge over the panel's run settings. */
export function monitorDisplayToParams(display: Readonly<MonitorDisplay>): Record<string, unknown> {
  return {
    chartMetric: display.metric,
    chartMetric2: display.metric2,
    chartShowLeft: display.showLeft,
    chartShowRight: display.showRight,
    chartYAuto: display.yAuto,
    chartYTop: display.yTop,
    chartYBottom: display.yBottom,
    chartTolerances: { ...display.tolerances },
    chartThickLines: display.thickLines,
    chartShowPoints: display.showPoints,
  }
}

/** The tolerance a figure's settle time is read against: the display's, else the figure's default. */
export function toleranceFor(display: Readonly<MonitorDisplay>, metric: MonitorMetric): number {
  return display.tolerances[metric] ?? MONITOR_METRICS.find((m) => m.id === metric)!.defaultTolerance
}
