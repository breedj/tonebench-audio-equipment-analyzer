<script setup lang="ts">
/**
 * What the impulse response on screen was measured with — reference, gate, the resolution the gate
 * leaves, records, generator and the DUT delay — the Measurement tab of that screen's results drawer
 * (layout/impulseRailItems.ts). Read off the runner's status, not the settings form: after a settings
 * change the form no longer describes the data on screen. Moved out of ImpulseResponseDisplayPanel
 * with the icon-rail port (2026-12-09), the panel now being three rail items.
 */
import { computed } from 'vue'
import { useImpulseResponse } from '../composables/useImpulseResponse'
import { impulseReferenceLabel } from '../measurements/impulseReadings'
import CollapsibleSection from './CollapsibleSection.vue'

const { status, gateResolutionHz, running } = useImpulseResponse()

// Shared with the report's impulse chapter, which prints this same block (measurements/impulseReadings.ts).
const referenceLabel = computed(() => {
  const s = status.value
  return s ? impulseReferenceLabel(s.referenceMode, s.referenceCalibrationName) : null
})
</script>

<template>
  <CollapsibleSection title="Measurement">
    <p v-if="!status" class="text-[11px] text-neutral-500 dark:text-neutral-400">Nothing measured yet.</p>
    <template v-else>
      <!-- Read off the status, not the config form: this describes the data on screen, which after a
           settings change is not what the panel currently holds. -->
      <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
        <dt class="text-neutral-500 dark:text-neutral-400">Reference</dt>
        <dd>{{ referenceLabel }}</dd>
        <dt class="text-neutral-500 dark:text-neutral-400">Gate</dt>
        <dd>−{{ status.gatePreMs }} / +{{ status.gatePostMs }} ms</dd>
        <dt class="text-neutral-500 dark:text-neutral-400">Resolved above</dt>
        <dd>{{ gateResolutionHz.toFixed(0) }} Hz</dd>
        <dt class="text-neutral-500 dark:text-neutral-400">Records</dt>
        <dd>{{ status.averagesTaken }} of {{ status.averageCount }}</dd>
        <dt class="text-neutral-500 dark:text-neutral-400">Generator</dt>
        <dd>{{ status.generatorAmpDbv.toFixed(2) }} dBV</dd>
        <template v-if="status.latencySamples !== null">
          <dt class="text-neutral-500 dark:text-neutral-400">DUT delay</dt>
          <dd>{{ status.latencySamples.toFixed(1) }} samples</dd>
        </template>
      </dl>
      <p v-if="running" class="text-[11px] text-neutral-500 dark:text-neutral-400">{{ status.phase }}…</p>
      <p v-if="status.error" class="text-[11px] text-red-600 dark:text-red-400">{{ status.error }}</p>
    </template>
  </CollapsibleSection>
</template>
