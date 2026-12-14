<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import type { WowFlutterParameters, WowFlutterSource, WowFlutterStartRequest } from '../api/client'
import { useProjects } from '../composables/useProjects'
import CollapsibleSection from './CollapsibleSection.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import FileBrowserDialog from './FileBrowserDialog.vue'
import { vFrequency } from '../directives/frequency'

/**
 * A wow and flutter run's settings, staged here and sent on Run: which test tone, where it comes
 * from, which inputs read it and for how long.
 *
 * <p><b>Record</b> is the ordinary case -- the generator off, a test record or tape playing into
 * the input. <b>Play tone</b> is for a three-head deck recording and playing back at once, and is
 * also how the analyzer's own residual is read in loopback. The tone a run plays is snapped onto
 * the analyzer's bin grid, and the run reckons the speed error from what it played. <b>Play
 * file</b> plays a .wav on a loop, the FFT screen's Arbitrary stimulus: a calibration tone whose
 * deviation is known, read back in loopback, or a test-tape transfer into a deck. 48 kHz: the
 * tone is under 10 kHz and the deviation it carries under 200 Hz, so a faster rate buys nothing.</p>
 */
const props = defineProps<{
  running: boolean
  outputRangesDbv?: readonly number[] | null
}>()

const emit = defineEmits<{
  run: [request: WowFlutterStartRequest]
}>()

const { types, currentTypeId, markDirty } = useProjects()
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

const SAMPLE_RATE_HZ = 48000
const MIN_DURATION_S = 5
const MAX_DURATION_S = 600
type Unit = 'Dbv' | 'Volt' | 'MilliVolt'

const form = reactive({
  carrierHz: 3150,
  source: 'Record' as WowFlutterSource,
  levelValue: -10,
  levelUnit: 'Dbv' as Unit,
  readLeft: true,
  readRight: false,
  durationS: 30,
  untilStop: false,
  filePath: null as string | null,
})

/** The .wav browser; its folder is the FFT screen's Arbitrary one, both being "a waveform to play". */
const fileBrowserOpen = ref(false)
const fileName = computed(() => (form.filePath ? form.filePath.split(/[\\/]/).pop() || form.filePath : null))
const generates = computed(() => form.source === 'PlayTone' || form.source === 'PlayFile')

let restoring = false

const isUnit = (v: unknown): v is Unit => v === 'Dbv' || v === 'Volt' || v === 'MilliVolt'

function applyStoredParams(paramsJson: string) {
  let stored: Partial<WowFlutterParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<WowFlutterParameters>
  } catch {
    return
  }

  restoring = true
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  if (num(stored.carrierHz)) form.carrierHz = stored.carrierHz
  if (stored.source === 'Record' || stored.source === 'PlayTone' || stored.source === 'PlayFile') form.source = stored.source
  form.filePath = typeof stored.filePath === 'string' && stored.filePath ? stored.filePath : null
  if (num(stored.levelValue)) form.levelValue = stored.levelValue
  if (isUnit(stored.levelUnit)) form.levelUnit = stored.levelUnit
  if (typeof stored.readLeft === 'boolean') form.readLeft = stored.readLeft
  if (typeof stored.readRight === 'boolean') form.readRight = stored.readRight
  if (num(stored.durationS)) {
    form.untilStop = stored.durationS === 0
    if (stored.durationS > 0) form.durationS = stored.durationS
  }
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

const levelDbv = computed(() => toDbv(form.levelValue, form.levelUnit))

const SOURCES = [
  { value: 'Record' as WowFlutterSource, label: 'Record', title: 'The generator stays off: a test record or tape plays into the input.' },
  { value: 'PlayTone' as WowFlutterSource, label: 'Play tone', title: 'The analyzer plays the tone on both outputs: a three-head deck recording and playing back at once, or the analyzer’s own residual in loopback.' },
  { value: 'PlayFile' as WowFlutterSource, label: 'Play file', title: 'The analyzer plays a .wav on a loop on both outputs: a calibration tone with a known deviation, read back in loopback, or a test-tape transfer recorded on a deck.' },
]

/** The two standard test tones. */
const CARRIERS = [
  { hz: 3150, title: 'IEC 60386, DIN 45507, CCIR 409 and AES6: 3150 Hz.' },
  { hz: 3000, title: 'NAB and JIS: 3000 Hz.' },
]

const invalid = computed(() => {
  if (!(form.carrierHz >= 1000 && form.carrierHz <= 10000)) return 'The test tone must be between 1 and 10 kHz.'
  if (!form.readLeft && !form.readRight) return 'Read at least one input.'
  if (!form.untilStop && !(form.durationS >= MIN_DURATION_S && form.durationS <= MAX_DURATION_S))
    return `The duration must be between ${MIN_DURATION_S} s and ${MAX_DURATION_S / 60} minutes: the standards ask for at least ${MIN_DURATION_S} s.`
  if (form.source === 'PlayFile' && !form.filePath) return 'Choose a .wav file to play.'
  if (generates.value) {
    if (!Number.isFinite(levelDbv.value)) return 'The level must be a positive voltage.'
    if (levelDbv.value < -60) return 'The level must be at least −60 dBV.'
    const ceiling = props.outputRangesDbv?.length ? Math.max(...props.outputRangesDbv) : null
    if (ceiling !== null && levelDbv.value > ceiling + 0.01) return `The level is above the ${ceiling} dBV this bench can play.`
  }
  return null
})

function request(): WowFlutterStartRequest {
  return {
    carrierHz: form.carrierHz,
    source: form.source,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
    readLeft: form.readLeft,
    readRight: form.readRight,
    durationS: form.untilStop ? 0 : form.durationS,
    sampleRateHz: SAMPLE_RATE_HZ,
    filePath: form.source === 'PlayFile' ? form.filePath : null,
  }
}

function run() {
  if (invalid.value) return
  emit('run', request())
}

/** The form as `params_json`: every field the server's WowFlutterParameters declares. App.vue merges the display fields over it. */
function buildParamsJson(): string {
  return JSON.stringify(request())
}

defineExpose({ run, invalid, buildParamsJson })
</script>

<template>
  <CollapsibleSection
    title="Test tone"
    icon="sine"
    tone="amber"
    hint="Play a wow & flutter test record or tape into the input and press Run: the run follows the tone's frequency for as long as it is set to, and reads its speed error, weighted wow & flutter and the spectrum of its speed. The first 3 s are the filters settling and are left out of every figure."
  >
    <div class="grid grid-cols-[1fr_auto] items-end gap-2.5">
      <label class="tb-field" title="The test tone's nominal frequency: 3150 Hz (IEC, DIN, AES6) or 3000 Hz (NAB, JIS). The speed error is read against it.">
        Tone (Hz)
        <input v-frequency v-model.number="form.carrierHz" type="text" :disabled="running" class="tb-input" />
      </label>
      <div class="flex gap-1 pb-px" role="group" aria-label="Standard test tones">
        <button
          v-for="c in CARRIERS"
          :key="c.hz"
          type="button"
          class="h-[30px] rounded-lg border px-2 text-xs font-medium"
          :class="form.carrierHz === c.hz ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-200' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800'"
          :title="c.title"
          :disabled="running"
          @click="form.carrierHz = c.hz"
        >
          {{ c.hz }}
        </button>
      </div>
    </div>
    <div class="flex flex-col gap-1">
      <span class="text-xs text-neutral-600 dark:text-neutral-300">Source</span>
      <SegmentedToggle v-model="form.source" group-label="Source" :options="SOURCES.map((o) => ({ ...o, disabled: running }))" />
    </div>
    <div v-if="form.source === 'PlayFile'" class="flex flex-col gap-1">
      <span class="text-xs text-neutral-600 dark:text-neutral-300">File</span>
      <div class="flex items-center gap-2">
        <span
          class="min-w-0 flex-1 truncate rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700"
          :class="form.filePath ? '' : 'text-neutral-400 dark:text-neutral-600'"
          :title="form.filePath ?? 'No file chosen'"
          data-wow-flutter-file
        >
          {{ fileName ?? 'No file chosen' }}
        </span>
        <button type="button" class="btn-secondary shrink-0" :disabled="running" @click="fileBrowserOpen = true">Choose…</button>
      </div>
      <p class="text-xs text-neutral-400 dark:text-neutral-600">
        Played on a loop from its first channel and read when Run is pressed. The tone box above is the carrier the speed error is read against: a file is not snapped.
      </p>
      <FileBrowserDialog
        :open="fileBrowserOpen"
        mode="open"
        extension=".wav"
        title="Choose a waveform"
        purpose="arbitrary-waveform"
        :start-path="form.filePath"
        @close="fileBrowserOpen = false"
        @select="(path: string) => { fileBrowserOpen = false; form.filePath = path }"
      />
    </div>
    <div v-if="generates" class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
      <label class="tb-field" :title="form.source === 'PlayFile' ? 'The file’s rms level on both outputs.' : 'The level the tone is played at, on both outputs.'">
        {{ form.source === 'PlayFile' ? 'Level (rms)' : 'Level' }}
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
    <div class="grid grid-cols-2 items-end gap-2.5">
      <label class="tb-field" title="How long the run reads the tone. The standards ask for at least 5 s; 30 s resolves a 33⅓ rpm record's once-a-turn wow as a line.">
        Duration (s)
        <input v-model.number="form.durationS" type="number" step="1" :disabled="running || form.untilStop" class="tb-input" />
      </label>
      <label class="inline-flex h-[30px] items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-300" title="Read until Stop is pressed, ten minutes at most.">
        <input v-model="form.untilStop" type="checkbox" :disabled="running" /> Until Stop
      </label>
    </div>
    <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-700 dark:text-neutral-300">
      <label class="inline-flex items-center gap-1.5" title="Read the tone on the left input.">
        <input v-model="form.readLeft" type="checkbox" :disabled="running" /> Left
      </label>
      <label class="inline-flex items-center gap-1.5" title="Read the tone on the right input, from the same stream.">
        <input v-model="form.readRight" type="checkbox" :disabled="running" /> Right
      </label>
    </div>
    <p v-if="invalid" class="text-xs text-red-600 dark:text-red-400" data-wow-flutter-invalid>{{ invalid }}</p>
    <template #footer>
      <p class="leading-snug">Analysis: 48 kHz · weighting CCIR 409 / IEC 60386 · {{ form.untilStop ? 'until Stop' : `${form.durationS} s` }}</p>
    </template>
  </CollapsibleSection>
</template>
