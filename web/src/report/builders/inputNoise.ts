import type { InputNoiseParameters, ReportRow, ReportSection } from '../../api/client'
import { formatBand, formatMillivolts, inputNoiseRows } from '../../inputNoise/readings'
import { formatHz } from '../../response/format'
import type { ReportElementId } from '../elements'
import type { ReportSubject } from '../types'
import { descriptionSections, genericSettingsSection, inputRangeRow, runWarningSections } from './generic'

/**
 * The input-noise chapter. The chart is a PNG the orchestrator renders; the figures come from
 * inputNoise/readings.ts -- what the chart's chips and the Measurements tab read -- so paper and
 * screen quote the same numbers in the same words.
 */

const LEVEL_UNIT_SUFFIX: Record<string, string> = { Dbv: 'dBV', Volt: 'V', MilliVolt: 'mV' }

/** A plain figure with a real minus sign. */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const text = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
  return text.replace('-', '−')
}

/** The Settings section's rows for an input-noise run, labelled the way the config panel labels them. */
export function inputNoiseSettingsRows(paramsJson: string): ReportRow[] {
  let params: Partial<InputNoiseParameters>
  try {
    params = JSON.parse(paramsJson) as Partial<InputNoiseParameters>
  } catch {
    return []
  }
  if (!params || typeof params !== 'object') return []

  const rows: ReportRow[] = []
  if (typeof params.startFreqHz === 'number' && typeof params.endFreqHz === 'number') {
    const steps = typeof params.stepsPerOctave === 'number' ? `, ${params.stepsPerOctave} per octave` : ''
    rows.push({ label: 'Gain pass', value: `${formatHz(params.startFreqHz)} – ${formatHz(params.endFreqHz)}${steps}` })
  }
  if (typeof params.levelValue === 'number' && typeof params.levelUnit === 'string') {
    rows.push({ label: 'Generator level', value: `${formatNumber(params.levelValue)} ${LEVEL_UNIT_SUFFIX[params.levelUnit] ?? params.levelUnit}` })
  }
  const inputs = params.measureLeft && params.measureRight ? 'Left and right' : params.measureLeft ? 'Left' : params.measureRight ? 'Right' : null
  if (inputs) rows.push({ label: 'Inputs', value: inputs })
  const rate = typeof params.effectiveSampleRateHz === 'number' && params.effectiveSampleRateHz > 0 ? params.effectiveSampleRateHz : params.sampleRateHz
  if (typeof params.noiseFftSize === 'number' && typeof rate === 'number' && rate > 0) {
    const averages = typeof params.noiseAverageCount === 'number' ? params.noiseAverageCount : 1
    rows.push({
      label: 'Noise record',
      value: `${params.noiseFftSize}-point Hann at ${(rate / 1000).toFixed(1)} kHz, ${averages} average${averages === 1 ? '' : 's'}`,
    })
  }
  if (typeof params.bandLowHz === 'number' && typeof params.bandHighHz === 'number') {
    rows.push({ label: 'Band', value: formatBand(params.bandLowHz, params.bandHighHz) })
  }
  if (typeof params.nominalInputMv === 'number') rows.push({ label: 'Nominal input', value: formatMillivolts(params.nominalInputMv) })
  if (params.excludeMains) {
    const mains = typeof params.mainsFrequencyHz === 'number' ? ` (${formatNumber(params.mainsFrequencyHz)} Hz and its harmonics)` : ''
    rows.push({ label: 'Mains hum', value: `Left out of the integrals${mains}` })
  }
  const range = inputRangeRow(params.noiseInputRangeDbv)
  if (range) rows.push({ ...range, label: 'Input range (noise, held)' })
  rows.push({ label: 'Analyzer floor', value: params.floorMeasured ? 'Captured at the same range' : 'Not captured' })
  return rows
}

/** The Measurements tab as one table: every reading of each input. */
export function inputNoiseMeasurementSections(subject: ReportSubject): ReportSection[] {
  const data = subject.data
  if (data.kind !== 'inputNoise' || !data.curves || (!data.curves.left?.readings && !data.curves.right?.readings)) {
    return [{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }]
  }

  const left = data.curves.left?.readings ?? null
  const right = data.curves.right?.readings ?? null
  const rows = inputNoiseRows(left, right, { lowHz: data.bandLowHz, highHz: data.bandHighHz }, data.nominalInputMv)
  const headers = ['Reading', ...(left ? ['Left'] : []), ...(right ? ['Right'] : [])]

  return [
    {
      kind: 'table',
      title: 'Measurements',
      headers,
      cells: rows.map((row) => [row.label, ...(left ? [row.left] : []), ...(right ? [row.right] : [])]),
    },
    {
      kind: 'paragraph',
      text:
        `Input noise is the output noise over ${formatBand(data.bandLowHz, data.bandHighHz)} divided by the measured gain bin by bin; `
        + '"through 1 kHz gain" divides by the 1 kHz gain alone, the way a phono stage is usually quoted, and the S/N is against '
        + `${formatMillivolts(data.nominalInputMv)} on that basis. Noise resistance is the resistor whose thermal noise at 290 K equals the input density at 1 kHz.`,
    },
  ]
}

/** Every section of an input-noise chapter except the chart, in report order, for the chosen elements. */
export function inputNoiseSections(subject: ReportSubject, elements: readonly ReportElementId[]): ReportSection[] {
  const sections: ReportSection[] = []

  if (elements.includes('description')) sections.push(...descriptionSections(subject))

  if (elements.includes('settings')) {
    const rows = inputNoiseSettingsRows(subject.paramsJson)
    sections.push(rows.length > 0 ? { kind: 'keyValues', title: 'Settings', rows } : genericSettingsSection(subject.paramsJson))
  }

  if (elements.includes('settings') || elements.includes('measurements')) sections.push(...runWarningSections(subject))

  if (elements.includes('measurements')) sections.push(...inputNoiseMeasurementSections(subject))

  return sections
}
