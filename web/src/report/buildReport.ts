import {
  api,
  type MeasurementDetail,
  type MeasurementType,
  type Project,
  type ReportChapter,
  type ReportDocument,
  type ReportRow,
  type ReportSection,
} from '../api/client'
import { createSpectrumDisplaySource, type StoredSpectrumDisplay } from '../composables/useChartDisplay'
import {
  LEGACY_SPECTRUM_FRAME,
  parseAnnotations,
  type ChartAnnotation,
} from '../measurements/chartAnnotations'
import { storedAnnotationFrame } from '../charts/annotationViews'
import { formatWithPreference } from '../composables/useDateTimeFormat'
import { splitVersion } from '../about/version'
import { useLoadOhms } from '../composables/useLoadOhms'
import { toImpedanceTraces, toResponseTraces, toSweepPoints } from '../composables/useMeasurements'
import { toImdSweepPoints } from '../imd/points'
import { DEFAULT_SELECTED_METRICS } from '../composables/useMetricSelection'
import { isDutType, type DutType } from '../impedance/component'
import { impedanceDisplayFromParams } from '../impedance/display'
import { crosstalkDisplayFromParams } from '../crosstalk/display'
import { crosstalkFlooredFromParams } from '../crosstalk/readings'
import { outputImpedanceDisplayFromParams } from '../outputImpedance/display'
import { potTrackingAnnotationsFromParams, potTrackingDisplayFromParams } from '../potTracking/display'
import { monitorAnnotationsFromParams, monitorDisplayFromParams } from '../monitor/display'
import { inputNoiseAnnotationsFromParams, inputNoiseDisplayFromParams } from '../inputNoise/display'
import { cmrrAnnotationsFromParams, cmrrDisplayFromParams } from '../cmrr/display'
import { wowFlutterAnnotationsFromParams, wowFlutterDisplayFromParams } from '../wowFlutter/display'
import { useMainsFrequency } from '../composables/useMainsFrequency'
import { zoutResolutionFromParams } from '../outputImpedance/readings'
import { defaultImpulseDisplay, impulseDisplayFromParams } from '../measurements/impulseDisplay'
import {
  FFT_SPECTRUM_KIND,
  isCrosstalkKind,
  isOutputImpedanceKind,
  isPotTrackingKind,
  isMonitorKind,
  isInputNoiseKind,
  isCmrrKind,
  isWowFlutterKind,
  isFrequencyResponseKind,
  isImpedanceKind,
  isImpulseResponseKind,
  isSweepKind,
  measurementKindLabel,
  isImdSweepKind,
} from '../measurements/kinds'
import { responseDisplayFromParams, responsePhaseKindFromParams, responseRightChannelIsReferenceFromParams } from '../response/display'
import { sweepDisplayFromParams } from '../sweep/display'
import { sweepMethodFromParams } from '../sweep/points'
import { chapterSections } from './builders'
import { appendAddedMass, impedanceAddedMassReport } from './builders/impedance'
import { reportAccent } from './palette'
import { blobToBase64 } from './download'
import type { ReportElementId } from './elements'
import { renderExtraCharts, renderView, viewIsCombinable, type RenderedChart } from './render'
import { storedCaptureSuspect, storedGeneratorTones, storedLoadOhms, storedIntermodulationFrames, storedMainsLineFrames, storedMetersFrames, storedNoiseFrames, storedRippleSettings, storedDynamicRangeFullScale, storedSpectrumFrames, storedMultitoneFrames, storedStimulus, storedToneFreqsHz } from './spectrumFrames'
import type { WeightingSpec } from '../streaming/protocol'
import { NO_WEIGHTING, weightingFromStored, weightingLabel } from '../weighting'
import { subjectLabel, type ReportPlan, type ReportSubject, type ReportSubjectData } from './types'
import { reportViewsForKind } from './views'
import { cleanLineStyleOverrides } from '../charts/lineStyles'

/**
 * Assembles report documents. A *plan* — the subjects (from the screen or from History), the chosen
 * elements, the chart views and whether the subjects share charts — becomes a title page and its
 * chapters; a project report is one chapter per stored result. The server lays the document out
 * (POST /api/reports/pdf) and knows nothing of measurements — see ReportsEndpoints.cs for why the
 * split is this way round.
 */

/** Kept as this module's name for it; the table it reads lives in `measurements/kinds.ts`. */
export function kindLabel(kind: string): string {
  return measurementKindLabel(kind)
}

/** When a stored result was measured, in the configured format; null for anything not saved. */
function formatTimestamp(subject: ReportSubject): string | null {
  if (!subject.timestampUtc) return null
  // Configuration ▸ General ▸ Date and time format — the same choice the Screenshot's date line follows.
  const date = new Date(subject.timestampUtc)
  return Number.isNaN(date.getTime()) ? subject.timestampUtc : formatWithPreference(date)
}

/** The chapter's own heading: what this chapter is *of*, under the measurement's name. */
function chapterTitle(subject: ReportSubject): string {
  if (subject.resultName) return subject.resultName
  return subject.data.kind === 'none' ? 'Settings and notes' : 'Current measurement'
}

export function formatRangeDbv(dbv: number | null | undefined): string | null {
  return typeof dbv === 'number' ? `${dbv} dBV` : null
}

/** The IMD convention a stored FFT result was measured under, from its own params_json (`imdMethod`/`imdMaxOrder`); SMPTE/5 when it says nothing, which only matters for a row that has IMD figures at all. */
function storedImdAnalysis(paramsJson: string | null | undefined): { method: 'Smpte' | 'Ccif'; maxOrder: number } {
  try {
    const parsed = paramsJson ? (JSON.parse(paramsJson) as { imdMethod?: unknown; imdMaxOrder?: unknown }) : null
    return {
      method: parsed?.imdMethod === 'Ccif' ? 'Ccif' : 'Smpte',
      maxOrder: typeof parsed?.imdMaxOrder === 'number' ? parsed.imdMaxOrder : 5,
    }
  } catch {
    return { method: 'Smpte', maxOrder: 5 }
  }
}

/** The weighting and the measurement band a stored FFT result was measured under, from its params_json; unweighted and 20 Hz-20 kHz when it says nothing. */
function storedNoiseContext(paramsJson: string | null | undefined): StoredNoiseContext {
  try {
    const parsed = paramsJson
      ? (JSON.parse(paramsJson) as {
          weighting?: unknown
          weightingUser1?: unknown
          weightingUser2?: unknown
          measurementLoFreqHz?: unknown
          measurementHiFreqHz?: unknown
          mainsExcluded?: unknown
          mainsFrequencyHz?: unknown
        })
      : null
    return {
      weighting: weightingFromStored(
        typeof parsed?.weighting === 'string' ? parsed.weighting : null,
        typeof parsed?.weightingUser1 === 'boolean' ? parsed.weightingUser1 : null,
        typeof parsed?.weightingUser2 === 'boolean' ? parsed.weightingUser2 : null,
      ),
      band: {
        loHz: typeof parsed?.measurementLoFreqHz === 'number' ? parsed.measurementLoFreqHz : 20,
        hiHz: typeof parsed?.measurementHiFreqHz === 'number' ? parsed.measurementHiFreqHz : 20000,
      },
      // So a report of a stored result carries the `hum excl.` qualifier on the rows it applies to.
      // Without this a hum-excluded figure would be printed on paper as if it were the standard one.
      mainsExcluded: parsed?.mainsExcluded === true,
      mainsFrequencyHz: typeof parsed?.mainsFrequencyHz === 'number' ? parsed.mainsFrequencyHz : 0,
    }
  } catch {
    return { weighting: NO_WEIGHTING, band: { loHz: 20, hiHz: 20000 }, mainsExcluded: false, mainsFrequencyHz: 0 }
  }
}

interface StoredNoiseContext {
  weighting: WeightingSpec
  band: { loHz: number; hiHz: number }
  mainsExcluded: boolean
  mainsFrequencyHz: number
}

/** The user tables' names a stored result records (`weightingUser1Name`/`weightingUser2Name`), for the annunciator. */
function storedUserTableNames(paramsJson: string | null | undefined): { user1: string | null; user2: string | null } {
  try {
    const parsed = paramsJson ? (JSON.parse(paramsJson) as { weightingUser1Name?: unknown; weightingUser2Name?: unknown }) : null
    return {
      user1: typeof parsed?.weightingUser1Name === 'string' ? parsed.weightingUser1Name : null,
      user2: typeof parsed?.weightingUser2Name === 'string' ? parsed.weightingUser2Name : null,
    }
  } catch {
    return { user1: null, user2: null }
  }
}

function parseStoredDisplay(paramsJson: string | null | undefined): StoredSpectrumDisplay | null {
  if (!paramsJson) return null
  try {
    const parsed = JSON.parse(paramsJson) as StoredSpectrumDisplay
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * A stored result's curves and the display state to draw them with. The display is the owning
 * measurement type's, because a result's own `params_json` records the run and not the screen (see
 * responseDisplayFromParams); a type that no longer exists leaves each kind's defaults.
 *
 * <p><b>Its annotations are the one exception</b>, and that exception is the point of them: they are
 * notes about <i>this capture</i> — "this hum is the transformer", "the corner is here" — not a
 * preference about how the screen is arranged. A result saved last month must print the notes it was
 * saved with however the measurement's chart is set up today, which is the opposite of the rule for
 * everything else in this function. The copy is made by MeasurementSaveService.SaveAsync and
 * re-edited through PUT /api/measurements/{id} (the Edit measurement dialog's list).</p>
 */
/**
 * A display carrying the result's <b>own</b> annotations, and nothing else's.
 *
 * <p>No fallback to the measurement type's, on any kind. Every kind's save copies the list onto the
 * result it writes, so a result saved by this build has its own set — including an empty one, which
 * means a measurement that had no notes when it was saved and not a result waiting to inherit some.
 * A result saved <i>before</i> that was true has no list at all and prints none, which is the
 * honest answer: back-filling would give every old result today's notes, which is the one thing a
 * frozen copy exists to prevent. The measurement's own are still a click away on screen.</p>
 *
 * <p>This is the same reading the FFT arm below has always used; it was the odd one out only because
 * its save was the only one that copied.</p>
 */
function withResultAnnotations<T extends { annotations: ChartAnnotation[] }>(
  display: T,
  detail: MeasurementDetail,
): T {
  return {
    ...display,
    annotations: parseAnnotations(
      parseStoredDisplay(detail.paramsJson)?.chartAnnotations,
      storedAnnotationFrame(detail.kind),
    ),
  }
}

async function loadStoredData(detail: MeasurementDetail, type: MeasurementType | null): Promise<ReportSubjectData> {
  const displayParams = type?.paramsJson

  if (isFrequencyResponseKind(detail.kind)) {
    return {
      kind: 'response',
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      traces: toResponseTraces((await api.getStoredResponse(detail.resultId)).traces),
      display: withResultAnnotations(responseDisplayFromParams(displayParams), detail),
      phaseKind: responsePhaseKindFromParams(detail.kind, detail.paramsJson),
      rightChannelIsReference: responseRightChannelIsReferenceFromParams(detail.paramsJson),
      latencySamples: null,
    }
  }

  if (detail.kind === FFT_SPECTRUM_KIND) {
    const stored = parseStoredDisplay(displayParams)
    const selected = (stored as { selectedMetrics?: unknown } | null)?.selectedMetrics
    const noiseContext = storedNoiseContext(detail.paramsJson)
    const tableNames = storedUserTableNames(detail.paramsJson)
    return {
      kind: 'spectrum',
      spectrum: storedSpectrumFrames(detail),
      meters: storedMetersFrames(detail),
      intermodulation: storedIntermodulationFrames(detail, storedImdAnalysis(detail.paramsJson)),
      multitone: storedMultitoneFrames(detail),
      noise: storedNoiseFrames(detail, noiseContext.weighting, noiseContext.band, noiseContext),
      weightingLabel: weightingLabel(noiseContext.weighting, tableNames.user1, tableNames.user2),
      display: createSpectrumDisplaySource(
        stored,
        detail.channelsData.map((c) => c.channel),
        parseAnnotations(parseStoredDisplay(detail.paramsJson)?.chartAnnotations, LEGACY_SPECTRUM_FRAME),
      ),
      // The measurement's, not the result's: a line style is set on the measurement and applies to
      // every result drawn on it, a report printed later included.
      lineStyleOverrides: cleanLineStyleOverrides((stored as { chartLineStyles?: unknown } | null)?.chartLineStyles),
      selectedMetrics:
        Array.isArray(selected) && selected.length > 0
          ? selected.filter((l): l is string => typeof l === 'string')
          : [...DEFAULT_SELECTED_METRICS],
      generatorTones: storedGeneratorTones(detail.genJson),
      stimulus: storedStimulus(detail.genJson),
      // The load the result was saved with, which its power figures were divided by; one saved
      // before the load was kept falls back to today's, as it always did.
      loadOhms: storedLoadOhms(detail.paramsJson) ?? useLoadOhms().loadOhms.value,
      suspect: storedCaptureSuspect(detail),
      ripple: {
        lines: storedMainsLineFrames(detail),
        // The result's own where it states them, else its measurement's: a result is saved with no
        // display fields, so the measurement that owns it says how the bench was cabled.
        ...storedRippleSettings(detail.paramsJson, displayParams),
        toneFreqsHz: storedToneFreqsHz(detail.genJson),
      },
      dynamicRangeFullScaleDbv: storedDynamicRangeFullScale(detail.paramsJson, displayParams),
      scope: {},
      status: null,
      spectrogram: null,
    }
  }

  if (isSweepKind(detail.kind)) {
    const imd = isImdSweepKind(detail.kind)
    const stored = (await api.getStoredSweep(detail.resultId)).points
    return {
      kind: 'sweep',
      points: imd ? toImdSweepPoints(stored) : toSweepPoints(stored),
      method: sweepMethodFromParams(detail.paramsJson),
      family: imd ? 'imd' : 'thd',
      display: withResultAnnotations(sweepDisplayFromParams(displayParams), detail),
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
    }
  }

  if (isImpulseResponseKind(detail.kind)) {
    const [trace, stored, response] = await Promise.all([
      api.getStoredImpulseTrace(detail.resultId),
      api.getStoredImpulse(detail.resultId),
      api.getStoredResponse(detail.resultId),
    ])
    const run = impulseRunFromParams(detail.paramsJson)
    // The reference and the removed delay are the stored impulse's own; the rest is the as-run params.
    const storedImpulse = stored.impulses[0] ?? null
    // The two analyses of the stored impulse, for the Measurements block. A failure leaves them out
    // rather than failing the report: they are figures beside the measurement, not the measurement.
    const [step, energy] = await Promise.all([
      api.getStoredImpulseStep(detail.resultId).catch(() => null),
      api.getStoredImpulseEnergyDecay(detail.resultId).catch(() => null),
    ])
    return {
      kind: 'impulse',
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      impulse: trace.impulse,
      traces: toResponseTraces(response.traces),
      harmonics: stored.harmonics,
      step,
      energy,
      display: withResultAnnotations(
        impulseDisplayFromParams(displayParams, defaultImpulseDisplay()),
        detail,
      ),
      run: {
        referenceMode: storedImpulse?.referenceMode ?? run.referenceMode,
        referenceName: storedImpulse?.referenceName ?? null,
        latencySamples: storedImpulse?.latencySamples ?? null,
        // A stored result records what it was asked for, never how many records it actually took.
        averagesTaken: null,
        averageCount: run.averageCount,
        generatorAmpDbv: run.generatorAmpDbv,
      },
    }
  }

  if (isImpedanceKind(detail.kind)) {
    const run = impedanceRunFromParams(detail.paramsJson)
    return {
      kind: 'impedance',
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      traces: toImpedanceTraces((await api.getStoredResponse(detail.resultId)).traces),
      display: withResultAnnotations(impedanceDisplayFromParams(displayParams), detail),
      // The component and the equivalent circuit's frequency are screen settings, stored with the
      // display on the type — not with the run.
      dutType: impedanceDutTypeFromParams(displayParams),
      equivalentHz: impedanceEquivalentHzFromParams(displayParams),
      referenceOhms: run.referenceOhms,
      generatorAmpDbv: run.generatorAmpDbv,
      // The mass and Sd are the type's; which run was which is the screen's alone and not stored.
      addedMass: { ...impedanceAddedMassFromParams(displayParams), freeId: null, loadedId: null },
    }
  }

  if (isCrosstalkKind(detail.kind)) {
    return {
      kind: 'crosstalk',
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      traces: toResponseTraces((await api.getStoredResponse(detail.resultId)).traces),
      display: withResultAnnotations(crosstalkDisplayFromParams(displayParams), detail),
      // The run's own marks, from the result -- never the type's, which has none.
      floored: crosstalkFlooredFromParams(detail.paramsJson),
    }
  }

  if (isOutputImpedanceKind(detail.kind)) {
    // The nominal impedance and the method come from the result's own params_json — they describe
    // the run, not the screen — while the chart window is the type's, like every other kind's.
    const run = outputImpedanceRunFromParams(detail.paramsJson)
    return {
      kind: 'outputImpedance',
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      trace: toImpedanceTraces((await api.getStoredResponse(detail.resultId)).traces).find((t) => t.kind === 'Impedance') ?? null,
      display: withResultAnnotations(outputImpedanceDisplayFromParams(displayParams), detail),
      nominalOhms: run.nominalOhms,
      rightChannelIsReference: run.rightChannelIsReference,
      // The run's own marks, from the result -- never the type's, which has none.
      resolution: zoutResolutionFromParams(detail.paramsJson),
    }
  }

  if (isPotTrackingKind(detail.kind)) {
    // The records come back binned by the server with the result's own reference and bin width;
    // the tolerance and the windows are the type's, so a report judges a stored run against the
    // tolerance on screen -- as the chart and the Measurements tab do.
    const stored = await api.getStoredPotTracking(detail.resultId)
    return {
      kind: 'potTracking',
      bins: stored.bins,
      binWidthDb: stored.binWidthDb,
      deepestValidDb: stored.deepestValidDb,
      reference: stored.reference,
      pointCount: stored.pointCount,
      validCount: stored.validCount,
      invalidCount: stored.invalidCount,
      display: potTrackingDisplayFromParams(displayParams),
      // The result's own frozen copy, never the type's: see withResultAnnotations.
      annotations: potTrackingAnnotationsFromParams(detail.paramsJson),
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      stored,
    }
  }

  if (isMonitorKind(detail.kind)) {
    // The readings as taken; the figures and tolerances are the type's, so a report reads a stored
    // run against the tolerances on screen -- as the chart and the Measurements tab do.
    const stored = await api.getStoredMonitor(detail.resultId)
    return {
      kind: 'monitor',
      points: stored.points,
      toneOn: stored.stimulus === 'Tone',
      rangeSteps: monitorRunCount(detail.paramsJson, 'rangeSteps'),
      discardedReadings: monitorRunCount(detail.paramsJson, 'discardedReadings'),
      display: monitorDisplayFromParams(displayParams),
      annotations: monitorAnnotationsFromParams(detail.paramsJson),
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      stored,
    }
  }

  if (isInputNoiseKind(detail.kind)) {
    // The curves and readings as saved; the display is the type's, as on every other kind.
    const stored = await api.getStoredInputNoise(detail.resultId)
    return {
      kind: 'inputNoise',
      curves: stored.curves,
      bandLowHz: stored.bandLowHz,
      bandHighHz: stored.bandHighHz,
      nominalInputMv: stored.nominalInputMv,
      display: inputNoiseDisplayFromParams(displayParams),
      annotations: inputNoiseAnnotationsFromParams(detail.paramsJson),
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      stored,
    }
  }

  if (isCmrrKind(detail.kind)) {
    // The gains as saved; the display is the type's, and the mains frequency this bench's own.
    const stored = await api.getStoredCmrr(detail.resultId)
    return {
      kind: 'cmrr',
      curves: stored.curves,
      commonModeDriveDbv: stored.commonModeDriveDbv,
      outputBalanced: stored.outputBalanced,
      mainsHz: useMainsFrequency().mainsFrequencyHz.value,
      display: cmrrDisplayFromParams(displayParams),
      annotations: cmrrAnnotationsFromParams(detail.paramsJson),
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      stored,
    }
  }

  if (isWowFlutterKind(detail.kind)) {
    // The stored deviation, analysed again by the same code as the run; the display is the type's.
    const stored = await api.getStoredWowFlutter(detail.resultId)
    return {
      kind: 'wowFlutter',
      left: stored.left,
      right: stored.right,
      carrierHz: stored.carrierHz,
      display: wowFlutterDisplayFromParams(displayParams),
      annotations: wowFlutterAnnotationsFromParams(detail.paramsJson),
      lineStyleOverrides: storedLineStyleOverrides(displayParams),
      stored,
    }
  }

  return { kind: 'none' }
}

/** A count a stored monitor result's params_json carries, 0 where it does not. */
function monitorRunCount(paramsJson: string, key: 'rangeSteps' | 'discardedReadings'): number {
  try {
    const value = (JSON.parse(paramsJson) as Record<string, unknown>)[key]
    return typeof value === 'number' ? value : 0
  } catch {
    return 0
  }
}

/** The run facts an impulse chapter needs that its curves do not carry, read off a result's `params_json`. */
function impulseRunFromParams(paramsJson: string): { referenceMode: string; averageCount: number; generatorAmpDbv: number | null } {
  try {
    const params = JSON.parse(paramsJson) as { referenceMode?: unknown; averageCount?: unknown; generatorAmpDbv?: unknown }
    return {
      referenceMode: typeof params.referenceMode === 'string' ? params.referenceMode : 'None',
      averageCount: typeof params.averageCount === 'number' ? params.averageCount : 0,
      generatorAmpDbv: typeof params.generatorAmpDbv === 'number' ? params.generatorAmpDbv : null,
    }
  } catch {
    return { referenceMode: 'None', averageCount: 0, generatorAmpDbv: null }
  }
}

/** The two run facts an impedance chapter needs beside its curve, read off a result's `params_json`. */
function impedanceRunFromParams(paramsJson: string): { referenceOhms: number; generatorAmpDbv: number | null } {
  try {
    const params = JSON.parse(paramsJson) as { referenceOhms?: unknown; generatorAmpDbv?: unknown }
    return {
      referenceOhms: typeof params.referenceOhms === 'number' && params.referenceOhms > 0 ? params.referenceOhms : 0,
      generatorAmpDbv: typeof params.generatorAmpDbv === 'number' ? params.generatorAmpDbv : null,
    }
  } catch {
    return { referenceOhms: 0, generatorAmpDbv: null }
  }
}

/** What the type's Component dropdown says is on the fixture; None for a type that never chose, or none at all. */
function impedanceDutTypeFromParams(paramsJson: string | null | undefined): DutType {
  const stored = parseStoredDisplay(paramsJson) as { chartDutType?: unknown } | null
  return isDutType(stored?.chartDutType) ? stored.chartDutType : 'None'
}

/** The Added mass section's mass and Sd as the type stores them; null where it holds none, or nonsense. */
function impedanceAddedMassFromParams(paramsJson: string | null | undefined): { massG: number | null; sdCm2: number | null } {
  const stored = parseStoredDisplay(paramsJson) as { chartAddedMassG?: unknown; chartSdCm2?: unknown } | null
  const positive = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
  return { massG: positive(stored?.chartAddedMassG), sdCm2: positive(stored?.chartSdCm2) }
}

/** The frequency the readout's Equivalent circuit block is set to; 1 kHz for a type that never chose. */
function impedanceEquivalentHzFromParams(paramsJson: string | null | undefined): number {
  const stored = parseStoredDisplay(paramsJson) as { chartEquivalentHz?: unknown } | null
  return typeof stored?.chartEquivalentHz === 'number' && stored.chartEquivalentHz > 0 ? stored.chartEquivalentHz : 1000
}

/** The two run facts an output-impedance chapter needs beside its curve, read off a result's `params_json`. */
function outputImpedanceRunFromParams(paramsJson: string): { nominalOhms: number; rightChannelIsReference: boolean } {
  try {
    const params = JSON.parse(paramsJson) as { nominalOhms?: unknown; rightChannelIsReference?: unknown }
    return {
      nominalOhms: typeof params.nominalOhms === 'number' && params.nominalOhms > 0 ? params.nominalOhms : 8,
      rightChannelIsReference: params.rightChannelIsReference === true,
    }
  } catch {
    return { nominalOhms: 8, rightChannelIsReference: false }
  }
}

/**
 * A measurement that has no stored result as a report subject: its notes and its current settings,
 * nothing measured. What the project report offers for a measurement that was set up but never
 * saved a result — the chapter then says what the measurement is, so the project's report is
 * complete even where its history is not. `data` is `none`, which every chart renderer answers with
 * nothing, and `paramsJson` is the type's own.
 */
export function typeOnlySubject(type: MeasurementType, projectName: string): ReportSubject {
  return {
    id: `type-${type.id}`,
    resultId: null,
    typeId: type.id,
    kind: type.kind,
    typeName: type.name,
    resultName: null,
    projectName,
    typeNotes: type.notes,
    resultNotes: null,
    paramsJson: type.paramsJson,
    timestampUtc: null,
    facts: [],
    sampleRateHz: 0,
    detail: null,
    data: { kind: 'none' },
  }
}

/** A stored result as a report subject. */
export async function loadStoredSubject(resultId: number, types: readonly MeasurementType[]): Promise<ReportSubject> {
  const detail = await api.getMeasurement(resultId)
  const type = types.find((t) => t.id === detail.measurementTypeId) ?? null

  const facts: ReportRow[] = [
    { label: 'Sample rate', value: `${detail.sampleRateHz} Hz` },
    { label: 'FFT size', value: String(detail.fftSize) },
  ]
  const inRange = formatRangeDbv(detail.inRangeDbv)
  const outRange = formatRangeDbv(detail.outRangeDbv)
  if (inRange) facts.push({ label: 'Input range', value: inRange })
  if (outRange) facts.push({ label: 'Output range', value: outRange })

  return {
    id: `stored-${resultId}`,
    resultId,
    typeId: detail.measurementTypeId,
    kind: detail.kind,
    typeName: detail.measurementTypeName,
    resultName: detail.name,
    projectName: detail.projectName,
    typeNotes: type?.notes ?? null,
    resultNotes: detail.notes,
    paramsJson: detail.paramsJson,
    timestampUtc: detail.timestampUtc,
    facts,
    sampleRateHz: detail.sampleRateHz,
    detail,
    data: await loadStoredData(detail, type),
  }
}

/**
 * The ordinal badges on the chart's labels are drawn only when the Annotations table is included:
 * unticked, a number on the picture would tie a label to a row nobody printed. Set on the subject's
 * own display source, which is what the headless render draws through, right before it renders.
 */
function applyAnnotationNumbers(subject: ReportSubject, elements: readonly ReportElementId[]) {
  if (subject.data.kind !== 'spectrum') return
  subject.data.display.annotationNumbers.value = elements.includes('annotations')
}

async function imageSection(chart: RenderedChart, caption: string): Promise<ReportSection> {
  return { kind: 'image', png: await blobToBase64(chart.png), caption }
}

/** The chart sections of one subject on its own: one per chosen view it has data for. */
async function ownChartSections(
  subject: ReportSubject,
  views: readonly string[],
  monochrome: boolean,
  annotationNumbers: boolean,
): Promise<ReportSection[]> {
  const sections: ReportSection[] = []
  for (const view of views) {
    const chart = await renderView(view, subject, [], null, monochrome, annotationNumbers)
    if (chart) sections.push(await imageSection(chart, chart.caption))
  }
  return sections
}

/** The secondary charts a kind's elements ask for (the FFT's oscilloscope and spectrogram), as image sections. */
async function extraChartSections(subject: ReportSubject, elements: readonly ReportElementId[], monochrome: boolean): Promise<ReportSection[]> {
  const sections: ReportSection[] = []
  for (const chart of await renderExtraCharts(subject, elements, monochrome)) {
    sections.push(await imageSection(chart, chart.caption))
  }
  return sections
}

/**
 * The rows that head a subject's part of a chapter: when it was taken and what it was taken with.
 *
 * <p><b>Only a stored result has a "Taken" row.</b> A measurement read off the screen has no
 * timestamp to print, and the row said so — "Taken: On screen — not saved" — which told a reader
 * nothing they could use and read as a fault in the report. A chapter with nothing measured already
 * opens with a callout saying so.</p>
 */
function subjectMeta(subject: ReportSubject): ReportRow[] {
  const taken = formatTimestamp(subject)
  return taken === null ? [...subject.facts] : [{ label: 'Taken', value: taken }, ...subject.facts]
}

/**
 * The headline figures go under the chapter's head, above its chart — where the design puts them and
 * where a reader looks first. Done here rather than in the builders, so a builder stays free to emit
 * its figures beside the readings they summarise.
 *
 * **Only when there is one of them.** Several are a per-channel series (the sweeps emit one row of
 * cards per channel, each above its own table), and hoisting those would separate every one of them
 * from the table it belongs to.
 */
function hoistFigures(sections: ReportSection[]) {
  const figures = sections.filter((s) => s.kind === 'figures')
  if (figures.length !== 1) return
  sections.splice(sections.indexOf(figures[0]), 1)
  // After a callout, which says whether anything was measured at all.
  const callouts = sections.filter((s) => s.kind === 'callout').length
  sections.splice(callouts, 0, figures[0])
}

/** One chapter for one subject: its charts first (when chosen and available), then the builder's sections. */
export async function buildChapter(
  subject: ReportSubject,
  elements: readonly ReportElementId[],
  views: readonly string[],
  monochrome = false,
): Promise<ReportChapter> {
  const sections: ReportSection[] = []
  // Said once, at the top, rather than left to be worked out from a chapter with no chart in it.
  if (subject.data.kind === 'none') {
    sections.push({ kind: 'callout', title: 'Not measured.', text: 'This chapter carries the settings and notes only.' })
  }
  applyAnnotationNumbers(subject, elements)
  if (elements.includes('chart'))
    sections.push(...(await ownChartSections(subject, views, monochrome, elements.includes('annotations'))))
  sections.push(...(await extraChartSections(subject, elements, monochrome)))
  sections.push(...chapterSections(subject, elements, elements.includes('chart') ? views : []))
  hoistFigures(sections)

  return {
    title: chapterTitle(subject),
    // The measurement's own name is the eyebrow over it; the *kind* stays in the meta grid, where a
    // reader looking for "what measurement is this" finds it beside the rest of the facts.
    eyebrow: subject.typeName,
    accent: reportAccent(subject.kind),
    meta: [{ label: 'Measurement', value: kindLabel(subject.kind) }, { label: 'Project', value: subject.projectName }, ...subjectMeta(subject)],
    notes: null,
    sections,
  }
}

/**
 * One chapter for several subjects of one measurement. A combinable view is drawn once, with the
 * first subject as the primary curve and the rest as history overlays; a view that draws a single
 * measurement is drawn once per subject, captioned with its name. The subjects' own sections — their
 * notes, settings and readings — follow, each under a heading naming it, so the notes sit beneath the
 * combined chart in the order the curves are listed.
 */
async function buildCombinedChapter(plan: ReportPlan, onProgress?: (message: string) => void): Promise<ReportChapter> {
  const [primary, ...rest] = plan.subjects
  const sections: ReportSection[] = []

  // In a combined chapter the chart draws the *primary* subject's annotations — an overlay is
  // plotted from its curves and carries no display source of its own — while each subject's own
  // table follows under its own heading below.
  for (const subject of plan.subjects) applyAnnotationNumbers(subject, plan.elements)

  if (plan.elements.includes('chart')) {
    for (const view of plan.views) {
      if (viewIsCombinable(primary.kind, view)) {
        onProgress?.(`Rendering ${view}…`)
        const chart = await renderView(view, primary, rest, rest.length > 0 ? subjectLabel(primary) : null, plan.monochrome)
        if (chart) {
          const names = plan.subjects.map(subjectLabel).join(', ')
          sections.push(await imageSection(chart, `${chart.caption} — ${names}`))
        }
      } else {
        for (const subject of plan.subjects) {
          onProgress?.(`Rendering ${view} — ${subjectLabel(subject)}…`)
          const chart = await renderView(view, subject, [], null, plan.monochrome)
          if (chart) sections.push(await imageSection(chart, `${chart.caption} — ${subjectLabel(subject)}`))
        }
      }
    }
  }

  // The secondary charts are per subject even here: a spectrogram or a waveform is one measurement's.
  const textElements = plan.elements.filter((e) => e !== 'chart')
  for (const subject of plan.subjects) {
    sections.push({ kind: 'keyValues', title: subjectLabel(subject), rows: subjectMeta(subject) })
    for (const chart of await renderExtraCharts(subject, plan.elements, plan.monochrome)) {
      sections.push(await imageSection(chart, `${chart.caption} — ${subjectLabel(subject)}`))
    }
    sections.push(...chapterSections(subject, textElements, plan.views))
  }

  // The one block about two runs at once, after every run's own readings.
  if (plan.elements.includes('component')) sections.push(...(impedanceAddedMassReport(plan.subjects)?.sections ?? []))

  return {
    // One chapter of several measurements, so its heading names them rather than one of them.
    title: plan.subjects.map(subjectLabel).join(', '),
    eyebrow: primary.typeName,
    accent: reportAccent(primary.kind),
    meta: [
      { label: 'Measurement', value: kindLabel(primary.kind) },
      { label: 'Project', value: primary.projectName },
      { label: 'Measurements', value: plan.subjects.map(subjectLabel).join(', ') },
    ],
    notes: null,
    sections,
  }
}

/** A report of one measurement: its selected subjects in the plan's mode, behind a title page. */
export async function buildMeasurementReport(plan: ReportPlan, onProgress?: (message: string) => void): Promise<ReportDocument> {
  if (plan.subjects.length === 0) throw new Error('Nothing selected to report.')
  const first = plan.subjects[0]

  let chapters: ReportChapter[]
  if (plan.mode === 'combined' && plan.subjects.length > 1) {
    chapters = [await buildCombinedChapter(plan, onProgress)]
  } else {
    chapters = []
    for (const subject of plan.subjects) {
      onProgress?.(`Rendering ${subjectLabel(subject)}…`)
      chapters.push(await buildChapter(subject, plan.elements, plan.views, plan.monochrome))
    }
    if (plan.elements.includes('component')) appendAddedMass(chapters, plan.subjects)
  }

  return {
    title: first.typeName,
    subtitle: first.projectName,
    eyebrow: 'Measurement report',
    generated: formatWithPreference(new Date()),
    version: await appVersion(),
    monochrome: plan.monochrome,
    notes: null,
    chapters,
  }
}

export interface ProjectReportItem {
  subject: ReportSubject
  elements: readonly ReportElementId[]
  views: readonly string[]
}

export async function buildProjectReport(
  project: Project,
  items: readonly ProjectReportItem[],
  includeProjectNotes: boolean,
  monochrome: boolean,
  onProgress?: (done: number, total: number, title: string) => void,
): Promise<ReportDocument> {
  const chapters: ReportChapter[] = []
  for (let i = 0; i < items.length; i++) {
    const { subject, elements, views } = items[i]
    onProgress?.(i, items.length, subjectLabel(subject))
    const chapterViews = views.length > 0 ? views : reportViewsForKind(subject.kind).slice(0, 1).map((v) => v.id)
    chapters.push(await buildChapter(subject, elements, chapterViews, monochrome))
  }
  onProgress?.(items.length, items.length, '')

  // Per measurement type: the runs of one driver are results of one type, and only those whose own
  // chapter prints the component block take part.
  for (const typeId of new Set(items.map((i) => i.subject.typeId))) {
    const subjects: ReportSubject[] = []
    const typeChapters: ReportChapter[] = []
    items.forEach((item, i) => {
      if (item.subject.typeId !== typeId || !item.elements.includes('component')) return
      subjects.push(item.subject)
      typeChapters.push(chapters[i])
    })
    appendAddedMass(typeChapters, subjects)
  }

  return {
    title: project.name,
    subtitle: null,
    eyebrow: 'Project report',
    generated: formatWithPreference(new Date()),
    version: await appVersion(),
    monochrome,
    // Chapters and how many of them carry a measurement; the renderer adds the page count, which is
    // the one figure of the three that cannot be known before the document is laid out.
    stats: [
      { label: chapters.length === 1 ? 'Chapter' : 'Chapters', value: String(chapters.length) },
      { label: 'With stored results', value: String(items.filter((i) => i.subject.resultId !== null).length) },
    ],
    notes: includeProjectNotes ? project.notes : null,
    chapters,
  }
}

/**
 * "Tonebench v0.2.0" for the cover's footer. A report is a document that outlives the app that wrote
 * it, so which build produced it belongs on it; a failure is not worth taking the report down for,
 * and the renderer prints the bare name instead.
 */
async function appVersion(): Promise<string | null> {
  try {
    return `Tonebench ${splitVersion((await api.getAppInfo()).version).release}`
  } catch {
    return null
  }
}

/**
 * The measurement's own line styles (charts/lineStyles.ts), read off its type's params_json: set on
 * the measurement and applied to every result drawn on it, a report printed later included.
 */
function storedLineStyleOverrides(paramsJson: string | null | undefined) {
  if (!paramsJson) return {}
  try {
    return cleanLineStyleOverrides((JSON.parse(paramsJson) as { chartLineStyles?: unknown } | null)?.chartLineStyles)
  } catch {
    return {}
  }
}
