<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InputNoiseCurves } from '../api/client'
import { formatBand } from '../inputNoise/readings'
import {
  NOISE_UNITS,
  floorBanner,
  gainFactorText,
  gainRatioText,
  isLowGain,
  looksLikeReference,
  noiseSections,
  warningWithoutFloorNote,
  type NoiseUnits,
} from '../inputNoise/summary'
import MtBanner from './MtBanner.vue'
import MtCard from './MtCard.vue'
import MtChannel from './MtChannel.vue'

/**
 * The input-referred noise Measurements tab (design of 2026-12-16): one panel per input side by
 * side, each with its gain in the header and its rows grouped -- at the output (measured), referred
 * to the input (output ÷ gain), S/N -- in one main unit chosen by a Units switch. A figure the
 * analyzer's floor set is marked as the limit it is (≤, and ≥ on the S/N that follows from it), a
 * gain too low to be a DUT says so in red above the figures it inflates, and a banner leads when
 * any column sat at the floor. Every figure is the one `inputNoise/readings.ts` words for the chips
 * and the report; `inputNoise/summary.ts` decides how this tab writes and marks them.
 */
const props = defineProps<{
  /** The curves the tab is read off: the live run's, else the first stored run drawn. */
  curves: InputNoiseCurves | null
  /** The stored result those curves are, when they are not the live run's. */
  storedName: string | null
  bandLowHz: number
  bandHighHz: number
  nominalInputMv: number
  warning: string | null
  /** Whether the chart already draws the analyzer's floor, so the banner's button is not offered for nothing. */
  floorShown?: boolean
}>()

const emit = defineEmits<{
  /** Draw the analyzer's floor on the chart. */
  (e: 'show-floor'): void
}>()

const units = ref<NoiseUnits>('all')
const UNIT_LABELS: Record<NoiseUnits, string> = { V: 'V', dBV: 'dBV', dBu: 'dBu', all: 'All' }

const left = computed(() => props.curves?.left?.readings ?? null)
const right = computed(() => props.curves?.right?.readings ?? null)
const banner = computed(() => floorBanner(props.curves))
const shownWarning = computed(() => (banner.value ? warningWithoutFloorNote(props.warning) : props.warning))

interface Panel {
  channel: 'left' | 'right'
  readings: NonNullable<typeof left.value>
}
const panels = computed<Panel[]>(() => {
  const out: Panel[] = []
  if (left.value) out.push({ channel: 'left', readings: left.value })
  if (right.value) out.push({ channel: 'right', readings: right.value })
  return out
})

const view = computed(() =>
  panels.value.map((p) => {
    const other = p.channel === 'left' ? right.value : left.value
    const gain = p.readings.gainAt1kDb
    const atFloor = (p.readings.columnsNearFloor ?? 0) > 0
    return {
      channel: p.channel,
      gain: gain == null ? '—' : gain.toFixed(2) === '-0.00' ? '0.00' : gain.toFixed(2).replace('-', '−'),
      ratio: gainRatioText(gain),
      low: isLowGain(gain),
      reference: p.channel === 'right' && looksLikeReference(p.readings, other),
      columnsAtFloor: p.readings.columnsNearFloor ?? 0,
      gainText: gain == null ? '' : `${gain.toFixed(1).replace('-', '−')} dB`,
      multiplies: gainFactorText(gain) ?? '',
      sections: noiseSections(p.readings, {
        units: units.value,
        atFloor,
        band: { lowHz: props.bandLowHz, highHz: props.bandHighHz },
        nominalInputMv: props.nominalInputMv,
      }),
    }
  }),
)

const band = computed(() => formatBand(props.bandLowHz, props.bandHighHz))
</script>

<template>
  <div class="flex flex-col p-3 gap-3 text-[12.5px]" data-input-noise-measurements>
    <p v-if="panels.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">Nothing measured yet. Press Run.</p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-2">
        <p v-if="props.storedName" class="m-0 text-xs text-neutral-500 dark:text-neutral-400">{{ props.storedName }}</p>
        <span class="text-xs text-neutral-400">Quoted over {{ band }}</span>
        <div class="ml-auto inline-flex items-center gap-1.5" role="group" aria-label="Units">
          <span class="text-xs text-neutral-500 dark:text-neutral-400">Units</span>
          <span class="inline-flex overflow-hidden rounded-md border border-neutral-200 dark:border-neutral-700" style="background-color: var(--surface-control)">
            <button
              v-for="u in NOISE_UNITS"
              :key="u"
              type="button"
              class="h-6 px-2.5 text-xs font-medium"
              :class="units === u ? 'font-semibold text-neutral-900 dark:text-neutral-50' : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'"
              :style="units === u ? { backgroundColor: 'var(--surface-panel)', boxShadow: '0 0 0 1px var(--surface-track) inset' } : undefined"
              :aria-pressed="units === u"
              @click="units = u"
            >
              {{ UNIT_LABELS[u] }}
            </button>
          </span>
        </div>
      </div>

      <MtBanner v-if="banner" tone="amber" title="At the analyzer’s floor: these are upper bounds" data-input-noise-banner>
        <p class="m-0">
          {{ banner.columns }} density columns<template v-if="banner.perChannelText"> ({{ banner.perChannelText }})</template> lie within 6 dB of the analyzer’s own floor. The DUT’s noise is no more than shown;
          figures marked ≤ may be lower.
        </p>
        <template v-if="!props.floorShown" #actions>
          <button
            type="button"
            class="h-7 whitespace-nowrap rounded-[7px] border px-2.5 text-xs font-semibold"
            style="background-color: var(--surface-panel); border-color: var(--kind-amber-chip-fg); color: var(--kind-amber-chip-fg)"
            @click="emit('show-floor')"
          >
            Show floor on chart
          </button>
        </template>
      </MtBanner>
      <p v-if="shownWarning" class="m-0 text-xs text-amber-700 dark:text-amber-400">{{ shownWarning }}</p>

      <div class="grid grid-cols-[repeat(auto-fit,minmax(380px,1fr))] items-start gap-3">
        <MtCard v-for="v in view" :key="v.channel" :hue="v.channel === 'left' ? 'blue' : 'orange'" :data-input-noise-panel="v.channel">
          <template #header>
            <MtChannel :channel="v.channel" />
            <span class="whitespace-nowrap text-neutral-500 dark:text-neutral-400" title="The stage’s gain at 1 kHz, interpolated between the stepped points.">Gain at 1 kHz</span>
            <span class="whitespace-nowrap">
              <span class="font-mono text-[15px] font-semibold" :style="{ color: v.low ? 'var(--kind-red-chip-fg)' : undefined }">{{ v.gain }}</span>
              <span class="ml-[0.25em] font-mono text-[11px] text-neutral-400">dB</span>
            </span>
            <span v-if="v.ratio" class="whitespace-nowrap text-[11.5px] text-neutral-400">{{ v.ratio }}</span>
            <span v-else-if="v.reference" class="whitespace-nowrap text-[11.5px] text-neutral-400">reference input?</span>
            <span v-if="v.columnsAtFloor > 0" class="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap text-xs" style="color: var(--kind-amber-chip-fg)" :title="'Density columns within 6 dB of the analyzer’s own floor'">
              <span class="h-[5px] w-7 rounded-full" style="background-color: var(--kind-amber-chip-fg)"></span>
              {{ v.columnsAtFloor }} columns at floor
            </span>
          </template>

          <div
            v-if="v.low"
            class="-mt-2.5 -mr-3 -ml-4 border-b px-4 py-2 text-[12.5px] leading-snug"
            style="background-color: var(--kind-red-chip-bg); border-color: color-mix(in srgb, var(--kind-red-chip-fg) 25%, transparent); color: var(--kind-red-chip-fg)"
            data-input-noise-note="low-gain"
          >
            <b>Gain is {{ v.gainText }}:</b> dividing by it multiplies the output noise by about {{ v.multiplies }}×, which is why the input figures read millivolts. Is the DUT connected and passing signal on this channel?
          </div>
          <div
            v-else-if="v.reference"
            class="-mt-2.5 -mr-3 -ml-4 border-b border-neutral-100 px-4 py-2 text-[12.5px] leading-snug text-neutral-600 dark:border-neutral-800 dark:text-neutral-300"
            style="background-color: var(--surface-control)"
            data-input-noise-note="reference"
          >
            Gain 0.00 dB and output noise equal to the left’s: this channel reads the <b>analyzer’s own floor</b>, as expected when Right is the reference input.
          </div>

          <div v-for="s in v.sections" :key="s.key" class="flex flex-col">
            <div class="mb-0.5 flex items-baseline gap-2">
              <span class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">{{ s.heading }}</span>
              <span class="text-[11.5px] text-neutral-400">{{ s.sub }}</span>
            </div>
            <div
              v-for="row in s.rows"
              :key="row.key"
              class="grid grid-cols-[minmax(110px,170px)_1fr] items-baseline gap-x-3 border-t border-neutral-100 py-1.5 dark:border-neutral-800"
              :title="row.title"
            >
              <span class="flex flex-col">
                <span class="text-neutral-800 dark:text-neutral-100">{{ row.label }}</span>
                <span v-if="row.note" class="text-[11px] leading-tight text-neutral-400">{{ row.note }}</span>
              </span>
              <span v-if="row.figure" class="flex flex-wrap items-baseline gap-x-2 whitespace-nowrap">
                <span class="font-mono" :style="{ color: row.suspect ? 'var(--kind-red-chip-fg)' : undefined }">
                  <span v-if="row.bound" class="mr-0.5 text-[13px] font-semibold" style="color: var(--kind-amber-chip-fg)" :title="row.bound === '≤' ? 'At or below this: the analyzer’s floor set it' : 'At least this'">{{ row.bound }}</span>
                  <span :class="s.key === 'snr' ? 'text-[15px] font-semibold' : 'text-[15px] font-semibold'">{{ row.figure.value }}</span>
                  <span class="ml-[0.25em] text-[11px] font-normal text-neutral-400">{{ row.figure.unit }}</span>
                </span>
                <span v-if="row.figure.extra" class="font-mono text-[11.5px] text-neutral-400">{{ row.figure.extra }}</span>
              </span>
              <span v-else class="font-mono text-neutral-400">—</span>
            </div>
          </div>
        </MtCard>
      </div>
    </template>
  </div>
</template>
