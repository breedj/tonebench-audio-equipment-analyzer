<script setup lang="ts">
import { computed } from 'vue'
import type { WowFlutterChannel } from '../api/client'
import type { WowFlutterRpm } from '../wowFlutter/display'
import { peakRows, wowFlutterRows } from '../wowFlutter/readings'

/**
 * The wow and flutter Measurements tab: every reading of both inputs, in the words the chips and
 * the report use -- wowFlutter/readings.ts -- and the spectrum's largest lines, named against the
 * turntable's rotation where the display gives one.
 */
const props = defineProps<{
  /** The inputs the table is read off: the live run's, else the first stored run drawn. */
  left: WowFlutterChannel | null
  right: WowFlutterChannel | null
  /** The stored result those are, when they are not the live run's. */
  storedName: string | null
  /** The tone the run read against, Hz; null before a run. */
  carrierHz: number | null
  rpm: WowFlutterRpm
  warning: string | null
}>()

const rows = computed(() => wowFlutterRows(props.left, props.right))
const hasLeft = computed(() => props.left != null)
const hasRight = computed(() => props.right != null)

/** Each input's largest lines, in the order the analysis found them. */
const peakTables = computed(() =>
  (
    [
      ['Left', props.left],
      ['Right', props.right],
    ] as const
  )
    .filter(([, ch]) => ch != null && ch.peaks.length > 0)
    .map(([name, ch]) => ({ name, resolution: ch!.spectrumResolutionHz, rows: peakRows(ch!.peaks, props.rpm) })),
)
</script>

<template>
  <div class="flex flex-col gap-2 text-[12.5px]" data-wow-flutter-measurements>
    <p v-if="!hasLeft && !hasRight" class="text-xs text-neutral-500 dark:text-neutral-400">Nothing measured yet. Press Run.</p>
    <template v-else>
      <p v-if="props.storedName" class="text-xs text-neutral-500 dark:text-neutral-400">{{ props.storedName }}</p>
      <p v-if="props.warning" class="text-xs text-amber-700 dark:text-amber-400">{{ props.warning }}</p>
      <table class="w-full border-collapse tabular-nums">
        <thead>
          <tr class="text-left text-[11px] uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            <th class="py-1 pr-2 font-semibold">Reading</th>
            <th v-if="hasLeft" class="py-1 pr-2 font-semibold text-blue-600 dark:text-blue-400">Left</th>
            <th v-if="hasRight" class="py-1 pr-2 font-semibold text-orange-600 dark:text-orange-400">Right</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.label" class="border-t border-neutral-100 dark:border-neutral-800" :title="row.title">
            <td class="py-1 pr-2 text-neutral-700 dark:text-neutral-200">{{ row.label }}</td>
            <td v-if="hasLeft" class="py-1 pr-2 font-mono text-neutral-900 dark:text-neutral-100">{{ row.left }}</td>
            <td v-if="hasRight" class="py-1 pr-2 font-mono text-neutral-900 dark:text-neutral-100">{{ row.right }}</td>
          </tr>
        </tbody>
      </table>
      <div v-for="table in peakTables" :key="table.name" class="flex flex-col gap-1" data-wow-flutter-peaks>
        <p class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          Largest lines · {{ table.name }} · resolution {{ table.resolution.toFixed(2) }} Hz
        </p>
        <table class="w-full border-collapse tabular-nums">
          <tbody>
            <tr v-for="(row, i) in table.rows" :key="i" class="border-t border-neutral-100 dark:border-neutral-800">
              <td class="py-1 pr-2 font-mono text-neutral-900 dark:text-neutral-100">{{ row.freq }}</td>
              <td class="py-1 pr-2 font-mono text-neutral-900 dark:text-neutral-100">{{ row.percent }}</td>
              <td class="py-1 pr-2 text-neutral-500 dark:text-neutral-400">{{ row.note }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-neutral-500 dark:text-neutral-400">
        <template v-if="props.carrierHz != null">Read against {{ props.carrierHz.toFixed(2) }} Hz. </template>
        Weighted per CCIR 409 / IEC 60386; the DIN / IEC quasi-peak meter reading is not given.
      </p>
    </template>
  </div>
</template>
