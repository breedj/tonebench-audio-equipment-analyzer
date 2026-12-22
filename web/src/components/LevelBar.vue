<script setup lang="ts">
/**
 * One bar meter of the Meters tab, an input to a row and their scale under them: dBFS, the RMS level,
 * and the DIN and Nordic programme meters, which are light columns on the real instruments too.
 */
import { computed } from 'vue'
import { deflection, type MeterScale } from '../levelMeters/scales'

export interface LevelBarRow {
  letter: string
  ink: string
  value: number | null
  highest: number | null
  label: string
}

const props = defineProps<{
  scale: MeterScale
  rows: LevelBarRow[]
  intervalMs: number
  /** One flat colour rather than green, amber and red: a level that is not too loud at any height. */
  plain?: boolean
}>()

const percent = (fraction: number) => `${(100 * fraction).toFixed(2)}%`
const at = (value: number) => deflection(props.scale, value)

/** The whole bar's colours, shown from the left up to the level. */
const ground = computed(() => {
  if (props.plain) return '#0284c7'
  const amber = props.scale.amberFrom === undefined ? at(props.scale.redFrom) : at(props.scale.amberFrom)
  const red = at(props.scale.redFrom)
  return `linear-gradient(to right, #16a34a ${percent(amber)}, #d97706 ${percent(amber)} ${percent(red)}, #dc2626 ${percent(red)})`
})
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div v-for="row in rows" :key="row.letter" class="flex items-center gap-2" role="img" :aria-label="row.label">
      <span class="w-3 text-[13px] font-bold" :style="{ color: row.ink }">{{ row.letter }}</span>
      <div class="relative h-5 flex-1 overflow-hidden rounded-[4px] bg-neutral-200 dark:bg-neutral-800">
        <!-- The whole bar's colours, cut off at the level. -->
        <div
          class="absolute inset-0"
          :style="{ background: ground, clipPath: `inset(0 ${percent(1 - (row.value === null ? 0 : at(row.value)))} 0 0)`, transition: `clip-path ${intervalMs}ms linear` }"
        ></div>
        <div
          v-if="row.highest !== null && at(row.highest) > 0"
          class="absolute inset-y-0 w-[2px] -translate-x-full bg-neutral-900 dark:bg-white"
          :style="{ left: percent(at(row.highest)) }"
        ></div>
      </div>
    </div>
    <div class="relative ml-5 h-4 text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400" aria-hidden="true">
      <span
        v-for="mark in scale.marks"
        :key="mark.label"
        class="absolute top-0 whitespace-nowrap"
        :style="{ left: percent(at(mark.value)), transform: `translateX(-${at(mark.value) > 0.97 ? 100 : at(mark.value) < 0.02 ? 0 : 50}%)` }"
      >{{ mark.label }}</span>
    </div>
  </div>
</template>
