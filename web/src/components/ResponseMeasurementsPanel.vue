<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { ResponsePhaseKindName, ResponseView } from '../api/client'
import type { ResponseBandwidthView, ResponseTrace } from '../composables/useFrequencyResponse'
import { useBandwidthReference } from '../composables/useBandwidthReference'
import { usePanelHost, useHostResizeObserver } from '../composables/usePanelHost'
import { formatBandwidth, formatCorner, formatDb, formatDelay, formatHz, formatRatio, splitUnit } from '../response/format'
import {
  delayReadings,
  delayResponseTrace,
  peakLabel as peakLabelFor,
  primaryResponseTrace,
  referenceLabel as referenceLabelFor,
} from '../response/measurements'
import {
  BAND_PLOT_BOX,
  BAND_PLOT_HEIGHT,
  bandwidthPlot,
  delayEdge,
  delayEdgeNote,
  measurementsTable,
  octaveSpan,
  referenceNote,
} from '../response/measurementsTab'
import { toCsv, toTsv } from '../measurements/impulseAnalysis'
import { downloadBlob, safeFileName } from '../report/download'
import BandwidthReferenceControls from './BandwidthReferenceControls.vue'
import CollapsibleSection from './CollapsibleSection.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import {
  channelMatchDb,
  deviationReadings,
  targetActive,
  targetReadingRows,
  type ResponseTargetSettings,
} from '../response/target'
import { useAppTheme } from '../composables/useAppTheme'
import { bandwidthColor, type BandwidthMarker } from '../charts/bandwidthColors'

/**
 * The frequency response's Measurements tab, laid out to Joost's design of 2026-12-14: the reference
 * as one sentence, a Bandwidth card with a small log plot of the bands and their table, and the
 * level and delay readings as two cards beside it. The arithmetic is response/measurementsTab.ts and
 * the wording response/measurements.ts, which the report reads too.
 */
const props = defineProps<{
  traces: ResponseTrace[]
  view: ResponseView
  showLeft: boolean
  /** What phase the run measured — decides which curve the delay rows are read from, as on the chart. */
  phaseKind: ResponsePhaseKindName
  /** Which measurement the reference controls apply their change to. */
  stepped: boolean
  /** The target curve in force on the chart (response/target.ts); its readings get a card here. */
  target?: ResponseTargetSettings | null
  /**
   * The right input's curve is on the chart — what makes the left − right row mean something. With the
   * right input as the reference, or as the generator's own loopback, it is not a second channel of
   * the DUT, and a "channel matching" against it would be the DUT's whole response.
   */
  showRight?: boolean
  /** The open measurement's name — the CSV's file name. */
  subject?: string | null
}>()

const showOneDb = defineModel<boolean>('showOneDb', { required: true })
const showThreeDb = defineModel<boolean>('showThreeDb', { required: true })

const trace = computed<ResponseTrace | null>(() => primaryResponseTrace(props.traces, props.view, props.showLeft))
const peakLabel = computed(() => peakLabelFor(props.view))
const referenceLabel = computed(() => (trace.value ? referenceLabelFor(trace.value) : null))

// The delay rows read the curve the chart draws its delay from, at the same band the corners and
// the drive target use -- so "at the reference" means the same place in every row of this tab. The
// band comes from the shared store because the trace carries only the mode that was applied.
const { bandwidthReferenceLowHz, bandwidthReferenceHighHz } = useBandwidthReference()
const referenceBand = computed(() => ({ lowHz: bandwidthReferenceLowHz.value, highHz: bandwidthReferenceHighHz.value }))
const delayTrace = computed(() => delayResponseTrace(props.traces, props.view, props.showLeft, props.phaseKind))
const delays = computed(() => (delayTrace.value ? delayReadings(delayTrace.value, referenceBand.value) : null))
const delaySuffix = computed(() => (props.phaseKind === 'ChannelDifference' ? ' diff.' : ''))
const minEdge = computed(() => (delayTrace.value && delays.value ? delayEdge(delayTrace.value, delays.value.groupDelayMin) : null))
const maxEdge = computed(() => (delayTrace.value && delays.value ? delayEdge(delayTrace.value, delays.value.groupDelayMax) : null))
const edgeNotes = computed(() => {
  const notes: { label: string; text: string }[] = []
  const d = delays.value
  if (!d) return notes
  if (maxEdge.value && d.groupDelayMax) notes.push({ label: 'GD maximum', text: delayEdgeNote('', maxEdge.value, d.groupDelayMax.freqHz) })
  if (minEdge.value && d.groupDelayMin) notes.push({ label: 'GD minimum', text: delayEdgeNote('', minEdge.value, d.groupDelayMin.freqHz) })
  return notes
})

// The deviation from the target, of the same curve the corners are read off, in the wording the
// report prints (targetReadingRows). The left − right row only where both inputs are curves of
// their own — on the level view, with the right input not the reference.
const targetRows = computed(() => {
  const target = props.target ?? null
  if (!target || !targetActive(target)) return []
  const left = props.traces.find((t) => t.kind === 'Left') ?? null
  const right = props.traces.find((t) => t.kind === 'Right') ?? null
  const match = props.view === 'Dbv' && props.showLeft && props.showRight ? channelMatchDb(left, right, target) : null
  return targetReadingRows(deviationReadings(trace.value, target), target, match)
})

// The colour each band's row and bar are drawn in — the chart's own dashed markers, so the table, the
// plot and the chart name the same curve the same way.
const { isDark } = useAppTheme()
function bandColor(marker: BandwidthMarker): string {
  return bandwidthColor(marker, isDark.value)
}

// The plot is laid out in the card's own pixels rather than scaled from a fixed view box, so its
// labels stay 10 px at any width. Observed in whichever window the tab is in.
const plotBox = ref<HTMLElement | null>(null)
const plotWidth = ref(0)
const host = usePanelHost()
useHostResizeObserver(host, plotBox, () => {
  plotWidth.value = Math.floor(plotBox.value?.clientWidth ?? 0)
})
const plot = computed(() => (trace.value ? bandwidthPlot(trace.value, plotWidth.value, referenceBand.value) : null))

interface BandRow {
  marker: BandwidthMarker
  name: string
  title: string
  band: ResponseBandwidthView
}
const bandRows = computed<BandRow[]>(() =>
  trace.value
    ? [
        {
          marker: 'oneDb',
          name: '±1 dB',
          title:
            'Where the response stays within 1 dB of the reference, above it as well as below — a flatness figure. A downward-only search would walk straight up through a resonance without stopping.',
          band: trace.value.oneDb,
        },
        {
          marker: 'threeDb',
          name: '−3 dB',
          title:
            'Where the response has fallen 3 dB below the reference — a roll-off figure, so it is one-sided by convention and can lie beyond a resonance in the band.',
          band: trace.value.threeDb,
        },
      ]
    : [],
)

const parts = (text: string) => splitUnit(text)

// Copy and CSV, in the tab strip. Copy has the transfer-function panel's fallback: the in-app Browser
// pane refuses clipboard writes, so on refusal the text is put in a box below and selected.
const copied = ref<'copied' | 'manual' | null>(null)
const manualText = ref('')
const textarea = ref<HTMLTextAreaElement | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null
watch(trace, () => {
  copied.value = null
  manualText.value = ''
})
function table(): string[][] {
  return trace.value ? measurementsTable(trace.value, props.view, delays.value, delaySuffix.value, referenceBand.value) : []
}
async function copy() {
  const text = toTsv(table())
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
  downloadBlob(new Blob([toCsv(table())], { type: 'text/csv' }), `${safeFileName(props.subject ?? 'frequency response')} measurements.csv`)
}

const toolButton =
  'h-[26px] rounded-md border border-neutral-200 bg-[var(--surface-panel)] px-2.5 text-[12px] text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'
const cardClass = 'flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-neutral-200 dark:border-neutral-800'
const cardHeader =
  'flex h-9 shrink-0 items-center gap-2 border-b border-neutral-100 bg-[var(--surface-control)] px-3 dark:border-neutral-800'
const rowClass = 'grid grid-cols-[118px_minmax(0,1fr)] items-baseline gap-2 border-t border-neutral-100 py-1.5 first:border-t-0 dark:border-neutral-800'
const labelClass = 'text-[12px] text-neutral-500 dark:text-neutral-400'
const valueClass = 'font-mono text-[15px] font-semibold text-neutral-900 dark:text-neutral-100'
const unitClass = 'font-mono text-[11px] text-neutral-400 dark:text-neutral-500'
const noteClass = 'text-[11.5px] text-neutral-400 dark:text-neutral-500'
const negative = (s: number | null | undefined) => s !== null && s !== undefined && Number.isFinite(s) && s < 0
</script>

<template>
  <CollapsibleSection title="Measurements">
    <template #header-right>
      <span class="mr-1.5 flex items-center gap-1.5">
        <span v-if="copied === 'copied'" class="text-[11.5px] text-green-700 dark:text-green-400">Copied</span>
        <button type="button" :class="toolButton" :disabled="!trace" title="Copy every figure on this tab, tab-separated" @click="copy">Copy</button>
        <button type="button" :class="toolButton" :disabled="!trace" title="Download every figure on this tab as CSV" @click="downloadCsv">CSV</button>
      </span>
    </template>

    <div class="@container flex flex-col gap-3 text-[12.5px] tabular-nums">
      <!-- The reference the corners are measured down from, as one sentence: changing it re-finds the
           corners on the curves already on screen (see BandwidthReferenceControls). -->
      <BandwidthReferenceControls :stepped="stepped" :reference-db="trace?.referenceDb ?? null" />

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

      <p v-if="!trace" class="text-[12px] text-neutral-500 dark:text-neutral-400">Nothing measured yet.</p>

      <div v-else class="flex flex-col gap-3 @4xl:flex-row @4xl:items-stretch">
        <!-- Bandwidth: the bands drawn against the measured band, then their table. -->
        <section :class="cardClass" class="@4xl:flex-[1.35]" data-bandwidth-card>
          <div :class="cardHeader">
            <h3 class="m-0 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">Bandwidth</h3>
            <span class="truncate text-[11.5px] text-neutral-400 dark:text-neutral-500">corners relative to the reference</span>
          </div>

          <div ref="plotBox" class="px-3 pt-2 pb-1">
            <svg
              v-if="plot"
              :width="plot.width"
              :height="BAND_PLOT_HEIGHT"
              :viewBox="`0 0 ${plot.width} ${BAND_PLOT_HEIGHT}`"
              class="block"
              role="img"
              aria-label="The −3 dB and ±1 dB bands against the measured band, the reference band and the peak"
              data-band-plot
            >
              <rect
                :x="plot.measured.x0"
                :y="BAND_PLOT_BOX.top"
                :width="Math.max(1, plot.measured.x1 - plot.measured.x0)"
                :height="BAND_PLOT_BOX.bottom - BAND_PLOT_BOX.top"
                rx="4"
                class="fill-green-500/[0.07] stroke-green-300 dark:fill-green-400/10 dark:stroke-green-800"
                stroke-dasharray="4 3"
              />
              <text
                :x="plot.measured.x0 + 6"
                :y="plot.measured.labelY"
                class="fill-green-700 text-[10px] font-semibold dark:fill-green-400"
              >{{ plot.measured.label }}</text>
              <template v-if="plot.reference">
                <rect
                  :x="plot.reference.x0"
                  :y="BAND_PLOT_BOX.top"
                  :width="Math.max(1, plot.reference.x1 - plot.reference.x0)"
                  :height="BAND_PLOT_BOX.bottom - BAND_PLOT_BOX.top"
                  class="fill-blue-600/[0.07] dark:fill-blue-400/10"
                />
                <text
                  :x="(plot.reference.x0 + plot.reference.x1) / 2"
                  :y="BAND_PLOT_BOX.bottom - 2"
                  text-anchor="middle"
                  class="fill-blue-700 text-[9.5px] font-semibold dark:fill-blue-300"
                >ref</text>
              </template>
              <template v-for="bar in plot.bars" :key="bar.marker">
                <path :d="`M${bar.x0} ${bar.y} H${bar.x1}`" :stroke="bandColor(bar.marker)" stroke-width="6" stroke-linecap="round" stroke-opacity="0.85" />
                <path v-if="!bar.lowClamped" :d="`M${bar.x0} ${bar.y - 8} V${bar.y + 8}`" :stroke="bandColor(bar.marker)" stroke-width="1.5" />
                <path v-if="!bar.highClamped" :d="`M${bar.x1} ${bar.y - 8} V${bar.y + 8}`" :stroke="bandColor(bar.marker)" stroke-width="1.5" />
                <text :x="bar.x0 - 5" :y="bar.y + 4" text-anchor="end" :fill="bandColor(bar.marker)" class="font-mono text-[10px] font-semibold">{{ bar.lowLabel }}</text>
                <text
                  :x="bar.highInside ? bar.x1 - 5 : bar.x1 + 5"
                  :y="bar.highInside ? bar.y - 6 : bar.y + 4"
                  :text-anchor="bar.highInside ? 'end' : 'start'"
                  :fill="bandColor(bar.marker)"
                  class="font-mono text-[10px] font-semibold"
                >{{ bar.highLabel }}</text>
              </template>
              <template v-if="plot.peak">
                <path :d="`M${plot.peak.x} 26 V${BAND_PLOT_BOX.bottom}`" class="stroke-neutral-900 dark:stroke-neutral-100" stroke-dasharray="2 2" />
                <text
                  :x="plot.peak.anchor === 'start' ? plot.peak.x + 4 : plot.peak.x - 4"
                  y="20"
                  :text-anchor="plot.peak.anchor"
                  class="fill-neutral-900 font-mono text-[9.5px] font-semibold dark:fill-neutral-100"
                >{{ plot.peak.label }}</text>
              </template>
              <path :d="`M${plot.axisX0 - 16} ${plot.axisY} H${plot.axisX1 + 16}`" class="stroke-neutral-300 dark:stroke-neutral-700" />
              <template v-for="(tick, i) in plot.ticks" :key="tick.label">
                <path :d="`M${tick.x} ${plot.axisY} v4`" class="stroke-neutral-400 dark:stroke-neutral-500" />
                <text
                  :x="tick.x"
                  :y="plot.axisY + 16"
                  :text-anchor="i === plot.ticks.length - 1 ? 'end' : 'middle'"
                  class="fill-neutral-400 font-mono text-[9.5px] font-medium dark:fill-neutral-500"
                >{{ tick.label }}</text>
              </template>
            </svg>
          </div>

          <div class="overflow-x-auto px-0.5 pb-1.5">
            <table class="w-full border-collapse">
              <thead>
                <tr class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  <th class="px-2.5 py-1 text-left font-semibold">Band</th>
                  <th class="px-2.5 py-1 text-right font-semibold">f low</th>
                  <th class="px-2.5 py-1 text-right font-semibold">f high</th>
                  <th class="px-2.5 py-1 text-right font-semibold">Width</th>
                  <th class="px-2.5 py-1 text-right font-semibold">Span</th>
                  <th class="px-2.5 py-1 text-center font-semibold">On chart</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in bandRows" :key="row.marker" class="border-t border-neutral-100 dark:border-neutral-800" :data-band="row.marker">
                  <td class="whitespace-nowrap px-2.5 py-1 text-left" :title="row.title">
                    <span class="inline-flex items-center gap-2 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                      <svg width="18" height="8" aria-hidden="true"><path d="M1 4h16" :stroke="bandColor(row.marker)" stroke-width="2.4" stroke-dasharray="4 3" /></svg>
                      {{ row.name }}
                    </span>
                  </td>
                  <td
                    v-for="text in [
                      formatCorner(row.band.lowerHz, row.band.lowerClamped, 'lower'),
                      formatCorner(row.band.upperHz, row.band.upperClamped, 'upper'),
                      formatBandwidth(row.band),
                    ]"
                    :key="text"
                    class="whitespace-nowrap px-2.5 py-1 text-right"
                  >
                    <span :class="valueClass">{{ parts(text).value }}</span>
                    <span v-if="parts(text).unit" :class="unitClass" class="ml-1">{{ parts(text).unit }}</span>
                  </td>
                  <td class="whitespace-nowrap px-2.5 py-1 text-right font-mono text-[12.5px] text-neutral-600 dark:text-neutral-300">
                    {{ octaveSpan(row.band) }}
                  </td>
                  <td class="px-2.5 py-1">
                    <div class="mx-auto w-[52px]">
                      <ToggleSwitch
                        :model-value="row.marker === 'oneDb' ? showOneDb : showThreeDb"
                        :title="`Draw the ${row.name} markers on the chart`"
                        @update:model-value="row.marker === 'oneDb' ? (showOneDb = $event) : (showThreeDb = $event)"
                      >
                        <span class="sr-only">Draw the {{ row.name }} markers on the chart</span>
                      </ToggleSwitch>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="flex flex-col gap-1.5 px-3 pb-2.5 empty:hidden">
            <p v-if="trace.referenceFellBackToPeak" class="rounded-md bg-amber-50 px-2 py-1.5 text-[11.5px] leading-snug text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              The reference band lies outside the measured range, so these corners are referenced to the
              peak instead. Move the band inside the sweep, or set the reference to Peak deliberately.
            </p>
            <p
              v-if="trace.threeDb.lowerClamped || trace.threeDb.upperClamped || trace.oneDb.lowerClamped || trace.oneDb.upperClamped"
              class="text-[11.5px] leading-snug text-neutral-500 dark:text-neutral-400"
            >
              A corner marked &lt; or &gt; was never reached inside the measured band — that is where the
              search stopped, not where the response rolls off.
            </p>
          </div>
        </section>

        <div class="flex min-w-0 flex-col gap-3 @4xl:flex-1">
          <!-- Level -->
          <section :class="cardClass" data-level-card>
            <div :class="cardHeader">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-[var(--kind-violet-chip-bg)] text-[var(--kind-violet-chip-fg)]">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
                </svg>
              </span>
              <h3 class="m-0 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">Level</h3>
            </div>
            <dl class="m-0 px-3 pb-2 pt-0.5">
              <div :class="rowClass">
                <dt :class="labelClass">{{ peakLabel }}</dt>
                <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                  <span :class="valueClass">{{ parts(formatDb(trace.peakDb)).value }}</span>
                  <span :class="unitClass">{{ parts(formatDb(trace.peakDb)).unit }}</span>
                  <span :class="noteClass">{{ formatRatio(trace.peakDb).replace(' x', ' ×') }}</span>
                </dd>
              </div>
              <div :class="rowClass">
                <dt :class="labelClass">Peak at</dt>
                <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                  <span :class="valueClass">{{ parts(formatHz(trace.peakFreqHz)).value }}</span>
                  <span :class="unitClass">{{ parts(formatHz(trace.peakFreqHz)).unit }}</span>
                </dd>
              </div>
              <div v-if="referenceLabel" :class="rowClass">
                <dt :class="labelClass">Reference</dt>
                <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                  <template v-if="trace.referenceDb === null"><span :class="valueClass">—</span></template>
                  <template v-else>
                    <span :class="valueClass">{{ parts(formatDb(trace.referenceDb)).value }}</span>
                    <span :class="unitClass">{{ parts(formatDb(trace.referenceDb)).unit }}</span>
                  </template>
                  <span :class="noteClass">{{ referenceNote(trace, referenceLabel, referenceBand) }}</span>
                </dd>
              </div>
            </dl>
          </section>

          <!-- Delay, from the curve the chart's delay series is drawn from: at the reference band (or
               the peak, under a peak reference), then the extremes over the whole measured band. -->
          <section v-if="delays" :class="cardClass" data-delay-card>
            <div :class="cardHeader">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-[var(--kind-teal-chip-bg)] text-[var(--kind-teal-chip-fg)]">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2" />
                </svg>
              </span>
              <h3 class="m-0 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">Delay</h3>
            </div>
            <p v-if="!delays.recorded" class="px-3 py-2 text-[12px] text-neutral-500 dark:text-neutral-400">
              Delay was not recorded for this stored result; measure it again to get the delay curves.
            </p>
            <dl v-else class="m-0 px-3 pb-2 pt-0.5">
              <div :class="rowClass">
                <dt
                  :class="labelClass"
                  title="Group delay, −dφ/df, as the median over the reference band — the same band the corners are measured from. Under a peak reference, at the peak."
                >Group delay{{ delaySuffix }}</dt>
                <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                  <span :class="valueClass">{{ parts(formatDelay(delays.groupDelayAtReferenceS)).value }}</span>
                  <span :class="unitClass">{{ parts(formatDelay(delays.groupDelayAtReferenceS)).unit }}</span>
                  <span :class="noteClass">at the reference</span>
                </dd>
              </div>
              <div :class="rowClass">
                <dt
                  :class="labelClass"
                  title="Phase delay, −φ/(360·f), over the same band. Referenced so that the phase at the band sits inside ±180°, so an inverting DUT reads half a period."
                >Phase delay{{ delaySuffix }}</dt>
                <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                  <span :class="valueClass">{{ parts(formatDelay(delays.phaseDelayAtReferenceS)).value }}</span>
                  <span :class="unitClass">{{ parts(formatDelay(delays.phaseDelayAtReferenceS)).unit }}</span>
                  <span :class="noteClass">at the reference</span>
                </dd>
              </div>
              <div
                v-for="extreme in [
                  { label: 'GD minimum', at: delays.groupDelayMin, edge: minEdge, title: 'The smallest group delay anywhere in the measured band, and where. A negative group delay is a lead: the curve is excess delay against the generated sweep, or a channel difference.' },
                  { label: 'GD maximum', at: delays.groupDelayMax, edge: maxEdge, title: 'The largest group delay anywhere in the measured band, and where — on an amplifier, usually at the low-frequency corner.' },
                ]"
                :key="extreme.label"
                :class="rowClass"
              >
                <dt :class="labelClass" :title="extreme.title">{{ extreme.label }}</dt>
                <dd class="m-0 inline-flex flex-wrap items-baseline gap-1.5">
                  <span :class="[valueClass, negative(extreme.at?.s) ? '!text-red-700 dark:!text-red-400' : '']">{{ parts(formatDelay(extreme.at?.s)).value }}</span>
                  <span :class="unitClass">{{ parts(formatDelay(extreme.at?.s)).unit }}</span>
                  <span
                    v-if="extreme.edge"
                    class="inline-flex h-[17px] items-center self-center whitespace-nowrap rounded bg-amber-100 px-1.5 text-[10px] font-bold text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"
                    :title="`At the ${extreme.edge} end of the measured band`"
                  >edge</span>
                  <span v-if="extreme.at" :class="noteClass">at {{ formatHz(extreme.at.freqHz) }}</span>
                </dd>
              </div>
              <p
                v-for="note in edgeNotes"
                :key="note.label"
                class="mt-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-[11.5px] leading-snug text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                data-edge-note
              >
                <b>{{ note.label }}</b>{{ note.text }}
              </p>
            </dl>
          </section>

          <!-- Against the target set on the Display rail's Target curve section, in the report's own
               wording. The corners stay those of the measured curve, which a target does not change. -->
          <section v-if="targetRows.length > 0" :class="cardClass" data-target-readings>
            <div :class="cardHeader">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-[var(--kind-teal-chip-bg)] text-[var(--kind-teal-chip-fg)]">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 12h18M7 8c2 0 3 8 5 8s3-8 5-8" />
                </svg>
              </span>
              <h3 class="m-0 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">Deviation from target</h3>
            </div>
            <dl class="m-0 px-3 pb-2 pt-0.5">
              <div v-for="row in targetRows" :key="row.label" :class="rowClass">
                <dt :class="labelClass">{{ row.label }}</dt>
                <dd
                  class="m-0 text-[12.5px] text-neutral-900 dark:text-neutral-100"
                  :class="row.label === 'Verdict' ? (row.value.startsWith('Pass') ? 'font-semibold !text-emerald-700 dark:!text-emerald-400' : 'font-semibold !text-red-600 dark:!text-red-400') : ''"
                >
                  {{ row.value }}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  </CollapsibleSection>
</template>
