<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Viewport } from '../charts/planeTransform'
import { parsePlaneAxisDrafts, planeAxisDraftsOf, type PlaneAxisWindow } from '../impedance/planeAxis'

/**
 * The impedance complex plane's **Set axis** body: resistance, reactance and the frequency window
 * (impedance/planeAxis.ts). Seeded with the window on screen — the zoom when there is one — so
 * zoom, open, Apply keeps it.
 */
const props = defineProps<{ seed: Viewport; fromHz: number; toHz: number }>()
const emit = defineEmits<{ apply: [window: PlaneAxisWindow]; autofit: []; close: [] }>()

const drafts = ref(planeAxisDraftsOf(props.seed, props.fromHz, props.toHz))
const firstInput = ref<HTMLInputElement | null>(null)
void nextTick(() => firstInput.value?.select())

const parsed = computed(() => parsePlaneAxisDrafts(drafts.value))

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
const HEADING = 'flex items-center gap-1.5 text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100'
const UNIT = 'text-[11px] text-slate-400'
</script>

<template>
  <form class="flex flex-col gap-3 p-3" data-plane-set-axis @submit.prevent="apply">
    <div class="flex flex-col gap-2">
      <span :class="HEADING">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0d9488" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />
        </svg>
        Resistance R
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label :class="LABEL">
          From
          <span :class="FIELD">
            <input ref="firstInput" v-model="drafts.rFrom" type="text" inputmode="decimal" :class="INPUT" aria-label="Resistance from" />
            <span :class="UNIT">Ω</span>
          </span>
        </label>
        <label :class="LABEL">
          To
          <span :class="FIELD">
            <input v-model="drafts.rTo" type="text" inputmode="decimal" :class="INPUT" aria-label="Resistance to" />
            <span :class="UNIT">Ω</span>
          </span>
        </label>
      </div>
    </div>

    <div class="flex flex-col gap-2">
      <span :class="HEADING">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--kind-violet-chip-fg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
        </svg>
        Reactance X
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label :class="LABEL">
          Top
          <span :class="FIELD">
            <input v-model="drafts.xTop" type="text" inputmode="decimal" :class="INPUT" aria-label="Reactance top" />
            <span :class="UNIT">Ω</span>
          </span>
        </label>
        <label :class="LABEL">
          Bottom
          <span :class="FIELD">
            <input v-model="drafts.xBottom" type="text" inputmode="decimal" :class="INPUT" aria-label="Reactance bottom" />
            <span :class="UNIT">Ω</span>
          </span>
        </label>
      </div>
      <span class="text-[11px] text-slate-400 dark:text-neutral-500">
        One ohm is the same length on both axes, so one pair is widened to fill the plot.
      </span>
    </div>

    <div class="flex flex-col gap-2">
      <span :class="HEADING">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0e7490" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l3 2" />
        </svg>
        Frequency
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label :class="LABEL">
          From
          <span :class="FIELD">
            <input v-model="drafts.from" type="text" inputmode="decimal" :class="INPUT" aria-label="Frequency from" />
            <span :class="UNIT">Hz</span>
          </span>
        </label>
        <label :class="LABEL">
          To
          <span :class="FIELD">
            <input v-model="drafts.to" type="text" inputmode="decimal" :class="INPUT" aria-label="Frequency to" />
            <span :class="UNIT">Hz</span>
          </span>
        </label>
      </div>
      <span class="text-[11px] text-slate-400 dark:text-neutral-500">
        Which stretch of the curve is drawn; rounded outward to the Range panel's own steps.
      </span>
      <div class="flex gap-1.5">
        <button type="button" :class="CHIP" @click="audioBand">Audio 20–20k</button>
        <button type="button" :class="CHIP" @click="fit">Fit all</button>
      </div>
    </div>

    <p v-if="!parsed.ok" class="text-[11.5px] text-red-600 dark:text-red-400">{{ parsed.error }}</p>
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] text-slate-400 dark:text-neutral-500">Or drag a box on the chart, then open this to keep it.</span>
      <button
        type="submit"
        class="h-7 shrink-0 rounded-md bg-blue-600 px-3 text-[12px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        :disabled="!parsed.ok"
      >
        Apply
      </button>
    </div>
  </form>
</template>
