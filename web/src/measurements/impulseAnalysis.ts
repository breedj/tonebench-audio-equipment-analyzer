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
  return fit.linearity < 0.95 ? `${t} (r ${fit.linearity.toFixed(2)})` : t
}

export interface AnalysisRow {
  label: string
  value: string
  title?: string
}

/** The step's readings, labelled. Empty with no result. */
export function stepReadingRows(step: StepResponseJson | null | undefined): AnalysisRow[] {
  if (!step) return []
  return [
    {
      label: 'Settled level',
      value: formatLevel(step.settledLevel),
      title: 'Where the step settles inside the reading window, output per unit input: 1 for a unity-gain DUT, −1 for an inverting one.',
    },
    { label: 'Rise time', value: formatTime(step.riseTimeS), title: '10 % to 90 % of the settled level.' },
    { label: 'Overshoot', value: formatPercent(step.overshootPercent), title: 'How far the step goes past its settled level.' },
    {
      label: `Settling (±${step.settlingBandPercent} %)`,
      value: formatTime(step.settlingTimeS),
      title: `From the 50 % crossing until the step stays within ±${step.settlingBandPercent} % of the settled level.`,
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
  return [
    { label: 'T30', value: formatFit(b.t30), title: 'The −5 to −35 dB stretch of the decay, extrapolated to 60 dB. Needs 45 dB of range above the noise.' },
    { label: 'T20', value: formatFit(b.t20), title: 'The −5 to −25 dB stretch, extrapolated to 60 dB. Needs 35 dB of range.' },
    { label: 'EDT', value: formatFit(b.edt), title: 'Early decay time: the first 10 dB, extrapolated to 60 — what the ear hears as reverberance.' },
    { label: 'C50', value: formatDb(b.c50Db), title: 'Clarity for speech: the first 50 ms over the rest.' },
    { label: 'C80', value: formatDb(b.c80Db), title: 'Clarity for music: the first 80 ms over the rest.' },
    { label: 'D50', value: formatPercent(b.d50Percent, 0), title: 'Definition: the first 50 ms as a share of all of it.' },
    { label: 'Centre time', value: formatTime(b.centreTimeS), title: 'The energy’s centre of gravity in time, from the onset.' },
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
