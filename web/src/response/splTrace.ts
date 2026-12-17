/**
 * The frequency-response chart's FR view in dB SPL instead of dBV.
 *
 * <p><b>Only the two input traces</b> — `Left` and `Right`, each input's own corrected level, which
 * the server stores in dBV. `Gain` is left over right, a ratio: it has no sound pressure, so dB SPL
 * is offered on the FR view and never on the Gain view. That is the opposite of what a reader
 * reaches for — an acoustic run is usually read as Gain, microphone over electrical reference — and
 * the manual says so: in dB SPL the curve to read is the microphone's own input.</p>
 *
 * <p><b>Each input converts with its own sensitivity</b>, the live run with the microphone in force
 * (`liveSensitivityMvPerPa`) and a stored result with what it recorded
 * (`storedSensitivityMvPerPa`) — the FFT screen's two answers, for the same reasons. An input with
 * none has no sound pressure and is not drawn.</p>
 *
 * <p>Only the levels move. The corners, the reference band's position, phase, coherence and delay
 * are all relative and stay as they are; `peakDb` and `referenceDb` are levels and move with the
 * curve, or the bandwidth markers would be drawn 90 dB below it.</p>
 */
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { splOffsetDb } from '../microphone/spl'

export type ResponseLevelUnit = 'dBV' | 'dBSPL'

export function parseResponseLevelUnit(value: unknown): ResponseLevelUnit {
  return value === 'dBSPL' ? 'dBSPL' : 'dBV'
}

/** Which input a trace is the level of, or null for a trace that is not an input's own level. */
export function inputChannelOf(kind: ResponseTrace['kind']): 0 | 1 | null {
  return kind === 'Left' ? 0 : kind === 'Right' ? 1 : null
}

/** `trace` moved by `offsetDb`: every level, and nothing relative. */
export function shiftTrace(trace: ResponseTrace, offsetDb: number): ResponseTrace {
  if (offsetDb === 0) return trace
  return {
    ...trace,
    magnitudeMinDb: trace.magnitudeMinDb.map((v) => v + offsetDb),
    magnitudeMaxDb: trace.magnitudeMaxDb.map((v) => v + offsetDb),
    peakDb: trace.peakDb + offsetDb,
    referenceDb: trace.referenceDb === null ? null : trace.referenceDb + offsetDb,
  }
}

/**
 * `trace` in `unit`, given the sensitivity of the input it belongs to; null when it cannot be shown
 * in that unit — a trace that is not an input's level, or an input with no sensitivity.
 */
export function traceInUnit(
  trace: ResponseTrace,
  unit: ResponseLevelUnit,
  sensitivityMvPerPa: number | null,
): ResponseTrace | null {
  if (unit === 'dBV') return trace
  if (inputChannelOf(trace.kind) === null) return null
  const offset = splOffsetDb(sensitivityMvPerPa)
  return offset === null ? null : shiftTrace(trace, offset)
}

/**
 * What the legend row says about a ticked input the chart cannot draw in dB SPL. Null when every
 * ticked input converts. An absent curve with nothing to say why reads as a dead input.
 */
export function responseSplMissingNote(
  shown: { left: boolean; right: boolean },
  sensitivities: readonly [number | null, number | null],
): string | null {
  const missing = [shown.left && splOffsetDb(sensitivities[0]) === null ? 'L' : null, shown.right && splOffsetDb(sensitivities[1]) === null ? 'R' : null]
    .filter((x): x is string => x !== null)
  return missing.length === 0 ? null : `${missing.join(' and ')}: no microphone sensitivity, not drawn`
}
