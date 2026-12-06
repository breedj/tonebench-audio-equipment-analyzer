import type { ImpedanceTrace } from '../composables/useImpedance'

/**
 * What the impedance Readings panel compares: the measurement on screen and every checked history
 * item, one row each. The tables themselves are `readingsTable.ts` (the sweep figures and the
 * equivalent circuit) and `modelTable.ts` (the device model) since the redesigns of 2026-12-06; this
 * module keeps the subject they share and the column tooltips.
 *
 * <p>Nothing is stored for this and nothing needs to be: the peak, the component fit and the
 * equivalent circuit are all functions of a curve, and a stored result keeps its curve. So a history
 * item is read exactly the way the live measurement is, through `readings.ts` — the same functions
 * the readout panel and the report's impedance chapter call — which is the whole reason the answers
 * cannot drift apart. The only thing a stored result needs beyond its curve is its reference
 * resistor and generator level, and those are in its own `params_json`.</p>
 *
 * <p>Pure, and tested, because nothing in a `.vue` is reachable under vitest's node environment.</p>
 */

/** One curve the comparison covers: the live measurement, or a checked history result. */
export interface ComparisonSubject {
  /** `live`, or `stored-<resultId>` — a stable key for the table's rows. */
  id: string
  /** What the row is called: a result's own name, or "Current measurement" for the live one. */
  name: string
  trace: ImpedanceTrace
  /** The series resistor this curve was measured through — its own, which need not be the one on screen now. */
  referenceOhms: number
  /** The generator level it ran at, for the drive current; null when its params_json does not say. */
  generatorAmpDbv: number | null
}

/**
 * What a column header explains, hovered.
 *
 * <p>Carried over from the three side panels these tables replaced (2026-10-22): each of their rows
 * had its label's meaning on a `title`, and a table of bare symbols — ESR, ESL, DCR, Qms — is a
 * table only someone who already knows them can read. Keyed by label, which is why **SRF is worded
 * for both components**: the capacitor panel said "crosses from capacitive to inductive" and the
 * inductor panel the reverse, and one header has to serve whichever fit is showing.</p>
 */
export const COLUMN_TITLES: Readonly<Record<string, string>> = {
  'Minimum |Z|': 'The worst-case load: where the DUT draws the most current from whatever is driving it.',
  C: 'Fitted across every sample that is clearly capacitive and below self-resonance.',
  L: 'Fitted across every sample that is clearly inductive and below self-resonance.',
  SRF: 'Self-resonant frequency: where the phase crosses between capacitive and inductive.',
  ESR: '|Z| at self-resonance, where the reactances cancel and only the loss is left. The one place ESR is honestly measurable.',
  ESL: 'Equivalent series inductance, fitted above self-resonance with the capacitive term removed.',
  D: 'tan delta = R/|X| in the capacitive band.',
  DCR: 'Winding resistance: the real part where |Z| is lowest.',
  'Z at SRF': "|Z| at self-resonance. For an inductor this is a peak, where the winding's own capacitance parallels it.",
  Q: "|X|/R over the inductance fit's band.",
  fs: 'Resonance frequency.',
  Re: "Voice-coil resistance, read as the minimum |Z| above resonance. Close to, but not the same as, a DC ohmmeter's answer.",
  'f1 / f2':
    'The frequencies either side of fs where |Z| falls to the geometric mean of Zmax and Re. The width between them is what sets Q.',
}
