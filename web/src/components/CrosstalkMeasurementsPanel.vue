<script setup lang="ts">
import { computed } from 'vue'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import type { CrosstalkFloorPointsJson } from '../api/client'
import { crosstalkBanner, directionBlocks, formatXTick, labelledPoints, plotXOf, pointLabel, yOfDb } from '../crosstalk/summary'
import MtBanner from './MtBanner.vue'
import MtCard from './MtCard.vue'
import MtChannel from './MtChannel.vue'

/**
 * The crosstalk Measurements tab (design of 2026-12-16): the conclusion first -- no crosstalk above
 * the analyzer's floor, or the worst figure where there is some, with the generator level beside it
 * -- then a card per direction measured: L → R and R → L with their chips, the headline figure large,
 * the listed points, and a small plot of the whole curve. A floor-limited point is drawn as a
 * downward triangle (the true value is lower) and printed with ≤. Read through crosstalk/readings.ts,
 * which the report reads too, so paper and screen quote the same numbers.
 */
const props = defineProps<{
  traces: ResponseTrace[]
  /** The generator level the run used (the last pass's, while running), in dBV. */
  generatorAmpDbv: number
  /** The points each direction read at its victim's floor: printed as an upper bound, and never the worst. */
  floored: readonly CrosstalkFloorPointsJson[]
  /** The sweep is still running: its points are arriving, so the coverage note waits. */
  running?: boolean
}>()

const BOX = { left: 34, right: 304, top: 8, bottom: 112 }
const blocks = computed(() => directionBlocks(props.traces, props.floored, BOX, props.running ?? false))
const labelled = computed(() => blocks.value.map((b) => labelledPoints(b.plot.points)))
const banner = computed(() => crosstalkBanner(blocks.value, props.generatorAmpDbv))

/** More points than this and a label and a stem each would be one smear, so the plot draws a line instead. */
const SPARSE_POINTS = 12
const ink = (from: 'left' | 'right') => (from === 'left' ? 'var(--kind-blue-chip-fg)' : 'var(--kind-orange-chip-fg)')

function triangle(x: number, y: number, r = 5): string {
  return `M${x - r} ${y - r} L${x + r} ${y - r} L${x} ${y + r * 0.8} Z`
}
</script>

<template>
  <div class="flex flex-col p-3 gap-3 text-[12.5px]" data-crosstalk-measurements>
    <p v-if="blocks.length === 0" class="text-xs text-neutral-400 dark:text-neutral-600">No crosstalk measured yet.</p>
    <template v-else>
      <MtBanner v-if="banner" :tone="banner.tone" :title="banner.title" data-crosstalk-banner>
        <p class="m-0">{{ banner.text }}</p>
        <template #actions>
          <span class="whitespace-nowrap text-xs text-neutral-500 dark:text-neutral-400" title="The aggressor's drive. In the output-referred modes each direction solves its own; this is the most recent.">
            Generator <b class="ml-1 font-mono text-[15px] text-neutral-900 dark:text-neutral-50">{{ banner.generator.replace(' dBV', '') }}</b>
            <span class="ml-[0.25em] font-mono text-[11px] text-neutral-400">dBV</span>
          </span>
        </template>
      </MtBanner>

      <div class="grid grid-cols-[repeat(auto-fit,minmax(480px,1fr))] items-start gap-3">
        <MtCard v-for="(b, bi) in blocks" :key="b.kind" :hue="b.from === 'left' ? 'blue' : 'orange'" :data-crosstalk-block="b.kind">
          <template #header>
            <MtChannel :channel="b.from" />
            <span class="text-neutral-400" aria-hidden="true">→</span>
            <MtChannel :channel="b.to" />
            <span class="text-neutral-600 dark:text-neutral-300">{{ b.caption }}</span>
          </template>

          <div class="flex flex-wrap items-start gap-4">
            <div class="flex min-w-[220px] flex-[1_1_220px] flex-col gap-1.5">
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400" title="The highest (least negative) point on the curve. A point read within 10 dB of the victim input's own floor is an upper bound: the crosstalk is no more than this, and may be far less.">{{ b.headline.label }}</span>
              <span class="whitespace-nowrap">
                <span v-if="b.headline.bound" class="mr-0.5 font-mono text-[22px] font-semibold" style="color: var(--kind-amber-chip-fg)">{{ b.headline.bound }}</span>
                <span class="font-mono text-[34px] font-semibold leading-none">{{ b.headline.value }}</span>
                <span class="ml-[0.25em] font-mono text-sm text-neutral-400">{{ b.headline.unit }}</span>
              </span>
              <span class="text-[11.5px] text-neutral-400">{{ b.headline.detail }}</span>
              <div class="mt-1 flex flex-col">
                <div
                  v-for="row in b.rows"
                  :key="row.freqText"
                  class="flex items-baseline justify-between gap-3 border-t border-neutral-100 py-1.5 dark:border-neutral-800"
                >
                  <span class="text-neutral-500 dark:text-neutral-400">{{ row.freqText }}</span>
                  <span class="whitespace-nowrap font-mono">
                    <span v-if="row.bound" class="mr-0.5 text-[13px] font-semibold" style="color: var(--kind-amber-chip-fg)" title="At or below this: the victim's floor set it">{{ row.bound }}</span>
                    <span class="text-[15px] font-semibold">{{ row.value }}</span>
                    <span class="ml-[0.25em] text-[11px] text-neutral-400">{{ row.unit }}</span>
                  </span>
                </div>
              </div>
              <p
                v-if="b.note"
                class="m-0 rounded-lg px-2.5 py-2 text-[12px] leading-snug"
                style="background-color: var(--kind-amber-chip-bg); color: var(--kind-amber-chip-fg)"
                data-crosstalk-note
              >
                {{ b.note }}
              </p>
            </div>

            <svg viewBox="0 0 320 136" class="block h-auto w-full max-w-[440px] flex-[1.3_1_260px]" role="img" :aria-label="`${b.caption}: ${b.plot.points.length} points`">
              <rect v-if="b.plot.unreached" :x="BOX.left" :y="b.plot.unreached.y0" :width="BOX.right - BOX.left" :height="b.plot.unreached.y1 - b.plot.unreached.y0" style="fill: var(--kind-slate-chip-bg)" fill-opacity="0.7" />
              <text v-if="b.plot.unreached" :x="BOX.right - 4" :y="b.plot.unreached.y0 + 11" text-anchor="end" font-size="9.5" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-400">no point reached this</text>
              <g v-for="v in b.plot.yTicks" :key="'y' + v">
                <path :d="`M${BOX.left} ${yOfDb(b.plot, BOX, v).toFixed(1)} H${BOX.right}`" class="stroke-neutral-200 dark:stroke-neutral-700" />
                <text :x="BOX.left - 6" :y="yOfDb(b.plot, BOX, v) + 3.5" text-anchor="end" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ String(v).replace('-', '\u2212') }}</text>
              </g>
              <text v-for="t in b.plot.xTicks" :key="'x' + t" :x="plotXOf(t, BOX)" :y="BOX.bottom + 16" text-anchor="middle" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ formatXTick(t) }}</text>
              <template v-if="b.plot.points.length <= SPARSE_POINTS">
                <g v-for="(p, i) in b.plot.points" :key="i">
                  <path :d="`M${p.x.toFixed(1)} ${(p.y - 5).toFixed(1)} V${BOX.top}`" stroke-dasharray="2 2" fill="none" :style="{ stroke: ink(b.from) }" />
                  <path v-if="p.floor" :d="triangle(p.x, p.y)" :style="{ fill: ink(b.from) }" />
                  <circle v-else :cx="p.x" :cy="p.y" r="4" :style="{ fill: ink(b.from) }" />
                  <text v-if="labelled[bi].has(i)" :x="p.x" :y="p.y + 17" text-anchor="middle" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" :class="p.isWorst ? 'text-neutral-900 dark:text-neutral-50' : 'text-neutral-500'">{{ pointLabel(p.hz) }}</text>
                </g>
              </template>
              <template v-else>
                <!-- A dense run: one line through the points, the triangle only where a point is the floor, and the worst point named. -->
                <path :d="b.plot.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')" fill="none" stroke-width="1.5" stroke-linejoin="round" :style="{ stroke: ink(b.from) }" />
                <template v-for="(p, i) in b.plot.points" :key="i">
                  <path v-if="p.floor" :d="triangle(p.x, p.y, 2.5)" :style="{ fill: ink(b.from) }" />
                  <circle v-else :cx="p.x" :cy="p.y" r="2" :style="{ fill: ink(b.from) }" />
                </template>
                <g v-for="p in b.plot.points.filter((q) => q.isWorst)" :key="'w' + p.hz">
                  <circle :cx="p.x" :cy="p.y" r="5" fill="none" stroke-width="1.5" :style="{ stroke: ink(b.from) }" />
                  <text :x="Math.max(BOX.left + 12, Math.min(p.x, BOX.right - 18))" :y="p.y - 9" text-anchor="middle" font-size="9.5" font-weight="600" font-family="IBM Plex Mono, monospace" fill="currentColor">{{ pointLabel(p.hz) }}</text>
                </g>
              </template>
            </svg>
          </div>
        </MtCard>
      </div>
    </template>
  </div>
</template>
