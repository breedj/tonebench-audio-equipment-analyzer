/**
 * The arithmetic behind the FFT chart toolbar's **Set axis** popover (HANDOVER.md §2.5): four typed
 * boxes, read together and either all applied or none.
 *
 * <p>Pure, so it is testable; the component only holds the four strings. <b>Nothing is applied
 * half-way</b>: a window with its ends the wrong way round, or a frequency at or below zero on a
 * log axis, is refused with the reason, and the boxes keep what was typed so it can be corrected.
 * A frequency is read with spaces and an underscore ignored and a trailing k as a thousand, so
 * "50 000", "50_000" and "50k" are all fifty kilohertz — the way it is printed on the axis.</p>
 */

export interface AxisDrafts {
  top: string
  bottom: string
  fromHz: string
  toHz: string
}

export interface AxisWindow {
  top: number
  bottom: number
  fromHz: number
  toHz: number
}

export type AxisParse = { ok: true; window: AxisWindow } | { ok: false; error: string }

/** A level box: a plain number, with the typographic minus accepted for the ASCII one. */
export function parseLevel(text: string): number | null {
  const cleaned = text.trim().replace(/−/g, '-')
  if (cleaned === '') return null
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

/** A frequency box: "50000", "50 000", "50_000", "50k", "1.5k". */
export function parseFrequency(text: string): number | null {
  let cleaned = text.trim().replace(/[\s_]/g, '')
  if (cleaned === '') return null
  let scale = 1
  if (/k$/i.test(cleaned)) {
    scale = 1000
    cleaned = cleaned.slice(0, -1)
  }
  // `Number('')` is 0, so a bare "k" would otherwise read as 0 Hz.
  if (cleaned === '') return null
  const value = Number(cleaned) * scale
  return Number.isFinite(value) ? value : null
}

export function parseAxisDrafts(drafts: AxisDrafts): AxisParse {
  const top = parseLevel(drafts.top)
  const bottom = parseLevel(drafts.bottom)
  const fromHz = parseFrequency(drafts.fromHz)
  const toHz = parseFrequency(drafts.toHz)
  if (top === null || bottom === null) return { ok: false, error: 'Top and Bottom must be numbers.' }
  if (top <= bottom) return { ok: false, error: 'Top must be above Bottom.' }
  if (fromHz === null || toHz === null) return { ok: false, error: 'From and To must be frequencies.' }
  if (fromHz <= 0) return { ok: false, error: 'From must be above 0 Hz — the axis is logarithmic.' }
  if (toHz <= fromHz) return { ok: false, error: 'To must be above From.' }
  return { ok: true, window: { top, bottom, fromHz, toHz } }
}

/**
 * How a window is written back into the boxes: levels as they are, frequencies grouped by thousands
 * with a space the way the design board prints "50 000", and both rounded to what anybody
 * would type — a zoom's window is a drag, and 1437.218 Hz is not a figure to edit.
 */
export function axisDraftsOf(window: AxisWindow): AxisDrafts {
  return {
    top: formatLevel(window.top),
    bottom: formatLevel(window.bottom),
    fromHz: formatFrequency(window.fromHz),
    toHz: formatFrequency(window.toHz),
  }
}

function formatLevel(db: number): string {
  return String(Math.round(db * 10) / 10)
}

function formatFrequency(hz: number): string {
  const rounded = hz >= 100 ? Math.round(hz) : Math.round(hz * 100) / 100
  const [whole, fraction] = String(rounded).split('.')
  const grouped = whole.length > 4 ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : whole
  return fraction ? `${grouped}.${fraction}` : grouped
}
