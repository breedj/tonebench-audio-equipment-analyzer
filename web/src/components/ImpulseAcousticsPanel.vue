<script setup lang="ts">
/**
 * The impulse screen's Acoustics tab: the step response's readings and the energy decay's, broadband
 * and per octave, of the first run on screen — the live one, or the first ticked History item where
 * nothing is live. Its figures come from measurements/impulseAnalysis.ts, which the card's chips and
 * the report print too.
 */
import { computed } from 'vue'
import type { EnergyDecayJson, StepResponseJson } from '../api/client'
import { energyBandRows, energyReadingRows, stepReadingRows } from '../measurements/impulseAnalysis'
import CollapsibleSection from './CollapsibleSection.vue'

const props = defineProps<{
  step: StepResponseJson | null
  energy: EnergyDecayJson | null
  /** Which run these are of. */
  subject: string | null
  error: string | null
}>()

const stepRows = computed(() => stepReadingRows(props.step))
const energyRows = computed(() => energyReadingRows(props.energy))
const bands = computed(() => energyBandRows(props.energy))
</script>

<template>
  <CollapsibleSection title="Acoustics" icon="waveform" tone="violet">
    <p v-if="error" class="text-[12px] text-red-600 dark:text-red-400">{{ error }}</p>
    <p v-else-if="!step && !energy" class="text-[12px] text-neutral-500 dark:text-neutral-400">
      Nothing to read yet: measure an impulse response, or tick a stored one in History.
    </p>
    <template v-else>
      <p v-if="subject" class="text-[11px] text-neutral-500 dark:text-neutral-400">Of {{ subject }}.</p>

      <div class="grid gap-4 @xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <div>
          <div class="border-b border-neutral-200 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            Step response
          </div>
          <dl class="text-[12.5px] tabular-nums" data-step-readings>
            <div
              v-for="row in stepRows"
              :key="row.label"
              class="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-3 border-b border-neutral-100 py-1.5 last:border-b-0 dark:border-neutral-800"
              :title="row.title"
            >
              <dt class="text-neutral-500 dark:text-neutral-400">{{ row.label }}</dt>
              <dd class="m-0 text-right">{{ row.value }}</dd>
            </div>
          </dl>

          <div class="mt-3 border-b border-neutral-200 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            Energy decay
          </div>
          <dl class="text-[12.5px] tabular-nums" data-energy-readings>
            <div
              v-for="row in energyRows"
              :key="row.label"
              class="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-3 border-b border-neutral-100 py-1.5 last:border-b-0 dark:border-neutral-800"
              :title="row.title"
            >
              <dt class="text-neutral-500 dark:text-neutral-400">{{ row.label }}</dt>
              <dd class="m-0 text-right">{{ row.value }}</dd>
            </div>
          </dl>
        </div>

        <div v-if="bands.length > 0">
          <div class="border-b border-neutral-200 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            By octave
          </div>
          <table class="w-full text-[12.5px] tabular-nums" data-energy-bands>
            <thead>
              <tr class="text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 dark:text-neutral-400">
                <th class="py-1.5 text-left font-semibold">Band</th>
                <th class="font-semibold" title="Early decay time: the first 10 dB, extrapolated to 60.">EDT</th>
                <th class="font-semibold" title="−5 to −25 dB, extrapolated to 60.">T20</th>
                <th class="font-semibold" title="−5 to −35 dB, extrapolated to 60.">T30</th>
                <th class="font-semibold" title="The first 80 ms over the rest.">C80</th>
                <th class="font-semibold" title="How far the band falls before it meets its own noise floor.">Range</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in bands" :key="row.band" class="border-t border-neutral-100 text-right dark:border-neutral-800">
                <td class="py-1.5 text-left text-neutral-600 dark:text-neutral-300">{{ row.band }}</td>
                <td>{{ row.edt }}</td>
                <td>{{ row.t20 }}</td>
                <td>{{ row.t30 }}</td>
                <td>{{ row.c80 }}</td>
                <td>{{ row.range }}</td>
              </tr>
            </tbody>
          </table>
          <p class="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            A dash is a decay the record cannot support: T20 needs 35 dB of range above the noise and
            T30 45 dB. "&lt; x" is a decay shorter than that octave's own filter can measure
            (bandwidth × time above 16), so what it read there is the filter. An octave the
            stimulus did not reach is left out.
          </p>
        </div>
      </div>
    </template>
  </CollapsibleSection>
</template>
