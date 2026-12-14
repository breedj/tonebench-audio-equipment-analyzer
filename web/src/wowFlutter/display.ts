import { storedAnnotationFrame } from '../charts/annotationViews'
import { parseAnnotations, type ChartAnnotation } from '../measurements/chartAnnotations'
import { WOW_FLUTTER_KIND } from '../measurements/kinds'

/**
 * The wow and flutter chart's display state. App.vue holds it as one ref; a stored type's
 * `params_json` restores it through `wowFlutterDisplayFromParams`, which a report reads too, so the
 * screen and paper cannot restore a measurement two ways.
 */

/** The speed deviation against time, or its spectrum. */
export type WowFlutterView = 'deviation' | 'spectrum'

/** Rotation markers on the spectrum: a turntable's speed, or none. */
export type WowFlutterRpm = 'none' | '33' | '45' | '78'

export interface WowFlutterDisplay {
  view: WowFlutterView
  /** The deviation through the CCIR 409 weighting (the one the figures are read from), or unweighted 0.2-200 Hz. */
  weighted: boolean
  showLeft: boolean
  showRight: boolean
  /** True: the deviation axis fits the curves. False: it holds ±`yPercent`. */
  yAuto: boolean
  yPercent: number
  /** True: the spectrum's axis fits the lines. False: it runs from 0 to `spectrumTopPercent`. */
  spectrumAuto: boolean
  spectrumTopPercent: number
  freqFromHz: number
  freqToHz: number
  rpm: WowFlutterRpm
  thickLines: boolean
}

export const DEFAULT_WOW_FLUTTER_DISPLAY: Readonly<WowFlutterDisplay> = Object.freeze({
  view: 'deviation' as WowFlutterView,
  weighted: true,
  showLeft: true,
  showRight: true,
  yAuto: true,
  yPercent: 0.2,
  spectrumAuto: true,
  spectrumTopPercent: 0.1,
  freqFromHz: 0.1,
  freqToHz: 200,
  rpm: 'none' as WowFlutterRpm,
  thickLines: false,
})

/** The rotation rate of each speed, Hz: rpm / 60. A record's eccentricity and warps show at it and its harmonics. */
export const RPM_HZ: Readonly<Record<Exclude<WowFlutterRpm, 'none'>, number>> = Object.freeze({
  '33': 100 / 3 / 60,
  '45': 45 / 60,
  '78': 78 / 60,
})

export const RPM_LABELS: Readonly<Record<WowFlutterRpm, string>> = Object.freeze({
  none: 'None',
  '33': '33⅓ rpm',
  '45': '45 rpm',
  '78': '78 rpm',
})

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

interface Stored {
  chartView?: unknown
  chartWeighted?: unknown
  chartShowLeft?: unknown
  chartShowRight?: unknown
  chartYAuto?: unknown
  chartYPercent?: unknown
  chartSpectrumAuto?: unknown
  chartSpectrumTopPercent?: unknown
  chartFreqFromHz?: unknown
  chartFreqToHz?: unknown
  chartRpm?: unknown
  chartThickLines?: unknown
}

/** The display state a type's `params_json` restores, over `base`; every field guarded, unparsable JSON restores nothing. */
export function wowFlutterDisplayFromParams(
  paramsJson: string | null | undefined,
  base: Readonly<WowFlutterDisplay> = DEFAULT_WOW_FLUTTER_DISPLAY,
): WowFlutterDisplay {
  const display: WowFlutterDisplay = { ...base }
  if (!paramsJson) return display

  let stored: Stored
  try {
    stored = JSON.parse(paramsJson) as Stored
  } catch {
    return display
  }
  if (!stored || typeof stored !== 'object') return display

  if (stored.chartView === 'deviation' || stored.chartView === 'spectrum') display.view = stored.chartView
  if (typeof stored.chartWeighted === 'boolean') display.weighted = stored.chartWeighted
  if (typeof stored.chartShowLeft === 'boolean') display.showLeft = stored.chartShowLeft
  if (typeof stored.chartShowRight === 'boolean') display.showRight = stored.chartShowRight
  if (typeof stored.chartYAuto === 'boolean') display.yAuto = stored.chartYAuto
  if (isNumber(stored.chartYPercent) && stored.chartYPercent > 0) display.yPercent = stored.chartYPercent
  if (typeof stored.chartSpectrumAuto === 'boolean') display.spectrumAuto = stored.chartSpectrumAuto
  if (isNumber(stored.chartSpectrumTopPercent) && stored.chartSpectrumTopPercent > 0) display.spectrumTopPercent = stored.chartSpectrumTopPercent
  if (isNumber(stored.chartFreqFromHz) && isNumber(stored.chartFreqToHz) && stored.chartFreqFromHz > 0 && stored.chartFreqFromHz < stored.chartFreqToHz) {
    display.freqFromHz = stored.chartFreqFromHz
    display.freqToHz = stored.chartFreqToHz
  }
  if (stored.chartRpm === 'none' || stored.chartRpm === '33' || stored.chartRpm === '45' || stored.chartRpm === '78') display.rpm = stored.chartRpm
  if (typeof stored.chartThickLines === 'boolean') display.thickLines = stored.chartThickLines

  return display
}

/** The notes on the wow and flutter charts a `params_json` carries -- see monitorAnnotationsFromParams. */
export function wowFlutterAnnotationsFromParams(paramsJson: string | null | undefined): ChartAnnotation[] {
  if (!paramsJson) return []
  let stored: unknown
  try {
    stored = JSON.parse(paramsJson)
  } catch {
    return []
  }
  if (!stored || typeof stored !== 'object') return []
  return parseAnnotations((stored as { chartAnnotations?: unknown }).chartAnnotations, storedAnnotationFrame(WOW_FLUTTER_KIND))
}

/** The fields a type's `params_json` carries for `display`, to merge over the panel's run settings. */
export function wowFlutterDisplayToParams(display: Readonly<WowFlutterDisplay>): Record<string, unknown> {
  return {
    chartView: display.view,
    chartWeighted: display.weighted,
    chartShowLeft: display.showLeft,
    chartShowRight: display.showRight,
    chartYAuto: display.yAuto,
    chartYPercent: display.yPercent,
    chartSpectrumAuto: display.spectrumAuto,
    chartSpectrumTopPercent: display.spectrumTopPercent,
    chartFreqFromHz: display.freqFromHz,
    chartFreqToHz: display.freqToHz,
    chartRpm: display.rpm,
    chartThickLines: display.thickLines,
  }
}
