<script setup lang="ts">
import { clampNumberField } from '../numberField'
import { computed, nextTick, reactive, watch } from 'vue'
import type { SweepLevelUnit, ThdAmplitudeSweepStartRequest, ThdVsAmplitudeParameters, WindowType } from '../api/client'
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
 * Everything a THD-vs-amplitude sweep needs, staged locally and only sent on Run — the same
 * staged-not-live model SweepConfigPanel and the Acquisition fields use, because none of these can
 * be changed mid-sweep anyway.
 *
 * The frequency-sweep panel's counterpart, minus adaptive resolution (one frequency has nothing to
 * adapt to), which the server rejects outright -- see ThdSweepRequest.ValidateAmplitudeSweep. What it
 * gains is the fixed frequency and the ladder's two ends, which the Level mode puts at the generator
 * (Start/End in volts) or, since 2026-12-04, at the DUT's output -- "10 mW to 2 W into 8 ohm", each
 * point's generator level then found on the measured output (sweep/levelRange.ts). The noise-floor
 * pass is offered on both axes.
 */

const props = defineProps<{
  running: boolean
  /**
   * The rates a sweep may run at on this bench, from `DeviceRanges.sweepSampleRatesHz` -- the
   * analysis is 192 kHz / 131072 where the bench has 192 kHz, otherwise the same bin at a rate it
   * does have (fixedSweepAnalysis). Undefined until the device has answered, which keeps 192 kHz.
   */
  sweepSampleRatesHz?: number[] | null
  /** The analyzer's output ranges, whose top one is the end-voltage ceiling. */
  outputRangesDbv?: number[] | null
  /** The analyzer's input ranges, which the estimate counts a noise floor per -- see sweep/estimate.ts. */
  inputRangesDbv?: number[] | null
}>()

const emit = defineEmits<{
  run: [request: ThdAmplitudeSweepStartRequest]
}>()

const { loadOhms } = useLoadOhms()
const { types, currentTypeId, markDirty } = useProjects()

/**
 * Fixed, exactly as on the frequency screen and for the same reason: the harmonic analysis needs the
 * fundamental several bins up, and 192 kHz / 131072 gives 1.465 Hz bins and a 0.68 s record. The
 * server enforces the same floor in ThdSweepRequest.Validate; this just stops anyone walking into
 * it. Hann because the tone is snapped to a coherent bin and the harmonic analysis assumes that
 * mainlobe shape.
 */
const SWEEP_SAMPLE_RATE_HZ = FIXED_SWEEP_SAMPLE_RATE_HZ
const SWEEP_FFT_SIZE = FIXED_SWEEP_FFT_SIZE
const SWEEP_WINDOW: WindowType = 'Hann'

/** What the run will analyse at on this bench -- the server resolves the same way at the start. */
const analysis = computed(() => fixedSweepAnalysis(props.sweepSampleRatesHz))
const binSizeHz = computed(() => analysis.value.sampleRateHz / analysis.value.fftSize)

/** Bins the fundamental must be up before its harmonics can be measured — ThdSweepRequest.MinFundamentalBins. */
const MIN_FUNDAMENTAL_BINS = 5

/** ThdSweepRequest.MinAmplitudeVolt, and the bench's own output ceiling (7.9 V, the QA403's 18 dBV rung, where it is not known). */
const MIN_AMPLITUDE_VOLT = 0.001
const maxAmplitudeVolt = computed(() => maxGeneratorVolt(props.outputRangesDbv))

const form = reactive({
  fixedFreqHz: 1000,
  startAmplitudeVolt: 0.001,
  endAmplitudeVolt: 1,
  stepsPerOctave: 5,
  processLeft: true,
  processRight: false,
  averageCount: 4,
  measureNoiseFloor: true,
  /**
   * The band this sweep's noise figures are read over: the noise-floor trace
   * (SweepCaptureSupport.MeanBandBinVrms over this band) and the THD+N and SNR on every point,
   * all three of which are chart traces since 2026-10-14. It explicitly does *not* bound the
   * harmonics: BuildSweepOptions sets
   * HarmonicMaxFreqHz to Nyquist instead, because bounded at 20 kHz every harmonic of a point above
   * ~7 kHz is out of band and THD reads exactly 0 -- see SpectrumPipelineOptions.HarmonicMaxFreqHz.
   *
   * A sweep's own setting rather than inherited from whichever FFT measurement was open last,
   * which is what it was until 2026-10-14.
   */
  measurementLoFreqHz: DEFAULT_BANDWIDTH.loHz as number,
  measurementHiFreqHz: DEFAULT_BANDWIDTH.hiHz as number,
  stopOnThd: false,
  stopThdPercent: 1,
  /** Seconds of silence before every point after the first, so an amplifier and its load cool. 0 is none. */
  restSeconds: 0,
})

/** Where the ladder's ends are given, and each output mode's own remembered ends -- see sweep/levelRange.ts. */
const levelRange = reactive(createLevelRangeForm())

/**
 * The stop threshold's floor, kept per level mode in `levelRange` (a floor in volts read back as
 * watts being the bug the per-mode memory prevents). Through the drafts helper rather than v-model:
 * the box has to be genuinely empty -- "every point" -- and the model is a number or null.
 */
const drafts = useNumberDrafts()
const stopFromBox = computed(() => activeStopFrom(levelRange) ?? '')
const stopFromUnit = computed(() => stopFromUnitLabel(levelRange) + '')

function commitStopFrom(event: Event) {
  drafts.end('stopFrom')
  const text = (event.target as HTMLInputElement).value.trim()
  const value = text === '' ? null : Number(text)
  setStopFrom(levelRange, value !== null && Number.isFinite(value) ? value : null)
}
const outputReferred = computed(() => isOutputReferred(levelRange))
const rangeUnits = computed(() => levelUnitsFor(levelRange.mode))

// Writable views of the selected output mode's slot, so the three boxes below bind with v-model and
// each mode keeps its own figures.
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

/**
 * A sweep type's settings live here and nowhere else — unlike the FFT screen, none of these are
 * server state the host could snapshot on its own. So this panel both reads and writes
 * `measurement_type.params_json` for the ThdVsAmplitude kind: it loads the stored settings when a
 * type is selected, flags the type dirty on any edit, and hands the JSON back to App.vue on save.
 */
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

// Suppresses the dirty watcher while applyStoredParams writes the form — loading a type's saved
// settings is the opposite of an unsaved edit.
let restoring = false

function applyStoredParams(paramsJson: string) {
  let stored: Partial<ThdVsAmplitudeParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<ThdVsAmplitudeParameters>
  } catch {
    return
  }

  // Guarded field by field rather than Object.assign'd: another kind's params_json parses fine and
  // would otherwise overwrite the form with undefined.
  restoring = true
  // Reset first: a row written before the level mode existed carries none of it, and is a
  // generator-referred sweep -- not whatever the previous measurement had selected.
  Object.assign(levelRange, createLevelRangeForm())
  applyStoredLevelRange(levelRange, stored)
  if (typeof stored.fixedFreqHz === 'number') form.fixedFreqHz = stored.fixedFreqHz
  if (typeof stored.startAmplitudeVolt === 'number') form.startAmplitudeVolt = stored.startAmplitudeVolt
  if (typeof stored.endAmplitudeVolt === 'number') form.endAmplitudeVolt = stored.endAmplitudeVolt
  if (typeof stored.stepsPerOctave === 'number') form.stepsPerOctave = stored.stepsPerOctave
  if (typeof stored.loadOhms === 'number' && stored.loadOhms > 0) loadOhms.value = stored.loadOhms
  if (typeof stored.processLeft === 'boolean') form.processLeft = stored.processLeft
  if (typeof stored.processRight === 'boolean') form.processRight = stored.processRight
  if (typeof stored.averageCount === 'number') form.averageCount = stored.averageCount
  if (typeof stored.measureNoiseFloor === 'boolean') form.measureNoiseFloor = stored.measureNoiseFloor
  // Absent on a sweep saved before the band was one of its settings; those ran on whatever the
  // live pipeline held, which is unknowable now, so the default stands rather than a guess.
  if (typeof stored.measurementLoFreqHz === 'number') form.measurementLoFreqHz = stored.measurementLoFreqHz
  if (typeof stored.measurementHiFreqHz === 'number') form.measurementHiFreqHz = stored.measurementHiFreqHz
  // Stored as one nullable number; the form keeps the checkbox and the value apart so unticking
  // does not lose the threshold the user typed.
  if (typeof stored.stopThdPercent === 'number' && stored.stopThdPercent > 0) {
    form.stopOnThd = true
    form.stopThdPercent = stored.stopThdPercent
  } else if (stored.stopThdPercent === null) {
    form.stopOnThd = false
  }
  // Absent on a row written before 2026-12-04, which had no rest.
  form.restSeconds = typeof stored.restSeconds === 'number' && stored.restSeconds >= 0 ? stored.restSeconds : 0

  // The form writes land in this tick; the watcher runs on the next one, so the flag has to survive
  // until then.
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

// Deep, rather than a @change on each input: every field here is part of the stored configuration,
// so "something in the form moved" is exactly the condition.
watch(
  [form, loadOhms, levelRange],
  () => {
    if (!restoring) markDirty()
  },
  { deep: true },
)

/**
 * The levels the sweep will step -- the same log grid the server builds: generator volts, or an
 * output-referred ladder's targets in their own quantity (watts or volts).
 */
const grid = computed(() =>
  outputReferred.value
    ? outputLadder(levelRange, form.stepsPerOctave)
    : form.startAmplitudeVolt > 0 && form.endAmplitudeVolt > form.startAmplitudeVolt
      ? levelLadder(form.startAmplitudeVolt, form.endAmplitudeVolt, Math.max(1, form.stepsPerOctave))
      : [],
)

const pointCount = computed(() => grid.value.length)

/**
 * Captures beyond one per point that an output-referred run spends: the level probe before the
 * first point (a few), and a correction now and then near the clip. A rough figure on purpose --
 * the estimate is a badge -- and zero at the generator, where nothing is searched for.
 */
const levelSearchCaptures = computed(() => (outputReferred.value ? Math.ceil(pointCount.value / 4) : 0))

/**
 * What the run spends outside its points: a noise floor per pair of input and output range the
 * ladder is predicted to use, and the level search before the first point -- see sweep/estimate.ts.
 */
const overheadSeconds = computed(() =>
  sweepOverheadSeconds({
    measureNoiseFloor: form.measureNoiseFloor,
    noiseFloorRanges: predictedNoiseFloors(
      ladderOutputDbv(grid.value, outputReferred.value && isPowerMode(levelRange.mode), loadOhms.value),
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

// Discarded at the front of every point on top of the ~65 ms stimulus latency -- see
// useCaptureDelay -- so it belongs in the estimate the same way the latency does.
const { captureDelayMs } = useCaptureDelay()
const perPointDiscardSeconds = computed(() => 0.065 + captureDelayMs.value / 1000)

const durationLabel = computed(() =>
  formatDuration(
    estimateDurationSeconds(
      pointCount.value + levelSearchCaptures.value, analysis.value.fftSize, analysis.value.sampleRateHz, form.averageCount, 0.5, perPointDiscardSeconds.value,
    ) + restSecondsTotal(form.restSeconds, pointCount.value) + overheadSeconds.value,
  ),
)

/** The lowest tone this resolution can carry a harmonic analysis at — matches the server's rejection. */
const minFreqHz = computed(() => MIN_FUNDAMENTAL_BINS * binSizeHz.value)

const invalid = computed(() => {
  if (!(form.fixedFreqHz >= minFreqHz.value))
    return `Frequency must be at least ${minFreqHz.value.toFixed(1)} Hz — below that the fundamental is too few bins up to separate from its own harmonics.`
  if (!(form.fixedFreqHz <= 0.98 * (analysis.value.sampleRateHz / 2)))
    return `Frequency must be below ${Math.floor(0.98 * (analysis.value.sampleRateHz / 2))} Hz at ${analysis.value.sampleRateHz / 1000} kHz.`
  if (outputReferred.value) {
    const rangeProblem = levelRangeInvalid(levelRange, loadOhms.value)
    if (rangeProblem) return rangeProblem
  } else {
    if (!(form.startAmplitudeVolt >= MIN_AMPLITUDE_VOLT))
      return `Start voltage must be at least ${MIN_AMPLITUDE_VOLT * 1000} mV.`
    if (!(form.endAmplitudeVolt > form.startAmplitudeVolt)) return 'End voltage must be above the start voltage.'
    if (form.endAmplitudeVolt > maxAmplitudeVolt.value)
      return `End voltage must be at most ${maxAmplitudeVolt.value.toFixed(2)} V — the ceiling of the widest output range.`
  }
  if (!form.processLeft && !form.processRight) return 'Select at least one channel.'
  // Unconditional here, unlike the frequency sweep: the chart can plot output power against the
  // swept level, and that needs a load whichever way the sweep was set up.
  if (!(loadOhms.value > 0)) return 'A load above 0 Ω is needed to report output power.'
  if (form.stopOnThd && !(form.stopThdPercent > 0)) return 'The THD stop threshold must be above 0 %.'
  if (form.stopOnThd) {
    const floorProblem = stopFromInvalid(levelRange)
    if (floorProblem) return floorProblem
  }
  const restProblem = restInvalid(form.restSeconds)
  if (restProblem) return restProblem
  return null
})

/** The threshold as the server takes it: a number when armed, null for "sweep to the end". */
const stopThdPercent = computed(() => (form.stopOnThd ? form.stopThdPercent : null))

/** The floor as the server takes it: only with the threshold armed, and null for "test every point". */
const stopFromLevel = computed(() => (form.stopOnThd ? activeStopFrom(levelRange) : null))

defineExpose({ run, invalid, buildParamsJson })

/**
 * The form as a `ThdVsAmplitudeParameters`, for `measurement_type.params_json`. Every field the
 * record declares without a default is written: the server's deserializer binds constructor
 * parameters and treats a missing one as an error, so a partial object would fail to load rather
 * than fall back.
 */
function buildParamsJson(): string {
  const parameters: ThdVsAmplitudeParameters = {
    fixedFreqHz: form.fixedFreqHz,
    startAmplitudeVolt: form.startAmplitudeVolt,
    endAmplitudeVolt: form.endAmplitudeVolt,
    stepsPerOctave: form.stepsPerOctave,
    loadOhms: loadOhms.value,
    processLeft: form.processLeft,
    processRight: form.processRight,
    fftSize: SWEEP_FFT_SIZE,
    window: SWEEP_WINDOW,
    averageCount: form.averageCount,
    sampleRateHz: SWEEP_SAMPLE_RATE_HZ,
    measureNoiseFloor: form.measureNoiseFloor,
    stopThdPercent: stopThdPercent.value,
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
    fixedFreqHz: form.fixedFreqHz,
    startAmplitudeVolt: form.startAmplitudeVolt,
    endAmplitudeVolt: form.endAmplitudeVolt,
    stepsPerOctave: form.stepsPerOctave,
    loadOhms: loadOhms.value,
    processLeft: form.processLeft,
    processRight: form.processRight,
    averageCount: form.averageCount,
    measureNoiseFloor: form.measureNoiseFloor,
    stopThdPercent: stopThdPercent.value,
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
      title="The one frequency every point is measured at. The generator level is what steps."
    >
      Frequency (Hz)
      <input v-frequency
        v-model.number="form.fixedFreqHz"
        type="text"
        min="1"
        step="any"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <label
      class="tb-field"
      title="Where the ladder's two ends are given. Generator voltage steps the drive itself. The two output modes give the ends at the DUT's output -- 10 mW to 2 W into the load, say -- and find each point's generator level on the measured output: predicted from the previous point's gain, corrected if it lands more than 0.2 dB off, at most three captures a point. A level the DUT cannot reach with the generator at its ceiling ends the sweep."
    >
      Level mode
      <select v-model="levelRange.mode" :disabled="running" class="tb-input">
        <option v-for="mode in LEVEL_RANGE_MODES" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
      </select>
    </label>

    <!-- At the DUT's output: each mode keeps its own ends and unit, W and mW for the power mode and
         dBV, V and mV for the voltage one. -->
    <div v-if="outputReferred" class="grid grid-cols-[1fr_1fr_0.8fr] gap-2.5">
      <label class="tb-field" title="Lowest output level measured, at the DUT's output. The sweep steps upward from here.">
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
      <label class="tb-field" title="Lowest generator voltage measured. The sweep steps upward from here.">
        Start (V)
        <input
          v-model.number="form.startAmplitudeVolt"
          type="number"
          :min="MIN_AMPLITUDE_VOLT"
          :max="maxAmplitudeVolt"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
      <label class="tb-field" title="Highest generator voltage measured -- at most the widest output range's full scale, 7.9 V on a QA403.">
        End (V)
        <input
          v-model.number="form.endAmplitudeVolt"
          type="number"
          :min="MIN_AMPLITUDE_VOLT"
          :max="maxAmplitudeVolt"
          step="any"
          :disabled="running"
          class="tb-input"
        />
      </label>
    </div>

    <div class="grid grid-cols-2 gap-2.5">
      <label
        class="tb-field"
        title="How many measurement points per doubling of the level -- of volts, or of watts in the output-power mode. More points resolve the clipping knee more finely but take proportionally longer."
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

    <!-- Shared with the FFT view's power readouts (useLoadOhms) rather than a second field that
         could disagree with it. Always shown here: the chart's output-power x axis needs it. -->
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
      hint="The band the noise floor, THD+N and SNR traces are read over. It does NOT bound the harmonics: a sweep measures those up to Nyquist, or every point above about 7 kHz would read THD 0, so THD and D2-D5 do not move when you change this. The other side of that: THD+N stops counting a harmonic once it leaves the band. This sweep holds one frequency, so that is a fixed offset rather than a step - but above 10 kHz it leaves THD+N with no harmonic at all, and at a Frequency over 6.7 kHz it is already missing the third. Widen this to 20 Hz - 80 kHz to keep them in."
    />

    <label
      class="tb-check-row"
      title="Captures a generator-off record for each input range the sweep uses, so the chart can show the residual the distortion traces sit above against the analyzer's own floor at the range each point was measured on. Usually one; a wide level sweep takes one more each time the range steps up, a couple of seconds each."
    >
      <input v-model="form.measureNoiseFloor" type="checkbox" :disabled="running" />
      Measure noise floor first
    </label>

    <label
      class="tb-check-row flex-wrap"
      title="Ends the sweep as soon as a measured channel's THD exceeds this figure. The point that crossed it is kept — it is the one that says where the DUT gave up — so the DUT is driven one step past the threshold. Off: the sweep runs to its end voltage."
    >
      <input v-model="form.stopOnThd" type="checkbox" :disabled="running" />
      <span class="whitespace-nowrap">Stop when THD exceeds</span>
      <!--
        The box gets a width of its own and the row is allowed to wrap, because `tb-input` is
        `w-full`: inside this flex row it took every pixel the label was not already using and broke
        "Stop when THD exceeds" over three ragged lines in a 226 px settings rail (reported
        2026-10-17). 4.5 rem holds the widest figure the step allows, spinner and all, and the whole
        label plus the whole box no longer fit side by side at that width -- so they wrap as two
        whole things, which reads as a layout rather than as a broken one. On a wider rail they sit
        on one line.
      -->
      <span class="flex items-center gap-2">
        <input
          v-model.number="form.stopThdPercent"
          type="number"
          step="0.1"
          :disabled="running || !form.stopOnThd"
          @change="form.stopThdPercent = clampNumberField(form.stopThdPercent, 0.001)"
          class="tb-input w-18 shrink-0"
        />
        %
      </span>
    </label>

    <!-- Under the threshold it qualifies, and only while that is armed. Empty is every point. -->
    <label
      v-if="form.stopOnThd"
      class="tb-field"
      title="The threshold is tested only from this level up, in the same quantity as the sweep's own ends. Below it the points are measured and kept but cannot stop the sweep: at the bottom of a wide sweep the THD figure is noise-limited and can read high long before the DUT is anywhere near giving up. Empty tests every point."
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
        title="Fixed for a sweep: the harmonic analysis needs the fundamental several bins up, and this resolution keeps that true down to a few tens of hertz. 192 kHz where the bench has it; otherwise the same bin width at a rate it does have."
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
