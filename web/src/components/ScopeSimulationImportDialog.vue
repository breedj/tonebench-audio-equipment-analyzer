<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  api,
  type ScopeTriggerKind,
  type ScopeTriggerSource,
  type SimulationFileInfo,
} from '../api/client'
import { sweepLabel } from '../measurements/acSimulationAnalysis'
import { waveformImportFit, windowBoxesMs } from '../measurements/simulationAnalysis'
import { useManual } from '../manual/useManual'
import { useErrorScroll } from '../composables/useErrorScroll'
import FileBrowserDialog from './FileBrowserDialog.vue'
import BusyNote from './BusyNote.vue'
import InlineCodeText from './InlineCodeText.vue'

/**
 * Imports an LTspice or QSpice transient run onto an Oscilloscope measurement, as stored waveforms
 * that the History list overlays on the chart exactly like a saved capture.
 *
 * `trigger` is the scope screen's own trigger as it stands — a level dragged on the chart is ahead
 * of whatever the measurement has stored — so t = 0 on the import lands where the screen's trigger
 * would put it. The slope is the one setting not sent: it lives in the settings panel alone, and
 * the server reads it from the stored measurement.
 */
const props = defineProps<{
  open: boolean
  measurementTypeId: number | null
  trigger: { kind: ScopeTriggerKind; source: ScopeTriggerSource; levelV: number; hysteresisV: number } | null
}>()
const emit = defineEmits<{ close: []; imported: [resultIds: number[]] }>()

const { openManual } = useManual()

const browserOpen = ref(false)
const lastPath = ref<string | null>(null)
const info = ref<SimulationFileInfo | null>(null)
const error = ref<string | null>(null)
useErrorScroll(error)
const busy = ref(false)

/** Polled while the import POST is in flight, as the spectrum dialog does — see it for why. */
const progress = ref<{ done: number; total: number } | null>(null)
let progressTimer: ReturnType<typeof setInterval> | null = null

function watchProgress() {
  stopWatchingProgress()
  progress.value = null
  progressTimer = setInterval(async () => {
    try {
      progress.value = await api.simulationProgress()
    } catch {
      progress.value = null
    }
  }, 500)
}

function stopWatchingProgress() {
  if (progressTimer !== null) clearInterval(progressTimer)
  progressTimer = null
}

onBeforeUnmount(stopWatchingProgress)

const form = reactive({
  leftTraceIndex: null as number | null,
  rightTraceIndex: null as number | null,
  startTimeMs: 0,
  stopTimeMs: 0,
  levelOffsetDb: 0,
  name: '',
  notes: '',
})

watch(
  () => props.open,
  (open) => {
    if (!open) return
    info.value = null
    error.value = null
    browserOpen.value = true
  },
)

function onBrowserClose() {
  browserOpen.value = false
  if (!info.value) emit('close')
}

const chosenSweeps = ref<number[]>([])
const sweeps = computed(() => info.value?.sweeps ?? [])
const isStepped = computed(() => sweeps.value.length > 1)

function toggleSweep(index: number, on: boolean) {
  chosenSweeps.value = on
    ? [...chosenSweeps.value, index].sort((a, b) => a - b)
    : chosenSweeps.value.filter((i) => i !== index)
}

async function inspect(path: string) {
  browserOpen.value = false
  busy.value = true
  error.value = null
  try {
    lastPath.value = path
    const found = await api.inspectSimulation(path, undefined, undefined, 'Waveform')
    info.value = found
    chosenSweeps.value = found.sweeps.map((sw) => sw.index)

    // The same pick as the spectrum import: an output-shaped name, then the first voltage.
    const voltages = found.traces.filter((t) => t.unit === 'V')
    const named = voltages.find((t) => /^v\((out|output|spk|speaker|load|vout)\d*\)$/i.test(t.name))
    form.leftTraceIndex = (named ?? voltages[0] ?? found.traces[0])?.index ?? null
    form.rightTraceIndex = null
    form.name = ''

    // The whole run where it fits, which it usually does; otherwise as much of the end of it as
    // fits, the start of a run being where a circuit is still settling.
    const fitWindow = waveformImportFit({
      runStartS: found.startTimeS,
      runEndS: found.endTimeS,
      maxWaveformSeconds: found.maxWaveformSeconds,
    })
    const boxes = windowBoxesMs(fitWindow.startS, fitWindow.stopS)
    form.startTimeMs = boxes.startMs
    form.stopTimeMs = boxes.stopMs
  } catch (e) {
    info.value = null
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}

const leftTrace = computed(() => info.value?.traces.find((t) => t.index === form.leftTraceIndex) ?? null)

/** How many samples the chosen window is, and whether the server will take it. */
const windowFrames = computed(() => {
  const rate = info.value?.nativeRateHz ?? 0
  return Math.max(0, Math.floor(((form.stopTimeMs - form.startTimeMs) / 1e3) * rate))
})
// Compared in samples, which is what the server counts: in seconds, a window opened at exactly the
// limit comes back from its round trip through the millisecond boxes a hair over it.
const tooLong = computed(
  () =>
    info.value !== null &&
    windowFrames.value > Math.round(info.value.maxWaveformSeconds * info.value.nativeRateHz),
)
const windowEmpty = computed(() => !(form.stopTimeMs > form.startTimeMs))

const canImport = computed(
  () =>
    props.measurementTypeId !== null &&
    info.value !== null &&
    form.leftTraceIndex !== null &&
    Number.isFinite(form.startTimeMs) &&
    Number.isFinite(form.stopTimeMs) &&
    !windowEmpty.value &&
    !tooLong.value &&
    (!isStepped.value || chosenSweeps.value.length > 0) &&
    !busy.value,
)

/** Says, in the screen's own words, where t = 0 will go. */
const triggerSentence = computed(() => {
  const t = props.trigger
  if (!t) return "t = 0 goes where this measurement's trigger first fires after the window starts."
  const on =
    t.source === 'ChannelB'
      ? 'the right trace (the left one if no right trace is imported)'
      : t.source === 'ChannelA'
        ? 'the left trace'
        : `the left trace (a simulation has no ${t.source === 'Math' ? 'math channel' : 'stimulus'})`
  const kind = t.kind === 'Edge' ? '' : ` — as an edge: a ${t.kind} trigger has no equivalent here`
  return (
    `t = 0 goes on the first crossing of ${fmtVolts(t.levelV)} on ${on}, at the slope this ` +
    `measurement is set to${kind}. The trace is triggered with its mean removed, the way the ` +
    `analyzer's AC-coupled inputs see it.`
  )
})

function fmtVolts(v: number): string {
  const a = Math.abs(v)
  if (a !== 0 && a < 1) return `${(v * 1e3).toPrecision(3)} mV`
  return `${v.toPrecision(3)} V`
}

function fmtStep(s: number): string {
  if (s >= 1e-3) return `${(s * 1e3).toFixed(3)} ms`
  if (s >= 1e-6) return `${(s * 1e6).toFixed(2)} µs`
  return `${(s * 1e9).toFixed(0)} ns`
}

function fmtRate(hz: number): string {
  return hz >= 1e6 ? `${(hz / 1e6).toFixed(3)} MHz` : `${(hz / 1e3).toFixed(1)} kHz`
}

const busyLabel = computed(() => {
  if (info.value === null) return 'Reading the file…'
  if (!isStepped.value) return 'Importing…'
  const done = progress.value?.done
  const total = progress.value?.total ?? chosenSweeps.value.length
  return `Import${done === undefined ? 'ing' : 'ed'} ${done === undefined ? '' : `${done} of `}${total} run${total === 1 ? '' : 's'}…`
})

async function submit() {
  if (!canImport.value || props.measurementTypeId === null || !info.value) return
  busy.value = true
  error.value = null
  watchProgress()
  try {
    const t = props.trigger
    const imported = await api.importWaveformSimulation(props.measurementTypeId, {
      path: info.value.path,
      leftTraceIndex: form.leftTraceIndex!,
      rightTraceIndex: form.rightTraceIndex,
      startTimeS: form.startTimeMs / 1e3,
      stopTimeS: form.stopTimeMs / 1e3,
      levelOffsetDb: form.levelOffsetDb,
      name: form.name.trim() || null,
      notes: form.notes.trim() || null,
      ...(isStepped.value ? { sweepIndices: chosenSweeps.value } : {}),
      ...(t
        ? { triggerKind: t.kind, triggerSource: t.source, triggerLevelV: t.levelV, triggerHysteresisV: t.hysteresisV }
        : {}),
    })
    emit('imported', imported.resultIds)
    emit('close')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
    stopWatchingProgress()
    progress.value = null
  }
}
</script>

<template>
  <FileBrowserDialog
    :open="browserOpen"
    mode="open"
    extension=".raw,.qraw"
    :start-path="lastPath"
    title="Open a simulation (LTspice .raw or QSpice .qraw)"
    remember-as="simulation"
    @close="onBrowserClose"
    @select="inspect"
  />

  <div
    v-if="open && !browserOpen"
    class="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-6"
    @click.self="emit('close')"
  >
    <div class="w-full max-w-3xl rounded-lg border border-neutral-200 bg-[var(--surface-panel)] p-5 shadow-xl dark:border-neutral-800">
      <h2 class="mb-1 text-base font-semibold">Import simulated waveform</h2>
      <p class="mb-4 text-xs text-neutral-500 dark:text-neutral-400">
        Reads an LTspice or QSpice transient run and stores it as a waveform in History. Tick it there
        to draw it under the live trace, lined up on the trigger.
      </p>

      <p v-if="error" ref="errorBox" class="mb-3 rounded border border-red-300 bg-red-50 p-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
        <InlineCodeText :text="error" />
      </p>

      <template v-if="info">
        <div class="mb-4 rounded border border-neutral-200 p-3 text-xs dark:border-neutral-800">
          <p class="truncate font-mono text-[11px] text-neutral-500 dark:text-neutral-400" :title="info.path">{{ info.path }}</p>
          <dl class="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
            <div><dt class="mr-1 inline text-neutral-500">Run</dt><dd class="inline">{{ info.plotname }}</dd></div>
            <div><dt class="mr-1 inline text-neutral-500">Saved</dt><dd class="inline">{{ (info.startTimeS * 1e3).toFixed(2) }}–{{ (info.endTimeS * 1e3).toFixed(2) }} ms</dd></div>
            <div><dt class="mr-1 inline text-neutral-500">Timestep</dt><dd class="inline">{{ fmtStep(info.medianStepS) }} median, {{ fmtStep(info.maxStepS) }} worst</dd></div>
            <div><dt class="mr-1 inline text-neutral-500">Stored at</dt><dd class="inline">{{ fmtRate(info.nativeRateHz) }}</dd></div>
            <div><dt class="mr-1 inline text-neutral-500">Traces</dt><dd class="inline">{{ info.traces.length }}</dd></div>
            <div v-if="isStepped"><dt class="mr-1 inline text-neutral-500">Runs</dt><dd class="inline">{{ sweeps.length }} (stepped)</dd></div>
          </dl>
        </div>

        <details v-if="isStepped" class="mb-3 rounded border border-neutral-200 p-2 dark:border-neutral-700">
          <summary class="cursor-pointer text-xs text-neutral-500 dark:text-neutral-400">
            Runs to import —
            <strong>{{ chosenSweeps.length === sweeps.length ? `all ${sweeps.length}` : `${chosenSweeps.length} of ${sweeps.length}` }}</strong>
          </summary>
          <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <label v-for="sweep in sweeps" :key="sweep.index" class="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                :checked="chosenSweeps.includes(sweep.index)"
                @change="toggleSweep(sweep.index, ($event.target as HTMLInputElement).checked)"
              />
              <span class="font-mono text-xs">{{ sweepLabel(sweep) }}</span>
            </label>
          </div>
          <p class="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">Each is stored as its own waveform, named after the step.</p>
        </details>

        <p
          v-for="warning in info.warnings"
          :key="warning"
          class="mb-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
        >
          <InlineCodeText :text="warning" />
        </p>

        <div class="grid gap-4 sm:grid-cols-2">
          <label class="flex flex-col gap-1 text-sm">
            Left channel
            <select v-model.number="form.leftTraceIndex" class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700">
              <option v-for="t in info.traces" :key="t.index" :value="t.index">{{ t.name }} ({{ t.unit }})</option>
            </select>
          </label>

          <label class="flex flex-col gap-1 text-sm">
            Right channel
            <select v-model="form.rightTraceIndex" class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700">
              <option :value="null">— none —</option>
              <option v-for="t in info.traces" :key="t.index" :value="t.index">{{ t.name }} ({{ t.unit }})</option>
            </select>
          </label>

          <label class="flex flex-col gap-1 text-sm">
            Start (ms)
            <input v-model.number="form.startTimeMs" type="number" step="0.1" class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700" />
            <span class="text-[11px] text-neutral-500 dark:text-neutral-400">
              Skip the startup transient; the trigger is searched for from here.
            </span>
          </label>

          <label class="flex flex-col gap-1 text-sm">
            Stop (ms)
            <input v-model.number="form.stopTimeMs" type="number" step="0.1" class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700" />
            <span class="text-[11px] text-neutral-500 dark:text-neutral-400">
              At most {{ (info.maxWaveformSeconds * 1e3).toPrecision(4) }} ms after the start at this rate.
            </span>
          </label>

          <label class="flex flex-col gap-1 text-sm">
            Level offset (dB)
            <input v-model.number="form.levelOffsetDb" type="number" step="0.1" class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700" />
            <span class="text-[11px] text-neutral-500 dark:text-neutral-400">
              If the bench sees this node through a divider or a pad. Applied to the stored samples.
            </span>
          </label>

          <label class="flex flex-col gap-1 text-sm">
            Name
            <input
              v-model="form.name"
              type="text"
              :placeholder="leftTrace ? `${info.title.replace(/^\*?\s*/, '').split(/[\\/]/).pop()?.replace(/\.(raw|net|asc)$/i, '') ?? 'simulation'} - ${leftTrace.name}` : 'simulation'"
              class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            />
          </label>
        </div>

        <div class="mt-4 rounded border border-neutral-200 bg-[var(--surface-control)] p-3 text-xs dark:border-neutral-800">
          <p>
            <span class="font-medium">{{ windowFrames.toLocaleString() }} samples</span>
            <span class="text-neutral-500"> per channel at {{ fmtRate(info.nativeRateHz) }}</span>
          </p>
          <p class="mt-1 text-neutral-500 dark:text-neutral-400">{{ triggerSentence }}</p>
          <p v-if="windowEmpty" class="mt-1 text-red-700 dark:text-red-400">Set a Stop time after the Start time.</p>
          <p v-else-if="tooLong" class="mt-1 text-red-700 dark:text-red-400">
            That is more than a waveform can hold. Set Stop at most
            {{ (info.maxWaveformSeconds * 1e3).toPrecision(4) }} ms after Start.
          </p>
          <p v-if="leftTrace && leftTrace.unit !== 'V'" class="mt-1 text-amber-700 dark:text-amber-400">
            This is a current trace, in amps; the oscilloscope draws it on its volts axis.
          </p>
        </div>
      </template>

      <BusyNote v-else-if="!error" :label="busyLabel" class="py-1" />

      <BusyNote
        v-if="busy && info"
        :label="busyLabel"
        :done="progress?.done"
        :total="progress?.total"
        class="mt-4"
      />

      <div class="mt-5 flex justify-between gap-2">
        <div class="flex gap-2">
          <button type="button" class="rounded border px-3 py-1.5 text-sm btn-action" @click="browserOpen = true">
            Choose another file…
          </button>
          <button
            type="button"
            class="flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm btn-action"
            title="Importing a simulation: the directives to use and what is refused."
            @click="openManual('simulation-import')"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
            </svg>
            Manual
          </button>
        </div>
        <div class="flex gap-2">
          <button type="button" class="rounded border px-3 py-1.5 text-sm btn-action" @click="emit('close')">Cancel</button>
          <button
            type="button"
            class="rounded border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
            :disabled="!canImport"
            @click="submit"
          >
            Import
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
