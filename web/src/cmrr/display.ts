import { storedAnnotationFrame } from '../charts/annotationViews'
import { parseAnnotations, type ChartAnnotation } from '../measurements/chartAnnotations'
import { CMRR_KIND } from '../measurements/kinds'

/**
 * The CMRR chart's display state. App.vue holds it as one ref; a stored type's `params_json`
 * restores it through `cmrrDisplayFromParams`, which a report reads too, so the screen and paper
 * cannot restore a measurement two ways.
 */

/** The rejection itself, or the two gains it is the difference of. */
export type CmrrTrace = 'cmrr' | 'gains'

export interface CmrrDisplay {
  trace: CmrrTrace
  showLeft: boolean
  showRight: boolean
  freqFromHz: number
  freqToHz: number
  /** True: the dB axis fits the curves. False: it holds `yTop`/`yBottom`. */
  yAuto: boolean
  yTop: number
  yBottom: number
  thickLines: boolean
}

export const DEFAULT_CMRR_DISPLAY: Readonly<CmrrDisplay> = Object.freeze({
  trace: 'cmrr' as CmrrTrace,
  showLeft: true,
  showRight: true,
  freqFromHz: 20,
  freqToHz: 20000,
  yAuto: true,
  yTop: 120,
  yBottom: 0,
  thickLines: true,
})

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

interface Stored {
  chartTrace?: unknown
  chartShowLeft?: unknown
  chartShowRight?: unknown
  chartFreqFromHz?: unknown
  chartFreqToHz?: unknown
  chartYAuto?: unknown
  chartYTop?: unknown
  chartYBottom?: unknown
  chartThickLines?: unknown
}

/** The display state a type's `params_json` restores, over `base`; every field guarded, unparsable JSON restores nothing. */
export function cmrrDisplayFromParams(paramsJson: string | null | undefined, base: Readonly<CmrrDisplay> = DEFAULT_CMRR_DISPLAY): CmrrDisplay {
  const display: CmrrDisplay = { ...base }
  if (!paramsJson) return display

  let stored: Stored
  try {
    stored = JSON.parse(paramsJson) as Stored
  } catch {
    return display
  }
  if (!stored || typeof stored !== 'object') return display

  if (stored.chartTrace === 'cmrr' || stored.chartTrace === 'gains') display.trace = stored.chartTrace
  if (typeof stored.chartShowLeft === 'boolean') display.showLeft = stored.chartShowLeft
  if (typeof stored.chartShowRight === 'boolean') display.showRight = stored.chartShowRight
  if (isNumber(stored.chartFreqFromHz) && isNumber(stored.chartFreqToHz) && stored.chartFreqFromHz < stored.chartFreqToHz) {
    display.freqFromHz = stored.chartFreqFromHz
    display.freqToHz = stored.chartFreqToHz
  }
  if (typeof stored.chartYAuto === 'boolean') display.yAuto = stored.chartYAuto
  if (isNumber(stored.chartYTop)) display.yTop = stored.chartYTop
  if (isNumber(stored.chartYBottom)) display.yBottom = stored.chartYBottom
  if (typeof stored.chartThickLines === 'boolean') display.thickLines = stored.chartThickLines

  return display
}

/** The notes on the CMRR chart a `params_json` carries -- see monitorAnnotationsFromParams. */
export function cmrrAnnotationsFromParams(paramsJson: string | null | undefined): ChartAnnotation[] {
  if (!paramsJson) return []
  let stored: unknown
  try {
    stored = JSON.parse(paramsJson)
  } catch {
    return []
  }
  if (!stored || typeof stored !== 'object') return []
  return parseAnnotations((stored as { chartAnnotations?: unknown }).chartAnnotations, storedAnnotationFrame(CMRR_KIND))
}

/** The fields a type's `params_json` carries for `display`, to merge over the panel's run settings. */
export function cmrrDisplayToParams(display: Readonly<CmrrDisplay>): Record<string, unknown> {
  return {
    chartTrace: display.trace,
    chartShowLeft: display.showLeft,
    chartShowRight: display.showRight,
    chartFreqFromHz: display.freqFromHz,
    chartFreqToHz: display.freqToHz,
    chartYAuto: display.yAuto,
    chartYTop: display.yTop,
    chartYBottom: display.yBottom,
    chartThickLines: display.thickLines,
  }
}
