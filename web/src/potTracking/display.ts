import { storedAnnotationFrame } from '../charts/annotationViews'
import { parseAnnotations, type ChartAnnotation } from '../measurements/chartAnnotations'
import { POT_TRACKING_KIND } from '../measurements/kinds'

/**
 * The potentiometer-tracking chart's display state, and the tolerance it is judged against. App.vue
 * holds these as refs; a stored type's `params_json` restores them through
 * `potTrackingDisplayFromParams`, which is what keeps the screen and a report from restoring a
 * measurement two ways.
 *
 * <p><b>The tolerance lives here and not in the run settings</b>, though the run stores it too: it
 * is a judgement of the curve rather than a setting of the measurement, and changing it after a run
 * re-judges the curve on screen without running again. Stored under the same two names the server's
 * `PotTrackingParameters` uses, so a type and a result carry it identically.</p>
 */
export interface PotTrackingDisplay {
  toleranceDb: number
  toleranceDownToDb: number
  /** The attenuation axis, dB: 0 at the left, the deepest at the right. */
  xFromDb: number
  xToDb: number
  /** The error axis, dB. */
  yTopDb: number
  yBottomDb: number
  /** The min–max band round each bin's mean. */
  showBand: boolean
  /** The ±tolerance lines and the depth they stop at. */
  showTolerance: boolean
  thickLines: boolean
}

/** ±3 dB of error over 0 to −90 dB: a ±1 dB tolerance reads as a third of the height, and the floor of a −20 dBV tone is in view. */
export const DEFAULT_POT_TRACKING_DISPLAY: Readonly<PotTrackingDisplay> = Object.freeze({
  toleranceDb: 1,
  toleranceDownToDb: -60,
  xFromDb: 0,
  xToDb: -90,
  yTopDb: 3,
  yBottomDb: -3,
  showBand: true,
  showTolerance: true,
  thickLines: true,
})

interface Stored {
  toleranceDb?: unknown
  toleranceDownToDb?: unknown
  chartXFromDb?: unknown
  chartXToDb?: unknown
  chartYTopDb?: unknown
  chartYBottomDb?: unknown
  chartShowBand?: unknown
  chartShowTolerance?: unknown
  chartThickLines?: unknown
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The display state a type's `params_json` restores, over `base`; every field guarded, unparsable JSON restores nothing. */
export function potTrackingDisplayFromParams(
  paramsJson: string | null | undefined,
  base: Readonly<PotTrackingDisplay> = DEFAULT_POT_TRACKING_DISPLAY,
): PotTrackingDisplay {
  const display: PotTrackingDisplay = { ...base }
  if (!paramsJson) return display

  let stored: Stored
  try {
    stored = JSON.parse(paramsJson) as Stored
  } catch {
    return display
  }
  if (!stored || typeof stored !== 'object') return display

  if (isNumber(stored.toleranceDb) && stored.toleranceDb > 0) display.toleranceDb = stored.toleranceDb
  if (isNumber(stored.toleranceDownToDb) && stored.toleranceDownToDb < 0) display.toleranceDownToDb = stored.toleranceDownToDb
  if (isNumber(stored.chartXFromDb)) display.xFromDb = stored.chartXFromDb
  if (isNumber(stored.chartXToDb)) display.xToDb = stored.chartXToDb
  if (isNumber(stored.chartYTopDb)) display.yTopDb = stored.chartYTopDb
  if (isNumber(stored.chartYBottomDb)) display.yBottomDb = stored.chartYBottomDb
  if (typeof stored.chartShowBand === 'boolean') display.showBand = stored.chartShowBand
  if (typeof stored.chartShowTolerance === 'boolean') display.showTolerance = stored.chartShowTolerance
  if (typeof stored.chartThickLines === 'boolean') display.thickLines = stored.chartThickLines

  return display
}

/**
 * The notes on the tracking chart a `params_json` carries -- a type's, which the screen restores, or
 * a result's frozen copy, which a report prints. Kept apart from {@link PotTrackingDisplay}: the
 * screen holds its notes in the one shared annotation store, so a copy in the display ref would be a
 * second list that goes stale the moment a note is moved.
 */
export function potTrackingAnnotationsFromParams(paramsJson: string | null | undefined): ChartAnnotation[] {
  if (!paramsJson) return []
  let stored: unknown
  try {
    stored = JSON.parse(paramsJson)
  } catch {
    return []
  }
  if (!stored || typeof stored !== 'object') return []
  return parseAnnotations((stored as { chartAnnotations?: unknown }).chartAnnotations, storedAnnotationFrame(POT_TRACKING_KIND))
}

/** The fields a type's `params_json` carries for `display`, to merge over the panel's run settings. */
export function potTrackingDisplayToParams(display: Readonly<PotTrackingDisplay>): Record<string, number | boolean> {
  return {
    toleranceDb: display.toleranceDb,
    toleranceDownToDb: display.toleranceDownToDb,
    chartXFromDb: display.xFromDb,
    chartXToDb: display.xToDb,
    chartYTopDb: display.yTopDb,
    chartYBottomDb: display.yBottomDb,
    chartShowBand: display.showBand,
    chartShowTolerance: display.showTolerance,
    chartThickLines: display.thickLines,
  }
}

/** Why the display's windows cannot be drawn, or null. A window with no width or height is refused rather than drawn empty. */
export function potTrackingDisplayInvalid(display: Readonly<PotTrackingDisplay>): string | null {
  if (!(display.xFromDb > display.xToDb)) return 'The attenuation axis must run from a level down to a deeper one: From above To.'
  if (!(display.yTopDb > display.yBottomDb)) return 'The error axis needs Top above Bottom.'
  if (!(display.toleranceDb > 0)) return 'The tolerance must be more than 0 dB.'
  if (!(display.toleranceDownToDb < 0)) return 'The tolerance applies down to an attenuation below 0 dB.'
  return null
}
