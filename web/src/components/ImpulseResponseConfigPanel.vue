<script setup lang="ts">
import { clampNumberField } from '../numberField'
import { computed, nextTick, reactive, watch } from 'vue'
import {
  IMPULSE_GATE_WINDOWS,
  IMPULSE_REFERENCE_MODES,
  RESPONSE_RESOLUTIONS,
  RESPONSE_SMOOTHING,
  RESPONSE_SPANS_HZ,
  type DriftResidualJson,
  type ReferenceChannelJson,
  type ImpulseReferenceModeName,
  type ImpulseResponseParameters,
  type ImpulseResponseStartRequest,
  type ResponseStimulusName,
  type SweepLevelMode,
  type SweepLevelUnit,
  type WindowType,
} from '../api/client'
import {
  activeLevel,
  applyStoredLevel,
  createLevelForm,
  isPowerMode as modeIsPower,
  levelAboveCeiling,
  levelByModeOf,
  levelInvalid,
  levelTargetVolt,
  POWER_LEVEL_UNITS,
  setLevelUnit,
  setLevelValue,
} from '../measurements/levelMode'
import { useImpulseResponse } from '../composables/useImpulseResponse'
import {
  RESPONSE_STIMULI,
  extractsHarmonics,
  readStimulus,
  stimulusNotice,
  usesChirpStart,
  usesNoiseCutoff,
} from '../measurements/responseStimulus'
import {
  clockDriftCorrectionLabel,
  clockDriftCorrectionNotice,
  clockDriftFreshnessNotice,
  twoClocksNotice,
  offersClockDriftCorrection,
  readClockDriftCorrection,
  sendsClockDriftCorrection,
} from '../measurements/clockDriftCorrection'
import { referenceChannelNote, referenceChannelWarning } from '../measurements/referenceChannel'
import { useLoadOhms } from '../composables/useLoadOhms'
import { sampleRateForSpan, spanFallback, supportedSpans } from '../supportedSpans'
import { STEPPED_SINE_ALTERNATIVE, mixedRatePairNotice } from '../measurements/ratePairing'
import { chirpEndHz as sweepEndHz } from '../measurements/stimulusCeiling'
import { stimulusFloorNotice } from '../stimulusFloor'
import { impulseGateBoundsMs } from '../measurements/impulseGate'
import { useProjects } from '../composables/useProjects'
import CollapsibleSection from './CollapsibleSection.vue'
import RailItemPortal from './RailItemPortal.vue'
import { MAX_AVERAGE_COUNT, averageCountError } from '../measurements/averaging'
import EstimateBadge from './EstimateBadge.vue'
import { useCaptureDelay } from '../composables/useCaptureDelay'
import { broadbandRunSeconds } from '../sweep/estimate'
import { vFrequency } from '../directives/frequency'

const props = defineProps<{
  running: boolean
  /** The connected analyzer's lowest usable stimulus frequency, in Hz; 0 on one with no floor. */
  minStimulusFrequencyHz?: number
  /**
   * The analyzer's output ranges in dBV, whose widest is the highest level its generator can play
   * -- the bench's own ceiling, refused here as the server refuses it (GeneratorCeiling).
   */
  outputRangesDbv?: readonly number[] | null
  /**
   * The bench's measured clock drift in ppm, or null when no measurement here can be corrected for
   * it — the frequency-response panel takes the same pair, from the same place, and the two read
   * one shared module so they cannot differ about whether a run is corrected.
   */
  clockDriftPpm?: number | null
  /**
   * Whether the bench runs on two clocks. Distinct from clockDriftPpm being null, which is also the
   * answer for a bench with one clock and for a figure too small to correct — only a bench with two
   * is worth a line about what to do.
   */
  benchHasTwoClocks?: boolean
  /** When that figure was measured, ISO-8601. Only for the caption. */
  clockDriftMeasuredUtc?: string | null
  /**
   * How much clock drift the run on screen still shows, off its own reference channel — the
   * staleness detector. Null where the reading could not be made; see
   * measurements/clockDriftCorrection.ts for what is done with it, and
   * `ResponseCaptureSupport.EstimateDriftResidual` for the conditions it needs.
   */
  driftResidual?: DriftResidualJson | null
  /**
   * What the reference input was carrying on the run on screen. The panel offers the reference
   * ticked by default, and nothing used to check that anything was connected to it — see
   * measurements/referenceChannel.ts.
   */
  reference?: ReferenceChannelJson | null
  /**
   * The rates this bench can both capture and *play a stimulus at*, which is what decides the
   * spans below: a span is analysed to Nyquist, so it names a sample rate, and this measurement
   * plays a chirp or a noise sequence at that rate. Not the bare capture ladder -- a QA403 with
   * the 384 kHz opt-in captures there and cannot drive its generator there, so the 192 kHz span
   * would be offered and then refused. See supportedSpans.ts and DeviceSessionService.
   * StimulusSampleRatesHz.
   */
  stimulusSampleRatesHz?: number[] | null
  /**
   * The rate the generating half is pinned to, or 0 where it follows the capture rate. Only a split
   * has one, and only a split can therefore be in two rate families at once — see
   * measurements/ratePairing.ts.
   */
  generatorRateOverrideHz?: number | null
}>()
const emit = defineEmits<{ (e: 'capture-reference'): void }>()

/**
 * Only the spans this analyzer can actually run — a span implies a sample rate. See
 * supportedSpans.ts, and the note there about this panel having iterated the full list until
 * 2026-11-14.
 */
const availableSpans = computed(() => supportedSpans(RESPONSE_SPANS_HZ, props.stimulusSampleRatesHz))

const { types, currentTypeId, markDirty } = useProjects()
const { references } = useImpulseResponse()

// Shared with the FFT view's power readouts and the other config panels rather than a second field
// that could disagree with them.
const { loadOhms } = useLoadOhms()

const LEVEL_MODES: { value: SweepLevelMode; label: string }[] = [
  { value: 'GeneratorVoltage', label: 'Input voltage' },
  { value: 'OutputVoltage', label: 'Output voltage' },
  { value: 'OutputPower', label: 'Output power' },
]

/**
 * This panel's own order, mV first, kept from the previous app's dialog. The power mode's units
 * come from measurements/levelMode.ts, which is also what validates a unit against its mode.
 */
const VOLTAGE_UNITS: { value: SweepLevelUnit; label: string }[] = [
  { value: 'MilliVolt', label: 'mV' },
  { value: 'Volt', label: 'V' },
  { value: 'Dbv', label: 'dBV' },
]

/**
 * Kept in step with `MeasurementSaveService.DefaultImpulseResponseParametersJson`.
 *
 * <p><b>Asked for in these numbers</b> (Joost, 2026-10-24): Pink PN, the widest span, 0.73 Hz bins
 * and four averages. Note what the span costs the decay charts, which is not visible from here:
 * every CSD setting is in <em>samples</em>, so at 96 kHz — i.e. a 192 kHz rate — the 256-point
 * transform `DEFAULT_CSD_ANALYSIS` opens on is a 1.33 ms window resolving 750 Hz, where at 48 kHz
 * the same number is 5.33 ms and 188 Hz. The panel prints both figures beside the field.</p>
 */
const form = reactive({
  frequencySpanHz: 96000 as number,
  resolutionMultiplier: 2,
  /** The level mode and the figure each mode was last set to — see measurements/levelMode.ts. */
  level: createLevelForm({ mode: 'OutputVoltage' }),
  smoothingDenominator: 24,
  averageCount: 4,
  referenceMode: 'None' as ImpulseReferenceModeName,
  referenceCalibrationId: null as number | null,
  gatePreMs: 1,
  gatePostMs: 20,
  gateWindow: 'Hann' as WindowType,
  extractHarmonics: true,
  maxHarmonicOrder: 5,
  chirpStartHz: 2,
  /** What to play. Pink PN, which is what ARTA recommends for acoustic work and opens on. */
  stimulus: 'PinkNoise' as ResponseStimulusName,
  noiseCutoffHz: 5,
  /**
   * On where a figure exists — see measurements/clockDriftCorrection.ts. Note this screen opens on
   * pink noise, which carries no ramp, so the box is hidden until the sweep is picked.
   */
  correctClockDrift: true,
})

/** The one line under the stimulus dropdown, naming what the choice costs. See responseStimulus.ts. */
const stimulusHint = computed(() => stimulusNotice(form.stimulus))

// A span the analyzer cannot run must not be left sitting in the form: the server refuses that run,
// and a panel holding a value it will be refused for is a worse way to find out.
watch(availableSpans, (spans) => {
  const fallback = spanFallback(form.frequencySpanHz, spans)
  if (fallback !== null) form.frequencySpanHz = fallback
})

const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

// Suppresses the dirty watcher while applyStoredParams writes the form — loading a type's saved
// settings is the opposite of an unsaved edit.
let restoring = false

function applyStoredParams(paramsJson: string) {
  let stored: Partial<ImpulseResponseParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<ImpulseResponseParameters>
  } catch {
    return
  }

  // Guarded field by field rather than Object.assign'd: another kind's params_json parses fine and
  // would otherwise overwrite the form with undefined.
  restoring = true
  if (typeof stored.frequencySpanHz === 'number') form.frequencySpanHz = stored.frequencySpanHz
  if (typeof stored.resolutionMultiplier === 'number') form.resolutionMultiplier = stored.resolutionMultiplier
  // Mode, the selected mode's own value and unit, and the memory of the other two modes — all four
  // in one place, because which of them a stored row carries depends on when it was written.
  applyStoredLevel(form.level, stored)
  if (typeof stored.smoothingDenominator === 'number') form.smoothingDenominator = stored.smoothingDenominator
  if (typeof stored.averageCount === 'number') form.averageCount = stored.averageCount
  if (stored.referenceMode) form.referenceMode = stored.referenceMode
  form.referenceCalibrationId = typeof stored.referenceCalibrationId === 'number' ? stored.referenceCalibrationId : null
  if (typeof stored.gatePreMs === 'number') form.gatePreMs = stored.gatePreMs
  if (typeof stored.gatePostMs === 'number') form.gatePostMs = stored.gatePostMs
  if (stored.gateWindow) form.gateWindow = stored.gateWindow
  if (typeof stored.extractHarmonics === 'boolean') form.extractHarmonics = stored.extractHarmonics
  if (typeof stored.maxHarmonicOrder === 'number') form.maxHarmonicOrder = stored.maxHarmonicOrder
  if (typeof stored.chirpStartHz === 'number') form.chirpStartHz = stored.chirpStartHz
  // Absent on a type saved before the stimulus was a choice, where the sweep is what it played.
  form.stimulus = readStimulus(stored.stimulus)
  if (typeof stored.noiseCutoffHz === 'number') form.noiseCutoffHz = stored.noiseCutoffHz
  // Absent reads as *on*, unlike most of these — clockDriftCorrection.ts carries why.
  form.correctClockDrift = readClockDriftCorrection(stored.correctClockDrift)
  if (typeof stored.loadOhms === 'number' && stored.loadOhms > 0) loadOhms.value = stored.loadOhms

  void nextTick(() => {
    restoring = false
  })
}

watch(
  () => currentType.value?.paramsJson,
  (paramsJson) => {
    if (paramsJson) applyStoredParams(paramsJson)
  },
  { immediate: true },
)

watch(
  [form, loadOhms],
  () => {
    if (!restoring) markDirty()
  },
  { deep: true },
)

const isPowerMode = computed(() => modeIsPower(form.level.mode))
const solvesLevel = computed(() => form.level.mode !== 'GeneratorVoltage')

/**
 * The level box and its unit dropdown, both reading and writing the *selected* mode's own slot — a
 * writable computed rather than a direct field binding, because which field that is depends on the
 * mode, and so does the list of units the dropdown offers.
 */
const levelValue = computed({
  get: () => activeLevel(form.level).value,
  set: (value: number) => setLevelValue(form.level, value),
})
const levelUnit = computed({
  get: () => activeLevel(form.level).unit,
  set: (unit) => setLevelUnit(form.level, unit),
})
const levelUnits = computed(() => (isPowerMode.value ? POWER_LEVEL_UNITS : VOLTAGE_UNITS))
const usesStoredLoopback = computed(() => form.referenceMode === 'StoredLoopback')

const sampleRateHz = computed(() => form.frequencySpanHz * 2)

/** Mirrors `ImpulseResponseRequest.FftSize`, which delegates to the frequency response's. */
const fftSize = computed(() => Math.round(sampleRateHz.value / (48000 / 32768)) * form.resolutionMultiplier)

const binHz = computed(() => sampleRateHz.value / fftSize.value)

const recordSeconds = computed(() => fftSize.value / sampleRateHz.value)

/**
 * The clock-drift correction, offered only where it can act: a bench with a figure, playing the
 * sweep. Shared with the frequency-response panel through
 * measurements/clockDriftCorrection.ts — the two screens are the same measurement at two ends.
 */
const offersDriftCorrection = computed(() =>
  offersClockDriftCorrection(props.clockDriftPpm, form.stimulus),
)

const driftCorrectionLabel = computed(() => clockDriftCorrectionLabel(props.clockDriftPpm))

const driftCorrectionNotice = computed(() =>
  clockDriftCorrectionNotice(
    props.clockDriftPpm,
    sampleRateHz.value,
    fftSize.value,
    props.clockDriftMeasuredUtc,
  ),
)

/**
 * The one line under the correction: what this run measured about the stored figure if it could
 * measure anything, and the calendar otherwise. Rendered whether or not the checkbox is — a bench
 * that has never run the drift test has no checkbox and is exactly the bench most worth telling
 * that its measurement is carrying a ramp.
 */
const driftFreshness = computed(() =>
  clockDriftFreshnessNotice(props.driftResidual, props.clockDriftMeasuredUtc),
)

/** What to do about two clocks when there is no figure to correct with. */
const twoClocks = computed(() =>
  twoClocksNotice(
    props.benchHasTwoClocks,
    props.clockDriftPpm,
    form.referenceMode === 'RightChannel',
  ),
)

/**
 * Whether the reference input is carrying one. Amber when it is not, which is the case this
 * exists for: the box above is ticked by default, and a bench with one channel wired has nothing
 * on that input at all.
 */
const referenceWarning = computed(() => referenceChannelWarning(props.reference))

/** And the quiet confirmation, so a reader learns what good looks like before it goes bad. */
const referenceNote = computed(() => referenceChannelNote(props.reference))

/** The frequency response's notice: the server raises the start on an AC-coupled analyzer. See stimulusFloor.ts. */
const floorNotice = computed(() =>
  stimulusFloorNotice(form.chirpStartHz, props.minStimulusFrequencyHz, usesChirpStart(form.stimulus)),
)

/** Where the sweep ends: 0.98 of Nyquist, or lower on a split bench whose generator is the slower half. */
const chirpEndHz = computed(() => sweepEndHz(sampleRateHz.value, props.generatorRateOverrideHz))

/**
 * The highest output frequency a harmonic can be read at, which is <b>not</b> simply the sweep's
 * end: above about this fraction of the sample rate what a curve would report is the analyzer's own
 * anti-alias roll-off rather than the DUT. Mirrors
 * `HarmonicPacketExtractor.AntiAliasNyquistFraction`, and it has to — a panel that promised H5 up to
 * the sweep's top over five would name a frequency the chart then refuses to draw to.
 */
const harmonicCeilingHz = computed(() => Math.min(chirpEndHz.value, 0.45 * sampleRateHz.value))

/**
 * The widest gate the stimulus allows — for a sweep half way back to the second-harmonic packet,
 * for noise (which makes no packets) the whole period less a sample, and forward to half the period
 * either way. Mirrors the server's `ImpulseResponseRequest.SweepGate` through `impulseGateBoundsMs`.
 *
 * This is the *other* gate: it exists to delete the DUT's harmonic distortion packets, and the gate
 * below is always a subset of it. Exceeding it would keep the distortion the sweep gate is there to
 * remove, which is why the server refuses rather than clamping.
 */
const maxGatePreMs = computed(
  () => impulseGateBoundsMs(form.stimulus, fftSize.value, sampleRateHz.value, form.chirpStartHz, chirpEndHz.value).preMs,
)

const maxGatePostMs = computed(
  () => impulseGateBoundsMs(form.stimulus, fftSize.value, sampleRateHz.value, form.chirpStartHz, chirpEndHz.value).postMs,
)

/**
 * What the gate's length means for the gated magnitude. The single most important number on this
 * panel: a 5 ms gate says nothing below 200 Hz, however convincing the curve looks down there.
 */
const gateResolutionHz = computed(() => 1000 / (form.gatePreMs + form.gatePostMs))

/** How far a reflection can be from the impulse and still fall inside the gate. */
const gateReachMetres = computed(() => (form.gatePostMs / 1000) * 343)

/**
 * Roughly how long one pass takes -- broadbandRunSeconds in sweep/estimate.ts, which counts the
 * probes, the record thrown away after the stimulus change and the capture delay paid at it.
 */
const { captureDelayMs } = useCaptureDelay()
const estimatedSeconds = computed(() =>
  broadbandRunSeconds({
    sampleRateHz: sampleRateHz.value,
    fftSize: fftSize.value,
    averageCount: form.averageCount,
    settleSeconds: 0.065 + captureDelayMs.value / 1000,
    outputReferred: solvesLevel.value,
    alignedChirp: (props.benchHasTwoClocks ?? false) && usesChirpStart(form.stimulus),
  }),
)

const targetVolt = computed(() => levelTargetVolt(form.level, loadOhms.value))
const targetDbv = computed(() => (targetVolt.value > 0 ? 20 * Math.log10(targetVolt.value) : Number.NaN))

const selectedReference = computed(() =>
  references.value.find((r) => r.id === form.referenceCalibrationId) ?? null,
)

/**
 * The measurement names a calibration this bench does not have. That is what an *imported*
 * measurement looks like: `referenceCalibrationId` is a row id in the configuration database of the
 * bench that set it up, so on any other bench it names a different calibration or none. The stored
 * results are unaffected — the runner divided the calibration out before writing them — it is only
 * running this measurement again that needs one picked here.
 *
 * Without this the selector simply reads "— none —" and nothing says why, which is the difference
 * between a setting to make and a setting that looks lost.
 */
const referenceNotOnThisBench = computed(
  () => usesStoredLoopback.value && form.referenceCalibrationId !== null && selectedReference.value === null,
)

/** A calibration describes filters at one sample rate; using it at another is refused rather than resampled. */
const referenceRateMismatch = computed(
  () => selectedReference.value !== null && Math.abs(selectedReference.value.sampleRateHz - sampleRateHz.value) > 0.5,
)

/**
 * Why the run is refused, one message per settings section, so it is shown beside the control that
 * is wrong rather than at the bottom of whichever section happens to be last.
 *
 * <p>It <em>was</em> one message at the foot of the Harmonics section, which worked only for as long
 * as that section always existed. It stopped existing for a noise stimulus on 2026-10-24, and since
 * Pink PN is also what a new measurement opens on, the commonest way to reach a refused run — a
 * gate of 0 ms — disabled RUN, SINGLE and STOP and said nothing at all. Reported the next day.
 * Keeping a message inside a conditional section is the mistake; each of these lives in a section
 * that is always rendered.</p>
 */
/**
 * Why this bench's two clocks cannot carry a periodic stimulus, or null when they can. Every
 * stimulus this screen offers has a period, so a mixed-family rate pairing refuses the whole
 * measurement. See measurements/ratePairing.ts.
 */
const ratePairProblem = computed(() =>
  mixedRatePairNotice({
    generatorRateHz: props.generatorRateOverrideHz,
    captureRateHz: sampleRateForSpan(form.frequencySpanHz),
    alternative: STEPPED_SINE_ALTERNATIVE,
  }),
)

const measurementProblem = computed<string | null>(() => {
  if (ratePairProblem.value) return ratePairProblem.value
  const levelProblem = levelInvalid(form.level, loadOhms.value) ?? levelAboveCeiling(form.level, props.outputRangesDbv)
  if (levelProblem) return levelProblem
  const averages = averageCountError(form.averageCount)
  if (averages) return averages

  // Only where the sweep is what is played: a start frequency left over from a chirp must not refuse
  // a noise run that never reads it, and its control is not even shown then.
  if (usesChirpStart(form.stimulus)) {
    if (!Number.isFinite(form.chirpStartHz) || form.chirpStartHz < 0.5 || form.chirpStartHz > 1000)
      return 'Chirp start must be between 0.5 and 1000 Hz.'
    if (form.chirpStartHz >= chirpEndHz.value / 10) return 'Chirp start must be at least a decade below where the sweep ends.'
  }

  if (usesNoiseCutoff(form.stimulus) && (!Number.isFinite(form.noiseCutoffHz) || form.noiseCutoffHz < 1 || form.noiseCutoffHz > 1000))
    return 'The noise cut-off must be between 1 and 1000 Hz.'

  return null
})

const gateProblem = computed<string | null>(() => {
  if (!(form.gatePreMs > 0)) return 'The gate must keep something before the impulse.'
  if (!(form.gatePostMs > 0)) return 'The gate must keep something after the impulse.'
  if (form.gatePreMs > maxGatePreMs.value)
    return `At this resolution the gate can keep at most ${maxGatePreMs.value.toFixed(2)} ms before the impulse.`
  if (form.gatePostMs > maxGatePostMs.value)
    return `At this resolution the gate can keep at most ${maxGatePostMs.value.toFixed(0)} ms after the impulse.`
  return null
})

const referenceProblem = computed<string | null>(() => {
  if (usesStoredLoopback.value && form.referenceCalibrationId === null)
    return 'Pick a loopback calibration, or capture one.'
  if (referenceNotOnThisBench.value)
    return 'The loopback calibration this measurement was set up with is not on this bench. Pick one, or capture a new one.'
  if (referenceRateMismatch.value)
    return `That calibration was taken at ${(selectedReference.value!.sampleRateHz / 1000).toFixed(0)} kHz and cannot be used at ${(sampleRateHz.value / 1000).toFixed(0)} kHz.`
  return null
})

/** The three together, in the order they are read, for the callers that only ask whether it can run. */
const invalid = computed<string | null>(
  () => measurementProblem.value ?? gateProblem.value ?? referenceProblem.value,
)

/**
 * The form as an `ImpulseResponseParameters`, for `measurement_type.params_json`. Every field the
 * record declares is written: the server's deserializer binds constructor parameters and treats a
 * missing one as an error, so a partial object fails to load rather than falling back.
 */
function buildParamsJson(): string {
  const parameters: ImpulseResponseParameters = {
    frequencySpanHz: form.frequencySpanHz,
    resolutionMultiplier: form.resolutionMultiplier,
    levelMode: form.level.mode,
    // The selected mode's pair is what this type is configured to run at; levelByMode beside it is
    // the memory of the two modes that are not selected.
    levelValue: activeLevel(form.level).value,
    levelUnit: activeLevel(form.level).unit,
    levelByMode: levelByModeOf(form.level),
    smoothingDenominator: form.smoothingDenominator,
    averageCount: form.averageCount,
    referenceMode: form.referenceMode,
    referenceCalibrationId: usesStoredLoopback.value ? form.referenceCalibrationId : null,
    gatePreMs: form.gatePreMs,
    gatePostMs: form.gatePostMs,
    gateWindow: form.gateWindow,
    extractHarmonics: form.extractHarmonics,
    maxHarmonicOrder: form.maxHarmonicOrder,
    chirpStartHz: form.chirpStartHz,
    stimulus: form.stimulus,
    noiseCutoffHz: form.noiseCutoffHz,
    loadOhms: loadOhms.value,
    correctClockDrift: form.correctClockDrift,
    generatorAmpDbv: null,
  }
  return JSON.stringify(parameters)
}

function buildRequest(continuous: boolean): ImpulseResponseStartRequest | null {
  if (invalid.value) return null

  return {
    frequencySpanHz: form.frequencySpanHz,
    resolutionMultiplier: form.resolutionMultiplier,
    levelMode: form.level.mode,
    levelValue: activeLevel(form.level).value,
    levelUnit: activeLevel(form.level).unit,
    smoothingDenominator: form.smoothingDenominator,
    averageCount: form.averageCount,
    referenceMode: form.referenceMode,
    referenceCalibrationId: usesStoredLoopback.value ? form.referenceCalibrationId : null,
    gatePreMs: form.gatePreMs,
    gatePostMs: form.gatePostMs,
    gateWindow: form.gateWindow,
    // Only the sweep can be asked for harmonic curves -- see responseStimulus.ts. Sent as false
    // rather than refused, so switching the stimulus cannot produce a request the server rejects.
    extractHarmonics: form.extractHarmonics && extractsHarmonics(form.stimulus),
    maxHarmonicOrder: form.maxHarmonicOrder,
    chirpStartHz: form.chirpStartHz,
    stimulus: form.stimulus,
    noiseCutoffHz: form.noiseCutoffHz,
    loadOhms: loadOhms.value,
    // Only ever asked for where it can be acted on, exactly as extractHarmonics is above.
    correctClockDrift: sendsClockDriftCorrection(form.correctClockDrift, form.stimulus),
    continuous,
  }
}

/** What the capture dialog should default to, so a calibration matches the run it will correct. */
function referenceCaptureDefaults() {
  return {
    frequencySpanHz: form.frequencySpanHz,
    resolutionMultiplier: form.resolutionMultiplier,
    chirpStartHz: form.chirpStartHz,
  }
}

/**
 * Selects a calibration by id and switches the mode to use it. Called after one is captured: going
 * to the trouble of patching the cables and capturing is the whole statement of intent, and leaving
 * the picker on 'none' afterwards would make the next run silently ignore it.
 */
function selectReference(id: number) {
  form.referenceMode = 'StoredLoopback'
  form.referenceCalibrationId = id
}

defineExpose({ buildRequest, invalid, buildParamsJson, referenceCaptureDefaults, selectReference })
</script>

<template>
  <CollapsibleSection title="Measurement settings">
    <label
      class="tb-field"
      title="Input voltage drives the generator at the level you enter. Output voltage and output power probe the DUT first and set the generator so this much comes back out."
    >
      Set generator by
      <select
        v-model="form.level.mode"
        :disabled="running"
        class="tb-input"
      >
        <option v-for="mode in LEVEL_MODES" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
      </select>
    </label>

    <div class="grid grid-cols-[2fr_1fr] gap-2.5">
      <label class="tb-field">
        {{ isPowerMode ? 'Power' : 'Amplitude' }}
        <input
          v-model.number="levelValue"
          type="number"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
      <!-- Shown for every mode: the power mode offers W and mW where the two voltage modes offer
           dBV, V and mV, and each mode remembers which of its own it was last set in. -->
      <label class="tb-field">
        <span class="invisible">Unit</span>
        <select
          v-model="levelUnit"
          :disabled="running"
          class="tb-input"
        >
          <option v-for="unit in levelUnits" :key="unit.value" :value="unit.value">{{ unit.label }}</option>
        </select>
      </label>
    </div>

    <label v-if="isPowerMode" class="tb-field" title="Amplifier load: V = sqrt(P x R).">
      Load (Ω)
      <input
        v-model.number="loadOhms"
        type="number"
        step="any"
        min="0.1"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <label
      class="tb-field"
      title="The highest frequency measured. The sample rate is twice this, so a wider span costs no extra time — only resolution does."
    >
      Frequency span (Hz)
      <select
        v-model.number="form.frequencySpanHz"
        :disabled="running"
        class="tb-input"
      >
        <option v-for="span in availableSpans" :key="span" :value="span">{{ span }}</option>
      </select>
    </label>

    <label
      class="tb-field"
      title="Sweep length, and so how far apart the harmonic distortion packets land in the impulse response. A longer sweep allows a wider gate."
    >
      Resolution (Hz)
      <select
        v-model.number="form.resolutionMultiplier"
        :disabled="running"
        class="tb-input"
      >
        <option v-for="option in RESPONSE_RESOLUTIONS" :key="option.multiplier" :value="option.multiplier">
          {{ option.label }}
        </option>
      </select>
    </label>

    <label
      class="tb-field"
      title="What to play. The sweep is the only one that separates the DUT's distortion out, which is what the harmonic curves below are read from; the PN sequences are periodic noise over exactly one record, and are ARTA's own."
    >
      Signal
      <select v-model="form.stimulus" :disabled="running" class="tb-input">
        <option v-for="option in RESPONSE_STIMULI" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <span v-if="stimulusHint" class="text-[10px] text-neutral-500 dark:text-neutral-400">{{ stimulusHint }}</span>
    </label>

    <!-- Said before the run as well as after it: the server raises the start and says so on the
         run's warning line. See stimulusFloor.ts. -->
    <p
      v-if="floorNotice"
      class="rounded-lg border border-amber-300 px-2 py-1.5 text-[12px] text-amber-900 dark:border-amber-700/60 dark:text-amber-200"
    >
      {{ floorNotice }}
    </p>

    <label
      v-if="usesChirpStart(form.stimulus)"
      class="tb-field"
      title="Where the sweep starts. The reported band starts 25% above this value."
    >
      Chirp start (Hz)
      <input v-frequency
        v-model.number="form.chirpStartHz"
        type="text"
        min="0.5"
        max="1000"
        step="0.5"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <label
      v-else-if="usesNoiseCutoff(form.stimulus)"
      class="tb-field"
      title="Where the sequence stops rising towards DC: flat below, its own slope above. Pure 1/f keeps climbing all the way down, which is spent DAC headroom and DC into whatever is being driven."
    >
      Noise cut-off (Hz)
      <input v-frequency
        v-model.number="form.noiseCutoffHz"
        type="text"
        min="1"
        max="1000"
        step="1"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <label class="tb-field" title="How many sweeps to average. Coherence is only meaningful from two upward.">
      Averages
      <input
        v-model.number="form.averageCount"
        type="number"
        min="1"
        :max="MAX_AVERAGE_COUNT"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <label
      v-if="offersDriftCorrection"
      class="tb-check-row"
      title="Two cards are two crystals, so the capture is a very slightly time-scaled copy of what was played — which a sweep reads as a delay that grows with frequency, i.e. as the DUT's own phase and group delay, and which smears the impulse. This removes that ramp using the figure the Clock drift test measured on this bench. Magnitudes are untouched."
    >
      <input v-model="form.correctClockDrift" type="checkbox" :disabled="running" class="tb-check" />
      {{ driftCorrectionLabel }}
    </label>
    <p
      v-if="offersDriftCorrection && driftCorrectionNotice"
      class="text-[10px] leading-snug text-neutral-500 dark:text-neutral-400"
    >
      {{ driftCorrectionNotice }}
    </p>
    <p
      v-if="driftFreshness"
      class="text-[10px] leading-snug"
      :class="driftFreshness.tone === 'warn'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-neutral-500 dark:text-neutral-400'"
    >
      {{ driftFreshness.text }}
    </p>
    <!-- And the bench that has neither a correction nor a line about one: two clocks, never
         measured. See twoClocksNotice for why it names the reference first. -->
    <p
      v-if="twoClocks"
      class="text-[10px] leading-snug"
      :class="twoClocks.tone === 'warn'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-neutral-500 dark:text-neutral-400'"
    >
      {{ twoClocks.text }}
    </p>

    <template #footer>
      <span class="leading-snug">
        Analysis {{ (sampleRateHz / 1000).toFixed(0) }} kHz · {{ fftSize }} pts · {{ binHz.toFixed(2) }} Hz/bin ·
        {{ recordSeconds.toFixed(2) }} s/record
      </span>
      <span v-if="isPowerMode && targetVolt > 0">
        Target {{ targetVolt.toFixed(3) }} V rms into {{ loadOhms }} Ω ({{ targetDbv.toFixed(2) }} dBV)
      </span>
      <div class="flex flex-wrap items-center gap-2">
        <EstimateBadge kind="time" title="Roughly how long one pass will take.">≈ {{ estimatedSeconds.toFixed(1) }} s</EstimateBadge>
      </div>
    </template>
    <p v-if="measurementProblem" class="text-[11px] text-red-600 dark:text-red-400">{{ measurementProblem }}</p>

  </CollapsibleSection>

  <RailItemPortal item="gate">
    <CollapsibleSection title="Gate">
      <p class="text-[11px] text-neutral-500 dark:text-neutral-400">
        How much of the impulse response to keep either side of the peak. Everything outside it —
        room reflections, a loudspeaker's surroundings — is cut, and with it every frequency the
        remaining window is too short to resolve.
      </p>

      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field" title="Kept before the impulse. A band-limited impulse rings before itself, so this is not zero.">
          Before (ms)
          <input
            v-model.number="form.gatePreMs"
            type="number"
            min="0.05"
            step="0.05"
            :disabled="running"
            class="tb-input"
          />
        </label>
        <label class="tb-field" title="Kept after the impulse. This is what decides the lowest frequency the gated response can describe.">
          After (ms)
          <input
            v-model.number="form.gatePostMs"
            type="number"
            step="0.5"
            :disabled="running"
            @change="form.gatePostMs = clampNumberField(form.gatePostMs, 0.1)"
            class="tb-input"
          />
        </label>
      </div>

      <label
        class="tb-field"
        title="How the gate's edges are tapered. Rectangular is a bare cut, which is what you want when isolating a reflection exactly; the tapered windows trade a little time resolution for less ringing across the spectrum."
      >
        Gate window
        <select
          v-model="form.gateWindow"
          :disabled="running"
          class="tb-input"
        >
          <option v-for="option in IMPULSE_GATE_WINDOWS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>

      <label class="tb-field" title="Smoothing applied to the gated magnitude curve.">
        Smoothing
        <select
          v-model.number="form.smoothingDenominator"
          :disabled="running"
          class="tb-input"
        >
          <option v-for="option in RESPONSE_SMOOTHING" :key="option.denominator" :value="option.denominator">
            {{ option.label }}
          </option>
        </select>
      </label>

      <template #footer>
        <span class="leading-snug">
          Reflections out to {{ gateReachMetres.toFixed(2) }} m of extra path are inside the gate ·
          widest here: {{ maxGatePreMs.toFixed(2) }} / {{ maxGatePostMs.toFixed(0) }} ms
        </span>
        <!-- The number this whole panel exists to make visible. A gated response drawn below its own
             resolution limit looks perfectly convincing and means nothing. -->
        <span class="font-medium text-amber-700 dark:text-amber-500">
          Nothing below ≈{{ gateResolutionHz.toFixed(0) }} Hz is real at this gate length.
        </span>
      </template>
      <p v-if="gateProblem" class="text-[11px] text-red-600 dark:text-red-400">{{ gateProblem }}</p>

    </CollapsibleSection>
  </RailItemPortal>

  <RailItemPortal item="reference">
    <CollapsibleSection title="Reference">
      <label class="tb-field" title="What the captured response is divided by, which decides what the result is a response OF.">
        Divide by
        <select
          v-model="form.referenceMode"
          :disabled="running"
          class="tb-input"
        >
          <option v-for="mode in IMPULSE_REFERENCE_MODES" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
        </select>
      </label>

      <template v-if="usesStoredLoopback">
        <label class="tb-field">
          Calibration
          <select
            v-model.number="form.referenceCalibrationId"
            :disabled="running"
            class="tb-input"
          >
            <option :value="null">— none —</option>
            <option v-for="reference in references" :key="reference.id" :value="reference.id">
              {{ reference.name }} ({{ (reference.sampleRateHz / 1000).toFixed(0) }} kHz)
            </option>
          </select>
        </label>
        <p v-if="referenceNotOnThisBench" class="text-[11.5px] text-amber-700 dark:text-amber-400">
          The loopback calibration this measurement was set up with is not on this bench — a
          calibration belongs to the analyzer that took it and does not travel with an imported
          measurement. Any stored results are already corrected; pick a calibration here, or capture
          one, before running it again.
        </p>
        <button
          type="button"
          :disabled="running"
          class="rounded border px-2 py-1 text-xs disabled:opacity-50 btn-action"
          @click="emit('capture-reference')"
        >
          Capture new loopback…
        </button>
      </template>

      <p class="text-[11px] text-neutral-500 dark:text-neutral-400">
        <template v-if="form.referenceMode === 'None'">
          The result includes the analyzer's own converters and filters.
        </template>
        <template v-else-if="form.referenceMode === 'RightChannel'">
          Feed the same signal to the right input. Cancels the generator and the cabling, and makes the
          reported delay the DUT's own — but nothing on the ADC side.
        </template>
        <template v-else>
          Divides out the analyzer's own response, measured through a straight wire. Matters most at the
          band edges, where the anti-alias filter would otherwise read as DUT roll-off.
        </template>
      </p>
      <p
        v-if="referenceWarning"
        class="text-[10px] leading-snug text-amber-700 dark:text-amber-400"
      >
        {{ referenceWarning }}
      </p>
      <p
        v-else-if="referenceNote"
        class="text-[10px] leading-snug text-neutral-500 dark:text-neutral-400"
      >
        {{ referenceNote }}
      </p>
      <p v-if="referenceProblem" class="text-[11px] text-red-600 dark:text-red-400">{{ referenceProblem }}</p>

    </CollapsibleSection>
  </RailItemPortal>

  <CollapsibleSection v-if="extractsHarmonics(form.stimulus)" title="Harmonics">
    <label
      class="tb-check-row"
      title="Deconvolving a sweep recovers the DUT's harmonic distortion as separate packets ahead of the impulse. Reading them costs nothing extra — the measurement is already made."
    >
      <input v-model="form.extractHarmonics" type="checkbox" :disabled="running" />
      Extract harmonic distortion
    </label>

    <label v-if="form.extractHarmonics" class="tb-field" title="Highest order to read.">
      Up to
      <select
        v-model.number="form.maxHarmonicOrder"
        :disabled="running"
        class="tb-input"
      >
        <option v-for="order in [2, 3, 4, 5]" :key="order" :value="order">H{{ order }}</option>
      </select>
    </label>

    <p v-if="form.extractHarmonics" class="text-[11px] text-neutral-500 dark:text-neutral-400">
      Each curve stops at its own frequency: the k-th harmonic can only be seen for fundamentals up to
      {{ (harmonicCeilingHz / 1000).toFixed(1) }} kHz ÷ k, so H{{ form.maxHarmonicOrder }} ends at
      {{ (harmonicCeilingHz / form.maxHarmonicOrder / 1000).toFixed(2) }} kHz.
    </p>

  </CollapsibleSection>
</template>
