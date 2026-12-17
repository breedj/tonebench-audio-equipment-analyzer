<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useMicrophones } from '../microphone/useMicrophones'
import { formatSensitivity } from '../microphone/readout'
import PanelIcon from './PanelIcon.vue'

/**
 * Which microphone is on each input, as a small panel above the status bar's microphone chip.
 *
 * <p>Built on `ExternalGainPopover` and for its reason: the assignment changes when the bench is
 * re-cabled, and has to be visible all the time — the chip answers the second half, this the
 * first. The library itself is a dialog of its own (`MicrophoneDialog`), opened from the foot of
 * this panel: importing a file and typing a sensitivity is not something to do in a 340 px panel.</p>
 *
 * <p>No drafts, unlike the gain popover: these are dropdowns, a choice lands as one request, and
 * what they show is the server's answer to it.</p>
 */
const props = defineProps<{
  /** A measurement is running: the assignment is refused then, so the controls say so up front. */
  disabled?: boolean
}>()

const emit = defineEmits<{
  manage: []
  close: []
}>()

const store = useMicrophones()

// Read on every open: another window may have imported or renamed one since.
onMounted(() => void store.load())

const left = computed(() => store.inputs.value.left ?? '')
const right = computed(() => store.inputs.value.right ?? '')

function onChange(channel: 'left' | 'right', event: Event) {
  const value = (event.target as HTMLSelectElement).value
  void store.assign(channel, value === '' ? null : value)
}

/** The sensitivity line under a picker, so the figure dB SPL will use is visible where it is chosen. */
function sensitivityOf(name: string): string {
  const entry = store.find(name)
  return entry ? `Sensitivity ${formatSensitivity(entry.sensitivityMvPerPa)}` : ''
}

const empty = computed(() => store.loaded.value && store.entries.value.length === 0)
</script>

<template>
  <div
    class="flex w-[340px] flex-col rounded-xl border border-neutral-200 shadow-xl dark:border-neutral-800"
    :style="{ backgroundColor: 'var(--surface-panel)' }"
    role="dialog"
    aria-label="Microphones"
    @keydown.esc.stop="emit('close')"
  >
    <div class="flex items-center gap-2.5 py-3 pl-3.5 pr-1.5">
      <PanelIcon icon="microphone" tone="cyan" />
      <h2 class="m-0 flex-1 text-sm font-semibold text-neutral-900 dark:text-neutral-100">Microphones</h2>
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        aria-label="Close"
        @click="emit('close')"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>

    <p class="m-0 px-3.5 pb-3 text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-400">
      Every reading on an input is corrected by its microphone's calibration file. Leave an input at
      <span class="font-semibold text-neutral-900 dark:text-neutral-100">None</span> for an electrical
      signal, such as the reference.
    </p>

    <p v-if="empty" class="m-0 px-3.5 pb-3 text-[12.5px] text-neutral-600 dark:text-neutral-400">
      No microphones yet. Import a calibration file in the library first.
    </p>

    <div v-else class="flex flex-col gap-2.5 px-3.5 pb-3.5">
      <label v-for="channel in (['left', 'right'] as const)" :key="channel" class="tb-field">
        <span class="inline-flex items-center gap-1.5">
          <span
            class="h-0.5 w-3 shrink-0 rounded-full"
            :class="channel === 'left' ? 'bg-blue-600 dark:bg-blue-400' : 'bg-red-600 dark:bg-red-400'"
          ></span>
          {{ channel === 'left' ? 'Left input' : 'Right input' }}
        </span>
        <select
          class="tb-input h-[34px]"
          :value="channel === 'left' ? left : right"
          :disabled="props.disabled || store.busy.value"
          @change="onChange(channel, $event)"
        >
          <option value="">None</option>
          <option v-for="entry in store.entries.value" :key="entry.name" :value="entry.name">{{ entry.name }}</option>
          <!-- An assigned name the library no longer reads, kept selectable so the dropdown is not blank. -->
          <option
            v-if="(channel === 'left' ? left : right) !== '' && !store.find(channel === 'left' ? left : right)"
            :value="channel === 'left' ? left : right"
            disabled
          >
            {{ channel === 'left' ? left : right }} (unreadable)
          </option>
        </select>
        <span
          v-if="(channel === 'left' ? left : right) !== ''"
          class="text-[11.5px] font-normal text-neutral-500 dark:text-neutral-400"
        >
          {{ sensitivityOf(channel === 'left' ? left : right) }}
        </span>
      </label>
    </div>

    <p v-if="props.disabled" class="m-0 px-3.5 pb-3 text-[12px] text-amber-700 dark:text-amber-400">
      Not while a measurement is running.
    </p>
    <p v-else-if="store.error.value" class="m-0 px-3.5 pb-3 text-[12px] text-red-600 dark:text-red-400">
      {{ store.error.value }}
    </p>

    <div
      class="flex items-center gap-2 rounded-b-xl border-t border-neutral-200 px-3.5 py-2.5 text-[12px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
      :style="{ backgroundColor: 'var(--surface-ground)' }"
    >
      <span class="flex-1">{{ store.entries.value.length }} in the library</span>
      <button type="button" class="btn-chip" @click="emit('manage')">Manage microphones…</button>
    </div>
  </div>
</template>
