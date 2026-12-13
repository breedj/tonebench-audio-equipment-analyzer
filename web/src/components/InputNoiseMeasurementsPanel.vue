<script setup lang="ts">
import { computed } from 'vue'
import type { InputNoiseCurves } from '../api/client'
import { inputNoiseRows } from '../inputNoise/readings'

/**
 * The input-noise Measurements tab: every reading of both inputs, in the words the chips and the
 * report use -- inputNoise/readings.ts -- with the band and the nominal input they are quoted over.
 */
const props = defineProps<{
  /** The curves the table is read off: the live run's, else the first stored run drawn. */
  curves: InputNoiseCurves | null
  /** The stored result those curves are, when they are not the live run's. */
  storedName: string | null
  bandLowHz: number
  bandHighHz: number
  nominalInputMv: number
  warning: string | null
}>()

const rows = computed(() =>
  inputNoiseRows(
    props.curves?.left?.readings ?? null,
    props.curves?.right?.readings ?? null,
    { lowHz: props.bandLowHz, highHz: props.bandHighHz },
    props.nominalInputMv,
  ),
)
const hasLeft = computed(() => props.curves?.left?.readings != null)
const hasRight = computed(() => props.curves?.right?.readings != null)
</script>

<template>
  <div class="flex flex-col gap-2 text-[12.5px]" data-input-noise-measurements>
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
    </template>
  </div>
</template>
