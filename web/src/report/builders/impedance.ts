import {
  RESPONSE_RESOLUTIONS,
  RESPONSE_SMOOTHING,
  type ImpedanceCalibrationJson,
  type ImpedanceParameters,
  type ImpedanceStimulusName,
  type ReportChapter,
  type ReportRow,
  type ReportSection,
  type SweepLevelUnit,
} from '../../api/client'
import type { ImpedanceTrace } from '../../composables/useImpedance'
import {
  AIR_DENSITY_KG_M3,
  SPEED_OF_SOUND_M_S,
  addedMassCandidates,
  addedMassParameters,
  formatAddedMass,
  isRefusal,
  pickAddedMassPair,
} from '../../impedance/addedMass'
import type { DutType } from '../../impedance/component'
import { formatInductance, formatOhms } from '../../impedance/equivalent'
import { sweepLimit, type SweepLimit } from '../../impedance/readingsTable'
import { componentReading, equivalentAt, equivalentRows, impedanceReadings } from '../../impedance/readings'
import { formatHz } from '../../response/format'
import type { ReportElementId } from '../elements'
import type { ReadingsSubject } from '../../impedance/readingsTable'
import { subjectLabel, type ReportSubject } from '../types'
import { descriptionSections, genericSettingsSection, runWarningSections } from './generic'

/**
 * The impedance chapter. The chart is a PNG the orchestrator renders (the Bode and/or Nyquist
 * views); the settings rows are labelled the way the config panel labels them, and the three
 * readings blocks — Measurements, the component fit for the DUT the type names, and the equivalent
 * circuit at the frequency the readout is set to — come from impedance/readings.ts, which the
 * readout panel and the comparison table under the chart read too, so nothing on paper can quote a
 * different number from what was on screen. Each block is its own report element.
 */

const STIMULUS_LABELS: Record<ImpedanceStimulusName, string> = {
  Chirp: 'Chirp sweep',
  SteppedSine: 'Stepped sine',
  PinkNoise: 'Pink noise',
}

const CABLE_MODE_LABELS: Record<string, string> = {
  None: 'Nothing subtracted',
  Measured: 'Measured short subtracted',
  Fixed: 'Fixed value subtracted',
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

/** A stored standard counts when it has points — the same test the start request applies before sending it. */
function hasStandard(cal: ImpedanceCalibrationJson | null | undefined): boolean {
  return !!cal && Array.isArray(cal.freqHz) && cal.freqHz.length > 0
}

/**
 * The Settings rows of an impedance curve that was *imported* from a simulator's `.ac` run, or null
 * when the result is a measurement.
 *
 * <p>Tried before everything below, because almost none of it applies: there was no fixture, so the
 * reference resistor is 0 and there are no standards; there was no stimulus and no drive level. The
 * bench rows would print a run that never happened — the same reason the response chapter has an
 * arm of its own.</p>
 */
function acImpedanceSettingsRows(params: Record<string, unknown>): ReportRow[] | null {
  const simulation = params['acSimulation'] as Record<string, unknown> | null | undefined
  const source = simulation?.['source'] as Record<string, unknown> | null | undefined
  if (!simulation || !source) return null

  const str = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)
  const num = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null

  const rows: ReportRow[] = [{ label: 'Source', value: 'Simulated (.ac sweep)' }]
  const path = str(source['path'])
  if (path) rows.push({ label: 'File', value: path })

  const startHz = num(source['startFreqHz'])
  const endHz = num(source['endFreqHz'])
  if (startHz !== null && endHz !== null) {
    rows.push({ label: 'Sweep', value: `${formatHz(startHz)} – ${formatHz(endHz)}` })
  }

  const points = num(source['pointCount'])
  const perDecade = num(source['pointsPerDecade'])
  if (points !== null) {
    rows.push({
      label: 'Points',
      value:
        perDecade !== null && perDecade > 0
          ? `${points.toLocaleString()} (${perDecade.toFixed(0)} per decade)`
          : points.toLocaleString(),
    })
  }

  const voltage = str(source['outputTrace'])
  const current = str(source['referenceTrace'])
  if (voltage && current) rows.push({ label: 'Impedance', value: `${voltage} / ${current}` })

  const label = str(source['sweepLabel'])
  const index = num(source['sweepIndex'])
  const count = num(source['sweepCount'])
  if (count !== null && count > 1) {
    rows.push({
      label: 'Step',
      value: label ?? `${(index ?? 0) + 1} of ${count}`,
    })
  }

  return rows
}

/** The Settings section's rows for an impedance run, in the config panel's order: fixture, calibration, measurement, advanced. */
export function impedanceSettingsRows(paramsJson: string): ReportRow[] {
  let params: Partial<ImpedanceParameters>
  try {
    params = JSON.parse(paramsJson) as Partial<ImpedanceParameters>
  } catch {
    return []
  }
  if (!params || typeof params !== 'object') return []

  const simulated = acImpedanceSettingsRows(params as unknown as Record<string, unknown>)
  if (simulated) return simulated

  const rows: ReportRow[] = []
  const stimulus = params.stimulus
  const calibrationStimulus = params.calibrationStimulus ?? stimulus
  const broadband = (s: ImpedanceStimulusName | null | undefined) => s === 'Chirp' || s === 'PinkNoise'

  if (typeof params.referenceOhms === 'number') {
    // A type on the global fixture runs with the fixture's resistor, not its own field; a stored
    // result records the one actually used and carries no flag, so only the live chapter says so.
    const global = params.useGlobalFixture === true ? ' (global fixture — the Measurements block has the resistor used)' : ''
    rows.push({ label: 'Reference resistor', value: `${formatOhms(params.referenceOhms)}${global}` })
  }
  if (typeof params.rightChannelIsReference === 'boolean') {
    rows.push({ label: 'Reference channel', value: params.rightChannelIsReference ? 'Right (generator side)' : 'Left (generator side)' })
  }
  if (stimulus) rows.push({ label: 'Stimulus', value: STIMULUS_LABELS[stimulus] ?? stimulus })
  if (typeof params.levelValue === 'number' && params.levelUnit) rows.push({ label: 'Drive level', value: formatLevel(params.levelValue, params.levelUnit) })

  // The broadband settings: the measurement's when it is a chirp or noise, else the calibration's.
  if (broadband(stimulus) || broadband(calibrationStimulus)) {
    const suffix = broadband(stimulus) ? '' : ' (calibration)'
    if (typeof params.frequencySpanHz === 'number') rows.push({ label: `Frequency span${suffix}`, value: formatHz(params.frequencySpanHz) })
    if (typeof params.resolutionMultiplier === 'number') {
      const option = RESPONSE_RESOLUTIONS.find((r) => r.multiplier === params.resolutionMultiplier)
      rows.push({ label: `Resolution${suffix}`, value: option ? `${option.label} Hz` : `×${params.resolutionMultiplier}` })
    }
    if ((stimulus === 'Chirp' || calibrationStimulus === 'Chirp') && typeof params.chirpStartHz === 'number') {
      rows.push({ label: `Chirp start${stimulus === 'Chirp' ? '' : ' (calibration)'}`, value: formatHz(params.chirpStartHz) })
    }
  }
  if (broadband(stimulus) && typeof params.smoothingDenominator === 'number') {
    const option = RESPONSE_SMOOTHING.find((s) => s.denominator === params.smoothingDenominator)
    rows.push({
      label: 'Smoothing',
      value: option ? option.label : params.smoothingDenominator > 0 ? `1/${params.smoothingDenominator} octave` : 'None',
    })
  }
  if (stimulus === 'SteppedSine') {
    if (typeof params.startFreqHz === 'number' && typeof params.endFreqHz === 'number') {
      rows.push({ label: 'Sweep', value: `${formatHz(params.startFreqHz)} – ${formatHz(params.endFreqHz)}` })
    }
    if (typeof params.stepsPerOctave === 'number') rows.push({ label: 'Steps per octave', value: String(params.stepsPerOctave) })
    if (typeof params.adaptiveResolution === 'boolean') {
      rows.push({ label: 'Resolution', value: params.adaptiveResolution ? 'Adaptive per point' : 'Fixed' })
    }
  }
  if (typeof params.averageCount === 'number') rows.push({ label: 'Averages', value: String(params.averageCount) })

  // Calibration: the standards this run was corrected with, the stimulus and level they were taken at.
  const open = hasStandard(params.openCal)
  const short = hasStandard(params.shortCal)
  if (params.openCal !== undefined || params.shortCal !== undefined) {
    const standards = [open ? 'open' : null, short ? 'short' : null].filter(Boolean)
    let value = standards.length > 0 ? `${standards.join(' and ')} standard${standards.length > 1 ? 's' : ''}` : 'None'
    if (standards.length > 0 && calibrationStimulus && calibrationStimulus !== stimulus) value += `, by ${STIMULUS_LABELS[calibrationStimulus].toLowerCase()}`
    if (params.useGlobalFixture === true) value += ' (global fixture)'
    rows.push({ label: 'Calibration', value: value.charAt(0).toUpperCase() + value.slice(1) })
  }
  if (typeof params.calibrationLevelValue === 'number' && params.levelUnit && (open || short)) {
    rows.push({ label: 'Calibration drive level', value: formatLevel(params.calibrationLevelValue, params.levelUnit) })
  }
  if (params.cableMode) {
    let value = CABLE_MODE_LABELS[params.cableMode] ?? params.cableMode
    if (params.cableMode === 'Fixed' && typeof params.fixedCableOhms === 'number' && typeof params.fixedCableMillihenry === 'number') {
      value += `: ${formatOhms(params.fixedCableOhms)} + ${formatInductance(params.fixedCableMillihenry / 1000)}`
    }
    rows.push({ label: 'Leads', value })
  }
  if (typeof params.analyzerInputOhms === 'number') rows.push({ label: 'Analyzer input impedance', value: formatOhms(params.analyzerInputOhms) })
  if (stimulus === 'Chirp' && params.applySweepGate === true) rows.push({ label: 'Sweep gate', value: 'Harmonic packets gated' })
  if (typeof params.generatorAmpDbv === 'number') rows.push({ label: 'Generator level', value: `${params.generatorAmpDbv.toFixed(2)} dBV` })
  const captureDelayMs = (params as { captureDelayMs?: unknown }).captureDelayMs
  if (typeof captureDelayMs === 'number' && captureDelayMs > 0) rows.push({ label: 'Capture delay', value: `${formatNumber(captureDelayMs)} ms` })
  return rows
}

/**
 * The Measurements block: the peak, the minimum and the median |Z| — the readout panel's sweep
 * figures, and nothing else.
 *
 * <p>The drive current and the reference resistor were printed here too until 2026-12-06 and were
 * taken out with the panel's footer (Joost): the drive current is a rough figure, a sweep's current
 * varying with |Z| across the band, and the reference resistor is already in the settings table
 * with whether it came from the global calibration.</p>
 *
 * <p>The component fit and the equivalent circuit used to be part of this and are their own report
 * elements now, because an impedance chapter is read for different things depending on what was on
 * the fixture: a driver's Thiele-Small block is the point of one report and noise in the next. A
 * report choice saved before the split is read back as including the component fit — see
 * migrateStoredElements.</p>
 */
export function impedanceMeasurementSections(
  traces: ImpedanceTrace[],
  referenceOhms: number,
  generatorAmpDbv: number | null,
): ReportSection[] {
  const trace = traces.find((t) => t.kind === 'Impedance') ?? null
  const readings = trace ? impedanceReadings(trace, referenceOhms, generatorAmpDbv) : null
  if (!trace || !readings) return [{ kind: 'paragraph', title: 'Measurements', text: 'Nothing measured.' }]

  // Paper has no tooltip, so an extreme at the end of the sweep says so in its own row (HANDOVER.md §7).
  const edge = (limit: SweepLimit) => (limit ? ` (${limit} end of the sweep — still going there)` : '')
  return [
    {
      kind: 'keyValues',
      title: 'Measurements',
      rows: [
        { label: 'Peak |Z|', value: `${formatOhms(readings.peak.ohms)} at ${formatHz(readings.peak.freqHz)}${edge(sweepLimit(readings.peak.freqHz, trace))}` },
        { label: 'Minimum |Z|', value: `${formatOhms(readings.min.ohms)} at ${formatHz(readings.min.freqHz)}${edge(sweepLimit(readings.min.freqHz, trace))}` },
        { label: 'Median |Z| (curve)', value: formatOhms(readings.medianOhms) },
      ],
    },
  ]
}

/**
 * The component fit for the DUT the type names, and the notes that apply to it — nothing at all when
 * the Component dropdown says None, or when there is no curve to fit.
 *
 * <p>A fit the sweep cannot support prints its note and no table, which is `componentReading`'s own
 * rule: a ported box's Thiele-Small rows are each arithmetically correct and physically meaningless,
 * and paper has no tooltip to say so.</p>
 */
export function impedanceComponentSections(traces: ImpedanceTrace[], dutType: DutType): ReportSection[] {
  const trace = traces.find((t) => t.kind === 'Impedance') ?? null
  const component = trace ? componentReading(trace, dutType) : null
  if (!component) return []

  const sections: ReportSection[] = []
  if (component.rows.length > 0) {
    sections.push({ kind: 'keyValues', title: component.label, rows: component.rows.map((r) => ({ label: r.label, value: r.value })) })
  }
  if (component.notes.length > 0) {
    sections.push({ kind: 'paragraph', title: component.rows.length > 0 ? null : component.label, text: component.notes.join('\n') })
  }
  return sections
}

/**
 * The equivalent circuit at the frequency the readout panel is set to: |Z| and phase there, and the
 * series R + jX they make.
 *
 * <p>The title carries the frequency that was <i>asked</i> for while the block's first row carries
 * the measured column it landed on, exactly as on screen — on a decimated curve the two differ, and
 * a value quoted at a frequency it was not measured at is the kind of small lie a report should not
 * tell.</p>
 */
export function impedanceEquivalentSections(traces: ImpedanceTrace[], equivalentHz: number): ReportSection[] {
  const trace = traces.find((t) => t.kind === 'Impedance') ?? null
  const reading = trace ? equivalentAt(trace, equivalentHz) : null
  if (!reading) return []

  return [
    {
      kind: 'keyValues',
      title: `Equivalent circuit at ${formatHz(equivalentHz)}`,
      rows: equivalentRows(reading).map((r) => ({ label: r.label, value: r.value })),
    },
  ]
}

/**
 * The Readings panel's Added mass block — Mms, Cms, Vas and Bl from a free-air and a mass-loaded run —
 * for the runs in a report, and the id of the subject whose chapter it belongs in; null when there is
 * nothing to print.
 *
 * <p>It is the one impedance block that is about <i>two</i> runs, so it cannot come out of
 * impedanceSections, which sees one subject at a time. The caller hands it every subject of the
 * report and puts the sections in the chapter of the free-air run, the run Cms, Vas and Bl are taken
 * from; in a combined chapter there is only one chapter to put them in.</p>
 *
 * <p>The settings are the live subject's where there is one — the screen's mass, Sd and the pair it
 * was told to use — and otherwise the first stored subject's, which are the type's own. The pair is
 * then picked exactly as the panel picks it, from the curves that are <i>in the report</i>: a run on
 * the chart but not ticked in the report dialog cannot take part, and a named run that is missing
 * falls back to the default pick, highest fs as free air and lowest as loaded. Printed only when the
 * type says the DUT is a loudspeaker; with fewer than two usable runs it says why only when a mass was
 * entered, a report of one driver run being the ordinary case and nothing to apologise for.</p>
 */
export function impedanceAddedMassReport(
  subjects: readonly ReportSubject[],
): { sections: ReportSection[]; subjectId: string } | null {
  const impedance = subjects.filter((s) => s.data.kind === 'impedance')
  const settings = impedance.find((s) => s.resultId === null) ?? impedance[0]
  if (!settings || settings.data.kind !== 'impedance' || settings.data.dutType !== 'Loudspeaker') return null
  const inputs = settings.data.addedMass ?? { massG: null, sdCm2: null, freeId: null, loadedId: null }

  const runs: ReadingsSubject[] = []
  for (const s of impedance) {
    if (s.data.kind !== 'impedance') continue
    const trace = s.data.traces.find((t) => t.kind === 'Impedance' && t.freqHz.length > 0)
    if (!trace) continue
    runs.push({
      id: s.id,
      name: subjectLabel(s),
      trace,
      referenceOhms: s.data.referenceOhms,
      generatorAmpDbv: s.data.generatorAmpDbv,
      run: runs.length,
      live: s.resultId === null,
    })
  }

  const candidates = addedMassCandidates(runs)
  const pair = pickAddedMassPair(candidates, inputs.freeId, inputs.loadedId)
  if (!pair) {
    if (inputs.massG === null) return null
    const have = candidates.length === 1 ? 'only one run' : 'no run'
    return {
      subjectId: candidates[0]?.id ?? settings.id,
      sections: [
        {
          kind: 'paragraph',
          title: 'Added mass',
          text:
            `An added mass of ${formatNumber(inputs.massG)} g was entered, but ${have} in this report has a single ` +
            'clean resonance. Include both the free-air run and the mass-loaded run to print Mms, Cms, Vas and Bl.',
        },
      ],
    }
  }

  const result = addedMassParameters(pair.free.resonance, pair.loaded.resonance, inputs.massG, inputs.sdCm2)
  const rows: ReportRow[] = [
    { label: 'Free-air run', value: `${pair.free.name} · fs ${formatHz(pair.free.resonance.fsHz)}` },
    { label: 'Mass-loaded run', value: `${pair.loaded.name} · fs′ ${formatHz(pair.loaded.resonance.fsHz)}` },
    { label: 'Added mass', value: inputs.massG === null ? '—' : `${formatNumber(inputs.massG)} g` },
    { label: 'Sd', value: inputs.sdCm2 === null ? '—' : `${formatNumber(inputs.sdCm2)} cm²` },
  ]
  const notes: string[] = []
  if (isRefusal(result)) {
    notes.push(result.refusal)
  } else {
    const figures = formatAddedMass(result)
    rows.push(
      { label: 'fs drop', value: `${(result.drop * 100).toFixed(1)} % (1 % error in fs → ${result.sensitivity.toFixed(1)} % in Mms)` },
      { label: 'Mms', value: figures.mms },
      { label: 'Cms', value: figures.cms },
      { label: 'Vas', value: figures.vas },
      { label: 'Bl', value: figures.bl },
    )
    notes.push(...result.notes)
    if (result.vasM3 !== null) {
      notes.push(`Vas taken with ρ = ${AIR_DENSITY_KG_M3} kg/m³ and c = ${SPEED_OF_SOUND_M_S} m/s, dry air at 20 °C.`)
    }
  }

  const sections: ReportSection[] = [{ kind: 'keyValues', title: 'Added mass', rows }]
  if (notes.length > 0) sections.push({ kind: 'paragraph', title: null, text: notes.join('\n') })
  return { sections, subjectId: pair.free.id }
}

/**
 * Puts the Added mass block (impedanceAddedMassReport) at the end of the chapter it belongs to:
 * `chapters[i]` is `subjects[i]`'s. A chapter per run cannot compute it on its own, the block being
 * about two of them, so it is added once every chapter exists.
 */
export function appendAddedMass(chapters: readonly ReportChapter[], subjects: readonly ReportSubject[]): void {
  const block = impedanceAddedMassReport(subjects)
  if (!block) return
  const at = subjects.findIndex((s) => s.id === block.subjectId)
  chapters[at < 0 ? 0 : at]?.sections.push(...block.sections)
}

/** Every section of an impedance chapter except the chart, in report order, for the chosen elements. */
export function impedanceSections(subject: ReportSubject, elements: readonly ReportElementId[]): ReportSection[] {
  const sections: ReportSection[] = []

  if (elements.includes('description')) sections.push(...descriptionSections(subject))

  if (elements.includes('settings')) {
    const rows = impedanceSettingsRows(subject.paramsJson)
    sections.push(rows.length > 0 ? { kind: 'keyValues', title: 'Settings', rows } : genericSettingsSection(subject.paramsJson))
  }

  const data = subject.data
  const traces = data.kind === 'impedance' ? data.traces : []

  // Beside the readings it qualifies, and printed whichever of the two is chosen.
  if (elements.includes('settings') || elements.includes('measurements')) sections.push(...runWarningSections(subject))

  if (elements.includes('measurements')) {
    sections.push(
      ...(data.kind === 'impedance'
        ? impedanceMeasurementSections(traces, data.referenceOhms, data.generatorAmpDbv)
        : impedanceMeasurementSections([], 0, null)),
    )
  }

  if (elements.includes('component') && data.kind === 'impedance') {
    sections.push(...impedanceComponentSections(traces, data.dutType))
  }

  if (elements.includes('equivalent') && data.kind === 'impedance') {
    sections.push(...impedanceEquivalentSections(traces, data.equivalentHz))
  }

  return sections
}
