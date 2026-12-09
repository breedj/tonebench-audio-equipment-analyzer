<script setup lang="ts">
import { ref, watch } from 'vue'
import { vFrequency } from '../directives/frequency'

/**
 * A chart's frequency window as two typed boxes (Joost, 2026-12-09) — every chart's, where they
 * were 5 / 10 / 20 … dropdowns. Any whole number of hertz, "2k5" included (`v-frequency.int`);
 * a From at or above To, or below 1 Hz, is refused with a line naming the other end rather than
 * clamped, a clamp putting a number in the box nobody typed. Autofit still rounds a measured band
 * out to the old rungs; Set axis writes whole hertz.
 *
 * <p>`:value` + `@change`, not `v-model`, so a refused figure never reaches the model; the directive
 * has already made the text a plain integer, or put back what the box held, by the time it runs.</p>
 */
const props = withDefaults(defineProps<{ disabled?: boolean; fromLabel?: string; toLabel?: string }>(), {
  disabled: false,
  fromLabel: 'From (Hz)',
  toLabel: 'To (Hz)',
})
const from = defineModel<number>('from', { required: true })
const to = defineModel<number>('to', { required: true })

const error = ref<string | null>(null)

function commit(event: Event, current: number, accept: (hz: number) => string | null): number {
  const el = event.target as HTMLInputElement
  const typed = Number(el.value)
  const refused = !Number.isInteger(typed) || typed < 1 ? 'A frequency must be a whole number of hertz, 1 or more.' : accept(typed)
  error.value = refused
  if (refused) {
    el.value = String(current)
    return current
  }
  return typed
}

function onFrom(event: Event) {
  from.value = commit(event, from.value, (hz) => (hz < to.value ? null : `From must be below To (${to.value} Hz).`))
}

function onTo(event: Event) {
  to.value = commit(event, to.value, (hz) => (hz > from.value ? null : `To must be above From (${from.value} Hz).`))
}

// A window set anywhere else — Autofit, Set axis, another measurement — clears a refusal left here.
watch([from, to], () => {
  error.value = null
})
</script>

<template>
  <div class="grid grid-cols-2 gap-2.5" data-frequency-range>
    <label class="tb-field">
      {{ props.fromLabel }}
      <input
        v-frequency.int
        :value="from"
        type="text"
        class="tb-input"
        :disabled="props.disabled"
        aria-label="Frequency axis from"
        @change="onFrom"
      />
    </label>
    <label class="tb-field">
      {{ props.toLabel }}
      <input
        v-frequency.int
        :value="to"
        type="text"
        class="tb-input"
        :disabled="props.disabled"
        aria-label="Frequency axis to"
        @change="onTo"
      />
    </label>
  </div>
  <p v-if="error" class="text-[11.5px] text-red-600 dark:text-red-400">{{ error }}</p>
</template>
