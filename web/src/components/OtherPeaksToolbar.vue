<script setup lang="ts">
/**
 * The row above the Other peaks tab's cards, the Harmonics tab's toolbar in the same place: what
 * the four stem colours mean, how many peaks to list, the dBc / dBV / % switch (the Harmonics tab's
 * own, shared, so the two tables stay in one unit), and Copy and CSV of the rows of every card.
 */
import { computed, ref } from 'vue'
import type { MetersFrame } from '../streaming/protocol'
import SegmentedToggle from './SegmentedToggle.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useCopyText } from '../composables/useCopyText'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { useOtherPeaksTop } from '../composables/useOtherPeaksTop'
import { CHANNEL_INK } from '../filters/chain'
import { HARMONICS_UNITS, type HarmonicsUnit } from '../measurements/harmonicsCard'
import { OTHER_PEAK_KINDS, otherPeakRows, otherPeaksExportTable } from '../measurements/otherPeaksCard'
import { toCsv, toTsv } from '../measurements/impulseAnalysis'
import { downloadBlob, safeFileName } from '../report/download'
import type { SegmentedOption } from '../panels/segmented'

const props = defineProps<{
  meters: Record<number, MetersFrame>
  /** The channels whose cards are shown, in order. */
  channels: readonly (0 | 1)[]
  /** The bench's mains frequency, which a peak is matched against. */
  mainsHz: number
  /** The measurement's name, for the CSV's file name. */
  subject?: string | null
}>()

const { harmonicsUnit } = useChartDisplay()
const { top } = useOtherPeaksTop()

const UNIT_OPTIONS: readonly SegmentedOption<HarmonicsUnit>[] = HARMONICS_UNITS.map((u) => ({
  value: u.value,
  label: u.label,
  title: u.title,
}))

const available = computed(() => Math.max(1, ...props.channels.map((c) => props.meters[c]?.otherPeaks.length ?? 0)))

// A number box on a tab that re-renders with every frame: the draft keeps what is being typed.
const drafts = useNumberDrafts()
function onTopChange(event: Event) {
  drafts.end('top')
  const value = Math.round(Number((event.target as HTMLInputElement).value))
  top.value = Number.isFinite(value) ? Math.min(Math.max(1, value), available.value) : top.value
}

const table = computed(() =>
  otherPeaksExportTable(
    props.channels.map((c) => ({
      label: c === 0 ? ('L' as const) : ('R' as const),
      rows: otherPeakRows(props.meters[c], top.value, props.mainsHz),
    })),
  ),
)
const hasRows = computed(() => table.value.length > 1)

const textarea = ref<HTMLTextAreaElement | null>(null)
const { state: copied, manualText, copy: copyText } = useCopyText(textarea)
function copy() {
  return copyText(toTsv(table.value))
}

function downloadCsv() {
  downloadBlob(new Blob([toCsv(table.value)], { type: 'text/csv' }), `${safeFileName(props.subject ?? 'measurement')} other peaks.csv`)
}

const channelSwatch = computed(() =>
  props.channels.length === 2
    ? `linear-gradient(90deg, ${CHANNEL_INK.left} 0 50%, ${CHANNEL_INK.right} 50% 100%)`
    : props.channels[0] === 1
      ? CHANNEL_INK.right
      : CHANNEL_INK.left,
)

const toolButton =
  'h-[26px] rounded-[7px] border border-neutral-200 bg-[var(--surface-panel)] px-2.5 text-[12px] font-semibold text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'
</script>

<template>
  <div class="flex flex-col gap-2" data-other-peaks-toolbar>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px] text-neutral-500 dark:text-neutral-400">
      <span v-for="k in OTHER_PEAK_KINDS" :key="k.kind" class="inline-flex items-center gap-1.5" :title="k.title">
        <span class="h-2.5 w-2.5 rounded-full" :style="{ background: k.color ?? channelSwatch }" aria-hidden="true" />{{ k.label }}
      </span>
      <span class="flex-1" />
      <label class="inline-flex items-center gap-1.5" title="How many of the strongest peaks each card lists.">
        Show top
        <input
          type="number"
          step="1"
          :value="drafts.show('top', top)"
          class="h-[26px] w-14 rounded-[7px] border border-neutral-200 px-2 font-mono text-[12px] dark:border-neutral-700"
          data-other-peaks-top
          @input="drafts.type('top', $event)"
          @change="onTopChange"
          @blur="drafts.end('top')"
        />
      </label>
      <div class="w-[150px]" title="The unit of each card's last column, shared with the Harmonics tab. The stems are always in dBc.">
        <SegmentedToggle v-model="harmonicsUnit" :options="UNIT_OPTIONS" group-label="Other peaks unit" />
      </div>
      <button type="button" :class="toolButton" :disabled="!hasRows" title="Copies every row of the cards shown, tab separated." @click="copy">
        {{ copied === 'copied' ? 'Copied' : 'Copy' }}
      </button>
      <button type="button" :class="toolButton" :disabled="!hasRows" title="Saves every row of the cards shown as a CSV file." @click="downloadCsv">CSV</button>
    </div>
    <div v-if="copied === 'manual'" class="flex flex-col gap-1">
      <span class="text-[11.5px] text-amber-700 dark:text-amber-400">This window does not allow copying. Select the text below and copy it yourself.</span>
      <textarea
        ref="textarea"
        :value="manualText"
        readonly
        rows="4"
        class="w-full rounded border border-neutral-300 p-1.5 font-mono text-[11px] dark:border-neutral-700"
      />
    </div>
  </div>
</template>
