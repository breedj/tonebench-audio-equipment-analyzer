import type { ReportRow, ReportSection, WowFlutterParameters } from '../../api/client'
import { formatHz, peakRows, wowFlutterRows } from '../../wowFlutter/readings'
import type { ReportElementId } from '../elements'
import type { ReportSubject } from '../types'
import { descriptionSections, genericSettingsSection, inputRangeRow, runWarningSections } from './generic'

/**
 * The wow and flutter chapter. The charts are PNGs the orchestrator renders; the figures come from
 * wowFlutter/readings.ts -- what the chart's chips and the Measurements tab read -- so paper and
 * screen quote the same numbers in the same words.
 */

const LEVEL_UNIT_SUFFIX: Record<string, string> = { Dbv: 'dBV', Volt: 'V', MilliVolt: 'mV' }

/** A plain figure with a real minus sign. */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const text = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
  return text.replace('-', '−')
}

/** The Settings section's rows for a wow and flutter run, labelled the way the config panel labels them. */
export function wowFlutterSettingsRows(paramsJson: string): ReportRow[] {
  let params: Partial<WowFlutterParameters>
  try {
    params = JSON.parse(paramsJson) as Partial<WowFlutterParameters>
  } catch {
    return []
  }
  if (!params || typeof params !== 'object') return []

  const rows: ReportRow[] = []
  if (typeof params.carrierHz === 'number') rows.push({ label: 'Test tone', value: formatHz(params.carrierHz) })
  if (params.source === 'Record') rows.push({ label: 'Source', value: 'Record or tape (generator off)' })
  if (params.source === 'PlayTone') {
    const level =
      typeof params.generatorDbv === 'number'
        ? `${formatNumber(Number(params.generatorDbv.toFixed(2)))} dBV`
        : typeof params.levelValue === 'number' && typeof params.levelUnit === 'string'
          ? `${formatNumber(params.levelValue)} ${LEVEL_UNIT_SUFFIX[params.levelUnit] ?? params.levelUnit}`
          : null
    rows.push({ label: 'Source', value: level ? `Played by the analyzer at ${level}` : 'Played by the analyzer' })
  }
  if (params.source === 'PlayFile') {
    const name = typeof params.filePath === 'string' && params.filePath ? params.filePath.split(/[\\/]/).pop() : null
    const level = typeof params.generatorDbv === 'number' ? ` at ${formatNumber(Number(params.generatorDbv.toFixed(2)))} dBV rms` : ''
    rows.push({ label: 'Source', value: `${name ? `File ${name}` : 'A file'} played by the analyzer${level}` })
  }
  if (typeof params.durationS === 'number') rows.push({ label: 'Duration', value: params.durationS > 0 ? `${formatNumber(params.durationS)} s` : 'Until stopped' })
  const inputs = params.readLeft && params.readRight ? 'Left and right' : params.readLeft ? 'Left' : params.readRight ? 'Right' : null
  if (inputs) rows.push({ label: 'Inputs', value: inputs })
  const range = inputRangeRow(params.inputRangeDbv)
  if (range) rows.push(range)
  rows.push({ label: 'Weighting', value: 'CCIR 409-2 / IEC 60386 / AES6' })
  return rows
}

/** The Measurements tab as tables: every reading of each input, then each input's largest lines. */
export function wowFlutterMeasurementSections(subject: ReportSubject): ReportSection[] {
  const data = subject.data
  if (data.kind !== 'wowFlutter' || (!data.left && !data.right)) {
    return [{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }]
  }

  const hasLeft = data.left != null
  const hasRight = data.right != null
  const rows = wowFlutterRows(data.left, data.right)
  const headers = ['Reading', ...(hasLeft ? ['Left'] : []), ...(hasRight ? ['Right'] : [])]

  const sections: ReportSection[] = [
    {
      kind: 'table',
      title: 'Measurements',
      headers,
      cells: rows.map((row) => [row.label, ...(hasLeft ? [row.left] : []), ...(hasRight ? [row.right] : [])]),
    },
  ]

  for (const [name, ch] of [
    ['Left', data.left],
    ['Right', data.right],
  ] as const) {
    if (!ch || ch.peaks.length === 0) continue
    sections.push({
      kind: 'table',
      title: `Largest lines · ${name}`,
      headers: ['Frequency', 'Peak deviation', ''],
      cells: peakRows(ch.peaks, data.display.rpm).map((r) => [r.freq, r.percent, r.note]),
    })
  }

  sections.push({
    kind: 'paragraph',
    text:
      'Every deviation is in % of the mean frequency, the speed error alone against the nominal test tone. '
      + 'The weighted figures are read through the CCIR 409 / IEC 60386 weighting: 2σ as AES6 defines it, and RMS as JIS / NAB quote it. '
      + 'The DIN / IEC quasi-peak meter reading is not given.',
  })
  return sections
}

/** Every section of a wow and flutter chapter except the charts, in report order, for the chosen elements. */
export function wowFlutterSections(subject: ReportSubject, elements: readonly ReportElementId[]): ReportSection[] {
  const sections: ReportSection[] = []

  if (elements.includes('description')) sections.push(...descriptionSections(subject))

  if (elements.includes('settings')) {
    const rows = wowFlutterSettingsRows(subject.paramsJson)
    sections.push(rows.length > 0 ? { kind: 'keyValues', title: 'Settings', rows } : genericSettingsSection(subject.paramsJson))
  }

  if (elements.includes('settings') || elements.includes('measurements')) sections.push(...runWarningSections(subject))

  if (elements.includes('measurements')) sections.push(...wowFlutterMeasurementSections(subject))

  return sections
}
