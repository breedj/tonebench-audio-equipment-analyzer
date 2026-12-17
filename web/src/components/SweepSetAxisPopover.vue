<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { ZoomWindow } from '../charts/zoomHistory'
import { parseSweepAxisDrafts, sweepAxisDraftsOf } from '../sweep/setAxis'
import type { SweepUnit } from '../sweep/readings'
import { sweepXLabel, sweepXUnit, type SweepXAxis } from '../sweep/xAxis'

/**
 * The body of the sweep chart toolbar's **Set axis** popover — the FFT one's shape (FftSetAxisPopover)
 * over the sweep chart's two axes: the distortion window in the unit the toolbar switch is on, the x
 * window in whatever the x axis plots, a couple of preset chips and Apply.
 *
 * <p>Seeded with the window on screen, the zoomed one when there is one, so zoom, open, Apply keeps a
 * zoom. Applying hands the window up (`apply`), and ThdSweepChart passes it to App.vue the way the
 * zoom's old "write this into the panel" button did — App.vue snaps the dropdown axes onto their
 * lists (sweep/setAxis.ts).</p>
 */
const props = defineProps<{ seed: ZoomWindow; unit: SweepUnit; xAxis: SweepXAxis }>()
const emit = defineEmits<{ apply: [window: ZoomWindow]; autofit: []; close: [] }>()

const yIsPercent = computed(() => props.unit === 'percent')
const xIsFrequency = computed(() => props.xAxis === 'frequency')
const drafts = ref(sweepAxisDraftsOf(props.seed, props.unit === 'percent', props.unit === 'linearity'))
const topInput = ref<HTMLInputElement | null>(null)
void nextTick(() => topInput.value?.select())

const parsed = computed(() => parseSweepAxisDrafts(drafts.value, yIsPercent.value, xIsFrequency.value))
const yName = computed(() => (props.unit === 'sinad' ? 'SINAD' : props.unit === 'linearity' ? 'Gain deviation' : 'Distortion'))
const ySuffix = computed(() => (props.unit === 'percent' ? '%' : 'dB'))
const xSuffix = computed(() => sweepXUnit(props.xAxis))

function apply() {
  if (!parsed.value.ok) return
  emit('apply', parsed.value.window)
  emit('close')
}

function audioBand() {
  drafts.value = { ...drafts.value, from: '20', to: '20k' }
}

function fit() {
  emit('autofit')
  emit('close')
}

const FIELD = 'flex h-8 items-center gap-1 rounded-[7px] border border-slate-300 px-2 dark:border-neutral-700'
const INPUT = 'w-full min-w-0 border-0 bg-transparent p-0 font-mono text-[13px] outline-none focus:ring-0'
const LABEL = 'flex flex-col gap-[3px] text-[11.5px] text-slate-500 dark:text-neutral-400'
const CHIP =
  'h-6 flex-1 rounded-full bg-[var(--kind-violet-chip-bg)] text-[11.5px] font-medium text-[var(--kind-violet-chip-fg)] hover:brightness-95'
</script>

<template>
  <form class="flex flex-col gap-3 p-3" data-sweep-set-axis @submit.prevent="apply">
    <div class="flex flex-col gap-2">
      <span class="flex items-center gap-1.5 text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--kind-violet-chip-fg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
        </svg>
        {{ yName }}
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label :class="LABEL">
          Top
          <span :class="FIELD">
            <input ref="topInput" v-model="drafts.top" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${yName} top`" />
            <span class="text-[11px] text-slate-400">{{ ySuffix }}</span>
          </span>
        </label>
        <label :class="LABEL">
          Bottom
          <span :class="FIELD">
            <input v-model="drafts.bottom" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${yName} bottom`" />
            <span class="text-[11px] text-slate-400">{{ ySuffix }}</span>
          </span>
        </label>
      </div>
      <span v-if="yIsPercent" class="text-[11px] text-slate-400 dark:text-neutral-500">Rounded outward to the Level panel's own steps.</span>
    </div>

    <div class="flex flex-col gap-2">
      <span class="flex items-center gap-1.5 text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--kind-cyan-chip-fg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />
        </svg>
        {{ sweepXLabel(xAxis) }}
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label :class="LABEL">
          From
          <span :class="FIELD">
            <input v-model="drafts.from" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${sweepXLabel(xAxis)} from`" />
            <span class="text-[11px] text-slate-400">{{ xSuffix }}</span>
          </span>
        </label>
        <label :class="LABEL">
          To
          <span :class="FIELD">
            <input v-model="drafts.to" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${sweepXLabel(xAxis)} to`" />
            <span class="text-[11px] text-slate-400">{{ xSuffix }}</span>
          </span>
        </label>
      </div>
      <div class="flex gap-1">
        <button v-if="xIsFrequency" type="button" :class="CHIP" title="20 Hz to 20 kHz in the boxes above; Apply to use it." @click="audioBand">Audio 20–20k</button>
        <button type="button" :class="CHIP" title="Fits both axes to what is plotted, as Autofit does. Applied at once." @click="fit">Fit both</button>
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
