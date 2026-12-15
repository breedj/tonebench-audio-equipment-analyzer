<script setup lang="ts">
// What the ±1 dB and −3 dB corners are measured down from, at the top of the Measurements panel
// next to the corners it defines. The three values are the shared useBandwidthReference store —
// the config panels save them with the measurement and send them with every run; what this block
// adds is that a change is applied to the traces already on screen. The server re-finds the
// corners on the full-resolution estimates it kept, and the rebuilt traces arrive over the stream
// like a pass's. The reference is a reading of the response, not a parameter of the stimulus,
// which is why it can move after the fact when the smoothing, say, cannot.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { api, type BandwidthReferenceRequest, type ResponseReferenceModeName } from '../api/client'
import { useBandwidthReference } from '../composables/useBandwidthReference'
import { vFrequency } from '../directives/frequency'

const props = defineProps<{
  /** Which measurement's traces a change is applied to. */
  stepped: boolean
  /** The level the reference came out at on the curve on screen; null before a run or on an old result. */
  referenceDb?: number | null
}>()

const {
  bandwidthReference: reference,
  bandwidthReferenceLowHz: lowHz,
  bandwidthReferenceHighHz: highHz,
} = useBandwidthReference()

/** See useBandwidthReference for why the passband median is the default. */
const BANDWIDTH_REFERENCES: { value: ResponseReferenceModeName; label: string }[] = [
  { value: 'BandMedian', label: 'Passband median' },
  { value: 'Peak', label: 'Peak' },
]

/** The band boxes are only read — and so only validated and only shown — by the median reference. */
const usesReferenceBand = computed(() => reference.value === 'BandMedian')

/** Mirrors BandwidthReferenceSpec.Validate on the server, so a bad band is caught before it is sent. */
const invalid = computed<string | null>(() => {
  if (!usesReferenceBand.value) return null
  if (!Number.isFinite(lowHz.value) || !Number.isFinite(highHz.value)) return 'Reference band must be numbers.'
  if (lowHz.value < 1 || highHz.value > 96000) return 'Reference band must lie between 1 Hz and 96 kHz.'
  if (highHz.value <= lowHz.value) return 'Reference band must end above where it starts.'
  return null
})

const error = ref<string | null>(null)

function request(): BandwidthReferenceRequest {
  return {
    bandwidthReference: reference.value,
    bandwidthReferenceLowHz: lowHz.value,
    bandwidthReferenceHighHz: highHz.value,
  }
}

async function apply() {
  if (invalid.value) return
  error.value = null
  try {
    if (props.stepped) await api.setSteppedResponseBandwidthReference(request())
    else await api.setFrequencyResponseBandwidthReference(request())
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

// The dropdown applies at once; the band boxes wait for typing to stop, since "2000" passes
// through "2", "20" and "200" on its way in and each of those is a legal band on its own.
let timer: ReturnType<typeof setTimeout> | null = null
watch(reference, () => {
  if (timer) clearTimeout(timer)
  timer = null
  void apply()
})
watch([lowHz, highHz], () => {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void apply()
  }, 400)
})
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
})

// The band boxes: a frequency box with its unit inside, as the design draws them. Text boxes, so a
// "2k" reads (v-frequency) and there is no spinner to eat the last digit of "96000".
const BOX =
  'inline-flex h-7 w-[84px] items-center gap-1 rounded-[7px] border border-neutral-300 bg-[var(--surface-panel)] px-2 focus-within:border-blue-500 dark:border-neutral-700'
const BOX_INPUT =
  'min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-[12.5px] text-neutral-900 outline-none focus:ring-0 dark:text-neutral-100'

defineExpose({ invalid })
</script>

<template>
  <!-- The three controls read as one sentence — "Corners are measured down from the passband median
       over 200 – 2000 Hz = 0.00 dB" — with the level it came out at (Joost's design, 2026-12-14). It
       wraps where the tab is narrow; the boxes keep a fixed width so nothing moves as the reference
       is switched. -->
  <div class="flex flex-col gap-1">
    <div
      class="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-[9px] border border-neutral-200 bg-[var(--surface-control)] px-2.5 py-1.5 text-[12.5px] text-neutral-600 dark:border-neutral-800 dark:text-neutral-300"
      data-reference-sentence
    >
      <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-[var(--kind-blue-chip-bg)] text-[var(--kind-blue-chip-fg)]">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
        </svg>
      </span>
      <span>Corners are measured down from the</span>
      <select
        v-model="reference"
        class="tb-input-sm w-[170px] text-[12.5px]"
        aria-label="Bandwidth reference"
        title="What the bandwidth corners are measured down from. Passband median is right for an amplifier: its output transformer's HF resonance is often taller than the passband, and referencing the peak then measures the resonance instead. Pick Peak for a DUT whose response is itself a peak. A change is applied to the curves on screen at once."
      >
        <option v-for="option in BANDWIDTH_REFERENCES" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <template v-if="usesReferenceBand">
        <span>over</span>
        <label :class="BOX" title="Bottom of the band the reference level is the median of.">
          <input v-frequency="{ below: highHz, belowName: 'the upper band edge' }" v-model.number="lowHz" type="text" :class="BOX_INPUT" aria-label="Reference band from (Hz)" />
          <span class="text-[11px] text-neutral-400 dark:text-neutral-500">Hz</span>
        </label>
        <span>–</span>
        <label :class="BOX" title="Top of the band the reference level is the median of.">
          <input v-frequency="{ above: lowHz, aboveName: 'the lower band edge' }" v-model.number="highHz" type="text" :class="BOX_INPUT" aria-label="Reference band to (Hz)" />
          <span class="text-[11px] text-neutral-400 dark:text-neutral-500">Hz</span>
        </label>
      </template>
      <template v-if="referenceDb !== null && referenceDb !== undefined && Number.isFinite(referenceDb)">
        <span>=</span>
        <span class="whitespace-nowrap">
          <span class="font-mono text-[14px] font-semibold text-blue-700 dark:text-blue-300">{{ (referenceDb + 0).toFixed(2).replace(/^-0\.00$/, '0.00') }}</span>
          <span class="font-mono text-[11px] text-neutral-400 dark:text-neutral-500"> dB</span>
        </span>
      </template>
      <span class="flex-1"></span>
      <span class="text-[11.5px] text-neutral-400 dark:text-neutral-500">changing this re-measures the curves already on screen</span>
    </div>

    <p v-if="invalid" class="text-[12px] text-red-600 dark:text-red-400">{{ invalid }}</p>
    <p v-else-if="error" class="text-[12px] text-red-600 dark:text-red-400">{{ error }}</p>
  </div>
</template>
