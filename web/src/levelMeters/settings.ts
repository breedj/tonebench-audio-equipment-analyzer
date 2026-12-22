/**
 * The Meters tab's settings, stored with the measurement as one object (`chartMeters` in its
 * params_json; opaque to the server). Read field by field against the defaults, so a document
 * another build wrote can cost a field and never the tab.
 */
import { DEFAULT_VU_REFERENCE_DBU, PPM_SCALES, ppmScale, type PpmScaleId } from './scales'

export type MeterId = 'dbfs' | 'rms' | 'vu' | 'ppm'

export const METERS: readonly { id: MeterId; name: string; title: string }[] = [
  { id: 'dbfs', name: 'dBFS', title: 'How close the analyzer’s input is to clipping: the sample peak against the converter’s full scale on the range in force.' },
  { id: 'rms', name: 'dBV', title: 'True RMS level at the DUT, in dBV or dBu.' },
  { id: 'vu', name: 'VU', title: 'The VU meter: average-reading, 300 ms, on its own scale.' },
  { id: 'ppm', name: 'Programme', title: 'The programme meter (PPM): quasi-peak, quick to rise and slow to fall, on a BBC, EBU, DIN or Nordic scale.' },
]

export interface LevelMeterSettings {
  /** Which meters are drawn. Never empty. */
  shown: MeterId[]
  rmsTime: 'fast' | 'slow'
  rmsUnit: 'dbv' | 'dbu'
  /** The level that reads 0 VU, dBu. */
  vuReferenceDbu: number
  ppmScale: PpmScaleId
  /** The level that reads the scale's reference mark, dBu; null is the standard's own. */
  ppmReferenceDbu: number | null
}

/** A reference outside this is a typing error, not a level anybody lines a meter up on. */
export const REFERENCE_LIMIT_DBU = 60

export function defaultLevelMeterSettings(): LevelMeterSettings {
  return {
    shown: METERS.map((m) => m.id),
    rmsTime: 'fast',
    rmsUnit: 'dbv',
    vuReferenceDbu: DEFAULT_VU_REFERENCE_DBU,
    ppmScale: 'ebu',
    ppmReferenceDbu: null,
  }
}

export function validReference(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= REFERENCE_LIMIT_DBU
}

export function parseLevelMeterSettings(stored: unknown): LevelMeterSettings {
  const settings = defaultLevelMeterSettings()
  if (typeof stored !== 'object' || stored === null) return settings
  const s = stored as Record<string, unknown>
  if (Array.isArray(s.shown)) {
    const wanted = s.shown
    const shown = METERS.map((m) => m.id).filter((id) => wanted.includes(id))
    if (shown.length > 0) settings.shown = shown
  }
  if (s.rmsTime === 'fast' || s.rmsTime === 'slow') settings.rmsTime = s.rmsTime
  if (s.rmsUnit === 'dbv' || s.rmsUnit === 'dbu') settings.rmsUnit = s.rmsUnit
  if (validReference(s.vuReferenceDbu)) settings.vuReferenceDbu = s.vuReferenceDbu
  const scale = PPM_SCALES.find((p) => p.id === s.ppmScale)
  if (scale) settings.ppmScale = scale.id
  if (validReference(s.ppmReferenceDbu)) settings.ppmReferenceDbu = s.ppmReferenceDbu
  return settings
}

/** The level at the programme meter's reference mark: the typed one, or the scale's own. */
export function ppmReferenceDbu(settings: LevelMeterSettings): number {
  return settings.ppmReferenceDbu ?? ppmScale(settings.ppmScale).defaultReferenceDbu
}

/** One meter switched on or off; the last one stays, an empty tab saying nothing about why. */
export function toggleMeter(settings: LevelMeterSettings, id: MeterId): LevelMeterSettings {
  const on = settings.shown.includes(id)
  if (on && settings.shown.length === 1) return settings
  const shown = METERS.map((m) => m.id).filter((m) => (m === id ? !on : settings.shown.includes(m)))
  return { ...settings, shown }
}

/** Another scale, on its own reference level: 0 dBu typed for a BBC meter is not what a DIN one is lined up on. */
export function withPpmScale(settings: LevelMeterSettings, id: PpmScaleId): LevelMeterSettings {
  return { ...settings, ppmScale: id, ppmReferenceDbu: null }
}
