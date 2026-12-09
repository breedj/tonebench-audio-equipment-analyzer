<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { ZoomWindow } from '../charts/zoomHistory'
import { impulseAxisDraftsOf, parseImpulseAxisDrafts, type ImpulseAxisX } from '../measurements/impulseSetAxis'

/**
 * The body of the impulse response chart card's **Set axis** popover: the time window (Impulse
 * response) or the frequency window (Gated response, Harmonics), and the decibel window where the
 * view has one. Seeded with the window on screen — the zoom when there is one — so zoom, open,
 * Apply keeps it. See measurements/impulseSetAxis.ts.
 */
const props = defineProps<{
  seed: ZoomWindow
  x: ImpulseAxisX
  /** The value axis's name and unit, or null where the view fits its own (the impulse in volts). */
  level: { name: string; unit: string } | null
}>()
const emit = defineEmits<{ apply: [window: ZoomWindow]; autofit: []; close: [] }>()

const drafts = ref(impulseAxisDraftsOf(props.seed))
const topInput = ref<HTMLInputElement | null>(null)
const fromInput = ref<HTMLInputElement | null>(null)
void nextTick(() => (topInput.value ?? fromInput.value)?.select())

const parsed = computed(() => parseImpulseAxisDrafts(drafts.value, props.x, props.level !== null))
const unit = computed(() => (props.x === 'time' ? 'ms' : 'Hz'))

function apply() {
  if (!parsed.value.ok) return
  emit('apply', parsed.value.window)
  emit('close')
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
</script>

<template>
  <form class="flex flex-col gap-3 p-3" data-impulse-set-axis @submit.prevent="apply">
    <div v-if="props.level" class="flex flex-col gap-2">
      <span :class="HEADING">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--kind-violet-chip-fg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
        </svg>
        {{ props.level.name }}
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label :class="LABEL">
          Top
          <span :class="FIELD">
            <input ref="topInput" v-model="drafts.top" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${props.level.name} top`" />
            <span class="text-[11px] text-slate-400">{{ props.level.unit }}</span>
          </span>
        </label>
        <label :class="LABEL">
          Bottom
          <span :class="FIELD">
            <input v-model="drafts.bottom" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${props.level.name} bottom`" />
            <span class="text-[11px] text-slate-400">{{ props.level.unit }}</span>
          </span>
        </label>
      </div>
    </div>

    <div class="flex flex-col gap-2">
      <span :class="HEADING">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0e7490" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />
        </svg>
        {{ props.x === 'time' ? 'Time' : 'Frequency' }}
      </span>
      <div class="grid grid-cols-2 gap-1.5">
        <label :class="LABEL">
          From
          <span :class="FIELD">
            <input ref="fromInput" v-model="drafts.from" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${props.x === 'time' ? 'Time' : 'Frequency'} from`" />
            <span class="text-[11px] text-slate-400">{{ unit }}</span>
          </span>
        </label>
        <label :class="LABEL">
          To
          <span :class="FIELD">
            <input v-model="drafts.to" type="text" inputmode="decimal" :class="INPUT" :aria-label="`${props.x === 'time' ? 'Time' : 'Frequency'} to`" />
            <span class="text-[11px] text-slate-400">{{ unit }}</span>
          </span>
        </label>
      </div>
      <span class="text-[11px] text-slate-400 dark:text-neutral-500">
        {{ props.x === 'time' ? 'Negative is before the impulse.' : 'Rounded out to whole hertz.' }}
      </span>
      <div class="flex gap-1.5">
        <button type="button" :class="CHIP" @click="fit">Fit all</button>
      </div>
    </div>

    <p v-if="!parsed.ok" class="text-[11.5px] text-red-600 dark:text-red-400">{{ parsed.error }}</p>
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] text-slate-400 dark:text-neutral-500">Or zoom on the chart, then open this to keep the zoom.</span>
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
