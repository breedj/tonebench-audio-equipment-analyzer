<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { axisDraftsOf, parseAxisDrafts, type AxisWindow } from '../charts/setAxis'
import { useChartDisplay } from '../composables/useChartDisplay'
import { unitSuffix, spectrumUnitOptions } from '../spectrumUnits'
import { useMicrophones } from '../microphone/useMicrophones'

/**
 * The body of the FFT chart toolbar's **Set axis** popover (HANDOVER.md §2.5): the level unit and
 * window, the frequency window, a few preset chips and Apply.
 *
 * <p><b>Seeded with what the chart is showing</b>, which is the zoomed window when there is one — so
 * the popover is also what the old "write this zoom into the display panel" button did: zoom, open
 * Set axis, Apply. The four boxes are applied together or not at all (charts/setAxis.ts), and
 * applying is the same write the rail's Level and Freq. panels make, into the one
 * <code>useChartDisplay</code> store — a shortcut, not a second copy.</p>
 *
 * <p>The unit is the exception and is applied as it is picked, exactly as the Level panel does:
 * changing it moves every level on the chart by a constant, so the window that fitted the old unit
 * is wrong for the new one and is refitted; the level boxes then take up the fitted window.</p>
 */
const props = defineProps<{ seed: AxisWindow }>()
const emit = defineEmits<{ applied: []; close: [] }>()

const { yTop, yBottom, xFrom, xTo, spectrumUnit, requestAutofitX, requestAutofitY } = useChartDisplay()

const drafts = ref(axisDraftsOf(props.seed))
const topInput = ref<HTMLInputElement | null>(null)
void nextTick(() => topInput.value?.select())

// A refit after a unit change lands a moment later; the level boxes follow it.
watch([yTop, yBottom], ([top, bottom]) => {
  const next = axisDraftsOf({ top, bottom, fromHz: 1, toHz: 2 })
  drafts.value = { ...drafts.value, top: next.top, bottom: next.bottom }
})

const parsed = computed(() => parseAxisDrafts(drafts.value))
// dB SPL is offered only while microphone correction is on (or is the unit already in force).
const microphoneInputs = useMicrophones().inputs
const unitOptions = computed(() => spectrumUnitOptions(microphoneInputs.value.enabled, spectrumUnit.value))
const suffix = computed(() => unitSuffix(spectrumUnit.value))

function onUnitPicked(event: Event) {
  spectrumUnit.value = (event.target as HTMLSelectElement).value as typeof spectrumUnit.value
  requestAutofitY()
}

function apply() {
  if (!parsed.value.ok) return
  const w = parsed.value.window
  yTop.value = w.top
  yBottom.value = w.bottom
  xFrom.value = w.fromHz
  xTo.value = w.toHz
  emit('applied')
  emit('close')
}

function audioBand() {
  drafts.value = { ...drafts.value, fromHz: '20', toHz: '20 000' }
}

function fullSpan() {
  requestAutofitX()
  emit('applied')
  emit('close')
}

function fitLevel() {
  requestAutofitY()
}

const FIELD = 'flex h-8 items-center rounded-[7px] border border-slate-300 px-2 dark:border-neutral-700'
const INPUT = 'w-full min-w-0 border-0 bg-transparent p-0 font-mono text-[13px] outline-none focus:ring-0'
const CHIP =
  'h-6 flex-1 rounded-full bg-[var(--kind-violet-chip-bg)] text-[11.5px] font-medium text-[var(--kind-violet-chip-fg)] hover:brightness-95'
</script>

<template>
  <form class="flex flex-col gap-3 p-3" data-fft-set-axis @submit.prevent="apply">
    <div class="flex flex-col gap-2">
      <span class="flex items-center gap-1.5 text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--kind-violet-chip-fg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
        </svg>
        Level
      </span>
      <div class="grid grid-cols-3 gap-1.5">
        <label class="flex flex-col gap-[3px] text-[11.5px] text-slate-500 dark:text-neutral-400">
          Units
          <select
            :value="spectrumUnit"
            class="h-8 rounded-[7px] border border-slate-300 px-1 text-[12px] dark:border-neutral-700"
            title="dBV per bin, or a noise density in dBV/√Hz, optionally referred to the DUT's input, or dB SPL from each input's microphone sensitivity. Changing it refits the level window. The DUT gain it divides by is in the rail's Level panel."
            @change="onUnitPicked"
          >
            <option v-for="u in unitOptions" :key="u.value" :value="u.value">{{ u.label }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-[3px] text-[11.5px] text-slate-500 dark:text-neutral-400">
          Top
          <span :class="FIELD">
            <input ref="topInput" v-model="drafts.top" type="text" inputmode="decimal" :class="INPUT" aria-label="Level top" />
          </span>
        </label>
        <label class="flex flex-col gap-[3px] text-[11.5px] text-slate-500 dark:text-neutral-400">
          Bottom
          <span :class="FIELD">
            <input v-model="drafts.bottom" type="text" inputmode="decimal" :class="INPUT" aria-label="Level bottom" />
          </span>
        </label>
      </div>
      <span class="text-[11px] text-slate-400 dark:text-neutral-500">Top and Bottom in {{ suffix }}</span>
    </div>

    <div class="flex flex-col gap-2">
      <span class="flex items-center gap-1.5 text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--kind-cyan-chip-fg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />
        </svg>
        Frequency
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label class="flex flex-col gap-[3px] text-[11.5px] text-slate-500 dark:text-neutral-400">
          From
          <span :class="FIELD">
            <input v-model="drafts.fromHz" type="text" inputmode="decimal" :class="INPUT" aria-label="Frequency from" />
            <span class="text-[11px] text-slate-400">Hz</span>
          </span>
        </label>
        <label class="flex flex-col gap-[3px] text-[11.5px] text-slate-500 dark:text-neutral-400">
          To
          <span :class="FIELD">
            <input v-model="drafts.toHz" type="text" inputmode="decimal" :class="INPUT" aria-label="Frequency to" />
            <span class="text-[11px] text-slate-400">Hz</span>
          </span>
        </label>
      </div>
      <div class="flex gap-1">
        <button type="button" :class="CHIP" title="20 Hz to 20 kHz in the boxes above; Apply to use it." @click="audioBand">Audio 20–20k</button>
        <button type="button" :class="CHIP" title="The whole span the capture covers, as Autofit sets it. Applied at once." @click="fullSpan">Full span</button>
        <button type="button" :class="CHIP" title="Fits the level window to what is plotted, as Autofit does. Applied at once." @click="fitLevel">Fit level</button>
      </div>
    </div>

    <div class="flex items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-neutral-800">
      <span
        class="min-w-0 flex-1 text-[11.5px]"
        :class="parsed.ok ? 'text-slate-400 dark:text-neutral-500' : 'text-red-600 dark:text-red-400'"
        role="status"
      >
        {{ parsed.ok ? 'Or zoom on the chart, then open this to keep the zoom.' : parsed.error }}
      </span>
      <button
        type="submit"
        class="h-7 shrink-0 rounded-[7px] bg-blue-600 px-3 text-[12px] font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
        :disabled="!parsed.ok"
      >
        Apply
      </button>
    </div>
  </form>
</template>
