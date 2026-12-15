<script setup lang="ts">
import { computed, nextTick, reactive, watch } from 'vue'
import type { CmrrParameters, CmrrStartRequest } from '../api/client'
import { useProjects } from '../composables/useProjects'
import { estimateAdaptiveDurationSeconds, logPerOctave } from '../sweep/points'
import CollapsibleSection from './CollapsibleSection.vue'
import { vFrequency } from '../directives/frequency'

/**
 * A CMRR run's settings, staged here and sent on Run: one stepped sine with the DUT wired as it is
 * used, a pause to tie its hot and cold together, the same sweep again into the tied pair.
 *
 * <p><b>Two levels</b>, because the two passes ask different things of the generator: the
 * differential pass drives the DUT at an ordinary level, and the common-mode pass is driven harder
 * -- a good input rejects 80 dB and more, and the louder the tied pair is driven the further its
 * residue sits above the analyzer's floor. With a balanced output the tied node is OUT+ alone,
 * 6.02 dB below the level asked for; the run reads that and says what the node was driven at.
 * Generator voltage only. 48 kHz, every point being a tone inside the audio band.</p>
 */
const props = defineProps<{
  running: boolean
  outputRangesDbv?: readonly number[] | null
  outputBalanced?: boolean
}>()

const emit = defineEmits<{
  run: [request: CmrrStartRequest]
}>()

const { types, currentTypeId, markDirty } = useProjects()
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

const SAMPLE_RATE_HZ = 48000
type Unit = 'Dbv' | 'Volt' | 'MilliVolt'

const form = reactive({
  startFreqHz: 20,
  endFreqHz: 20000,
  stepsPerOctave: 3,
  differentialLevelValue: -20,
  differentialLevelUnit: 'Dbv' as Unit,
  commonModeLevelValue: 0,
  commonModeLevelUnit: 'Dbv' as Unit,
  measureLeft: true,
  measureRight: false,
  averageCount: 1,
})

let restoring = false

const isUnit = (v: unknown): v is Unit => v === 'Dbv' || v === 'Volt' || v === 'MilliVolt'

function applyStoredParams(paramsJson: string) {
  let stored: Partial<CmrrParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<CmrrParameters>
  } catch {
    return
  }

  restoring = true
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  if (num(stored.startFreqHz)) form.startFreqHz = stored.startFreqHz
  if (num(stored.endFreqHz)) form.endFreqHz = stored.endFreqHz
  if (num(stored.stepsPerOctave)) form.stepsPerOctave = stored.stepsPerOctave
  if (num(stored.differentialLevelValue)) form.differentialLevelValue = stored.differentialLevelValue
  if (isUnit(stored.differentialLevelUnit)) form.differentialLevelUnit = stored.differentialLevelUnit
  if (num(stored.commonModeLevelValue)) form.commonModeLevelValue = stored.commonModeLevelValue
  if (isUnit(stored.commonModeLevelUnit)) form.commonModeLevelUnit = stored.commonModeLevelUnit
  if (typeof stored.measureLeft === 'boolean') form.measureLeft = stored.measureLeft
  if (typeof stored.measureRight === 'boolean') form.measureRight = stored.measureRight
  if (num(stored.averageCount)) form.averageCount = stored.averageCount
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
  form,
  () => {
    if (!restoring) markDirty()
  },
  { deep: true },
)

function toDbv(value: number, unit: Unit): number {
  switch (unit) {
    case 'Volt':
      return 20 * Math.log10(value)
    case 'MilliVolt':
      return 20 * Math.log10(value / 1000)
    default:
      return value
  }
}

const differentialDbv = computed(() => toDbv(form.differentialLevelValue, form.differentialLevelUnit))
const commonModeDbv = computed(() => toDbv(form.commonModeLevelValue, form.commonModeLevelUnit))

/** The top of each pass: the end asked for, or as near Nyquist as a tone is read (SteppedResponseRequest's 0.95). */
const topHz = computed(() => Math.min(form.endFreqHz, 0.95 * SAMPLE_RATE_HZ / 2))

const frequencies = computed(() =>
  form.startFreqHz > 0 && form.endFreqHz > form.startFreqHz && form.stepsPerOctave >= 1
    ? logPerOctave(form.startFreqHz, topHz.value, form.stepsPerOctave)
    : [],
)

const invalid = computed(() => {
  if (!(form.startFreqHz > 0) || !(form.endFreqHz > form.startFreqHz)) return 'The sweep must run upwards from above 0 Hz.'
  if (!(form.stepsPerOctave >= 1 && form.stepsPerOctave <= 48 && Number.isInteger(form.stepsPerOctave))) return 'Steps per octave must be a whole number from 1 to 48.'
  if (!form.measureLeft && !form.measureRight) return 'Measure at least one input.'
  if (!Number.isFinite(differentialDbv.value)) return 'The differential level must be a positive voltage.'
  if (!Number.isFinite(commonModeDbv.value)) return 'The common-mode level must be a positive voltage.'
  const ceiling = props.outputRangesDbv?.length ? Math.max(...props.outputRangesDbv) : null
  if (ceiling !== null && Math.max(differentialDbv.value, commonModeDbv.value) > ceiling + 0.01) return `A level is above the ${ceiling} dBV this bench can play.`
  if (!(form.averageCount >= 1 && form.averageCount <= 64 && Number.isInteger(form.averageCount))) return 'Averages per point must be a whole number from 1 to 64.'
  return null
})

/** One pass's time; the run is two, and a range probe before each. */
const passSeconds = computed(() =>
  estimateAdaptiveDurationSeconds(frequencies.value, SAMPLE_RATE_HZ, form.averageCount, 0.5, 0.1, { recordsBeforeAverages: 1, analysisTicks: 2 }),
)

function seconds(s: number): string {
  return s < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`
}

/** What the tied node is driven at: the level, or OUT+ alone 6.02 dB down when the output is balanced. */
const tiedNodeDbv = computed(() => commonModeDbv.value - (props.outputBalanced ? 6.0206 : 0))

function request(): CmrrStartRequest {
  return {
    startFreqHz: form.startFreqHz,
    endFreqHz: form.endFreqHz,
    stepsPerOctave: form.stepsPerOctave,
    differentialLevelValue: form.differentialLevelValue,
    differentialLevelUnit: form.differentialLevelUnit,
    commonModeLevelValue: form.commonModeLevelValue,
    commonModeLevelUnit: form.commonModeLevelUnit,
    measureLeft: form.measureLeft,
    measureRight: form.measureRight,
    fftSize: 32768,
    averageCount: form.averageCount,
    sampleRateHz: SAMPLE_RATE_HZ,
    adaptiveResolution: true,
  }
}

function run() {
  if (invalid.value) return
  emit('run', request())
}

/** The form as `params_json`: every field the server's CmrrParameters declares. App.vue merges the display fields over it. */
function buildParamsJson(): string {
  return JSON.stringify(request())
}

defineExpose({ run, invalid, buildParamsJson })
</script>

<template>
  <CollapsibleSection
    title="Sweep"
    icon="sine"
    tone="teal"
    hint="Two stepped sines with a pause between them. The first drives the DUT as it is used; at the pause, tie its hot and cold inputs together and drive both from OUT+, leaving the shield as it was, and the second reads what leaks through. CMRR is the first gain less the second."
  >
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="Lowest frequency measured.">
        Start (Hz)
        <input v-frequency="{ below: form.endFreqHz }" v-model.number="form.startFreqHz" type="text" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="Highest frequency measured; above 95 % of Nyquist is dropped.">
        End (Hz)
        <input v-frequency="{ above: form.startFreqHz }" v-model.number="form.endFreqHz" type="text" :disabled="running" class="tb-input" />
      </label>
    </div>
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="Points per octave, the same in both passes.">
        Steps per octave
        <input v-model.number="form.stepsPerOctave" type="number" step="1" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="Records averaged at each point.">
        Averages per point
        <input v-model.number="form.averageCount" type="number" step="1" :disabled="running" class="tb-input" />
      </label>
    </div>
    <div class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
      <label class="tb-field" title="The generator level of the differential pass: the DUT driven as it is used.">
        Differential level
        <input v-model.number="form.differentialLevelValue" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field">
        Unit
        <select v-model="form.differentialLevelUnit" :disabled="running" class="tb-input">
          <option value="Dbv">dBV</option>
          <option value="Volt">V</option>
          <option value="MilliVolt">mV</option>
        </select>
      </label>
    </div>
    <div class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
      <label class="tb-field" title="The generator level of the common-mode pass. Louder lifts what leaks through further above the analyzer's floor.">
        Common-mode level
        <input v-model.number="form.commonModeLevelValue" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field">
        Unit
        <select v-model="form.commonModeLevelUnit" :disabled="running" class="tb-input">
          <option value="Dbv">dBV</option>
          <option value="Volt">V</option>
          <option value="MilliVolt">mV</option>
        </select>
      </label>
    </div>
    <p v-if="props.outputBalanced && Number.isFinite(tiedNodeDbv)" class="text-xs text-neutral-500 dark:text-neutral-400" data-cmrr-balanced-note>
      The output is balanced, so the tied pair is driven from OUT+ alone at {{ tiedNodeDbv.toFixed(1) }} dBV; the run divides by that.
    </p>
    <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-700 dark:text-neutral-300">
      <label class="inline-flex items-center gap-1.5" title="The DUT's left input, its output read on the analyzer's left input.">
        <input v-model="form.measureLeft" type="checkbox" :disabled="running" /> Left
      </label>
      <label class="inline-flex items-center gap-1.5" title="The DUT's right input, from the same captures.">
        <input v-model="form.measureRight" type="checkbox" :disabled="running" /> Right
      </label>
    </div>
    <p v-if="invalid" class="text-xs text-red-600 dark:text-red-400" data-cmrr-invalid>{{ invalid }}</p>
    <template #footer>
      <p class="leading-snug">Analysis: 48 kHz · {{ frequencies.length }} points a pass, about {{ seconds(2 * passSeconds) }} for both</p>
    </template>
  </CollapsibleSection>
</template>
