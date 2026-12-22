<script setup lang="ts">
/**
 * The FFT screen's Goniometer tab (2026-12-22): how loud the two inputs are in each direction
 * between left, mono, right and out of phase, with the correlation and the levels behind it.
 *
 * <p>The analyzer works out the directions on the sample stream (Tonebench.Dsp.Goniometer) and
 * sends them about 25 times a second; this tab gives them their fall and keeps the highest
 * (goniometer/picture.ts). Like the Meters tab it shows what the inputs are doing now, so a stopped
 * analyzer leaves only the highest outline standing.</p>
 */
import { computed, ref, watch } from 'vue'
import type { GoniometerFrame } from '../streaming/protocol'
import { CHANNEL_INK } from '../filters/chain'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { formatDb } from '../levelMeters/scales'
import {
  follow,
  formatBalance,
  formatCorrelation,
  highestOf,
  NOW_FALL_DB_PER_S,
  outerRingDbv,
  outlinePath,
  pointAt,
  RECENT_FALL_DB_PER_S,
  ringLevels,
} from '../goniometer/picture'
import { RANGES_DB, validTop, type GoniometerRangeDb, type GoniometerSettings } from '../goniometer/settings'
import SegmentedToggle from './SegmentedToggle.vue'

const settings = defineModel<GoniometerSettings>('settings', { required: true })

const props = defineProps<{
  frame: GoniometerFrame | null
  running: boolean
  /** The open measurement, whose change clears the highest readings. */
  subject: number | null
}>()

const now = ref<number[] | null>(null)
const recent = ref<number[] | null>(null)
const highest = ref<number[] | null>(null)
const lowestCorrelation = ref<number | null>(null)

function rest() {
  now.value = null
  recent.value = null
}
function reset() {
  highest.value = null
  lowestCorrelation.value = null
}

watch(
  () => props.frame,
  (frame) => {
    if (!frame || !props.running) return
    now.value = follow(now.value, frame.directionsDbv, frame.intervalS, NOW_FALL_DB_PER_S)
    recent.value = follow(recent.value, frame.directionsDbv, frame.intervalS, RECENT_FALL_DB_PER_S)
    highest.value = highestOf(highest.value, frame.directionsDbv)
    if (frame.correlation !== null) lowestCorrelation.value = Math.min(lowestCorrelation.value ?? 1, frame.correlation)
  },
)
watch(
  () => props.running,
  (running) => {
    rest()
    if (running) reset()
  },
)
watch(
  () => props.subject,
  () => {
    rest()
    reset()
  },
)

/** The outer ring's radius in the drawing's own units; the margin round it holds the four letters. */
const SIZE = 100
const VIEW = 114

const top = computed(() => outerRingDbv(settings.value, highest.value))
const rings = computed(() =>
  ringLevels(top.value, settings.value.rangeDb).map((level, k) => {
    const radius = SIZE * (1 - k / 4)
    // On the diagonal between right and side, clear of the axes and of where most sound is.
    return { level, radius, at: pointAt(135, radius) }
  }),
)
const path = (levels: readonly number[] | null) => outlinePath(levels, top.value, settings.value.rangeDb, SIZE)
const nowPath = computed(() => path(now.value))
const recentPath = computed(() => path(recent.value))
const highestPath = computed(() => (settings.value.showHighest ? path(highest.value) : ''))

const frameNow = computed(() => (props.running ? props.frame : null))
const correlation = computed(() => frameNow.value?.correlation ?? null)
const correlationText = computed(() => (correlation.value === null ? '—' : formatCorrelation(correlation.value)))
const lowestText = computed(() => (lowestCorrelation.value === null ? '—' : formatCorrelation(lowestCorrelation.value)))

/** The bar from the middle to the reading, in percent of the track. */
const bar = computed(() => {
  const value = correlation.value ?? 0
  return { left: `${50 + 50 * Math.min(0, value)}%`, width: `${50 * Math.abs(value)}%` }
})

const level = (dbv: number | undefined) => (dbv === undefined ? '—' : formatDb(dbv))
const rows = computed(() => {
  const frame = frameNow.value
  return [
    { name: 'Left', ink: CHANNEL_INK.left, value: level(frame?.leftDbv), title: 'RMS level of the left input, averaged over 0.3 s.' },
    { name: 'Right', ink: CHANNEL_INK.right, value: level(frame?.rightDbv), title: 'RMS level of the right input, averaged over 0.3 s.' },
    { name: 'Mid', ink: undefined, value: level(frame?.midDbv), title: 'RMS level of (L + R) / 2: what is left when the two are added to mono.' },
    { name: 'Side', ink: undefined, value: level(frame?.sideDbv), title: 'RMS level of (L − R) / 2: what mono loses.' },
  ]
})
const balance = computed(() => (frameNow.value ? formatBalance(frameNow.value.leftDbv, frameNow.value.rightDbv) : '—'))

const described = computed(() =>
  frameNow.value
    ? `Goniometer. Correlation ${correlationText.value}, balance ${balance.value}.`
    : 'Goniometer, at rest.',
)

const RANGE_OPTIONS = RANGES_DB.map((value) => ({ value, label: String(value), title: `${value} dB from the centre to the outer ring.` }))
const rangeDb = computed<GoniometerRangeDb>({ get: () => settings.value.rangeDb, set: (rangeDb) => (settings.value = { ...settings.value, rangeDb }) })
const showHighest = computed({ get: () => settings.value.showHighest, set: (showHighest) => (settings.value = { ...settings.value, showHighest }) })

// Drafts while typing, this tab re-rendering on every frame.
const drafts = useNumberDrafts()
function commitTop(event: Event) {
  drafts.end('top')
  const input = event.target as HTMLInputElement
  const text = input.value.trim()
  const next = text === '' ? null : Number(text)
  if (next === null || validTop(next)) settings.value = { ...settings.value, topDbv: next }
  else input.value = settings.value.topDbv === null ? '' : String(settings.value.topDbv)
}
</script>

<template>
  <div class="@container flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
      <div class="flex items-center gap-1.5">
        Range
        <SegmentedToggle v-model="rangeDb" :options="RANGE_OPTIONS" group-label="Range" class="w-[168px]" />
        dB
      </div>
      <label class="flex items-center gap-1.5" title="The level at the outer ring. Left empty, it follows the highest reading.">
        Outer ring
        <input
          type="text"
          inputmode="decimal"
          class="tb-input tb-input-sm w-16!"
          placeholder="Auto"
          :value="drafts.show('top', settings.topDbv ?? '')"
          @input="drafts.type('top', $event)"
          @change="commitTop"
        />
        dBV
      </label>
      <label class="tb-check-row" title="The outline of the highest level seen in each direction since Run.">
        <input v-model="showHighest" type="checkbox" class="tb-check" /> Show highest
      </label>
      <button type="button" class="btn-secondary ml-auto h-7 py-0" title="Forget the highest outline and the lowest correlation." @click="reset">Reset highest</button>
    </div>
    <p v-if="!running" class="text-[12px] text-neutral-500 dark:text-neutral-400">Press Run: the goniometer reads both inputs while the analyzer is running.</p>

    <div class="grid items-start gap-4 @min-[640px]:grid-cols-[minmax(0,460px)_minmax(240px,340px)] @min-[640px]:justify-center">
      <svg
        :viewBox="`${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}`"
        class="mx-auto block aspect-square w-full max-w-[460px] text-neutral-900 dark:text-neutral-100"
        role="img"
        :aria-label="described"
      >
        <g fill="none" class="stroke-neutral-300 dark:stroke-neutral-700" stroke-width="0.6">
          <circle v-for="(ring, k) in rings" :key="k" :r="ring.radius" />
          <path :d="`M${-SIZE} 0H${SIZE}M0 ${-SIZE}V${SIZE}`" stroke-width="0.4" />
        </g>
        <!-- Which half is which: samples of one sign above the line, of opposite signs below it. -->
        <g fill="currentColor" opacity="0.09" aria-hidden="true">
          <path d="M-3 -65h6v13h13v6h-13v13h-6v-13h-13v-6h13z" />
          <path d="M-16 46h32v6h-32z" />
        </g>

        <path :d="recentPath" fill="#0d9488" fill-opacity="0.35" stroke="#0d9488" stroke-width="0.8" stroke-linejoin="round" />
        <path :d="highestPath" fill="none" stroke="currentColor" stroke-opacity="0.5" stroke-width="0.6" stroke-linejoin="round" />
        <path :d="nowPath" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round" />

        <g font-size="5.2" class="fill-neutral-500 stroke-[var(--surface-panel)] dark:fill-neutral-400" stroke-width="1.6" paint-order="stroke" text-anchor="middle">
          <text v-for="(ring, k) in rings" :key="k" :x="ring.at.x" :y="ring.at.y + 1.8">{{ ring.level }}{{ k === 0 ? ' dBV' : '' }}</text>
        </g>
        <g font-size="8" font-weight="700" text-anchor="middle" fill="currentColor">
          <text x="0" :y="-SIZE - 4"><title>Mono: the same on both inputs</title>M</text>
          <text x="0" :y="SIZE + 10"><title>Side: one input is the other inverted</title>S</text>
          <text :x="-SIZE - 7" y="2.8" :fill="CHANNEL_INK.left"><title>The left input alone</title>L</text>
          <text :x="SIZE + 7" y="2.8" :fill="CHANNEL_INK.right"><title>The right input alone</title>R</text>
        </g>
      </svg>

      <div class="flex flex-col gap-3">
        <section class="flex flex-col gap-2 rounded-lg border border-neutral-200 bg-[var(--surface-panel)] p-3 dark:border-neutral-800" aria-label="Correlation">
          <header class="flex items-baseline gap-2" title="+1: the inputs are the same but for level. 0: they have nothing in common. −1: one is the other inverted. Averaged over 0.3 s.">
            <h3 class="text-[13px] font-semibold">Correlation</h3>
            <span class="ml-auto text-[17px] font-semibold tabular-nums">{{ correlationText }}</span>
          </header>
          <div class="relative h-3 overflow-hidden rounded bg-[var(--surface-track)]" aria-hidden="true">
            <div class="absolute inset-y-0" :class="(correlation ?? 0) < 0 ? 'bg-red-600' : 'bg-teal-600'" :style="bar" />
            <div class="absolute inset-y-0 left-1/2 w-px bg-neutral-500" />
            <div v-if="lowestCorrelation !== null" class="absolute inset-y-0 -ml-px w-0.5 bg-neutral-900 dark:bg-neutral-100" :style="{ left: `min(calc(100% - 1px), ${50 + 50 * lowestCorrelation}%)` }" />
          </div>
          <div class="flex justify-between text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400"><span>−1</span><span>0</span><span>+1</span></div>
          <p class="text-[11.5px] tabular-nums text-neutral-500 dark:text-neutral-400" title="The lowest correlation since Run or Reset highest.">lowest {{ lowestText }}</p>
        </section>

        <section class="rounded-lg border border-neutral-200 bg-[var(--surface-panel)] p-3 dark:border-neutral-800" aria-label="Levels">
          <dl class="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-1.5 gap-y-1">
            <template v-for="row in rows" :key="row.name">
              <dt class="text-[12.5px] font-semibold" :style="row.ink ? { color: row.ink } : undefined" :title="row.title">{{ row.name }}</dt>
              <dd class="text-right text-[15px] font-semibold tabular-nums">{{ row.value }}</dd>
              <dd class="text-[11px] text-neutral-500 dark:text-neutral-400">dBV</dd>
            </template>
            <dt class="text-[12.5px] font-semibold" title="Which input is louder, and by how much.">Balance</dt>
            <dd class="col-span-2 text-right text-[13px] font-semibold tabular-nums">{{ balance }}</dd>
          </dl>
        </section>
      </div>
    </div>
  </div>
</template>
