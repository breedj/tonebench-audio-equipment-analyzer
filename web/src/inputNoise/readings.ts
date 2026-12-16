import type { InputNoiseReadings } from '../api/client'

/**
 * How an input-noise run's figures are written, for the chips on the chart, the Measurements tab
 * and the report alike -- one place, so the screen and paper cannot quote a figure two ways.
 * Every figure arrives in dBV (or dB, or Ω); the volts are worked out here.
 */

/** A density in dBV/√Hz as nV/√Hz. */
export function densityNv(dbvPerRootHz: number): number {
  return 10 ** (dbvPerRootHz / 20) * 1e9
}

/** nV/√Hz back to dBV/√Hz. */
export function densityDbv(nvPerRootHz: number): number {
  return 20 * Math.log10(nvPerRootHz * 1e-9)
}

/** An RMS level in dBV as the volts a meter would print: µV below a millivolt, mV below a volt. */
export function formatVolts(dbv: number): string {
  const v = 10 ** (dbv / 20)
  if (v < 1e-3) return `${(v * 1e6).toPrecision(3)} µV`
  if (v < 1) return `${(v * 1e3).toPrecision(3)} mV`
  return `${v.toPrecision(3)} V`
}

/** "0.98 µV · −120.2 dBV · −118.0 dBu". */
export function formatNoiseLevel(dbv: number | null | undefined): string {
  if (dbv == null || !Number.isFinite(dbv)) return '—'
  return `${formatVolts(dbv)} · ${dbv.toFixed(1)} dBV · ${(dbv + DBU_OVER_DBV).toFixed(1)} dBu`
}

/** dBu is dBV plus this: 20·log10(1 / 0.7746). Mirrors InputReferredNoise.DbuOverDbv. */
export const DBU_OVER_DBV = 2.2184874961635637

export function formatDensity(dbv: number | null | undefined): string {
  if (dbv == null || !Number.isFinite(dbv)) return '—'
  const nv = densityNv(dbv)
  // Past a thousand nanovolts it is microvolts: "141576 nV/√Hz" is a count of digits to read, not a figure.
  if (nv >= 1e6) return `${scale3(nv / 1e6)} mV/√Hz`
  if (nv >= 1000) return `${scale3(nv / 1000)} µV/√Hz`
  return `${nv < 10 ? nv.toFixed(2) : nv < 100 ? nv.toFixed(1) : nv.toFixed(0)} nV/√Hz`
}

/** Three significant figures, no exponent, for the values a unit step has brought under 1000. */
function scale3(v: number): string {
  return v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : v.toFixed(0)
}

export function formatDb(db: number | null | undefined, digits = 1): string {
  if (db == null || !Number.isFinite(db)) return '—'
  return `${db.toFixed(digits)} dB`
}

export function formatOhms(ohms: number | null | undefined): string {
  if (ohms == null || !Number.isFinite(ohms)) return '—'
  // A floor-limited run can quote a noise resistance in the teraohms; "1.25e+6 MΩ" is not a unit.
  if (ohms >= 1e12) return `${(ohms / 1e12).toPrecision(3)} TΩ`
  if (ohms >= 1e9) return `${(ohms / 1e9).toPrecision(3)} GΩ`
  if (ohms >= 1e6) return `${(ohms / 1e6).toPrecision(3)} MΩ`
  if (ohms >= 1e3) return `${(ohms / 1e3).toPrecision(3)} kΩ`
  return `${ohms.toPrecision(3)} Ω`
}

/** "20 Hz – 20 kHz". */
export function formatBand(lowHz: number, highHz: number): string {
  const f = (hz: number) => (hz >= 1000 ? `${+(hz / 1000).toPrecision(3)} kHz` : `${+hz.toPrecision(3)} Hz`)
  return `${f(lowHz)} – ${f(highHz)}`
}

export function formatMillivolts(mv: number): string {
  return `${+mv.toPrecision(3)} mV`
}

/** One row of the Measurements table: a label, its tooltip, and each input's figure. */
export interface InputNoiseRow {
  label: string
  title: string
  left: string
  right: string
}

/** The Measurements tab's rows, in the order a datasheet lists them. Null readings print a dash. */
export function inputNoiseRows(
  left: InputNoiseReadings | null,
  right: InputNoiseReadings | null,
  band: { lowHz: number; highHz: number },
  nominalInputMv: number,
): InputNoiseRow[] {
  const b = formatBand(band.lowHz, band.highHz)
  const n = formatMillivolts(nominalInputMv)
  const row = (label: string, title: string, f: (r: InputNoiseReadings) => string): InputNoiseRow => ({
    label,
    title,
    left: left ? f(left) : '—',
    right: right ? f(right) : '—',
  })

  return [
    row('Gain at 1 kHz', 'The stage’s gain at 1 kHz, interpolated between the stepped points.', (r) => formatDb(r.gainAt1kDb, 2)),
    row(
      'Input noise',
      `The output noise over ${b}, divided by the gain bin by bin: the noise at the input that would produce it.`,
      (r) => formatNoiseLevel(r.einDbv),
    ),
    row('Input noise (A)', `The same, A-weighted.`, (r) => formatNoiseLevel(r.einADbv)),
    row('Density at 1 kHz', 'The input-referred noise density in the 1/12-octave column holding 1 kHz, with the mains line in it left out: 1000 Hz is the 20th harmonic of 50 Hz.', (r) => formatDensity(r.einDensityAt1kDbv)),
    row(
      'Noise resistance',
      'The resistance whose own thermal noise (at 290 K) is that density: a phono stage is compared with its cartridge’s or its input resistor’s.',
      (r) => formatOhms(r.noiseResistanceOhms),
    ),
    row('Output noise', `The noise at the stage’s output over ${b}, as measured.`, (r) => formatNoiseLevel(r.outputNoiseDbv)),
    row('Output noise (A)', 'The same, A-weighted.', (r) => formatNoiseLevel(r.outputNoiseADbv)),
    row(
      'Through 1 kHz gain',
      'The output noise divided by the 1 kHz gain alone — how a phono stage’s noise is usually quoted, the RIAA curve’s own weighting left in.',
      (r) => formatNoiseLevel(r.referredThrough1kDbv),
    ),
    row(`S/N re ${n}`, `The nominal input over the noise referred through the 1 kHz gain.`, (r) => formatDb(r.snrDb)),
    row(`S/N re ${n} (A)`, 'The same, A-weighted — the figure a phono stage’s datasheet prints.', (r) => formatDb(r.snrADb)),
    row(
      'Columns near floor',
      'Density columns within 6 dB of the analyzer’s own floor: there the DUT is no noisier than what is drawn. A dash when the floor was not captured.',
      (r) => (r.columnsNearFloor == null ? '—' : String(r.columnsNearFloor)),
    ),
  ]
}

/** The three figures the chart's chips quote for one input. */
export function inputNoiseChips(r: InputNoiseReadings | null): { label: string; value: string; title: string }[] {
  return [
    { label: 'EIN (A)', value: r?.einADbv == null ? '—' : formatVolts(r.einADbv), title: 'Input-referred noise, A-weighted, over the run’s band.' },
    { label: '1 kHz', value: formatDensity(r?.einDensityAt1kDbv), title: 'The input-referred density at 1 kHz.' },
    { label: 'S/N (A)', value: formatDb(r?.snrADb), title: 'Against the nominal input, through the 1 kHz gain, A-weighted.' },
  ]
}
