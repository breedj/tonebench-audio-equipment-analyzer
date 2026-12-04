import type { DeviceStatus, GeneratorTone } from '../api/client'

/**
 * The tones each generator channel was playing while the capture on screen was taken, by channel.
 *
 * <p>The Gain tile is the fundamental's level less the played tone's, and it read the tones off the
 * live device status. The app's Stop silences the generator, so a capture read after Stop -- which
 * is when anybody reads one -- lost its Gain tile, and so did its report. The staged form is no
 * answer: it holds the sine generator's tone rows whatever the stimulus, where the device reports
 * the <i>effective</i> list (a snapped tone, a square's fundamental at its own level).</p>
 *
 * <p>So the live list is followed while acquiring, a disabled channel counting as no tone, and
 * held once stopped. It is part of the parked FFT display, so it goes with the capture it describes
 * when the measurement on screen changes.</p>
 */
export type CaptureTones = Record<number, GeneratorTone[]>

/** The next value of {@link CaptureTones} for a status poll: the live tones while acquiring, the held ones otherwise. Returns `previous` itself when nothing changed. */
export function nextCaptureTones(previous: CaptureTones, status: DeviceStatus | null | undefined): CaptureTones {
  if (!status?.acquiring) return previous
  const left = status.generatorLeft.enabled ? status.generatorLeft.tones : []
  const right = status.generatorRight.enabled ? status.generatorRight.tones : []
  if (sameTones(previous[0], left) && sameTones(previous[1], right)) return previous
  return { 0: left, 1: right }
}

function sameTones(a: readonly GeneratorTone[] | undefined, b: readonly GeneratorTone[]): boolean {
  if (a === undefined || a.length !== b.length) return false
  return a.every((t, i) => t.freqHz === b[i].freqHz && t.ampDbv === b[i].ampDbv)
}
