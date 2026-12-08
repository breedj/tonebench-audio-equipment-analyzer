import type { ImpedanceTrace } from '../composables/useImpedance'
import { formatHz } from '../response/format'
import { analyseCapacitor, analyseInductor, type DutType } from './component'
import { COLUMN_TITLES } from './comparison'
import { formatCapacitance, formatInductance } from './equivalent'
import {
  CAPACITOR_DISSIPATION_NOTE,
  CAPACITOR_NOT_CAPACITIVE_NOTE,
  CAPACITOR_NO_SRF_NOTE,
  INDUCTOR_DCR_NOTE,
  LOUDSPEAKER_NOTE,
  LOUDSPEAKER_NO_Q_NOTE,
  LOUDSPEAKER_NO_RESONANCE_NOTE,
  curveOhms,
  formatQ,
  formatRatio,
  loudspeakerTwoPeakNote,
} from './readings'
import { findResonance } from './resonance'
import { hzCell, ohmsCell, sameAsEarlier, valueCell, type ReadingsSubject, type ValueCell } from './readingsTable'

/**
 * The device model under the Readings table — design "Readings with the device model" of 2026-12-06
 * (Joost): when a Device under test is chosen, a framed table of that component's own parameters,
 * one row per curve, headed by the circuit they belong to and tinted in the kind's accent.
 *
 * <p>It replaces the transposed component table, and the arithmetic is the same: `analyseInductor`,
 * `analyseCapacitor` and `findResonance`, which `componentReading` — the report's component block —
 * also calls, with the same formatters and the same notes. What is new is the band each fit was read
 * over, drawn as a bar on one log axis shared by every row, with the self-resonance (or, for a
 * driver, fs) as a tick on it: a fitted value is never quoted without where it came from, and the
 * bar makes "fitted over one octave just below the SRF" and "fitted over two decades" look as
 * different as they are.</p>
 *
 * <p><b>The design marked a self-resonance "extrapolated" and that was not taken.</b> The SRF is a
 * phase zero crossing found on the measured curve and interpolated between two measured columns; it
 * lies above the inductance band because the fit is deliberately taken <i>below</i> resonance, so
 * that would be true of every inductor ever measured. Nothing about it is extrapolated, and a tag
 * that fires on every row says nothing.</p>
 */

export type ModelKind = Exclude<DutType, 'None'>

/** How a value is coloured: by what it is, the way the Readings table colours R, X and L / C. */
export type ModelTone = 'inductive' | 'capacitive' | 'loss' | 'resonance' | 'plain'

export interface ModelCell extends ValueCell {
  tone: ModelTone
  /** A muted word where there is no value: "none in band". Shown instead of the value. */
  absent?: string
  /** An amber tag after the value — "uncertain" on a DCR or D the fixture cannot resolve. */
  tag?: string
  /** What the tag means, hovered. */
  tagTitle?: string
}

/** A fit's band on the row's bar, in the shared frame's pixels. */
export interface ModelBand {
  fromX: number
  toX: number
  /** The self-resonance (or fs) — the amber tick. Null where there is none in band. */
  tickX: number | null
  /** "100 kHz – 1 MHz", under the bar. */
  label: string
}

export interface ModelColumn {
  key: string
  label: string
  title?: string
  /** A band column draws the bar; the rest are values. */
  band?: boolean
}

export interface ModelRow {
  id: string
  name: string
  run: number
  sameAs: string | null
  cells: Record<string, ModelCell>
  band: ModelBand | null
  /** This row's own notes, unmerged — what its card in the Readings panel prints under its model. */
  notes: string[]
}

export interface ModelTable {
  kind: ModelKind
  /** "Inductor model". */
  title: string
  /** What the circuit drawing shows, for its aria-label. */
  circuit: string
  columns: ModelColumn[]
  rows: ModelRow[]
  /** The bar's axis: its width, and the frequencies at its two ends and its middle tick. */
  bandWidth: number
  bandTicks: number[]
  /** Under the table, each said once — named with the rows it applies to unless it applies to all of them. */
  notes: string[]
}

/** The bar is this wide in the design; its ends inset by the pad so a round cap stays inside. */
export const BAND_WIDTH = 150
const BAND_PAD = 4

const DASH: ModelCell = { value: '—', unit: '', tone: 'plain' }

function cell(text: string, tone: ModelTone): ModelCell {
  const value = valueCell(text)
  return value.value === '—' ? DASH : { ...value, tone }
}

function ohms(value: number | null, tone: ModelTone): ModelCell {
  const c = ohmsCell(value)
  return c.value === '—' ? DASH : { ...c, tone }
}

function hz(value: number | null, tone: ModelTone, absent?: string): ModelCell {
  if (value === null || !Number.isFinite(value)) return absent ? { ...DASH, absent } : DASH
  return { ...hzCell(value), tone }
}

function ratio(value: number | null): ModelCell {
  return value === null ? DASH : { value: formatRatio(value), unit: '', tone: 'plain' }
}

function q(value: number | null): ModelCell {
  return value === null ? DASH : { value: formatQ(value), unit: '', tone: 'plain' }
}

const UNCERTAIN_TAG = 'uncertain'

interface Frame {
  fromHz: number
  toHz: number
}

function frameOf(subjects: readonly ReadingsSubject[]): Frame | null {
  let fromHz = Infinity
  let toHz = -Infinity
  for (const s of subjects) {
    for (const f of s.trace.freqHz) {
      if (!(f > 0)) continue
      fromHz = Math.min(fromHz, f)
      toHz = Math.max(toHz, f)
    }
  }
  if (!Number.isFinite(fromHz)) return null
  return { fromHz, toHz: toHz > fromHz ? toHz : fromHz * 10 }
}

/** Where a frequency sits on the bar, clamped to it. */
export function bandX(frame: Frame, freqHz: number): number {
  const t = Math.log10(freqHz / frame.fromHz) / Math.log10(frame.toHz / frame.fromHz)
  return BAND_PAD + Math.min(1, Math.max(0, t)) * (BAND_WIDTH - 2 * BAND_PAD)
}

function band(frame: Frame | null, fromHz: number, toHz: number, tickHz: number | null): ModelBand | null {
  if (!frame || !(fromHz > 0) || !(toHz > 0)) return null
  return {
    fromX: bandX(frame, fromHz),
    toX: bandX(frame, toHz),
    tickX: tickHz !== null && tickHz >= frame.fromHz && tickHz <= frame.toHz ? bandX(frame, tickHz) : null,
    label: `${formatHz(fromHz)} – ${formatHz(toHz)}`,
  }
}

/** One subject's cells, band and notes. */
interface Fit {
  cells: Record<string, ModelCell>
  band: ModelBand | null
  notes: string[]
}

function topOfSweep(trace: ImpedanceTrace): string {
  return formatHz(trace.freqHz[trace.freqHz.length - 1])
}

function inductorFit(trace: ImpedanceTrace, frame: Frame | null): Fit {
  const l = analyseInductor(trace.freqHz, curveOhms(trace), trace.phaseDeg)
  const uncertain = l.dcrOhms !== null && !l.dcrTrustworthy
  const dcr = ohms(l.dcrOhms, 'loss')
  const notes: string[] = []
  if (uncertain) notes.push(INDUCTOR_DCR_NOTE)
  if (l.srfHz === null) notes.push(`No self-resonance below ${topOfSweep(trace)}.`)
  return {
    cells: {
      l: cell(formatInductance(l.inductance?.value ?? null), 'inductive'),
      dcr: uncertain ? { ...dcr, tag: UNCERTAIN_TAG, tagTitle: INDUCTOR_DCR_NOTE } : dcr,
      srf: hz(l.srfHz, 'resonance', 'none in band'),
      zAtSrf: ohms(l.zAtSrfOhms, 'plain'),
      q: ratio(l.q),
    },
    band: l.inductance ? band(frame, l.inductance.fromHz, l.inductance.toHz, l.srfHz) : null,
    notes,
  }
}

function capacitorFit(trace: ImpedanceTrace, frame: Frame | null): Fit {
  const c = analyseCapacitor(trace.freqHz, curveOhms(trace), trace.phaseDeg)
  const uncertain = c.dissipationFactor !== null && !c.dissipationTrustworthy
  const d = ratio(c.dissipationFactor)
  const notes: string[] = []
  if (uncertain) notes.push(CAPACITOR_DISSIPATION_NOTE)
  else if (!c.capacitance) notes.push(CAPACITOR_NOT_CAPACITIVE_NOTE)
  else if (c.srfHz === null) notes.push(CAPACITOR_NO_SRF_NOTE)
  return {
    cells: {
      c: cell(formatCapacitance(c.capacitance?.value ?? null), 'capacitive'),
      esr: ohms(c.esrOhms, 'loss'),
      srf: hz(c.srfHz, 'resonance', 'none in band'),
      esl: cell(formatInductance(c.esl?.value ?? null), 'inductive'),
      d: uncertain ? { ...d, tag: UNCERTAIN_TAG, tagTitle: CAPACITOR_DISSIPATION_NOTE } : d,
    },
    band: c.capacitance ? band(frame, c.capacitance.fromHz, c.capacitance.toHz, c.srfHz) : null,
    notes,
  }
}

function loudspeakerFit(trace: ImpedanceTrace, frame: Frame | null): Fit {
  const empty: Fit = { cells: {}, band: null, notes: [] }
  const r = findResonance(trace.freqHz, curveOhms(trace))
  if (!r) return { ...empty, notes: [LOUDSPEAKER_NO_RESONANCE_NOTE] }
  if (r.rival) return { ...empty, notes: [loudspeakerTwoPeakNote(r.fsHz, r.rival)] }
  return {
    cells: {
      fs: hz(r.fsHz, 'resonance'),
      zmax: ohms(r.zMaxOhms, 'plain'),
      re: ohms(r.reOhms, 'loss'),
      qms: q(r.qms),
      qes: q(r.qes),
      qts: q(r.qts),
    },
    band: r.f1Hz !== null && r.f2Hz !== null ? band(frame, r.f1Hz, r.f2Hz, r.fsHz) : null,
    notes: [r.qms === null ? LOUDSPEAKER_NO_Q_NOTE : LOUDSPEAKER_NOTE],
  }
}

function columnsFor(kind: ModelKind, frame: Frame | null): ModelColumn[] {
  const span = frame ? ` · ${formatHz(frame.fromHz)} – ${formatHz(frame.toHz)}` : ''
  const col = (key: string, label: string, title = COLUMN_TITLES[label]): ModelColumn => (title ? { key, label, title } : { key, label })
  if (kind === 'Inductor') {
    return [
      col('l', 'L'),
      { key: 'band', label: `Fitted over${span}`, title: 'The band L was fitted over, on the sweep. The amber tick is the self-resonance.', band: true },
      col('dcr', 'DCR'),
      col('srf', 'SRF'),
      col('zAtSrf', '|Z| at SRF', COLUMN_TITLES['Z at SRF']),
      col('q', 'Q'),
    ]
  }
  if (kind === 'Capacitor') {
    return [
      col('c', 'C'),
      { key: 'band', label: `Fitted over${span}`, title: 'The band C was fitted over, on the sweep. The amber tick is the self-resonance.', band: true },
      col('esr', 'ESR'),
      col('srf', 'SRF'),
      col('esl', 'ESL'),
      col('d', 'D'),
    ]
  }
  return [
    col('fs', 'fs'),
    { key: 'band', label: `f1 – f2${span}`, title: COLUMN_TITLES['f1 / f2'], band: true },
    col('zmax', 'Zmax'),
    col('re', 'Re'),
    col('qms', 'Qms'),
    col('qes', 'Qes'),
    col('qts', 'Qts'),
  ]
}

const CIRCUITS: Record<ModelKind, string> = {
  Inductor: 'Inductor model: L in series with DCR, with a parallel capacitance setting the self-resonance',
  Capacitor: 'Capacitor model: C in series with ESR and ESL, which together set the self-resonance',
  Loudspeaker: 'Loudspeaker model: the voice-coil resistance Re in series with the motional resonance at fs',
}

/**
 * Notes said once each. A note that every row raised is printed bare — "Mms, Cms, Vas and Bl need a
 * second run…" is about the method, not about one run — and one only some rows raised is prefixed
 * with their names, so a reader can tell which curve it is about.
 */
function mergeNotes(perRow: readonly { name: string; notes: string[] }[]): string[] {
  const order: string[] = []
  const names = new Map<string, string[]>()
  for (const row of perRow) {
    for (const note of row.notes) {
      if (!names.has(note)) {
        order.push(note)
        names.set(note, [])
      }
      const list = names.get(note)!
      if (!list.includes(row.name)) list.push(row.name)
    }
  }
  const everyone = new Set(perRow.map((r) => r.name)).size
  return order.map((note) => {
    const who = names.get(note)!
    return who.length === everyone ? note : `${who.join(', ')}: ${note}`
  })
}

/** The model table for the DUT the user named, or null for `None` or with nothing measured. */
export function modelTable(subjects: readonly ReadingsSubject[], dutType: DutType): ModelTable | null {
  if (dutType === 'None' || subjects.length === 0) return null
  const kind = dutType
  const frame = frameOf(subjects)
  const fit = kind === 'Inductor' ? inductorFit : kind === 'Capacitor' ? capacitorFit : loudspeakerFit
  const fits = subjects.map((s) => ({ subject: s, fit: fit(s.trace, frame) }))
  const columns = columnsFor(kind, frame)

  const rows = fits.map(({ subject, fit }) => ({
    id: subject.id,
    name: subject.name,
    run: subject.run,
    cells: Object.fromEntries(columns.filter((c) => !c.band).map((c) => [c.key, fit.cells[c.key] ?? DASH])),
    band: fit.band,
    notes: fit.notes,
  }))
  const twins = sameAsEarlier(rows.map((r) => ({ name: r.name, cells: { cells: r.cells, band: r.band } })))

  return {
    kind,
    title: `${kind} model`,
    circuit: CIRCUITS[kind],
    columns,
    rows: rows.map((r, i) => ({ ...r, sameAs: twins[i] })),
    bandWidth: BAND_WIDTH,
    bandTicks: frame ? [frame.fromHz, Math.sqrt(frame.fromHz * frame.toHz), frame.toHz].map((f) => bandX(frame, f)) : [],
    notes: mergeNotes(fits.map(({ subject, fit }) => ({ name: subject.name, notes: fit.notes }))),
  }
}

/** The subtitle under the title: why the frame is there at all. */
export function modelSubtitle(kind: ModelKind): string {
  return `because Device under test = ${kind} · fitted per measurement`
}
