<script setup lang="ts">
import { computed } from 'vue'
import type { MetersFrame } from '../streaming/protocol'
import CollapsibleSection from './CollapsibleSection.vue'
import PeakSortHeader from './PeakSortHeader.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import {
  harmonicCombVerdict,
  harmonicOffsetBins,
  harmonicOffsetTitle,
} from '../measurements/harmonicComb'
import { nextPeakSort, sortPeakRows, type PeakSortColumn } from '../measurements/peakSort'
import { PEAK_TABLE_CLASS, PEAK_TABLE_COLUMN_CLASS } from '../measurements/peakTable'

const props = defineProps<{ meters: Record<number, MetersFrame>; channel: 0 | 1; channelLabel: 'L' | 'R' }>()

// The sort comes from the shared display store rather than from a prop, for two reasons: the L and
// R instances of this table have to agree (they are one table read twice, and a per-channel sort
// would mean clicking the same header twice to sort what looks like one listing), and the choice is
// saved with the measurement type like every other display preference here. See useChartDisplay.
const { harmonicsSort } = useChartDisplay()

// meters.harmonics[0] is always order 1 (the fundamental itself, dBc 0 by definition) — see
// StreamFrame.EncodeMeters. Index i (i>=1) is order i+1, i.e. H(i+1).
const rows = computed(() => {
  const m = props.meters[props.channel]
  if (!m) return []

  // `h.freqHz` is where the peak was *found* (HarmonicAnalyzer reports the measured bin, not the
  // expected one), so its difference from this order's own frequency is a reading rather than a
  // rounding. See measurements/harmonicComb.ts for what it means and what it does not claim.
  return m.harmonics.map((h, i) => {
    const order = i + 1
    const offsetBins = harmonicOffsetBins(order, h.freqHz, m.fundamentalFreqHz, m.binSizeHz)
    return {
      label: i === 0 ? 'Fundamental' : `H${order}`,
      freqHz: h.freqHz,
      dbc: h.dbc,
      dbv: m.fundamentalDbv + h.dbc,
      displaced: order > 1 && offsetBins !== 0,
      offsetTitle: harmonicOffsetTitle(order, offsetBins, m.fundamentalFreqHz, m.binSizeHz),
    }
  })
})

/**
 * The sentence under the table when two or more orders were measured away from their own
 * frequencies.
 *
 * <p>Reported 2026-11-28: a 1 kHz comb from a DAC's USB frame clock was read as a flat set of
 * harmonics, because the tone sat at 999.02 Hz and the comb lines fell inside the analyzer's own
 * search window. The displacement was in the Frequency column the whole time.</p>
 */
const combNote = computed(() => {
  const m = props.meters[props.channel]
  if (!m) return null
  return harmonicCombVerdict(
    m.harmonics.map((h, i) => ({ order: i + 1, freqHz: h.freqHz })),
    m.fundamentalFreqHz,
    m.binSizeHz,
  ).note
})

/**
 * The rows as drawn. Natural order is by order — the fundamental, then H2, H3 … — and that is what
 * no sort means; the Order column keeps saying which is which however they are arranged, so a sort
 * does not have to hold the fundamental in place.
 */
const sortedRows = computed(() => sortPeakRows(rows.value, harmonicsSort.value))

function onSort(column: PeakSortColumn) {
  harmonicsSort.value = nextPeakSort(harmonicsSort.value, column)
}
</script>

<template>
  <CollapsibleSection :title="`${channelLabel}: Harmonics`" size="xs">
    <div v-if="sortedRows.length" class="overflow-x-auto">
      <table :class="PEAK_TABLE_CLASS">
        <thead>
          <tr class="text-xs text-neutral-500 dark:text-neutral-400">
            <th class="py-1 pr-4 font-medium" :class="PEAK_TABLE_COLUMN_CLASS">Order</th>
            <th class="py-1 pr-4 font-medium" :class="PEAK_TABLE_COLUMN_CLASS">
              <PeakSortHeader label="Frequency" column="frequency" :sort="harmonicsSort" @sort="onSort" />
            </th>
            <th class="py-1 pr-4 font-medium" :class="PEAK_TABLE_COLUMN_CLASS">
              <PeakSortHeader label="Level" column="level" :sort="harmonicsSort" @sort="onSort" />
            </th>
            <th class="py-1 font-medium" :class="PEAK_TABLE_COLUMN_CLASS">
              <PeakSortHeader label="dBc" column="dbc" :sort="harmonicsSort" @sort="onSort" />
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in sortedRows" :key="row.label" class="border-t border-neutral-100 font-mono dark:border-neutral-800">
            <td class="py-1 pr-4">{{ row.label }}</td>
            <td class="py-1 pr-4" :class="row.displaced ? 'text-amber-600 dark:text-amber-500' : ''">
              {{ row.freqHz.toFixed(1) }} Hz<span v-if="row.displaced" :title="row.offsetTitle ?? ''">&nbsp;*</span>
            </td>
            <td class="py-1 pr-4">{{ row.dbv.toFixed(2) }} dBV</td>
            <td class="py-1">{{ row.label === 'Fundamental' ? '—' : `${row.dbc.toFixed(1)} dB` }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="combNote" class="mt-2 text-[11px] text-amber-700 dark:text-amber-500">{{ combNote }}</p>
    </div>
    <div v-else class="text-xs text-neutral-400 dark:text-neutral-600">Waiting for data…</div>
  </CollapsibleSection>
</template>
