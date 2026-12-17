<script setup lang="ts">
/**
 * Which wiring a measurement is cabled with, picked from a picture of each -- the button that shows
 * the choice, and the dialog it opens.
 *
 * <p>The run list's two wiring dropdowns, replaced (Joost's design of 2026-12-17). The same shape
 * as <code>StimulusPickerDialog</code> and for the same reason: twelve names in a dropdown are a list
 * a reader parses, where twelve pictures are scanned, and a <code>&lt;select&gt;</code> cannot carry
 * the picture or the sentence that says what each wiring is <em>for</em>.</p>
 *
 * <p><b>It stages and commits on Apply</b>, so Cancel really discards, and the choice leaves as the
 * run list's own stored string -- a setup id, or <code>''</code> for Automatic -- so nothing stored
 * changed shape.</p>
 *
 * <p><b>Two uses, one component.</b> A row's button shows its current choice. The list's "set the
 * wiring for all" has no current choice, so it passes <code>value = null</code>: the button shows its
 * placeholder, no card is ticked, and Apply stays off until one is picked.</p>
 */
import { computed, ref, watch } from 'vue'
import Modal from './Modal.vue'
import ConnectionThumb from './ConnectionThumb.vue'
import PickerSectionHeading from './PickerSectionHeading.vue'
import PickerTileCheck from './PickerTileCheck.vue'
import {
  autoDescription,
  choiceToWiring,
  connectionLabel,
  connectionSection,
  connectionSections,
  wiringToChoice,
  type ConnectionChoice,
} from '../wiring/connectionPicker'
import { sectionBadgeStyle } from '../panels/pickerSections'

const props = withDefaults(
  defineProps<{
    /** The stored wiring: a setup id, `''` for Automatic, or null where there is none yet. */
    value: string | null
    /** What Automatic resolves to for this measurement, or null where it is not for one. */
    autoLabel?: string | null
    /** What the button says while there is no choice. */
    placeholder?: string
    /** The line under the dialog's title: which measurement it is for. */
    subtitle?: string
    /** The button's accessible name: which measurement's wiring it sets. */
    buttonLabel: string
    disabled?: boolean
  }>(),
  { autoLabel: null, placeholder: 'Choose a wiring…', subtitle: undefined, disabled: false },
)
const emit = defineEmits<{ pick: [wiring: string] }>()

const open = ref(false)
const staged = ref<ConnectionChoice | null>(null)

// Re-seeded on every open, never watched continuously: a dialog that opened holding what was
// staged last time reads as having lost its place.
watch(open, (isOpen) => {
  if (isOpen) staged.value = props.value === null ? null : wiringToChoice(props.value)
})

const sections = connectionSections()
const current = computed<ConnectionChoice | null>(() => (props.value === null ? null : wiringToChoice(props.value)))

/** The Automatic card names what it resolved to; every other card keeps its own sentence. */
function describe(choice: ConnectionChoice, text: string): string {
  return choice === 'auto' ? autoDescription(props.autoLabel) : text
}

const chosenText = computed(() => {
  if (staged.value === null) return null
  return staged.value === 'auto' && props.autoLabel
    ? `Automatic · ${props.autoLabel}`
    : connectionLabel(staged.value)
})

function apply() {
  if (staged.value === null) return
  emit('pick', choiceToWiring(staged.value))
  open.value = false
}
</script>

<template>
  <div class="min-w-0">
  <button
    type="button"
    class="flex h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-neutral-300 px-1.5 text-left text-[12px] text-neutral-900 transition-colors hover:border-neutral-400 disabled:opacity-60 dark:border-neutral-700 dark:text-neutral-100 dark:hover:border-neutral-500"
    :style="{ backgroundColor: 'var(--surface-control)' }"
    :disabled="props.disabled"
    :aria-label="props.buttonLabel"
    aria-haspopup="dialog"
    @click="open = true"
  >
    <template v-if="current !== null">
      <ConnectionThumb :choice="current" size="button" />
      <span class="flex min-w-0 flex-1 flex-col leading-tight">
        <span class="truncate font-semibold">{{ current === 'auto' ? 'Automatic' : connectionLabel(current) }}</span>
        <span v-if="current === 'auto' && props.autoLabel" class="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
          {{ props.autoLabel }}
        </span>
      </span>
    </template>
    <span v-else class="min-w-0 flex-1 truncate px-1.5 text-neutral-600 dark:text-neutral-300">{{ props.placeholder }}</span>
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      class="mr-1 shrink-0 opacity-60"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </button>

  <Modal :open="open" title="Connection" :subtitle="props.subtitle" icon="plug" tone="teal" size="xl" @close="open = false">
    <template #header-right>
      <!-- The key to the three colours every picture is drawn in. -->
      <span class="mr-2 flex gap-3 text-[11.5px] text-neutral-500 dark:text-neutral-400" aria-hidden="true">
        <span class="inline-flex items-center gap-1.5">
          <span class="h-[3px] w-3.5 rounded-sm bg-[#ea580c]"></span>analyzer out
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-[3px] w-3.5 rounded-sm bg-[#2563eb]"></span>to input L
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-[3px] w-3.5 rounded-sm bg-[#dc2626]"></span>to input R
        </span>
      </span>
    </template>

    <div class="flex flex-col gap-4 text-sm" role="radiogroup" aria-label="Connection">
      <section v-for="entry in sections" :key="entry.section.id" class="flex flex-col gap-2">
        <PickerSectionHeading :section="entry.section" />
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            v-for="option in entry.items"
            :key="option.value"
            type="button"
            role="radio"
            :aria-checked="staged === option.value"
            class="relative flex items-start gap-3 rounded-[10px] border py-2.5 pl-2.5 pr-3 text-left transition-colors"
            :class="[
              staged === option.value
                ? 'border-blue-500 bg-blue-500/10 ring-[3px] ring-blue-500/20 dark:border-blue-400'
                : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800',
              entry.items.length === 1 ? 'sm:col-span-2' : '',
            ]"
            @click="staged = option.value"
          >
            <ConnectionThumb :choice="option.value" />
            <span class="min-w-0 flex flex-col gap-1">
              <span
                class="text-sm font-semibold"
                :class="staged === option.value ? 'text-blue-700 dark:text-blue-300' : ''"
                >{{ option.label }}</span
              >
              <span class="text-[12px] leading-[1.45] text-neutral-600 dark:text-neutral-400">
                {{ describe(option.value, option.description) }}
              </span>
            </span>
            <PickerTileCheck v-if="staged === option.value" />
          </button>
        </div>
      </section>
    </div>

    <template #footer>
      <span class="flex flex-1 items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
        Selected
        <span
          v-if="staged !== null && chosenText"
          class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
          :style="sectionBadgeStyle(connectionSection(staged).tone)"
        >
          {{ chosenText }}
        </span>
        <span v-else>nothing yet</span>
      </span>
      <button type="button" class="btn-secondary" @click="open = false">Cancel</button>
      <button type="button" class="btn-primary" :disabled="staged === null" data-connection-apply @click="apply">Apply</button>
    </template>
  </Modal>
  </div>
</template>
