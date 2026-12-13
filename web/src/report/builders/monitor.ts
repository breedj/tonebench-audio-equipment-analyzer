import type { MonitorParameters, ReportRow, ReportSection } from '../../api/client'
import { formatElapsed } from '../../composables/useMonitor'
import { toleranceFor } from '../../monitor/display'
import { formatFigure, formatSettle, monitorMetric, monitorReadingRows } from '../../monitor/readings'
import { formatHz } from '../../response/format'
import type { ReportElementId } from '../elements'
import type { ReportSubject } from '../types'
import { descriptionSections, genericSettingsSection, inputRangeRow, runWarningSections } from './generic'

/**
 * The monitor chapter. The chart is a PNG the orchestrator renders; the figures come from
 * monitor/readings.ts -- what the chart's chips and the Measurements tab read -- so paper and screen
 * quote the same numbers against the same tolerances.
 */

const LEVEL_UNIT_SUFFIX: Record<string, string> = { Dbv: 'dBV', Volt: 'V', MilliVolt: 'mV' }

/** A plain figure with a real minus sign. */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const text = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
  return text.replace('-', '−')
}

/** The Settings section's rows for a monitor run, labelled the way the config panel labels them. */
export function monitorSettingsRows(paramsJson: string): ReportRow[] {
  let params: Partial<MonitorParameters>
  try {
    params = JSON.parse(paramsJson) as Partial<MonitorParameters>
  } catch {
    return []
  }
  if (!params || typeof params !== 'object') return []

  const rows: ReportRow[] = []
  if (params.stimulus === 'Off') {
    rows.push({ label: 'Stimulus', value: 'Generator off' })
  } else if (params.stimulus === 'Tone') {
    const toneHz = typeof params.effectiveFrequencyHz === 'number' ? params.effectiveFrequencyHz : params.frequencyHz
    const outputs = params.generateLeft && params.generateRight ? 'both outputs' : params.generateLeft ? 'the left output' : 'the right output'
    if (typeof toneHz === 'number') rows.push({ label: 'Tone', value: `${formatHz(toneHz)} on ${outputs}` })
    if (typeof params.levelValue === 'number' && typeof params.levelUnit === 'string') {
      rows.push({ label: 'Level', value: `${formatNumber(params.levelValue)} ${LEVEL_UNIT_SUFFIX[params.levelUnit] ?? params.levelUnit}` })
    }
  }
  if (typeof params.intervalS === 'number') rows.push({ label: 'Interval', value: `${formatNumber(params.intervalS)} s` })
  if (typeof params.durationS === 'number') {
    rows.push({ label: 'Duration', value: params.durationS > 0 ? formatElapsed(params.durationS) : 'Until stopped' })
  }
  if (typeof params.elapsedS === 'number') rows.push({ label: 'Ran for', value: formatElapsed(params.elapsedS) })
  if (typeof params.fftSize === 'number' && typeof params.sampleRateHz === 'number' && params.sampleRateHz > 0) {
    const averages = typeof params.averageCount === 'number' ? params.averageCount : 1
    rows.push({
      label: 'Record',
      value: `${params.fftSize}-point Hann at ${(params.sampleRateHz / 1000).toFixed(1)} kHz, ${averages} average${averages === 1 ? '' : 's'} a reading`,
    })
  }
  const range = inputRangeRow(params.inputRangeDbv)
  if (range) rows.push({ ...range, label: 'Input range (held)' })
  if (typeof params.rangeSteps === 'number' && params.rangeSteps > 0) {
    rows.push({ label: 'Range steps', value: `${params.rangeSteps} (the clip backstop; noise figures after each are on the wider range)` })
  }
  if (typeof params.discardedReadings === 'number' && params.discardedReadings > 0) {
    rows.push({ label: 'Readings retaken', value: `${params.discardedReadings} (a stream break or a range step inside the record)` })
  }
  return rows
}

/** The Measurements tab as one table: every figure of every input read. */
export function monitorMeasurementSections(subject: ReportSubject): ReportSection[] {
  const data = subject.data
  if (data.kind !== 'monitor' || data.points.length === 0) return [{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }]

  const tolerances = Object.fromEntries(
    ['level', 'frequency', 'thd', 'thdn', 'snr', 'h2', 'h3', 'noise'].map((m) => [m, toleranceFor(data.display, m as never)]),
  )
  const rows = monitorReadingRows(data.points, tolerances)
  const last = data.points[data.points.length - 1]
  const suspect = data.points.filter((p) => p.suspect).length

  return [
    {
      kind: 'table',
      title: 'Measurements',
      headers: ['Figure', 'In', 'Start', 'End', 'Drift', 'Per min (last 5 min)', 'Min', 'Max', 'Settled'],
      cells: rows.map((row) => [
        monitorMetric(row.metric).label,
        row.channel === 'left' ? 'L' : 'R',
        formatFigure(row.readings.start, row.metric),
        formatFigure(row.readings.end, row.metric),
        formatFigure(row.readings.drift, row.metric, true),
        formatFigure(row.readings.driftPerMin, row.metric, true),
        formatFigure(row.readings.min, row.metric),
        formatFigure(row.readings.max, row.metric),
        `${formatSettle(row.readings.settleS)} (±${formatNumber(row.tolerance)} ${monitorMetric(row.metric).deltaUnit})`,
      ]),
    },
    {
      kind: 'paragraph',
      text:
        `${data.points.length} readings over ${formatElapsed(last.elapsedS)}`
        + (suspect > 0 ? `, ${suspect} of them suspect (a stream break or range step that a retake did not cure)` : '')
        + '. Settled is the time from the first reading to the first one after which every reading stays within the stated tolerance of the last, '
        + 'counted only once the figure has stayed in that band at least as long as it took to get there and for five readings; '
        + '"not yet" means it has not.',
    },
  ]
}

/** Every section of a monitor chapter except the chart, in report order, for the chosen elements. */
export function monitorSections(subject: ReportSubject, elements: readonly ReportElementId[]): ReportSection[] {
  const sections: ReportSection[] = []

  if (elements.includes('description')) sections.push(...descriptionSections(subject))

  if (elements.includes('settings')) {
    const rows = monitorSettingsRows(subject.paramsJson)
    sections.push(rows.length > 0 ? { kind: 'keyValues', title: 'Settings', rows } : genericSettingsSection(subject.paramsJson))
  }

  if (elements.includes('settings') || elements.includes('measurements')) sections.push(...runWarningSections(subject))

  if (elements.includes('measurements')) sections.push(...monitorMeasurementSections(subject))

  return sections
}
