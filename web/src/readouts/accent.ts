import { SWEEP_TRACE_COLORS } from '../sweep/traceColors'

/**
 * The colour down a Readouts tile's left side (Joost's design of 2026-12-11): the reading's own
 * colour, so a tile can be matched to its line on the chart and to its chip on the toolbar.
 *
 * <p>Where a reading is a sweep trace it takes that trace's pair from `SWEEP_TRACE_COLORS`, read
 * rather than repeated, so the tile and the line cannot drift apart: THD (and IMD, which a sweep
 * carries in the THD slot) dark, THD+N and SINAD fuchsia, the noise teal, SNR brown, the response
 * magnitude rose. The rest have no trace to match and take a family colour of their own: frequency
 * cyan, levels orange, delay and phase violet, coherence green. `[light, dark]`, like every pair
 * here.</p>
 */
export type ReadoutAccentPair = readonly [string, string]

const CYAN: ReadoutAccentPair = ['#0e7490', '#22d3ee']
const ORANGE: ReadoutAccentPair = ['#ea580c', '#fb923c']
const VIOLET: ReadoutAccentPair = ['#7c3aed', '#a78bfa']
const GREEN: ReadoutAccentPair = ['#16a34a', '#4ade80']
const AMBER: ReadoutAccentPair = ['#b45309', '#fbbf24']
const NEUTRAL: ReadoutAccentPair = ['#a3a3a3', '#525252']

/** The pair for a reading by its label; neutral grey for one no rule names. */
export function readoutAccentPair(label: string): ReadoutAccentPair {
  const t = SWEEP_TRACE_COLORS
  if (/^(THD\+N|N\+D|SINAD|TD\+N)/.test(label)) return t.thdn
  if (/^(THD|IMD) /.test(label)) return t.thd
  if (/^(SNR|N-D)/.test(label)) return t.snr
  if (/^(Noise|RMS dBV\(bw\))/.test(label)) return t.noise
  // The impedance screen's (impedance/readoutTiles.ts): |Z| is the curve, rose like the response
  // magnitude; a frequency cyan; R, X and the fitted components orange; a Q amber.
  if (/\|Z\|/.test(label)) return t.magnitude
  if (/^(Freq|Note|Cursor Hz|Peak at|Min at|fs |SRF|[−±]\d dB)/.test(label)) return CYAN
  if (/^(R @|X @|L or C|Re |Zmax|Capacitance|ESR|Inductance|DCR)/.test(label)) return ORANGE
  if (/^(Qms|Qes|Qts|Inductor Q)$/.test(label)) return AMBER
  // The potentiometer-tracking screen's (potTracking/readoutTiles.ts): the error is the curve, which
  // the chart draws orange; an attenuation is the x axis, cyan like a frequency; the verdict green like
  // the tolerance lines; the two channels' levels violet; the record counts amber.
  if (/^(Error|Max error)/.test(label) && !/ at dB$/.test(label)) return ORANGE
  if (/attenuation dB$|^Attenuation dB$|^Max error (anywhere )?at dB$|^Followed down to/.test(label)) return CYAN
  if (label === 'Verdict') return GREEN
  if (/^(Left|Right) dBV$/.test(label)) return VIOLET
  if (/^(Valid readings|Under the floor)$/.test(label)) return AMBER
  if (/^(RMS|Pk|Gain)/.test(label)) return ORANGE
  if (/^(Peak dB|Reference dB|Level @)/.test(label)) return t.magnitude
  if (/delay|^Phase @/.test(label)) return VIOLET
  if (/^Coherence/.test(label)) return GREEN
  return NEUTRAL
}

export function readoutAccent(label: string, dark: boolean): string {
  return readoutAccentPair(label)[dark ? 1 : 0]
}

export const READOUT_ACCENT_NEUTRAL = NEUTRAL
