<script lang="ts">
import { ref } from 'vue'

/**
 * Whether a fit below an octave's filter limit is shown as that limit ("< 22.6 ms") or as a plain
 * dash. Module-level, so it survives the tab being switched or the panel moved into a window, and
 * reset by a reload: a display preference about one table, not a setting of the measurement.
 */
const showFilterLimited = ref(true)
</script>

<script setup lang="ts">
/**
 * The impulse screen's Acoustics tab: the step response's readings and the energy decay's, broadband
 * and per octave, of the first run on screen — the live one, or the first ticked History item where
 * nothing is live. Its figures come from measurements/impulseAnalysis.ts, which the card's chips and
 * the report print too.
 *
 * <p>Laid out as Joost's design of 2026-12-14 ("Impulse response · Measurement + Acoustics tabs"):
 * the step and the decay as two cards side by side, each with a small plot of what its figures were
 * read from — drawn from the step trace and the Schroeder curve the server returned, never from the
 * figures (measurements/acousticsPlots.ts) — and the By-octave table turned so the bands are columns
 * and a figure reads across the spectrum. Every dash says why: under the figure on a card, as its
 * title in the table.</p>
 */
import { computed, nextTick, watch } from 'vue'
import type { EnergyDecayJson, StepResponseJson } from '../api/client'
import { PLOT_AREA, PLOT_HEIGHT, PLOT_WIDTH, X_LABEL_Y, energyPlot, rangeBar, stepPlot } from '../measurements/acousticsPlots'
import {
  type AnalysisRow,
  type EnergyCell,
  acousticsTable,
  energyBandColumns,
  energyReadingRows,
  formatTime,
  stepReadingRows,
  toCsv,
  toTsv,
} from '../measurements/impulseAnalysis'
import { downloadBlob, safeFileName } from '../report/download'
import { splitUnit } from '../response/format'
import CollapsibleSection from './CollapsibleSection.vue'
import ToggleSwitch from './ToggleSwitch.vue'

const props = defineProps<{
  step: StepResponseJson | null
  energy: EnergyDecayJson | null
  /** Which run these are of — the CSV's file name. */
  subject: string | null
  error: string | null
}>()

const stepRows = computed(() => stepReadingRows(props.step))

/** The card's order, two to a row: the fits, then where the decay sits, then the ratios. */
const ENERGY_ORDER = ['T30', 'T20', 'EDT', 'Centre time', 'Decay range', 'C50', 'D50', 'C80']
const energyRows = computed(() => {
  const rows = energyReadingRows(props.energy)
  return ENERGY_ORDER.map((label) => rows.find((row) => row.label === label)).filter((row): row is AnalysisRow => !!row)
})
const columns = computed(() => energyBandColumns(props.energy))

const step = computed(() => stepPlot(props.step, formatTime))
const decay = computed(() => energyPlot(props.energy?.broadband, (db) => `${db.toFixed(1)} dB`))

/** A figure split into its number and its unit; a dash stays whole. */
function parts(row: AnalysisRow): { value: string; unit: string; dash: boolean } {
  const text = row.figure ?? row.value
  if (text === '—') return { value: '—', unit: '', dash: true }
  const { value, unit } = splitUnit(text)
  return { value: value.replace(/^-/, '−'), unit, dash: false }
}

const BAND_ROWS: { key: 'edt' | 't20' | 't30' | 'c80' | 'range'; label: string; range: string; title: string }[] = [
  { key: 'edt', label: 'EDT', range: '0…−10 dB', title: 'Early decay time: the first 10 dB, extrapolated to 60. Needs 20 dB of range.' },
  { key: 't20', label: 'T20', range: '−5…−25 dB', title: '−5 to −25 dB, extrapolated to 60. Needs 35 dB of range.' },
  { key: 't30', label: 'T30', range: '−5…−35 dB', title: '−5 to −35 dB, extrapolated to 60. Needs 45 dB of range.' },
  { key: 'c80', label: 'C80', range: '', title: 'The first 80 ms over the rest.' },
  {
    key: 'range',
    label: 'Decay range',
    range: 'needs 35 / 45 dB',
    title: 'How far the band falls before it meets its own noise floor. The bar marks 35 dB (T20) and 45 dB (T30).',
  },
]

function cell(column: (typeof columns.value)[number], key: (typeof BAND_ROWS)[number]['key']): EnergyCell {
  return column[key]
}

const r = (value: number) => `r ${value.toFixed(2)}`

// ---- Copy and CSV -----------------------------------------------------------------------------

const copied = ref<'copied' | 'manual' | null>(null)
const manualText = ref('')
const textarea = ref<HTMLTextAreaElement | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null
const hasFigures = computed(() => stepRows.value.length > 0 || energyRows.value.length > 0)

// A copy box left open over a new run would hold the previous run's figures under this one's.
watch(
  () => [props.step, props.energy],
  () => {
    copied.value = null
    manualText.value = ''
  },
)

/**
 * Copy, with the same fallback as the transfer-function panel: the in-app Browser pane refuses
 * clipboard writes, so on refusal the text is put in a box below and selected, and the tab says so —
 * never a success that did not happen.
 */
async function copy() {
  const text = toTsv(acousticsTable(props.step, props.energy))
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
  const csv = toCsv(acousticsTable(props.step, props.energy))
  downloadBlob(new Blob([csv], { type: 'text/csv' }), `${safeFileName(props.subject ?? 'impulse response')} acoustics.csv`)
}

const toolButton =
  'h-[26px] rounded-md border border-neutral-200 bg-[var(--surface-panel)] px-2.5 text-[12px] text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'
const cardClass = 'flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-neutral-200 dark:border-neutral-800'
const cardHeader =
  'flex h-[38px] items-center gap-2 border-b border-neutral-100 bg-[var(--surface-control)] px-3 dark:border-neutral-800'
const hatched =
  'inline-flex h-[22px] items-center rounded-[5px] border border-neutral-200 bg-[repeating-linear-gradient(135deg,#f1f5f9_0_4px,#f8fafc_4px_8px)] px-[7px] font-mono text-[11.5px] text-neutral-500 dark:border-neutral-700 dark:bg-[repeating-linear-gradient(135deg,#23272e_0_4px,#1b1e23_4px_8px)] dark:text-neutral-400'
const rPill =
  'inline-flex h-[18px] items-center whitespace-nowrap rounded-full bg-[var(--kind-amber-chip-bg)] px-1.5 font-sans text-[10.5px] font-semibold text-[var(--kind-amber-chip-fg)]'
const dashClass = 'font-mono text-neutral-300 dark:text-neutral-600'
</script>

<template>
  <CollapsibleSection title="Acoustics" icon="waveform" tone="violet">
    <template #header-right>
      <span class="mr-1.5 flex items-center gap-1.5">
        <span v-if="copied === 'copied'" class="text-[11.5px] text-green-700 dark:text-green-400">Copied</span>
        <button type="button" :class="toolButton" :disabled="!hasFigures" title="Copy every figure on this tab, tab-separated" @click="copy">
          Copy
        </button>
        <button type="button" :class="toolButton" :disabled="!hasFigures" title="Download every figure on this tab as CSV" @click="downloadCsv">
          CSV
        </button>
      </span>
    </template>

    <div class="@container flex flex-col gap-3">
      <p v-if="error" class="text-[12px] text-red-600 dark:text-red-400">{{ error }}</p>
      <p v-else-if="!props.step && !props.energy" class="text-[12px] text-neutral-500 dark:text-neutral-400">
        Nothing to read yet: measure an impulse response, or tick a stored one in History.
      </p>
      <template v-else>
        <template v-if="copied === 'manual'">
          <p class="text-[12px] text-amber-700 dark:text-amber-400">
            This window will not write to the clipboard — the figures are selected below, so copy them by hand.
          </p>
          <textarea
            ref="textarea"
            :value="manualText"
            readonly
            rows="6"
            spellcheck="false"
            class="w-full resize-y rounded-lg border border-neutral-300 p-2 font-mono text-[11px] leading-4 dark:border-neutral-700"
          />
        </template>

        <div class="grid gap-3 @5xl:grid-cols-2">
          <!-- Step response -->
          <section :class="cardClass" data-step-readings>
            <div :class="cardHeader">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--kind-blue-chip-bg)] text-[var(--kind-blue-chip-fg)]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 20L21 4M3 20h18M3 20V4" />
                </svg>
              </span>
              <h3 class="m-0 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">Step response</h3>
              <span class="truncate text-[11.5px] text-neutral-400 dark:text-neutral-500">from the integrated impulse</span>
            </div>
            <div class="@container">
              <div class="flex flex-col gap-3.5 p-3 @lg:flex-row">
                <p v-if="stepRows.length === 0" class="flex-1 text-[12px] text-neutral-500 dark:text-neutral-400">
                  No step response for this run.
                </p>
                <dl v-else class="m-0 grid min-w-0 flex-1 grid-cols-2 content-start gap-x-4 gap-y-3">
                  <div v-for="row in stepRows" :key="row.label" class="flex min-w-0 flex-col gap-0.5" :title="row.title">
                    <dt class="text-[11.5px] text-neutral-500 dark:text-neutral-400">{{ row.label }}</dt>
                    <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                      <template v-if="parts(row).dash"><span :class="dashClass" class="text-[16px]">—</span></template>
                      <template v-else>
                        <span class="font-mono text-[16px] font-semibold text-neutral-900 dark:text-neutral-100">{{ parts(row).value }}</span>
                        <span v-if="parts(row).unit" class="font-mono text-[11.5px] text-neutral-400 dark:text-neutral-500">{{ parts(row).unit }}</span>
                        <span
                          v-if="row.pill"
                          class="inline-flex h-[18px] items-center whitespace-nowrap rounded-full bg-neutral-100 px-1.5 text-[10.5px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                        >{{ row.pill }}</span>
                      </template>
                    </dd>
                    <span v-if="row.note" class="text-[11px] text-neutral-400 dark:text-neutral-500">{{ row.note }}</span>
                  </div>
                </dl>
                <figure v-if="step" class="m-0 flex w-full max-w-[300px] flex-none flex-col gap-0.5 @lg:w-[clamp(220px,50%,300px)]" data-step-plot>
                  <figcaption class="text-[10.5px] text-neutral-400 dark:text-neutral-500">
                    Step, normalised to the settled level<template v-if="step.inverted"> (inverted: {{ stepRows[0]?.value }})</template> · {{ step.unit }}
                  </figcaption>
                  <svg
                    class="block h-auto w-full"
                    :viewBox="`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`"
                    role="img"
                    aria-label="Normalised step response with the 10–90 % rise time, the overshoot and the settling band marked"
                  >
                    <template v-for="tick in step.yTicks" :key="`y${tick.label}`">
                      <path :d="`M${PLOT_AREA.left} ${tick.at} H${PLOT_AREA.right}`" class="stroke-neutral-100 dark:stroke-neutral-800" />
                      <text :x="PLOT_AREA.left - 5" :y="tick.at + 3.5" text-anchor="end" class="fill-neutral-400 font-mono text-[9.5px] font-medium dark:fill-neutral-500">{{ tick.label }}</text>
                    </template>
                    <rect
                      :x="PLOT_AREA.left"
                      :y="step.settleBand.top"
                      :width="PLOT_AREA.right - PLOT_AREA.left"
                      :height="Math.max(1, step.settleBand.bottom - step.settleBand.top)"
                      class="fill-green-100 dark:fill-green-900/40"
                    />
                    <template v-if="step.overshoot">
                      <path :d="`M${PLOT_AREA.left} ${step.overshoot.y} H${PLOT_AREA.right}`" class="stroke-amber-500" stroke-dasharray="3 3" />
                      <text :x="PLOT_AREA.right" :y="step.overshoot.y - 4" text-anchor="end" class="fill-amber-700 text-[9.5px] font-semibold dark:fill-amber-400">{{ step.overshoot.label }}</text>
                    </template>
                    <template v-if="step.rise">
                      <path
                        :d="`M${step.rise.x10} ${PLOT_AREA.bottom} V${step.rise.y10} M${step.rise.x90} ${PLOT_AREA.bottom} V${step.rise.y90}`"
                        class="stroke-blue-600 dark:stroke-blue-400"
                        stroke-dasharray="2 2"
                      />
                      <path :d="`M${step.rise.x10} ${step.rise.yBracket} H${step.rise.x90}`" class="stroke-blue-600 dark:stroke-blue-400" stroke-width="1.5" />
                      <text
                        :x="Math.min(PLOT_AREA.right - 20, Math.max(PLOT_AREA.left + 20, (step.rise.x10 + step.rise.x90) / 2))"
                        :y="step.rise.yBracket - 4"
                        text-anchor="middle"
                        class="fill-blue-700 text-[9.5px] font-semibold dark:fill-blue-300"
                      >{{ step.rise.label }}</text>
                    </template>
                    <path v-if="step.envelope" :d="step.envelope" class="fill-neutral-300/60 dark:fill-neutral-600/50" />
                    <path :d="step.path" fill="none" class="stroke-neutral-900 dark:stroke-neutral-100" stroke-width="1.5" stroke-linejoin="round" />
                    <text
                      v-for="tick in step.xTicks"
                      :key="`x${tick.label}`"
                      :x="tick.at"
                      :y="X_LABEL_Y"
                      text-anchor="middle"
                      class="fill-neutral-400 font-mono text-[9.5px] font-medium dark:fill-neutral-500"
                    >{{ tick.label }}</text>
                  </svg>
                </figure>
              </div>
            </div>
          </section>

          <!-- Energy decay -->
          <section :class="cardClass" data-energy-readings>
            <div :class="cardHeader">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--kind-violet-chip-bg)] text-[var(--kind-violet-chip-fg)]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 18l6-4 4 2 8-6M3 14l6-4 4 2 8-6M3 10l6-4 4 2 8-6" />
                </svg>
              </span>
              <h3 class="m-0 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">Energy decay</h3>
              <span class="truncate text-[11.5px] text-neutral-400 dark:text-neutral-500">broadband · Schroeder integral</span>
            </div>
            <div class="@container">
              <div class="flex flex-col gap-3.5 p-3 @lg:flex-row">
                <p v-if="energyRows.length === 0" class="flex-1 text-[12px] text-neutral-500 dark:text-neutral-400">
                  No energy decay for this run.
                </p>
                <dl v-else class="m-0 grid min-w-0 flex-1 grid-cols-2 content-start gap-x-4 gap-y-3">
                  <div v-for="row in energyRows" :key="row.label" class="flex min-w-0 flex-col gap-0.5" :title="row.title">
                    <dt class="text-[11.5px] text-neutral-500 dark:text-neutral-400">{{ row.label }}</dt>
                    <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                      <template v-if="parts(row).dash"><span :class="dashClass" class="text-[16px]">—</span></template>
                      <template v-else>
                        <span
                          class="font-mono text-[16px] font-semibold"
                          :class="row.muted ? 'text-neutral-500 dark:text-neutral-400' : 'text-neutral-900 dark:text-neutral-100'"
                        >{{ parts(row).value }}</span>
                        <span v-if="parts(row).unit" class="font-mono text-[11.5px] text-neutral-400 dark:text-neutral-500">{{ parts(row).unit }}</span>
                        <span v-if="row.r !== undefined" :class="rPill">{{ r(row.r) }}</span>
                      </template>
                    </dd>
                    <span v-if="row.note" class="text-[11px] text-neutral-400 dark:text-neutral-500">{{ row.note }}</span>
                  </div>
                </dl>
                <figure v-if="decay" class="m-0 flex w-full max-w-[300px] flex-none flex-col gap-0.5 @lg:w-[clamp(220px,50%,300px)]" data-energy-plot>
                  <figcaption class="text-[10.5px] text-neutral-400 dark:text-neutral-500">Energy decay (Schroeder), dB</figcaption>
                  <svg
                    class="block h-auto w-full"
                    :viewBox="`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`"
                    role="img"
                    aria-label="Energy decay curve with the T20 and T30 fit ranges and the noise floor"
                  >
                    <template v-for="tick in decay.yTicks" :key="`y${tick.label}`">
                      <path :d="`M${PLOT_AREA.left} ${tick.at} H${PLOT_AREA.right}`" class="stroke-neutral-100 dark:stroke-neutral-800" />
                      <text :x="PLOT_AREA.left - 5" :y="tick.at + 3.5" text-anchor="end" class="fill-neutral-400 font-mono text-[9.5px] font-medium dark:fill-neutral-500">{{ tick.label }}</text>
                    </template>
                    <template v-if="decay.t30">
                      <rect
                        :x="PLOT_AREA.left"
                        :y="decay.t30.top"
                        :width="PLOT_AREA.right - PLOT_AREA.left"
                        :height="decay.t30.bottom - decay.t30.top"
                        class="fill-violet-100/60 dark:fill-violet-500/10"
                      />
                      <text :x="PLOT_AREA.right - 2" :y="decay.t30.bottom - 3" text-anchor="end" class="fill-violet-600 text-[9.5px] font-medium dark:fill-violet-300">T30 fit −5…−35</text>
                    </template>
                    <template v-if="decay.t20">
                      <rect
                        :x="PLOT_AREA.left"
                        :y="decay.t20.top"
                        :width="PLOT_AREA.right - PLOT_AREA.left"
                        :height="decay.t20.bottom - decay.t20.top"
                        class="fill-violet-200/70 dark:fill-violet-500/20"
                      />
                      <text :x="PLOT_AREA.right - 2" :y="decay.t20.bottom - 4" text-anchor="end" class="fill-violet-700 text-[9.5px] font-semibold dark:fill-violet-200">T20 fit −5…−25</text>
                    </template>
                    <template v-if="decay.floor">
                      <path :d="`M${PLOT_AREA.left} ${decay.floor.y} H${PLOT_AREA.right}`" class="stroke-neutral-400 dark:stroke-neutral-500" stroke-dasharray="4 3" />
                      <text :x="PLOT_AREA.left + 6" :y="decay.floor.y - 4" class="fill-neutral-500 text-[9.5px] font-medium dark:fill-neutral-400">{{ decay.floor.label }}</text>
                    </template>
                    <path :d="decay.path" fill="none" class="stroke-violet-600 dark:stroke-violet-400" stroke-width="1.8" stroke-linejoin="round" />
                    <text
                      v-for="tick in decay.xTicks"
                      :key="`x${tick.label}`"
                      :x="tick.at"
                      :y="X_LABEL_Y"
                      text-anchor="middle"
                      class="fill-neutral-400 font-mono text-[9.5px] font-medium dark:fill-neutral-500"
                    >{{ tick.label }}</text>
                    <text :x="PLOT_AREA.right" :y="X_LABEL_Y + 7" text-anchor="end" class="fill-neutral-400 text-[9.5px] font-medium dark:fill-neutral-500">{{ decay.unit }}</text>
                  </svg>
                </figure>
              </div>
            </div>
          </section>
        </div>

        <!-- By octave, turned: the bands are columns, the figures rows. -->
        <section v-if="columns.length > 0" :class="cardClass" data-energy-bands>
          <div class="flex h-9 items-center gap-2 border-b border-neutral-100 bg-[var(--surface-control)] px-3 dark:border-neutral-800">
            <h3 class="m-0 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">By octave</h3>
            <span class="truncate text-[11.5px] text-neutral-400 dark:text-neutral-500">octave filters on the impulse · broadband for reference</span>
            <span class="flex-1"></span>
            <ToggleSwitch
              v-model="showFilterLimited"
              class="!w-auto shrink-0"
              title="Show a fit below its octave's filter limit as that limit, rather than as a dash"
            >Show filter-limited values</ToggleSwitch>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse tabular-nums">
              <thead>
                <tr>
                  <th class="px-2 py-1.5"></th>
                  <th
                    v-for="(column, i) in columns"
                    :key="column.band"
                    class="whitespace-nowrap px-2 py-1.5 text-center text-[11.5px] font-semibold"
                    :class="i === 0
                      ? 'border-x border-violet-100 bg-violet-50 text-violet-700 dark:border-violet-500/20 dark:bg-violet-500/5 dark:text-violet-300'
                      : 'text-neutral-500 dark:text-neutral-400'"
                  >{{ column.band }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in BAND_ROWS" :key="row.key" class="border-t border-neutral-100 dark:border-neutral-800">
                  <td class="whitespace-nowrap px-2 py-[5px] text-[12.5px] text-neutral-800 dark:text-neutral-200" :title="row.title">
                    {{ row.label }}<span v-if="row.range" class="ml-1 text-[11px] text-neutral-400 dark:text-neutral-500">{{ row.range }}</span>
                  </td>
                  <td
                    v-for="(column, i) in columns"
                    :key="column.band"
                    class="whitespace-nowrap px-2 py-[5px] text-center align-middle"
                    :class="i === 0 ? 'border-x border-violet-100 bg-violet-50 dark:border-violet-500/20 dark:bg-violet-500/5' : ''"
                  >
                    <template v-for="c in [cell(column, row.key)]" :key="c.kind">
                      <span v-if="c.kind === 'dash'" :class="dashClass" class="text-[13px]" :title="c.title">—</span>
                      <template v-else-if="c.kind === 'limited'">
                        <span v-if="showFilterLimited" :class="hatched" :title="c.title">{{ c.text }}</span>
                        <span v-else :class="dashClass" class="text-[13px]" :title="`${c.text}: ${c.title}`">—</span>
                      </template>
                      <span v-else-if="c.kind === 'figure'" class="inline-flex items-baseline gap-1">
                        <span class="font-mono text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{{ c.value.replace(/^-/, '−') }}</span>
                        <span class="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">{{ c.unit }}</span>
                        <span v-if="c.r !== null" :class="rPill" class="self-center">{{ r(c.r) }}</span>
                      </span>
                      <span v-else class="inline-flex flex-col items-center gap-0.5" :title="`${c.value} dB of decay before the noise floor`">
                        <span class="font-mono text-[12px] font-semibold text-neutral-900 dark:text-neutral-100">
                          {{ c.value }} <span class="text-[10.5px] font-normal text-neutral-400 dark:text-neutral-500">{{ c.unit }}</span>
                        </span>
                        <span class="relative block h-[5px] w-16 overflow-hidden rounded-[3px] bg-neutral-200 dark:bg-neutral-700">
                          <span
                            class="absolute inset-y-0 left-0"
                            :class="c.db >= 35 ? 'bg-green-600 dark:bg-green-500' : 'bg-amber-500'"
                            :style="{ width: `${rangeBar(c.db).fill * 100}%` }"
                          ></span>
                          <span class="absolute inset-y-0 w-px bg-neutral-900 dark:bg-neutral-100" :style="{ left: `${rangeBar(c.db).t20Mark * 100}%` }"></span>
                          <span class="absolute inset-y-0 w-px bg-neutral-900 dark:bg-neutral-100" :style="{ left: `${rangeBar(c.db).t30Mark * 100}%` }"></span>
                        </span>
                      </span>
                    </template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div v-if="columns.length > 0" class="flex flex-wrap gap-x-[18px] gap-y-1.5 text-[11.5px] text-neutral-500 dark:text-neutral-400" data-energy-legend>
          <span class="inline-flex items-center gap-1.5">
            <span :class="hatched">&lt; x</span>
            <span>faster than this octave’s filter can show (bandwidth × time &gt; 16): the value is the filter, not the DUT</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span :class="dashClass" class="text-[13px]">—</span>
            <span>not enough decay range: T20 needs 35 dB above the noise, T30 45 dB — hover a dash for why</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span :class="rPill">r 0.94</span>
            <span>fit quality of the line through the decay; below 0.95 read with care</span>
          </span>
          <span>Octaves the stimulus did not reach are left out.</span>
        </div>
      </template>
    </div>
  </CollapsibleSection>
</template>
