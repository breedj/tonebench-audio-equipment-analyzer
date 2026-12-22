/**
 * The Goniometer tab's settings, stored with the measurement as one object (`chartGoniometer` in its
 * params_json; opaque to the server). Read field by field against the defaults, as the Meters tab's
 * are, so a document another build wrote can cost a field and never the tab.
 */
export const RANGES_DB = [20, 40, 60, 80] as const
export type GoniometerRangeDb = (typeof RANGES_DB)[number]

export interface GoniometerSettings {
  /** From the centre to the outer ring, dB. */
  rangeDb: GoniometerRangeDb
  /** The level at the outer ring, dBV; null follows the highest reading. */
  topDbv: number | null
  /** Draw the outline of the highest level seen in each direction. */
  showHighest: boolean
}

/** An outer ring beyond this is a typing error, not a level either input can carry. */
export const TOP_LIMIT_DBV = 200

export function defaultGoniometerSettings(): GoniometerSettings {
  return { rangeDb: 40, topDbv: null, showHighest: true }
}

export function validTop(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= TOP_LIMIT_DBV
}

export function parseGoniometerSettings(stored: unknown): GoniometerSettings {
  const settings = defaultGoniometerSettings()
  if (typeof stored !== 'object' || stored === null) return settings
  const s = stored as Record<string, unknown>
  const range = RANGES_DB.find((r) => r === s.rangeDb)
  if (range) settings.rangeDb = range
  if (validTop(s.topDbv)) settings.topDbv = s.topDbv
  if (typeof s.showHighest === 'boolean') settings.showHighest = s.showHighest
  return settings
}
