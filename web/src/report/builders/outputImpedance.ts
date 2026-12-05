import type { OutputImpedanceParameters, ReportRow, ReportSection, SweepLevelMode, SweepLevelUnit } from '../../api/client'
import type { ImpedanceTrace } from '../../composables/useImpedance'
import { formatInductance, formatOhms } from '../../impedance/equivalent'
import {
  formatMedianDampingFactor,
  formatZoutDampingFactor,
  formatZoutOhms,
  NO_RESOLUTION_MARKS,
  zoutReadings,
  type ZoutReading,
  type ZoutResolution,
} from '../../outputImpedance/readings'
import { formatHz } from '../../response/format'
import type { ReportElementId } from '../elements'
import type { ReportSubject } from '../types'
import { descriptionSections, genericSettingsSection, runWarningSections, steppedResolutionRow } from './generic'

/**
 * The output-impedance chapter. The chart is a PNG the orchestrator renders (the impedance chart
 * with its damping-factor axis); the settings rows are labelled the way the config panel labels
 * them, and the readings come from outputImpedance/readings.ts — the helper the readout panel
 * reads — so the paper and the screen quote the same numbers.
 */

const LEVEL_MODE_LABELS: Record<SweepLevelMode, string> = {
  GeneratorVoltage: 'Input voltage (generator)',
  OutputVoltage: 'DUT output voltage (first pass)',
  OutputPower: 'DUT output power (first pass)',
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
}

function formatLevel(value: number, unit: SweepLevelUnit): string {
  switch (unit) {
    case 'Dbv':
      return `${formatNumber(value)} dBV`
    case 'Volt':
      return `${formatNumber(value)} V`
    case 'MilliVolt':
      return `${formatNumber(value)} mV`
    case 'Watt':
      return `${formatNumber(value)} W`
    case 'MilliWatt':
      return `${formatNumber(value)} mW`
  }
}

/** The Settings section's rows for an output-impedance run. */
export function outputImpedanceSettingsRows(paramsJson: string): ReportRow[] {
  let params: Partial<OutputImpedanceParameters>
  try {
    params = JSON.parse(paramsJson) as Partial<OutputImpedanceParameters>
  } catch {
    return []
  }
  if (!params || typeof params !== 'object') return []

  const rows: ReportRow[] = []
  if (typeof params.startFreqHz === 'number' && typeof params.endFreqHz === 'number') {
    rows.push({ label: 'Sweep', value: `${formatHz(params.startFreqHz)} – ${formatHz(params.endFreqHz)}` })
  }
  if (typeof params.stepsPerOctave === 'number') rows.push({ label: 'Steps per octave', value: String(params.stepsPerOctave) })
  if (typeof params.rightChannelIsReference === 'boolean') {
    rows.push({
      label: 'Method',
      value: params.rightChannelIsReference
        ? 'Complex — right channel is the reference, Zout with phase'
        : 'Magnitude only — level ratio, Zout assumed in phase with the load',
    })
  }
  if (params.levelMode !== undefined && params.levelValue !== undefined && params.levelUnit !== undefined) {
    let value = `${formatLevel(params.levelValue, params.levelUnit)} — ${LEVEL_MODE_LABELS[params.levelMode]}`
    if (params.levelMode === 'OutputPower' && typeof params.loadOhms === 'number') value += ` into ${formatNumber(params.loadOhms)} Ω`
    rows.push({ label: 'Level', value })
  }
  if (typeof params.loadOhms === 'number') {
    const second = params.secondLoadOhms === null ? 'open' : typeof params.secondLoadOhms === 'number' ? `${formatNumber(params.secondLoadOhms)} Ω` : '?'
    rows.push({ label: 'Loads', value: `${formatNumber(params.loadOhms)} Ω, then ${second}` })
  }
  if (typeof params.nominalOhms === 'number') rows.push({ label: 'Damping factor against', value: `${formatNumber(params.nominalOhms)} Ω` })
  const resolution = steppedResolutionRow(params)
  if (resolution) rows.push(resolution)
  if (typeof params.averageCount === 'number') rows.push({ label: 'Averages', value: String(params.averageCount) })
  if (typeof params.generatorAmpDbv === 'number') rows.push({ label: 'Generator level', value: `${params.generatorAmpDbv.toFixed(2)} dBV` })
  if (typeof params.inputRangeDbv === 'number') rows.push({ label: 'Input range (both passes)', value: `${params.inputRangeDbv.toFixed(0)} dBV` })
  if (typeof params.captureDelayMs === 'number' && params.captureDelayMs > 0) {
    rows.push({ label: 'Capture delay', value: `${formatNumber(params.captureDelayMs)} ms` })
  }
  return rows
}

/** The Measurements panel as sections: Zout and DF at the three quoted frequencies, the worst point and the median, then the coil when a phase was measured. */
export function outputImpedanceMeasurementSections(
  trace: ImpedanceTrace | null,
  nominalOhms: number,
  referenced: boolean,
  resolution: ZoutResolution = NO_RESOLUTION_MARKS,
): ReportSection[] {
  const readings = trace ? zoutReadings(trace, nominalOhms, referenced, resolution) : null
  if (!readings) return [{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }]

  const ohms = (r: ZoutReading) => formatZoutOhms(r.ohms, r.belowResolution, readings.resolutionOhms)
  const df = (r: ZoutReading) => formatZoutDampingFactor(r.dampingFactor, r.belowResolution, nominalOhms, readings.resolutionOhms)

  const sections: ReportSection[] = [
    {
      kind: 'table',
      title: 'Measurements',
      headers: ['', 'Zout', `Damping factor (${formatNumber(nominalOhms)} Ω)`],
      cells: [
        [formatHz(readings.low.freqHz), ohms(readings.low), df(readings.low)],
        [formatHz(readings.at1k.freqHz), ohms(readings.at1k), df(readings.at1k)],
        [formatHz(readings.high.freqHz), ohms(readings.high), df(readings.high)],
        [`Worst, at ${formatHz(readings.worst.freqHz)}`, ohms(readings.worst), df(readings.worst)],
        ['Median', formatZoutOhms(readings.medianOhms, readings.medianBelowResolution, readings.resolutionOhms), formatMedianDampingFactor(readings, nominalOhms)],
      ],
    },
  ]

  // Paper has no tooltip, so what the marks mean is said once, under the table that carries them.
  if (resolution.unresolvedHz.length > 0 && readings.resolutionOhms !== null) {
    sections.push({
      kind: 'paragraph',
      text:
        'A figure marked < (and its damping factor >) is a point whose two passes differed by less than 0.005 dB, ' +
        'the finest difference this measurement resolves: the output impedance there is below the figure shown, not equal to it.',
    })
  }

  if (readings.topEquivalent) {
    sections.push({
      kind: 'keyValues',
      rows: [
        {
          label: `Series equivalent at ${formatHz(readings.high.freqHz)}`,
          value: `R ${formatOhms(readings.topEquivalent.resistanceOhms)} · L ${formatInductance(readings.topEquivalent.inductanceH)}`,
        },
      ],
    })
  }

  return sections
}

/** Every section of an output-impedance chapter except the chart, in report order, for the chosen elements. */
export function outputImpedanceSections(subject: ReportSubject, elements: readonly ReportElementId[]): ReportSection[] {
  const sections: ReportSection[] = []

  if (elements.includes('description')) sections.push(...descriptionSections(subject))

  if (elements.includes('settings')) {
    const rows = outputImpedanceSettingsRows(subject.paramsJson)
    sections.push(rows.length > 0 ? { kind: 'keyValues', title: 'Settings', rows } : genericSettingsSection(subject.paramsJson))
  }

  // Beside the readings it qualifies, and printed whichever of the two is chosen.
  if (elements.includes('settings') || elements.includes('measurements')) sections.push(...runWarningSections(subject))

  if (elements.includes('measurements')) {
    const data = subject.data
    sections.push(
      ...(data.kind === 'outputImpedance'
        ? outputImpedanceMeasurementSections(data.trace, data.nominalOhms, data.rightChannelIsReference, data.resolution)
        : outputImpedanceMeasurementSections(null, 8, false)),
    )
  }

  return sections
}
