/**
 * The goniometer's picture: one level per direction, clockwise from mono, turned into outlines.
 *
 * <p>The analyzer sends the highest level in each direction over about 40 ms (Tonebench.Dsp's
 * Goniometer, which also says why the circle is twice the angle). What is added here is time: an
 * outline that falls quickly and shows the sound as it is now, one that falls slowly and shows where
 * it has been, and the highest since Run.</p>
 */
import type { GoniometerSettings } from './settings'

/** Falls like the programme meters and the dBFS bar: 20 dB in 1.7 s. */
export const RECENT_FALL_DB_PER_S = 20 / 1.7
/** Fast enough to follow a beat, slow enough that the outline of one frame joins that of the next. */
export const NOW_FALL_DB_PER_S = 80

export type Levels = readonly number[]

/** An outline one frame on: up at once, down at its own rate. */
export function follow(previous: Levels | null, now: Levels, intervalS: number, fallDbPerS: number): number[] {
  const fall = intervalS * fallDbPerS
  return now.map((level, i) => Math.max(level, (previous?.[i] ?? -Infinity) - fall))
}

/** The highest seen in each direction. */
export function highestOf(previous: Levels | null, now: Levels): number[] {
  return follow(previous, now, 0, 0)
}

/**
 * The level at the outer ring: the one typed, or the highest reading rounded up to the next 5 dB.
 *
 * <p>Off the highest since Run rather than the level now, so the rings stay put while the sound
 * moves under them.</p>
 */
export function outerRingDbv(settings: GoniometerSettings, highest: Levels | null): number {
  if (settings.topDbv !== null) return settings.topDbv
  const loudest = highest ? Math.max(...highest) : -Infinity
  // A hair of tolerance, or a tone at exactly 0 dBV takes 0 on one run and 5 on the next.
  return loudest > -190 ? Math.ceil((loudest - 0.05) / 5) * 5 + 0 : 0
}

/** Four rings, the outer one first. */
export function ringLevels(topDbv: number, rangeDb: number): number[] {
  return [0, 1, 2, 3].map((k) => topDbv - (k * rangeDb) / 4)
}

/** A level's distance from the centre, 0 to 1. */
export function radiusOf(levelDbv: number, topDbv: number, rangeDb: number): number {
  return Math.min(1, Math.max(0, (levelDbv - topDbv + rangeDb) / rangeDb))
}

/** Where a direction (degrees clockwise from the top) falls at a radius, about the origin with y down. */
export function pointAt(degrees: number, radius: number): { x: number; y: number } {
  const angle = (degrees * Math.PI) / 180
  return { x: radius * Math.sin(angle), y: -radius * Math.cos(angle) }
}

/** The outline as an SVG path of the given size, or nothing where every direction is at the centre. */
export function outlinePath(levels: Levels | null, topDbv: number, rangeDb: number, size: number): string {
  if (!levels || levels.length === 0) return ''
  const radii = levels.map((level) => radiusOf(level, topDbv, rangeDb))
  if (radii.every((r) => r === 0)) return ''
  const points = radii.map((radius, i) => {
    const { x, y } = pointAt((i * 360) / levels.length, radius * size)
    return `${x.toFixed(1)} ${y.toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

/** "+0.98", "−0.50", "0.00": signed, as the sign is the reading. */
export function formatCorrelation(value: number): string {
  const text = Math.abs(value).toFixed(2)
  if (text === '0.00') return text
  return (value < 0 ? '−' : '+') + text
}

/** Which input is louder and by how much: "R +1.2 dB", or "even". */
export function formatBalance(leftDbv: number, rightDbv: number): string {
  const difference = rightDbv - leftDbv
  const text = Math.abs(difference).toFixed(1)
  if (text === '0.0') return 'even'
  return `${difference > 0 ? 'R' : 'L'} +${text} dB`
}
