<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CmrrCurves } from '../api/client'
import { splitUnit } from '../response/format'
import { cmrrAt, cmrrRows, formatCmrr, formatHz, worstCmrr } from '../cmrr/readings'
import {
  cmrrBarFraction,
  cmrrFall,
  cmrrFloorSummary,
  cmrrPlot,
  cmrrPlotX,
  cmrrPlotY,
  cmrrScaleDb,
  cmrrValidity,
  formatXTick,
  warningWithoutNotRecabled,
  worstNote,
} from '../cmrr/summary'
import MtBanner from './MtBanner.vue'
import MtCard from './MtCard.vue'
import MtChannel from './MtChannel.vue'

/**
 * The CMRR Measurements tab (design of 2026-12-16): the verdict first -- a red banner that says what
 * to check when the run measured no rejection at all, a green "Valid run" line when it did -- then
 * five cards (the mains frequency, 1 kHz, 10 kHz, Worst, the floor-limited points) and a small
 * CMRR-against-frequency plot that shows where the spot values come from. Every figure is written
 * by cmrr/readings.ts, the chips' and the report's own words; cmrr/summary.ts places them.
 *
 * <p>One input is shown at a time, switched from the L / R badge when both were read. An invalid
 * run keeps its readings, greyed, rather than hiding them: they are what the wiring check is
 * about.</p>
 */
const props = defineProps<{
  /** The curves the tab is read off: the live run's, else the first stored run drawn. */
  curves: CmrrCurves | null
  /** The stored result those curves are, when they are not the live run's. */
  storedName: string | null
  mainsHz: number
  /** The voltage on the tied hot and cold, dBV; null before a run. */
  commonModeDriveDbv: number | null
  outputBalanced: boolean
  warning: string | null
}>()

const emit = defineEmits<{
  /** Run the sweep again, from the measurement settings. */
  (e: 'rerun'): void
  /** Open the manual's wiring page for this measurement. */
  (e: 'wiring'): void
}>()

const picked = ref<'left' | 'right'>('left')
const hasLeft = computed(() => props.curves?.left != null)
const hasRight = computed(() => props.curves?.right != null)
const bothRead = computed(() => hasLeft.value && hasRight.value)
const side = computed<'left' | 'right' | null>(() => {
  if (picked.value === 'right' ? hasRight.value : hasLeft.value) return picked.value
  return hasLeft.value ? 'left' : hasRight.value ? 'right' : null
})

const validity = computed(() => (side.value ? cmrrValidity(props.curves, side.value) : null))
const invalid = computed(() => validity.value?.state === 'invalid')
const scaleDb = computed(() => (side.value ? cmrrScaleDb(props.curves, side.value) : 100))

const titles = computed(() => {
  const map = new Map<string, string>()
  for (const row of cmrrRows(null, props.mainsHz)) map.set(row.label, row.title)
  return map
})
const title = (label: string) => titles.value.get(label)

const spot = (hz: number) => (side.value && props.curves ? cmrrAt(props.curves, side.value, hz) : null)
const spots = computed(() =>
  [
    { key: 'mains', label: `At ${props.mainsHz} Hz`, point: spot(props.mainsHz) },
    { key: '1k', label: 'At 1 kHz', point: spot(1000) },
    { key: '10k', label: 'At 10 kHz', point: spot(10000) },
  ].map((s) => ({
    ...s,
    text: splitUnit(formatCmrr(s.point)),
    bar: cmrrBarFraction(s.point?.db, scaleDb.value),
    bound: s.point?.bound === true,
  })),
)

const worst = computed(() => (side.value && props.curves ? worstCmrr(props.curves, side.value) : null))
const worstText = computed(() => splitUnit(worst.value ? formatCmrr(worst.value.point) : '—'))
const worstLine = computed(() =>
  worst.value && side.value ? worstNote(worst.value.freqHz, cmrrFall(props.curves, side.value)) : 'every point sat at the noise floor',
)
const floor = computed(() => (side.value ? cmrrFloorSummary(props.curves, side.value) : { count: 0, total: 0, note: '' }))

const shownWarning = computed(() => (side.value && invalid.value ? warningWithoutNotRecabled(props.warning, side.value) : props.warning))

// ---- the plot -------------------------------------------------------------------------------
const BOX = { left: 38, right: 500, top: 26, bottom: 148 }
const plot = computed(() => (side.value ? cmrrPlot(props.curves, side.value, BOX, scaleDb.value) : null))
const solid = computed(() => (plot.value?.points ?? []).filter((p) => !p.bound))
const bounds = computed(() => (plot.value?.points ?? []).filter((p) => p.bound))
const solidPath = computed(() => solid.value.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '))
/** The floor-limited run joins the first measured point with a dashed segment, so the trace reads as one curve. */
const boundPath = computed(() => {
  const pts = [...bounds.value, ...(solid.value.length ? [solid.value[0]] : [])]
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
})
const boundLabel = computed(() => {
  const b = bounds.value
  if (b.length === 0) return null
  return { x: b[0].x, y: Math.min(...b.map((p) => p.y)) - 6, text: `${formatCmrr({ db: Math.max(...b.map((p) => p.db)), bound: true }).replace(' dB', '')} dB · floor` }
})
const worstPoint = computed(() => (plot.value && plot.value.worst >= 0 ? plot.value.points[plot.value.worst] : null))

/** The three things to check before running again, ticked off by hand: nothing reads them back from the bench. */
const checks = ref([false, false, false])
const CHECKLIST = ['DUT hot and cold tied together', 'generator drives the tied pair against ground', 'then press Continue']

function triangle(x: number, y: number): string {
  return `M${x} ${y - 5} L${x + 5} ${y + 4} L${x - 5} ${y + 4} Z`
}
</script>

<template>
  <div class="flex flex-col p-3 gap-3 text-[12.5px]" data-cmrr-measurements>
    <p v-if="!side" class="text-xs text-neutral-500 dark:text-neutral-400">Nothing measured yet. Press Run sweep.</p>
    <template v-else-if="validity">
      <p v-if="props.storedName" class="text-xs text-neutral-500 dark:text-neutral-400">{{ props.storedName }}</p>

      <MtBanner v-if="invalid" tone="red" :title="`No common-mode rejection measured on the ${side} input`" data-cmrr-banner>
        <p class="m-0">
          CMRR is about {{ formatCmrr({ db: validity.medianDb ?? 0, bound: false }).replace(' dB', '') }} dB across the whole sweep. That is exactly what the same wiring driven twice reads — the second
          (common-mode) step probably ran with hot and cold still wired as in the first step.
        </p>
        <div class="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span class="font-semibold">Check before re-running:</span>
          <label v-for="(text, i) in CHECKLIST" :key="text" class="inline-flex cursor-pointer items-center gap-1.5">
            <input v-model="checks[i]" type="checkbox" class="h-3.5 w-3.5 rounded" style="accent-color: var(--kind-red-chip-fg)" />
            {{ text }}
          </label>
        </div>
        <template #actions>
          <button
            type="button"
            class="h-7 whitespace-nowrap rounded-[7px] border px-2.5 text-xs font-semibold text-white"
            style="background-color: var(--kind-red-chip-fg); border-color: var(--kind-red-chip-fg)"
            title="Starts the whole sweep again from the measurement settings: both steps, with the pause between them."
            @click="emit('rerun')"
          >
            Run the sweep again
          </button>
          <button
            type="button"
            class="h-7 whitespace-nowrap rounded-[7px] border px-2.5 text-xs font-semibold"
            style="background-color: var(--surface-panel); border-color: var(--kind-red-chip-fg); color: var(--kind-red-chip-fg)"
            @click="emit('wiring')"
          >
            Show the wiring
          </button>
        </template>
      </MtBanner>

      <p v-if="shownWarning" class="m-0 text-xs text-amber-700 dark:text-amber-400">{{ shownWarning }}</p>

      <div class="flex flex-wrap items-center gap-2" data-cmrr-status>
        <div v-if="bothRead" class="flex gap-1" role="group" aria-label="Input shown">
          <button
            v-for="s in ['left', 'right'] as const"
            :key="s"
            type="button"
            class="inline-flex h-[18px] items-center rounded px-1.5 text-[10.5px] font-bold"
            :class="
              side === s
                ? s === 'left'
                  ? 'bg-blue-600 text-white'
                  : 'bg-orange-600 text-white'
                : 'border border-neutral-300 text-neutral-500 hover:text-neutral-900 dark:border-neutral-600 dark:text-neutral-400 dark:hover:text-neutral-100'
            "
            :aria-pressed="side === s"
            :title="s === 'left' ? 'Show the left input' : 'Show the right input'"
            @click="picked = s"
          >
            {{ s === 'left' ? 'L' : 'R' }}
          </button>
        </div>
        <MtChannel v-else :channel="side" />
        <span
          v-if="!invalid"
          class="inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-xs font-semibold"
          style="background-color: var(--kind-green-chip-bg); color: var(--kind-green-chip-fg)"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          Valid run
        </span>
        <span class="text-neutral-500 dark:text-neutral-400">
          {{ invalid ? 'Readings are kept but greyed until the run is valid' : validity.spreadText }}
        </span>
        <span v-if="props.commonModeDriveDbv != null" class="ml-auto text-[11.5px] text-neutral-400">
          Common mode driven at {{ props.commonModeDriveDbv.toFixed(1) }} dBV on the tied pair{{ props.outputBalanced ? ' (OUT+ of a balanced output)' : '' }}
        </span>
      </div>

      <div class="flex flex-wrap items-stretch gap-3">
        <div class="grid flex-[1_1_600px] grid-cols-[repeat(auto-fit,minmax(135px,1fr))] content-start gap-3">
          <MtCard v-for="s in spots" :key="s.key" :hue="invalid ? 'slate' : 'teal'" :muted="invalid" :data-cmrr-card="s.key">
            <div class="flex flex-col gap-1.5" :title="title(s.label)">
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">{{ s.label }}</span>
              <span class="whitespace-nowrap">
                <span class="font-mono text-[26px] font-semibold leading-none">{{ s.text.value }}</span>
                <span class="ml-[0.25em] font-mono text-[13px] text-neutral-400">{{ s.text.unit }}</span>
              </span>
              <span class="block h-1.5 w-full overflow-hidden rounded-[3px]" style="background-color: var(--surface-track)">
                <span class="block h-full" :style="{ width: s.bar * 100 + '%', backgroundColor: 'var(--mt-accent)' }"></span>
              </span>
              <span class="text-[11px] text-neutral-400">{{ s.bound ? 'floor-limited: rejection is at least this' : '' }}&nbsp;</span>
            </div>
          </MtCard>

          <MtCard :hue="invalid ? 'slate' : 'red'" :muted="invalid" data-cmrr-card="worst">
            <div class="flex flex-col gap-1.5" :title="title('Worst')">
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Worst</span>
              <span class="whitespace-nowrap">
                <span class="font-mono text-[26px] font-semibold leading-none" :style="{ color: invalid ? undefined : 'var(--kind-red-chip-fg)' }">{{ worstText.value }}</span>
                <span class="ml-[0.25em] font-mono text-[13px] text-neutral-400">{{ worstText.unit }}</span>
              </span>
              <span class="block h-1.5 w-full overflow-hidden rounded-[3px]" style="background-color: var(--surface-track)">
                <span class="block h-full" :style="{ width: cmrrBarFraction(worst?.point.db, scaleDb) * 100 + '%', backgroundColor: 'var(--mt-accent)' }"></span>
              </span>
              <span class="text-[11px] text-neutral-400">{{ invalid ? `at ${worst ? formatHz(worst.freqHz) : '—'} — not meaningful while all points are ≈ 0` : worstLine }}</span>
            </div>
          </MtCard>

          <MtCard hue="slate" :muted="invalid" data-cmrr-card="floor">
            <div class="flex flex-col gap-1.5" :title="title('Bounded points')">
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Floor-limited points</span>
              <span class="whitespace-nowrap">
                <span class="font-mono text-[26px] font-semibold leading-none">{{ floor.count }}</span>
                <span v-if="floor.count > 0" class="ml-[0.4em] font-mono text-[13px] text-neutral-400">of {{ floor.total }}</span>
              </span>
              <span class="text-[11px] text-neutral-400">{{ floor.note }}</span>
            </div>
          </MtCard>
        </div>

        <div class="flex min-w-[300px] flex-[0_1_380px] flex-col rounded-[10px] border border-neutral-200 p-2 dark:border-neutral-800" data-cmrr-plot>
          <svg v-if="plot" viewBox="0 0 520 176" class="block w-full" role="img" :aria-label="`CMRR in dB against frequency, ${plot.points.length} points`">
            <text x="6" y="12" font-size="10.5" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-500">CMRR (dB) vs frequency</text>
            <g v-if="bounds.length" transform="translate(150 8)">
              <path :d="triangle(4, 4)" style="fill: var(--surface-panel); stroke: var(--kind-teal-chip-fg)" stroke-width="1.3" />
              <text x="13" y="8" font-size="10" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-500">at least (noise floor)</text>
            </g>
            <g v-if="worstPoint && !invalid" :transform="`translate(${bounds.length ? 262 : 150} 8)`">
              <circle cx="4" cy="4" r="3.5" stroke-width="1.5" style="fill: var(--surface-panel); stroke: var(--kind-red-chip-fg)" />
              <text x="12" y="8" font-size="10" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-500">worst</text>
            </g>
            <g v-for="v in plot.yTicks" :key="'y' + v">
              <path :d="`M${BOX.left} ${cmrrPlotY(plot, BOX, v).toFixed(1)} H${BOX.right}`" class="stroke-neutral-200 dark:stroke-neutral-700" />
              <text :x="BOX.left - 6" :y="cmrrPlotY(plot, BOX, v) + 3.5" text-anchor="end" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ v }}</text>
            </g>
            <g v-for="t in plot.xTicks" :key="'x' + t">
              <text :x="cmrrPlotX(plot, BOX, t)" y="166" text-anchor="middle" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ formatXTick(t) }}</text>
            </g>
            <template v-if="invalid">
              <rect :x="BOX.left" :y="cmrrPlotY(plot, BOX, 6)" :width="BOX.right - BOX.left" :height="BOX.bottom - cmrrPlotY(plot, BOX, 6)" style="fill: var(--kind-red-chip-bg)" />
              <text :x="(BOX.left + BOX.right) / 2" :y="cmrrPlotY(plot, BOX, 6) - 6" text-anchor="middle" font-size="10.5" font-weight="600" font-family="IBM Plex Sans, sans-serif" style="fill: var(--kind-red-chip-fg)">≈ 0 dB everywhere — no rejection measured</text>
            </template>
            <path v-if="boundPath && bounds.length" :d="boundPath" fill="none" stroke-dasharray="3 3" style="stroke: var(--kind-teal-chip-fg)" stroke-width="1.5" />
            <path v-if="solidPath" :d="solidPath" fill="none" stroke-width="2" stroke-linejoin="round" :style="{ stroke: invalid ? 'var(--kind-red-chip-fg)' : 'var(--kind-teal-chip-fg)' }" />
            <circle v-for="(p, i) in solid" :key="'p' + i" :cx="p.x" :cy="p.y" r="2.5" :style="{ fill: invalid ? 'var(--kind-red-chip-fg)' : 'var(--kind-teal-chip-fg)' }" />
            <path v-for="(p, i) in bounds" :key="'b' + i" :d="triangle(p.x, p.y)" style="fill: var(--surface-panel); stroke: var(--kind-teal-chip-fg)" stroke-width="1.5" />
            <text v-if="boundLabel" :x="boundLabel.x" :y="boundLabel.y" font-size="9.5" font-weight="600" font-family="IBM Plex Mono, monospace" style="fill: var(--kind-teal-chip-fg)">{{ boundLabel.text }}</text>
            <circle v-if="worstPoint && !invalid" :cx="worstPoint.x" :cy="worstPoint.y" r="5" stroke-width="2" style="fill: var(--surface-panel); stroke: var(--kind-red-chip-fg)" />
          </svg>
        </div>
      </div>
    </template>
  </div>
</template>
