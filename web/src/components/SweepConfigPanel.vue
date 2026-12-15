<script setup lang="ts">
import { computed, nextTick, reactive, watch } from 'vue'
import type {
  ThdMethodName,
  ThdSweepStartRequest,
  ThdVsFrequencyParameters,
  WindowType,
} from '../api/client'
import {
  activeLevel,
  applyStoredLevel,
  createLevelForm,
  isPowerMode as modeIsPower,
  LEVEL_MODES,
  levelByModeOf,
  levelInvalid,
  levelUnitsFor,
  setLevelUnit,
  setLevelValue,
} from '../measurements/levelMode'
import { levelListInvalid, levelsToRun, MAX_LEVELS, parseFurtherLevels } from '../sweep/levelList'
import { sweepOverheadSeconds } from '../sweep/estimate'
import { useLoadOhms } from '../composables/useLoadOhms'
import { useCaptureDelay } from '../composables/useCaptureDelay'
import { useProjects } from '../composables/useProjects'
import CollapsibleSection from './CollapsibleSection.vue'
import EstimateBadge from './EstimateBadge.vue'
import BandwidthField from './BandwidthField.vue'
import { DEFAULT_BANDWIDTH } from '../weighting'
import {
  adaptiveFftBounds,
  adaptiveFftSize,
  adaptiveSampleRateHz,
  estimateAdaptiveDurationSeconds,
  estimateDurationSeconds,
  extendGridPerOctave,
  fixedSweepAnalysis,
  formatDuration,
  logPerOctave,
  referenceEndFreqHz,
} from '../sweep/points'
import { vFrequency } from '../directives/frequency'

/**
 * Everything a THD-vs-frequency sweep needs, staged locally and only sent on Run — the same
 * staged-not-live model the Acquisition fields use, because none of these can be changed
 * mid-sweep anyway.
 */

const props = defineProps<{
  running: boolean
  /**
   * The rates a sweep may run at on this bench, from `DeviceRanges.sweepSampleRatesHz`. Undefined
   * until the analyzer has reported, which the helpers read as "use the built-in ladder".
   */
  sweepSampleRatesHz?: number[] | null
}>()

const emit = defineEmits<{
  /**
   * `levels` is every level the run measures, the Level box's first: one entry is an ordinary run,
   * more is a list, one saved result per level -- see sweep/levelList.ts.
   */
  run: [request: ThdSweepStartRequest, levels: number[]]
}>()

const { loadOhms } = useLoadOhms()
const { types, currentTypeId, markDirty } = useProjects()

/**
 * A sweep's analysis resolution is fixed, not offered as a choice.
 *
 * Every frequency in the sweep is measured with one FFT size, and the bottom of the range is what
 * constrains it: HarmonicAnalyzer sums +/-3 bins around each harmonic, so a fundamental fewer than
 * ~5 bins up has its own second harmonic overlapping it and THD reads near 100%. At the previous
 * default of 192 kHz / 32768 (5.86 Hz bins) a 10 Hz sweep started at 17.6 Hz and its first two
 * points were fabricated. 192 kHz / 131072 gives 1.465 Hz bins -- 10 Hz lands on bin 7, and the
 * 0.68 s record keeps a 50-point sweep near a minute. The server enforces the same floor in
 * ThdSweepRequest.Validate; this just stops anyone walking into it.
 */
const SWEEP_SAMPLE_RATE_HZ = 192000
const SWEEP_FFT_SIZE = 131072
/**
 * The fixed analysis on this bench: SWEEP_SAMPLE_RATE_HZ / SWEEP_FFT_SIZE where the bench has that rate, otherwise the
 * same bin width at a rate it does have -- the server resolves the same way when the run starts
 * (SweepResolution.FixedAnalysisFor). The two constants above stay what the request carries.
 */
const fixedAnalysis = computed(() => fixedSweepAnalysis(props.sweepSampleRatesHz, SWEEP_SAMPLE_RATE_HZ, SWEEP_FFT_SIZE))
const sweep_bin_size_hz = computed(() => fixedAnalysis.value.sampleRateHz / fixedAnalysis.value.fftSize)

/** Bins the fundamental must be up before its harmonics can be measured -- ThdSweepRequest.MinFundamentalBins. */
const MIN_FUNDAMENTAL_BINS = 5

/**
 * Fixed, like the sample rate and FFT size above. Hann is the only window that makes sense here:
 * every sweep tone is snapped to a coherent bin, and the harmonic analysis assumes the mainlobe
 * shape it corrects for. Offering Rectangular or Flat Top only ever made a sweep worse.
 */
const SWEEP_WINDOW: WindowType = 'Hann'

/**
 * What each harmonic is divided by. Conventional is the textbook figure; frequency normalized is
 * Temme's (Listen Inc.): harmonic n over the fundamental the same sweep measured at n·f, so the
 * DUT's own frequency response cancels out and what is left is the nonlinearity. The second one
 * keeps the sweep going past End to measure those references (see referenceEndFreqHz).
 */
const THD_METHODS: { value: ThdMethodName; label: string }[] = [
  { value: 'Conventional', label: 'Conventional' },
  { value: 'FrequencyNormalized', label: 'Frequency normalized' },
]

const form = reactive({
  startFreqHz: 20,
  endFreqHz: 20000,
  stepsPerOctave: 5,
  /**
   * The level mode and the figure each mode was last set to — see measurements/levelMode.ts. One
   * value per mode rather than one shared value: a generator voltage read as a power is not a
   * level at all.
   */
  level: createLevelForm({ mode: 'GeneratorVoltage' }),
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
  /**
   * Size the FFT per point and pick the sample rate from the sweep range, rather than holding the
   * fixed preset below across every point — see SweepResolution server-side. On by default: a fixed
   * size is chosen for the bottom of the sweep and then paid at every point above it, which is most
   * of them.
   */
  adaptiveResolution: true,
  thdMethod: 'Conventional' as ThdMethodName,
  /**
   * The levels measured after the Level box's, as typed -- "1, 5". In the selected mode's unit, so
   * it is emptied when the mode or the unit changes: a list typed in watts read as volts would be
   * a run at levels nobody asked for.
   */
  furtherLevels: '',
})

/**
 * A sweep type's settings live here and nowhere else — unlike the FFT screen, none of these are
 * server state the host could snapshot on its own (see MeasurementSaveService.BuildParameters,
 * which can only ever describe the live pipeline/device). So this panel both reads and writes
 * `measurement_type.params_json` for the ThdVsFrequency kind: it loads the stored settings when a
 * type is selected, flags the type dirty on any edit, and hands the JSON back to App.vue on save.
 */
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

// Suppresses the dirty watcher while applyStoredParams writes the form — loading a type's saved
// settings is the opposite of an unsaved edit, and marking it dirty there would light the Save
// button up on every selection.
let restoring = false

function applyStoredParams(paramsJson: string) {
  let stored: Partial<ThdVsFrequencyParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<ThdVsFrequencyParameters>
  } catch {
    // A type saved before sweep settings were persisted holds an FftSpectrumParameters (or, for a
    // brand-new one, whatever the server seeded). Nothing to restore — keep the defaults.
    return
  }

  // Guarded field by field rather than Object.assign'd: an FFT params_json parses fine and would
  // otherwise overwrite the form with undefined.
  restoring = true
  if (typeof stored.startFreqHz === 'number') form.startFreqHz = stored.startFreqHz
  if (typeof stored.endFreqHz === 'number') form.endFreqHz = stored.endFreqHz
  if (typeof stored.stepsPerOctave === 'number') form.stepsPerOctave = stored.stepsPerOctave
  // Mode, the selected mode's own value and unit, and the memory of the other two modes — all four
  // in one place, because which of them a stored row carries depends on when it was written.
  applyStoredLevel(form.level, stored)
  if (typeof stored.loadOhms === 'number' && stored.loadOhms > 0) loadOhms.value = stored.loadOhms
  if (typeof stored.processLeft === 'boolean') form.processLeft = stored.processLeft
  if (typeof stored.processRight === 'boolean') form.processRight = stored.processRight
  if (typeof stored.averageCount === 'number') form.averageCount = stored.averageCount
  // Absent in sweeps saved before adaptive resolution existed; those ran fixed, so that is what
  // they must reload as rather than silently changing resolution on reopen.
  form.adaptiveResolution = stored.adaptiveResolution === true
  if (typeof stored.measureNoiseFloor === 'boolean') form.measureNoiseFloor = stored.measureNoiseFloor
  // Absent on a sweep saved before the band was one of its settings; those ran on whatever the
  // live pipeline held, which is unknowable now, so the default stands rather than a guess.
  if (typeof stored.measurementLoFreqHz === 'number') form.measurementLoFreqHz = stored.measurementLoFreqHz
  if (typeof stored.measurementHiFreqHz === 'number') form.measurementHiFreqHz = stored.measurementHiFreqHz
  // Absent in types saved before the method existed; those ran conventional.
  form.thdMethod = stored.thdMethod === 'FrequencyNormalized' ? 'FrequencyNormalized' : 'Conventional'
  // Only in the mode and unit they were typed in -- and assigned either way, so the next measurement
  // does not inherit the last one's list.
  form.furtherLevels =
    Array.isArray(stored.furtherLevels) &&
    stored.furtherLevelsMode === form.level.mode &&
    stored.furtherLevelsUnit === activeLevel(form.level).unit
      ? stored.furtherLevels.join(', ')
      : ''

  // The form writes land in this tick; the watcher runs on the next one, so the flag has to
  // survive until then.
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

// Deep, rather than a @change on each of the eleven inputs: every field here is part of the stored
// configuration, so "something in the form moved" is exactly the condition.
watch(
  [form, loadOhms],
  () => {
    if (!restoring) markDirty()
  },
  { deep: true },
)

const isPowerMode = computed(() => modeIsPower(form.level.mode))

/**
 * The level box and its unit dropdown, both reading and writing the *selected* mode's own slot. A
 * writable computed rather than a direct `form.level.levelValue` binding, because which field that
 * is depends on the mode — and the two dropdowns' contents change with it.
 */
const levelValue = computed({
  get: () => activeLevel(form.level).value,
  set: (value: number) => setLevelValue(form.level, value),
})
const levelUnit = computed({
  get: () => activeLevel(form.level).unit,
  set: (unit) => setLevelUnit(form.level, unit),
})
const levelUnits = computed(() => levelUnitsFor(form.level.mode))

// A list belongs to the mode and unit it was typed in. Not while restoring, which sets the three
// together and has already checked they agree.
watch(
  () => [form.level.mode, activeLevel(form.level).unit],
  () => {
    if (!restoring) form.furtherLevels = ''
  },
)

/** Every level the run measures, the Level box's first; one entry when there is no list. */
const runLevels = computed(() => {
  const parsed = parseFurtherLevels(form.furtherLevels)
  return 'error' in parsed ? [levelValue.value] : levelsToRun(levelValue.value, parsed.values)
})

/** The Level box's own checks, asked of a further level. */
function furtherLevelInvalid(value: number): string | null {
  const probe = createLevelForm({ mode: form.level.mode })
  setLevelUnit(probe, activeLevel(form.level).unit)
  setLevelValue(probe, value)
  return levelInvalid(probe, loadOhms.value)
}

/**
 * Turning adaptive resolution off means asking for the fixed reference sweep, and 8 averages is
 * part of that preset — at the fixed 131072 points they are what buys back the dynamic range the
 * adaptive mode gets from sizing each record to its own tone. Only forced on the transition, so the
 * count stays freely editable afterwards in either mode.
 */
watch(
  () => form.adaptiveResolution,
  (adaptive, wasAdaptive) => {
    if (wasAdaptive && !adaptive) form.averageCount = 8
  },
)

/**
 * What the sweep will actually analyze at. Under adaptive resolution the sample rate falls out of
 * the sweep's top end (enough Nyquist for D2..D5) and the FFT size varies per point; the fixed
 * preset is the reference both fall back to. Mirrors ThdSweepRequest.EffectiveSampleRateHz.
 */
const effectiveSampleRateHz = computed(() =>
  form.adaptiveResolution ? adaptiveSampleRateHz(form.endFreqHz, undefined, props.sweepSampleRatesHz) : fixedAnalysis.value.sampleRateHz,
)

const isNormalized = computed(() => form.thdMethod === 'FrequencyNormalized')

/**
 * How far past End a normalized sweep measures the fundamental — 5x, or the sweep's own ceiling.
 * Mirrors ThdSweepRequest.ReferenceEndFreqHz; quoted in the readout because those are real tones
 * played into the DUT at the sweep level, above the band the user asked about.
 */
const referenceEndHz = computed(() => referenceEndFreqHz(form.endFreqHz, effectiveSampleRateHz.value))

/**
 * The pre-snap log grid, shared by the point count and the adaptive duration estimate. Under the
 * frequency-normalized method it continues past End to the reference points the server will add
 * (same step, same rule — see extendGridPerOctave), so the count and time estimate include them.
 */
const gridHz = computed(() => {
  const requested = logPerOctave(form.startFreqHz, form.endFreqHz, form.stepsPerOctave)
  const extension = isNormalized.value
    ? extendGridPerOctave(form.endFreqHz, referenceEndHz.value, form.stepsPerOctave)
    : []
  return [...requested, ...extension].filter((hz) => hz > 0 && hz <= 0.98 * (effectiveSampleRateHz.value / 2))
})

const pointCount = computed(() => gridHz.value.length)

/** FFT size at the two ends of the sweep — the range the readout quotes for adaptive mode. */
const adaptiveFftRange = computed(() => {
  if (gridHz.value.length === 0) return null
  const sizes = gridHz.value.map((hz) => adaptiveFftSize(hz, effectiveSampleRateHz.value))
  return { max: Math.max(...sizes), min: Math.min(...sizes) }
})

// Discarded at the front of every point on top of the ~65 ms stimulus latency -- see
// useCaptureDelay -- so it belongs in the estimate the same way the latency does.
const { captureDelayMs } = useCaptureDelay()
const perPointDiscardSeconds = computed(() => 0.065 + captureDelayMs.value / 1000)

/**
 * One pass: its points, the noise floor (one input range, the level being the same at every point)
 * and, output-referred, the level search at 1 kHz -- see sweep/estimate.ts. A list is that, once per
 * level.
 */
const passSeconds = computed(() => {
  const points = form.adaptiveResolution
    ? estimateAdaptiveDurationSeconds(gridHz.value, effectiveSampleRateHz.value, form.averageCount, 0.5, perPointDiscardSeconds.value)
    : estimateDurationSeconds(
        pointCount.value, fixedAnalysis.value.fftSize, fixedAnalysis.value.sampleRateHz, form.averageCount, 0.5, perPointDiscardSeconds.value,
      )
  const probeFftSize = form.adaptiveResolution ? adaptiveFftSize(1000, effectiveSampleRateHz.value) : fixedAnalysis.value.fftSize
  return (
    points +
    sweepOverheadSeconds({
      measureNoiseFloor: form.measureNoiseFloor,
      noiseFloorRanges: 1,
      outputReferred: form.level.mode !== 'GeneratorVoltage',
      probeRecordSeconds: probeFftSize / effectiveSampleRateHz.value,
      averageCount: form.averageCount,
      hopFraction: 0.5,
      settleSeconds: perPointDiscardSeconds.value,
    })
  )
})

const durationLabel = computed(() => formatDuration(passSeconds.value * runLevels.value.length))

/** The highest frequency the sweep can actually reach — points above it are dropped server-side. */
const maxFreqHz = computed(() => Math.round(0.98 * (effectiveSampleRateHz.value / 2)))

/**
 * The lowest frequency this resolution can carry a harmonic analysis at — matches the server's
 * rejection. Adaptive mode reaches for the largest permitted FFT at the bottom of a sweep, so the
 * floor is that size's bin width rather than the fixed preset's.
 */
const minFreqHz = computed(() => {
  const binSizeHz = form.adaptiveResolution
    ? effectiveSampleRateHz.value / adaptiveFftBounds(effectiveSampleRateHz.value).ceiling
    : sweep_bin_size_hz.value
  return MIN_FUNDAMENTAL_BINS * binSizeHz
})

const truncated = computed(() => form.endFreqHz > maxFreqHz.value)

const invalid = computed(() => {
  if (!(form.startFreqHz > 0) || !(form.endFreqHz > form.startFreqHz)) return 'End frequency must be above the start.'
  if (form.startFreqHz < minFreqHz.value)
    return `Start frequency must be at least ${minFreqHz.value.toFixed(1)} Hz — below that the fundamental is too few bins up to separate from its own harmonics.`
  if (!form.processLeft && !form.processRight) return 'Select at least one channel.'
  if (form.level.mode !== 'GeneratorVoltage' && !(loadOhms.value > 0)) return 'An output-referred level needs a load above 0 Ω.'
  return levelInvalid(form.level, loadOhms.value) ?? levelListInvalid(levelValue.value, form.furtherLevels, furtherLevelInvalid)
})

defineExpose({ run, invalid, buildParamsJson })

/**
 * The form as a `ThdVsFrequencyParameters`, for `measurement_type.params_json`. Every field the
 * record declares is written: the server's deserializer binds constructor parameters and treats a
 * missing one as an error, so a partial object would fail to load rather than fall back.
 *
 * `generatorAmpDbv` is 0 here by design — it is a *result* field, solved by probing during a run,
 * and a configured type has no value for it yet.
 */
function buildParamsJson(): string {
  const parameters: ThdVsFrequencyParameters = {
    startFreqHz: form.startFreqHz,
    endFreqHz: form.endFreqHz,
    stepsPerOctave: form.stepsPerOctave,
    levelMode: form.level.mode,
    // The selected mode's pair is the authoritative record of what this type is configured to run
    // at; levelByMode beside it is the memory of the two modes that are not selected.
    levelValue: activeLevel(form.level).value,
    levelUnit: activeLevel(form.level).unit,
    levelByMode: levelByModeOf(form.level),
    loadOhms: loadOhms.value,
    processLeft: form.processLeft,
    processRight: form.processRight,
    fftSize: SWEEP_FFT_SIZE,
    window: SWEEP_WINDOW,
    averageCount: form.averageCount,
    sampleRateHz: SWEEP_SAMPLE_RATE_HZ,
    measureNoiseFloor: form.measureNoiseFloor,
    adaptiveResolution: form.adaptiveResolution,
    thdMethod: form.thdMethod,
    measurementLoFreqHz: form.measurementLoFreqHz,
    measurementHiFreqHz: form.measurementHiFreqHz,
    generatorAmpDbv: 0,
    ...furtherLevelsParams(),
  }
  return JSON.stringify(parameters)
}

/** The list as stored: null fields when there is none, so a type that never had one says so. */
function furtherLevelsParams(): Pick<ThdVsFrequencyParameters, 'furtherLevels' | 'furtherLevelsMode' | 'furtherLevelsUnit'> {
  const parsed = parseFurtherLevels(form.furtherLevels)
  const values = 'error' in parsed ? [] : parsed.values
  return values.length === 0
    ? { furtherLevels: null, furtherLevelsMode: null, furtherLevelsUnit: null }
    : { furtherLevels: values, furtherLevelsMode: form.level.mode, furtherLevelsUnit: activeLevel(form.level).unit }
}

function run() {
  if (invalid.value) return
  emit('run', {
    startFreqHz: form.startFreqHz,
    endFreqHz: form.endFreqHz,
    stepsPerOctave: form.stepsPerOctave,
    levelMode: form.level.mode,
    // The selected mode's own value and unit. A power unit is only valid with the power mode and a
    // voltage unit only with the other two — the server rejects the other pairings rather than
    // guessing, and the panel cannot offer one (levelUnitsFor).
    levelValue: activeLevel(form.level).value,
    levelUnit: activeLevel(form.level).unit,
    loadOhms: loadOhms.value,
    processLeft: form.processLeft,
    processRight: form.processRight,
    fftSize: SWEEP_FFT_SIZE,
    window: SWEEP_WINDOW,
    averageCount: form.averageCount,
    // Sent as the fixed preset regardless; the server ignores both under adaptiveResolution and
    // derives them per point instead (ThdSweepRequest.EffectiveSampleRateHz / FftSizeAt).
    sampleRateHz: SWEEP_SAMPLE_RATE_HZ,
    measureNoiseFloor: form.measureNoiseFloor,
    adaptiveResolution: form.adaptiveResolution,
    thdMethod: form.thdMethod,
    measurementLoFreqHz: form.measurementLoFreqHz,
    measurementHiFreqHz: form.measurementHiFreqHz,
  }, runLevels.value)
}
</script>

<template>
  <!-- The form is laid out as Joost's "THD · P6" mockup lays it out: the pairs that are read
       together on one row (the band, then how finely and how often it is sampled), the level mode
       over its own value-and-unit row, and the three switches at the bottom. What the whole form
       adds up to — the analysis it will run at and how long it will take — is the footer strip,
       off the page's own ground, rather than two more grey paragraphs among the fields. -->
  <CollapsibleSection title="Sweep">
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="Lowest frequency measured. The sweep steps upward from here.">
        Start (Hz)
        <input v-frequency="{ below: form.endFreqHz }" v-model.number="form.startFreqHz" type="text" min="1" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="Highest frequency measured. Anything above 98% of Nyquist is dropped.">
        End (Hz)
        <input v-frequency="{ above: form.startFreqHz }" v-model.number="form.endFreqHz" type="text" min="2" :disabled="running" class="tb-input" />
      </label>
      <label
        class="tb-field"
        title="How many measurement points per octave. More points resolve narrow features but take proportionally longer."
      >
        Steps per octave
        <input v-model.number="form.stepsPerOctave" type="number" min="1" max="48" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="Averages per point. More averages lower the noise floor of every reading.">
        Averages per point
        <input v-model.number="form.averageCount" type="number" min="1" max="64" :disabled="running" class="tb-input" />
      </label>
    </div>

    <label
      class="tb-field"
      title="Generator voltage holds the drive constant. The two output modes probe at 1 kHz first and solve for the generator level that reaches the target."
    >
      Level mode
      <select v-model="form.level.mode" :disabled="running" class="tb-input">
        <option v-for="mode in LEVEL_MODES" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
      </select>
    </label>

    <!-- One value-and-unit row for every mode, each mode holding its own pair: the power mode's
         units are W and mW where the two voltage modes' are dBV, V and mV. -->
    <div class="grid grid-cols-[2fr_1fr] gap-2.5">
      <label class="tb-field">
        {{ isPowerMode ? 'Power' : 'Level' }}
        <input v-model.number="levelValue" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field">
        Unit
        <select v-model="levelUnit" :disabled="running" class="tb-input">
          <option v-for="unit in levelUnits" :key="unit.value" :value="unit.value">{{ unit.label }}</option>
        </select>
      </label>
    </div>

    <!-- A list rather than a second sweep kind: each further level is an ordinary pass of this same
         sweep, saved as its own result named after its level and drawn as a history item beside
         the next -- see sweep/levelList.ts. -->
    <label
      class="tb-field"
      :title="`Levels to measure after the one above, in the same unit, separated by commas -- up to ${MAX_LEVELS} levels in all. Each level is a whole pass of the sweep, saved as its own result named after its level, and the saved passes are checked on the chart as the next one is measured. Empty runs the one level.`"
    >
      Further levels
      <input
        v-model="form.furtherLevels"
        type="text"
        inputmode="decimal"
        :placeholder="isPowerMode ? 'e.g. 1, 5' : 'none'"
        :disabled="running"
        class="tb-input"
      />
    </label>

    <!-- Shared with the FFT view's power readouts (useLoadOhms) rather than a second field that
         could disagree with it. -->
    <label
      v-if="form.level.mode !== 'GeneratorVoltage'"
      class="tb-field"
      title="Amplifier load. Used to turn watts into a target voltage, and to report power per point."
    >
      Load (Ω)
      <input v-model.number="loadOhms" type="number" step="any" min="0.1" :disabled="running" class="tb-input" />
    </label>

    <div class="flex gap-5">
      <label class="tb-check-row">
        <input v-model="form.processLeft" type="checkbox" :disabled="running" class="tb-check" />
        Left
      </label>
      <label class="tb-check-row">
        <input v-model="form.processRight" type="checkbox" :disabled="running" class="tb-check" />
        Right
      </label>
    </div>

    <label
      class="tb-field"
      title="Conventional divides every harmonic by the fundamental at the stimulus frequency. Frequency normalized divides harmonic n by the fundamental measured at n times the stimulus frequency, which removes the DUT's own frequency response from the distortion figure — the sweep keeps stepping the fundamental past End to measure those references."
    >
      THD method
      <select v-model="form.thdMethod" :disabled="running" class="tb-input">
        <option v-for="method in THD_METHODS" :key="method.value" :value="method.value">{{ method.label }}</option>
      </select>
    </label>

    <BandwidthField
      v-model:lo-hz="form.measurementLoFreqHz"
      v-model:hi-hz="form.measurementHiFreqHz"
      :disabled="running"
      hint="The band the noise floor, THD+N and SNR traces are read over. It does NOT bound the harmonics: a sweep measures those up to Nyquist, or every point above about 7 kHz would read THD 0, so THD and D2-D5 do not move when you change this. The other side of that: THD+N stops counting a harmonic once it leaves the band, so on 20 Hz - 20 kHz the trace steps down at 6.7 kHz (no more H3) and at 10 kHz (no more H2) and runs on at the noise floor, below THD. Widen this to 20 Hz - 80 kHz to keep them in."
    />

    <label
      class="tb-check-row"
      title="Sizes the FFT per point instead of holding one size across the whole sweep, and picks the sample rate from the top of the frequency range. A fixed size is chosen for the lowest point and then paid at every point above it, where the record is far longer than the measurement needs — so this mostly speeds up the top of a sweep. Turn it off for a fixed 192 kHz / 131072-point reference: slower, but the same resolution and noise floor at every frequency."
    >
      <input v-model="form.adaptiveResolution" type="checkbox" :disabled="running" class="tb-check" />
      Adaptive resolution
    </label>

    <label
      class="tb-check-row"
      title="Captures a generator-off record for each input range the sweep uses, so the chart can show the residual the distortion traces sit above against the analyzer's own floor at the range each point was measured on. Usually one; a wide level sweep takes one more each time the range steps up, a couple of seconds each."
    >
      <input v-model="form.measureNoiseFloor" type="checkbox" :disabled="running" class="tb-check" />
      Measure noise floor first
    </label>

    <p v-if="invalid" class="text-[12px] text-red-600 dark:text-red-400">{{ invalid }}</p>

    <template #footer>
      <span
        v-if="form.adaptiveResolution && adaptiveFftRange"
        class="leading-snug"
        title="The FFT size varies per point so each record holds a similar number of cycles of the tone. The largest size is used at the bottom of the sweep, the smallest at the top."
      >
        Analysis {{ effectiveSampleRateHz / 1000 }} kHz · {{ adaptiveFftRange.max }}–{{ adaptiveFftRange.min }} pts ·
        {{ (effectiveSampleRateHz / adaptiveFftRange.max).toFixed(3) }}–{{
          (effectiveSampleRateHz / adaptiveFftRange.min).toFixed(2)
        }}
        Hz/bin
      </span>
      <span
        v-else
        class="leading-snug"
        title="Fixed for a sweep: the bottom of the frequency range needs this resolution for the harmonic analysis to separate a harmonic from its own fundamental."
      >
        Analysis {{ fixedAnalysis.sampleRateHz / 1000 }} kHz · {{ fixedAnalysis.fftSize }} pts ·
        {{ sweep_bin_size_hz.toFixed(3) }} Hz/bin
      </span>
      <div class="flex flex-wrap items-center gap-2">
        <EstimateBadge kind="points" title="How many frequencies the sweep will measure, at each level.">≈ {{ pointCount }} points<template v-if="runLevels.length > 1"> × {{ runLevels.length }}</template></EstimateBadge>
        <EstimateBadge kind="time" title="Roughly how long the whole sweep will take.">≈ {{ durationLabel }}</EstimateBadge>
      </div>
      <span
        v-if="isNormalized"
        title="Frequency normalized needs the fundamental at up to five times every measured frequency, so the sweep keeps going past End. These are real tones at the sweep level, above the band you asked about."
      >
        Fundamental swept on to {{ (Math.min(referenceEndHz, maxFreqHz) / 1000).toFixed(1) }} kHz for the harmonic
        references.
      </span>
      <span v-if="truncated" class="text-amber-600 dark:text-amber-500">
        Above {{ maxFreqHz }} Hz is beyond Nyquist — the sweep will stop there.
      </span>
    </template>
  </CollapsibleSection>
</template>
