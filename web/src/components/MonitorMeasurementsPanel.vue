<script setup lang="ts">
import { computed } from 'vue'
import type { MonitorPoint, MonitorStatus } from '../api/client'
import { formatElapsed } from '../composables/useMonitor'
import { formatFigure, formatSettle, monitorMetric, monitorReadingRows, type MonitorMetric } from '../monitor/readings'

/**
 * The monitor's Measurements tab: every figure of every input read, with its start, end, drift,
 * drift rate, extremes and settle time -- monitor/readings.ts, the chips' and the report's own
 * arithmetic -- and the run's own counts above it.
 */
const props = defineProps<{
  status: MonitorStatus | null
  /** The readings the table is read off: the live run's, else the first stored run drawn. */
  points: readonly MonitorPoint[]
  /** The stored result those readings are, when they are not the live run's. */
  storedName: string | null
  tolerances: Partial<Record<MonitorMetric, number>>
}>()

const rows = computed(() => monitorReadingRows(props.points, props.tolerances))
const elapsed = computed(() => (props.points.length > 0 ? props.points[props.points.length - 1].elapsedS : 0))
const suspect = computed(() => props.points.filter((p) => p.suspect).length)
</script>

<template>
  <div class="flex flex-col gap-2 text-[12.5px]" data-monitor-measurements>
    <p v-if="props.points.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">Nothing monitored yet. Press Run.</p>
    <template v-else>
      <p class="text-xs text-neutral-500 dark:text-neutral-400">
        <span v-if="props.storedName">{{ props.storedName }} · </span>
        {{ props.points.length }} readings over {{ formatElapsed(elapsed) }}
        <span v-if="!props.storedName && props.status">
          · {{ props.status.rangeSteps }} range step{{ props.status.rangeSteps === 1 ? '' : 's' }}
          · {{ props.status.discardedReadings }} retaken
        </span>
        <span v-if="suspect > 0" class="text-amber-700 dark:text-amber-400"> · {{ suspect }} suspect</span>
      </p>
      <table class="w-full border-collapse tabular-nums">
        <thead>
          <tr class="text-left text-[11px] uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            <th class="py-1 pr-2 font-semibold">Figure</th>
            <th class="py-1 pr-2 font-semibold">In</th>
            <th class="py-1 pr-2 font-semibold">Start</th>
            <th class="py-1 pr-2 font-semibold">End</th>
            <th class="py-1 pr-2 font-semibold">Drift</th>
            <th class="py-1 pr-2 font-semibold" title="The least-squares slope over the last five minutes of the run.">Per min, last 5 min</th>
            <th class="py-1 pr-2 font-semibold">Min</th>
            <th class="py-1 pr-2 font-semibold">Max</th>
            <th class="py-1 pr-2 font-semibold" title="From the first reading to the first one after which every reading stays within the tolerance of the newest.">Settled</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="`${row.metric}-${row.channel}`"
            class="border-t border-neutral-100 dark:border-neutral-800"
            :title="monitorMetric(row.metric).title"
          >
            <td class="py-1 pr-2 text-neutral-700 dark:text-neutral-200">{{ monitorMetric(row.metric).label }}</td>
            <td class="py-1 pr-2" :class="row.channel === 'left' ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'">
              {{ row.channel === 'left' ? 'L' : 'R' }}
            </td>
            <td class="py-1 pr-2">{{ formatFigure(row.readings.start, row.metric) }}</td>
            <td class="py-1 pr-2">{{ formatFigure(row.readings.end, row.metric) }}</td>
            <td class="py-1 pr-2">{{ formatFigure(row.readings.drift, row.metric, true) }}</td>
            <td class="py-1 pr-2">{{ formatFigure(row.readings.driftPerMin, row.metric, true) }}</td>
            <td class="py-1 pr-2">{{ formatFigure(row.readings.min, row.metric) }}</td>
            <td class="py-1 pr-2">{{ formatFigure(row.readings.max, row.metric) }}</td>
            <td class="py-1 pr-2" :class="row.readings.settleS === null ? 'text-amber-700 dark:text-amber-400' : ''">
              {{ formatSettle(row.readings.settleS) }}
              <span class="text-[11px] text-neutral-400">±{{ row.tolerance }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>
</template>
