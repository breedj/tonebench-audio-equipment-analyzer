<script setup lang="ts">
/**
 * Where a run list is, while one of its measurements runs: the dialog steps aside so the chart can
 * be watched, and this strip under the header says which measurement of how many, what it is doing,
 * and offers Stop list -- the one control that ends the whole list rather than one run of it.
 */
import { computed } from 'vue'
import { useRunList } from '../runList/useRunList'

const props = defineProps<{
  /** The open screen's own status headline (`Sweeping`, `Waiting for trigger`, …). */
  headline: string | null
  /** An oscilloscope waiting for a trigger it may never get: offers Force trigger. */
  canForceTrigger: boolean
}>()
const emit = defineEmits<{ forceTrigger: [] }>()

const runList = useRunList()
const { state } = runList

const visible = computed(() => state.active && state.face === 'running')

const phaseLabel = computed(() => {
  switch (state.phase) {
    case 'selecting':
      return 'Opening'
    case 'starting':
      return 'Starting'
    case 'saving':
      return 'Saving'
    default:
      return props.headline ?? 'Measuring'
  }
})
</script>

<template>
  <div
    v-if="visible"
    class="flex h-9 shrink-0 items-center gap-3 border-b border-green-300 bg-green-50 px-4 text-[12.5px] text-green-900 dark:border-green-800 dark:bg-green-950/40 dark:text-green-200"
    role="status"
    data-run-list-strip
  >
    <span class="font-semibold">Run list</span>
    <span class="font-mono text-[12px]">{{ state.index + 1 }} of {{ state.steps.length }}</span>
    <span class="truncate font-semibold">{{ runList.current.value?.row.name }}</span>
    <span class="truncate text-green-800/80 dark:text-green-300/80">{{ phaseLabel }}</span>
    <span class="flex-1"></span>
    <button v-if="canForceTrigger" type="button" class="btn-secondary h-7 py-0" @click="emit('forceTrigger')">
      Force trigger
    </button>
    <button type="button" class="btn-secondary h-7 py-0" data-run-list-stop @click="runList.requestStop()">Stop list</button>
  </div>
</template>
