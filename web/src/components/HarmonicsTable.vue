<script setup lang="ts">
/**
 * One channel's card on the FFT screen's Harmonics tab (design: docs/design/FFT · Harmonics tab,
 * 2026-12-18): a header with the fundamental and the THD, a bar per harmonic in dBc, and the table.
 * Every rule -- which rows are at the noise floor, which were measured off their own frequency, the
 * summary and the note -- is in measurements/harmonicsCard.ts; this draws it.
 *
 * <p>The L and R cards share the sort and the unit through the display store, being one table read
 * twice, and both are saved with the measurement (useChartDisplay).</p>
 */
import { computed } from 'vue'
import type { MetersFrame } from '../streaming/protocol'
import PeakSortHeader from './PeakSortHeader.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { CHANNEL_INK } from '../filters/chain'
import {
  barFraction,
  chartBottomDbc,
  fixed,
  harmonicsCardRows,
  harmonicsSummary,
  percentText,
  unitCell,
  unitHeading,
  type HarmonicsCardRow,
} from '../measurements/harmonicsCard'
import { nextPeakSort, sortPeakRows, type PeakSortColumn } from '../measurements/peakSort'
import { PEAK_TABLE_CLASS, PEAK_TABLE_COLUMN_CLASS } from '../measurements/peakTable'

const props = defineProps<{ meters: Record<number, MetersFrame>; channel: 0 | 1; channelLabel: 'L' | 'R' }>()

const { harmonicsSort, harmonicsUnit } = useChartDisplay()

const ink = computed(() => (props.channel === 0 ? CHANNEL_INK.left : CHANNEL_INK.right))
const frame = computed(() => props.meters[props.channel])
const rows = computed(() => harmonicsCardRows(frame.value))
const summary = computed(() => harmonicsSummary(frame.value, rows.value))
const fundamental = computed(() => rows.value.find((r) => r.order === 1) ?? null)
const harmonics = computed(() => rows.value.filter((r) => r.order > 1))
const bottomDbc = computed(() => chartBottomDbc(rows.value))

// The sort's natural order is by order, the fundamental first; the Order column keeps saying which
// is which however they are arranged.
const sortedRows = computed(() => sortPeakRows(rows.value, harmonicsSort.value))

function onSort(column: PeakSortColumn) {
  harmonicsSort.value = nextPeakSort(harmonicsSort.value, column)
}

// ---- The bar chart: a bar per harmonic on a fixed dBc axis, 0 at the top. ----
const W = 600
const H = 150
const PLOT_LEFT = 40
const PLOT_RIGHT = 592
const PLOT_TOP = 10
const PLOT_BOTTOM = 128
const yFor = (dbc: number) => PLOT_TOP + ((PLOT_BOTTOM - PLOT_TOP) * Math.min(0, Math.max(bottomDbc.value, dbc))) / bottomDbc.value
const ticks = computed(() => {
  const out: number[] = []
  for (let v = 0; v >= bottomDbc.value; v -= 40) out.push(v)
  return out
})
const bars = computed(() => {
  const n = harmonics.value.length
  if (n === 0) return []
  const pitch = (PLOT_RIGHT - PLOT_LEFT) / n
  const width = pitch * 0.6
  return harmonics.value.map((r, i) => {
    const x = PLOT_LEFT + pitch * i + (pitch - width) / 2
    const y = yFor(r.dbc)
    return { row: r, x, width, y, height: Math.max(1, PLOT_BOTTOM - y), cx: x + width / 2 }
  })
})
const patternId = computed(() => `harmonic-offfreq-${props.channel}`)

function barFill(row: HarmonicsCardRow): string {
  if (row.atFloor) return 'var(--harmonic-floor)'
  if (row.displaced) return `url(#${patternId.value})`
  return ink.value
}

function rowTitle(row: HarmonicsCardRow): string | undefined {
  if (row.atFloor) {
    return `${row.label} is not above the noise the analyzer measured around it, so this figure is about the noise floor rather than the DUT.`
  }
  return row.offsetTitle ?? undefined
}

const thdTitle = computed(() =>
  summary.value.allFloor
    ? 'Every harmonic is at the noise floor, so this THD is the noise around those frequencies rather than distortion.'
    : summary.value.unreliable
    ? 'Two or more rows were measured away from their own frequencies, so this THD may include things that are not harmonics. See the note above the chart.'
    : `The THD the analyzer measured over ${summary.value.thdOrders}.`,
)
</script>

<template>
  <section
    class="@container flex min-w-0 flex-col gap-2 overflow-hidden rounded-[10px] border border-neutral-200 bg-[var(--surface-panel)] pb-2.5 dark:border-neutral-700"
    :style="{ boxShadow: `inset 4px 0 0 ${ink}` }"
    :aria-label="`${channelLabel}: Harmonics`"
    data-harmonics-card
  >
    <div class="flex min-h-[50px] flex-wrap items-center gap-x-3.5 gap-y-1 border-b border-neutral-100 py-1.5 pl-[18px] pr-3.5 dark:border-neutral-800">
      <span
        class="inline-flex h-[22px] items-center rounded-[5px] px-2 text-[12px] font-bold text-white"
        :style="{ backgroundColor: ink }"
        >{{ channelLabel }}</span
      >
      <span v-if="fundamental" class="flex flex-col leading-tight">
        <span class="text-[11px] text-neutral-500 dark:text-neutral-400">Fundamental</span>
        <span class="whitespace-nowrap font-mono">
          <span class="text-[14px] font-semibold">{{ fundamental.freqHz.toFixed(1) }}</span>
          <span class="text-[11px] text-neutral-400"> Hz </span>
          <span class="text-[13px] font-semibold text-neutral-600 dark:text-neutral-300">{{ fixed(fundamental.dbv, 2) }}</span>
          <span class="text-[11px] text-neutral-400"> dBV</span>
        </span>
      </span>
      <span v-if="fundamental && summary.thdPercent !== null" class="h-7 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />
      <span v-if="summary.thdPercent !== null" class="flex flex-col leading-tight" :title="thdTitle" data-harmonics-thd>
        <span class="text-[11px] text-neutral-500 dark:text-neutral-400">THD · {{ summary.thdOrders }}</span>
        <span class="whitespace-nowrap font-mono">
          <span
            class="text-[15px] font-semibold"
            :class="summary.unreliable ? 'text-amber-600 dark:text-amber-400' : summary.allFloor ? 'text-neutral-400 dark:text-neutral-500' : ''"
            >{{ percentText(summary.thdPercent) }}</span
          >
          <span class="text-[11px] text-neutral-400"> % </span>
          <span v-if="!summary.unreliable && summary.thdDb !== null" class="text-[13px] font-semibold text-neutral-600 dark:text-neutral-300">{{ fixed(summary.thdDb, 1) }}</span>
          <span v-if="!summary.unreliable && summary.thdDb !== null" class="text-[11px] text-neutral-400"> dB</span>
        </span>
        <span v-if="summary.unreliable" class="text-[11px] text-amber-600 dark:text-amber-400">unreliable</span>
      </span>
      <span class="text-[11.5px] text-neutral-400 dark:text-neutral-500" data-harmonics-summary>{{ summary.line }}</span>
    </div>

    <div
      v-if="summary.note"
      class="mx-3.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
      role="note"
      data-harmonics-note
    >
      <strong class="font-semibold">{{ summary.note.headline }}</strong> {{ summary.note.body }}
    </div>

    <template v-if="rows.length">
      <div class="pl-[18px] pr-3.5">
        <svg
          :viewBox="`0 0 ${W} ${H}`"
          class="block h-auto w-full max-w-[600px]"
          role="img"
          :aria-label="`${channelLabel}: harmonic levels relative to the fundamental`"
          data-harmonics-chart
        >
          <defs>
            <pattern :id="patternId" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill="#fde68a" />
              <path d="M0 0V5" stroke="#d97706" stroke-width="2" />
            </pattern>
          </defs>
          <g v-for="t in ticks" :key="t">
            <path :d="`M${PLOT_LEFT} ${yFor(t)} H${PLOT_RIGHT}`" class="stroke-slate-100 dark:stroke-neutral-800" />
            <text :x="PLOT_LEFT - 5" :y="yFor(t) + 3.5" text-anchor="end" font-size="9.5" font-weight="500" class="fill-slate-400 font-mono">{{ t === 0 ? '0' : `−${-t}` }}</text>
          </g>
          <g v-for="b in bars" :key="b.row.order">
            <rect :x="b.x" :y="b.y" :width="b.width" :height="b.height" rx="2" :fill="barFill(b.row)">
              <title>{{ b.row.label }}: {{ fixed(b.row.dbc, 1) }} dBc{{ b.row.atFloor ? ', at the noise floor' : b.row.displaced ? ', measured away from its own frequency' : '' }}</title>
            </rect>
            <text :x="b.cx" :y="H - 6" text-anchor="middle" font-size="9.5" font-weight="600" class="fill-slate-500 font-mono dark:fill-neutral-400">{{ b.row.label }}</text>
          </g>
        </svg>
      </div>

      <div class="overflow-x-auto pl-3.5 pr-2.5">
        <table :class="PEAK_TABLE_CLASS" class="border-collapse">
          <thead>
            <tr class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              <th class="whitespace-nowrap px-2 py-1 text-left font-semibold" :class="PEAK_TABLE_COLUMN_CLASS">Order</th>
              <th class="whitespace-nowrap px-2 py-1 text-right font-semibold" :class="PEAK_TABLE_COLUMN_CLASS">
                <PeakSortHeader label="Frequency" column="frequency" :sort="harmonicsSort" @sort="onSort" />
              </th>
              <th class="whitespace-nowrap px-2 py-1 text-right font-semibold" :class="PEAK_TABLE_COLUMN_CLASS">
                <PeakSortHeader label="Level" column="level" :sort="harmonicsSort" @sort="onSort" />
              </th>
              <th class="whitespace-nowrap px-2 py-1 text-right font-semibold" :class="PEAK_TABLE_COLUMN_CLASS">
                <PeakSortHeader :label="unitHeading(harmonicsUnit)" column="dbc" :sort="harmonicsSort" @sort="onSort" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in sortedRows"
              :key="row.order"
              class="border-t border-neutral-100 dark:border-neutral-800"
              :class="[
                row.order === 1 ? 'bg-[var(--surface-control)]' : '',
                row.atFloor ? 'text-neutral-400 dark:text-neutral-500' : '',
              ]"
              :title="rowTitle(row)"
              :data-harmonic-state="row.atFloor ? 'floor' : row.displaced ? 'displaced' : 'harmonic'"
            >
              <td class="whitespace-nowrap px-2 py-1 text-left">
                <span v-if="row.order === 1" class="text-[12.5px] font-semibold">Fundamental</span>
                <span v-else class="font-mono text-[12.5px]">{{ row.label }}</span>
              </td>
              <td class="whitespace-nowrap px-2 py-1 text-right font-mono">
                <span
                  class="text-[13px] font-semibold"
                  :class="row.displaced && !row.atFloor ? 'text-amber-600 dark:text-amber-400' : ''"
                  >{{ row.freqHz.toFixed(1) }}</span
                >
                <span class="text-[11px] text-neutral-400"> Hz</span>
                <span v-if="row.displaced" class="block text-[11px] text-amber-600 dark:text-amber-400">Δ {{ fixed(row.offsetHz, 1) }} Hz</span>
              </td>
              <td class="whitespace-nowrap px-2 py-1 text-right font-mono">
                <span class="text-[13px] font-semibold">{{ fixed(row.dbv, 2) }}</span>
                <span class="text-[11px] text-neutral-400"> dBV</span>
              </td>
              <td class="whitespace-nowrap px-2 py-1 text-right font-mono">
                <template v-if="unitCell(row, harmonicsUnit)">
                  <!-- The level bar needs room beside the figure in a quarter-width column: shown from a card
                       of 36rem, where the column is 144 px. -->
                  <span class="mr-2 hidden h-[5px] w-[56px] rounded-[3px] bg-[var(--surface-track)] align-middle @[36rem]:inline-block" aria-hidden="true">
                    <span
                      class="block h-full rounded-[3px]"
                      :style="{
                        width: `${Math.max(3, 100 * barFraction(row.dbc, bottomDbc))}%`,
                        background: row.atFloor ? 'var(--harmonic-floor)' : row.displaced ? '#fbbf24' : ink,
                      }"
                    />
                  </span>
                  <span class="text-[13px] font-semibold">{{ unitCell(row, harmonicsUnit)!.value }}</span>
                  <span class="text-[11px] text-neutral-400">{{ ` ${unitCell(row, harmonicsUnit)!.unit}` }}</span>
                </template>
                <span v-else class="text-neutral-300 dark:text-neutral-600">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <div v-else class="px-[18px] text-xs text-neutral-400 dark:text-neutral-600">Waiting for data…</div>
  </section>
</template>
