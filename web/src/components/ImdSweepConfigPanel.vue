<script setup lang="ts">
import { clampNumberField } from '../numberField'
import { computed, nextTick, reactive, watch } from 'vue'
import type { ImdMethodName, ImdSweepStartRequest, ImdVsAmplitudeParameters, SweepLevelUnit, WindowType } from '../api/client'
import { isPowerMode, levelUnitsFor } from '../measurements/levelMode'
import {
  LEVEL_RANGE_MODES,
  activeLevelRange,
  applyStoredLevelRange,
  createLevelRangeForm,
  isOutputReferred,
  levelRangeInvalid,
  levelRangeRequestOf,
  outputLadder,
  setLevelRangeEnd,
  setLevelRangeStart,
  setLevelRangeUnit,
  storedLevelRangeOf,
  MAX_REST_SECONDS,
  activeStopFrom,
  restInvalid,
  restSecondsTotal,
  setStopFrom,
  stopFromInvalid,
  stopFromUnitLabel,
} from '../sweep/levelRange'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { useLoadOhms } from '../composables/useLoadOhms'
import { useCaptureDelay } from '../composables/useCaptureDelay'
import { useProjects } from '../composables/useProjects'
import {
  dimAmplitudeSumFactor,
  IMD_DEFAULT_MAX_ORDER,
  IMD_SWEEP_PRESETS,
  imdPreset,
  squareHarmonicCount,
  type ImdPresetId,
} from '../imd/presets'
import CollapsibleSection from './CollapsibleSection.vue'
import EstimateBadge from './EstimateBadge.vue'
import BandwidthField from './BandwidthField.vue'
import { DEFAULT_BANDWIDTH } from '../weighting'
import { ladderOutputDbv, predictedNoiseFloors, sweepOverheadSeconds } from '../sweep/estimate'
import {
  estimateDurationSeconds,
  FIXED_SWEEP_FFT_SIZE,
  FIXED_SWEEP_SAMPLE_RATE_HZ,
  fixedSweepAnalysis,
  formatDuration,
  levelLadder,
  maxGeneratorVolt,
} from '../sweep/points'
import { vFrequency } from '../directives/frequency'

/**
 * Everything an IMD-vs-amplitude sweep needs, staged locally and only sent on Run — the THD
 * amplitude panel's model with the one tone replaced by a two-tone pair. A preset fixes the pair,
 * the ratio, the method and the order default; Custom frees them. The levels are sine-equivalent
 * volts: the single sine whose peak equals the pair's peak (see imd/presets.ts), which is what an
 * amplifier's rating is quoted against and why the same 7.9 V ceiling applies.
 */

const props = defineProps<{
  running: boolean
  /** The bench's sweep rates -- see AmplitudeSweepConfigPanel's prop of the same name. */
  sweepSampleRatesHz?: number[] | null
  /** The analyzer's output ranges, whose top one is the end-level ceiling. */
  outputRangesDbv?: number[] | null
  /** The analyzer's input ranges, which the estimate counts a noise floor per -- see sweep/estimate.ts. */
  inputRangesDbv?: number[] | null
}>()

const emit = defineEmits<{
  run: [request: ImdSweepStartRequest]
}>()

const { loadOhms } = useLoadOhms()
const { types, currentTypeId, markDirty } = useProjects()

/** Fixed as on the THD sweeps: 1.465 Hz bins put SMPTE's 60 Hz spacing 41 bins apart, far clear of the analyzer's 8-bin minimum. */
const SWEEP_SAMPLE_RATE_HZ = FIXED_SWEEP_SAMPLE_RATE_HZ
const SWEEP_FFT_SIZE = FIXED_SWEEP_FFT_SIZE
const SWEEP_WINDOW: WindowType = 'Hann'

/** What the run will analyse at on this bench -- the server resolves the same way at the start. */
const analysis = computed(() => fixedSweepAnalysis(props.sweepSampleRatesHz))
const binSizeHz = computed(() => analysis.value.sampleRateHz / analysis.value.fftSize)

/** IntermodulationAnalyzer.MinToneSpacingBins — closer than this and a product's skirt sits inside the carrier's own lobe. */
const MIN_TONE_SPACING_BINS = 8

/** ThdSweepRequest.MinAmplitudeVolt / MaxAmplitudeVolt, applied to the sine-equivalent level. */
const MIN_LEVEL_VOLT = 0.001

const METHODS: { value: ImdMethodName; label: string }[] = [
  { value: 'Smpte', label: 'SMPTE / DIN (sidebands re carrier)' },
  { value: 'Ccif', label: 'CCIF / ITU-R (difference tones)' },
]

const form = reactive({
  preset: 'Smpte' as ImdPresetId,
  toneLowHz: 60,
  toneHighHz: 7000,
  lowToHighRatio: 4,
  method: 'Smpte' as ImdMethodName,
  maxOrder: 5,
  startLevelVolt: 0.001,
  endLevelVolt: 1,
  stepsPerOctave: 5,
  processLeft: true,
  processRight: false,
  averageCount: 4,
  measureNoiseFloor: true,
  maxProductFreqHz: 20000,
  /**
   * The band this sweep's noise figures are read over: the **noise-floor trace**
   * (SweepCaptureSupport.MeanBandBinVrms), which is the only one of them that is drawn. A sweep's
   * own setting rather than inherited from whichever FFT measurement was open last (2026-10-14).
   *
   * Nearly separate from the product band limit beside it, and the exception is worth knowing:
   * a *null* product limit falls back to this band's upper edge
   * (SpectrumRecordAnalyzer: `: band.HiBinInclusive`). The panel always sends a figure, so in
   * practice the two are independent -- but they are not unrelated.
   */
  measurementLoFreqHz: DEFAULT_BANDWIDTH.loHz as number,
  measurementHiFreqHz: DEFAULT_BANDWIDTH.hiHz as number,
  /**
   * The early abort, the THD amplitude sweep's on the figure this sweep measures. Two fields for
   * one nullable setting, as that panel does it: unticking must not lose the threshold typed.
   */
  stopOnImd: false,
  stopImdPercent: 1,
  /** Seconds of silence before every point after the first, so an amplifier and its load cool. 0 is none. */
  restSeconds: 0,
})

/**
 * The highest sine-equivalent level this bench can play. Under DIM it is the ceiling divided by the
 * comb's amplitude sum (4.81 dB): the output range is chosen from the tones' summed amplitudes,
 * phases unseen, so a comb at the full ceiling would be called clipped. ImdSweepRequest.MaxGeneratorVolt.
 */
const maxLevelVolt = computed(() =>
  form.preset === 'Dim'
    ? maxGeneratorVolt(props.outputRangesDbv) / dimAmplitudeSumFactor(imdPreset('Dim'))
    : maxGeneratorVolt(props.outputRangesDbv),
)

/** The DIM comb's highest tone: the last odd square harmonic under its corner (28.35 kHz), which the rate has to clear. */
const dimHighestToneHz = computed(() => {
  const dim = imdPreset('Dim')
  const corner = dim.squareCornerHz ?? dim.highHz * 2
  return Math.max(form.toneHighHz, form.toneLowHz * (2 * squareHarmonicCount(form.toneLowHz, corner) - 1))
})

/**
 * Where the ladder's ends are given, and each output mode's own remembered ends -- see
 * sweep/levelRange.ts. At the DUT's output the target is the pair's sine-equivalent level there,
 * which is what the generator side is in, so "1 W" means the same peak drive as on the THD screen.
 */
const levelRange = reactive(createLevelRangeForm())

/**
 * The stop threshold's floor, kept per level mode in `levelRange` (a floor in volts read back as
 * watts being the bug the per-mode memory prevents). Through the drafts helper rather than v-model:
 * the box has to be genuinely empty -- "every point" -- and the model is a number or null.
 */
const drafts = useNumberDrafts()
const stopFromBox = computed(() => activeStopFrom(levelRange) ?? '')
const stopFromUnit = computed(() => stopFromUnitLabel(levelRange) + (isOutputReferred(levelRange) ? ' (sine-eq.)' : ' sine-eq.'))

function commitStopFrom(event: Event) {
  drafts.end('stopFrom')
  const text = (event.target as HTMLInputElement).value.trim()
  const value = text === '' ? null : Number(text)
  setStopFrom(levelRange, value !== null && Number.isFinite(value) ? value : null)
}
const outputReferred = computed(() => isOutputReferred(levelRange))
const rangeUnits = computed(() => levelUnitsFor(levelRange.mode))
const rangeStart = computed({
  get: () => activeLevelRange(levelRange)?.start ?? 0,
  set: (value: number) => setLevelRangeStart(levelRange, value),
})
const rangeEnd = computed({
  get: () => activeLevelRange(levelRange)?.end ?? 0,
  set: (value: number) => setLevelRangeEnd(levelRange, value),
})
const rangeUnit = computed({
  get: () => activeLevelRange(levelRange)?.unit ?? 'Volt',
  set: (unit: SweepLevelUnit) => setLevelRangeUnit(levelRange, unit),
})

const presetActive = computed(() => form.preset !== 'Custom')

/** The preset the form was last set from, so leaving DIM can take its 30 kHz product limit back with it. */
let appliedPreset: ImdPresetId = form.preset

/**
 * Picking a preset writes its pair, ratio, method and order default into the form; Custom leaves
 * whatever is there. DIM also pins its product band limit -- the square's own corner, where the FFT
 * screen's preset puts it -- and leaving DIM puts the default back, a 30 kHz limit carried over to
 * SMPTE being a setting nobody chose.
 */
function onPresetChange() {
  const leaving = appliedPreset
  appliedPreset = form.preset
  const p = imdPreset(form.preset)
  if (p.maxProductFreqHz !== undefined) form.maxProductFreqHz = p.maxProductFreqHz
  else if (leaving === 'Dim' && form.maxProductFreqHz === imdPreset('Dim').maxProductFreqHz) form.maxProductFreqHz = 20000
  if (form.preset === 'Custom') return
  form.toneLowHz = p.lowHz
  form.toneHighHz = p.highHz
  form.lowToHighRatio = p.ratio
  form.method = p.method
  form.maxOrder = p.defaultMaxOrder
}

function onMethodChange() {
  form.maxOrder = IMD_DEFAULT_MAX_ORDER[form.method]
}

const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

let restoring = false

function applyStoredParams(paramsJson: string) {
  let stored: Partial<ImdVsAmplitudeParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<ImdVsAmplitudeParameters>
  } catch {
    return
  }

  restoring = true
  // Reset first: a row written before the level mode existed carries none of it, and is a
  // generator-referred sweep -- not whatever the previous measurement had selected.
  Object.assign(levelRange, createLevelRangeForm())
  applyStoredLevelRange(levelRange, stored)
  // A preset the sweep does not offer restores as Custom: its two frequencies and ratio come back
  // below, so the pair is kept, but the select is not left on an option it does not offer --
  // which would render blank. Every preset is offered since DIM joined the sweep (2026-12-04).
  if (typeof stored.preset === 'string') {
    form.preset = IMD_SWEEP_PRESETS.some((p) => p.value === stored.preset) ? (stored.preset as ImdPresetId) : 'Custom'
    appliedPreset = form.preset
  }
  if (typeof stored.toneLowHz === 'number') form.toneLowHz = stored.toneLowHz
  if (typeof stored.toneHighHz === 'number') form.toneHighHz = stored.toneHighHz
  if (typeof stored.lowToHighRatio === 'number') form.lowToHighRatio = stored.lowToHighRatio
  if (stored.method === 'Smpte' || stored.method === 'Ccif') form.method = stored.method
  if (typeof stored.maxOrder === 'number') form.maxOrder = stored.maxOrder
  if (typeof stored.startLevelVolt === 'number') form.startLevelVolt = stored.startLevelVolt
  if (typeof stored.endLevelVolt === 'number') form.endLevelVolt = stored.endLevelVolt
  if (typeof stored.stepsPerOctave === 'number') form.stepsPerOctave = stored.stepsPerOctave
  if (typeof stored.loadOhms === 'number' && stored.loadOhms > 0) loadOhms.value = stored.loadOhms
  if (typeof stored.processLeft === 'boolean') form.processLeft = stored.processLeft
  if (typeof stored.processRight === 'boolean') form.processRight = stored.processRight
  if (typeof stored.averageCount === 'number') form.averageCount = stored.averageCount
  if (typeof stored.measureNoiseFloor === 'boolean') form.measureNoiseFloor = stored.measureNoiseFloor
  // Null in the record means "the measurement band" — 20 kHz on the pipeline's defaults.
  form.maxProductFreqHz = typeof stored.maxProductFreqHz === 'number' ? stored.maxProductFreqHz : 20000
  // Absent on a sweep saved before the band was one of its settings; those ran on whatever the
  // live pipeline held, which is unknowable now, so the default stands rather than a guess.
  if (typeof stored.measurementLoFreqHz === 'number') form.measurementLoFreqHz = stored.measurementLoFreqHz
  if (typeof stored.measurementHiFreqHz === 'number') form.measurementHiFreqHz = stored.measurementHiFreqHz
  // Stored as one nullable number; the form keeps the checkbox and the value apart so unticking
  // does not lose the threshold the user typed.
  if (typeof stored.stopImdPercent === 'number' && stored.stopImdPercent > 0) {
    form.stopOnImd = true
    form.stopImdPercent = stored.stopImdPercent
  } else if (stored.stopImdPercent === null) {
    form.stopOnImd = false
  }
  // Absent on a row written before 2026-12-04, which had no rest.
  form.restSeconds = typeof stored.restSeconds === 'number' && stored.restSeconds >= 0 ? stored.restSeconds : 0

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
  [form, loadOhms, levelRange],
  () => {
    if (!restoring) markDirty()
  },
  { deep: true },
)

const gridVolt = computed(() =>
  outputReferred.value
    ? outputLadder(levelRange, form.stepsPerOctave)
    : form.startLevelVolt > 0 && form.endLevelVolt > form.startLevelVolt
    ? levelLadder(form.startLevelVolt, form.endLevelVolt, Math.max(1, form.stepsPerOctave))
    : [],
)

const pointCount = computed(() => gridVolt.value.length)

/** Captures an output-referred run spends beyond one a point -- see AmplitudeSweepConfigPanel's own. */
const levelSearchCaptures = computed(() => (outputReferred.value ? Math.ceil(pointCount.value / 4) : 0))

/**
 * What the run spends outside its points: a noise floor per pair of input and output range the
 * ladder is predicted to use, and the level search before the first point -- see sweep/estimate.ts.
 */
const overheadSeconds = computed(() =>
  sweepOverheadSeconds({
    measureNoiseFloor: form.measureNoiseFloor,
    noiseFloorRanges: predictedNoiseFloors(
      ladderOutputDbv(gridVolt.value, outputReferred.value && isPowerMode(levelRange.mode), loadOhms.value),
      props.inputRangesDbv ?? undefined,
      props.outputRangesDbv ?? undefined,
    ),
    outputReferred: outputReferred.value,
    probeRecordSeconds: analysis.value.fftSize / analysis.value.sampleRateHz,
    averageCount: form.averageCount,
    hopFraction: 0.5,
    settleSeconds: perPointDiscardSeconds.value,
  }),
)

const { captureDelayMs } = useCaptureDelay()
const perPointDiscardSeconds = computed(() => 0.065 + captureDelayMs.value / 1000)

const durationLabel = computed(() =>
  formatDuration(
    estimateDurationSeconds(
      pointCount.value + levelSearchCaptures.value, analysis.value.fftSize, analysis.value.sampleRateHz, form.averageCount, 0.5, perPointDiscardSeconds.value,
    ) + restSecondsTotal(form.restSeconds, pointCount.value) + overheadSeconds.value,
  ),
)

const minSpacingHz = computed(() => MIN_TONE_SPACING_BINS * binSizeHz.value)

const invalid = computed(() => {
  if (!(form.toneLowHz > 0)) return 'The low tone must be a positive frequency.'
  if (!(form.toneHighHz > form.toneLowHz)) return 'The high tone must be above the low tone.'
  if (!(form.toneHighHz < 0.98 * (analysis.value.sampleRateHz / 2))) return 'The high tone must be below Nyquist.'
  if (form.preset === 'Dim' && !(dimHighestToneHz.value <= 0.98 * (analysis.value.sampleRateHz / 2))) {
    return `The DIM square is played to 30 kHz, so its highest harmonic (${Math.round(dimHighestToneHz.value)} Hz) needs a sample rate this bench does not sweep at.`
  }
  if (form.toneLowHz < minSpacingHz.value) return `The low tone must be at least ${minSpacingHz.value.toFixed(1)} Hz at this resolution.`
  if (form.toneHighHz - form.toneLowHz < minSpacingHz.value) return `The tones must be at least ${minSpacingHz.value.toFixed(1)} Hz apart.`
  if (!(form.lowToHighRatio > 0)) return 'The amplitude ratio must be positive.'
  if (!(form.maxOrder >= 2 && form.maxOrder <= 12)) return 'Max order must be between 2 and 12.'
  if (outputReferred.value) {
    const rangeProblem = levelRangeInvalid(levelRange, loadOhms.value)
    if (rangeProblem) return rangeProblem
  } else {
    if (!(form.startLevelVolt >= MIN_LEVEL_VOLT)) return `Start level must be at least ${MIN_LEVEL_VOLT * 1000} mV.`
    if (!(form.endLevelVolt > form.startLevelVolt)) return 'End level must be above the start level.'
    if (form.endLevelVolt > maxLevelVolt.value) {
      return form.preset === 'Dim'
        ? `End level must be at most ${maxLevelVolt.value.toFixed(2)} V — the ceiling of the widest output range, less the 4.81 dB the DIM comb’s summed amplitudes take.`
        : `End level must be at most ${maxLevelVolt.value.toFixed(2)} V — the ceiling of the widest output range.`
    }
  }
  if (!form.processLeft && !form.processRight) return 'Select at least one channel.'
  if (!(loadOhms.value > 0)) return 'A load above 0 Ω is needed to report output power.'
  if (!(form.maxProductFreqHz > 0)) return 'The product band limit must be positive.'
  if (form.stopOnImd && !(form.stopImdPercent > 0)) return 'The IMD stop threshold must be above 0 %.'
  if (form.stopOnImd) {
    const floorProblem = stopFromInvalid(levelRange)
    if (floorProblem) return floorProblem
  }
  const restProblem = restInvalid(form.restSeconds)
  if (restProblem) return restProblem
  return null
})

/** The threshold as the server takes it: a number when armed, null for "sweep to the end". */
const stopImdPercent = computed(() => (form.stopOnImd ? form.stopImdPercent : null))

/** The floor as the server takes it: only with the threshold armed, and null for "test every point". */
const stopFromLevel = computed(() => (form.stopOnImd ? activeStopFrom(levelRange) : null))

defineExpose({ run, invalid, buildParamsJson })

/** The form as an `ImdVsAmplitudeParameters`, for `measurement_type.params_json` — every non-defaulted field written, as the server binds constructor parameters. */
function buildParamsJson(): string {
  const parameters: ImdVsAmplitudeParameters = {
    preset: form.preset,
    toneLowHz: form.toneLowHz,
    toneHighHz: form.toneHighHz,
    lowToHighRatio: form.lowToHighRatio,
    method: form.method,
    maxOrder: form.maxOrder,
    startLevelVolt: form.startLevelVolt,
    endLevelVolt: form.endLevelVolt,
    stepsPerOctave: form.stepsPerOctave,
    loadOhms: loadOhms.value,
    processLeft: form.processLeft,
    processRight: form.processRight,
    fftSize: SWEEP_FFT_SIZE,
    window: SWEEP_WINDOW,
    averageCount: form.averageCount,
    sampleRateHz: SWEEP_SAMPLE_RATE_HZ,
    measureNoiseFloor: form.measureNoiseFloor,
    maxProductFreqHz: form.maxProductFreqHz,
    stopImdPercent: stopImdPercent.value,
    stopFromLevel: stopFromLevel.value,
    restSeconds: form.restSeconds,
    measurementLoFreqHz: form.measurementLoFreqHz,
    measurementHiFreqHz: form.measurementHiFreqHz,
    ...storedLevelRangeOf(levelRange),
  }
  return JSON.stringify(parameters)
}

function run() {
  if (invalid.value) return
  emit('run', {
    preset: form.preset,
    toneLowHz: form.toneLowHz,
    toneHighHz: form.toneHighHz,
    lowToHighRatio: form.lowToHighRatio,
    method: form.method,
    maxOrder: form.maxOrder,
    startLevelVolt: form.startLevelVolt,
    endLevelVolt: form.endLevelVolt,
    stepsPerOctave: form.stepsPerOctave,
    loadOhms: loadOhms.value,
    processLeft: form.processLeft,
    processRight: form.processRight,
    averageCount: form.averageCount,
    measureNoiseFloor: form.measureNoiseFloor,
    maxProductFreqHz: form.maxProductFreqHz,
    stopImdPercent: stopImdPercent.value,
    stopFromLevel: stopFromLevel.value,
    restSeconds: form.restSeconds,
    measurementLoFreqHz: form.measurementLoFreqHz,
    measurementHiFreqHz: form.measurementHiFreqHz,
    ...levelRangeRequestOf(levelRange),
  })
}
</script>

<template>
  <CollapsibleSection title="Sweep">
    <label
      class="tb-field"
      title="A standard two-tone test. SMPTE and DIN modulate a small HF carrier with a large LF tone (4:1); CCIF plays two equal tones a kilohertz apart at the top of the band. Custom frees the pair."
    >
      IMD preset
      <select
        v-model="form.preset"
        :disabled="running"
        class="tb-input"
        @change="onPresetChange"
      >
        <option v-for="p in IMD_SWEEP_PRESETS" :key="p.value" :value="p.value">{{ p.label }}</option>
      </select>
    </label>

    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="The lower tone — SMPTE's modulating tone, CCIF's f1.">
        Tone 1 (Hz)
        <input v-frequency="{ below: form.toneHighHz, belowName: 'the high tone' }"
          v-model.number="form.toneLowHz"
          type="text"
          min="1"
          step="any"
          :disabled="running || presetActive"
          class="rounded border border-neutral-300 px-2 py-1 disabled:opacity-60 dark:border-neutral-700"
        />
      </label>
      <label class="tb-field" title="The upper tone — SMPTE's carrier, CCIF's f2.">
        Tone 2 (Hz)
        <input v-frequency="{ above: form.toneLowHz, aboveName: 'the low tone' }"
          v-model.number="form.toneHighHz"
          type="text"
          min="1"
          step="any"
          :disabled="running || presetActive"
          class="rounded border border-neutral-300 px-2 py-1 disabled:opacity-60 dark:border-neutral-700"
        />
      </label>
    </div>

    <label
      class="tb-field"
      title="Amplitude of tone 1 over tone 2. 4 (12 dB) for SMPTE/DIN, 1 for CCIF."
    >
      Ratio (low:high)
      <input
        v-model.number="form.lowToHighRatio"
        type="number"
        min="0.01"
        step="any"
        :disabled="running || presetActive"
        class="w-20 rounded border border-neutral-300 px-2 py-1 disabled:opacity-60 dark:border-neutral-700"
      />
    </label>

    <label
      class="tb-field"
      title="SMPTE/DIN: sidebands f2 ± n·f1, relative to the HF carrier. CCIF: difference products |m·f1 − n·f2|, relative to the RMS sum of both tones."
    >
      Method
      <select
        v-model="form.method"
        :disabled="running"
        class="tb-input"
        @change="onMethodChange"
      >
        <option v-for="m in METHODS" :key="m.value" :value="m.value">{{ m.label }}</option>
      </select>
    </label>

    <label
      class="tb-field"
      title="Highest product order counted. SMPTE 5 = four sideband pairs; CCIF 3 = the 2nd-order difference tone plus both 3rd-order products."
    >
      Max order
      <input
        v-model.number="form.maxOrder"
        type="number"
        min="2"
        max="12"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <label
      class="tb-field"
      title="Where the ladder's two ends are given. Generator voltage steps the drive itself. The two output modes give the ends at the DUT's output, as the pair's sine-equivalent level there -- 10 mW to 2 W into the load, say -- and find each point's generator level on the measured output: predicted from the previous point's gain, corrected if it lands more than 0.2 dB off, at most three captures a point. A level the DUT cannot reach with the generator at its ceiling ends the sweep."
    >
      Level mode
      <select v-model="levelRange.mode" :disabled="running" class="tb-input">
        <option v-for="mode in LEVEL_RANGE_MODES" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
      </select>
    </label>

    <div v-if="outputReferred" class="grid grid-cols-[1fr_1fr_0.8fr] gap-2.5">
      <label class="tb-field" title="Lowest output level measured, as the pair's sine-equivalent level at the DUT's output. The sweep steps upward from here.">
        {{ isPowerMode(levelRange.mode) ? 'Start power' : 'Start' }}
        <input v-model.number="rangeStart" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="Highest output level measured. A level the DUT cannot reach with the generator at its ceiling ends the sweep there.">
        {{ isPowerMode(levelRange.mode) ? 'End power' : 'End' }}
        <input v-model.number="rangeEnd" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field">
        Unit
        <select v-model="rangeUnit" :disabled="running" class="tb-input">
          <option v-for="unit in rangeUnits" :key="unit.value" :value="unit.value">{{ unit.label }}</option>
        </select>
      </label>
    </div>

    <div v-else class="grid grid-cols-2 gap-2.5">
      <label
        class="tb-field"
        title="Lowest generator level, as the single sine whose peak equals the pair's peak. The sweep steps upward from here."
      >
        Start (V sine-eq.)
        <input
          v-model.number="form.startLevelVolt"
          type="number"
          :min="MIN_LEVEL_VOLT"
          :max="maxLevelVolt"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
      <label class="tb-field" title="Highest generator level -- at most the widest output range's full scale at the pair's peak, 7.9 V on a QA403.">
        End (V sine-eq.)
        <input
          v-model.number="form.endLevelVolt"
          type="number"
          :min="MIN_LEVEL_VOLT"
          :max="maxLevelVolt"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
    </div>

    <div class="grid grid-cols-2 gap-2.5">
      <label
        class="tb-field"
        title="How many measurement points per doubling of level."
      >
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
      <label class="tb-field" title="Averages per point. More averages lower the noise floor of every reading.">
        Averages per point
        <input
          v-model.number="form.averageCount"
          type="number"
          min="1"
          max="64"
          :disabled="running"
          class="tb-input"
        />
      </label>
    </div>

    <label
      class="tb-field"
      title="Amplifier load. Used to report output power per point, and for the output-power x axis."
    >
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

    <div class="flex gap-5">
      <label class="tb-check-row">
        <input v-model="form.processLeft" type="checkbox" :disabled="running" />
        Left
      </label>
      <label class="tb-check-row">
        <input v-model="form.processRight" type="checkbox" :disabled="running" />
        Right
      </label>
    </div>

    <div class="text-xs">
    </div>

    <BandwidthField
      v-model:lo-hz="form.measurementLoFreqHz"
      v-model:hi-hz="form.measurementHiFreqHz"
      :disabled="running"
      hint="The band the noise-floor trace is measured over. It does not bound the IMD products: the product band limit below does that."
    />

    <label
      class="tb-check-row"
      title="Captures a generator-off record for each input range the sweep uses, so the chart can show the residual the distortion traces sit above against the analyzer's own floor at the range each point was measured on. Usually one; a wide level sweep takes one more each time the range steps up, a couple of seconds each."
    >
      <input v-model="form.measureNoiseFloor" type="checkbox" :disabled="running" />
      Measure noise floor first
    </label>

    <label
      class="tb-field"
      title="Highest product frequency counted — the tutorial's 'in-band products only'. At 20 kHz the CCIF 19 + 20 kHz test counts 18 kHz and omits 21 kHz; widen it to count the products above the band too."
    >
      Product band limit (Hz)
      <input v-frequency
        v-model.number="form.maxProductFreqHz"
        type="text"
        min="1"
        step="any"
        :disabled="running"
        class="tb-input w-28"
      />
    </label>

    <label
      class="tb-check-row flex-wrap"
      title="Ends the sweep as soon as a measured channel's IMD exceeds this figure. The point that crossed it is kept — it is the one that says where the DUT gave up — so the DUT is driven one step past the threshold. Off: the sweep runs to its end level."
    >
      <input v-model="form.stopOnImd" type="checkbox" :disabled="running" />
      <span class="whitespace-nowrap">Stop when IMD exceeds</span>
      <!-- The box gets a width of its own and the row wraps as two whole things -- see
           AmplitudeSweepConfigPanel, whose own label broke over three lines in a 226 px rail. -->
      <span class="flex items-center gap-2">
        <input
          v-model.number="form.stopImdPercent"
          type="number"
          step="0.1"
          :disabled="running || !form.stopOnImd"
          @change="form.stopImdPercent = clampNumberField(form.stopImdPercent, 0.001)"
          class="tb-input w-18 shrink-0"
        />
        %
      </span>
    </label>

    <!-- Under the threshold it qualifies, and only while that is armed. Empty is every point. -->
    <label
      v-if="form.stopOnImd"
      class="tb-field"
      title="The threshold is tested only from this level up, in the same quantity as the sweep's own ends. Below it the points are measured and kept but cannot stop the sweep: at the bottom of a wide sweep the IMD figure is noise-limited and can read high long before the DUT is anywhere near giving up. Empty tests every point."
    >
      Only from level
      <span class="flex items-center gap-2">
        <input
          type="number"
          step="any"
          placeholder="every point"
          :value="drafts.show('stopFrom', stopFromBox)"
          :disabled="running"
          class="tb-input"
          @input="drafts.type('stopFrom', $event)"
          @change="commitStopFrom($event)"
          @blur="drafts.end('stopFrom')"
        />
        <span class="shrink-0 whitespace-nowrap">{{ stopFromUnit }}</span>
      </span>
    </label>

    <label
      class="tb-field"
      title="Seconds the generator is silenced before every point after the first, so an amplifier and its load cool between levels. The capture delay still applies after it, as after any stimulus change. 0 is no rest."
    >
      Rest between points (s)
      <input
        v-model.number="form.restSeconds"
        type="number"
        step="any"
        :max="MAX_REST_SECONDS"
        :disabled="running"
        class="tb-input"
        @change="form.restSeconds = clampNumberField(form.restSeconds, 0, MAX_REST_SECONDS)"
      />
    </label>



    <p v-if="invalid" class="text-xs text-red-600 dark:text-red-400">{{ invalid }}</p>

    <template #footer>
      <p
        class="leading-snug"
        title="Fixed for a sweep: this resolution keeps the SMPTE tones dozens of bins apart. 192 kHz where the bench has it; otherwise the same bin width at a rate it does have."
      >
        Analysis: {{ analysis.sampleRateHz / 1000 }} kHz · {{ analysis.fftSize }} points ·
        {{ binSizeHz.toFixed(3) }} Hz per bin
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <EstimateBadge kind="points" title="How many levels the sweep will measure.">≈ {{ pointCount }} points</EstimateBadge>
        <EstimateBadge kind="time" title="Roughly how long the whole sweep will take.">≈ {{ durationLabel }}</EstimateBadge>
      </div>
    </template>
  </CollapsibleSection>
</template>
