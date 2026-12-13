<script setup lang="ts">
import { computed, nextTick, reactive, watch } from 'vue'
import type { MonitorParameters, MonitorStartRequest, MonitorStimulus } from '../api/client'
import { useProjects } from '../composables/useProjects'
import { formatElapsed } from '../composables/useMonitor'
import CollapsibleSection from './CollapsibleSection.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import { vFrequency } from '../directives/frequency'

/**
 * A monitor run's settings, staged here and sent on Run: what is played, how often a reading is
 * taken and for how long, and how long each reading's record is.
 *
 * <p><b>Generator voltage only</b>, no level mode: the run holds the stimulus constant and watches
 * the DUT move, and a level solved against the DUT's output would chase exactly the drift it is
 * there to see. The settle tolerances are not here either: they are readings of the curve, kept with
 * the display (monitor/display.ts).</p>
 */
const props = defineProps<{
  running: boolean
  /** The widest output range in dBV, the generator's ceiling on this bench. */
  outputRangesDbv?: readonly number[] | null
}>()

const emit = defineEmits<{
  run: [request: MonitorStartRequest]
}>()

const { types, currentTypeId, markDirty } = useProjects()
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

/** 48 kHz: every figure a monitor reads is inside the audio band, and a lower rate is a shorter record for the same resolution. */
const SAMPLE_RATE_HZ = 48000

const STIMULI: { value: MonitorStimulus; label: string; title: string }[] = [
  { value: 'Tone', label: 'Tone', title: 'One tone held on for the whole run: the DUT warms up under signal, and every figure is read.' },
  { value: 'Off', label: 'Generator off', title: 'Nothing played: the input’s band RMS and noise density, for hum and noise settling as heaters and supplies do.' },
]

const RECORD_LENGTHS = [8192, 16384, 32768, 65536] as const

const form = reactive({
  stimulus: 'Tone' as MonitorStimulus,
  frequencyHz: 1000,
  levelValue: -20,
  levelUnit: 'Dbv' as 'Dbv' | 'Volt' | 'MilliVolt',
  generateLeft: true,
  generateRight: true,
  intervalS: 5,
  /** Minutes, as typed; ignored while `untilStopped`. */
  durationMin: 30,
  untilStopped: false,
  fftSize: 32768,
  averageCount: 4,
})

let restoring = false

function applyStoredParams(paramsJson: string) {
  let stored: Partial<MonitorParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<MonitorParameters>
  } catch {
    return
  }

  restoring = true
  if (stored.stimulus === 'Tone' || stored.stimulus === 'Off') form.stimulus = stored.stimulus
  if (typeof stored.frequencyHz === 'number') form.frequencyHz = stored.frequencyHz
  if (typeof stored.levelValue === 'number') form.levelValue = stored.levelValue
  if (stored.levelUnit === 'Dbv' || stored.levelUnit === 'Volt' || stored.levelUnit === 'MilliVolt') form.levelUnit = stored.levelUnit
  if (typeof stored.generateLeft === 'boolean') form.generateLeft = stored.generateLeft
  if (typeof stored.generateRight === 'boolean') form.generateRight = stored.generateRight
  if (typeof stored.intervalS === 'number') form.intervalS = stored.intervalS
  if (typeof stored.durationS === 'number') {
    form.untilStopped = stored.durationS <= 0
    if (stored.durationS > 0) form.durationMin = stored.durationS / 60
  }
  if (typeof stored.fftSize === 'number') form.fftSize = stored.fftSize
  if (typeof stored.averageCount === 'number') form.averageCount = stored.averageCount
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

const toneOn = computed(() => form.stimulus === 'Tone')

const levelDbv = computed(() => {
  switch (form.levelUnit) {
    case 'Volt':
      return 20 * Math.log10(form.levelValue)
    case 'MilliVolt':
      return 20 * Math.log10(form.levelValue / 1000)
    default:
      return form.levelValue
  }
})

const durationS = computed(() => (form.untilStopped ? 0 : form.durationMin * 60))

/** How long one reading takes to capture: the averaged records back to back. */
const readingSeconds = computed(() => (form.averageCount * form.fftSize) / SAMPLE_RATE_HZ)

const invalid = computed(() => {
  if (!(form.intervalS >= 1 && form.intervalS <= 600)) return 'The interval must be between 1 s and 10 minutes.'
  if (!(form.averageCount >= 1 && form.averageCount <= 64 && Number.isInteger(form.averageCount)))
    return 'Averages must be a whole number between 1 and 64.'
  if (readingSeconds.value > form.intervalS)
    return `One reading takes ${readingSeconds.value.toFixed(1)} s to capture, longer than the ${form.intervalS} s interval. Lengthen the interval, or take fewer averages or a shorter record.`
  if (!form.untilStopped) {
    if (!(form.durationMin > 0 && form.durationMin <= 1440)) return 'The duration must be between a few seconds and 24 hours (1440 minutes).'
    if (durationS.value < form.intervalS) return 'The duration must hold at least one interval.'
  }
  if (!toneOn.value) return null
  if (!form.generateLeft && !form.generateRight) return 'Play the tone on at least one output.'
  if (!(form.frequencyHz >= 20 && form.frequencyHz <= 20000)) return 'The tone must be between 20 Hz and 20 kHz.'
  if (!Number.isFinite(levelDbv.value)) return 'The level must be a positive voltage.'
  if (levelDbv.value < -80) return 'The generator level must be at least −80 dBV.'
  const ceiling = props.outputRangesDbv?.length ? Math.max(...props.outputRangesDbv) : null
  if (ceiling !== null && levelDbv.value > ceiling + 0.01) return `The generator level is above the ${ceiling} dBV this bench can play.`
  return null
})

/** What the footer says the run will be. */
const estimate = computed(() => {
  const per = `a reading every ${form.intervalS} s, each ${readingSeconds.value.toFixed(1)} s of audio`
  if (form.untilStopped) return `${per}, until Stop`
  const readings = Math.floor(durationS.value / form.intervalS) + 1
  return `${readings} readings over ${formatElapsed(durationS.value)} — ${per}`
})

function request(): MonitorStartRequest {
  return {
    stimulus: form.stimulus,
    frequencyHz: form.frequencyHz,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
    generateLeft: form.generateLeft,
    generateRight: form.generateRight,
    intervalS: form.intervalS,
    durationS: durationS.value,
    fftSize: form.fftSize,
    sampleRateHz: SAMPLE_RATE_HZ,
    averageCount: form.averageCount,
  }
}

function run() {
  if (invalid.value) return
  emit('run', request())
}

/** The form as `params_json`: every field the server's MonitorParameters declares. App.vue merges the display fields over it. */
function buildParamsJson(): string {
  const r = request()
  return JSON.stringify({ ...r })
}

defineExpose({ run, invalid, buildParamsJson, toneOn })
</script>

<template>
  <CollapsibleSection
    title="Monitor"
    icon="sine"
    tone="red"
    hint="One tone held on (or the generator off), and a reading of the FFT screen's own figures every interval, for as long as the run is set to last. Start it with the DUT cold to watch it warm up."
  >
    <div class="tb-field">
      Stimulus
      <SegmentedToggle
        v-model="form.stimulus"
        group-label="Stimulus"
        :options="STIMULI.map((s) => ({ ...s, disabled: running }))"
      />
    </div>

    <template v-if="toneOn">
      <div class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
        <label class="tb-field" title="The tone played for the whole run.">
          Tone (Hz)
          <input v-frequency v-model.number="form.frequencyHz" type="text" :disabled="running" class="tb-input" />
        </label>
        <span></span>
      </div>

      <div class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
        <label class="tb-field" title="The generator level, held for the whole run — the stimulus is constant so that what moves is the DUT.">
          Level
          <input v-model.number="form.levelValue" type="number" step="any" :disabled="running" class="tb-input" />
        </label>
        <label class="tb-field">
          Unit
          <select v-model="form.levelUnit" :disabled="running" class="tb-input">
            <option value="Dbv">dBV</option>
            <option value="Volt">V</option>
            <option value="MilliVolt">mV</option>
          </select>
        </label>
      </div>

      <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-700 dark:text-neutral-300">
        <label class="inline-flex items-center gap-1.5"><input v-model="form.generateLeft" type="checkbox" :disabled="running" /> Play on left</label>
        <label class="inline-flex items-center gap-1.5"><input v-model="form.generateRight" type="checkbox" :disabled="running" /> Play on right</label>
      </div>
    </template>

    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="The time from the start of one reading to the start of the next. A reading that runs long makes the next one start on the following tick.">
        Interval (s)
        <input v-model.number="form.intervalS" type="number" step="1" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="How long the run lasts. It can always be stopped sooner; what was read is kept.">
        Duration (min)
        <input v-model.number="form.durationMin" type="number" step="1" :disabled="running || form.untilStopped" class="tb-input" />
      </label>
    </div>
    <label class="inline-flex items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-300">
      <input v-model="form.untilStopped" type="checkbox" :disabled="running" /> Until stopped
    </label>

    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="Each reading's record length. Longer is a finer bin and a lower noise floor, and takes longer to capture.">
        Record (points)
        <select v-model.number="form.fftSize" :disabled="running" class="tb-input">
          <option v-for="n in RECORD_LENGTHS" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
      <label class="tb-field" title="Records averaged into each reading — a steadier curve, at the cost of capture time.">
        Averages
        <input v-model.number="form.averageCount" type="number" step="1" :disabled="running" class="tb-input" />
      </label>
    </div>

    <p v-if="invalid" class="text-xs text-red-600 dark:text-red-400">{{ invalid }}</p>

    <template #footer>
      <p class="leading-snug">Analysis: 48 kHz · {{ estimate }}</p>
    </template>
  </CollapsibleSection>
</template>
