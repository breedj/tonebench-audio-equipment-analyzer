<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import Modal from './Modal.vue'
import { useProjects } from '../composables/useProjects'
import { useMeasurements } from '../composables/useMeasurements'
import { useAnnotations } from '../composables/useAnnotations'
import { isCrosstalkKind, isFrequencyResponseKind, isImpedanceKind, isOutputImpedanceKind, isPotTrackingKind, isMonitorKind, isInputNoiseKind, isCmrrKind, isWowFlutterKind,
  isImpulseResponseKind, isImdSweepKind, isOscilloscopeKind, isSweepKind } from '../measurements/kinds'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; saved: [] }>()

// Always saves into whichever project/measurement is currently open in the sidebar — this dialog
// only opens from the "Save measurement result" button, which itself only shows once a type is
// selected (see App.vue), so currentTypeId is never null here. Same currentType lookup App.vue
// itself does; the project is the one the server has open.
const { currentProject, types, currentTypeId, typeNotes } = useProjects()
const { save, saveSweep, saveImdSweep, saveResponse, saveImpulse,
    saveImpedance, saveCrosstalk, saveOscilloscope, saveOutputImpedance, savePotTracking, saveMonitor, saveInputNoise, saveCmrr, saveWowFlutter, error } = useMeasurements()

const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

// The notes on this measurement's own charts, which every kind's result keeps as its own frozen
// copy. `live` and not `shown`: the set on the charts may be a stored result's, and saving that
// would write another result's notes onto this one.
const { live: liveAnnotations } = useAnnotations()

const form = reactive({
  name: '',
  notes: '',
})

const canSave = computed(() => currentType.value !== null && form.name.trim().length > 0)

/** Local-time "yyyy-MM-dd HH:mm" — the default Name, so a save someone doesn't bother renaming
 * still sorts and reads sensibly in the history list rather than showing up blank. */
function timestampName(): string {
  const d = new Date()
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    // Reset per open, not per mount — the dialog is a template singleton in App.vue. The notes
    // start as the measurement's own (the Notes box on screen, as it reads now, saved or not), so a
    // result carries the description of the measurement it came from; edit them freely, the
    // measurement's copy is untouched.
    form.name = timestampName()
    form.notes = typeNotes.value
  },
)

async function onSave() {
  if (!canSave.value || currentType.value === null) return
  // The annotations travel with every kind's save, from this one place -- see SaveRunRequest for
  // why there is one request shape and not eight. A result keeps what was on the charts when it was
  // saved, and goes on printing that however the measurement's own notes change afterwards.
  const req = {
    measurementTypeId: currentType.value.id,
    name: form.name.trim(),
    notes: form.notes.trim() || null,
    chartAnnotations: liveAnnotations.value,
  }
  // Which endpoint depends on the kind: a sweep's result is N captures built from the runner's
  // points, a response's is its runner's curves, an FFT's is the pipeline's single retained
  // spectrum. Same dialog either way — the name/notes it collects are all the difference the user
  // cares about.
  if (isOscilloscopeKind(currentType.value.kind)) await saveOscilloscope(req)
  else if (isImpedanceKind(currentType.value.kind)) await saveImpedance(req)
  else if (isCrosstalkKind(currentType.value.kind)) await saveCrosstalk(req)
  else if (isOutputImpedanceKind(currentType.value.kind)) await saveOutputImpedance(req)
  else if (isPotTrackingKind(currentType.value.kind)) await savePotTracking(req)
  else if (isMonitorKind(currentType.value.kind)) await saveMonitor(req)
  else if (isInputNoiseKind(currentType.value.kind)) await saveInputNoise(req)
  else if (isCmrrKind(currentType.value.kind)) await saveCmrr(req)
  else if (isWowFlutterKind(currentType.value.kind)) await saveWowFlutter(req)
  else if (isImpulseResponseKind(currentType.value.kind)) await saveImpulse(req)
  else if (isFrequencyResponseKind(currentType.value.kind)) await saveResponse(req, currentType.value.kind)
  // The IMD sweep before the generic sweep arm: it is a sweep kind, but its own runner holds the points.
  else if (isImdSweepKind(currentType.value.kind)) await saveImdSweep(req)
  else if (isSweepKind(currentType.value.kind)) await saveSweep(req)
  // Sent with the save rather than read back off the measurement type afterwards, because the
  // type's copy is only as fresh as the last time the measurement itself was saved -- see
  // SaveMeasurementRequest.chartAnnotations.
  else await save(req)
  emit('saved')
  emit('close')
}
</script>

<template>
  <!-- No backdrop dismissal: this dialog holds a typed name and notes, and a stray click beside it
       threw both away with no warning and no undo. Escape and the X button still close it. -->
  <Modal :open="props.open" title="Save measurement" @close="emit('close')">
    <div class="flex flex-col gap-3 text-sm">
      <p class="text-xs text-neutral-500 dark:text-neutral-400">
        Saving into <span class="font-medium text-neutral-700 dark:text-neutral-300">{{ currentProject?.name }} / {{ currentType?.name }}</span>
      </p>

      <label class="flex flex-col gap-1">
        Name
        <input
          v-model="form.name"
          type="text"
          placeholder="e.g. before mod"
          class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
        />
      </label>

      <label class="flex flex-col gap-1">
        <span>Notes <span class="text-xs text-neutral-500 dark:text-neutral-400">— copied from the measurement's Notes box; edit for this result</span></span>
        <textarea
          v-model="form.notes"
          rows="3"
          class="rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
        />
      </label>

      <p v-if="error" class="text-xs text-red-600 dark:text-red-400">{{ error }}</p>

      <div class="flex justify-end gap-2 pt-2">
        <button
          type="button"
          class="rounded border border-neutral-300 px-3 py-1 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          @click="emit('close')"
        >
          Cancel
        </button>
        <button
          type="button"
          class="rounded bg-neutral-900 px-3 py-1 text-white hover:bg-neutral-700 disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
          :disabled="!canSave"
          @click="onSave"
        >
          Save
        </button>
      </div>
    </div>
  </Modal>
</template>
