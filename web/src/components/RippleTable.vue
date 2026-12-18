<script setup lang="ts">
/**
 * The FFT screen's Ripple tab: power-supply rejection read off the mains lines of two inputs, one
 * on the DUT's output and one on its supply rail through a probe. Every rule is in ripple/psrr.ts;
 * this draws it, with the two settings the reading needs -- which input is the rail, and the probe's
 * ratio. Both are stored with the measurement (useChartDisplay), being how the bench was cabled.
 */
import { computed } from 'vue'
import type { MainsLinesFrame } from '../streaming/protocol'
import CollapsibleSection from './CollapsibleSection.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import {
  clampRippleDivider,
  dividerDb,
  formatLineDbv,
  formatPsrr,
  headlineRow,
  missingMessage,
  rippleReading,
  rippleStateNote,
  unresolvedMessage,
  type RippleSupplyChannel,
} from '../ripple/psrr'
import type { SegmentedOption } from '../panels/segmented'

const props = defineProps<{
  mainsLines: Record<number, MainsLinesFrame>
  /** The tones the generator played during the capture: a line on one of them is not ripple. */
  toneFreqsHz: readonly number[]
}>()

const { rippleSupplyChannel, rippleDivider } = useChartDisplay()

const SUPPLY_OPTIONS: readonly SegmentedOption<RippleSupplyChannel>[] = [
  { value: 0, label: 'Left', title: 'The supply rail is on the left input; the right input is the DUT’s output.' },
  { value: 1, label: 'Right', title: 'The supply rail is on the right input; the left input is the DUT’s output.' },
]

const reading = computed(() =>
  rippleReading(props.mainsLines, rippleSupplyChannel.value, rippleDivider.value, props.toneFreqsHz),
)
const headline = computed(() => headlineRow(reading.value))
const outputLabel = computed(() => (rippleSupplyChannel.value === 0 ? 'Output (R)' : 'Output (L)'))
const railLabel = computed(() => (rippleSupplyChannel.value === 0 ? 'Rail (L)' : 'Rail (R)'))

// A draft while typing, the clamp on commit. This tab re-renders on every frame while running, and
// a bare `:value` is re-stamped on each render -- found in the preview, where a typed 1 went back to
// 10 before it could be committed (the useNumberDrafts rule in CLAUDE.md).
const drafts = useNumberDrafts()

function onDividerChange(event: Event) {
  drafts.end('divider')
  const input = event.target as HTMLInputElement
  const next = clampRippleDivider(Number(input.value))
  rippleDivider.value = next
  input.value = String(next)
}
</script>

<template>
  <CollapsibleSection
    title="Ripple rejection"
    icon="waveform"
    tone="cyan"
    size="xs"
    hint="Power-supply rejection read off the mains lines: one input on the DUT's output, the other on its supply rail through a probe. At each multiple of the mains frequency, the rail's line over the output's is how much of the supply's ripple the DUT keeps off its output. Take it with the generator off."
  >
    <div class="flex flex-col gap-3">
      <div class="flex flex-wrap items-end gap-4 text-xs text-neutral-500 dark:text-neutral-400">
        <div class="flex flex-col gap-1">
          <span>Supply rail on</span>
          <SegmentedToggle v-model="rippleSupplyChannel" :options="SUPPLY_OPTIONS" group-label="Supply rail on" />
        </div>
        <label
          class="flex flex-col gap-1"
          title="The probe between the rail and the input, N for N:1 — 10 for a 10:1 divider, 1 for a direct connection. The rail's lines are read this much larger than the input sees them. If the divider is already entered as the external input gain, put 1 here."
        >
          <span>Probe ratio (N : 1)</span>
          <span class="flex items-center gap-2">
            <input
              type="number"
              step="1"
              :value="drafts.show('divider', rippleDivider)"
              class="w-20 rounded border border-neutral-300 px-2 py-0.5 font-mono dark:border-neutral-700"
              data-ripple-divider
              @input="drafts.type('divider', $event)"
              @change="onDividerChange"
              @blur="drafts.end('divider')"
            />
            <span class="font-mono">+{{ dividerDb(rippleDivider).toFixed(1) }} dB</span>
          </span>
        </label>
      </div>

      <p v-if="headline" class="text-sm" data-ripple-headline>
        <span class="text-neutral-500 dark:text-neutral-400">PSRR</span>
        <span class="ml-1 font-mono font-semibold">{{ formatPsrr(headline) }}</span>
        <span class="text-neutral-500 dark:text-neutral-400"> at {{ headline.freqHz.toFixed(0) }} Hz, the rail's largest line ·
          output ripple</span>
        <span class="ml-1 font-mono">{{ formatLineDbv(headline.outputDbv) }}</span>
      </p>

      <p v-if="reading.kind === 'unresolved'" class="text-xs text-amber-700 dark:text-amber-400" data-ripple-message>
        {{ unresolvedMessage(reading) }}
      </p>
      <p v-else-if="reading.kind === 'missing'" class="text-xs text-neutral-500 dark:text-neutral-400" data-ripple-message>
        {{ missingMessage(reading, rippleSupplyChannel) }}
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[26rem] table-fixed text-left text-sm">
          <thead>
            <tr class="text-xs text-neutral-500 dark:text-neutral-400">
              <th class="w-[18%] py-1 pr-4 font-medium" title="The multiple of the mains frequency.">Line</th>
              <th class="w-[22%] py-1 pr-4 font-medium">{{ outputLabel }}</th>
              <th class="w-[22%] py-1 pr-4 font-medium" title="The supply input's line times the probe ratio: the rail itself.">{{ railLabel }}</th>
              <th class="py-1 font-medium" title="The rail's line over the output's.">PSRR</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in reading.rows"
              :key="row.order"
              class="border-t border-neutral-100 font-mono dark:border-neutral-800"
              :class="row.state === 'noRipple' || row.state === 'tone' ? 'text-neutral-400 dark:text-neutral-600' : ''"
              :title="rippleStateNote(row.state) || undefined"
              :data-ripple-state="row.state"
            >
              <td class="py-1 pr-4">{{ row.freqHz.toFixed(0) }} Hz</td>
              <td class="py-1 pr-4">{{ formatLineDbv(row.outputDbv) }}</td>
              <td class="py-1 pr-4">{{ formatLineDbv(row.railDbv) }}</td>
              <td class="py-1">
                {{ formatPsrr(row) }}
                <span v-if="row.state === 'noRipple'" class="font-sans text-xs">no ripple</span>
                <span v-else-if="row.state === 'tone'" class="font-sans text-xs">tone</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </CollapsibleSection>
</template>
