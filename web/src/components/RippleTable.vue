<script setup lang="ts">
/**
 * The FFT screen's Ripple tab (design: docs/design/FFT · Ripple and Dynamic range tabs, 2026-12-18):
 * power-supply rejection read off the mains lines of two inputs, one on the DUT's output and one on
 * its supply rail through a probe. A strip with the two settings the reading needs -- which input is
 * the rail, and the probe's ratio, both stored with the measurement (useChartDisplay) -- three
 * headline cards, the lines as paired rail and output stems with the PSRR between them, and a table
 * of the lines that carry ripple. Every rule is in ripple/psrr.ts; this draws it.
 */
import { computed, ref } from 'vue'
import type { MainsLinesFrame } from '../streaming/protocol'
import SegmentedToggle from './SegmentedToggle.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import {
  clampRippleDivider,
  dividerDb,
  headlineRow,
  largestOutputRow,
  missingMessage,
  PSRR_BAR_FULL_DB,
  quietLinesNote,
  rectificationNote,
  rippleReading,
  rippleStateNote,
  shownRippleRows,
  unresolvedMessage,
  vrmsText,
  worstRow,
  type RippleRow,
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

// The tab's own colours, by role and not by channel: the rail is red and the output blue whichever
// input each is on, the cards, stems and columns all saying the same thing.
const RAIL = '#dc2626'
const OUTPUT = '#2563eb'
const PSRR = '#0891b2'

const reading = computed(() =>
  rippleReading(props.mainsLines, rippleSupplyChannel.value, rippleDivider.value, props.toneFreqsHz),
)
const worst = computed(() => worstRow(reading.value))
const railLargest = computed(() => headlineRow(reading.value))
const outputLargest = computed(() => largestOutputRow(reading.value))
const note = computed(() => rectificationNote(reading.value))
const quietNote = computed(() => quietLinesNote(reading.value))

// Whether the table lists the lines without ripple as well. A view of the reading, not a setting of
// the measurement, so it is not stored.
const showQuiet = ref(false)
const tableRows = computed(() => shownRippleRows(reading.value, showQuiet.value))

const outputLetter = computed(() => (rippleSupplyChannel.value === 0 ? 'R' : 'L'))
const railLetter = computed(() => (rippleSupplyChannel.value === 0 ? 'L' : 'R'))
const outputName = computed(() => (rippleSupplyChannel.value === 0 ? 'Right' : 'Left'))

const hasRipple = (row: RippleRow) => row.state === 'ok' || row.state === 'bound'
const psrrText = (row: RippleRow) => `${row.state === 'bound' ? '≥ ' : ''}${row.psrrDb.toFixed(1)}`
const dbvText = (dbv: number) => (Number.isFinite(dbv) ? dbv.toFixed(1).replace('-', '−') : '—')

// ---- The stem chart: every line on a fixed dBV axis, 0 at the top. ----
const W = 760
const H = 230
const LEFT = 50
const RIGHT = 746
const TOP = 14
const BOTTOM = 200
const bottomDbv = computed(() => {
  if (reading.value.kind !== 'rows') return -150
  const levels = reading.value.rows.flatMap((r) => [r.railDbv, r.outputDbv]).filter(Number.isFinite)
  return Math.floor(Math.min(-150, ...levels) / 30) * 30
})
const topDbv = computed(() => {
  if (reading.value.kind !== 'rows') return 0
  const levels = reading.value.rows.map((r) => r.railDbv).filter(Number.isFinite)
  return Math.max(0, Math.ceil(Math.max(0, ...levels) / 30) * 30)
})
const yFor = (dbv: number) => {
  const clamped = Math.min(topDbv.value, Math.max(bottomDbv.value, dbv))
  return TOP + ((BOTTOM - TOP) * (topDbv.value - clamped)) / (topDbv.value - bottomDbv.value)
}
const ticks = computed(() => {
  const out: number[] = []
  for (let v = topDbv.value; v >= bottomDbv.value; v -= 30) out.push(v)
  return out
})
const stems = computed(() => {
  if (reading.value.kind !== 'rows') return []
  const rows = reading.value.rows
  const pitch = (RIGHT - LEFT) / Math.max(1, rows.length)
  return rows.map((row, i) => {
    const cx = LEFT + pitch * (i + 0.5)
    return { row, cx, railY: yFor(row.railDbv), outY: yFor(row.outputDbv), ripple: hasRipple(row) }
  })
})

// A draft while typing, the clamp on commit. This tab re-renders on every frame while running, and
// a bare `:value` is re-stamped on each render (the useNumberDrafts rule in CLAUDE.md).
const drafts = useNumberDrafts()

function onDividerChange(event: Event) {
  drafts.end('divider')
  const input = event.target as HTMLInputElement
  const next = clampRippleDivider(Number(input.value))
  rippleDivider.value = next
  input.value = String(next)
}

const card = 'flex min-w-0 flex-1 flex-col gap-[3px] rounded-[10px] border border-neutral-200 bg-[var(--surface-panel)] px-3 py-2.5 dark:border-neutral-700'
</script>

<template>
  <div class="@container flex flex-col gap-3" data-ripple-tab>
    <div
      class="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[9px] border border-neutral-200 bg-[var(--surface-control)] px-3 py-2 text-[12px] text-neutral-500 dark:border-neutral-700 dark:text-neutral-400"
    >
      <span>Rail probe on</span>
      <div class="w-[120px]">
        <SegmentedToggle v-model="rippleSupplyChannel" :options="SUPPLY_OPTIONS" group-label="Rail probe on" />
      </div>
      <span>output on</span>
      <span
        class="inline-flex h-[22px] items-center rounded-[5px] px-2 text-[11.5px] font-bold text-white"
        :style="{ backgroundColor: OUTPUT }"
        >{{ outputName }}</span
      >
      <span class="h-5 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />
      <label
        class="flex items-center gap-2"
        title="The probe between the rail and the input, N for N:1 — 10 for a 10:1 divider, 1 for a direct connection. The rail's lines are read this much larger than the input sees them. If the divider is already entered as the external input gain, put 1 here."
      >
        <span>Probe ratio</span>
        <span class="inline-flex h-7 w-[90px] items-center gap-1 rounded-[7px] border border-neutral-300 bg-[var(--surface-panel)] px-2 dark:border-neutral-600">
          <input
            type="number"
            step="1"
            :value="drafts.show('divider', rippleDivider)"
            class="min-w-0 flex-1 border-none bg-transparent p-0 font-mono text-[12.5px] text-neutral-900 outline-none dark:text-neutral-100"
            data-ripple-divider
            @input="drafts.type('divider', $event)"
            @change="onDividerChange"
            @blur="drafts.end('divider')"
          />
          <span class="text-[11px] text-neutral-400">: 1</span>
        </span>
      </label>
      <span class="font-mono">+{{ dividerDb(rippleDivider).toFixed(1) }} dB added to the rail</span>
      <span class="flex-1" />
      <span v-if="note" class="text-[11.5px] text-neutral-400" data-ripple-rectification>{{ note }}</span>
    </div>

    <p v-if="reading.kind === 'unresolved'" class="text-xs text-amber-700 dark:text-amber-400" data-ripple-message>
      {{ unresolvedMessage(reading) }}
    </p>
    <p v-else-if="reading.kind === 'missing'" class="text-xs text-neutral-500 dark:text-neutral-400" data-ripple-message>
      {{ missingMessage(reading, rippleSupplyChannel) }}
    </p>
    <template v-else>
      <p v-if="!worst" class="text-xs text-neutral-500 dark:text-neutral-400" data-ripple-message>
        The rail carries no mains line above its noise floor, so there is no ripple to reject. Check the probe is on the rail, or raise the FFT size.
      </p>

      <div v-if="worst && railLargest && outputLargest" class="flex flex-wrap gap-2.5" data-ripple-headline>
        <div :class="card" :style="{ boxShadow: `inset 4px 0 0 ${PSRR}` }" :title="rippleStateNote(worst.state) || undefined">
          <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">PSRR, worst line</span>
          <span class="whitespace-nowrap font-mono">
            <span class="text-[28px] font-semibold text-cyan-700 dark:text-cyan-400">{{ psrrText(worst) }}</span>
            <span class="text-[12px] text-neutral-400"> dB</span>
          </span>
          <span class="text-[11px] text-neutral-400">
            at {{ worst.freqHz.toFixed(0) }} Hz{{ worst === railLargest ? ' — the rail’s largest line' : '' }}
          </span>
        </div>
        <div :class="card" :style="{ boxShadow: `inset 4px 0 0 ${RAIL}` }">
          <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Rail ripple, largest</span>
          <span class="whitespace-nowrap font-mono">
            <span class="text-[22px] font-semibold text-red-700 dark:text-red-400">{{ dbvText(railLargest.railDbv) }}</span>
            <span class="text-[11px] text-neutral-400"> dBV</span>
          </span>
          <span class="text-[11px] text-neutral-400">
            ≈ {{ vrmsText(railLargest.railDbv) }} at {{ railLargest.freqHz.toFixed(0) }} Hz{{
              rippleDivider > 1 ? ` (after the ${rippleDivider} : 1 probe)` : ''
            }}
          </span>
        </div>
        <div :class="card" :style="{ boxShadow: `inset 4px 0 0 ${OUTPUT}` }">
          <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Output ripple, largest</span>
          <span class="whitespace-nowrap font-mono">
            <span class="text-[22px] font-semibold text-blue-700 dark:text-blue-400">{{ dbvText(outputLargest.outputDbv) }}</span>
            <span class="text-[11px] text-neutral-400"> dBV</span>
          </span>
          <span class="text-[11px] text-neutral-400">≈ {{ vrmsText(outputLargest.outputDbv) }} at {{ outputLargest.freqHz.toFixed(0) }} Hz</span>
        </div>
      </div>

      <div class="grid items-start gap-3 @5xl:grid-cols-[minmax(0,760px)_minmax(0,1fr)]">
        <div class="rounded-[10px] border border-neutral-200 bg-[var(--surface-panel)] px-2.5 py-2 dark:border-neutral-700">
          <div class="flex flex-wrap gap-3.5 pb-1 pl-1 text-[11.5px] text-neutral-500 dark:text-neutral-400">
            <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm" :style="{ background: RAIL }" />rail</span>
            <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm" :style="{ background: OUTPUT }" />output</span>
            <span class="text-cyan-700 dark:text-cyan-400">↕ PSRR (dB)</span>
            <span class="text-neutral-300 dark:text-neutral-600">pale = no ripple on the rail</span>
          </div>
          <svg
            :viewBox="`0 0 ${W} ${H}`"
            class="block h-auto w-full"
            role="img"
            aria-label="Rail and output ripple lines at multiples of the mains frequency, with PSRR between them"
            data-ripple-chart
          >
            <g v-for="t in ticks" :key="t">
              <path :d="`M${LEFT} ${yFor(t)} H${RIGHT}`" class="stroke-slate-100 dark:stroke-neutral-800" />
              <text :x="LEFT - 6" :y="yFor(t) + 3.5" text-anchor="end" font-size="9.5" font-weight="500" class="fill-slate-400 font-mono">{{ t === 0 ? '0' : t > 0 ? `+${t}` : `−${-t}` }}</text>
            </g>
            <g v-for="s in stems" :key="s.row.order">
              <text
                :x="s.cx"
                :y="H - 12"
                text-anchor="middle"
                font-size="10"
                font-weight="600"
                class="font-mono"
                :class="s.ripple ? 'fill-slate-600 dark:fill-neutral-300' : 'fill-slate-300 dark:fill-neutral-600'"
                >{{ s.row.freqHz.toFixed(0) }}</text
              >
              <path :d="`M${s.cx - 5} ${BOTTOM} V${s.railY}`" :stroke="s.ripple ? RAIL : '#fecaca'" stroke-width="5">
                <title>Rail {{ s.row.freqHz.toFixed(0) }} Hz: {{ dbvText(s.row.railDbv) }} dBV</title>
              </path>
              <path :d="`M${s.cx + 5} ${BOTTOM} V${s.outY}`" :stroke="s.ripple ? OUTPUT : '#bfdbfe'" stroke-width="5">
                <title>Output {{ s.row.freqHz.toFixed(0) }} Hz: {{ dbvText(s.row.outputDbv) }} dBV</title>
              </path>
              <template v-if="s.ripple">
                <path :d="`M${s.cx + 14} ${s.railY} V${s.outY}`" :stroke="PSRR" stroke-width="1.2" />
                <path :d="`M${s.cx + 11} ${s.railY} h6 M${s.cx + 11} ${s.outY} h6`" :stroke="PSRR" stroke-width="1.2" />
                <text :x="s.cx + 18" :y="(s.railY + s.outY) / 2 + 3.5" font-size="10" font-weight="700" class="fill-cyan-700 font-mono dark:fill-cyan-400">{{ psrrText(s.row) }}</text>
              </template>
            </g>
            <text :x="RIGHT" :y="H - 1" text-anchor="end" font-size="9.5" font-weight="500" class="fill-slate-400">Hz</text>
            <text :x="LEFT" y="10" text-anchor="end" font-size="9.5" font-weight="500" class="fill-slate-400">dBV</text>
          </svg>
        </div>

        <div class="min-w-0 rounded-[10px] border border-neutral-200 bg-[var(--surface-panel)] px-1 pb-2 pt-1.5 dark:border-neutral-700">
          <div class="overflow-x-auto">
            <table class="w-full border-collapse">
              <thead>
                <tr class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  <th class="whitespace-nowrap px-2.5 py-[5px] text-left font-semibold" title="The multiple of the mains frequency.">Line</th>
                  <th class="whitespace-nowrap px-2.5 py-[5px] text-right font-semibold" title="The supply input's line times the probe ratio: the rail itself.">Rail · {{ railLetter }}</th>
                  <th class="whitespace-nowrap px-2.5 py-[5px] text-right font-semibold">Output · {{ outputLetter }}</th>
                  <th class="whitespace-nowrap px-2.5 py-[5px] text-right font-semibold" title="The rail's line over the output's.">PSRR</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in tableRows"
                  :key="row.order"
                  class="border-t border-neutral-100 font-mono dark:border-neutral-800"
                  :class="hasRipple(row) ? '' : 'text-neutral-400 dark:text-neutral-600'"
                  :title="rippleStateNote(row.state) || undefined"
                  :data-ripple-state="row.state"
                >
                  <td class="whitespace-nowrap px-2.5 py-[5px] text-left">
                    <span class="text-[13px] font-semibold">{{ row.freqHz.toFixed(0) }}</span><span class="text-[11px] text-neutral-400"> Hz</span>
                  </td>
                  <td class="whitespace-nowrap px-2.5 py-[5px] text-right">
                    <span class="text-[13px] font-semibold" :class="hasRipple(row) ? 'text-red-700 dark:text-red-400' : ''">{{ dbvText(row.railDbv) }}</span><span class="text-[11px] text-neutral-400"> dBV</span>
                  </td>
                  <td class="whitespace-nowrap px-2.5 py-[5px] text-right">
                    <span class="text-[13px] font-semibold" :class="hasRipple(row) ? 'text-blue-700 dark:text-blue-400' : ''">{{ dbvText(row.outputDbv) }}</span><span class="text-[11px] text-neutral-400"> dBV</span>
                  </td>
                  <td class="whitespace-nowrap px-2.5 py-[5px] text-right">
                    <template v-if="hasRipple(row)">
                      <span class="mr-2 inline-block h-1.5 w-[90px] rounded-[3px] bg-cyan-50 align-middle dark:bg-cyan-950/50" aria-hidden="true">
                        <span class="block h-full rounded-[3px]" :style="{ width: `${Math.min(100, Math.max(3, (100 * row.psrrDb) / PSRR_BAR_FULL_DB))}%`, background: PSRR }" />
                      </span>
                      <span class="text-[13px] font-semibold text-cyan-700 dark:text-cyan-400">{{ psrrText(row) }}</span><span class="text-[11px] text-neutral-400"> dB</span>
                    </template>
                    <span v-else class="font-sans text-[11.5px]">{{ row.state === 'tone' ? 'tone' : 'no ripple' }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="quietNote" class="flex flex-wrap items-center gap-2 px-2.5 pt-2 text-[11.5px] text-neutral-400">
            <div class="w-auto">
              <ToggleSwitch v-model="showQuiet">Show lines without ripple</ToggleSwitch>
            </div>
            <span>{{ quietNote }}</span>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
