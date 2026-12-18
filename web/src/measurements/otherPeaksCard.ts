/**
 * What the FFT screen's Other peaks tab says about one channel: the rows, what each peak most likely
 * is, the header's figures, and the text Copy and CSV hand out.
 *
 * <p>Pure, so it can be tested -- nothing in a `.vue` is testable here. OtherPeaksTable.vue draws
 * it, in the shape of the Harmonics tab's card (measurements/harmonicsCard.ts) so the two read
 * against each other.</p>
 *
 * <p><b>What a peak is said to be is a match on frequency and nothing more.</b> Four answers, tried
 * in this order, the first that fits winning:</p>
 * <ul>
 *   <li><b>mains</b> -- a whole multiple of the bench's mains frequency (Configuration). The
 *   tolerance grows with the multiple, the grid itself drifting by a part in a thousand or so.</li>
 *   <li><b>harmonic</b> -- a whole multiple of the fundamental past the ones the Harmonics tab
 *   tracks, i.e. a harmonic that simply was not counted.</li>
 *   <li><b>sideband</b> -- the fundamental or one of its first harmonics, plus or minus one to three
 *   mains multiples: hum modulating the tone, a supply's ripple getting into the signal path.</li>
 *   <li><b>other</b> -- none of those, which is the interesting case.</li>
 * </ul>
 * <p>Mains comes first because a sideband of a round tone often *is* a mains multiple (950 and 1050
 * Hz around 1 kHz on a 50 Hz bench), and then nothing in one capture can tell the two apart; the
 * tooltip says so. Every answer is "lies on", never "is caused by".</p>
 */
import type { MetersFrame } from '../streaming/protocol'
import { fixed, percentText, type HarmonicsUnit } from './harmonicsCard'

export type OtherPeakKind = 'mains' | 'harmonic' | 'sideband' | 'other'

export const OTHER_PEAK_KINDS: readonly { kind: OtherPeakKind; label: string; color: string | null; title: string }[] = [
  {
    kind: 'other',
    label: 'unexplained',
    // null: the channel's own colour, set by the card.
    color: null,
    title: 'Not on the mains grid, not a harmonic and not a mains sideband of the tone.',
  },
  { kind: 'mains', label: 'mains multiple', color: '#8b5cf6', title: 'On a whole multiple of the mains frequency set in Configuration.' },
  {
    kind: 'sideband',
    label: 'mains sideband of the tone',
    color: '#0d9488',
    title: 'The fundamental or one of its first harmonics, plus or minus a mains multiple.',
  },
  {
    kind: 'harmonic',
    label: 'harmonic past the tracked ones',
    color: '#64748b',
    title: 'A whole multiple of the fundamental above the orders the Harmonics tab lists.',
  },
]

/** The highest mains multiple a peak is matched against: 40 × 50 Hz is 2 kHz. */
export const MAX_MAINS_MULTIPLE = 40
/** How many mains multiples either side of a tone or harmonic count as a sideband. */
export const MAX_SIDEBAND_MULTIPLE = 3
/** Up to which harmonic a sideband is looked for. */
export const MAX_SIDEBAND_CARRIER = 3

/** How far off a line may be and still be said to lie on it: two bins, or 0.2 % of the line. */
export function matchToleranceHz(lineHz: number, binSizeHz: number): number {
  return Math.max(2 * binSizeHz, 0.002 * Math.abs(lineHz))
}

export interface OtherPeakRow {
  /** Place in the server's strongest-first ranking, which "Show top" selected on. */
  rank: number
  freqHz: number
  dbv: number
  dbc: number
  kind: OtherPeakKind
  /** "3 × 50 Hz", "H13", "f0 + 50 Hz", or null for an unexplained peak. */
  what: string | null
}

/** What a peak at `freqHz` lies on. */
export function classifyOtherPeak(
  freqHz: number,
  f0Hz: number,
  mainsHz: number,
  binSizeHz: number,
  trackedOrders: number,
): { kind: OtherPeakKind; what: string | null } {
  if (mainsHz > 0) {
    const k = Math.round(freqHz / mainsHz)
    if (k >= 1 && k <= MAX_MAINS_MULTIPLE && Math.abs(freqHz - k * mainsHz) <= matchToleranceHz(k * mainsHz, binSizeHz)) {
      return { kind: 'mains', what: `${k} × ${trimHz(mainsHz)} Hz` }
    }
  }
  if (f0Hz > 0) {
    const n = Math.round(freqHz / f0Hz)
    if (n > trackedOrders && Math.abs(freqHz - n * f0Hz) <= matchToleranceHz(n * f0Hz, binSizeHz)) {
      return { kind: 'harmonic', what: `H${n}` }
    }
    if (mainsHz > 0) {
      for (let carrier = 1; carrier <= MAX_SIDEBAND_CARRIER; carrier++) {
        for (let k = 1; k <= MAX_SIDEBAND_MULTIPLE; k++) {
          for (const sign of [1, -1]) {
            const line = carrier * f0Hz + sign * k * mainsHz
            if (line > 0 && Math.abs(freqHz - line) <= matchToleranceHz(line, binSizeHz)) {
              const base = carrier === 1 ? 'f0' : `H${carrier}`
              return { kind: 'sideband', what: `${base} ${sign > 0 ? '+' : '−'} ${trimHz(k * mainsHz)} Hz` }
            }
          }
        }
      }
    }
  }
  return { kind: 'other', what: null }
}

/** 50, 60, 49.5: a mains figure as it is written, without trailing zeros. */
function trimHz(hz: number): string {
  return Number(hz.toFixed(2)).toString()
}

/** The first `count` peaks of one channel, strongest first, each said what it lies on. */
export function otherPeakRows(meters: MetersFrame | undefined, count: number, mainsHz: number): OtherPeakRow[] {
  if (!meters) return []
  const take = Math.max(1, Math.min(Math.floor(count) || 1, meters.otherPeaks.length))
  const tracked = meters.harmonics.length
  return meters.otherPeaks.slice(0, take).map((p, i) => ({
    rank: i + 1,
    freqHz: p.freqHz,
    dbv: meters.fundamentalDbv + p.dbc,
    dbc: p.dbc,
    ...classifyOtherPeak(p.freqHz, meters.fundamentalFreqHz, mainsHz, meters.binSizeHz, tracked),
  }))
}

export interface OtherPeaksSummary {
  /** The largest other peak, or null when there is none. */
  largest: OtherPeakRow | null
  /**
   * Spurious-free dynamic range: the fundamental over the largest line in the spectrum, harmonics
   * included, in dB. Null with nothing to compare.
   */
  sfdrDb: number | null
  /** Whether that largest line is a harmonic rather than one of these peaks. */
  sfdrIsHarmonic: boolean
  /**
   * The "fundamental" is not the loudest line on this input -- an input with no tone on it, whose
   * fundamental is whatever bin the search landed on. Every dBc is then against noise, and the SFDR
   * is left out rather than printed negative.
   */
  noTone: boolean
  /** "2 mains · 1 sideband · 7 unexplained". */
  line: string
}

export function otherPeaksSummary(meters: MetersFrame | undefined, rows: readonly OtherPeakRow[]): OtherPeaksSummary {
  const largest = rows.length ? rows.reduce((a, b) => (b.dbc > a.dbc ? b : a)) : null
  const harmonicMax = meters
    ? meters.harmonics.slice(1).reduce((m, h) => (Number.isFinite(h.dbc) && h.dbc > m ? h.dbc : m), -Infinity)
    : -Infinity
  // The largest of every peak the analyzer found, not only the ones shown.
  const otherMax = meters ? meters.otherPeaks.reduce((m, p) => (Number.isFinite(p.dbc) && p.dbc > m ? p.dbc : m), -Infinity) : -Infinity
  const top = Math.max(harmonicMax, otherMax)

  const counts: Record<OtherPeakKind, number> = { mains: 0, harmonic: 0, sideband: 0, other: 0 }
  for (const r of rows) counts[r.kind]++
  const parts: string[] = []
  if (counts.mains) parts.push(`${counts.mains} mains`)
  if (counts.sideband) parts.push(`${counts.sideband} sideband${counts.sideband === 1 ? '' : 's'}`)
  if (counts.harmonic) parts.push(`${counts.harmonic} higher harmonic${counts.harmonic === 1 ? '' : 's'}`)
  if (counts.other) parts.push(`${counts.other} unexplained`)

  const noTone = Number.isFinite(top) && top >= 0
  return {
    largest,
    sfdrDb: Number.isFinite(top) && !noTone ? -top : null,
    sfdrIsHarmonic: Number.isFinite(top) && harmonicMax >= otherMax,
    noTone,
    line: parts.join(' · '),
  }
}

/** The last column of a row in the chosen unit -- the Harmonics tab's switch, shared. */
export function otherPeakUnitCell(row: OtherPeakRow, unit: HarmonicsUnit): { value: string; unit: string } {
  if (unit === 'dbv') return { value: fixed(row.dbv, 2), unit: 'dBV' }
  if (unit === 'percent') return { value: percentText(100 * 10 ** (row.dbc / 20)), unit: '%' }
  return { value: fixed(row.dbc, 1), unit: 'dB' }
}

/**
 * The top of the chart's dBc axis: 0, or the next 40 dB step above the loudest row where a row is
 * above the fundamental (an input with no tone on it).
 */
export function otherPeaksTopDbc(rows: readonly OtherPeakRow[]): number {
  const highest = Math.max(0, ...rows.filter((r) => Number.isFinite(r.dbc)).map((r) => r.dbc))
  return Math.ceil(highest / 40) * 40
}

/** The bottom of the chart's dBc axis: −160, or the next 40 dB step below the lowest row. */
export function otherPeaksBottomDbc(rows: readonly OtherPeakRow[]): number {
  const lowest = Math.min(-160, ...rows.filter((r) => Number.isFinite(r.dbc)).map((r) => r.dbc))
  return Math.floor(lowest / 40) * 40
}

/**
 * The chart's frequency axis: whole decades from the one at or below the lowest line to the one at
 * or above the highest, the fundamental included, never narrower than 10 Hz – 10 kHz.
 */
export function otherPeaksDecades(rows: readonly OtherPeakRow[], f0Hz: number): { lowHz: number; highHz: number } {
  const freqs = [...rows.map((r) => r.freqHz), f0Hz].filter((f) => Number.isFinite(f) && f > 0)
  const lo = Math.min(10, ...freqs)
  const hi = Math.max(10_000, ...freqs)
  return { lowHz: 10 ** Math.floor(Math.log10(lo)), highHz: 10 ** Math.ceil(Math.log10(hi) - 1e-9) }
}

/** The rows of every channel shown, as a table for Copy and CSV. */
export function otherPeaksExportTable(channels: readonly { label: 'L' | 'R'; rows: readonly OtherPeakRow[] }[]): string[][] {
  const table = [['Channel', 'Rank', 'Frequency (Hz)', 'Level (dBV)', 'dBc', '%', 'Lies on']]
  for (const { label, rows } of channels) {
    for (const r of rows) {
      table.push([
        label,
        String(r.rank),
        r.freqHz.toFixed(2),
        r.dbv.toFixed(2),
        r.dbc.toFixed(2),
        percentText(100 * 10 ** (r.dbc / 20)),
        r.what ?? '',
      ])
    }
  }
  return table
}
