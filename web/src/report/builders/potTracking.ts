import type { PotTrackingParameters, ReportRow, ReportSection } from '../../api/client'
import {
  formatPotAttenuationDb,
  formatPotErrorDb,
  potTrackingReadings,
  potVerdictLabel,
  type PotTolerance,
} from '../../potTracking/readings'
import { formatHz } from '../../response/format'
import type { ReportElementId } from '../elements'
import type { ReportSubject } from '../types'
import { descriptionSections, genericSettingsSection, inputRangeRow, runWarningSections } from './generic'

/**
 * The potentiometer-tracking chapter. The chart is a PNG the orchestrator renders; the figures come
 * from potTracking/readings.ts -- the helper the chart's chips and the Measurements tab read -- so
 * the paper and the screen quote the same numbers and judge them against the same tolerance.
 */

const REFERENCE_MODE_LABELS: Record<string, string> = {
  AtStart: 'Measured at the start of the run',
  Stored: 'Stored with the measurement',
  None: 'None — levels against the generator',
}

const LEVEL_UNIT_SUFFIX: Record<string, string> = { Dbv: 'dBV', Volt: 'V', MilliVolt: 'mV' }

/** A plain figure with a real minus sign, as every other figure in this chapter has. */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const text = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
  return text.replace('-', '−')
}

/** A signed decibel figure with a real minus sign, two decimals. */
function signedDb(value: number, unit: string): string {
  const fixed = Math.abs(value).toFixed(2)
  return `${value < 0 && fixed !== '0.00' ? '−' : ''}${fixed} ${unit}`
}

/** The Settings section's rows for a tracking run, labelled the way the config panel labels them. */
export function potTrackingSettingsRows(paramsJson: string): ReportRow[] {
  let params: Partial<PotTrackingParameters>
  try {
    params = JSON.parse(paramsJson) as Partial<PotTrackingParameters>
  } catch {
    return []
  }
  if (!params || typeof params !== 'object') return []

  const rows: ReportRow[] = []
  // The tone that played is the snapped one where the run recorded it.
  const toneHz = typeof params.effectiveFrequencyHz === 'number' ? params.effectiveFrequencyHz : params.frequencyHz
  if (typeof toneHz === 'number') rows.push({ label: 'Tone', value: `${formatHz(toneHz)} on both outputs` })
  if (typeof params.levelValue === 'number' && typeof params.levelUnit === 'string') {
    rows.push({ label: 'Level', value: `${formatNumber(params.levelValue)} ${LEVEL_UNIT_SUFFIX[params.levelUnit] ?? params.levelUnit}` })
  }
  if (typeof params.fftSize === 'number' && typeof params.sampleRateHz === 'number' && params.sampleRateHz > 0) {
    const seconds = params.fftSize / params.sampleRateHz
    rows.push({
      label: 'Record',
      value: `${params.fftSize}-point Hann at ${(params.sampleRateHz / 1000).toFixed(1)} kHz (${(1 / seconds).toFixed(1)} readings a second)`,
    })
  }
  if (typeof params.referenceMode === 'string') {
    rows.push({ label: 'Reference', value: REFERENCE_MODE_LABELS[params.referenceMode] ?? params.referenceMode })
  }
  if (typeof params.referenceLeftDbv === 'number' && typeof params.referenceRightDbv === 'number') {
    rows.push({
      label: 'Reference levels',
      value: `L ${signedDb(params.referenceLeftDbv, 'dBV')} · R ${signedDb(params.referenceRightDbv, 'dBV')}`,
    })
  }
  if (typeof params.floorMarginDb === 'number') rows.push({ label: 'Floor margin', value: `${formatNumber(params.floorMarginDb)} dB` })
  if (typeof params.binWidthDb === 'number') rows.push({ label: 'Bin width', value: `${formatNumber(params.binWidthDb)} dB` })
  const range = inputRangeRow(params.inputRangeDbv)
  if (range) rows.push({ ...range, label: 'Input range (held)' })
  if (typeof params.generatorAmpDbv === 'number') rows.push({ label: 'Generator level', value: signedDb(params.generatorAmpDbv, 'dBV') })
  if (typeof params.discardedRecords === 'number' && params.discardedRecords > 0) {
    rows.push({ label: 'Records discarded', value: `${params.discardedRecords} (a stream break or a range step inside the record)` })
  }
  return rows
}

/** The tolerance a chapter judges against: the subject's display -- the type's, as the screen has it. */
export function potTrackingToleranceOf(subject: ReportSubject): PotTolerance | null {
  return subject.data.kind === 'potTracking'
    ? { toleranceDb: subject.data.display.toleranceDb, downToDb: subject.data.display.toleranceDownToDb }
    : null
}

/** The Measurements tab as three blocks: the verdict and its figures, the error at round attenuations, and the counts. */
export function potTrackingMeasurementSections(subject: ReportSubject): ReportSection[] {
  const data = subject.data
  if (data.kind !== 'potTracking' || data.bins.length === 0) return [{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }]

  const tolerance = potTrackingToleranceOf(subject)!
  const readings = potTrackingReadings(data.bins, tolerance, data.binWidthDb)
  const verdict = potVerdictLabel(readings.verdict, tolerance)

  const rows: ReportRow[] = [
    { label: 'Tolerance', value: `±${formatNumber(tolerance.toleranceDb)} dB down to ${formatPotAttenuationDb(tolerance.downToDb)}` },
    // Paper has no tooltip, so the verdict carries its sentence with it.
    { label: 'Verdict', value: `${verdict.word} — ${verdict.title}` },
    {
      label: 'Largest error in range',
      value: readings.maxError
        ? `${formatPotErrorDb(readings.maxError.errorDb)} at ${formatPotAttenuationDb(readings.maxError.attenuationDb)}`
        : '—',
    },
  ]
  if (
    readings.maxErrorAnywhere &&
    readings.maxError &&
    readings.maxErrorAnywhere.attenuationDb !== readings.maxError.attenuationDb
  ) {
    rows.push({
      label: 'Largest error anywhere',
      value: `${formatPotErrorDb(readings.maxErrorAnywhere.errorDb)} at ${formatPotAttenuationDb(readings.maxErrorAnywhere.attenuationDb)}`,
    })
  }
  rows.push({ label: 'Followed down to', value: formatPotAttenuationDb(readings.followedDownToDb) })
  if (readings.outside.length > 0) {
    const first = readings.outside[0]
    const last = readings.outside[readings.outside.length - 1]
    rows.push({
      label: 'Outside the tolerance',
      value:
        readings.outside.length === 1
          ? `1 bin, at ${formatPotAttenuationDb(first)}`
          : `${readings.outside.length} bins, from ${formatPotAttenuationDb(first)} to ${formatPotAttenuationDb(last)}`,
    })
  }

  return [
    { kind: 'keyValues', title: 'Measurements', rows },
    {
      kind: 'table',
      title: 'Error at attenuation',
      headers: ['Attenuation', 'Read at', 'Error (L − R)'],
      cells: readings.at.map((a) => [
        formatPotAttenuationDb(a.atDb),
        a.attenuationDb === null ? 'not reached' : formatPotAttenuationDb(a.attenuationDb),
        formatPotErrorDb(a.errorDb),
      ]),
    },
    {
      kind: 'paragraph',
      text:
        `${data.validCount} of ${data.pointCount} readings were above the floor margin and are on the curve, in ${data.bins.length} bins of `
        + `${formatNumber(data.binWidthDb)} dB. The error is left minus right, so a positive figure is the left channel louder; `
        + 'each bin is judged on its mean, the band round it being how far the strokes disagreed.',
    },
  ]
}

/** Every section of a tracking chapter except the chart, in report order, for the chosen elements. */
export function potTrackingSections(subject: ReportSubject, elements: readonly ReportElementId[]): ReportSection[] {
  const sections: ReportSection[] = []

  if (elements.includes('description')) sections.push(...descriptionSections(subject))

  if (elements.includes('settings')) {
    const rows = potTrackingSettingsRows(subject.paramsJson)
    sections.push(rows.length > 0 ? { kind: 'keyValues', title: 'Settings', rows } : genericSettingsSection(subject.paramsJson))
  }

  if (elements.includes('settings') || elements.includes('measurements')) sections.push(...runWarningSections(subject))

  if (elements.includes('measurements')) sections.push(...potTrackingMeasurementSections(subject))

  return sections
}
