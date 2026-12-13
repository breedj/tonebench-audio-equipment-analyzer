import { storedAnnotationFrame } from '../charts/annotationViews'
import { parseAnnotations, type ChartAnnotation } from '../measurements/chartAnnotations'
import { INPUT_NOISE_KIND } from '../measurements/kinds'

/**
 * The input-noise chart's display state. App.vue holds it as one ref; a stored type's
 * `params_json` restores it through `inputNoiseDisplayFromParams`, which a report reads too, so the
 * screen and paper cannot restore a measurement two ways.
 */

/** Which density is on the left axis: referred to the DUT's input, or as it came out. */
export type InputNoiseTrace = 'input' | 'output'

/** dBV/√Hz on a linear axis, or nV/√Hz on a log one -- the datasheet's unit. */
export type InputNoiseUnit = 'dbv' | 'nv'

export interface InputNoiseDisplay {
  trace: InputNoiseTrace
  unit: InputNoiseUnit
  /** The gain the density was divided by, on the right axis. */
  showGain: boolean
  /** The analyzer's own floor, where the run captured it. */
  showFloor: boolean
  showLeft: boolean
  showRight: boolean
  freqFromHz: number
  freqToHz: number
  /** True: the density axis fits the curves. False: it holds `yTop`/`yBottom`, in dBV/√Hz whatever the unit. */
  yAuto: boolean
  yTop: number
  yBottom: number
  thickLines: boolean
}

export const DEFAULT_INPUT_NOISE_DISPLAY: Readonly<InputNoiseDisplay> = Object.freeze({
  trace: 'input' as InputNoiseTrace,
  unit: 'nv' as InputNoiseUnit,
  showGain: true,
  showFloor: true,
  showLeft: true,
  showRight: true,
  freqFromHz: 20,
  freqToHz: 20000,
  yAuto: true,
  yTop: -120,
  yBottom: -180,
  thickLines: true,
})

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

interface Stored {
  chartTrace?: unknown
  chartUnit?: unknown
  chartShowGain?: unknown
  chartShowFloor?: unknown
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
export function inputNoiseDisplayFromParams(
  paramsJson: string | null | undefined,
  base: Readonly<InputNoiseDisplay> = DEFAULT_INPUT_NOISE_DISPLAY,
): InputNoiseDisplay {
  const display: InputNoiseDisplay = { ...base }
  if (!paramsJson) return display

  let stored: Stored
  try {
    stored = JSON.parse(paramsJson) as Stored
  } catch {
    return display
  }
  if (!stored || typeof stored !== 'object') return display

  if (stored.chartTrace === 'input' || stored.chartTrace === 'output') display.trace = stored.chartTrace
  if (stored.chartUnit === 'dbv' || stored.chartUnit === 'nv') display.unit = stored.chartUnit
  if (typeof stored.chartShowGain === 'boolean') display.showGain = stored.chartShowGain
  if (typeof stored.chartShowFloor === 'boolean') display.showFloor = stored.chartShowFloor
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

/** The notes on the input-noise chart a `params_json` carries -- see monitorAnnotationsFromParams. */
export function inputNoiseAnnotationsFromParams(paramsJson: string | null | undefined): ChartAnnotation[] {
  if (!paramsJson) return []
  let stored: unknown
  try {
    stored = JSON.parse(paramsJson)
  } catch {
    return []
  }
  if (!stored || typeof stored !== 'object') return []
  return parseAnnotations((stored as { chartAnnotations?: unknown }).chartAnnotations, storedAnnotationFrame(INPUT_NOISE_KIND))
}

/** The fields a type's `params_json` carries for `display`, to merge over the panel's run settings. */
export function inputNoiseDisplayToParams(display: Readonly<InputNoiseDisplay>): Record<string, unknown> {
  return {
    chartTrace: display.trace,
    chartUnit: display.unit,
    chartShowGain: display.showGain,
    chartShowFloor: display.showFloor,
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
