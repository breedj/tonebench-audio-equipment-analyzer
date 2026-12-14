import type { EnergyDecayBandJson, EnergyDecayFitJson, EnergyDecayJson, StepResponseJson } from '../api/client'

/**
 * The impulse screen's two analyses — the step response and the energy decay — as the words and
 * figures every place prints them: the chart card's chips, the drawer's Acoustics tab and the report.
 * One module, so the three cannot quote the same figure two ways. Nothing in a `.vue` is testable
 * here, which is the other reason it is not in the components.
 */

/** A time as a reader quotes it: µs below a millisecond, ms below a second, s above. */
export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—'
  const s = Math.abs(seconds)
  if (s < 1e-3) return `${(seconds * 1e6).toPrecision(3)} µs`
  if (s < 1) return `${(seconds * 1e3).toPrecision(3)} ms`
  return `${seconds.toPrecision(3)} s`
}

export function formatDb(db: number | null | undefined, digits = 1): string {
  if (db === null || db === undefined || !Number.isFinite(db)) return '—'
  const rounded = Number(db.toFixed(digits))
  return `${rounded < 0 ? '−' : rounded > 0 ? '+' : ''}${Math.abs(rounded).toFixed(digits)} dB`
}

function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${value.toFixed(digits)} %`
}

function formatLevel(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${value.toFixed(3)} V/V`
}

/**
 * A fit as the table prints it: its RT60, and its linearity where that is poor enough to doubt. Below
 * an octave's filter limit it is "< the limit": what the band read there is its own filter ringing,
 * and the decay is shorter than that by an amount the band cannot say.
 */
export function formatFit(fit: EnergyDecayFitJson | null | undefined, filterLimitS?: number | null): string {
  if (!fit) return '—'
  if (filterLimitS && fit.timeS < filterLimitS) return `< ${formatTime(filterLimitS)}`
  const t = formatTime(fit.timeS)
  return doubtfulLinearity(fit) !== null ? `${t} (r ${fit.linearity.toFixed(2)})` : t
}

/** Below this a fit's line is not straight enough to quote without saying so — ISO 3382's "0.95 or so". */
export const LINEARITY_DOUBT = 0.95

/** A fit's linearity where it is poor enough to doubt, else null: what the "r" pill shows. */
export function doubtfulLinearity(fit: EnergyDecayFitJson | null | undefined): number | null {
  return fit && fit.linearity < LINEARITY_DOUBT ? fit.linearity : null
}

export interface AnalysisRow {
  label: string
  /** The figure as a report prints it, annotations included. */
  value: string
  title?: string
  /** The figure alone, without the "(r …)" annotation the value carries — what a card sets large. */
  figure?: string
  /** A fit's linearity where it is doubtful: the card draws it as a pill. */
  r?: number
  /** Why the figure is a dash, in a line under it. Set only when it is one. */
  note?: string
  /** A figure that is right and says nothing about this DUT: drawn grey, with the reason as its title. */
  muted?: boolean
  /** A word beside the figure: "inverting" on a negative settled level. */
  pill?: string
}

/** The fewest dB of decay range each fit needs: its own lower end plus ISO 3382's 10 dB margin. */
export const FIT_NEEDS_DB = { edt: 20, t20: 35, t30: 45 } as const

/** Why a fit is missing: the range it lacks, or a stretch too short to put a line through. */
function fitNote(
  fit: EnergyDecayFitJson | null | undefined,
  band: EnergyDecayBandJson,
  which: keyof typeof FIT_NEEDS_DB,
): string | undefined {
  if (fit) return undefined
  if (band.timeS.length === 0) return 'no decay above the noise'
  const need = FIT_NEEDS_DB[which]
  if (!(band.decayRangeDb >= need)) return `needs ${need} dB of range, has ${Math.max(0, Math.round(band.decayRangeDb))}`
  if (which === 'edt') return 'first 10 dB too fast to fit'
  return which === 't20' ? '−5…−25 dB too fast to fit' : '−5…−35 dB too fast to fit'
}

/** Why an early-to-late ratio is missing: the decay is over before its split. */
function splitNote(value: number | null | undefined, ms: number): string | undefined {
  return value === null || value === undefined || !Number.isFinite(value) ? `no energy after ${ms} ms` : undefined
}

/**
 * C50 and D50 describe how a room's early sound arrives. With the energy's centre of gravity inside
 * this, as from an amplifier or a filter, they are near 100 % by definition and say nothing about
 * the DUT, so they are drawn grey.
 */
export const ELECTRONIC_CENTRE_TIME_S = 0.005

/** The step's readings, labelled. Empty with no result. */
export function stepReadingRows(step: StepResponseJson | null | undefined): AnalysisRow[] {
  if (!step) return []
  const read = formatTime(step.readingWindowS)
  const flat = step.settledLevel === null ? `the step never rises within the ${read} read` : undefined
  // The rise has to finish in the reading window's first half, or the settled level was read during it.
  const noRise = flat ?? `the rise does not finish within the first half of the ${read} read`
  return [
    {
      label: 'Settled level',
      value: formatLevel(step.settledLevel),
      title: 'Where the step settles inside the reading window, output per unit input: 1 for a unity-gain DUT, −1 for an inverting one.',
      note: flat,
      pill: step.settledLevel !== null && step.settledLevel < 0 ? 'inverting' : undefined,
    },
    {
      label: 'Rise time · 10–90 %',
      value: formatTime(step.riseTimeS),
      title: '10 % to 90 % of the settled level.',
      note: step.riseTimeS === null ? noRise : undefined,
    },
    {
      label: 'Overshoot',
      value: formatPercent(step.overshootPercent),
      title: 'How far the step goes past its settled level.',
      note: step.overshootPercent === null ? noRise : undefined,
    },
    {
      label: `Settling · ±${step.settlingBandPercent} %`,
      value: formatTime(step.settlingTimeS),
      title: `From the 50 % crossing until the step stays within ±${step.settlingBandPercent} % of the settled level.`,
      note:
        step.settlingTimeS !== null
          ? undefined
          : step.riseTimeS === null
            ? noRise
            : `does not settle within the ${read} read`,
    },
    {
      label: 'Read over',
      value: formatTime(step.readingWindowS),
      title: 'The readings are taken only this far past the impulse: the stimulus did not reach DC, so on a longer stretch the step droops by the stimulus’ own doing rather than the DUT’s.',
    },
  ]
}

/** The broadband energy decay's readings, labelled. Empty with no result. */
export function energyReadingRows(decay: EnergyDecayJson | null | undefined): AnalysisRow[] {
  if (!decay) return []
  const b = decay.broadband
  const fitRow = (label: string, which: keyof typeof FIT_NEEDS_DB, fit: EnergyDecayFitJson | null, title: string): AnalysisRow => ({
    label,
    value: formatFit(fit),
    figure: fit ? formatTime(fit.timeS) : '—',
    r: doubtfulLinearity(fit) ?? undefined,
    title,
    note: fitNote(fit, b, which),
  })
  const electronic = b.centreTimeS !== null && b.centreTimeS < ELECTRONIC_CENTRE_TIME_S
  const mutedTitle = ` Drawn grey: all the energy arrives within ${formatTime(b.centreTimeS)} of the onset, so it is near 100 % by definition and says nothing about this DUT.`
  return [
    fitRow('T30', 't30', b.t30, 'The −5 to −35 dB stretch of the decay, extrapolated to 60 dB. Needs 45 dB of range above the noise.'),
    fitRow('T20', 't20', b.t20, 'The −5 to −25 dB stretch, extrapolated to 60 dB. Needs 35 dB of range.'),
    fitRow('EDT', 'edt', b.edt, 'Early decay time: the first 10 dB, extrapolated to 60 — what the ear hears as reverberance.'),
    {
      label: 'C50',
      value: formatDb(b.c50Db),
      title: `Clarity for speech: the first 50 ms over the rest.${electronic ? mutedTitle : ''}`,
      note: splitNote(b.c50Db, 50),
      muted: electronic || undefined,
    },
    { label: 'C80', value: formatDb(b.c80Db), title: 'Clarity for music: the first 80 ms over the rest.', note: splitNote(b.c80Db, 80) },
    {
      label: 'D50',
      value: formatPercent(b.d50Percent, 0),
      title: `Definition: the first 50 ms as a share of all of it.${electronic ? mutedTitle : ''}`,
      note: splitNote(b.d50Percent, 50),
      muted: electronic || undefined,
    },
    {
      label: 'Centre time',
      value: formatTime(b.centreTimeS),
      title: 'The energy’s centre of gravity in time, from the onset.',
      note: b.centreTimeS === null ? 'no energy above the floor' : undefined,
    },
    {
      label: 'Decay range',
      value: formatDb(b.decayRangeDb).replace('+', ''),
      title: 'How far the decay falls before it meets its own noise floor — what decides which of the fits above it can support.',
    },
  ]
}

/** One octave's row of the band table. */
export interface EnergyBandRow {
  band: string
  centreHz: number | null
  edt: string
  t20: string
  t30: string
  c80: string
  range: string
}

function bandRow(band: EnergyDecayBandJson): EnergyBandRow {
  const hz = band.centreHz
  return {
    band: hz === null ? 'Broadband' : hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`,
    centreHz: hz,
    edt: formatFit(band.edt, band.filterLimitS),
    t20: formatFit(band.t20, band.filterLimitS),
    t30: formatFit(band.t30, band.filterLimitS),
    c80: formatDb(band.c80Db),
    range: formatDb(band.decayRangeDb, 0).replace('+', ''),
  }
}

/** The band table: broadband first, then each octave the stimulus reached. */
export function energyBandRows(decay: EnergyDecayJson | null | undefined): EnergyBandRow[] {
  if (!decay) return []
  return [bandRow(decay.broadband), ...decay.octaves.map(bandRow)]
}

/**
 * One cell of the transposed By-octave table. A fit or a ratio is a figure, a dash with the reason
 * as its title, or — for a fit below the octave's own filter limit — that limit, which is what the
 * band read there and not the DUT.
 */
export type EnergyCell =
  | { kind: 'figure'; value: string; unit: string; r: number | null }
  | { kind: 'limited'; text: string; title: string }
  | { kind: 'dash'; title: string }
  | { kind: 'range'; value: string; unit: string; db: number }

/** One band of the table, a column: broadband first. */
export interface EnergyBandColumn {
  band: string
  centreHz: number | null
  edt: EnergyCell
  t20: EnergyCell
  t30: EnergyCell
  c80: EnergyCell
  range: EnergyCell
}

const LIMITED_TITLE =
  'Faster than this octave’s filter can show (bandwidth × time above 16): the figure is the filter’s own ringing, and the DUT’s decay is shorter than this by an amount the band cannot say.'

function fitCell(fit: EnergyDecayFitJson | null, band: EnergyDecayBandJson, which: keyof typeof FIT_NEEDS_DB): EnergyCell {
  if (!fit) return { kind: 'dash', title: fitNote(fit, band, which) ?? '' }
  if (band.filterLimitS && fit.timeS < band.filterLimitS) {
    return { kind: 'limited', text: `< ${formatTime(band.filterLimitS)}`, title: LIMITED_TITLE }
  }
  const { value, unit } = splitTime(formatTime(fit.timeS))
  return { kind: 'figure', value, unit, r: doubtfulLinearity(fit) }
}

function splitTime(text: string): { value: string; unit: string } {
  const at = text.lastIndexOf(' ')
  return at > 0 ? { value: text.slice(0, at), unit: text.slice(at + 1) } : { value: text, unit: '' }
}

/** The band table turned: each band a column, broadband first, then each octave the stimulus reached. */
export function energyBandColumns(decay: EnergyDecayJson | null | undefined): EnergyBandColumn[] {
  if (!decay) return []
  return [decay.broadband, ...decay.octaves].map((band) => {
    const row = bandRow(band)
    const c80 = band.c80Db
    const range = Number.isFinite(band.decayRangeDb) ? Math.max(0, band.decayRangeDb) : 0
    return {
      band: row.band,
      centreHz: band.centreHz,
      edt: fitCell(band.edt, band, 'edt'),
      t20: fitCell(band.t20, band, 't20'),
      t30: fitCell(band.t30, band, 't30'),
      c80:
        c80 === null || !Number.isFinite(c80)
          ? { kind: 'dash', title: splitNote(c80, 80) ?? '' }
          : { kind: 'figure', ...splitTime(formatDb(c80)), r: null },
      range: { kind: 'range', value: range.toFixed(0), unit: 'dB', db: range },
    }
  })
}

/**
 * The Acoustics tab as rows of text — what Copy puts on the clipboard tab-separated and CSV writes
 * comma-separated: the step's figures, the broadband decay's, then the By-octave table as it is on
 * screen, bands across. The figures are the ones printed, units included, so a pasted table reads
 * the way the tab does.
 */
export function acousticsTable(step: StepResponseJson | null | undefined, decay: EnergyDecayJson | null | undefined): string[][] {
  const rows: string[][] = []
  const stepRows = stepReadingRows(step)
  if (stepRows.length > 0) {
    rows.push(['Step response'])
    for (const row of stepRows) rows.push([row.label, row.value])
  }
  const energyRows = energyReadingRows(decay)
  if (energyRows.length > 0) {
    if (rows.length > 0) rows.push([])
    rows.push(['Energy decay (broadband)'])
    for (const row of energyRows) rows.push([row.label, row.value])
  }
  const bands = energyBandRows(decay)
  if (bands.length > 0) {
    rows.push([])
    rows.push(['By octave', ...bands.map((b) => b.band)])
    rows.push(['EDT', ...bands.map((b) => b.edt)])
    rows.push(['T20', ...bands.map((b) => b.t20)])
    rows.push(['T30', ...bands.map((b) => b.t30)])
    rows.push(['C80', ...bands.map((b) => b.c80)])
    rows.push(['Decay range', ...bands.map((b) => b.range)])
  }
  return rows
}

/** Rows as tab-separated text, for the clipboard. */
export function toTsv(rows: string[][]): string {
  return rows.map((r) => r.join('\t')).join('\n')
}

/** Rows as CSV: every cell quoted where it has to be. */
export function toCsv(rows: string[][]): string {
  const quote = (cell: string) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)
  return rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n'
}

/** The band a chart draws: broadband, or the octave asked for when the result has it. */
export function energyBand(decay: EnergyDecayJson | null | undefined, centreHz: number | null): EnergyDecayBandJson | null {
  if (!decay) return null
  if (centreHz === null) return decay.broadband
  return decay.octaves.find((o) => o.centreHz === centreHz) ?? null
}

/** The fitted line a chart draws over a curve: from the fit's start to its end, in ms and dB. */
export function fitLine(fit: EnergyDecayFitJson | null | undefined): { x: [number, number]; y: [number, number] } | null {
  if (!fit) return null
  const span = fit.toS - fit.fromS
  return {
    x: [fit.fromS * 1000, fit.toS * 1000],
    y: [fit.interceptDb, fit.interceptDb + (fit.slopeDbPerS * span)],
  }
}

/** The card's chips for the analysis on screen: the three figures each is quoted by. */
export function analysisChips(
  view: 'Step' | 'EnergyDecay',
  step: StepResponseJson | null | undefined,
  decay: EnergyDecayJson | null | undefined,
  centreHz: number | null = null,
): { key: string; label: string; value: string; title: string }[] {
  if (view === 'Step') {
    if (!step) return []
    return [
      { key: 'rise', label: 'Rise', value: formatTime(step.riseTimeS), title: '10 % to 90 % of the settled level.' },
      { key: 'overshoot', label: 'Overshoot', value: formatPercent(step.overshootPercent), title: 'How far the step goes past its settled level.' },
      { key: 'settled', label: 'Settles at', value: formatLevel(step.settledLevel), title: 'Output per unit input.' },
    ]
  }
  const band = energyBand(decay, centreHz)
  if (!band) return []
  return [
    { key: 't30', label: 'T30', value: formatFit(band.t30, band.filterLimitS), title: '−5 to −35 dB, extrapolated to 60 dB.' },
    { key: 'edt', label: 'EDT', value: formatFit(band.edt, band.filterLimitS), title: 'The first 10 dB, extrapolated to 60.' },
    { key: 'c80', label: 'C80', value: formatDb(band.c80Db), title: 'The first 80 ms over the rest.' },
  ]
}
