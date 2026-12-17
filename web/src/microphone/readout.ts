/**
 * What the status bar's microphone chip says, and the arithmetic the library dialog shows beside
 * each entry. Here rather than in the components because nothing in a `.vue` is testable here —
 * `device/statusReadout.ts`'s arrangement.
 *
 * <p><b>The chip reads the server's answer</b> — the device status, polled — never the library
 * document, for the external-gain badge's reason: what the bar shows has to be what every
 * measurement is corrected by, and only the server knows that.</p>
 */
import type { DeviceStatus, MicCalPoint } from '../api/client'

/** Longest name the chip prints before it shortens one; the full name is on the tooltip. */
export const CHIP_NAME_MAX = 18

export type MicrophoneChipTone = 'none' | 'assigned' | 'oneSided'

export interface MicrophoneChip {
  /** Drawn at all — only once microphone correction is switched on in Configuration. */
  show: boolean
  tone: MicrophoneChipTone
  left: string
  right: string
  title: string
}

/** A name for a narrow place: whole when it fits, else its start and an ellipsis. */
export function shortName(name: string, max = CHIP_NAME_MAX): string {
  const trimmed = name.trim()
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1).trimEnd()}…`
}

/**
 * The chip for a status.
 *
 * <p><b>One-sided is its own tone</b>, because it is this feature's one real hazard: a measurement
 * that compares the two inputs — impedance, crosstalk, potentiometer tracking — reads the
 * microphone's curve as part of the answer when only one input is corrected. It is also the
 * ordinary acoustic bench (a microphone on the left, the electrical reference on the right), so it
 * is said rather than refused.</p>
 */
export function microphoneChip(status: DeviceStatus | null): MicrophoneChip {
  const enabled = status?.microphonesEnabled === true
  const left = status?.microphoneLeft ?? null
  const right = status?.microphoneRight ?? null
  const tone: MicrophoneChipTone = left === null && right === null ? 'none' : left !== null && right !== null ? 'assigned' : 'oneSided'

  let title: string
  if (tone === 'none')
    title = 'Microphone correction is on, with no microphone on either input, so every level is as measured. Click to choose one.'
  else {
    const lines = [`Left: ${left ?? 'none'}`, `Right: ${right ?? 'none'}`]
    lines.push(
      tone === 'oneSided'
        ? 'Only one input is corrected. That is right for a microphone against an electrical reference, and wrong for a measurement that compares the two inputs: impedance, crosstalk and potentiometer tracking read the microphone’s curve as part of the result.'
        : 'Every reading on each input is corrected by its microphone’s calibration.',
    )
    lines.push('Click to change.')
    title = lines.join('\n')
  }

  return {
    show: enabled,
    tone,
    left: left === null ? '—' : shortName(left),
    right: right === null ? '—' : shortName(right),
    title,
  }
}

/**
 * Sensitivity as a level: dBV for 1 Pa, i.e. at 94 dB SPL. The second spelling microphone
 * datasheets use, and the one a reader can subtract from a level on screen.
 */
export function mvPerPaToDbv(mvPerPa: number): number {
  return 20 * Math.log10(mvPerPa / 1000)
}

export function dbvToMvPerPa(dbv: number): number {
  return 1000 * Math.pow(10, dbv / 20)
}

/** "11.9 mV/Pa · −38.49 dBV", or a dash for none. Three significant figures, which is what a datasheet gives. */
export function formatSensitivity(mvPerPa: number | null | undefined): string {
  if (mvPerPa == null || !(mvPerPa > 0)) return '—'
  const mv = Number(mvPerPa.toPrecision(3))
  return `${mv} mV/Pa · ${mvPerPaToDbv(mvPerPa).toFixed(2).replace('-', '−')} dBV`
}

export interface CalSpan {
  loHz: number
  hiHz: number
  minDb: number
  maxDb: number
  hasPhase: boolean
}

/** What a file covers, for the one-line summary beside an entry. Null for an empty one, which the server refuses anyway. */
export function calSpan(points: readonly MicCalPoint[]): CalSpan | null {
  if (points.length === 0) return null
  let minDb = Infinity
  let maxDb = -Infinity
  for (const p of points) {
    minDb = Math.min(minDb, p.gainDb)
    maxDb = Math.max(maxDb, p.gainDb)
  }
  return {
    loHz: points[0].freqHz,
    hiHz: points[points.length - 1].freqHz,
    minDb,
    maxDb,
    hasPhase: points.some((p) => p.phaseDeg != null),
  }
}

function formatHz(hz: number): string {
  if (hz >= 1000) return `${Number((hz / 1000).toPrecision(3))} kHz`
  return `${Number(hz.toPrecision(3))} Hz`
}

function formatDb(db: number): string {
  const text = db.toFixed(1)
  return db > 0 ? `+${text}` : text.replace('-', '−')
}

/** "20 Hz – 20 kHz · −1.2 to +2.4 dB · with phase". */
export function formatCalSpan(span: CalSpan | null): string {
  if (span === null) return 'no rows'
  const parts = [`${formatHz(span.loHz)} – ${formatHz(span.hiHz)}`, `${formatDb(span.minDb)} to ${formatDb(span.maxDb)} dB`]
  if (span.hasPhase) parts.push('with phase')
  return parts.join(' · ')
}
