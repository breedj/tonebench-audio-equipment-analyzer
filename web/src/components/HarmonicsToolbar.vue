<script setup lang="ts">
/**
 * The row above the Harmonics tab's cards: what the three bar colours mean, the dBc / dBV / % switch
 * for the cards' last column, and Copy and CSV of the rows of every card shown.
 *
 * <p>Copy has the same fallback as the impulse screen's Acoustics tab: the in-app Browser pane
 * refuses clipboard writes, so on refusal the text is put in a box below and selected, and the
 * button says so -- never a success that did not happen.</p>
 */
import { computed, nextTick, ref } from 'vue'
import type { MetersFrame } from '../streaming/protocol'
import SegmentedToggle from './SegmentedToggle.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { CHANNEL_INK } from '../filters/chain'
import { HARMONICS_UNITS, harmonicsCardRows, harmonicsExportTable, type HarmonicsUnit } from '../measurements/harmonicsCard'
import { toCsv, toTsv } from '../measurements/impulseAnalysis'
import { downloadBlob, safeFileName } from '../report/download'
import type { SegmentedOption } from '../panels/segmented'

const props = defineProps<{
  meters: Record<number, MetersFrame>
  /** The channels whose cards are shown, in order. */
  channels: readonly (0 | 1)[]
  /** The measurement's name, for the CSV's file name. */
  subject?: string | null
}>()

const { harmonicsUnit } = useChartDisplay()

const UNIT_OPTIONS: readonly SegmentedOption<HarmonicsUnit>[] = HARMONICS_UNITS.map((u) => ({
  value: u.value,
  label: u.label,
  title: u.title,
}))

const table = computed(() =>
  harmonicsExportTable(
    props.channels.map((c) => ({ label: c === 0 ? ('L' as const) : ('R' as const), rows: harmonicsCardRows(props.meters[c]) })),
  ),
)
const hasRows = computed(() => table.value.length > 1)

const copied = ref<'copied' | 'manual' | null>(null)
const manualText = ref('')
const textarea = ref<HTMLTextAreaElement | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

async function copy() {
  const text = toTsv(table.value)
  if (copiedTimer) clearTimeout(copiedTimer)
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no clipboard')
    await navigator.clipboard.writeText(text)
    copied.value = 'copied'
    copiedTimer = setTimeout(() => {
      if (copied.value === 'copied') copied.value = null
    }, 2500)
  } catch {
    manualText.value = text
    copied.value = 'manual'
    await nextTick()
    textarea.value?.focus()
    textarea.value?.select()
  }
}

function downloadCsv() {
  downloadBlob(new Blob([toCsv(table.value)], { type: 'text/csv' }), `${safeFileName(props.subject ?? 'measurement')} harmonics.csv`)
}

const swatchInk = computed(() =>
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
  <div class="flex flex-col gap-2" data-harmonics-toolbar>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px] text-neutral-500 dark:text-neutral-400">
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2.5 w-3 rounded-sm" :style="{ background: swatchInk }" aria-hidden="true" />harmonic (channel colour)
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2.5 w-3 rounded-sm bg-[repeating-linear-gradient(135deg,#d97706_0_2px,#fde68a_2px_4px)]" aria-hidden="true" />measured away from its own frequency
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2.5 w-3 rounded-sm bg-[var(--harmonic-floor)]" aria-hidden="true" />at the noise floor
      </span>
      <span class="flex-1" />
      <div class="w-[150px]" title="The unit of each card's last column. The bars are always in dBc.">
        <SegmentedToggle v-model="harmonicsUnit" :options="UNIT_OPTIONS" group-label="Harmonic unit" />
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
