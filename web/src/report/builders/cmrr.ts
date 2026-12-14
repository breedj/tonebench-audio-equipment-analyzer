import type { CmrrParameters, ReportRow, ReportSection } from '../../api/client'
import { cmrrRows, formatHz } from '../../cmrr/readings'
import type { ReportElementId } from '../elements'
import type { ReportSubject } from '../types'
import { descriptionSections, genericSettingsSection, inputRangeRow, runWarningSections } from './generic'

/**
 * The CMRR chapter. The chart is a PNG the orchestrator renders; the figures come from
 * cmrr/readings.ts -- what the chart's chips and the Measurements tab read -- so paper and screen
 * quote the same numbers in the same words.
 */

const LEVEL_UNIT_SUFFIX: Record<string, string> = { Dbv: 'dBV', Volt: 'V', MilliVolt: 'mV' }

/** A plain figure with a real minus sign. */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const text = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
  return text.replace('-', '−')
}

/** The Settings section's rows for a CMRR run, labelled the way the config panel labels them. */
export function cmrrSettingsRows(paramsJson: string): ReportRow[] {
  let params: Partial<CmrrParameters>
  try {
    params = JSON.parse(paramsJson) as Partial<CmrrParameters>
  } catch {
    return []
  }
  if (!params || typeof params !== 'object') return []

  const rows: ReportRow[] = []
  if (typeof params.startFreqHz === 'number' && typeof params.endFreqHz === 'number') {
    const steps = typeof params.stepsPerOctave === 'number' ? `, ${params.stepsPerOctave} per octave` : ''
    rows.push({ label: 'Sweep', value: `${formatHz(params.startFreqHz)} – ${formatHz(params.endFreqHz)}${steps}` })
  }
  if (typeof params.differentialLevelValue === 'number' && typeof params.differentialLevelUnit === 'string') {
    rows.push({
      label: 'Differential level',
      value: `${formatNumber(params.differentialLevelValue)} ${LEVEL_UNIT_SUFFIX[params.differentialLevelUnit] ?? params.differentialLevelUnit}`,
    })
  }
  if (typeof params.commonModeLevelValue === 'number' && typeof params.commonModeLevelUnit === 'string') {
    rows.push({
      label: 'Common-mode level',
      value: `${formatNumber(params.commonModeLevelValue)} ${LEVEL_UNIT_SUFFIX[params.commonModeLevelUnit] ?? params.commonModeLevelUnit}`,
    })
  }
  if (typeof params.commonModeDriveDbv === 'number') {
    rows.push({
      label: 'Common-mode drive (tied pair)',
      value: `${formatNumber(Number(params.commonModeDriveDbv.toFixed(2)))} dBV${params.outputBalanced ? ', OUT+ of a balanced output' : ''}`,
    })
  }
  const inputs = params.measureLeft && params.measureRight ? 'Left and right' : params.measureLeft ? 'Left' : params.measureRight ? 'Right' : null
  if (inputs) rows.push({ label: 'Inputs', value: inputs })
  const diffRange = inputRangeRow(params.differentialInputRangeDbv)
  if (diffRange) rows.push({ ...diffRange, label: 'Input range (differential)' })
  const cmRange = inputRangeRow(params.commonModeInputRangeDbv)
  if (cmRange) rows.push({ ...cmRange, label: 'Input range (common mode)' })
  return rows
}

/** The Measurements tab as one table: every reading of each input. */
export function cmrrMeasurementSections(subject: ReportSubject): ReportSection[] {
  const data = subject.data
  if (data.kind !== 'cmrr' || !data.curves || (!data.curves.left && !data.curves.right)) {
    return [{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }]
  }

  const hasLeft = data.curves.left != null
  const hasRight = data.curves.right != null
  const rows = cmrrRows(data.curves, data.mainsHz)
  const headers = ['Reading', ...(hasLeft ? ['Left'] : []), ...(hasRight ? ['Right'] : [])]

  return [
    {
      kind: 'table',
      title: 'Measurements',
      headers,
      cells: rows.map((row) => [row.label, ...(hasLeft ? [row.left] : []), ...(hasRight ? [row.right] : [])]),
    },
    {
      kind: 'paragraph',
      text:
        'CMRR is the differential gain less the common-mode gain, the second read with the DUT’s hot and cold tied together and driven alike. '
        + 'A figure marked ≥ is a lower bound: what leaked through sat within 10 dB of the analyzer’s floor, so the input rejects at least that well.',
    },
  ]
}

/** Every section of a CMRR chapter except the chart, in report order, for the chosen elements. */
export function cmrrSections(subject: ReportSubject, elements: readonly ReportElementId[]): ReportSection[] {
  const sections: ReportSection[] = []

  if (elements.includes('description')) sections.push(...descriptionSections(subject))

  if (elements.includes('settings')) {
    const rows = cmrrSettingsRows(subject.paramsJson)
    sections.push(rows.length > 0 ? { kind: 'keyValues', title: 'Settings', rows } : genericSettingsSection(subject.paramsJson))
  }

  if (elements.includes('settings') || elements.includes('measurements')) sections.push(...runWarningSections(subject))

  if (elements.includes('measurements')) sections.push(...cmrrMeasurementSections(subject))

  return sections
}
