import type { MainsLinesFrame } from '../streaming/protocol'

/**
 * Power-supply rejection read off the mains lines of two inputs at once: one on the DUT's output,
 * one on its supply rail through a probe. At every multiple of the mains frequency the rail's line
 * over the output's is how much of the supply's ripple the DUT keeps off its output -- the
 * "natural ripple" PSRR, which needs no injection hardware, only the ripple the supply already has.
 *
 * <p>Pure, so the Ripple tab, the report and a stored result all read one set of rules.</p>
 *
 * <p><b>Three things are judgements, and each is here rather than on the analyzer</b>, so a changed
 * divider or a different supply input re-reads a capture without measuring again:</p>
 * <ul>
 *   <li><b>A line the rail does not carry has no reading.</b> A full-wave supply ripples at twice the
 *   mains frequency, so its odd lines are usually noise; a ratio of two noise levels is not a
 *   rejection, so a rail line within {@link LINE_MARGIN_DB} of its own floor is shown as "no ripple".</li>
 *   <li><b>An output line near its floor gives a bound.</b> The DUT rejects at least the rail's line
 *   over the output's floor, and that is all a capture can say -- "≥" rather than a figure that is
 *   really the analyzer's own noise.</li>
 *   <li><b>A line on a played tone has no reading.</b> A 1 kHz test tone is the twentieth line of a
 *   50 Hz grid, and the tone is not ripple. The Ripple tab reads ten lines, so only a tone (or a
 *   harmonic of one) below about 600 Hz can meet one, and generator off is how the reading is meant
 *   to be taken.</li>
 * </ul>
 */

/** How far a line must clear its own floor to count as a line: the crosstalk and CMRR margin. */
export const LINE_MARGIN_DB = 10

/** Which input carries the supply rail; the other is the DUT's output. */
export type RippleSupplyChannel = 0 | 1

export const DEFAULT_RIPPLE_SUPPLY_CHANNEL: RippleSupplyChannel = 1

/** A stored supply input read back: 0 or 1, anything else the default. */
export function parseRippleSupplyChannel(value: unknown): RippleSupplyChannel {
  return value === 0 || value === 1 ? value : DEFAULT_RIPPLE_SUPPLY_CHANNEL
}

/** The probe's division ratio, N for N:1. 1 is a direct connection. */
export const DEFAULT_RIPPLE_DIVIDER = 10

/** The largest divider the box takes: 1000:1 is −60 dB, past any probe made for a supply rail. */
export const MAX_RIPPLE_DIVIDER = 1000

export type RippleLineState = 'ok' | 'bound' | 'noRipple' | 'tone'

export interface RippleRow {
  order: number
  freqHz: number
  /** The output's line, dBV, as measured. */
  outputDbv: number
  outputFloorDbv: number
  /** The rail's line at the rail: the supply input's reading times the divider. */
  railDbv: number
  railFloorDbv: number
  /** Rail over output, dB, or the bound when `state` is 'bound'; NaN when there is no reading. */
  psrrDb: number
  state: RippleLineState
}

export type RippleReading =
  | { kind: 'rows'; rows: RippleRow[]; mainsHz: number }
  /** Either input's record cannot separate the lines: say how narrow the bins must be. */
  | { kind: 'unresolved'; binSizeHz: number; requiredBinHz: number; mainsHz: number }
  /** One input has no lines at all -- not processed, or nothing captured yet. */
  | { kind: 'missing'; channel: RippleSupplyChannel }

/** The divider as decibels added to the supply input's reading: 10:1 is +20 dB. */
export function dividerDb(ratio: number): number {
  return Number.isFinite(ratio) && ratio >= 1 ? 20 * Math.log10(ratio) : 0
}

/** A divider box's figure clamped to what the reading accepts: 1 to {@link MAX_RIPPLE_DIVIDER}. */
export function clampRippleDivider(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_RIPPLE_DIVIDER
  return Math.min(MAX_RIPPLE_DIVIDER, Math.max(1, ratio))
}

/**
 * Whether a line at `freqHz` sits on one of `toneFreqsHz` or a harmonic of one (to the tenth),
 * within `toleranceHz` -- two bins of the record, which is how far a harmonic's peak search reaches.
 */
export function lineOnTone(freqHz: number, toneFreqsHz: readonly number[], toleranceHz: number): boolean {
  for (const tone of toneFreqsHz) {
    if (!(tone > 0)) continue
    for (let n = 1; n <= 10; n++) {
      if (Math.abs(freqHz - n * tone) <= toleranceHz) return true
      if (n * tone > freqHz + toleranceHz) break
    }
  }
  return false
}

/**
 * The reading for one pair of inputs. `frames` is keyed by channel, as the stream store is;
 * `supply` names the rail's input; `toneFreqsHz` are the tones the generator played.
 */
export function rippleReading(
  frames: Partial<Record<number, MainsLinesFrame>>,
  supply: RippleSupplyChannel,
  divider: number,
  toneFreqsHz: readonly number[] = [],
): RippleReading {
  const output: RippleSupplyChannel = supply === 0 ? 1 : 0
  const railFrame = frames[supply]
  const outputFrame = frames[output]
  if (!railFrame) return { kind: 'missing', channel: supply }
  if (!outputFrame) return { kind: 'missing', channel: output }

  if (!railFrame.resolved || !outputFrame.resolved) {
    const coarse = railFrame.resolved ? outputFrame : railFrame
    return { kind: 'unresolved', binSizeHz: coarse.binSizeHz, requiredBinHz: coarse.requiredBinHz, mainsHz: coarse.mainsHz }
  }

  const gainDb = dividerDb(divider)
  const toleranceHz = 2 * Math.max(railFrame.binSizeHz, outputFrame.binSizeHz)
  const rows: RippleRow[] = []
  for (const out of outputFrame.lines) {
    const rail = railFrame.lines.find((l) => l.order === out.order)
    if (!rail) continue

    const railDbv = rail.dbv + gainDb
    const railFloorDbv = rail.floorDbv + gainDb
    let state: RippleLineState
    let psrrDb = Number.NaN
    if (lineOnTone(out.freqHz, toneFreqsHz, toleranceHz)) {
      state = 'tone'
    } else if (rail.dbv < rail.floorDbv + LINE_MARGIN_DB) {
      state = 'noRipple'
    } else if (out.dbv < out.floorDbv + LINE_MARGIN_DB) {
      state = 'bound'
      psrrDb = railDbv - Math.max(out.dbv, out.floorDbv)
    } else {
      state = 'ok'
      psrrDb = railDbv - out.dbv
    }

    rows.push({
      order: out.order,
      freqHz: out.freqHz,
      outputDbv: out.dbv,
      outputFloorDbv: out.floorDbv,
      railDbv,
      railFloorDbv,
      psrrDb,
      state,
    })
  }

  return { kind: 'rows', rows, mainsHz: outputFrame.mainsHz }
}

/**
 * The line a one-figure summary quotes: the one where the rail carries the most ripple, among those
 * with a reading. For a full-wave supply that is twice the mains frequency, and the figure there is
 * the one a datasheet means by "ripple rejection". Null with no reading anywhere.
 */
export function headlineRow(reading: RippleReading): RippleRow | null {
  if (reading.kind !== 'rows') return null
  let best: RippleRow | null = null
  for (const row of reading.rows) {
    if (row.state !== 'ok' && row.state !== 'bound') continue
    if (!best || row.railDbv > best.railDbv) best = row
  }
  return best
}

/** `44.2 dB`, `≥ 96.0 dB` for a bound, `—` with no reading. */
export function formatPsrr(row: Pick<RippleRow, 'psrrDb' | 'state'>): string {
  if (!Number.isFinite(row.psrrDb)) return '—'
  const figure = `${row.psrrDb.toFixed(1)} dB`
  return row.state === 'bound' ? `≥ ${figure}` : figure
}

/** A line's level, `-51.1 dBV`, with an ASCII minus like every other readout here. */
export function formatLineDbv(dbv: number): string {
  return Number.isFinite(dbv) ? `${dbv.toFixed(1)} dBV` : '—'
}

/** Why a row has no figure, for its title and for paper. */
export function rippleStateNote(state: RippleLineState): string {
  switch (state) {
    case 'ok':
      return ''
    case 'bound':
      return `The output's line is within ${LINE_MARGIN_DB} dB of its noise floor, so the DUT rejects at least this much and the capture cannot say how much more.`
    case 'noRipple':
      return `The supply carries no line here (within ${LINE_MARGIN_DB} dB of its own noise floor), so there is no ripple to reject.`
    case 'tone':
      return 'The generator plays a tone, or a harmonic of one, on this line, so it is not ripple. Turn the generator off for the reading.'
  }
}

/** The sentence an unresolved reading shows, naming the bin width it needs. */
export function unresolvedMessage(reading: Extract<RippleReading, { kind: 'unresolved' }>): string {
  return `The FFT's bins (${reading.binSizeHz.toFixed(2)} Hz) are too wide to separate the ${reading.mainsHz.toFixed(0)} Hz lines. Raise the FFT size until the bins are ${reading.requiredBinHz.toFixed(2)} Hz or narrower.`
}

/** The sentence a missing input shows. */
export function missingMessage(reading: Extract<RippleReading, { kind: 'missing' }>, supply: RippleSupplyChannel): string {
  const name = reading.channel === 0 ? 'left' : 'right'
  const role = reading.channel === supply ? 'supply rail' : 'output'
  const box = reading.channel === 0 ? 'Left' : 'Right'
  return `Nothing measured on the ${name} input (the ${role}). Tick ${box} in the FFT panel's channels, then Run: the tab reads both inputs from one capture.`
}

// ---- The Ripple tab's cards (design: docs/design/FFT · Ripple and Dynamic range tabs, 2026-12-18) ----

/** A row the rail carries ripple on: a figure or a bound. */
function rippleRows(reading: RippleReading): RippleRow[] {
  return reading.kind === 'rows' ? reading.rows.filter((r) => r.state === 'ok' || r.state === 'bound') : []
}

/** The line with the least rejection, the figure a DUT is judged by. Null with no reading. */
export function worstRow(reading: RippleReading): RippleRow | null {
  let worst: RippleRow | null = null
  for (const row of rippleRows(reading)) if (!worst || row.psrrDb < worst.psrrDb) worst = row
  return worst
}

/** Among the lines the rail carries, the one where the output carries the most. */
export function largestOutputRow(reading: RippleReading): RippleRow | null {
  let best: RippleRow | null = null
  for (const row of rippleRows(reading)) if (!best || row.outputDbv > best.outputDbv) best = row
  return best
}

/** The rows the table shows: those with ripple, or every row when the quiet ones are asked for. */
export function shownRippleRows(reading: RippleReading, showQuiet: boolean): RippleRow[] {
  if (reading.kind !== 'rows') return []
  return showQuiet ? reading.rows : rippleRows(reading)
}

/**
 * Which multiples of the mains carry ripple, as a hint about the supply. A full-wave rectifier
 * charges its capacitor twice a cycle, so its ripple is at twice the mains frequency and its
 * multiples -- the even lines only. An odd line on the rail did not come from that alone: a
 * half-wave rectifier, the transformer's field or a ground loop. Null with nothing to say.
 */
export function rectificationNote(reading: RippleReading): string | null {
  if (reading.kind !== 'rows') return null
  const rows = rippleRows(reading)
  if (rows.length === 0) return null
  const family = (2 * reading.mainsHz).toFixed(0)
  if (rows.every((r) => r.order % 2 === 0)) return `only the ${family} Hz family carries ripple — typical of full-wave rectification`
  return `odd multiples of ${reading.mainsHz.toFixed(0)} Hz carry ripple too — a full-wave rectifier alone would not put them there`
}

/** The line beside "Show lines without ripple": which lines it would add, and why each has none. */
export function quietLinesNote(reading: RippleReading): string {
  if (reading.kind !== 'rows') return ''
  const list = (state: RippleLineState) =>
    reading.rows.filter((r) => r.state === state).map((r) => r.freqHz.toFixed(0))
  const parts: string[] = []
  const quiet = list('noRipple')
  const tones = list('tone')
  if (quiet.length) parts.push(`${quiet.join(', ')} Hz: rail at the noise floor`)
  if (tones.length) parts.push(`${tones.join(', ')} Hz: on a played tone`)
  return parts.join(' · ')
}

/** A line's level as a voltage, for the cards: `452 mV`, `2.8 mV`, `1.25 V`, `35 µV`. */
export function vrmsText(dbv: number): string {
  if (!Number.isFinite(dbv)) return '—'
  const v = 10 ** (dbv / 20)
  if (v >= 1) return `${v.toFixed(2)} V`
  const mv = v * 1000
  if (mv >= 100) return `${mv.toFixed(0)} mV`
  if (mv >= 1) return `${mv.toFixed(1)} mV`
  const uv = v * 1e6
  return uv >= 10 ? `${uv.toFixed(0)} µV` : `${uv.toFixed(1)} µV`
}

/** Where the PSRR bar in the table is full. */
export const PSRR_BAR_FULL_DB = 70
