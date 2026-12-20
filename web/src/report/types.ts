import type {
  CrosstalkFloorPointsJson,
  DeviceStatus,
  GeneratorTone,
  HarmonicCurveJson,
  ImpulseTraceJson,
  MeasurementDetail,
  PotTrackingBinJson,
  PotTrackingReferenceReading,
  PotTrackingStoredResult,
  MonitorPoint,
  MonitorStoredResult,
  InputNoiseCurves,
  InputNoiseStoredResult,
  CmrrCurves,
  CmrrStoredResult,
  WowFlutterChannel,
  WowFlutterStoredResult,
  ReportRow,
  ResponsePhaseKindName,
  ScopeRecordResponse,
  ScopeTriggerKind,
  ScopeTriggerSource,
  ThdMethodName,
  ThdSweepPoint,
} from '../api/client'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import type { LineStyleOverrides } from '../charts/lineStyles'
import type { ImpedanceTrace } from '../composables/useImpedance'
import type { ImpedanceAddedMassInputs } from '../impedance/addedMass'
import type { DutType } from '../impedance/component'
import type { ImpedanceDisplay } from '../impedance/display'
import type { CrosstalkDisplay } from '../crosstalk/display'
import type { OutputImpedanceDisplay } from '../outputImpedance/display'
import type { PotTrackingDisplay } from '../potTracking/display'
import type { MonitorDisplay } from '../monitor/display'
import type { InputNoiseDisplay } from '../inputNoise/display'
import type { CmrrDisplay } from '../cmrr/display'
import type { WowFlutterDisplay } from '../wowFlutter/display'
import type { ChartAnnotation } from '../measurements/chartAnnotations'
import type { ZoutResolution } from '../outputImpedance/readings'
import type { ImpulseDisplay } from '../measurements/impulseDisplay'
import type { ImpulseRunFacts } from '../measurements/impulseReadings'
import type { ResponseDisplay } from '../response/display'
import type { SweepDisplay } from '../sweep/display'
import type { SweepTraceFamily } from '../sweep/points'
import type { ScopeDisplay } from '../scope/display'
import type { ScopeMeasurementStat } from '../scope/measurementStats'
import type { IntermodulationFrame, MainsLinesFrame, MetersFrame, NoiseFiguresFrame, ScopeFrame, SpectrumFrame, MultitoneFrame } from '../streaming/protocol'
import type { RippleSupplyChannel } from '../ripple/psrr'
import type { SpectrumDisplaySource } from '../composables/useChartDisplay'
import type { StimulusSummary } from '../metrics'
import type { ReportElementId } from './elements'
import type { ExportableChart } from './renderChart'

/** What the Ripple section needs: everything the screen's Ripple tab reads, from one place. */
export interface RippleReportData {
  lines: Record<number, MainsLinesFrame>
  supplyChannel: RippleSupplyChannel
  divider: number
  toneFreqsHz: number[]
}

/**
 * What a report chapter is about, in one shape whether it came from the screen or from History.
 *
 * The builders (report/builders) and the chart renderers (report/render.ts) read this and nothing
 * else, which is what lets one path serve a live measurement and a stored one: the orchestrator
 * (buildReport.ts) fills it from App.vue's refs in the one case and from the measurement endpoints
 * in the other. `data` carries the kind-specific curves and the display state the charts are drawn
 * with.
 */
export interface ReportSubject {
  /** `live`, or `stored-<resultId>` — what the dialogs select by. */
  id: string
  /** The stored result's id; null for what is on screen. */
  resultId: number | null
  /** The measurement type the subject belongs to. */
  typeId: number
  kind: string
  /** The measurement (type) name — the chapter's title. */
  typeName: string
  /** The stored result's own name, or null for what is on screen. */
  resultName: string | null
  projectName: string
  typeNotes: string | null
  resultNotes: string | null
  /** The settings the measurement ran with: a stored result's own, or the type's current ones on screen. */
  paramsJson: string
  /** ISO-8601 UTC, or null for a live measurement. */
  timestampUtc: string | null
  /** Key facts for the chapter head: sample rate, ranges, device — whatever the source knows. */
  facts: ReportRow[]
  sampleRateHz: number
  /** The stored result's detail — what a history overlay entry is built from; null for the live one. */
  detail: MeasurementDetail | null
  data: ReportSubjectData
  /**
   * The warning line on screen, for the live subject. A stored result's is read from its own
   * `paramsJson` instead (`warning`), so this is unset there. See runWarningSections.
   */
  runWarning?: string | null
}

export type ReportSubjectData =
  | {
      kind: 'response'
      /** The measurement's own line styles (charts/lineStyles.ts); absent reads as none. */
      lineStyleOverrides?: LineStyleOverrides
      traces: ResponseTrace[]
      display: ResponseDisplay
      phaseKind: ResponsePhaseKindName
      rightChannelIsReference: boolean
      /** The delay the estimator removed, which the polar views can put back; null on a stored result. */
      latencySamples: number | null
    }
  | {
      kind: 'spectrum'
      spectrum: Record<number, SpectrumFrame>
      /** The meters per channel — live frames, or a stored result's metric rows repacked (storedMetersFrames). */
      meters: Record<number, MetersFrame>
      /** The two-tone IMD figure per channel, when one was measured — live frames, or a stored result's `imd_*` rows (storedIntermodulationFrames). */
      intermodulation: Record<number, IntermodulationFrame>
      /** The band RMS / noise density / weighting per channel — live frames, or a stored result's two noise rows (storedNoiseFrames). */
      noise: Record<number, NoiseFiguresFrame>
      /** The weighting annunciator's text, or null when unweighted — the chart's title carries it. */
      weightingLabel: string | null
      /** The chart's display state — the screen's singleton, or a stored type's own (see SPECTRUM_DISPLAY_KEY). */
      display: SpectrumDisplaySource
      /** The measurement's own line styles (charts/lineStyles.ts): the open one's, or a stored type's. */
      lineStyleOverrides?: LineStyleOverrides
      /** The metric tiles' labels in their order: the screen's selection, or the stored type's. */
      selectedMetrics: string[]
      /** The generator's tones, for the Gain tile; empty when nothing is known. */
      generatorTones: GeneratorTone[]
      /**
       * What the generator was playing, when it is known — the screen's staged stimulus, or a
       * stored result's gen_json (storedStimulus). A stimulus with more than one tone makes the
       * noise-integrated metric rows read "n/a"; see metrics.ts's noiseFigureCaveat.
       */
      stimulus?: StimulusSummary | null
      loadOhms: number
      /** A saved capture's suspect bits (sweep/suspect.ts), 0 or absent when clean or live. */
      suspect?: number
      /** Each channel's multitone figure, while the generator plays a comb; rebuilt from the mt_* rows for a stored result. */
      multitone?: Record<number, MultitoneFrame>
      /** The oscilloscope frames — the screen's; empty for a stored result, which keeps no waveform. */
      scope: Record<number, ScopeFrame>
      /** The same tick's THD-residual frames, when the oscilloscope's Residual view is on; the chart draws these instead of `scope` then. */
      scopeResidual?: Record<number, ScopeFrame>
      /**
       * The Ripple tab's figures: each input's mains lines (live frames, or a stored result's
       * `mains_*` rows), which input is the rail, the probe's ratio and the tones played. Absent
       * where nothing was read — a result saved before the lines were.
       */
      ripple?: RippleReportData
      /** The Dynamic range tab's full scale, dBV — the measurement's; null or absent where none is set. */
      dynamicRangeFullScaleDbv?: number | null
      /** What the oscilloscope triggers from; null for a stored result. */
      status: DeviceStatus | null
      /** The spectrogram chart on screen, whose collected history only it can draw; null off screen or for a stored result. */
      spectrogram: ExportableChart | null
    }
  | {
      kind: 'sweep'
      points: ThdSweepPoint[]
      method: ThdMethodName
      /** THD/D2.. or IMD/IM2.. — which measurement the points are, for the chart's labels (see imd/points.ts). */
      family: SweepTraceFamily
      display: SweepDisplay
      /** The measurement's own line styles (charts/lineStyles.ts); absent reads as none. */
      lineStyleOverrides?: LineStyleOverrides
    }
  | {
      kind: 'impulse'
      /** The measurement's own line styles (charts/lineStyles.ts); absent reads as none. */
      lineStyleOverrides?: LineStyleOverrides
      impulse: ImpulseTraceJson | null
      /** The gated response — the impulse screen's Response view. */
      traces: ResponseTrace[]
      harmonics: HarmonicCurveJson[]
      display: ImpulseDisplay
      /** What the run says about itself — the Display panel's Measurement block, which no curve carries. */
      run: ImpulseRunFacts
      /**
       * The step response and the energy decay of this impulse (the Acoustics tab's figures), or null
       * where they could not be computed — a stored result saved without an impulse. Optional so a
       * subject built before they existed still reads.
       */
      step?: import('../api/client').StepResponseJson | null
      energy?: import('../api/client').EnergyDecayJson | null
    }
  | {
      kind: 'impedance'
      /** The measurement's own line styles (charts/lineStyles.ts); absent reads as none. */
      lineStyleOverrides?: LineStyleOverrides
      traces: ImpedanceTrace[]
      display: ImpedanceDisplay
      /** What the type's Component dropdown says is on the fixture — which component fit the chapter prints. */
      dutType: DutType
      /** The frequency the readout panel's Equivalent circuit block is set to — what that block is printed at. */
      equivalentHz: number
      /** The series resistor the run was measured through. */
      referenceOhms: number
      /** The generator level the run used, for the drive current; null when the run did not record one. */
      generatorAmpDbv: number | null
      /**
       * The Readings panel's Added mass inputs: the screen's own for the live subject, the type's
       * stored mass and Sd for a stored one. Absent is none entered. See impedanceAddedMassReport.
       */
      addedMass?: ImpedanceAddedMassInputs
    }
  | {
      kind: 'outputImpedance'
      /** The measurement's own line styles (charts/lineStyles.ts); absent reads as none. */
      lineStyleOverrides?: LineStyleOverrides
      /** The Zout curve — an impedance trace; null when nothing was measured. */
      trace: ImpedanceTrace | null
      display: OutputImpedanceDisplay
      /** What the damping factor is quoted against. */
      nominalOhms: number
      rightChannelIsReference: boolean
      /** The run's resolution bound and the points below it -- the run's, or the stored result's. Absent is none. */
      resolution?: ZoutResolution
    }
  | {
      kind: 'scope'
      /**
       * The slice the chart is drawing — the window on screen, cut by the analyzer, exactly as the
       * screen has it. Null when nothing has been captured, which prints the chapter without its
       * picture rather than refusing it.
       *
       * <p>A <b>stored</b> result has none: its samples are in <code>capture.pcm</code> and reach a
       * reader through the CSV export, so a stored scope result reports its settings and its notes
       * and says so. The FFT screen's own scope element has the same shape of limitation.</p>
       */
      record: ScopeRecordResponse | null
      display: ScopeDisplay
      /** The measurement's own trace colours (charts/lineStyles.ts). Absent is none. */
      lineStyleOverrides?: LineStyleOverrides
      /** Where the trigger line sits, and the band around it — drawn over the trace. */
      triggerLevelV: number
      triggerHysteresisV: number
      triggerSource: ScopeTriggerSource
      /** The kind, and the window trigger's other bound, so a page draws the band the screen drew. */
      triggerKind?: ScopeTriggerKind
      triggerLevelLowV?: number
      /** Where that level sits against the drawn trace — scope/triggerOffset.ts. Absent is none. */
      triggerLevelOffsetV?: number
      /** What the settings ask for, which is the axis an empty chart draws. */
      recordSeconds: number
      preTriggerFraction: number
      /**
       * The accumulated statistics, by row key — the one part of the readout a builder cannot work
       * out for itself.
       *
       * <p>Everything else in that table is derived from the record and the display, which the
       * subject already carries, so it is recomputed rather than copied and the paper and the
       * screen cannot disagree about a figure. The statistics are a history of the run: they exist
       * only in the composable that counted them, and a stored result has none at all — which is
       * why this is optional rather than empty, and why the report says so where a reader would
       * otherwise wonder.</p>
       */
      measurementStats?: Record<string, ScopeMeasurementStat> | null
    }
  | {
      kind: 'crosstalk'
      /** The measurement's own line styles (charts/lineStyles.ts); absent reads as none. */
      lineStyleOverrides?: LineStyleOverrides
      /** The crosstalk trace(s), one per direction measured — response traces of the crosstalk kinds. */
      traces: ResponseTrace[]
      display: CrosstalkDisplay
      /** The points each direction read at its victim's floor -- the run's, or the stored result's. Absent is none. */
      floored?: CrosstalkFloorPointsJson[]
    }
  | {
      kind: 'potTracking'
      /** The binned curve -- the run's, or the stored result's records binned again by the server. */
      bins: PotTrackingBinJson[]
      binWidthDb: number
      /** The deepest valid reading, where the trace stops; null with none. */
      deepestValidDb: number | null
      /** What the attenuation was measured down from; null before a run has one. */
      reference: PotTrackingReferenceReading | null
      pointCount: number
      validCount: number
      invalidCount: number
      /** The tolerance and the chart windows -- the type's, like every other kind's display. */
      display: PotTrackingDisplay
      /**
       * The notes on the tracking chart: the measurement's own for the run on screen, a stored
       * result's frozen copy for a stored one. Beside `display` rather than in it, which the screen's
       * ref is -- see potTrackingAnnotationsFromParams.
       */
      annotations: ChartAnnotation[]
      /** The stored result as the endpoint returned it, which a chart draws as an overlay; absent for the live run. */
      /** The measurement's own line colours and styles (charts/lineStyles.ts). Absent is none. */
      lineStyleOverrides?: LineStyleOverrides
      stored?: PotTrackingStoredResult
    }
  | {
      kind: 'monitor'
      /** Every reading of the run -- the live one's, or the stored result's as taken. */
      points: MonitorPoint[]
      /** Whether the run played a tone, which decides which figures it has. */
      toneOn: boolean
      rangeSteps: number
      discardedReadings: number
      /** The figures, windows and settle tolerances -- the type's, like every other kind's display. */
      display: MonitorDisplay
      /** The notes on the monitor chart, as on potTracking. */
      annotations: ChartAnnotation[]
      /** The stored result as the endpoint returned it, which a chart draws as an overlay; absent for the live run. */
      /** The measurement's own line colours and styles (charts/lineStyles.ts). Absent is none. */
      lineStyleOverrides?: LineStyleOverrides
      stored?: MonitorStoredResult
    }
  | {
      kind: 'inputNoise'
      /** The run's curves and readings -- the live one's, or the stored result's. */
      curves: InputNoiseCurves | null
      bandLowHz: number
      bandHighHz: number
      nominalInputMv: number
      /** The density, unit and windows -- the type's, like every other kind's display. */
      display: InputNoiseDisplay
      /** The notes on the input-noise chart, as on the monitor. */
      annotations: ChartAnnotation[]
      /** The stored result as the endpoint returned it, which a chart draws as an overlay; absent for the live run. */
      /** The measurement's own line colours and styles (charts/lineStyles.ts). Absent is none. */
      lineStyleOverrides?: LineStyleOverrides
      stored?: InputNoiseStoredResult
    }
  | {
      kind: 'cmrr'
      /** Both passes' gains per input -- the live run's, or the stored result's. */
      curves: CmrrCurves | null
      /** The voltage on the tied hot and cold, dBV; null before a run. */
      commonModeDriveDbv: number | null
      outputBalanced: boolean
      /** The grid frequency the "at mains" reading is quoted at: this bench's. */
      mainsHz: number
      /** The trace, windows and inputs -- the type's, like every other kind's display. */
      display: CmrrDisplay
      /** The notes on the CMRR chart, as on input noise. */
      annotations: ChartAnnotation[]
      /** The stored result as the endpoint returned it, which a chart draws as an overlay; absent for the live run. */
      /** The measurement's own line colours and styles (charts/lineStyles.ts). Absent is none. */
      lineStyleOverrides?: LineStyleOverrides
      stored?: CmrrStoredResult
    }
  | {
      kind: 'wowFlutter'
      /** Each input's analysis -- the live run's, or the stored result's re-analysed. */
      left: WowFlutterChannel | null
      right: WowFlutterChannel | null
      /** The tone the run read against, Hz; null before a run. */
      carrierHz: number | null
      /** The view, weighting, windows and rotation markers -- the type's, like every other kind's display. */
      display: WowFlutterDisplay
      /** The notes on the two charts. */
      annotations: ChartAnnotation[]
      /** The stored result as the endpoint returned it, which a chart draws as an overlay; absent for the live run. */
      /** The measurement's own line colours and styles (charts/lineStyles.ts). Absent is none. */
      lineStyleOverrides?: LineStyleOverrides
      stored?: WowFlutterStoredResult
    }
  | { kind: 'none' }

/** How several measurements share one report. */
export type ReportMode = 'combined' | 'individual'

/** Everything a report of one measurement type is built from. */
export interface ReportPlan {
  /** In report order; in a combined chart the first is the primary curve and the rest are overlays. */
  subjects: ReportSubject[]
  elements: readonly ReportElementId[]
  views: readonly string[]
  mode: ReportMode
  /** Charts in black and white. */
  monochrome: boolean
}

/** A name for a subject wherever the report has to tell several apart. */
export function subjectLabel(subject: ReportSubject): string {
  return subject.resultName ?? 'Current measurement'
}
