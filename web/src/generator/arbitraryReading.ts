import type { ArbitrarySettings } from '../api/client'

/**
 * What the panel says about an arbitrary stimulus whose file was longer than the longest loop the
 * analyzer will build.
 *
 * A module rather than a computed in the panel for this project's usual reason — nothing in a
 * `.vue` is testable here — and because the message has to say three things at once and get the
 * arithmetic for all three right: what is playing, what the file holds, and that the stretch is
 * the opening one rather than some excerpt the app chose.
 *
 * Null where nothing was cut, which is the ordinary case and must cost the panel no line at all.
 */
export function arbitraryTruncationNote(reading: ArbitrarySettings | null): string | null {
  if (!reading) return null

  const used = reading.sourceFrames ?? 0
  const held = reading.sourceFramesAvailable ?? 0
  const rate = reading.sourceSampleRateHz ?? 0
  if (used <= 0 || held <= used || rate <= 0) return null

  return (
    `Playing the first ${formatDuration(used / rate)} of a ` +
    `${formatDuration(held / rate)} file — the longest loop this analyzer will build at ` +
    `${(reading.frames ?? 0).toLocaleString()} frames. Use a shorter excerpt to choose a ` +
    `different part of it.`
  )
}

/**
 * A duration a reader can act on: seconds under a minute, minutes and seconds past one.
 *
 * Not `toPrecision` like the figures above it, because this one is a *length of music* rather than
 * a measurement — "4 min 12 s" is what somebody compares against the file they chose, where
 * "252.3 s" has to be converted first.
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—'
  if (seconds < 60) return `${seconds.toPrecision(3)} s`

  const whole = Math.round(seconds)
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}
