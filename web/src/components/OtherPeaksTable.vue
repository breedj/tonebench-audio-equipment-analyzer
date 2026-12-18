<script setup lang="ts">
/**
 * One channel's card on the FFT screen's Other peaks tab, in the Harmonics tab's shape so the two
 * read against each other: a header with the largest peak and the SFDR, a stem per peak on a log
 * frequency axis, and the table. What each peak lies on is decided in measurements/otherPeaksCard.ts;
 * this draws it.
 *
 * <p>The sort is shared with the other channel's card and saved with the measurement
 * (useChartDisplay), its own setting rather than the Harmonics table's: the two have different
 * natural orders. The unit is the Harmonics tab's, so both tables are always in one unit.</p>
 */
import { computed } from 'vue'
import type { MetersFrame } from '../streaming/protocol'
import PeakSortHeader from './PeakSortHeader.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useOtherPeaksTop } from '../composables/useOtherPeaksTop'
import { CHANNEL_INK } from '../filters/chain'
import { barFraction, fixed, unitHeading } from '../measurements/harmonicsCard'
import {
  OTHER_PEAK_KINDS,
  otherPeakRows,
  otherPeaksBottomDbc,
  otherPeaksDecades,
  otherPeaksSummary,
  otherPeaksTopDbc,
  otherPeakUnitCell,
  type OtherPeakRow,
} from '../measurements/otherPeaksCard'
import { nextPeakSort, sortPeakRows, type PeakSortColumn } from '../measurements/peakSort'
import { PEAK_TABLE_CLASS, PEAK_TABLE_COLUMN_CLASS } from '../measurements/peakTable'

const props = defineProps<{
  meters: Record<number, MetersFrame>
  channel: 0 | 1
  channelLabel: 'L' | 'R'
  /** The bench's mains frequency, which a peak is matched against. */
  mainsHz: number
}>()

const { otherPeaksSort, harmonicsUnit } = useChartDisplay()
const { top } = useOtherPeaksTop()

const ink = computed(() => (props.channel === 0 ? CHANNEL_INK.left : CHANNEL_INK.right))
const frame = computed(() => props.meters[props.channel])
// The rank is taken before any sort and is what `#` prints: the peak's place in the server's
// strongest-first ranking, which "Show top" selected on. Renumbering the rows as drawn would make a
// sort by level look as though it had done nothing.
const rows = computed(() => otherPeakRows(frame.value, top.value, props.mainsHz))
const summary = computed(() => otherPeaksSummary(frame.value, rows.value))
const sortedRows = computed(() => sortPeakRows(rows.value, otherPeaksSort.value))

function onSort(column: PeakSortColumn) {
  otherPeaksSort.value = nextPeakSort(otherPeaksSort.value, column)
}

const KIND = Object.fromEntries(OTHER_PEAK_KINDS.map((k) => [k.kind, k]))
const colorOf = (row: OtherPeakRow) => KIND[row.kind].color ?? ink.value

function rowTitle(row: OtherPeakRow): string {
  const base = KIND[row.kind].title
  if (row.kind === 'mains' && frame.value) {
    return `${base} A mains sideband of the tone can land on the same line, and one capture cannot tell the two apart.`
  }
  return base
}

// ---- The stem chart: a log frequency axis, dBc with 0 at the top. ----
const W = 600
const H = 170
const PLOT_LEFT = 40
const PLOT_RIGHT = 592
const PLOT_TOP = 12
const PLOT_BOTTOM = 146
const bottomDbc = computed(() => otherPeaksBottomDbc(rows.value))
const topDbc = computed(() => otherPeaksTopDbc(rows.value))
const decades = computed(() => otherPeaksDecades(rows.value, frame.value?.fundamentalFreqHz ?? 1000))
const xFor = (hz: number) => {
  const lo = Math.log10(decades.value.lowHz)
  const hi = Math.log10(decades.value.highHz)
  return PLOT_LEFT + ((PLOT_RIGHT - PLOT_LEFT) * (Math.log10(hz) - lo)) / (hi - lo)
}
const yFor = (dbc: number) =>
  PLOT_TOP + ((PLOT_BOTTOM - PLOT_TOP) * (topDbc.value - Math.min(topDbc.value, Math.max(bottomDbc.value, dbc)))) / (topDbc.value - bottomDbc.value)
const yTicks = computed(() => {
  const out: number[] = []
  for (let v = topDbc.value; v >= bottomDbc.value; v -= 40) out.push(v)
  return out
})
const xTicks = computed(() => {
  const out: { hz: number; label: string }[] = []
  for (let hz = decades.value.lowHz; hz <= decades.value.highHz * 1.0001; hz *= 10) {
    out.push({ hz, label: hz >= 1000 ? `${hz / 1000}k` : `${hz}` })
  }
  return out
})
const f0 = computed(() => frame.value?.fundamentalFreqHz ?? null)
// Drawn weakest first so a loud stem is never painted over by a quiet one beside it.
const stems = computed(() => [...rows.value].sort((a, b) => a.dbc - b.dbc))
</script>

<template>
  <section
    class="@container flex min-w-0 flex-col gap-2 overflow-hidden rounded-[10px] border border-neutral-200 bg-[var(--surface-panel)] pb-2.5 dark:border-neutral-700"
    :style="{ boxShadow: `inset 4px 0 0 ${ink}` }"
    :aria-label="`${channelLabel}: Other peaks`"
    data-other-peaks-card
  >
    <div class="flex min-h-[50px] flex-wrap items-center gap-x-3.5 gap-y-1 border-b border-neutral-100 py-1.5 pl-[18px] pr-3.5 dark:border-neutral-800">
      <span
        class="inline-flex h-[22px] items-center rounded-[5px] px-2 text-[12px] font-bold text-white"
        :style="{ backgroundColor: ink }"
        >{{ channelLabel }}</span
      >
      <span v-if="frame" class="flex flex-col leading-tight" title="What every dBc on this card is measured against.">
        <span class="text-[11px] text-neutral-500 dark:text-neutral-400">Fundamental</span>
        <span class="whitespace-nowrap font-mono">
          <span class="text-[14px] font-semibold">{{ frame.fundamentalFreqHz.toFixed(1) }}</span>
          <span class="text-[11px] text-neutral-400"> Hz </span>
          <span class="text-[13px] font-semibold text-neutral-600 dark:text-neutral-300">{{ fixed(frame.fundamentalDbv, 2) }}</span>
          <span class="text-[11px] text-neutral-400"> dBV</span>
        </span>
      </span>
      <span v-if="summary.largest" class="h-7 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />
      <span v-if="summary.largest" class="flex flex-col leading-tight" :title="rowTitle(summary.largest)" data-other-peaks-largest>
        <span class="text-[11px] text-neutral-500 dark:text-neutral-400">Largest other peak</span>
        <span class="whitespace-nowrap font-mono">
          <span class="text-[14px] font-semibold" :style="{ color: colorOf(summary.largest) }">{{ summary.largest.freqHz.toFixed(1) }}</span>
          <span class="text-[11px] text-neutral-400"> Hz </span>
          <span class="text-[13px] font-semibold text-neutral-600 dark:text-neutral-300">{{ fixed(summary.largest.dbc, 1) }}</span>
          <span class="text-[11px] text-neutral-400"> dBc</span>
        </span>
      </span>
      <span v-if="summary.sfdrDb !== null" class="h-7 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />
      <span
        v-else-if="summary.noTone"
        class="text-[11.5px] text-amber-600 dark:text-amber-400"
        title="The fundamental the analyzer found is not the loudest line here, so every dBc on this card is against a noise bin, not a tone. Play the generator on this input to read it."
        data-other-peaks-no-tone
        >dBc is against noise, not a tone</span
      >
      <span
        v-if="summary.sfdrDb !== null"
        class="flex flex-col leading-tight"
        :title="`Spurious-free dynamic range: the fundamental over the largest line in the spectrum, harmonics included. Here that line is ${summary.sfdrIsHarmonic ? 'a harmonic' : 'one of these peaks'}.`"
        data-other-peaks-sfdr
      >
        <span class="text-[11px] text-neutral-500 dark:text-neutral-400">SFDR{{ summary.sfdrIsHarmonic ? ' · set by a harmonic' : '' }}</span>
        <span class="whitespace-nowrap font-mono">
          <span class="text-[15px] font-semibold">{{ fixed(summary.sfdrDb, 1) }}</span>
          <span class="text-[11px] text-neutral-400"> dB</span>
        </span>
      </span>
      <span class="text-[11.5px] text-neutral-400 dark:text-neutral-500" data-other-peaks-summary>{{ summary.line }}</span>
    </div>

    <template v-if="rows.length">
      <div class="pl-[18px] pr-3.5">
        <svg
          :viewBox="`0 0 ${W} ${H}`"
          class="block h-auto w-full max-w-[600px]"
          role="img"
          :aria-label="`${channelLabel}: other peaks against frequency, relative to the fundamental`"
          data-other-peaks-chart
        >
          <g v-for="t in yTicks" :key="`y${t}`">
            <path :d="`M${PLOT_LEFT} ${yFor(t)} H${PLOT_RIGHT}`" class="stroke-slate-100 dark:stroke-neutral-800" />
            <text :x="PLOT_LEFT - 5" :y="yFor(t) + 3.5" text-anchor="end" font-size="9.5" font-weight="500" class="fill-slate-400 font-mono">{{ t > 0 ? `+${t}` : t === 0 ? '0' : `−${-t}` }}</text>
          </g>
          <g v-for="t in xTicks" :key="`x${t.hz}`">
            <path :d="`M${xFor(t.hz)} ${PLOT_TOP} V${PLOT_BOTTOM}`" class="stroke-slate-100 dark:stroke-neutral-800" />
            <text :x="xFor(t.hz)" :y="H - 6" text-anchor="middle" font-size="9.5" font-weight="500" class="fill-slate-400 font-mono">{{ t.label }}</text>
          </g>
          <g v-if="f0 !== null && f0 > 0">
            <path :d="`M${xFor(f0)} ${PLOT_TOP} V${PLOT_BOTTOM}`" :stroke="ink" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
            <text :x="xFor(f0) + 3" :y="PLOT_TOP + 8" font-size="9.5" font-weight="600" :fill="ink" class="font-mono">f0</text>
          </g>
          <g v-for="r in stems" :key="r.rank">
            <path :d="`M${xFor(r.freqHz)} ${PLOT_BOTTOM} V${yFor(r.dbc)}`" :stroke="colorOf(r)" stroke-width="2" />
            <circle :cx="xFor(r.freqHz)" :cy="yFor(r.dbc)" r="3.2" :fill="colorOf(r)">
              <title>#{{ r.rank }} · {{ r.freqHz.toFixed(1) }} Hz · {{ fixed(r.dbc, 1) }} dBc{{ r.what ? ` · ${r.what}` : '' }}</title>
            </circle>
          </g>
        </svg>
      </div>

      <div class="overflow-x-auto pl-3.5 pr-2.5">
        <table :class="PEAK_TABLE_CLASS" class="border-collapse">
          <thead>
            <tr class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              <th
                class="whitespace-nowrap px-2 py-1 text-left font-semibold"
                :class="PEAK_TABLE_COLUMN_CLASS"
                title="The peak's place in the strongest-first ranking Show top selected on."
              >#</th>
              <th class="whitespace-nowrap px-2 py-1 text-right font-semibold" :class="PEAK_TABLE_COLUMN_CLASS">
                <PeakSortHeader label="Frequency" column="frequency" :sort="otherPeaksSort" @sort="onSort" />
              </th>
              <th class="whitespace-nowrap px-2 py-1 text-right font-semibold" :class="PEAK_TABLE_COLUMN_CLASS">
                <PeakSortHeader label="Level" column="level" :sort="otherPeaksSort" @sort="onSort" />
              </th>
              <th class="whitespace-nowrap px-2 py-1 text-right font-semibold" :class="PEAK_TABLE_COLUMN_CLASS">
                <PeakSortHeader :label="unitHeading(harmonicsUnit)" column="dbc" :sort="otherPeaksSort" @sort="onSort" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in sortedRows"
              :key="row.rank"
              class="border-t border-neutral-100 dark:border-neutral-800"
              :title="rowTitle(row)"
              :data-other-peak-kind="row.kind"
            >
              <td class="whitespace-nowrap px-2 py-1 text-left">
                <span class="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" :style="{ background: colorOf(row) }" aria-hidden="true" />
                <span class="font-mono text-[12.5px] text-neutral-400 dark:text-neutral-500">{{ row.rank }}</span>
              </td>
              <td class="whitespace-nowrap px-2 py-1 text-right font-mono">
                <span class="text-[13px] font-semibold">{{ row.freqHz.toFixed(1) }}</span>
                <span class="text-[11px] text-neutral-400"> Hz</span>
                <span v-if="row.what" class="block text-[11px]" :style="{ color: colorOf(row) }">{{ row.what }}</span>
              </td>
              <td class="whitespace-nowrap px-2 py-1 text-right font-mono">
                <span class="text-[13px] font-semibold">{{ fixed(row.dbv, 2) }}</span>
                <span class="text-[11px] text-neutral-400"> dBV</span>
              </td>
              <td class="whitespace-nowrap px-2 py-1 text-right font-mono">
                <!-- The level bar needs room beside the figure in a quarter-width column: shown from a card
                     of 36rem, where the column is 144 px -- as on the Harmonics card. -->
                <span class="mr-2 hidden h-[5px] w-[56px] rounded-[3px] bg-[var(--surface-track)] align-middle @[36rem]:inline-block" aria-hidden="true">
                  <span
                    class="block h-full rounded-[3px]"
                    :style="{ width: `${Math.max(3, 100 * barFraction(row.dbc - topDbc, bottomDbc - topDbc))}%`, background: colorOf(row) }"
                  />
                </span>
                <span class="text-[13px] font-semibold">{{ otherPeakUnitCell(row, harmonicsUnit).value }}</span>
                <span class="text-[11px] text-neutral-400">{{ ` ${otherPeakUnitCell(row, harmonicsUnit).unit}` }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <div v-else class="px-[18px] text-xs text-neutral-400 dark:text-neutral-600">{{ frame ? 'No other peaks found.' : 'Waiting for data…' }}</div>
  </section>
</template>
