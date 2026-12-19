<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  RESPONSE_RESOLUTIONS,
  RESPONSE_SMOOTHING,
  RESPONSE_SPANS_HZ,
  type ImpedanceCableModeName,
  type ImpedanceCalibrationJson,
  type ImpedanceCalTargetName,
  type ImpedanceParameters,
  type ImpedanceStartRequest,
  type ImpedanceStimulusName,
  type SweepLevelUnit,
} from '../api/client'
import {
  adaptiveFftBounds,
  adaptiveFftSize,
  adaptiveSampleRateHz,
  fixedSweepAnalysis,
  formatDuration,
  steppedGridHz as steppedGridOf,
} from '../sweep/points'
import { broadbandRunSeconds, steppedImpedanceSeconds } from '../sweep/estimate'
import { useProjects } from '../composables/useProjects'
import { useCaptureDelay } from '../composables/useCaptureDelay'
import {
  MAX_AVERAGES,
  STIMULUS_DEFAULTS,
  defaultsByStimulus,
  readSettings,
  toStoredWithActive,
} from '../impedance/stimulusSettings'
import { useImpedance } from '../composables/useImpedance'
import { useImpedanceFixture } from '../composables/useImpedanceFixture'
import { generatorCeilingProblem, isPowerUnit, voltageLevelDbv } from '../measurements/levelMode'
import { formatHz } from '../response/format'
import { formatOhms } from '../impedance/equivalent'
import { matchesStoredFixture } from '../impedance/fixture'
import { sampleRateForSpan, spanFallback, supportedSpans } from '../supportedSpans'
import { IMPEDANCE_STEPPED_ALTERNATIVE, mixedRatePairNotice } from '../measurements/ratePairing'
import { chirpEndHz } from '../measurements/stimulusCeiling'
import { impedanceFloorNotice, impedanceNoiseBandLowHz } from '../stimulusFloor'
import CollapsibleSection from './CollapsibleSection.vue'
import RailItemPortal from './RailItemPortal.vue'
import EstimateBadge from './EstimateBadge.vue'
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
   * The rates this bench can both capture and *play a stimulus at*, which is what decides the
   * spans below: a span is analysed to Nyquist, so it names a sample rate, and this measurement
   * plays a chirp or a noise sequence at that rate. Not the bare capture ladder -- a QA403 with
   * the 384 kHz opt-in captures there and cannot drive its generator there, so the 192 kHz span
   * would be offered and then refused. See supportedSpans.ts and DeviceSessionService.
   * StimulusSampleRatesHz.
   */
  stimulusSampleRatesHz?: number[] | null
  /** The rates a stepped run may choose among — see the other sweep panels. */
  sweepSampleRatesHz?: number[] | null
  /**
   * The rate the generating half is pinned to, or 0 where it follows the capture rate. Only a split
   * has one, and only a split can therefore be in two rate families at once — see
   * measurements/ratePairing.ts.
   */
  generatorRateOverrideHz?: number | null
}>()

/**
 * Only the spans this analyzer can actually run — a span implies a sample rate, so a card that
 * cannot do 192 kHz must not be offered the 96 kHz span. See supportedSpans.ts.
 *
 * <p>This panel iterated the full list until 2026-11-14, as the impulse and loopback-reference
 * panels did, so three of the four span dropdowns offered choices the server then refused with a
 * 409. That was latent while every analyzer had the QA403's three rates and became reachable the
 * moment the 44.1 kHz family was probed.</p>
 */
const availableSpans = computed(() => supportedSpans(RESPONSE_SPANS_HZ, props.stimulusSampleRatesHz))

const emit = defineEmits<{ (e: 'calibrate', target: ImpedanceCalTargetName): void }>()

const { types, currentTypeId, markDirty } = useProjects()
const { capturedCalibration, calTarget, storedOpenCal, storedShortCal, selectedStimulus } = useImpedance()
const {
  fixture,
  hasCalibration: fixtureHasCalibration,
  error: fixtureError,
  load: loadFixture,
  save: saveFixture,
} = useImpedanceFixture()

void loadFixture()

const VOLTAGE_UNITS: { value: SweepLevelUnit; label: string }[] = [
  { value: 'MilliVolt', label: 'mV' },
  { value: 'Volt', label: 'V' },
  { value: 'Dbv', label: 'dBV' },
]

const STIMULI: { value: ImpedanceStimulusName; label: string }[] = [
  { value: 'Chirp', label: 'Chirp sweep' },
  { value: 'SteppedSine', label: 'Stepped sine' },
  { value: 'PinkNoise', label: 'Pink noise' },
]

/** The stimuli analysed as whole spectra, which share the span, resolution and smoothing controls. */
const BROADBAND_STIMULI: ImpedanceStimulusName[] = ['Chirp', 'PinkNoise']

/**
 * Mirrors ImpedanceRequest.MinFundamentalBins — deliberately below the THD sweep's 5. That figure
 * exists so a harmonic can be separated from its own fundamental; nothing here reads a harmonic, so
 * the only requirement is that the tone's mainlobe clears DC.
 */
const MIN_FUNDAMENTAL_BINS = 3

/** One harmonic, not five: only the tone itself is read, which drops a 20 kHz run from 192 kHz to 48 kHz. */
const HARMONIC_ORDER = 1

/** The raised ceiling a run reaching below the sweeps' own 4.4 Hz floor may ask for — SweepResolution.ExtendedMaxRecordSeconds. */
const EXTENDED_MAX_RECORD_SECONDS = 524288 / 192000
const EXTENDED_MAX_FFT_SIZE = 524288

function powerOfTwoAtMost(value: number): number {
  let n = 1
  while (n * 2 <= value && n < EXTENDED_MAX_FFT_SIZE) n *= 2
  return n
}

const CABLE_MODES: { value: ImpedanceCableModeName; label: string }[] = [
  { value: 'None', label: 'Nothing' },
  { value: 'Measured', label: 'Measured short' },
  { value: 'Fixed', label: 'Fixed value' },
]

/**
 * Kept in step with `MeasurementSaveService.DefaultImpedanceParametersJson`.
 *
 * The sweep starts at 10 Hz rather than the frequency response's 2 Hz: a driver's resonance is the
 * point of this measurement and 10 Hz is below any of them, while a decade lower costs
 * signal-to-noise for nothing. Smoothing is light so a high-Q resonance peak is not blunted.
 */
const form = reactive({
  /**
   * What the DUT is measured with, and — separately — what the open/short captures play.
   *
   * <p>Two controls rather than one because a standard is a curve in <i>frequency</i>: it is
   * interpolated in log f, and a fixture is linear and passive, so what it presents does not depend
   * on how it was excited. A chirp therefore calibrates in seconds a fixture whose DUT is then
   * measured one tone at a time, which is the usual pairing. The literal-minded combination is still
   * available; it just is not forced.</p>
   */
  stimulus: 'PinkNoise' as ImpedanceStimulusName,
  calibrationStimulus: 'Chirp' as ImpedanceStimulusName,
  startFreqHz: 20,
  endFreqHz: 20000,
  stepsPerOctave: 5,
  adaptiveResolution: true,
  referenceOhms: 100,
  rightChannelIsReference: false,
  frequencySpanHz: 24000 as number,
  resolutionMultiplier: 1,
  calibrationLevelValue: 0,
  // The selected stimulus's own four, kept authoritative; `byStimulus` below is the memory behind
  // them. All from one slot — the stimulus this form starts on — so the form and the map cannot
  // start out disagreeing about the stimulus that is selected.
  levelValue: STIMULUS_DEFAULTS.PinkNoise.levelValue,
  levelUnit: STIMULUS_DEFAULTS.PinkNoise.levelUnit as SweepLevelUnit,
  smoothingDenominator: STIMULUS_DEFAULTS.PinkNoise.smoothingDenominator,
  averageCount: STIMULUS_DEFAULTS.PinkNoise.averageCount,
  byStimulus: defaultsByStimulus(),
  chirpStartHz: 10,
  // Where the periodic pink stimulus stops being pink. LIMP's own default view of the same control,
  // and below the 4 Hz the analysis starts at, so it changes nothing in band until it is raised.
  noiseCutoffHz: 5,
  cableMode: 'None' as ImpedanceCableModeName,
  fixedCableOhms: 0,
  fixedCableMillihenry: 0,
  analyzerInputOhms: null as number | null,
  applySweepGate: false,
  openCal: null as ImpedanceCalibrationJson | null,
  shortCal: null as ImpedanceCalibrationJson | null,
  /**
   * Take the reference resistor and both standards from the globally configured fixture instead of
   * this measurement's own.
   *
   * <p>The resistor comes with them and is not separable: both standards are stored as the measured
   * channel ratio, and both depend on R — an open reads <c>a·Z_in/(R + Z_in)</c>, a short reads
   * <c>a·Z_lead/(R + Z_lead)</c>. Applying a fixture's curves at some other resistance
   * mis-corrects every reading with nothing on screen to show it, so adopting the fixture adopts
   * its resistor too.</p>
   */
  useGlobalFixture: false,
})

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
  let stored: Partial<ImpedanceParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<ImpedanceParameters>
  } catch {
    return
  }

  // Guarded field by field rather than Object.assign'd: another kind's params_json parses fine and
  // would otherwise overwrite the form with undefined.
  restoring = true
  if (typeof stored.referenceOhms === 'number' && stored.referenceOhms > 0) {
    form.referenceOhms = stored.referenceOhms
  }
  if (typeof stored.rightChannelIsReference === 'boolean') {
    form.rightChannelIsReference = stored.rightChannelIsReference
  }
  if (typeof stored.frequencySpanHz === 'number') form.frequencySpanHz = stored.frequencySpanHz
  if (typeof stored.resolutionMultiplier === 'number') form.resolutionMultiplier = stored.resolutionMultiplier
  if (typeof stored.levelValue === 'number') form.levelValue = stored.levelValue
  if (typeof stored.calibrationLevelValue === 'number') {
    form.calibrationLevelValue = stored.calibrationLevelValue
  }
  // A power unit is never restored: a one-port has no output power to aim at, so there is no level
  // mode here at all, and the server rejects watts and milliwatts alike. Asked through isPowerUnit
  // rather than `!== 'Watt'`, which was true of exactly one of the two power units.
  if (stored.levelUnit && !isPowerUnit(stored.levelUnit)) form.levelUnit = stored.levelUnit
  if (typeof stored.smoothingDenominator === 'number') form.smoothingDenominator = stored.smoothingDenominator
  if (typeof stored.averageCount === 'number') form.averageCount = stored.averageCount
  if (typeof stored.chirpStartHz === 'number') form.chirpStartHz = stored.chirpStartHz
  if (typeof stored.noiseCutoffHz === 'number' && stored.noiseCutoffHz > 0) {
    form.noiseCutoffHz = stored.noiseCutoffHz
  }
  const known = (value: unknown): value is ImpedanceStimulusName =>
    STIMULI.some((option) => option.value === value)
  if (known(stored.stimulus)) form.stimulus = stored.stimulus
  if (known(stored.calibrationStimulus)) form.calibrationStimulus = stored.calibrationStimulus

  // After the stimulus, because the active pair is overlaid onto *its* slot. A measurement saved
  // before this existed has no map and simply keeps the pair it stored, with the other two stimuli
  // at this build's defaults.
  form.byStimulus = readSettings(stored.byStimulus, form.stimulus, {
    averageCount: form.averageCount,
    smoothingDenominator: form.smoothingDenominator,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
  })
  form.averageCount = form.byStimulus[form.stimulus].averageCount
  form.smoothingDenominator = form.byStimulus[form.stimulus].smoothingDenominator
  form.levelValue = form.byStimulus[form.stimulus].levelValue
  form.levelUnit = form.byStimulus[form.stimulus].levelUnit
  if (typeof stored.startFreqHz === 'number' && stored.startFreqHz > 0) form.startFreqHz = stored.startFreqHz
  if (typeof stored.endFreqHz === 'number' && stored.endFreqHz > 0) form.endFreqHz = stored.endFreqHz
  if (typeof stored.stepsPerOctave === 'number' && stored.stepsPerOctave > 0) {
    form.stepsPerOctave = stored.stepsPerOctave
  }
  if (typeof stored.adaptiveResolution === 'boolean') form.adaptiveResolution = stored.adaptiveResolution
  if (stored.cableMode) form.cableMode = stored.cableMode
  if (typeof stored.fixedCableOhms === 'number') form.fixedCableOhms = stored.fixedCableOhms
  if (typeof stored.fixedCableMillihenry === 'number') form.fixedCableMillihenry = stored.fixedCableMillihenry
  form.analyzerInputOhms =
    typeof stored.analyzerInputOhms === 'number' && stored.analyzerInputOhms > 0
      ? stored.analyzerInputOhms
      : null
  if (typeof stored.applySweepGate === 'boolean') form.applySweepGate = stored.applySweepGate
  if (typeof stored.useGlobalFixture === 'boolean') form.useGlobalFixture = stored.useGlobalFixture

  // The fixture calibration. This is the whole reason it survives a restart — the server keeps none.
  form.openCal = stored.openCal ?? null
  form.shortCal = stored.shortCal ?? null

  void nextTick(() => {
    restoring = false
  })
}

/**
 * Averaging, smoothing and the drive level follow the stimulus: what is on screen is parked under
 * the stimulus being left and the new one's is loaded. See impedance/stimulusSettings.ts for why
 * they cannot be one shared set — a stepped sweep pays its averages at every point of its grid where
 * a chirp pays them once, and it reads cleanly some 30 dB below the level a chirp needs.
 *
 * <p>The level's **unit** is parked with its value, or a bench that typed volts for the chirp would
 * come back to a stepped sine asking for -20 V, which this panel refuses.</p>
 *
 * <p>Silent while `restoring`, which is what tells a stored measurement being loaded apart from the
 * user turning the dropdown: `applyStoredParams` sets the stimulus and the values together, and this
 * would overwrite the second with the first's slot.</p>
 */
watch(
  () => form.stimulus,
  (now, before) => {
    if (restoring || now === before) return

    form.byStimulus[before] = {
      averageCount: form.averageCount,
      smoothingDenominator: form.smoothingDenominator,
      levelValue: form.levelValue,
      levelUnit: form.levelUnit,
    }
    form.averageCount = form.byStimulus[now].averageCount
    form.smoothingDenominator = form.byStimulus[now].smoothingDenominator
    form.levelValue = form.byStimulus[now].levelValue
    form.levelUnit = form.byStimulus[now].levelUnit
  },
)

watch(
  () => currentType.value?.paramsJson,
  (paramsJson) => {
    if (paramsJson) applyStoredParams(paramsJson)
  },
  { immediate: true },
)

watch(
  form,
  () => {
    if (!restoring) markDirty()
  },
  { deep: true },
)

/**
 * A finished calibration run's curve, folded into the form so the next Save writes it into the
 * measurement type. The runner hands it back on the status and keeps no copy, so this watcher is the
 * only route from a cal run to somewhere it outlasts the app.
 */
watch(capturedCalibration, (calibration) => {
  if (!calibration) return

  if (calTarget.value === 'Open') form.openCal = calibration
  else if (calTarget.value === 'Short') form.shortCal = calibration
})

// The panel owns the stored standards (they live in the measurement type's params_json), but the
// chart has to draw them. Published rather than passed down through App.vue: the chart is three
// components away, and this keeps one copy of the answer.
watch(
  [() => form.openCal, () => form.shortCal],
  ([open, short]) => {
    storedOpenCal.value = open
    storedShortCal.value = short
  },
  { immediate: true },
)

/**
 * What the run will actually use. Adopting the fixture takes its resistor and its standards
 * together — see the form field's own remarks on why they cannot be mixed.
 */
const usingFixture = computed(() => form.useGlobalFixture && fixtureHasCalibration.value)

const effectiveReferenceOhms = computed(() =>
  usingFixture.value && fixture.value ? fixture.value.referenceOhms : form.referenceOhms,
)

const effectiveOpenCal = computed(() =>
  usingFixture.value ? (fixture.value?.openCal ?? null) : form.openCal,
)

const effectiveShortCal = computed(() =>
  usingFixture.value ? (fixture.value?.shortCal ?? null) : form.shortCal,
)

/**
 * Whether the sweep runs past the band the stored standards actually cover. Outside it a curve is
 * held flat, which is an extrapolation — silent, and easy to reach with a global calibration that
 * gets reused across spans it was never captured at.
 */
const fixtureBandWarning = computed(() => {
  if (!usingFixture.value || !fixture.value) return null

  const top = fixture.value.capturedHighHz
  const analysisTop = form.frequencySpanHz * 0.95
  if (!(top > 0) || analysisTop <= top * 1.001) return null

  return `This calibration was captured to ${formatHz(top)}; above that it is held flat rather than measured. Recapture it at this span, or lower the span.`
})

/**
 * Which settings groups are live. Both are always sent — the panel does not know which button will
 * be pressed next — so each is shown, and validated, only when some run would actually read it.
 */
const usesChirp = computed(() => form.stimulus === 'Chirp' || form.calibrationStimulus === 'Chirp')
const usesStepped = computed(
  () => form.stimulus === 'SteppedSine' || form.calibrationStimulus === 'SteppedSine',
)

/**
 * The record's own settings — span, resolution, smoothing — belong to the chirp and the noise
 * stimulus alike, which is why these are separate from `usesChirp`. Only the sweep's start frequency
 * is the chirp's alone.
 */
const usesBroadband = computed(
  () =>
    BROADBAND_STIMULI.includes(form.stimulus) || BROADBAND_STIMULI.includes(form.calibrationStimulus),
)

/** Whether the *measurement* (rather than its calibration) analyses a whole spectrum. */
const measuresBroadband = computed(() => BROADBAND_STIMULI.includes(form.stimulus))

/**
 * Whether either selector plays noise — the same shape as `usesStepped`, and the same reason: the
 * cut-off belongs to the pink stimulus, whichever of the two is playing it.
 */
const usesNoise = computed(
  () => form.stimulus === 'PinkNoise' || form.calibrationStimulus === 'PinkNoise',
)

/** A stepped measurement is single-shot; App.vue reads this to hide the continuous-run button. */
watch(
  () => form.stimulus,
  (value) => {
    selectedStimulus.value = value
  },
  { immediate: true },
)

// ---- the stepped grid, mirroring ImpedanceRequest's derived members ----

/**
 * 192 kHz / 131072 where the bench has it, else the same bin at a rate it does have -- the
 * server's ImpedanceRequest.ResolveFixedAnalysis, on the stepped pair. What every point uses with
 * Adaptive resolution off, which until 2026-12-05 changed only the rate here: the FFT range, the
 * lowest frequency and the time estimate all went on describing an adaptive run.
 */
const steppedFixedAnalysis = computed(() => fixedSweepAnalysis(props.sweepSampleRatesHz))

const steppedSampleRateHz = computed(() =>
  form.adaptiveResolution
    ? adaptiveSampleRateHz(form.endFreqHz, HARMONIC_ORDER, props.sweepSampleRatesHz)
    : steppedFixedAnalysis.value.sampleRateHz,
)

/** The pre-snap log grid, shared by the point count and the duration estimate. */
const steppedGridHz = computed(() =>
  steppedGridOf(form.startFreqHz, form.endFreqHz, form.stepsPerOctave, steppedSampleRateHz.value),
)

const steppedPointCount = computed(() => steppedGridHz.value.length)

const steppedStandardCeiling = computed(() => adaptiveFftBounds(steppedSampleRateHz.value).ceiling)

const steppedStandardLowestHz = computed(
  () => (MIN_FUNDAMENTAL_BINS * steppedSampleRateHz.value) / steppedStandardCeiling.value,
)

/** Raised automatically, and only, when the start asks to go below what the standard ceiling can measure. */
const steppedFftCeiling = computed(() =>
  form.startFreqHz < steppedStandardLowestHz.value
    ? Math.max(
        steppedStandardCeiling.value,
        Math.min(powerOfTwoAtMost(EXTENDED_MAX_RECORD_SECONDS * steppedSampleRateHz.value), EXTENDED_MAX_FFT_SIZE),
      )
    : steppedStandardCeiling.value,
)

const steppedMinFreqHz = computed(
  () =>
    (MIN_FUNDAMENTAL_BINS * steppedSampleRateHz.value) /
    (form.adaptiveResolution ? steppedFftCeiling.value : steppedFixedAnalysis.value.fftSize),
)

const steppedMaxFreqHz = computed(() => Math.round(0.98 * (steppedSampleRateHz.value / 2)))

const steppedFftRange = computed(() => {
  if (steppedGridHz.value.length === 0) return null
  const sizes = steppedGridHz.value.map((hz) =>
    form.adaptiveResolution
      ? adaptiveFftSize(hz, steppedSampleRateHz.value, steppedFftCeiling.value)
      : steppedFixedAnalysis.value.fftSize,
  )
  return { max: Math.max(...sizes), min: Math.min(...sizes) }
})

// Discarded at the front of every point on top of the ~65 ms stimulus latency -- see useCaptureDelay.
// The point arithmetic, and why it is n + 1 whole records rather than the sweeps' half-overlapped
// averages, is steppedImpedanceSeconds in sweep/estimate.ts.
const { captureDelayMs } = useCaptureDelay()
const steppedPerPointDiscardSeconds = computed(() => 0.065 + captureDelayMs.value / 1000)

const steppedDurationLabel = computed(() =>
  formatDuration(
    steppedImpedanceSeconds({
      gridHz: steppedGridHz.value,
      adaptive: form.adaptiveResolution,
      sampleRateHz: steppedSampleRateHz.value,
      fixedFftSize: steppedFixedAnalysis.value.fftSize,
      maxFftSize: steppedFftCeiling.value,
      averageCount: form.averageCount,
      settleSeconds: steppedPerPointDiscardSeconds.value,
      startHz: form.startFreqHz,
      endHz: form.endFreqHz,
    }),
  ),
)

const steppedNyquistWarning = computed(() =>
  form.endFreqHz > steppedMaxFreqHz.value
    ? `Points above ${formatHz(steppedMaxFreqHz.value)} are dropped at ${steppedSampleRateHz.value / 1000} kHz.`
    : null,
)

const sampleRateHz = computed(() => form.frequencySpanHz * 2)

/** Mirrors `ImpedanceRequest.FftSize`. */
const fftSize = computed(() => Math.round(sampleRateHz.value / (48000 / 32768)) * form.resolutionMultiplier)

const binHz = computed(() => sampleRateHz.value / fftSize.value)

const recordSeconds = computed(() => fftSize.value / sampleRateHz.value)

/**
 * Roughly how long one pass takes -- broadbandRunSeconds in sweep/estimate.ts, which counts the
 * probes, the record thrown away after the stimulus change and the capture delay paid at it.
 * The same for a chirp and for noise: they differ in what is played, not in how many records it
 * takes. The level is always given at the generator here, so the one probe is the range's.
 */
const estimatedSeconds = computed(() =>
  broadbandRunSeconds({
    sampleRateHz: sampleRateHz.value,
    fftSize: fftSize.value,
    averageCount: form.averageCount,
    settleSeconds: 0.065 + captureDelayMs.value / 1000,
    outputReferred: false,
  }),
)

/**
 * How far the measurement node sits below the drive for a nominal 8 ohm load, which is what says
 * whether the reference resistor is a sensible size. Both channels share one input attenuator, so
 * everything the divider throws away is signal-to-noise the DUT channel does not get — and
 * sensitivity of the ratio to Z is best when the reference is near the impedance being measured.
 */
const dividerHintDb = computed(() => {
  const r = form.referenceOhms
  if (!(r > 0)) return Number.NaN
  return 20 * Math.log10(8 / (r + 8))
})

const hasOpenCal = computed(() => (form.openCal?.freqHz?.length ?? 0) > 1)
const hasShortCal = computed(() => (form.shortCal?.freqHz?.length ?? 0) > 1)

/**
 * Why this bench's two clocks cannot carry a periodic stimulus, or null when they can.
 *
 * <p>Unlike the two chirp screens this one has a way out <i>on the screen</i>: a stepped sine
 * measures one tone at a time and is unaffected, so the message names it.</p>
 *
 * <p><b>Read from the measurement selector alone</b>, deliberately, because <c>invalid</c> gates
 * RUN and RUN plays <c>form.stimulus</c>. Testing both selectors was the first cut and made the
 * advice a dead end: the calibration stimulus defaults to Chirp, so setting Stimulus to Stepped
 * sine left the message on screen and RUN disabled, telling the user to do the thing they had just
 * done. The calibration captures have their own line below and their own refusal server-side.</p>
 */
const ratePairProblem = computed(() =>
  form.stimulus === 'SteppedSine'
    ? null
    : mixedRatePairNotice({
        generatorRateHz: props.generatorRateOverrideHz,
        captureRateHz: sampleRateForSpan(form.frequencySpanHz),
        alternative: IMPEDANCE_STEPPED_ALTERNATIVE,
      }),
)

/**
 * The frequency response's notice, where a chirp is played -- the measurement's or a calibration's --
 * and its noise wording where pink noise is: noise never reads the chirp start, so what the floor
 * raises there is the band's own bottom (ImpedanceRequest.StimulusFloorHz, since 2026-12-19; before
 * it the noise band ran to 4.4 Hz on a sound card with nothing said). The stepped sine is not bounded.
 */
const floorNotice = computed(() =>
  impedanceFloorNotice(
    usesChirp.value ? form.chirpStartHz : null,
    usesNoise.value ? impedanceNoiseBandLowHz(binHz.value) : null,
    props.minStimulusFrequencyHz,
  ),
)

/**
 * A calibration level louder than this bench can play. Said rather than enforced, like the rate
 * pair below: it refuses the calibration buttons and not RUN, which plays the drive level, and the
 * server refuses the capture with the same words (GeneratorCeiling).
 */
const calibrationCeilingProblem = computed(() =>
  generatorCeilingProblem(
    voltageLevelDbv(form.calibrationLevelValue, form.levelUnit), props.outputRangesDbv, 'The calibration level'),
)

/**
 * The same thing for a <i>calibration</i> capture, which is a separate button reading the separate
 * calibration selector. Said rather than enforced: the capture is refused server-side with a
 * message of its own, and these buttons are gated only on <c>running</c>.
 */
const calibrationRatePairProblem = computed(() =>
  form.calibrationStimulus === 'SteppedSine'
    ? null
    : mixedRatePairNotice({
        generatorRateHz: props.generatorRateOverrideHz,
        // A broadband standard is captured at the widest span this analyzer has, not at the
        // measurement's -- ImpedanceRequest.EffectiveSpanHz. Which rate that is does not change the
        // answer here (no 44.1 kHz rate is an integer ratio with any 48 kHz family rate), so the
        // measurement's span stands in rather than fetching the analyzer's widest.
        captureRateHz: sampleRateForSpan(form.frequencySpanHz),
        alternative: 'Set Calibration stimulus to Stepped sine, or set a generator rate in the same family as the capture rate.',
      }),
)

const invalid = computed<string | null>(() => {
  if (ratePairProblem.value) return ratePairProblem.value
  if (!Number.isFinite(form.referenceOhms) || form.referenceOhms < 0.1 || form.referenceOhms > 1e7)
    return 'The reference resistor must be between 0.1 Ω and 10 MΩ.'
  if (!Number.isFinite(form.levelValue)) return 'The drive level must be a number.'
  if (form.levelUnit !== 'Dbv' && form.levelValue <= 0) return 'A drive level in volts must be positive.'
  if (!Number.isFinite(form.calibrationLevelValue)) return 'The calibration level must be a number.'
  if (form.levelUnit !== 'Dbv' && form.calibrationLevelValue <= 0)
    return 'A calibration voltage must be positive.'
  const ceiling = generatorCeilingProblem(
    voltageLevelDbv(form.levelValue, form.levelUnit), props.outputRangesDbv, 'The drive level')
  if (ceiling) return ceiling
  if (form.averageCount < 1 || form.averageCount > MAX_AVERAGES)
    return `Averages must be between 1 and ${MAX_AVERAGES}.`
  if (usesChirp.value) {
    if (!Number.isFinite(form.chirpStartHz) || form.chirpStartHz < 0.5 || form.chirpStartHz > 1000)
      return 'Chirp start must be between 0.5 and 1000 Hz.'
    if (form.chirpStartHz >= chirpEndHz(sampleRateForSpan(form.frequencySpanHz), props.generatorRateOverrideHz) / 10)
      return 'Chirp start must be at least a decade below where the sweep ends.'
  }
  if (usesStepped.value) {
    if (!Number.isFinite(form.startFreqHz) || form.startFreqHz <= 0)
      return 'The sweep must start above 0 Hz.'
    if (!Number.isFinite(form.endFreqHz) || form.endFreqHz <= form.startFreqHz)
      return 'The sweep must end above where it starts.'
    if (form.stepsPerOctave < 1 || form.stepsPerOctave > 48)
      return 'Steps per octave must be between 1 and 48.'
    if (form.startFreqHz < steppedMinFreqHz.value)
      return `A stepped sweep cannot read a level below ${steppedMinFreqHz.value.toFixed(2)} Hz.`
    if (steppedPointCount.value < 2)
      return `This grid produces ${steppedPointCount.value} point(s) below ${formatHz(steppedMaxFreqHz.value)}; a sweep needs two.`
  }
  // The fixture is checked *before* the short, and the order is the whole of the message (Joost,
  // 2026-10-22). A measurement that adopts the global calibration takes its short from it, so with
  // the fixture empty both refusals are true at once — and the short's names the symptom while this
  // one names the cause. It is the state a new measurement is born in whenever a bench has a
  // fixture and then loses it (a config reset, another machine, an imported project): the leads
  // default to Measured and the tick to on, both seeded from a fixture that is no longer there.
  if (form.useGlobalFixture && !fixtureHasCalibration.value)
    return 'There is no global fixture calibration stored yet.'
  if (form.cableMode === 'Measured' && !effectiveShortCal.value)
    return 'Subtracting a measured short needs one captured first.'
  if (form.cableMode === 'Fixed' && (!Number.isFinite(form.fixedCableOhms) || form.fixedCableOhms < 0))
    return 'A cable resistance cannot be negative.'
  if (form.cableMode === 'Fixed' && (!Number.isFinite(form.fixedCableMillihenry) || form.fixedCableMillihenry < 0))
    return 'A cable inductance cannot be negative.'
  if (form.analyzerInputOhms !== null && !(form.analyzerInputOhms > 0))
    return 'The analyzer input impedance must be above 0 Ω, or left blank.'
  return null
})

/**
 * The form as an `ImpedanceParameters`, for `measurement_type.params_json`. Every field the record
 * declares is written: the server's deserializer binds constructor parameters and treats a missing
 * one as an error, so a partial object would fail to load rather than fall back.
 */
function buildParamsJson(): string {
  const parameters: ImpedanceParameters = {
    method: 'ReferenceResistor',
    stimulus: form.stimulus,
    calibrationStimulus: form.calibrationStimulus,
    startFreqHz: form.startFreqHz,
    endFreqHz: form.endFreqHz,
    stepsPerOctave: form.stepsPerOctave,
    adaptiveResolution: form.adaptiveResolution,
    referenceOhms: form.referenceOhms,
    rightChannelIsReference: form.rightChannelIsReference,
    frequencySpanHz: form.frequencySpanHz,
    resolutionMultiplier: form.resolutionMultiplier,
    chirpStartHz: form.chirpStartHz,
    noiseCutoffHz: form.noiseCutoffHz,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
    smoothingDenominator: form.smoothingDenominator,
    averageCount: form.averageCount,
    // With the values on screen folded into the selected stimulus's slot: the form parks a slot
    // only when the dropdown is turned, so a level typed and saved without touching it would be
    // stored under the previous figure. See toStoredWithActive.
    byStimulus: toStoredWithActive(form.byStimulus, form.stimulus, {
      averageCount: form.averageCount,
      smoothingDenominator: form.smoothingDenominator,
      levelValue: form.levelValue,
      levelUnit: form.levelUnit,
    }),
    calibrationLevelValue: form.calibrationLevelValue,
    cableMode: form.cableMode,
    fixedCableOhms: form.fixedCableOhms,
    fixedCableMillihenry: form.fixedCableMillihenry,
    analyzerInputOhms: form.analyzerInputOhms,
    applySweepGate: form.applySweepGate,
    openCal: form.openCal,
    shortCal: form.shortCal,
    useGlobalFixture: form.useGlobalFixture,
    generatorAmpDbv: null,
  }
  return JSON.stringify(parameters)
}

/**
 * The form as a start request, or null when it is not measurable. `calTarget` is the caller's to
 * supply, exactly as `continuous` is: RUN, SINGLE and the two calibration buttons are four ways into
 * one request shape, and deciding here would put that choice in two places.
 */
function buildRequest(continuous: boolean, calTarget: ImpedanceCalTargetName = 'None'): ImpedanceStartRequest | null {
  // A calibration is captured once, and it is measured through the *uncorrected* path — so the
  // stored standards are deliberately not sent with one.
  const calibrating = calTarget !== 'None'
  if (invalid.value && !calibrating) return null

  return {
    method: 'ReferenceResistor',
    stimulus: form.stimulus,
    calibrationStimulus: form.calibrationStimulus,
    startFreqHz: form.startFreqHz,
    endFreqHz: form.endFreqHz,
    stepsPerOctave: form.stepsPerOctave,
    adaptiveResolution: form.adaptiveResolution,
    // Resolved here rather than on the server: the fixture is a browser-side convenience, and the
    // request that reaches the runner names exactly what it measured with, so a saved result records
    // the real numbers rather than a reference to settings that may since have changed.
    referenceOhms: effectiveReferenceOhms.value,
    rightChannelIsReference: form.rightChannelIsReference,
    frequencySpanHz: form.frequencySpanHz,
    resolutionMultiplier: form.resolutionMultiplier,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
    smoothingDenominator: form.smoothingDenominator,
    averageCount: form.averageCount,
    // A stepped sweep is measured once: the server rejects a continuous one, and a run that is
    // minutes long has nothing to gain from repeating.
    continuous: calibrating || form.stimulus === 'SteppedSine' ? false : continuous,
    calibrationLevelValue: form.calibrationLevelValue,
    chirpStartHz: form.chirpStartHz,
    noiseCutoffHz: form.noiseCutoffHz,
    calTarget,
    cableMode: calibrating ? 'None' : form.cableMode,
    fixedCableOhms: form.fixedCableOhms,
    fixedCableMillihenry: form.fixedCableMillihenry,
    analyzerInputOhms: form.analyzerInputOhms,
    applySweepGate: form.applySweepGate,
    openCal: calibrating ? null : effectiveOpenCal.value,
    shortCal: calibrating ? null : effectiveShortCal.value,
  }
}

/**
 * Promotes what this measurement just captured to the global fixture.
 *
 * <p>This is how the global calibration gets populated at all. The alternative — a second
 * calibration workflow inside the Configuration dialog — would need its own run controls, device
 * access, progress and error handling, duplicating what this panel already has.</p>
 *
 * <p>The reference resistor goes with the curves, because they are only valid at the resistance they
 * were captured through.</p>
 */
/**
 * What the button is doing, so it can say so. A store is a round trip to the server and finishes in
 * a few milliseconds, which is exactly the case where silence is indistinguishable from a dead
 * button — the first version of this reported nothing at all and swallowed failures with it.
 */
const storeState = ref<'idle' | 'saving' | 'stored' | 'failed'>('idle')
let storeResetTimer: number | undefined

onBeforeUnmount(() => window.clearTimeout(storeResetTimer))

async function storeAsGlobalFixture() {
  if (!form.openCal) return

  storeState.value = 'saving'
  const band = form.openCal.freqHz

  try {
    await saveFixture({
      referenceOhms: form.referenceOhms,
      calibrationLevelValue: form.calibrationLevelValue,
      levelUnit: form.levelUnit,
      openCal: form.openCal,
      shortCal: form.shortCal,
      capturedLowHz: band[0] ?? 0,
      capturedHighHz: band[band.length - 1] ?? 0,
      capturedUtc: new Date().toISOString(),
      hasCalibration: true,
    })
    storeState.value = 'stored'
  } catch {
    // The message itself is on the composable's `error`, shown below; this only drives the button.
    storeState.value = 'failed'
  }

  window.clearTimeout(storeResetTimer)
  storeResetTimer = window.setTimeout(() => {
    storeState.value = 'idle'
  }, 4000)
}

/**
 * Whether the global fixture already holds exactly what this measurement has.
 *
 * <p>When it does there is nothing to store, so the button goes away rather than offering an action
 * that would write back what is already there. It comes back the moment anything differs — a fresh
 * open or short capture, or a changed reference resistor, since the standards are only valid at the
 * resistance they were captured through.</p>
 */
const fixtureAlreadyStored = computed(() =>
  matchesStoredFixture(
    { referenceOhms: form.referenceOhms, openCal: form.openCal, shortCal: form.shortCal },
    fixture.value,
  ),
)

/**
 * Shown only when pressing it would change something. Kept visible for a moment after a store so the
 * confirmation can be read — otherwise the button would vanish at the instant it succeeded, which is
 * the same "did that work?" problem in a new disguise.
 */
const canStoreGlobally = computed(
  () => !usingFixture.value && hasOpenCal.value && (!fixtureAlreadyStored.value || storeState.value !== 'idle'),
)

const storeLabel = computed(() => {
  if (storeState.value === 'saving') return 'Storing…'
  if (storeState.value === 'stored') return 'Stored ✓'
  if (storeState.value === 'failed') return 'Store failed'
  return fixtureHasCalibration.value ? 'Replace global calibration' : 'Store as global calibration'
})

function clearCalibration(which: 'open' | 'short') {
  if (which === 'open') form.openCal = null
  else {
    form.shortCal = null
    if (form.cableMode === 'Measured') form.cableMode = 'None'
  }
}

defineExpose({ buildRequest, invalid, buildParamsJson })
</script>

<template>
  <CollapsibleSection title="Measurement settings">
    <label
      class="tb-field"
      title="A chirp excites the whole band at once and takes seconds. A stepped sine plays one tone at a time: minutes, but it puts the whole drive on the frequency being read, which is what a high-impedance DUT and the bottom of the band need. Pink noise is as quick as the chirp and keeps improving with every average, and it carries no harmonic packets to gate."
    >
      Stimulus
      <select
        v-model="form.stimulus"
        :disabled="running"
        class="tb-input"
      >
        <option v-for="option in STIMULI" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
    </label>

    <div class="grid grid-cols-[2fr_1fr] gap-2.5">
      <label class="tb-field" title="The generator level. Lower is gentler on a driver; higher buys signal-to-noise.">
        Drive level
        <input
          v-model.number="form.levelValue"
          type="number"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
      <label class="tb-field">
        Unit
        <select
          v-model="form.levelUnit"
          :disabled="running"
          class="tb-input"
        >
          <option v-for="unit in VOLTAGE_UNITS" :key="unit.value" :value="unit.value">{{ unit.label }}</option>
        </select>
      </label>
    </div>

    <!-- Only when the *measurement* is broadband. It used to show whenever either selector asked
         for a whole-spectrum stimulus, so that a stepped measurement calibrated by chirp could say
         what that chirp did -- and a broadband calibration now always takes the widest span
         (ImpedanceRequest.EffectiveSpanHz), so on a stepped measurement this control had nothing
         left to change. -->
    <label v-if="measuresBroadband" class="tb-field">
      <span>Frequency span</span>
      <select
        v-model.number="form.frequencySpanHz"
        :disabled="running"
        class="tb-input"
      >
        <option v-for="span in availableSpans" :key="span" :value="span">{{ span / 1000 }} kHz</option>
      </select>
    </label>

    <!-- Pink noise's counterpart to the chirp's start: where the 1/f slope begins. Shown whenever
         either selector asks for noise, the same rule the chirp start follows. -->
    <label
      v-if="usesNoise"
      class="tb-field"
      title="Where the pink slope begins. Below it the stimulus is flat rather than still rising, which keeps the bottom of the band from eating the DAC's headroom."
    >
      <span>Pink noise cut-off (Hz)<span v-if="form.stimulus !== 'PinkNoise'" class="text-neutral-500 dark:text-neutral-400"> (calibration)</span></span>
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

    <label v-if="usesBroadband" class="tb-field">
      Resolution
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

    <!-- Said before the run as well as after it: the server raises the start and says so on the
         run's warning line. See stimulusFloor.ts. -->
    <p
      v-if="floorNotice"
      class="rounded-lg border border-amber-300 px-2 py-1.5 text-[12px] text-amber-900 dark:border-amber-700/60 dark:text-amber-200"
    >
      {{ floorNotice }}
    </p>

    <label
      v-if="usesChirp"
      class="tb-field"
      title="Where the chirp starts. 10 Hz is below any driver resonance; going lower costs signal-to-noise for nothing unless you are measuring a transformer."
    >
      <span>Chirp start (Hz)<span v-if="form.stimulus !== 'Chirp'" class="text-neutral-500 dark:text-neutral-400"> (calibration)</span></span>
      <input v-frequency
        v-model.number="form.chirpStartHz"
        type="text"
        min="0.5"
        max="1000"
        step="any"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <!--
      Gated on the *measurement's* stimulus, not `usesChirp`, unlike the sweep controls above it.
      Those genuinely configure a chirp calibration; smoothing does not. It is applied by
      ImpedanceTraceBuilder.Build when a curve is drawn, and a calibration's stored standard comes
      from ImpedanceCalibration.Capture, which samples the raw ratio -- so with a stepped measurement
      and a chirp calibration this control could only restyle the open/short curve while it was on
      screen, and never touch a measurement. A control that implies more than it does is worse than
      no control. Noise is smoothed on exactly the same path, so it reads the same control.
    -->
    <label
      v-if="measuresBroadband"
      class="tb-field"
      title="Light smoothing keeps a high-Q resonance peak its real height."
    >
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

    <div v-if="usesStepped" class="grid grid-cols-2 gap-2.5">
      <label class="tb-field">
        <span>Sweep from (Hz)<span v-if="form.stimulus !== 'SteppedSine'" class="text-neutral-500 dark:text-neutral-400"> (cal)</span></span>
        <input v-frequency="{ below: form.endFreqHz }"
          v-model.number="form.startFreqHz"
          type="text"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
      <label class="tb-field">
        To (Hz)
        <input v-frequency="{ above: form.startFreqHz }"
          v-model.number="form.endFreqHz"
          type="text"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
    </div>

    <label v-if="usesStepped" class="tb-field" title="How densely the band is sampled. Every point is a separate capture, so this is what a run's length is made of.">
      Steps per octave
      <input
        v-model.number="form.stepsPerOctave"
        type="number"
        min="1"
        max="48"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <label
      v-if="usesStepped"
      class="tb-check-row"
      title="Sizes each point's record for its own frequency rather than for the bottom of the band, which is most of what makes the top of a sweep fast."
    >
      <input v-model="form.adaptiveResolution" type="checkbox" :disabled="running" />
      Adaptive resolution
    </label>

    <label class="tb-field">
      Averages
      <input
        v-model.number="form.averageCount"
        type="number"
        min="1"
        :max="MAX_AVERAGES"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <template #footer>
      <template v-if="measuresBroadband">
        <span class="leading-snug">
          Analysis {{ binHz.toFixed(2) }} Hz/bin · {{ recordSeconds.toFixed(2) }} s/record
        </span>
        <div class="flex flex-wrap items-center gap-2">
          <EstimateBadge kind="time" title="Roughly how long one run will take.">≈ {{ estimatedSeconds.toFixed(1) }} s</EstimateBadge>
        </div>
      </template>
      <template v-else>
        <span class="leading-snug">
          Analysis {{ steppedSampleRateHz / 1000 }} kHz<template v-if="steppedFftRange">
            · <template v-if="steppedFftRange.max === steppedFftRange.min">{{ steppedFftRange.max }}</template
            ><template v-else>{{ steppedFftRange.max }}–{{ steppedFftRange.min }}</template> point records</template
          >
        </span>
        <div class="flex flex-wrap items-center gap-2">
          <EstimateBadge kind="points" title="How many frequencies the sweep will measure.">≈ {{ steppedPointCount }} points</EstimateBadge>
          <EstimateBadge kind="time" title="Roughly how long the whole sweep will take.">≈ {{ steppedDurationLabel }}</EstimateBadge>
        </div>
      </template>
      <p v-if="form.stimulus === 'SteppedSine' && steppedNyquistWarning" class="text-amber-600 dark:text-amber-500">
        {{ steppedNyquistWarning }}
      </p>
    </template>
  </CollapsibleSection>

  <RailItemPortal item="fixture">
    <CollapsibleSection title="Fixture">
      <label
        class="tb-field"
        title="The resistor in series between the generator and the DUT. The measurement is only as accurate as this number, so use a 1% part and enter its measured value."
      >
        Reference resistor (Ω)
        <input
          v-if="!usingFixture"
          v-model.number="form.referenceOhms"
          type="number"
          min="0.1"
          step="any"
          :disabled="running"
          class="tb-input"
        />
        <input
          v-else
          :value="effectiveReferenceOhms"
          type="number"
          disabled
          title="Taken from the global fixture, because its calibration is only valid at the resistance it was captured through."
          class="rounded border border-neutral-300 bg-neutral-100 px-2 py-1 text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400"
        />
      </label>

      <p class="text-xs text-neutral-500 dark:text-neutral-400">
        An 8 Ω load sits {{ Number.isFinite(dividerHintDb) ? dividerHintDb.toFixed(1) : '—' }} dB below the drive at
        the measurement node. Both channels share one input range, so a reference resistor far from the
        impedance you are measuring costs signal-to-noise on the channel that matters.
      </p>

      <label
        class="tb-field"
        title="Which input taps the generator side of the reference resistor. A bench fixture is normally wired left-as-reference, and the simulator's fixture models are wired the same way. Get it wrong and the run warns: the impedance comes out negative."
      >
        Reference channel
        <select
          v-model="form.rightChannelIsReference"
          :disabled="running"
          class="tb-input"
        >
          <option :value="false">Left (generator side)</option>
          <option :value="true">Right (generator side)</option>
        </select>
      </label>
    </CollapsibleSection>
  </RailItemPortal>

  <RailItemPortal item="calibrate">
    <CollapsibleSection title="Calibration">
      <label
        v-if="!usingFixture"
        class="tb-field"
        title="What the two Measure buttons play. A standard is a curve in frequency and a fixture is linear, so a chirp-captured open or short corrects a stepped measurement unchanged — in seconds rather than minutes."
      >
        Calibration stimulus
        <select
          v-model="form.calibrationStimulus"
          :disabled="running"
          class="tb-input"
        >
          <option v-for="option in STIMULI" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>

      <label
        class="tb-check-row"
        :title="
          fixtureHasCalibration
            ? 'Use the calibration stored in Configuration instead of this measurement\'s own. Its reference resistor comes with it, because the standards are only valid at the resistance they were captured through.'
            : 'Nothing stored yet. Capture an open below, then press Store as global calibration.'
        "
      >
        <!--
          Disabled only while a run is going. Deliberately NOT disabled when there is no global
          calibration: a measurement type stored with this ticked, opened on a machine (or after a
          config reset) where the fixture is empty, made `invalid` permanently true — "There is no
          global fixture calibration stored yet" — while the one control that could clear it was
          greyed out. RUN, SINGLE and both Measure buttons were dead with no way back. Ticking it on
          with nothing stored is harmless: it is caught by `invalid` with that same message, which is
          now advice rather than a trap.
        -->
        <input v-model="form.useGlobalFixture" type="checkbox" :disabled="running" />
        Use the global calibration
      </label>

      <!-- Shown whether or not this measurement adopts it, so the stored fixture is always visible
           and pressing Store has something that visibly changes. -->
      <p
        v-if="fixture && fixtureHasCalibration"
        class="text-xs"
        :class="usingFixture ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'"
      >
        Global: {{ formatOhms(fixture.referenceOhms) }} reference ·
        {{ fixture.shortCal ? 'open + short' : 'open only' }} ·
        {{ formatHz(fixture.capturedLowHz) }}–{{ formatHz(fixture.capturedHighHz) }}<span v-if="fixture.capturedUtc">
          · {{ new Date(fixture.capturedUtc).toLocaleString() }}</span>
      </p>

      <p v-if="fixtureBandWarning" class="text-xs text-amber-600 dark:text-amber-400">
        {{ fixtureBandWarning }}
      </p>

      <p v-if="!usingFixture" class="text-xs text-neutral-500 dark:text-neutral-400">
        Open first: with nothing on the DUT terminals both channels should read the same, so whatever
        they do not read is the gain and phase difference between them. That is what makes the phase
        trace believable.
      </p>

      <div v-if="!usingFixture" class="tb-check-row justify-between">
        <span :class="hasOpenCal ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'">
          Open: {{ hasOpenCal ? 'captured' : 'not captured' }}
        </span>
        <span class="flex gap-1">
          <button
            type="button"
            :disabled="running"
            class="rounded border px-2 py-0.5 disabled:opacity-40 btn-action"
            @click="emit('calibrate', 'Open')"
          >
            Measure
          </button>
          <button
            v-if="hasOpenCal"
            type="button"
            :disabled="running"
            class="rounded border px-2 py-0.5 disabled:opacity-40 btn-action"
            @click="clearCalibration('open')"
          >
            Clear
          </button>
        </span>
      </div>

      <div v-if="!usingFixture" class="tb-check-row justify-between">
        <span :class="hasShortCal ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'">
          Short: {{ hasShortCal ? 'captured' : 'not captured' }}
        </span>
        <span class="flex gap-1">
          <button
            type="button"
            :disabled="running"
            class="rounded border px-2 py-0.5 disabled:opacity-40 btn-action"
            @click="emit('calibrate', 'Short')"
          >
            Measure
          </button>
          <button
            v-if="hasShortCal"
            type="button"
            :disabled="running"
            class="rounded border px-2 py-0.5 disabled:opacity-40 btn-action"
            @click="clearCalibration('short')"
          >
            Clear
          </button>
        </span>
      </div>

      <button
        v-if="canStoreGlobally"
        type="button"
        :disabled="running || storeState === 'saving' || fixtureAlreadyStored"
        class="rounded border px-2 py-1 text-xs disabled:opacity-40"
        :class="
          storeState === 'stored'
            ? 'border-emerald-500 text-emerald-600 dark:border-emerald-600 dark:text-emerald-400'
            : storeState === 'failed'
              ? 'border-red-500 text-red-600 dark:border-red-600 dark:text-red-400'
              : 'border-neutral-300 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'
        "
        title="Saves these standards and this reference resistor as the machine's global calibration, so every impedance measurement can reuse them. Stored in the configuration database, not with your measurements."
        @click="storeAsGlobalFixture"
      >
        {{ storeLabel }}
      </button>

      <p
        v-if="!usingFixture && hasOpenCal && fixtureAlreadyStored && storeState === 'idle'"
        class="text-xs text-neutral-500 dark:text-neutral-400"
      >
        These standards are already the global calibration.
      </p>

      <p v-if="fixtureError" class="text-xs text-red-600 dark:text-red-400">{{ fixtureError }}</p>

      <label
        v-if="!usingFixture"
        class="tb-field"
        title="Calibration runs drive harder than measurements on purpose. A shorted fixture puts the measured channel about 60 dB below the reference one, and both share a single input range set from the loud one — so the short is the hardest thing this measurement has to see. The fixture is linear, so measuring it loudly costs nothing."
      >
        Calibration drive level
        <input
          v-model.number="form.calibrationLevelValue"
          type="number"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>

      <p class="text-xs text-neutral-500 dark:text-neutral-400">
        Measured on a real fixture: at &minus;20 dBV a shorted lead set read 0.21 &Omega; at &minus;22&deg;
        with coherence 0.80; the same leads at 0 dBV read a flat 0.127 &Omega; at +0.8&deg; with coherence
        0.998. If a captured short looks noisy at the bottom of the band, raise this.
      </p>

      <label
        class="tb-field"
        title="The leads and connectors between the fixture and the DUT have a resistance of their own, and it is in series with everything you measure."
      >
        Subtract for the leads
        <select
          v-model="form.cableMode"
          :disabled="running"
          class="tb-input"
        >
          <option v-for="mode in CABLE_MODES" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
        </select>
      </label>

      <div v-if="form.cableMode === 'Fixed'" class="grid grid-cols-2 gap-2.5">
        <label class="tb-field">
          Resistance (Ω)
          <input
            v-model.number="form.fixedCableOhms"
            type="number"
            min="0"
            step="any"
            :disabled="running"
            class="tb-input"
          />
        </label>
        <label class="tb-field">
          Inductance (mH)
          <input
            v-model.number="form.fixedCableMillihenry"
            type="number"
            min="0"
            step="any"
            :disabled="running"
            class="tb-input"
          />
        </label>
      </div>
    </CollapsibleSection>
  </RailItemPortal>

  <RailItemPortal item="advanced">
    <CollapsibleSection title="Advanced" :default-open="false">
      <!-- The chirp's alone: those packets are a product of sweep deconvolution, so there is nothing
           for a gate to delete in a noise or stepped estimate and the server ignores the flag there.
           Hidden rather than disabled, since a control that cannot apply is not a setting. -->
      <label
        v-if="form.stimulus === 'Chirp'"
        class="tb-check-row"
        title="Deconvolving a chirp turns each harmonic the DUT produces into its own small impulse, sitting a fixed time ahead of the main one. Those add a fine ripple to |Z| and phase over whatever band the DUT distorts in, and no amount of averaging or smoothing removes them. This cuts them out of the impulse response before the spectrum is taken, at the cost of halving the frequency resolution. A passive load distorts far too little to need it; turn it on for an amplifier input or anything nonlinear whose trace shows fine ripple."
      >
        <input v-model="form.applySweepGate" type="checkbox" :disabled="running" />
        Gate the sweep's harmonic packets
      </label>

      <label
        class="tb-field"
        title="The analyzer's own input (about 100 kΩ, from the QA403 datasheet) hangs off the measurement node in parallel with the DUT, so the divider reads DUT ∥ input rather than the DUT alone. The error is roughly Z_dut / Z_in: nothing for an 8 Ω driver or a 1 kΩ load, a factor of two for a 100 kΩ valve grid. Enter the figure and it is taken back out of both the measurement and the open calibration. Blank means infinite — right for every passive load — and there is deliberately no default, since a guessed one would silently bias every high-impedance reading."
      >
        Analyzer input impedance (Ω, blank = ignore)
        <input
          v-model.number="form.analyzerInputOhms"
          type="number"
          min="1"
          step="any"
          placeholder="from the QA403 datasheet"
          :disabled="running"
          class="tb-input"
        />
      </label>

    </CollapsibleSection>
  </RailItemPortal>

  <p v-if="invalid" class="text-xs text-amber-600 dark:text-amber-400">{{ invalid }}</p>

  <!-- The calibration captures' own rate-pair problem. Separate from `invalid` because it refuses a
       different button: this one does not block RUN, which plays the measurement stimulus. -->
  <p v-if="calibrationRatePairProblem" class="text-xs text-amber-600 dark:text-amber-400">
    {{ calibrationRatePairProblem }}
  </p>
  <p v-if="calibrationCeilingProblem" class="text-xs text-amber-600 dark:text-amber-400">
    {{ calibrationCeilingProblem }}
  </p>
</template>
