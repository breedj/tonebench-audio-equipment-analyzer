<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { MicrophoneEntry } from '../api/client'
import { micCurveFigure } from '../microphone/curveFigure'
import { calSpan, dbvToMvPerPa, formatCalSpan, formatSensitivity, mvPerPaToDbv } from '../microphone/readout'
import { useMicrophones } from '../microphone/useMicrophones'
import FileBrowserDialog from './FileBrowserDialog.vue'
import Modal from './Modal.vue'

/**
 * The bench's microphone library: importing a calibration file, naming it, giving it a sensitivity,
 * and deleting it. Which microphone is on which input is chosen on the status bar's chip instead —
 * this dialog is for the things done once per microphone.
 *
 * <p><b>Each entry's curve is drawn</b>, from the file's own rows (`microphone/curveFigure.ts`): a
 * file read with its columns swapped, or one whose sign convention is the other way round, is
 * obvious as a picture and invisible as a row count.</p>
 *
 * <p><b>The sensitivity is typed, never taken from the file.</b> A REW file's `Sensitivity … dBFS`
 * line is the reading at 94 dB SPL through whatever interface gain it was measured at, which says
 * nothing about this analyzer's volts — REW says so itself. It is shown beside the box as a hint.</p>
 */
const props = defineProps<{
  open: boolean
  /** A measurement is running: the library is refused then, so the controls say so up front. */
  runnerActive: boolean
}>()

const emit = defineEmits<{
  close: []
  configuration: []
}>()

const store = useMicrophones()

watch(
  () => props.open,
  (open) => {
    if (!open) return
    void store.load()
    cancelEdit()
    pendingPath.value = null
    confirmingDelete.value = null
  },
  { immediate: true },
)

const locked = computed(() => props.runnerActive || store.busy.value)

// ---- Import -----------------------------------------------------------------------------------

const browsing = ref(false)
/** A file chosen and not yet imported: its name can still be changed before it lands. */
const pendingPath = ref<string | null>(null)
const pendingName = ref('')
const pendingReplace = ref(false)

function stem(path: string): string {
  const file = path.split(/[\\/]/).pop() ?? path
  const dot = file.lastIndexOf('.')
  return dot > 0 ? file.slice(0, dot) : file
}

function onFileChosen(path: string) {
  browsing.value = false
  pendingPath.value = path
  pendingName.value = stem(path)
  pendingReplace.value = false
  store.error.value = null
}

/** A name already in the library: the import would be refused, so the box offers Replace instead. */
const pendingClashes = computed(() => store.find(pendingName.value) !== null)

async function importPending() {
  if (pendingPath.value === null) return
  const ok = await store.importFile(pendingPath.value, pendingName.value.trim() || null, pendingReplace.value)
  if (ok) pendingPath.value = null
}

// ---- Edit -------------------------------------------------------------------------------------

/** The entry being edited, by the name it had when the form opened. */
const editing = ref<string | null>(null)
const draftName = ref('')
/** Strings, so a box can be empty while it is retyped. Either spelling of the sensitivity may be typed. */
const draftMvPerPa = ref('')
const draftDbv = ref('')
const draftSerial = ref('')
const draftNotes = ref('')

function startEdit(entry: MicrophoneEntry) {
  editing.value = entry.name
  draftName.value = entry.name
  draftMvPerPa.value = entry.sensitivityMvPerPa != null ? String(Number(entry.sensitivityMvPerPa.toPrecision(4))) : ''
  draftDbv.value = entry.sensitivityMvPerPa != null ? mvPerPaToDbv(entry.sensitivityMvPerPa).toFixed(2) : ''
  draftSerial.value = entry.serial ?? ''
  draftNotes.value = entry.notes ?? ''
  store.error.value = null
}

function cancelEdit() {
  editing.value = null
}

/**
 * A typed figure, or null for an empty box or one that is not a number. Text boxes rather than
 * number boxes, so the draft stays a string: `v-model` on a `type="number"` input hands back a
 * number, which the first cut called `.trim()` on. A typographic minus is accepted, it being what
 * this app prints.
 */
function parseTyped(text: string): number | null {
  const cleaned = text.trim().replace('−', '-')
  if (cleaned === '') return null
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

/** The two spellings of one figure: typing either rewrites the other, so they cannot disagree. */
function onMvPerPaInput() {
  const mv = parseTyped(draftMvPerPa.value)
  draftDbv.value = mv !== null && mv > 0 ? mvPerPaToDbv(mv).toFixed(2) : ''
}

function onDbvInput() {
  const dbv = parseTyped(draftDbv.value)
  draftMvPerPa.value = dbv !== null ? String(Number(dbvToMvPerPa(dbv).toPrecision(4))) : ''
}

async function saveEdit() {
  if (editing.value === null) return
  // A figure that is there but is not a number is refused here, in words: sent on, it would be a
  // NaN, which JSON writes as null -- clearing the sensitivity rather than refusing it.
  const typed = draftMvPerPa.value.trim()
  const mvPerPa = parseTyped(typed)
  if (typed !== '' && mvPerPa === null) {
    store.error.value = `“${typed}” is not a number of millivolts per pascal.`
    return
  }
  const ok = await store.update(editing.value, {
    name: draftName.value.trim(),
    sensitivityMvPerPa: mvPerPa,
    serial: draftSerial.value.trim() || null,
    notes: draftNotes.value.trim() || null,
  })
  if (ok) editing.value = null
}

// ---- Delete -----------------------------------------------------------------------------------

const confirmingDelete = ref<string | null>(null)

async function confirmDelete(name: string) {
  const ok = await store.remove(name)
  if (ok) confirmingDelete.value = null
}

// ---- Rows -------------------------------------------------------------------------------------

const FIGURE_W = 132
const FIGURE_H = 44

/** Which input an entry is on, for the badge beside its name. */
function assignedTo(entry: MicrophoneEntry): string | null {
  const inputs = store.inputs.value
  const lower = entry.name.toLowerCase()
  const onLeft = inputs.left?.toLowerCase() === lower
  const onRight = inputs.right?.toLowerCase() === lower
  if (onLeft && onRight) return 'Both inputs'
  if (onLeft) return 'Left input'
  if (onRight) return 'Right input'
  return null
}

/** " and take it off the left input", " and take it off both inputs", or nothing. */
function offPhrase(on: string | null): string {
  if (on === null) return ''
  return on === 'Both inputs' ? ' and take it off both inputs' : ` and take it off the ${on.toLowerCase()}`
}

function fileHint(entry: MicrophoneEntry): string | null {
  if (entry.fileSensitivityDbfs != null)
    return `The file says ${entry.fileSensitivityDbfs} dBFS at 94 dB SPL. That depends on the interface gain it was measured at, so it is not used.`
  if (entry.fileSensFactorDb != null)
    return `The file gives a Sens Factor of ${entry.fileSensFactorDb} dB, which belongs to the USB microphone's own interface and is not used here.`
  return null
}

const rows = computed(() =>
  store.entries.value.map((entry) => ({
    entry,
    figure: micCurveFigure(entry.points, FIGURE_W, FIGURE_H, 3),
    span: formatCalSpan(calSpan(entry.points)),
    sensitivity: formatSensitivity(entry.sensitivityMvPerPa),
    on: assignedTo(entry),
  })),
)
</script>

<template>
  <Modal
    :open="props.open"
    title="Microphones"
    subtitle="Calibration files, and the sensitivity that turns a level into a sound pressure"
    icon="microphone"
    tone="cyan"
    size="lg"
    ground
    flush
    @close="emit('close')"
  >
    <div class="flex flex-col gap-3.5 p-4">
      <p
        v-if="store.loaded.value && !store.inputs.value.enabled"
        class="m-0 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[12.5px] leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
      >
        Microphone correction is off, so nothing here is applied. It is switched on in
        <button
          type="button"
          class="font-semibold underline underline-offset-2"
          @click="emit('configuration')"
        >
          Configuration ▸ Acquisition</button
        >.
      </p>

      <p
        v-if="store.unparseable.value"
        class="m-0 rounded-lg border border-red-300 bg-red-50 p-3 text-[12.5px] leading-relaxed text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
      >
        The library could not be read, so it is shown empty and nothing can be saved to it. The log
        names the fault.
      </p>

      <!-- Import -->
      <section class="dialog-card">
        <div class="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <span class="flex flex-col gap-1">
            <span class="text-sm font-semibold">Import a calibration file</span>
            <span class="text-[12.5px] text-neutral-600 dark:text-neutral-400">
              The format REW reads: a frequency and a gain on each line, optionally a phase. Other lines are ignored.
            </span>
          </span>
          <button
            type="button"
            class="btn-secondary"
            :disabled="locked || store.full.value || store.unparseable.value"
            :title="store.full.value ? `The library holds ${store.maxEntries.value} microphones. Delete one first.` : undefined"
            @click="browsing = true"
          >
            Choose file…
          </button>
        </div>

        <div
          v-if="pendingPath !== null"
          class="flex flex-col gap-2.5 border-t border-neutral-100 p-3.5 dark:border-neutral-800"
        >
          <span class="truncate font-mono text-[12px] text-neutral-500 dark:text-neutral-400" :title="pendingPath">
            {{ pendingPath }}
          </span>
          <div class="flex flex-wrap items-end gap-2.5">
            <label class="tb-field min-w-[220px] flex-1">
              Name
              <input v-model="pendingName" type="text" maxlength="80" class="tb-input h-[34px]" :disabled="locked" />
            </label>
            <button type="button" class="btn-secondary" :disabled="locked" @click="pendingPath = null">Cancel</button>
            <button
              type="button"
              class="btn-primary"
              :disabled="locked || (pendingClashes && !pendingReplace)"
              @click="importPending"
            >
              Import
            </button>
          </div>
          <label v-if="pendingClashes" class="flex items-center gap-2 text-[12.5px]">
            <input v-model="pendingReplace" type="checkbox" :disabled="locked" />
            Replace the microphone already called “{{ pendingName.trim() }}”, keeping its sensitivity and notes
          </label>
        </div>
      </section>

      <p v-if="store.error.value" class="m-0 text-[12.5px] text-red-600 dark:text-red-400">{{ store.error.value }}</p>
      <p v-if="props.runnerActive" class="m-0 text-[12.5px] text-amber-700 dark:text-amber-400">
        The library cannot be changed while a measurement is running.
      </p>

      <!-- The library -->
      <section v-if="rows.length > 0" class="dialog-card">
        <div
          v-for="(row, index) in rows"
          :key="row.entry.name"
          class="flex flex-col gap-2.5 p-3.5"
          :class="index > 0 ? 'border-t border-neutral-100 dark:border-neutral-800' : ''"
        >
          <div class="flex items-start gap-3.5">
            <!-- The microphone's own response as the file gives it, ±6 dB (wider only if the file
                 needs it), 10 Hz to 40 kHz. The correction applied is its mirror image. -->
            <svg
              :width="FIGURE_W"
              :height="FIGURE_H"
              :viewBox="`0 0 ${FIGURE_W} ${FIGURE_H}`"
              class="shrink-0 rounded-md border border-neutral-200 dark:border-neutral-700"
              :style="{ backgroundColor: 'var(--surface-control)' }"
              role="img"
              :aria-label="`Response of ${row.entry.name}: ${row.span}`"
            >
              <title>{{ `${row.span}. The window is ±${row.figure.spanDb} dB; the line at 1 kHz is marked.` }}</title>
              <line :x1="0" :x2="FIGURE_W" :y1="row.figure.zeroY" :y2="row.figure.zeroY" class="stroke-neutral-300 dark:stroke-neutral-600" stroke-width="1" />
              <line :x1="row.figure.kiloHertzX" :x2="row.figure.kiloHertzX" :y1="0" :y2="FIGURE_H" class="stroke-neutral-200 dark:stroke-neutral-700" stroke-width="1" stroke-dasharray="2 2" />
              <path :d="row.figure.path" fill="none" class="stroke-cyan-600 dark:stroke-cyan-400" stroke-width="1.5" stroke-linejoin="round" />
            </svg>

            <span class="flex min-w-0 flex-1 flex-col gap-1">
              <span class="flex flex-wrap items-center gap-2">
                <span class="truncate text-sm font-semibold" :title="row.entry.name">{{ row.entry.name }}</span>
                <span
                  v-if="row.on"
                  class="rounded-full bg-cyan-50 px-2 py-0.5 text-[11px] font-semibold text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200"
                >
                  {{ row.on }}
                </span>
              </span>
              <span class="text-[12.5px] text-neutral-600 dark:text-neutral-400">{{ row.span }}</span>
              <span class="text-[12.5px] text-neutral-600 dark:text-neutral-400">
                Sensitivity <span class="font-mono">{{ row.sensitivity }}</span>
                <template v-if="row.entry.serial"> · S/N {{ row.entry.serial }}</template>
              </span>
              <span v-if="row.entry.notes" class="whitespace-pre-line text-[12.5px] text-neutral-500 dark:text-neutral-400">
                {{ row.entry.notes }}
              </span>
            </span>

            <span v-if="editing !== row.entry.name && confirmingDelete !== row.entry.name" class="flex shrink-0 items-center gap-1.5">
              <button type="button" class="btn-chip" :disabled="locked" @click="startEdit(row.entry)">Edit</button>
              <button type="button" class="btn-chip" :disabled="locked" @click="confirmingDelete = row.entry.name">Delete</button>
            </span>
          </div>

          <!-- On a line of its own, so asking does not squeeze the row's own text into a column. -->
          <div
            v-if="confirmingDelete === row.entry.name"
            class="flex flex-wrap items-center justify-end gap-2 rounded-lg p-2.5 text-[12.5px]"
            :style="{ backgroundColor: 'var(--surface-ground)' }"
          >
            <span class="flex-1">
              Delete “{{ row.entry.name }}”{{ offPhrase(row.on) }}? A calibration file can be imported again.
            </span>
            <button type="button" class="btn-secondary" :disabled="locked" @click="confirmingDelete = null">Keep</button>
            <button type="button" class="btn-primary" :disabled="locked" @click="confirmDelete(row.entry.name)">Delete</button>
          </div>

          <!-- The edit form, under its row. -->
          <div v-if="editing === row.entry.name" class="flex flex-col gap-2.5 rounded-lg p-3" :style="{ backgroundColor: 'var(--surface-ground)' }">
            <div class="grid grid-cols-2 gap-2.5">
              <label class="tb-field col-span-2">
                Name
                <input v-model="draftName" type="text" maxlength="80" class="tb-input h-[34px]" :disabled="locked" />
              </label>
              <label class="tb-field" title="Millivolts the microphone produces for one pascal, i.e. at 94 dB SPL. On the datasheet or the calibration certificate.">
                Sensitivity (mV/Pa)
                <input
                  v-model="draftMvPerPa"
                  type="text"
                  inputmode="decimal"
                  class="tb-input h-[34px] text-right font-mono"
                  :disabled="locked"
                  @input="onMvPerPaInput"
                />
              </label>
              <label class="tb-field" title="The same figure as a level: dBV for one pascal. Typing either box fills the other.">
                or dBV at 1 Pa
                <input
                  v-model="draftDbv"
                  type="text"
                  inputmode="decimal"
                  class="tb-input h-[34px] text-right font-mono"
                  :disabled="locked"
                  @input="onDbvInput"
                />
              </label>
              <p v-if="fileHint(row.entry)" class="col-span-2 m-0 text-[12px] text-neutral-500 dark:text-neutral-400">
                {{ fileHint(row.entry) }}
              </p>
              <label class="tb-field col-span-2">
                Serial number
                <input v-model="draftSerial" type="text" class="tb-input h-[34px]" :disabled="locked" />
              </label>
              <label class="tb-field col-span-2">
                Notes
                <textarea v-model="draftNotes" rows="2" maxlength="2000" class="tb-input" :disabled="locked"></textarea>
              </label>
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn-secondary" :disabled="store.busy.value" @click="cancelEdit">Cancel</button>
              <button type="button" class="btn-primary" :disabled="locked || draftName.trim() === ''" @click="saveEdit">Save</button>
            </div>
          </div>
        </div>
      </section>

      <p v-else-if="store.loaded.value && !store.unparseable.value" class="m-0 text-[12.5px] text-neutral-500 dark:text-neutral-400">
        No microphones yet.
      </p>

      <p v-if="store.unreadableNames.value.length > 0" class="m-0 text-[12.5px] text-amber-700 dark:text-amber-400">
        Kept but unreadable by this version: {{ store.unreadableNames.value.join(', ') }}.
      </p>
    </div>

    <template #footer>
      <span class="flex-1 text-[12.5px] text-neutral-500 dark:text-neutral-400">
        {{ store.entries.value.length }} of {{ store.maxEntries.value }} · the curve is the microphone's own response; its mirror image is applied
      </span>
      <button type="button" class="btn-secondary" @click="emit('close')">Close</button>
    </template>
  </Modal>

  <FileBrowserDialog
    :open="browsing"
    mode="open"
    extension=".cal,.txt,.frd"
    title="Import a microphone calibration file"
    remember-as="microphone"
    @close="browsing = false"
    @select="onFileChosen"
  />
</template>
