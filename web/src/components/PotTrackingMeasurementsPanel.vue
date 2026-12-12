<script setup lang="ts">
import { computed } from 'vue'
import type { PotTrackingBinJson, PotTrackingStatus } from '../api/client'
import CollapsibleSection from './CollapsibleSection.vue'
import {
  formatPotAttenuationDb,
  formatPotErrorDb,
  potTrackingReadings,
  potVerdictLabel,
  type PotTolerance,
} from '../potTracking/readings'

/**
 * The run's figures as a table: the error at the round attenuations, the largest inside the
 * tolerance, how far down the curve reaches, the verdict, and what the run was measured against --
 * the reference, the records that counted and the ones that did not. The same readings the chart
 * card's chips quote (potTracking/readings.ts).
 */
const props = defineProps<{
  status: PotTrackingStatus | null
  /** The curve the figures are read off: the live one, else the first stored run drawn. */
  bins: readonly PotTrackingBinJson[]
  binWidthDb: number
  /** Set when `bins` is a stored run rather than the live one: what the tab is describing. */
  storedName: string | null
  tolerance: Readonly<PotTolerance>
}>()

const readings = computed(() => potTrackingReadings(props.bins, props.tolerance, props.binWidthDb))

/** A level in dBV with a real minus sign. */
const formatDbv = (dbv: number) => `${dbv < 0 ? '\u2212' : ''}${Math.abs(dbv).toFixed(1)} dBV`
const verdict = computed(() => potVerdictLabel(readings.value.verdict, props.tolerance))

const REFERENCE_WORDS: Record<string, string> = {
  AtStart: 'measured at Run',
  Stored: 'stored',
  None: 'the generator level (no reference)',
}

const ROW = 'flex items-baseline justify-between gap-3 border-b border-neutral-100 py-1 dark:border-neutral-800'
</script>

<template>
  <CollapsibleSection title="Measurements" size="xs">
    <template v-if="props.storedName && props.bins.length > 0">
      <p class="mb-2 text-xs text-neutral-500 dark:text-neutral-400">The stored run <span class="font-medium">{{ props.storedName }}</span>:</p>
      <div class="grid grid-cols-1 gap-x-8 text-[12.5px] tabular-nums md:grid-cols-2" data-pot-measurements-stored>
        <div>
          <div v-for="row in readings.at" :key="row.atDb" :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">at {{ formatPotAttenuationDb(row.atDb) }}</span>
            <span class="font-mono">{{ formatPotErrorDb(row.errorDb) }}</span>
          </div>
        </div>
        <div>
          <div :class="ROW" :title="verdict.title">
            <span class="text-neutral-500 dark:text-neutral-400">±{{ tolerance.toleranceDb }} dB to {{ formatPotAttenuationDb(tolerance.downToDb) }}</span>
            <span class="font-semibold">{{ verdict.word }}</span>
          </div>
          <div :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">Largest error</span>
            <span class="font-mono">
              {{ formatPotErrorDb(readings.maxError?.errorDb) }}
              <template v-if="readings.maxError"> at {{ formatPotAttenuationDb(readings.maxError.attenuationDb) }}</template>
            </span>
          </div>
          <div :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">Followed down to</span>
            <span class="font-mono">{{ formatPotAttenuationDb(readings.followedDownToDb) }}</span>
          </div>
        </div>
      </div>
    </template>
    <p v-else-if="!status || status.pointCount === 0" class="text-xs text-neutral-500 dark:text-neutral-400">
      Nothing tracked yet. Press Run with the pot at full volume, then turn it slowly down to its end stop and back up.
    </p>
    <template v-else>
      <div class="grid grid-cols-1 gap-x-8 text-[12.5px] tabular-nums md:grid-cols-2" data-pot-measurements>
        <div>
          <div class="pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Error, L − R</div>
          <div v-for="row in readings.at" :key="row.atDb" :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">at {{ formatPotAttenuationDb(row.atDb) }}</span>
            <span class="font-mono text-neutral-900 dark:text-neutral-100">{{ formatPotErrorDb(row.errorDb) }}</span>
          </div>
        </div>
        <div>
          <div class="pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">The run</div>
          <div :class="ROW" :title="verdict.title">
            <span class="text-neutral-500 dark:text-neutral-400">±{{ tolerance.toleranceDb }} dB to {{ formatPotAttenuationDb(tolerance.downToDb) }}</span>
            <span class="font-semibold">{{ verdict.word }}</span>
          </div>
          <div :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">Largest error</span>
            <span class="font-mono">
              {{ formatPotErrorDb(readings.maxError?.errorDb) }}
              <template v-if="readings.maxError"> at {{ formatPotAttenuationDb(readings.maxError.attenuationDb) }}</template>
            </span>
          </div>
          <div :class="ROW" title="The deepest attenuation any record on the curve reached: below it the tone is too near the floor to be read.">
            <span class="text-neutral-500 dark:text-neutral-400">Followed down to</span>
            <span class="font-mono">{{ formatPotAttenuationDb(readings.followedDownToDb) }}</span>
          </div>
          <div :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">Records</span>
            <span class="font-mono" :title="`${status.validCount} on the curve, ${status.invalidCount} under the floor margin, ${status.discardedRecords} thrown away across a stream break or a range step.`">
              {{ status.validCount }} / {{ status.pointCount }}<template v-if="status.discardedRecords > 0"> · {{ status.discardedRecords }} discarded</template>
            </span>
          </div>
          <div v-if="status.reference" :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">Reference</span>
            <span class="text-right">
              {{ REFERENCE_WORDS[status.reference.mode] }} ·
              <span class="font-mono">L {{ formatPotErrorDb(status.reference.leftGainDb) }}, R {{ formatPotErrorDb(status.reference.rightGainDb) }}</span>
            </span>
          </div>
          <div :class="ROW">
            <span class="text-neutral-500 dark:text-neutral-400">Tone</span>
            <span class="font-mono">{{ status.frequencyHz.toFixed(1) }} Hz at {{ formatDbv(status.generatorAmpDbv) }}</span>
          </div>
        </div>
      </div>
      <p v-if="status.warning" class="mt-2 text-xs text-amber-700 dark:text-amber-400">{{ status.warning }}</p>
    </template>
  </CollapsibleSection>
</template>
