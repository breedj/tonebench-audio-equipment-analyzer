/**
 * What the FFT screen's Harmonics tab says about one channel: the rows, which of them are at the
 * noise floor or measured away from their own frequency, the header's summary, the note over the
 * card, the unit of the last column, and the text Copy and CSV hand out.
 *
 * <p>Pure, so it can be tested -- nothing in a `.vue` is testable here. HarmonicsTable.vue draws it
 * (design: docs/design/FFT · Harmonics tab, 2026-12-18).</p>
 *
 * <p><b>Two marks, two different facts.</b> A row is <i>at the noise floor</i> when its harmonic
 * is not above the noise the analyzer subtracted over the same skirt (`noiseDbc`, sent by the
 * server since 2026-12-18): the figure is then about the noise, not the DUT. A row is <i>measured
 * away from its own frequency</i> when the peak was found a bin or more off n × f0 -- the
 * harmonicComb.ts test, unchanged. A row can be both; the floor wins the colour, its number being
 * the less trustworthy of the two facts.</p>
 */
import type { MetersFrame } from '../streaming/protocol'
import { harmonicCombVerdict, harmonicIsDisplaced, harmonicOffsetBins, harmonicOffsetTitle } from './harmonicComb'

/** The last column's unit -- the tab's dBc / dBV / % switch. dBc is what it always showed. */
export type HarmonicsUnit = 'dbc' | 'dbv' | 'percent'

export const HARMONICS_UNITS: readonly { value: HarmonicsUnit; label: string; title: string }[] = [
  { value: 'dbc', label: 'dBc', title: 'Each harmonic re the fundamental, in dB.' },
  { value: 'dbv', label: 'dBV', title: 'Each harmonic’s own level.' },
  { value: 'percent', label: '%', title: 'Each harmonic as a percentage of the fundamental.' },
]

export const DEFAULT_HARMONICS_UNIT: HarmonicsUnit = 'dbc'

/** A stored value back to a unit; anything unknown is the default. */
export function parseHarmonicsUnit(value: unknown): HarmonicsUnit {
  return value === 'dbv' || value === 'percent' ? value : DEFAULT_HARMONICS_UNIT
}

export interface HarmonicsCardRow {
  /** 1 for the fundamental. */
  order: number
  label: string
  freqHz: number
  dbv: number
  /** 0 for the fundamental. */
  dbc: number
  /** Where the peak was found less n × f0, in Hz; 0 for the fundamental. */
  offsetHz: number
  displaced: boolean
  /** The arithmetic behind a displaced row, for its tooltip. */
  offsetTitle: string | null
  atFloor: boolean
}

/** The rows of one channel, the fundamental first. */
export function harmonicsCardRows(meters: MetersFrame | undefined): HarmonicsCardRow[] {
  if (!meters) return []
  const f0 = meters.fundamentalFreqHz
  return meters.harmonics.map((h, i) => {
    const order = i + 1
    const offsetBins = harmonicOffsetBins(order, h.freqHz, f0, meters.binSizeHz)
    const displaced = order > 1 && harmonicIsDisplaced(offsetBins)
    const noise = h.noiseDbc
    return {
      order,
      label: order === 1 ? 'Fundamental' : `H${order}`,
      freqHz: h.freqHz,
      dbv: meters.fundamentalDbv + h.dbc,
      dbc: order === 1 ? 0 : h.dbc,
      offsetHz: order === 1 ? 0 : h.freqHz - order * f0,
      displaced,
      offsetTitle: order === 1 ? null : harmonicOffsetTitle(order, offsetBins, f0, meters.binSizeHz),
      atFloor: order > 1 && typeof noise === 'number' && Number.isFinite(noise) && h.dbc <= noise,
    }
  })
}

/** "H2–H4, H7" from a sorted list of orders: a run of consecutive orders is one range. */
export function orderRanges(orders: readonly number[]): string {
  const sorted = [...orders].sort((a, b) => a - b)
  const parts: string[] = []
  let i = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j === i ? `H${sorted[i]}` : `H${sorted[i]}–H${sorted[j]}`)
    i = j + 1
  }
  return parts.join(', ')
}

/** How far ahead the largest harmonic has to be of the next to be said to dominate. */
export const DOMINANT_MARGIN_DB = 6

export interface HarmonicsSummary {
  /** The THD the analyzer measured, in % and in dB; null while there is none to show. */
  thdPercent: number | null
  thdDb: number | null
  /** "H2–H12": the orders the THD is taken over. */
  thdOrders: string
  /** Two or more rows measured off their frequencies: the THD may not be distortion. */
  unreliable: boolean
  /** Every harmonic is at the noise floor: the THD is the noise's, not the DUT's. */
  allFloor: boolean
  /** The grey line beside the figures. */
  line: string
  /** The note over the card, or null. */
  note: { headline: string; body: string } | null
}

export function harmonicsSummary(meters: MetersFrame | undefined, rows: readonly HarmonicsCardRow[]): HarmonicsSummary {
  const harmonics = rows.filter((r) => r.order > 1)
  const last = harmonics.length ? harmonics[harmonics.length - 1].order : 0
  const verdict = meters
    ? harmonicCombVerdict(
        rows.map((r) => ({ order: r.order, freqHz: r.freqHz })),
        meters.fundamentalFreqHz,
        meters.binSizeHz,
      )
    : { displacedOrders: [], note: null }
  const unreliable = verdict.displacedOrders.length >= 2

  const thd = meters && Number.isFinite(meters.thdPercent) && meters.thdPercent > 0 ? meters.thdPercent : null
  const parts: string[] = []
  if (unreliable) {
    parts.push(`${verdict.displacedOrders.length} of ${harmonics.length} rows off-frequency`)
  } else {
    const above = harmonics.filter((r) => !r.atFloor).sort((a, b) => b.dbc - a.dbc)
    if (above.length === 1) parts.push(`${above[0].label} only`)
    else if (above.length > 1) {
      parts.push(
        above[0].dbc - above[1].dbc >= DOMINANT_MARGIN_DB ? `${above[0].label} dominates` : `${above[0].label} largest`,
      )
    }
  }
  const floor = harmonics.filter((r) => r.atFloor).map((r) => r.order)
  if (floor.length && floor.length === harmonics.length) parts.push('every harmonic at the floor')
  else if (floor.length) parts.push(`${orderRanges(floor)} at the floor`)

  return {
    thdPercent: thd,
    thdDb: thd === null ? null : 20 * Math.log10(thd / 100),
    thdOrders: last >= 2 ? (last === 2 ? 'H2' : `H2–H${last}`) : '',
    unreliable,
    allFloor: harmonics.length > 0 && floor.length === harmonics.length,
    line: parts.join(' · '),
    note: unreliable && meters ? displacedNote(rows, meters.fundamentalFreqHz) : null,
  }
}

/** The note over a card whose rows were measured away from their own frequencies. */
function displacedNote(rows: readonly HarmonicsCardRow[], f0: number): { headline: string; body: string } {
  const displaced = rows.filter((r) => r.displaced)
  const offsets = displaced.map((r) => Math.abs(r.offsetHz))
  const lo = Math.min(...offsets)
  const hi = Math.max(...offsets)
  const by = lo.toFixed(1) === hi.toFixed(1) ? `${lo.toFixed(1)} Hz` : `${lo.toFixed(1)}–${hi.toFixed(1)} Hz`
  const verb = displaced.length === 1 ? 'sits' : 'sit'
  return {
    headline: `${orderRanges(displaced.map((r) => r.order))} ${verb} ${by} away from n × ${f0.toFixed(1)} Hz.`,
    body:
      'Either the fundamental is not coherent with this record, or something that is not a harmonic '
      + 'sits near those frequencies. The Other peaks tab tells the two apart. A distortion figure '
      + 'taken from these rows may not be distortion.',
  }
}

/** A fixed-point figure that never prints "−0.00". */
export function fixed(value: number, digits: number): string {
  const text = value.toFixed(digits)
  return Number(text) === 0 ? (0).toFixed(digits) : text.replace('-', '−')
}

/** A percentage to three significant figures, written out rather than in exponent form. */
export function percentText(value: number): string {
  if (!(value > 0)) return '0'
  // Rounded first, so 0.09999… is counted as the 0.100 it prints as, not given a fourth digit.
  const rounded = Number(value.toPrecision(3))
  const digits = Math.min(10, Math.max(0, 2 - Math.floor(Math.log10(rounded))))
  return rounded.toFixed(digits)
}

/** The last column of a row in the chosen unit: the number and the unit printed after it. */
export function unitCell(row: HarmonicsCardRow, unit: HarmonicsUnit): { value: string; unit: string } | null {
  if (row.order === 1) return null
  if (unit === 'dbv') return { value: fixed(row.dbv, 2), unit: 'dBV' }
  if (unit === 'percent') return { value: percentText(100 * 10 ** (row.dbc / 20)), unit: '%' }
  return { value: fixed(row.dbc, 1), unit: 'dB' }
}

/** The last column's heading. */
export function unitHeading(unit: HarmonicsUnit): string {
  return unit === 'dbv' ? 'dBV' : unit === 'percent' ? '%' : 'dBc'
}

/** The bottom of the bar chart's dBc axis: −160, or the next 40 dB step below the lowest row. */
export function chartBottomDbc(rows: readonly HarmonicsCardRow[]): number {
  const lowest = Math.min(-160, ...rows.filter((r) => r.order > 1 && Number.isFinite(r.dbc)).map((r) => r.dbc))
  return Math.floor(lowest / 40) * 40
}

/** How full a row's bar is, 0 … 1, on the chart's dBc axis. */
export function barFraction(dbc: number, bottomDbc: number): number {
  if (!Number.isFinite(dbc)) return 0
  return Math.min(1, Math.max(0, (dbc - bottomDbc) / -bottomDbc))
}

/** The rows of every channel shown, as a table for Copy and CSV. */
export function harmonicsExportTable(channels: readonly { label: 'L' | 'R'; rows: readonly HarmonicsCardRow[] }[]): string[][] {
  const table = [['Channel', 'Order', 'Frequency (Hz)', 'Offset (Hz)', 'Level (dBV)', 'dBc', '%', 'At noise floor', 'Off frequency']]
  for (const { label, rows } of channels) {
    for (const r of rows) {
      const first = r.order === 1
      table.push([
        label,
        first ? 'Fundamental' : `H${r.order}`,
        r.freqHz.toFixed(2),
        first ? '' : r.offsetHz.toFixed(2),
        r.dbv.toFixed(2),
        first ? '' : r.dbc.toFixed(2),
        first ? '' : percentText(100 * 10 ** (r.dbc / 20)),
        first ? '' : r.atFloor ? 'yes' : 'no',
        first ? '' : r.displaced ? 'yes' : 'no',
      ])
    }
  }
  return table
}
