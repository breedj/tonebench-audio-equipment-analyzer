/**
 * Which sensitivity converts a trace to dB SPL — two different answers, and the difference matters.
 *
 * <p><b>A live trace</b> is corrected by the microphone in force on its input now: the pipeline
 * applies the assignment as it stands, and a stopped capture is analysed again when that changes
 * (phase 3's re-analysis), so the trace on screen and the assignment always agree. Its sensitivity
 * is therefore the assigned microphone's, read from the library — and none at all while microphone
 * correction is switched off, the trace then being in the analyzer's volts.</p>
 *
 * <p><b>A stored result</b> converts with the sensitivity it recorded when it was measured
 * (`params_json.microphones`), never with today's: a microphone re-calibrated, renamed or deleted
 * since must not move an old result on the axis, and a result imported from another bench names a
 * microphone this bench may not have at all.</p>
 */
import type { MeasurementDetail } from '../api/client'
import { useMicrophones } from './useMicrophones'

/** The live sensitivity on `channel` (0 left, 1 right), or null — see the file comment. */
export function liveSensitivityMvPerPa(channel: number): number | null {
  const store = useMicrophones()
  const inputs = store.inputs.value
  if (!inputs.enabled) return null
  const name = channel === 0 ? inputs.left : channel === 1 ? inputs.right : null
  return store.find(name)?.sensitivityMvPerPa ?? null
}

interface StoredMicrophones {
  left?: { name?: string; sensitivityMvPerPa?: number | null } | null
  right?: { name?: string; sensitivityMvPerPa?: number | null } | null
}

/** Parsed once per result: every column of every redraw asks. */
const parsed = new WeakMap<object, StoredMicrophones | null>()

function storedMicrophones(detail: Pick<MeasurementDetail, 'paramsJson'>): StoredMicrophones | null {
  if (parsed.has(detail)) return parsed.get(detail) ?? null
  let found: StoredMicrophones | null = null
  try {
    const params = JSON.parse(detail.paramsJson) as { microphones?: StoredMicrophones | null }
    found = params?.microphones ?? null
  } catch {
    found = null
  }
  parsed.set(detail, found)
  return found
}

/** The sensitivity a stored result recorded on `channel`, or null — see the file comment. */
export function storedSensitivityMvPerPa(detail: Pick<MeasurementDetail, 'paramsJson'>, channel: number): number | null {
  const mics = storedMicrophones(detail)
  const mic = channel === 0 ? mics?.left : channel === 1 ? mics?.right : null
  return mic?.sensitivityMvPerPa ?? null
}

/** The microphone name a stored result recorded on `channel`, for saying why a trace has no SPL. */
export function storedMicrophoneName(detail: Pick<MeasurementDetail, 'paramsJson'>, channel: number): string | null {
  const mics = storedMicrophones(detail)
  const mic = channel === 0 ? mics?.left : channel === 1 ? mics?.right : null
  return mic?.name ?? null
}
