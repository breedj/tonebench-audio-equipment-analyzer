<script setup lang="ts">
import { computed, ref } from 'vue'
import type { MonitorPoint, MonitorStatus } from '../api/client'
import { formatElapsed } from '../composables/useMonitor'
import type { MonitorMetric } from '../monitor/readings'
import { channelSettled, monitorTabGroups, type TabFigure } from '../monitor/summary'
import MtChannel from './MtChannel.vue'

/**
 * The monitor's Measurements tab (design of 2026-12-16): the answer first -- per input, how many
 * figures have settled and which are still moving -- then one table, a group per figure with an L
 * and an R row, each reading its current value, a sparkline of the run, its start, drift and rate
 * (arrows, amber while the figure is still settling) and a settled / settling chip with the
 * tolerance beside it. monitor/readings.ts does every figure; monitor/summary.ts writes the tab's.
 */
const props = defineProps<{
  status: MonitorStatus | null
  /** The readings the table is read off: the live run's, else the first stored run drawn. */
  points: readonly MonitorPoint[]
  /** The stored result those readings are, when they are not the live run's. */
  storedName: string | null
  tolerances: Partial<Record<MonitorMetric, number>>
}>()

const emit = defineEmits<{
  /** Open the Figures and tolerances item of the rail. */
  (e: 'tolerances'): void
}>()

const show = ref<'both' | 'left' | 'right'>('both')
const SHOW_OPTIONS = [
  { id: 'both', label: 'Both' },
  { id: 'left', label: 'L' },
  { id: 'right', label: 'R' },
] as const

const allGroups = computed(() => monitorTabGroups(props.points, props.tolerances))
const groups = computed(() => monitorTabGroups(props.points, props.tolerances, show.value))
const summary = computed(() => channelSettled(allGroups.value))
const bothRead = computed(() => summary.value.length > 1)
const elapsed = computed(() => (props.points.length > 0 ? props.points[props.points.length - 1].elapsedS : 0))
const suspect = computed(() => props.points.filter((p) => p.suspect).length)

const COLORS = { left: 'var(--kind-blue-chip-fg)', right: 'var(--kind-orange-chip-fg)' } as const

const arrow = (f: TabFigure | null) => (f?.direction === 'up' ? '↑' : f?.direction === 'down' ? '↓' : '')
</script>

<template>
  <div class="flex flex-col p-3 gap-2.5 text-[12.5px]" data-monitor-measurements>
    <p v-if="props.points.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">Nothing monitored yet. Press Run.</p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-2" data-monitor-summary>
        <p v-if="props.storedName" class="m-0 w-full text-xs text-neutral-500 dark:text-neutral-400">{{ props.storedName }}</p>
        <span
          v-for="s in summary"
          :key="s.channel"
          class="inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12.5px]"
          :style="{
            backgroundColor: s.moving.length ? 'var(--kind-amber-chip-bg)' : 'var(--kind-green-chip-bg)',
            color: s.moving.length ? 'var(--kind-amber-chip-fg)' : 'var(--kind-green-chip-fg)',
            borderColor: `color-mix(in srgb, ${s.moving.length ? 'var(--kind-amber-chip-fg)' : 'var(--kind-green-chip-fg)'} 30%, transparent)`,
          }"
          :data-monitor-settled="s.channel"
        >
          <MtChannel :channel="s.channel" />
          <span class="font-mono"><b class="text-sm">{{ s.settled }}</b> / <b class="text-sm">{{ s.total }}</b></span>
          <span>settled<template v-if="s.moving.length"> · still moving: {{ s.moving.join(', ') }}</template></span>
        </span>

        <span class="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
          <span>Readings <b class="font-mono text-neutral-900 dark:text-neutral-100">{{ props.points.length }}</b></span>
          <span>over <b class="font-mono text-neutral-900 dark:text-neutral-100">{{ formatElapsed(elapsed) }}</b></span>
          <template v-if="!props.storedName && props.status">
            <span>Range steps <b class="font-mono text-neutral-900 dark:text-neutral-100">{{ props.status.rangeSteps }}</b></span>
            <span>Retaken <b class="font-mono text-neutral-900 dark:text-neutral-100">{{ props.status.discardedReadings }}</b></span>
          </template>
          <span v-if="suspect > 0" class="text-amber-700 dark:text-amber-400">{{ suspect }} suspect</span>
          <span v-if="bothRead" class="inline-flex overflow-hidden rounded-md border border-neutral-200 dark:border-neutral-700" style="background-color: var(--surface-control)" role="group" aria-label="Inputs shown">
            <button
              v-for="o in SHOW_OPTIONS"
              :key="o.id"
              type="button"
              class="h-6 px-2.5 text-xs font-medium"
              :class="show === o.id ? 'font-semibold text-neutral-900 dark:text-neutral-50' : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'"
              :style="show === o.id ? { backgroundColor: 'var(--surface-panel)', boxShadow: '0 0 0 1px var(--surface-track) inset' } : undefined"
              :aria-pressed="show === o.id"
              @click="show = o.id"
            >
              {{ o.label }}
            </button>
          </span>
          <button
            type="button"
            class="h-6 rounded-md border border-neutral-300 px-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800"
            title="How close to its final value a figure must stay to count as settled: set per figure under Figures and tolerances."
            @click="emit('tolerances')"
          >
            Tolerances…
          </button>
        </span>
      </div>

      <div class="overflow-x-auto rounded-[10px] border border-neutral-200 dark:border-neutral-800" data-monitor-table>
        <table class="w-full min-w-[860px] border-collapse tabular-nums">
          <thead>
            <tr class="text-left text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400" style="background-color: var(--surface-control)">
              <th class="px-3 py-1.5 font-medium">Figure</th>
              <th class="w-8 py-1.5 font-medium"><span class="sr-only">Input</span></th>
              <th class="px-3 py-1.5 text-right font-medium">Now</th>
              <th class="px-3 py-1.5 font-medium" title="The run's readings of this figure, the scale never finer than its tolerance.">{{ props.points.length }} readings</th>
              <th class="px-3 py-1.5 text-right font-medium">Start</th>
              <th class="px-3 py-1.5 text-right font-medium">Drift</th>
              <th class="px-3 py-1.5 text-right font-medium" title="The least-squares slope over the last five minutes of the run.">Rate</th>
              <th class="px-3 py-1.5 text-right font-medium">Min … max</th>
              <th class="px-3 py-1.5 font-medium" title="From the first reading to the first one after which every reading stays within the tolerance of the newest.">Settled</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="g in groups" :key="g.metric">
              <tr
                v-for="(row, i) in g.rows"
                :key="`${g.metric}-${row.channel}`"
                :class="[i === 0 ? 'border-t border-neutral-200 dark:border-neutral-700' : 'border-t border-dashed border-neutral-100 dark:border-neutral-800']"
                :style="!row.settled ? { backgroundColor: 'color-mix(in srgb, var(--kind-amber-chip-bg) 45%, transparent)' } : undefined"
                :title="g.title"
                :data-monitor-row="`${g.metric}-${row.channel}`"
              >
                <td class="px-3 py-1.5 font-semibold text-neutral-900 dark:text-neutral-50">{{ i === 0 ? g.label : '' }}</td>
                <td class="py-1.5"><MtChannel :channel="row.channel" /></td>
                <td class="px-3 py-1.5 text-right font-mono">
                  <span class="font-semibold text-neutral-900 dark:text-neutral-50">{{ row.now?.text ?? '—' }}</span>
                  <span v-if="row.now" class="ml-[0.25em] text-[11px] text-neutral-400">{{ row.now.unit }}</span>
                </td>
                <td class="px-3 py-1.5">
                  <svg viewBox="0 0 84 28" width="84" height="28" class="block" role="img" :aria-label="`${g.label} ${row.channel}, ${props.points.length} readings`">
                    <path :d="row.spark.path" fill="none" stroke-width="1.5" stroke-linejoin="round" :style="{ stroke: COLORS[row.channel] }" />
                    <circle v-for="(d, k) in row.spark.dots" :key="k" :cx="d.x" :cy="d.y" r="1.6" :style="{ fill: COLORS[row.channel] }" />
                    <circle v-if="row.spark.last" :cx="row.spark.last.x" :cy="row.spark.last.y" r="2.8" :style="{ fill: COLORS[row.channel] }" />
                  </svg>
                </td>
                <td class="px-3 py-1.5 text-right font-mono text-neutral-500 dark:text-neutral-400">{{ row.start?.text ?? '—' }}</td>
                <td class="px-3 py-1.5 text-right font-mono" :style="{ color: row.drift?.direction !== 'none' && !row.settled ? 'var(--kind-amber-chip-fg)' : undefined }">
                  <span v-if="row.drift?.direction === 'none'" class="text-neutral-400">0</span>
                  <template v-else-if="row.drift"><span class="mr-0.5">{{ arrow(row.drift) }}</span><b class="font-semibold">{{ row.drift.text }}</b></template>
                  <template v-else>—</template>
                  <span v-if="row.drift" class="ml-[0.25em] text-[11px] text-neutral-400">{{ row.drift.unit }}</span>
                </td>
                <td class="px-3 py-1.5 text-right font-mono" :style="{ color: row.rate?.direction !== 'none' && !row.settled ? 'var(--kind-amber-chip-fg)' : undefined }">
                  <span v-if="row.rate?.direction === 'none'" class="text-neutral-400">0</span>
                  <template v-else-if="row.rate"><span class="mr-0.5">{{ arrow(row.rate) }}</span><b class="font-semibold">{{ row.rate.text }}</b></template>
                  <template v-else>—</template>
                  <span v-if="row.rate" class="ml-[0.25em] text-[11px] text-neutral-400">{{ row.rate.unit }}/min</span>
                </td>
                <td class="px-3 py-1.5 text-right font-mono text-neutral-500 dark:text-neutral-400">{{ row.range ?? '–' }}</td>
                <td class="px-3 py-1.5">
                  <span class="inline-flex items-center gap-2 whitespace-nowrap">
                    <span
                      class="inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-semibold"
                      :style="{
                        backgroundColor: row.settled ? 'var(--kind-green-chip-bg)' : 'var(--kind-amber-chip-bg)',
                        color: row.settled ? 'var(--kind-green-chip-fg)' : 'var(--kind-amber-chip-fg)',
                      }"
                    >
                      <svg v-if="row.settled" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 7v5h4" /></svg>
                      {{ row.settleText }}
                    </span>
                    <span class="font-mono text-[11px] text-neutral-400">{{ row.tolerance?.text }} {{ row.tolerance?.unit }}</span>
                  </span>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
