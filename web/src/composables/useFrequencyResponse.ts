import { computed, ref, shallowRef, type Ref } from 'vue'
import {
  api,
  type DriftResidualJson,
  type ReferenceChannelJson,
  type FrequencyResponseStartRequest,
  type FrequencyResponseStatus,
  type FrequencyResponseTraceJson,
  type ResponsePhaseKindName,
  type ResponsePointPreviewJson,
  type ResponseReferenceModeName,
  type ResponseTraceKindName,
  type SteppedResponseStartRequest,
  type SweepPreviewSeries,
  type CrosstalkStartRequest,
  type CrosstalkFloorPointsJson,
} from '../api/client'
import {
  ResponsePhase,
  ResponseReferenceMode,
  ResponseTraceKind,
  STREAM_FLAG_CROSSTALK,
  STREAM_FLAG_STEPPED_RESPONSE,
  STREAM_FLAG_WARNING_CHANGED,
  type FrequencyResponseFrame,
  type FrequencyResponseProgressFrame,
  type ResponsePreviewFrame,
} from '../streaming/protocol'
import { createRemainingTracker, formatRemaining, tickingNow, type RemainingTracker } from '../sweep/remaining'
import { settleSecondsFor, steppedPointWeights } from '../sweep/estimate'
import { useCaptureDelay } from './useCaptureDelay'

/**
 * The frequency-response measurements' client-side state.
 *
 * Module-level, the same stand-in for a store the rest of this app uses (see useSweep.ts): the
 * chart, the config panel, the readout table and the progress line are separate components all
 * looking at one measurement.
 *
 * The measurement runs on the server, so this is a mirror and never the source of truth. It is fed
 * two ways and needs both: live FrequencyResponse/Progress frames off the existing /ws/stream
 * socket while a run is going, and `refresh()` against the status endpoint for anything that
 * happened before this browser was looking — a reload mid-run, or a second tab.
 *
 * **One state per measurement, not one shared between them.** A chirp and a stepped sine produce the
 * same three curves and share every component that draws them, which made a single set of refs look
 * sufficient — it is not. They are two measurements with two server-side runners, and sharing the
 * refs meant running one put its curves on the other's screen: switching kinds does not change
 * `isFrequencyResponse` (it is true for both), so nothing re-polled and the previous kind's traces
 * simply stayed. `target` picks which state the verbs and the exported refs read; a live frame picks
 * its own by the origin flag it carries, so a background run can never paint the screen you are on.
 */

/**
 * One measured point's capture, on one input — the shape the two small preview charts take, and
 * deliberately the same one a sweep point presents (`channel`, `freqHz`, `previewFft`,
 * `previewScope`), so `nearestSweepPoint` and the preview components serve both screens unchanged.
 */
export interface ResponsePreviewPoint {
  /** The input: 0 left, 1 right. */
  channel: number
  freqHz: number
  previewFft: SweepPreviewSeries | null
  previewScope: SweepPreviewSeries | null
}

function toPreviewPoint(json: ResponsePointPreviewJson): ResponsePreviewPoint {
  return { channel: json.channel, freqHz: json.freqHz, previewFft: json.fft, previewScope: json.scope }
}

/** One curve as the UI holds it. Plain arrays rather than the wire's Float32Array, so a stored result and a live one are the same shape. */
export interface ResponseTrace {
  kind: ResponseTraceKindName
  startFreqHz: number
  endFreqHz: number
  freqHz: number[]
  magnitudeMinDb: number[]
  magnitudeMaxDb: number[]
  phaseDeg: number[]
  coherence: number[]
  /**
   * Group delay and phase delay per column, in seconds — or null for a stored result saved before
   * they were recorded. Null rather than re-derived from `phaseDeg`: that is sampled per display
   * column and its derivative is not the measurement the live screen showed.
   */
  groupDelayS: number[] | null
  phaseDelayS: number[] | null
  oneDb: ResponseBandwidthView
  threeDb: ResponseBandwidthView
  peakDb: number
  peakFreqHz: number
  /**
   * The level both readings were measured down from, or null for a stored result saved before the
   * reference was recorded. The Measurements panel quotes it; null shows a dash rather than a
   * figure invented from the decimated columns, which are not the trace the corners were found on.
   */
  referenceDb: number | null
  referenceMode: ResponseReferenceModeName | null
  /** The reference band held no bins in the analysed range, so the peak was used instead. */
  referenceFellBackToPeak: boolean
}

export interface ResponseBandwidthView {
  /** 1 or 3 — how far from the reference this reading's thresholds sit. */
  dropDb: number
  /** ±dropDb (a flatness band) rather than a one-sided fall to reference − dropDb (a roll-off one). */
  symmetric: boolean
  lowerHz: number
  upperHz: number
  bandwidthHz: number
  lowerClamped: boolean
  upperClamped: boolean
}

/** Which measurement these verbs drive. Set from App.vue's selected measurement kind. */
export type ResponseTarget = 'Chirp' | 'Stepped' | 'Crosstalk'

interface ResponseState {
  running: Ref<boolean>
  phase: Ref<ResponsePhase>
  continuous: Ref<boolean>
  passesCompleted: Ref<number>
  averagesTaken: Ref<number>
  averageCount: Ref<number>
  generatorAmpDbv: Ref<number>
  binHz: Ref<number>
  sampleRateHz: Ref<number>
  fftSize: Ref<number>
  latencySamples: Ref<number | null>
  error: Ref<string | null>
  /** What the run on screen could not trust -- the status's own line, per target like everything else. */
  warning: Ref<string | null>
  pointsMeasured: Ref<number>
  pointCount: Ref<number>
  traces: Ref<ResponseTrace[]>
  /**
   * The small FFT/waveform capture behind each measured point, one entry per point per input — what
   * the two preview charts beside a stepped-sine response draw. Empty for a chirp, which has no
   * points, and for crosstalk, whose runner does not take them.
   */
  previews: Ref<ResponsePreviewPoint[]>
  phaseKind: Ref<ResponsePhaseKindName>
  rightChannelIsReference: Ref<boolean>
  /**
   * How much clock drift the run still shows — the staleness detector. Per target, like everything
   * else here: a chirp reading must not reappear under the stepped screen, which cannot produce one.
   */
  driftResidual: Ref<DriftResidualJson | null>
  /** What the reference input was carrying, on a run that had one. Per target, like everything else here. */
  reference: Ref<ReferenceChannelJson | null>
  /** Crosstalk only: how many passes the run makes (1 or 2), for the progress line. */
  passCount: Ref<number>
  /** Crosstalk only: the points each direction read at its victim's floor, where the figure is an upper bound. */
  floored: Ref<CrosstalkFloorPointsJson[]>
  /**
   * Times the run's progress for the status bar's "about 2 min left" -- points for a stepped run,
   * records for a chirp. Per target like everything else, so a crosstalk run's rate is never read
   * against a stepped run's point count. See sweep/remaining.ts.
   */
  remaining: RemainingTracker
}

function createResponseState(): ResponseState {
  return {
    running: ref(false),
    phase: ref<ResponsePhase>(ResponsePhase.Idle),
    continuous: ref(false),
    passesCompleted: ref(0),
    averagesTaken: ref(0),
    averageCount: ref(0),
    generatorAmpDbv: ref(0),
    binHz: ref(0),
    sampleRateHz: ref(0),
    fftSize: ref(0),
    latencySamples: ref<number | null>(null),
    error: ref<string | null>(null),
    warning: ref<string | null>(null),

    // A stepped run's progress is points, not records — and it has an average count of its own, so
    // neither counter can stand in for the other.
    pointsMeasured: ref(0),
    pointCount: ref(0),

    // shallowRef + whole-array replacement: a curve is immutable once measured, and replacing the
    // array is what makes the chart's watcher fire without deep-watching thousands of numbers.
    traces: shallowRef<ResponseTrace[]>([]),

    // shallowRef and whole-array replacement, for the same reason the traces are: a preview is
    // immutable once measured, and a fifty-point stereo run holds a hundred of them.
    previews: shallowRef<ResponsePreviewPoint[]>([]),

    // 'PerTrace' is the chirp's behaviour and the server's own default, so a status from a build
    // that predates the field reads as the behaviour that build had.
    phaseKind: ref<ResponsePhaseKindName>('PerTrace'),
    rightChannelIsReference: ref(false),
    driftResidual: ref<DriftResidualJson | null>(null),
    reference: ref<ReferenceChannelJson | null>(null),
    passCount: ref(1),
    floored: shallowRef<CrosstalkFloorPointsJson[]>([]),
    remaining: createRemainingTracker(),
  }
}

const states: Record<ResponseTarget, ResponseState> = {
  Chirp: createResponseState(),
  Stepped: createResponseState(),
  // Identical shape: the crosstalk runner reports a FrequencyResponseStatus and speaks the response
  // frames, with its own origin flag. Its own entry so a run in progress stays off the other screens.
  Crosstalk: createResponseState(),
}

const target = ref<ResponseTarget>('Chirp')
const active = computed(() => states[target.value])

// Read-only views onto whichever measurement is on screen. Every consumer of this store only reads
// these — the writes all happen below, against a state named explicitly — so proxying them as
// computeds keeps the destructuring API components already use (`const { traces } = ...`) working
// unchanged, while making it impossible for one measurement to write into the other's.
const running = computed(() => active.value.running.value)
const phase = computed(() => active.value.phase.value)
const continuous = computed(() => active.value.continuous.value)
const passesCompleted = computed(() => active.value.passesCompleted.value)
const averagesTaken = computed(() => active.value.averagesTaken.value)
const averageCount = computed(() => active.value.averageCount.value)
const generatorAmpDbv = computed(() => active.value.generatorAmpDbv.value)
const binHz = computed(() => active.value.binHz.value)
const sampleRateHz = computed(() => active.value.sampleRateHz.value)
const fftSize = computed(() => active.value.fftSize.value)
const latencySamples = computed(() => active.value.latencySamples.value)
const error = computed(() => active.value.error.value)
const warning = computed(() => active.value.warning.value)
const pointsMeasured = computed(() => active.value.pointsMeasured.value)
const pointCount = computed(() => active.value.pointCount.value)
const traces = computed(() => active.value.traces.value)
const previews = computed(() => active.value.previews.value)
const phaseKind = computed(() => active.value.phaseKind.value)
const rightChannelIsReference = computed(() => active.value.rightChannelIsReference.value)
const driftResidual = computed(() => active.value.driftResidual.value)
const reference = computed(() => active.value.reference.value)
const floored = computed(() => active.value.floored.value)

/** A clock that moves once a second while the run on screen is going -- see tickingNow. */
const now = tickingNow(running)

/**
 * "about 2 min left" while a single run goes, from how long its points (or, for a chirp, its
 * records) have actually taken. Empty for a continuous run, which has no end, and until two have
 * been timed.
 */
const remainingLabel = computed(() => {
  const state = active.value
  if (!state.running.value || state.continuous.value) return ''
  const total = state === states.Chirp ? state.averageCount.value : state.pointCount.value
  return formatRemaining(state.remaining.estimate(now.value, total))
})

/**
 * Whether the measurement on screen has a phase to offer at all — the one rule behind the toggle,
 * its range fields and whether the chart is asked to draw the series, so the three cannot disagree.
 *
 * The empty-chart case is deliberately exempt: a fresh measurement type has run nothing, so it has
 * no phase yet by definition, and hiding the controls there would make it look as though this
 * measurement never had one.
 */
const phaseAvailable = computed(
  () => active.value.phaseKind.value !== 'None' || active.value.traces.value.length === 0,
)

const phaseLabel: Record<ResponsePhase, string> = {
  [ResponsePhase.Idle]: 'Idle',
  [ResponsePhase.DeterminingLevel]: 'Determining level',
  [ResponsePhase.Measuring]: 'Measuring',
  [ResponsePhase.Finished]: 'Finished',
  [ResponsePhase.Cancelled]: 'Cancelled',
  [ResponsePhase.Failed]: 'Failed',
  [ResponsePhase.DeterminingRange]: 'Determining input range',
  [ResponsePhase.Sweeping]: 'Sweeping',
  [ResponsePhase.Analyzing]: 'Analyzing',
  [ResponsePhase.Calibrating]: 'Calibrating',
  [ResponsePhase.WaitingForLoadChange]: 'Waiting for the load to be changed',
}

const phaseNames: Record<string, ResponsePhase> = {
  Idle: ResponsePhase.Idle,
  DeterminingLevel: ResponsePhase.DeterminingLevel,
  Measuring: ResponsePhase.Measuring,
  Finished: ResponsePhase.Finished,
  Cancelled: ResponsePhase.Cancelled,
  Failed: ResponsePhase.Failed,
  DeterminingRange: ResponsePhase.DeterminingRange,
  Sweeping: ResponsePhase.Sweeping,
  Analyzing: ResponsePhase.Analyzing,
  Calibrating: ResponsePhase.Calibrating,
  WaitingForLoadChange: ResponsePhase.WaitingForLoadChange,
}

const traceKindNames: Record<ResponseTraceKind, ResponseTraceKindName> = {
  [ResponseTraceKind.Left]: 'Left',
  [ResponseTraceKind.Right]: 'Right',
  [ResponseTraceKind.Gain]: 'Gain',
  [ResponseTraceKind.CrosstalkLeftToRight]: 'CrosstalkLeftToRight',
  [ResponseTraceKind.CrosstalkRightToLeft]: 'CrosstalkRightToLeft',
}

const progressLabel = computed(() => {
  if (phase.value === ResponsePhase.DeterminingLevel) return 'Determining generator level'
  if (phase.value === ResponsePhase.DeterminingRange) return 'Determining input range'

  // A stepped run counts points, and it needs to: at a few seconds per point the phase alone never
  // changes for minutes and looks frozen.
  if (phase.value === ResponsePhase.Sweeping) {
    const average = averageCount.value > 1 ? ` · ${averageCount.value} averages` : ''
    if (pointCount.value <= 0) return 'Sweeping'
    // A two-pass crosstalk run counts points over both passes; the pass prefix says which channel
    // is the aggressor right now.
    const passes = active.value.passCount.value
    if (target.value === 'Crosstalk' && passes > 1) {
      const perPass = pointCount.value / passes
      const passIndex = Math.min(Math.floor(pointsMeasured.value / perPass), passes - 1)
      const label = passIndex === 0 ? 'L→R' : 'R→L'
      const pointInPass = Math.min(pointsMeasured.value - passIndex * perPass + 1, perPass)
      return `Pass ${passIndex + 1} of ${passes} (${label}) · point ${pointInPass} of ${perPass}${average}`
    }
    return `Point ${Math.min(pointsMeasured.value + 1, pointCount.value)} of ${pointCount.value}${average}`
  }

  if (phase.value === ResponsePhase.Measuring) {
    const record =
      averageCount.value > 1 ? ` · record ${averagesTaken.value} of ${averageCount.value}` : ''
    // The pass number is what tells a continuous run apart from a stuck one: with one average and a
    // short record, "Measuring" alone never changes and looks frozen.
    const pass = continuous.value ? ` · pass ${passesCompleted.value + 1}` : ''
    return `Measuring${pass}${record}`
  }

  if (phase.value === ResponsePhase.Finished && passesCompleted.value > 1) {
    return `Stopped after ${passesCompleted.value} passes`
  }

  if (phase.value === ResponsePhase.Finished && pointCount.value > 0) {
    return `Finished · ${pointsMeasured.value} points`
  }

  // A stepped run cancelled halfway still measured the part it covered, and the chart is showing it.
  if (phase.value === ResponsePhase.Cancelled && pointsMeasured.value > 0) {
    return `Stopped after ${pointsMeasured.value} of ${pointCount.value} points`
  }

  return phaseLabel[phase.value] ?? 'Idle'
})

function fromJson(trace: FrequencyResponseTraceJson): ResponseTrace {
  return {
    kind: trace.kind,
    startFreqHz: trace.startFreqHz,
    endFreqHz: trace.endFreqHz,
    freqHz: trace.freqHz,
    magnitudeMinDb: trace.magnitudeMinDb,
    magnitudeMaxDb: trace.magnitudeMaxDb,
    phaseDeg: trace.phaseDeg,
    coherence: trace.coherence,
    groupDelayS: trace.groupDelayS ?? null,
    phaseDelayS: trace.phaseDelayS ?? null,
    oneDb: { ...trace.oneDb },
    threeDb: { ...trace.threeDb },
    peakDb: trace.peakDb,
    peakFreqHz: trace.peakFreqHz,
    referenceDb: trace.referenceDb,
    referenceMode: trace.referenceMode,
    referenceFellBackToPeak: trace.referenceFellBackToPeak,
  }
}

function fromFrame(frame: FrequencyResponseFrame): ResponseTrace {
  return {
    kind: traceKindNames[frame.kind] ?? 'Gain',
    startFreqHz: frame.startFreqHz,
    endFreqHz: frame.endFreqHz,
    freqHz: Array.from(frame.freqHz),
    magnitudeMinDb: Array.from(frame.magnitudeMinDb),
    magnitudeMaxDb: Array.from(frame.magnitudeMaxDb),
    phaseDeg: Array.from(frame.phaseDeg),
    coherence: Array.from(frame.coherence),
    groupDelayS: Array.from(frame.groupDelayS),
    phaseDelayS: Array.from(frame.phaseDelayS),
    oneDb: { ...frame.oneDb },
    threeDb: { ...frame.threeDb },
    peakDb: frame.peakDb,
    peakFreqHz: frame.peakFreqHz,
    referenceDb: frame.referenceDb,
    referenceMode: frame.referenceMode === ResponseReferenceMode.BandMedian ? 'BandMedian' : 'Peak',
    referenceFellBackToPeak: frame.referenceFellBackToPeak,
  }
}

/**
 * Which measurement a live frame belongs to, from the origin flag the server sets — never from
 * `target`. The two runners emit identical frame types, so routing on whichever screen happens to be
 * open is a guess that puts a background run's curves on the foreground measurement's chart. This is
 * the fact instead. See StreamFlags.SteppedResponse.
 */
function stateForFrame(flags: number): ResponseState {
  if ((flags & STREAM_FLAG_CROSSTALK) !== 0) return states.Crosstalk
  return (flags & STREAM_FLAG_STEPPED_RESPONSE) !== 0 ? states.Stepped : states.Chirp
}

function targetForFrame(flags: number): ResponseTarget {
  if ((flags & STREAM_FLAG_CROSSTALK) !== 0) return 'Crosstalk'
  return (flags & STREAM_FLAG_STEPPED_RESPONSE) !== 0 ? 'Stepped' : 'Chirp'
}

/**
 * Fetch the status once, when a run ends.
 *
 * Nothing polls status during a run — the progress frames carry everything the screen needs while it
 * is moving. But a few fields are only *finished* at the end, and `latencySamples` is one: the frames
 * never carry it, so it reached the screen only when something else happened to fetch a status.
 * Pressing STOP did, because cancelling applies one; a SINGLE has no STOP to press, so the measured
 * DUT delay could stay invisible indefinitely — and with it the **Restore removed delay** checkbox,
 * which is exactly the control a chirp needs before its poles are read. The runner had the number
 * the whole time (its own log line prints it on every pass, SINGLE included); only the client did not.
 */
function refreshAfterRun(flags: number, wasRunning: boolean, isRunning: boolean) {
  if (!wasRunning || isRunning) return
  const t = targetForFrame(flags)
  void statusFor(t)
    .then((status) => applyStatus(states[t], status))
    // A failed refresh leaves the screen exactly as the frames left it, which is the old behaviour;
    // it is not worth an error banner over a field the user may never look at.
    .catch(() => {})
}

function applyStatus(state: ResponseState, status: FrequencyResponseStatus) {
  state.running.value = status.running
  state.phase.value = phaseNames[status.phase] ?? ResponsePhase.Idle
  state.continuous.value = status.continuous
  state.passesCompleted.value = status.passesCompleted
  state.averagesTaken.value = status.averagesTaken
  state.averageCount.value = status.averageCount
  state.generatorAmpDbv.value = status.generatorAmpDbv
  state.binHz.value = status.binHz
  state.sampleRateHz.value = status.sampleRateHz
  state.fftSize.value = status.fftSize
  state.latencySamples.value = status.latencySamples
  state.error.value = status.error
  state.warning.value = status.warning ?? null
  state.pointsMeasured.value = status.pointsMeasured
  state.pointCount.value = status.pointCount
  state.traces.value = status.traces.map(fromJson)

  // Null on a status from a runner that takes no previews, and on one from a build that predates
  // them -- which is an empty rail, not a preserved stale one: the traces have just been replaced,
  // so previews kept from before would belong to a different run.
  state.previews.value = (status.pointPreviews ?? []).map(toPreviewPoint)

  // Guarded, unlike the rest: absent on a status from a build that predates the field, where the
  // right answer is to keep the default rather than write undefined over it.
  if (status.phaseKind) state.phaseKind.value = status.phaseKind
  state.rightChannelIsReference.value = status.rightChannelIsReference === true

  // Written whatever it is, including null: the reading belongs to the run whose traces have just
  // replaced the previous ones, so one kept from before would describe a different measurement.
  state.driftResidual.value = status.driftResidual ?? null
  state.reference.value = status.reference ?? null
  state.floored.value = status.floored ?? []
}

/**
 * Folds one live curve in, replacing whatever was there for the same kind. Keyed by kind rather
 * than appended, so a rerun replaces the previous curves instead of stacking three more on top.
 */
function ingestTrace(frame: FrequencyResponseFrame) {
  const state = stateForFrame(frame.header.flags)
  const trace = fromFrame(frame)
  const rest = state.traces.value.filter((t) => t.kind !== trace.kind)
  state.traces.value = [...rest, trace]

  // A continuous run sends a whole set of curves per pass. The Left frame is the first of each set,
  // so counting those is what advances the pass number without needing a frame of its own.
  if (state.continuous.value && trace.kind === 'Left') state.passesCompleted.value += 1
}

/**
 * Folds one point's preview in, replacing any entry already held for the same input at the same
 * frequency.
 *
 * <p>Replaced rather than appended because a rerun at the same grid would otherwise stack two
 * captures per point and the nearest-point lookup would return whichever came first — the one from
 * the previous run. Sorted by frequency on the way in so the rail's lookup walks a monotone list,
 * which is also the order a reattach gets them in from the status.</p>
 */
function ingestPreview(frame: ResponsePreviewFrame) {
  const state = stateForFrame(frame.header.flags)
  const point: ResponsePreviewPoint = {
    channel: frame.channel,
    freqHz: frame.freqHz,
    previewFft: frame.previewFft,
    previewScope: frame.previewScope,
  }

  const rest = state.previews.value.filter((p) => p.channel !== point.channel || p.freqHz !== point.freqHz)
  state.previews.value = [...rest, point].sort((a, b) => a.freqHz - b.freqHz)
}

function ingestProgress(frame: FrequencyResponseProgressFrame) {
  const state = stateForFrame(frame.header.flags)
  // Everything but the chirp counts points: a stepped response or a crosstalk pass.
  const stepped = state !== states.Chirp

  const wasRunning = state.running.value
  state.phase.value = frame.phase
  state.generatorAmpDbv.value = frame.generatorAmpDbv
  state.running.value =
    frame.phase === ResponsePhase.Measuring ||
    frame.phase === ResponsePhase.Sweeping ||
    frame.phase === ResponsePhase.DeterminingLevel ||
    frame.phase === ResponsePhase.DeterminingRange

  // The one status fetch a run gets, on the edge where it stops — see refreshAfterRun.
  refreshAfterRun(frame.header.flags, wasRunning, state.running.value)

  // And the warning line while it runs, read only when the frame says it changed.
  if (state.running.value && (frame.header.flags & STREAM_FLAG_WARNING_CHANGED) !== 0) {
    void statusFor(targetForFrame(frame.header.flags))
      .then((status) => {
        state.warning.value = status.warning ?? null
        // Crosstalk's floor marks are recomposed with the line, so they travel with it.
        state.floored.value = status.floored ?? []
      })
      .catch(() => {})
  }

  // Both probes reuse this frame with their own pass counts, which are neither records nor points —
  // taking their total would rewrite the readout with a probe's numbers and leave it wrong for the
  // rest of the run.
  const isProbe =
    frame.phase === ResponsePhase.DeterminingLevel || frame.phase === ResponsePhase.DeterminingRange

  if (isProbe) return

  // The frame has one (taken, total) pair and the two measurements mean different things by it:
  // records for a chirp, points for a stepped sweep. Decided by the frame's own origin, so one
  // arriving while the other screen is open is still counted in its own units.
  if (stepped) {
    state.pointsMeasured.value = frame.taken
    state.pointCount.value = frame.total
  } else {
    state.averagesTaken.value = frame.taken
    state.averageCount.value = frame.total
  }

  // A chirp's first frame (0 taken) is sent before the record its stimulus change throws away, so
  // timing from it would charge that record to the first average; its rate starts at record 1. A
  // stepped run's 0 is sent once the probes are done, at the first point, and is a fair start.
  if (stepped || frame.taken >= 1) state.remaining.point(frame.taken)
}

export function useFrequencyResponse() {
  return {
    target,
    running,
    phase,
    continuous,
    passesCompleted,
    averagesTaken,
    averageCount,
    generatorAmpDbv,
    binHz,
    sampleRateHz,
    fftSize,
    latencySamples,
    error,
    warning,
    floored,
    traces,
    previews,
    progressLabel,
    remainingLabel,
    pointsMeasured,
    pointCount,
    phaseKind,
    rightChannelIsReference,
    driftResidual,
    reference,
    phaseAvailable,

    trace: (kind: ResponseTraceKindName) => traces.value.find((t) => t.kind === kind) ?? null,

    ingestTrace,
    ingestProgress,
    ingestPreview,

    /**
     * Points this measurement at one of the two runners. Set from the selected measurement kind, and
     * before `refresh()` — the verbs below all read it, so a target left stale would poll one
     * runner's status into the other one's screen.
     */
    setTarget(next: ResponseTarget) {
      target.value = next
    },

    async refresh() {
      applyStatus(active.value, await statusFor(target.value))
    },

    /**
     * Clears the previous curves locally the moment a run starts, rather than waiting for the new
     * ones: a chart still showing the last measurement while a new one is under way reads as though
     * nothing is happening.
     *
     * Pinned to the chirp's own state rather than the active one — this verb is kind-specific, so it
     * must not depend on `target` having been set first.
     */
    async start(req: FrequencyResponseStartRequest) {
      const state = states.Chirp
      state.remaining.reset()
      state.error.value = null
      state.warning.value = null
      state.traces.value = []
      state.averagesTaken.value = 0
      state.passesCompleted.value = 0
      state.continuous.value = req.continuous
      state.running.value = true
      state.phase.value = ResponsePhase.Measuring

      // From the request just sent rather than waited for from the server: nothing polls status
      // during a run, so the panel would otherwise be gated on the previous run's settings.
      state.phaseKind.value = 'PerTrace'
      state.rightChannelIsReference.value = req.rightChannelIsReference

      try {
        const started = await api.startFrequencyResponse(req)
        state.binHz.value = started.binHz
        state.sampleRateHz.value = started.sampleRateHz
        state.fftSize.value = started.fftSize
        state.averageCount.value = started.averageCount
        return started
      } catch (e) {
        state.running.value = false
        state.phase.value = ResponsePhase.Failed
        state.error.value = e instanceof Error ? e.message : String(e)
        throw e
      }
    },

    /**
     * Starts a stepped-sine run. Clears the previous curves locally for the same reason `start`
     * does: a chart still showing the last measurement while a new one is under way reads as though
     * nothing is happening — and here that would last minutes.
     */
    async startStepped(req: SteppedResponseStartRequest) {
      const state = states.Stepped
      state.remaining.reset()
      state.error.value = null
      state.warning.value = null
      state.traces.value = []
      // With the curves: a preview left from the previous run is a capture of a DUT that may since
      // have been rewired, and the rail would show it for the minutes before the first new point.
      state.previews.value = []
      state.continuous.value = false
      state.passesCompleted.value = 0
      state.pointsMeasured.value = 0
      state.pointCount.value = 0
      state.running.value = true
      state.phase.value = ResponsePhase.Sweeping

      // Mirrors SteppedResponseRequest.PhaseKind: arg(L/R) is the same computation either way, and
      // what the reference switch changes is what the number means. Set locally for the same reason
      // as the chirp's above.
      state.phaseKind.value = !req.generateRight
        ? 'None'
        : req.rightChannelIsReference
          ? 'DutResponse'
          : 'ChannelDifference'
      state.rightChannelIsReference.value = req.rightChannelIsReference

      try {
        const started = await api.startSteppedResponse(req)
        state.sampleRateHz.value = started.sampleRateHz
        state.averageCount.value = started.averageCount
        state.pointCount.value = started.pointCount
        // An adaptive run's points differ by hundreds of times in cost -- see RemainingTracker.setWeights.
        state.remaining.setWeights(steppedPointWeights(
          started.frequenciesHz, started.sampleRateHz, started.averageCount,
          settleSecondsFor(useCaptureDelay().captureDelayMs.value), req.adaptiveResolution,
        ))
        return started
      } catch (e) {
        state.running.value = false
        state.phase.value = ResponsePhase.Failed
        state.error.value = e instanceof Error ? e.message : String(e)
        throw e
      }
    },

    /**
     * Starts a crosstalk run — the stepped verb's shape, on the crosstalk state. The point count is
     * the total over every pass, which is what the progress frames count in.
     */
    async startCrosstalk(req: CrosstalkStartRequest) {
      const state = states.Crosstalk
      state.remaining.reset()
      state.error.value = null
      state.warning.value = null
      state.floored.value = []
      state.traces.value = []
      state.continuous.value = false
      state.passesCompleted.value = 0
      state.pointsMeasured.value = 0
      state.pointCount.value = 0
      state.passCount.value = req.direction === 'Both' ? 2 : 1
      state.running.value = true
      state.phase.value = ResponsePhase.Sweeping
      state.phaseKind.value = 'None'
      state.rightChannelIsReference.value = false

      try {
        const started = await api.startCrosstalk(req)
        state.sampleRateHz.value = started.sampleRateHz
        state.averageCount.value = started.averageCount
        state.passCount.value = started.passCount
        state.pointCount.value = started.pointCount * started.passCount
        state.remaining.setWeights(steppedPointWeights(
          started.frequenciesHz, started.sampleRateHz, started.averageCount,
          settleSecondsFor(useCaptureDelay().captureDelayMs.value), req.adaptiveResolution, 'stepped', started.passCount,
        ))
        return started
      } catch (e) {
        state.running.value = false
        state.phase.value = ResponsePhase.Failed
        state.error.value = e instanceof Error ? e.message : String(e)
        throw e
      }
    },

    async cancel() {
      applyStatus(active.value, await cancelFor(target.value))
    },

    async clear() {
      applyStatus(active.value, await clearFor(target.value))
    },

    /**
     * Clears one named measurement rather than the selected one — App.vue's
     * `discardForeignLiveState`, which runs *before* the selection (and therefore `target`) moves,
     * precisely so nothing races the re-attach that follows it. See measurements/liveOwner.ts.
     */
    async clearTarget(t: ResponseTarget) {
      applyStatus(states[t], await clearFor(t))
    },

    /**
     * Hands one named runner the measurement now on screen, and applies the status it answers with
     * — the run it was holding is parked under the measurement that made it, and whatever the
     * arriving one had parked comes back. Named rather than acting on `target` for the same reason
     * `clearTarget` is: App.vue's `discardForeignLiveState` runs *before* the selection (and
     * therefore `target`) moves. See FrequencyResponseRunner.SwitchOwner.
     */
    async switchOwner(t: ResponseTarget, owner: string | null) {
      applyStatus(states[t], await ownerFor(t, owner))
    },

    /**
     * Re-reads one named runner's status. The fallback when the owner call itself failed: the park
     * did not happen, so what the runner holds is still the outgoing measurement's, and showing it
     * is exactly what this screen did before parking existed.
     */
    async refreshTarget(t: ResponseTarget) {
      applyStatus(states[t], await statusFor(t))
    },
  }
}

function statusFor(t: ResponseTarget) {
  switch (t) {
    case 'Stepped':
      return api.getSteppedResponseStatus()
    case 'Crosstalk':
      return api.getCrosstalkStatus()
    default:
      return api.getFrequencyResponseStatus()
  }
}

function cancelFor(t: ResponseTarget) {
  switch (t) {
    case 'Stepped':
      return api.cancelSteppedResponse()
    case 'Crosstalk':
      return api.cancelCrosstalk()
    default:
      return api.cancelFrequencyResponse()
  }
}

function clearFor(t: ResponseTarget) {
  switch (t) {
    case 'Stepped':
      return api.clearSteppedResponse()
    case 'Crosstalk':
      return api.clearCrosstalk()
    default:
      return api.clearFrequencyResponse()
  }
}

function ownerFor(t: ResponseTarget, owner: string | null) {
  switch (t) {
    case 'Stepped':
      return api.setSteppedResponseOwner(owner)
    case 'Crosstalk':
      return api.setCrosstalkOwner(owner)
    default:
      return api.setFrequencyResponseOwner(owner)
  }
}
