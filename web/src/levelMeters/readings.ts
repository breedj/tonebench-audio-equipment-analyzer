/**
 * What the Meters tab shows from the frames: each meter's value on its own scale, now and at its
 * highest. The highest is kept in the units the frames carry, so changing a scale or a reference
 * re-reads it instead of losing it.
 */
import type { LevelMetersFrame } from '../streaming/protocol'
import { dbvToDbu, ppmScale } from './scales'
import { ppmReferenceDbu, type LevelMeterSettings, type MeterId } from './settings'

/** The levels one frame carries, or the highest of each since Reset. */
export type MeterLevels = Pick<LevelMetersFrame, 'peakDbfs' | 'rmsFastDbv' | 'rmsSlowDbv' | 'vuDbv' | 'ppmTypeIDbv' | 'ppmTypeIIDbv' | 'over'>

const LEVELS = ['peakDbfs', 'rmsFastDbv', 'rmsSlowDbv', 'vuDbv', 'ppmTypeIDbv', 'ppmTypeIIDbv'] as const

/** The highest of each level with this frame counted in, and whether any sample reached full scale. */
export function holdHighest(held: MeterLevels | null, frame: MeterLevels): MeterLevels {
  const next = { over: frame.over || (held?.over ?? false) } as MeterLevels
  for (const key of LEVELS) next[key] = held ? Math.max(held[key], frame[key]) : frame[key]
  return next
}

/** A meter's value on its own scale: dBFS, the RMS unit, VU, or dB over the programme meter's reference mark. */
export function meterValue(id: MeterId, levels: MeterLevels, settings: LevelMeterSettings): number {
  switch (id) {
    case 'dbfs':
      return levels.peakDbfs
    case 'rms': {
      const dbv = settings.rmsTime === 'fast' ? levels.rmsFastDbv : levels.rmsSlowDbv
      return settings.rmsUnit === 'dbu' ? dbvToDbu(dbv) : dbv
    }
    case 'vu':
      return dbvToDbu(levels.vuDbv) - settings.vuReferenceDbu
    case 'ppm': {
      const dbv = ppmScale(settings.ppmScale).type === 'I' ? levels.ppmTypeIDbv : levels.ppmTypeIIDbv
      return dbvToDbu(dbv) - ppmReferenceDbu(settings)
    }
  }
}
