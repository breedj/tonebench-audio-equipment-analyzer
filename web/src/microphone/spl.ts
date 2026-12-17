/**
 * Sound pressure from volts: what a microphone's sensitivity makes of a level in dBV.
 *
 * <p>A microphone of S mV/Pa produces S/1000 V for 1 Pa, and 1 Pa is 20·log10(1 / 20 µPa)
 * = <b>93.979 dB SPL</b> — not 94, which is the rounded figure a calibrator is sold at, and this
 * app reads hundredths. So a level of L dBV is
 *
 *   L + 93.979 − 20·log10(S / 1000)  dB SPL
 *
 * <p>Per channel, because each input carries its own microphone; a channel with no sensitivity has
 * no sound pressure at all, which callers draw as absent rather than as a level in some other unit.
 * Where the sensitivity comes from is the caller's question — `splReference.ts` answers it for a
 * live trace and for a stored one, which are different answers.</p>
 */

/** dB SPL of 1 Pa: 20·log10(1 Pa / 20 µPa). */
export const SPL_OF_ONE_PASCAL_DB = 20 * Math.log10(1 / 20e-6)

/** The offset to add to a dBV level for dB SPL, or null with no usable sensitivity. */
export function splOffsetDb(sensitivityMvPerPa: number | null | undefined): number | null {
  if (sensitivityMvPerPa == null || !(sensitivityMvPerPa > 0) || !Number.isFinite(sensitivityMvPerPa)) return null
  return SPL_OF_ONE_PASCAL_DB - 20 * Math.log10(sensitivityMvPerPa / 1000)
}

/**
 * What the spectrum's legend row says under dB SPL about a channel it cannot draw: the channel
 * would be shown, and has no sensitivity to convert by. Null when every shown channel converts.
 * An absent trace with nothing to say why reads as a dead input.
 */
export function splMissingNote(sensitivities: readonly (number | null)[], shown: readonly boolean[]): string | null {
  const missing = ['L', 'R'].filter((_, ch) => shown[ch] && splOffsetDb(sensitivities[ch]) === null)
  if (missing.length === 0) return null
  return `${missing.join(' and ')}: no microphone sensitivity, not drawn`
}
