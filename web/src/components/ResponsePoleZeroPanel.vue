<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ComplexPoint } from '../response/complexPlane'
import {
  CANCELLATION_SWING_DB,
  dcGainExtrapolation,
  fitRational,
  POOR_FIT_DB,
  singularityInBand,
  suggestOrder,
  type Singularity,
} from '../response/rationalFit'
import { measuredBand } from '../response/poleZeroMap'
import {
  frequencyMapLayout,
  MAP_GEOMETRY,
  MAP_HEIGHT,
  orderSummary,
  outOfBandSummary,
  rootRows,
  type RootTone,
} from '../response/poleZeroFrequencyMap'
import { formatHz } from '../response/format'
import { fitRunValue, parseFitRunValue, type FitRunKey, type FitRunOption } from '../response/fitRun'
import { useFitRun } from '../composables/useFitRun'
import CollapsibleSection from './CollapsibleSection.vue'

/**
 * The fitted pole/zero table, beside the Nyquist and Nichols views.
 *
 * Fits the *same* `ComplexPoint[]` the chart draws — windowed, sign-corrected, delay-corrected — so
 * the table can never describe a curve other than the one on screen.
 */
const props = defineProps<{
  curve: ComplexPoint[]
  /** Whether the chirp's removed delay has been put back — the display panel's own checkbox. */
  restoreDelay: boolean
  /** How much delay the estimator removed, or null when it removed none (no measured reference). */
  latencySamples: number | null
  /**
   * Every run the fit could read — the live run and each checked history item — and the one `curve`
   * is. Optional so a caller with one run need not say so; the selector shows only with two or more.
   */
  fitRuns?: FitRunOption[]
  fitRun?: FitRunKey | null
}>()

/**
 * The Fit selector writes the shared choice rather than emitting: the chart that derives `curve`
 * reads the same store, so the panel's table, the roots on the chart and the Transfer function
 * panel move together. Automatic is the empty value.
 */
const { choice: fitChoice } = useFitRun()
const fitSelectValue = computed(() => fitRunValue(fitChoice.value === null ? null : (props.fitRun ?? null)))
function onFitRunChange(event: Event) {
  fitChoice.value = parseFitRunValue((event.target as HTMLSelectElement).value)
}
const automaticLabel = computed(() => {
  const auto = props.fitRuns?.find((o) => o.key === (props.fitRun ?? null))
  return fitChoice.value === null && auto ? `Automatic — ${auto.label}` : 'Automatic'
})
/** A stored result keeps no record of the delay its chirp removed, so it cannot be put back. */
const fittingStoredRun = computed(() => typeof props.fitRun === 'number')

/**
 * The delay the fit is being asked to swallow, or null when there is none to worry about.
 *
 * Only a chirp run against a measured reference reports a latency at all, and there the rotation is
 * the DUT's own delay rather than the record's arbitrary start point — so a non-null value with the
 * box unticked is always worth saying out loud.
 */
const delayStillRemoved = computed(() =>
  !fittingStoredRun.value && !props.restoreDelay && props.latencySamples !== null ? props.latencySamples : null,
)

/** The denominator order — how many poles the model has. */
const order = defineModel<number>('order', { required: true })
/**
 * The numerator order — how many zeros — pinned separately since 2026-09-21. With one order for
 * both, an all-pole DUT (any of the four classic filters, most amplifiers below their output
 * stage) is fitted with as many zeros as poles, and the fitter spends them: measured on the
 * simulated fifth-order Butterworth, Poles = Zeros = 5 read 0.31 dB rms with three spurious zeros
 * and two right-half-plane poles, while Poles 5, Zeros 0 is the textbook answer. Auto keeps the two
 * equal, because the knee search has no way of knowing which the DUT is.
 */
const zeroOrder = defineModel<number>('zeroOrder', { required: true })
/** Follow `suggestOrder` (poles = zeros); off, both orders are pinned by hand. */
const autoOrder = defineModel<boolean>('autoOrder', { required: true })

const suggestion = computed(() => (props.curve.length >= 6 ? suggestOrder(props.curve, 8) : null))

const activeOrder = computed(() =>
  autoOrder.value ? (suggestion.value?.order ?? 2) : Math.max(1, Math.min(10, order.value)),
)

/** Never more zeros than poles: a DUT's transfer function is proper, and an improper fit is a fit of nothing physical. */
const activeZeroOrder = computed(() =>
  autoOrder.value ? activeOrder.value : Math.max(0, Math.min(activeOrder.value, zeroOrder.value)),
)

const fit = computed(() =>
  props.curve.length >= 6 ? fitRational(props.curve, activeZeroOrder.value, activeOrder.value) : null,
)

defineExpose({ fit })

/** The measured band — the only region the fit can speak for, and the map's own definition of it. */
const band = computed(() => measuredBand(props.curve))

/**
 * A root outside the measured band is an extrapolation, not a measurement: the data constrains the
 * response between the endpoints and says nothing beyond them, so a pole placed there is whatever
 * the fit needed to bend the in-band curve. Flagged rather than dropped — it is often *roughly*
 * right, and hiding it would make the model look like it had fewer components than it does.
 */
function outsideBand(s: Singularity): boolean {
  return band.value !== null && !singularityInBand(s, band.value)
}

/**
 * Non-null when the model bends below the sweep on its way to DC, in which case the DC gain is an
 * extrapolation through a corner nothing measured and is labelled as one. See
 * `dcGainExtrapolation`, which is also what keeps this out of the template: the rule is the
 * falsifiable part, and nothing in a `.vue` is testable under the node environment vitest runs in.
 */
const dcExtrapolated = computed(() => (fit.value ? dcGainExtrapolation(fit.value, band.value) : null))

/**
 * Every root the fit placed lies outside the sweep. Then the measurement has constrained no
 * component at all — it has only said the response is featureless between its endpoints — and the
 * whole table is extrapolation. Measured on a push-pull EL84 amplifier over 13 Hz–91 kHz, which is
 * flat to 0.11 dB across the audio band and whose every pole lies beyond the sweep at both ends.
 */
const allRootsOutOfBand = computed(() => {
  const roots = fit.value ? [...fit.value.poles, ...fit.value.zeros] : []
  return band.value !== null && roots.length > 0 && roots.every(outsideBand)
})

/**
 * How many of the fitted entries the sweep actually constrained, and how many are extrapolation.
 *
 * <p>Counted in <i>entries</i> — a conjugate pair is one — so the numbers match the rows below
 * rather than the map's legend, which counts roots and so says 5 where this says 3.</p>
 */
const bandSplit = computed(() => {
  const all = fit.value ? [...fit.value.poles, ...fit.value.zeros] : []
  const outside = all.filter(outsideBand).length
  return { total: all.length, outside, inside: all.length - outside }
})

/**
 * Most of the model is extrapolation — and the lever for that is the <i>order</i>, which is the one
 * thing the panel never said outright.
 *
 * <p>Reported 2026-10-06, from the first-order filter: Auto picked order 3, the table listed the
 * right pole at 2.02 kHz and three out-of-band entries, and nothing on screen suggested order 1 —
 * so the reasonable next move looked like the chart's "Hide out of band" checkbox, which does not
 * touch the fit and cannot. The existing cancellation note covers the other way a fit wastes order
 * (a pair that does nothing in band); this covers roots the band never reached.</p>
 *
 * <p>Not shown when every root is outside, which has its own note and is usually already at the
 * lowest order on offer, and not shown at parity — an order-2 fit with one in-band pair and one
 * out-of-band zero pair is an ordinary, good fit.</p>
 */
const mostlyExtrapolated = computed(
  () => !allRootsOutOfBand.value && bandSplit.value.inside > 0 && bandSplit.value.outside > bandSplit.value.inside,
)

// --- The 2026-12-06 layout (docs/design/Poles zeros): four tiles, a frequency map, the table. ---

const rows = computed(() => (fit.value ? rootRows(fit.value, band.value) : []))
const orderTile = computed(() => (fit.value ? orderSummary(fit.value) : null))
const outOfBand = computed(() => (fit.value ? outOfBandSummary(fit.value, band.value) : null))
const poorFit = computed(() => fit.value !== null && fit.value.rmsErrorDb > POOR_FIT_DB)

/** A decibel figure with a real minus sign, the way every other readout in the panel is set. */
function db(value: number, digits: number): string {
  if (!Number.isFinite(value)) return value < 0 ? '−∞' : '∞'
  return value.toFixed(digits).replace(/^-/, '−')
}

/**
 * The figure follows the panel's width rather than scaling a fixed drawing, because scaling would
 * scale the type with it. Measured on mount and by an observer; below the floor it scrolls
 * sideways instead of squashing nine decades of labels together.
 */
const MAP_MIN_WIDTH = 520
const mapBox = ref<HTMLElement | null>(null)
const mapWidth = ref(940)
let observer: ResizeObserver | null = null

function measure() {
  const w = mapBox.value?.clientWidth ?? 0
  if (w > 0) mapWidth.value = Math.max(MAP_MIN_WIDTH, Math.floor(w))
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(measure)
  if (mapBox.value) {
    observer?.observe(mapBox.value)
    measure()
  }
})
onBeforeUnmount(() => observer?.disconnect())
// The box only exists once there is a fit; observe it when it appears.
watch(mapBox, (el, old) => {
  if (old) observer?.unobserve(old)
  if (el) {
    observer?.observe(el)
    measure()
  }
})

const map = computed(() => (fit.value ? frequencyMapLayout(fit.value, band.value, mapWidth.value) : null))
const G = MAP_GEOMETRY

/** The ink a marker or its label is drawn in. An out-of-band marker is grey and its label amber. */
function markColor(tone: RootTone): string {
  return tone === 'pole' ? 'var(--pz-pole)' : tone === 'zero' ? 'var(--pz-zero)' : tone === 'rhp' ? 'var(--pz-rhp)' : 'var(--pz-out-mark)'
}
function textColor(tone: RootTone): string {
  return tone === 'pole' ? 'var(--pz-pole)' : tone === 'zero' ? 'var(--pz-zero)' : tone === 'rhp' ? 'var(--pz-rhp-text)' : 'var(--pz-out-text)'
}

/** The warning triangle the callouts and the out-of-band pill share. */
const WarnIcon = (props: { size?: number }) =>
  h(
    'svg',
    {
      width: props.size ?? 16,
      height: props.size ?? 16,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'var(--pz-out)',
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'shrink-0 mt-px',
    },
    [h('path', { d: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' })],
  )
</script>


<template>
  <CollapsibleSection title="Poles and zeros">
    <template #header-right>
      <!-- In the header, as the mockup has it: it is the one setting the whole panel follows, and it
           stays reachable with the panel folded. Outside the toggle button, so ticking it does not
           also collapse the body. -->
      <label class="tb-check-row text-[13px] text-neutral-700 dark:text-neutral-300">
        <input v-model="autoOrder" type="checkbox" class="tb-check" />
        <span title="Takes the lowest order that fits about as well as the best one tried, rather than the lowest error — which is almost always the highest order.">
          Choose order automatically
        </span>
      </label>
    </template>

    <!-- Which run is fitted, only when there is a choice. A select rather than following the History
         tick order: the live run is not in History, and "untick the others" is not a way to choose. -->
    <div v-if="(fitRuns?.length ?? 0) > 1" class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
      <label class="flex min-w-0 items-center gap-2" title="The run the model is fitted to. Every figure on this panel, the Transfer function panel, the roots on the chart, the |H(s)| views and the model and margins on Nyquist and Nichols all read this one run. Automatic fits the live run, or the first checked history item when nothing is live.">
        Fit
        <select :value="fitSelectValue" class="tb-input min-w-0 max-w-[22rem]" @change="onFitRunChange">
          <option value="">{{ automaticLabel }}</option>
          <option v-for="run in fitRuns" :key="String(run.key)" :value="fitRunValue(run.key)">{{ run.label }}</option>
        </select>
      </label>
      <span v-if="fittingStoredRun" class="text-xs text-neutral-500 dark:text-neutral-400">
        A stored result is fitted as saved: its removed delay cannot be restored.
      </span>
    </div>

    <!-- The two orders, only when they are pinned by hand. A row of their own rather than inside the
         Order tile: that tile reports what the fit came out as, these say what it was asked for, and
         the two differ whenever the fitter leaves a numerator coefficient at round-off. -->
    <div v-if="!autoOrder" class="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
      <label class="flex items-center gap-2" title="The denominator order: how many poles the model may have.">
        Poles
        <input v-model.number="order" type="number" min="1" max="10" class="tb-input w-20" />
      </label>
      <label class="flex items-center gap-2" title="The numerator order: how many zeros the model may have, never more than poles. 0 for an all-pole DUT — a low-pass filter, an amplifier without an output transformer — which is otherwise fitted with as many zeros as poles and spends them on noise.">
        Zeros
        <input v-model.number="zeroOrder" type="number" min="0" :max="activeOrder" class="tb-input w-20" />
      </label>
    </div>

    <div v-if="!fit" class="text-[12.5px] text-neutral-500 dark:text-neutral-400">
      Not enough measured points in the plotted window to fit a model.
    </div>

    <template v-else>
      <!-- The four figures a reader checks first. -->
      <div class="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
        <div class="pz-tile">
          <span class="pz-tile-label">Order</span>
          <span class="pz-tile-value">{{ orderTile!.value }}</span>
          <span class="pz-tile-detail">{{ orderTile!.detail }}</span>
        </div>
        <div class="pz-tile" :class="poorFit ? 'pz-tile-warn' : 'pz-tile-good'">
          <span class="pz-tile-label">Fit error</span>
          <span class="pz-tile-value" :style="{ color: poorFit ? 'var(--pz-warn-fg)' : 'var(--pz-good-fg)' }">
            {{ fit.rmsErrorDb.toFixed(3) }} dB
          </span>
          <span class="pz-tile-detail">rms · {{ fit.maxErrorDb.toFixed(3) }} dB peak</span>
        </div>
        <div class="pz-tile" :class="{ 'pz-tile-warn': dcExtrapolated }">
          <span class="pz-tile-label">DC gain</span>
          <span class="pz-tile-value" :style="dcExtrapolated ? { color: 'var(--pz-warn-fg)' } : undefined">
            {{ dcExtrapolated ? '≈ ' : '' }}{{ db(fit.dcGainDb, 2) }} dB
          </span>
          <span class="pz-tile-detail">{{ dcExtrapolated ? 'extrapolated — see below' : 'from the fitted model' }}</span>
        </div>
        <div class="pz-tile">
          <span class="pz-tile-label">Roots out of band</span>
          <span class="pz-tile-value" :style="outOfBand!.count > 0 ? { color: 'var(--pz-warn-fg)' } : undefined">
            {{ outOfBand!.count }}
          </span>
          <span class="pz-tile-detail">{{ outOfBand!.detail }}</span>
        </div>
      </div>

      <!-- Every root on a log-frequency line, poles above and zeros below, over the band the sweep
           covered: where a root sits against that band is what decides whether it was measured. -->
      <div ref="mapBox" class="overflow-x-auto rounded-[10px] border border-neutral-200 pt-1.5 dark:border-neutral-800">
        <svg
          v-if="map"
          :width="map.width"
          :height="MAP_HEIGHT"
          :viewBox="`0 0 ${map.width} ${MAP_HEIGHT}`"
          role="img"
          aria-label="Poles and zeros placed on a log frequency axis, with the measured band shaded"
          class="block"
        >
          <template v-if="map.band">
            <rect
              :x="map.band.x0"
              :y="G.bandTop"
              :width="Math.max(0, map.band.x1 - map.band.x0)"
              :height="G.bandBottom - G.bandTop"
              fill="var(--pz-band-bg)"
            />
            <text
              :x="map.band.captionX"
              :y="G.bandCaptionY"
              text-anchor="middle"
              font-size="11.5"
              font-weight="600"
              fill="var(--pz-band-text)"
            >{{ map.band.caption }}</text>
            <path
              :d="`M${map.band.x0} ${G.bandTop} V${G.bandBottom} M${map.band.x1} ${G.bandTop} V${G.bandBottom}`"
              stroke="var(--pz-band-edge)"
              stroke-dasharray="3 3"
            />
          </template>

          <path :d="`M40 ${G.axisY} H${map.width - 10}`" stroke="var(--pz-axis)" stroke-width="1.4" />
          <template v-for="tick in map.ticks" :key="tick.label">
            <path :d="`M${tick.x} ${G.axisY - 4} V${G.axisY + 4}`" stroke="var(--pz-axis)" />
            <text
              :x="tick.x"
              :y="G.tickLabelY"
              text-anchor="middle"
              font-size="10.5"
              font-weight="500"
              class="font-mono"
              fill="var(--pz-axis)"
            >{{ tick.label }}</text>
          </template>

          <text x="4" :y="G.poleY + 4" font-size="11" font-weight="600" fill="var(--pz-pole)">poles</text>
          <text x="4" :y="G.zeroY + 4" font-size="11" font-weight="600" fill="var(--pz-zero)">zeros</text>

          <template v-for="(m, i) in map.markers" :key="`m${i}`">
            <path
              v-if="m.kind === 'pole'"
              :d="`M${m.x - 5} ${m.y - 5} l10 10 M${m.x + 5} ${m.y - 5} l-10 10`"
              :stroke="markColor(m.tone)"
              stroke-width="2.4"
              stroke-linecap="round"
            />
            <circle
              v-else
              :cx="m.x"
              :cy="m.y"
              r="5.5"
              fill="var(--surface-panel)"
              :stroke="markColor(m.tone)"
              stroke-width="2.2"
            />
            <text
              :x="m.labelX"
              :y="m.labelY"
              text-anchor="middle"
              font-size="10.5"
              font-weight="600"
              class="font-mono"
              :fill="textColor(m.tone)"
            >{{ m.label }}</text>
          </template>

          <!-- Roots too far outside the band to place, drawn at the axis's end with an arrow. -->
          <template v-for="(o, i) in map.offScale" :key="`o${i}`">
            <path
              :d="o.side === 'left'
                ? `M${o.x - 8} ${o.y} H${o.x - 20} M${o.x - 16} ${o.y - 4} L${o.x - 20} ${o.y} L${o.x - 16} ${o.y + 4}`
                : `M${o.x + 8} ${o.y} H${o.x + 20} M${o.x + 16} ${o.y - 4} L${o.x + 20} ${o.y} L${o.x + 16} ${o.y + 4}`"
              stroke="var(--pz-axis)"
              stroke-width="1.4"
              fill="none"
            />
            <path
              v-if="o.kind === 'pole'"
              :d="`M${o.x - 5} ${o.y - 5} l10 10 M${o.x + 5} ${o.y - 5} l-10 10`"
              :stroke="markColor(o.tone)"
              stroke-width="2.4"
              stroke-linecap="round"
            />
            <circle
              v-else
              :cx="o.x"
              :cy="o.y"
              r="5.5"
              fill="var(--surface-panel)"
              :stroke="markColor(o.tone)"
              stroke-width="2.2"
            />
            <text
              :x="o.side === 'left' ? o.x + 10 : o.x - 10"
              :y="o.y + 4"
              :text-anchor="o.side === 'left' ? 'start' : 'end'"
              font-size="10.5"
              font-weight="600"
              :fill="textColor(o.tone)"
            >{{ o.label }}</text>
          </template>
        </svg>
      </div>

      <!-- The roots as a table: the figure says where they are, this says exactly what. -->
      <div class="overflow-x-auto rounded-[10px] border border-neutral-200 dark:border-neutral-800">
        <table class="w-full border-collapse text-[13px]">
          <thead>
            <tr class="text-left text-[11px] uppercase tracking-[0.05em] text-neutral-500 dark:text-neutral-400">
              <th class="px-2.5 py-1.5 font-semibold">Root</th>
              <th class="px-2.5 py-1.5 text-right font-semibold normal-case">f</th>
              <th class="px-2.5 py-1.5 text-right font-semibold">Q</th>
              <th class="px-2.5 py-1.5 font-semibold">Order</th>
              <th class="px-2.5 py-1.5 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, i) in rows"
              :key="i"
              class="border-t border-neutral-100 dark:border-neutral-800"
              :style="row.inBand ? undefined : { backgroundColor: 'var(--pz-out-row)' }"
            >
              <td class="px-2.5 py-[7px]">
                <span
                  class="inline-flex items-center gap-2 font-semibold"
                  :class="row.inBand ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-500 dark:text-neutral-400'"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      v-if="row.kind === 'pole'"
                      d="M3 3l10 10M13 3L3 13"
                      :stroke="markColor(row.tone)"
                      stroke-width="2.4"
                      stroke-linecap="round"
                    />
                    <circle v-else cx="8" cy="8" r="5" fill="none" :stroke="markColor(row.tone)" stroke-width="2.2" />
                  </svg>
                  {{ row.kind === 'pole' ? 'Pole' : 'Zero' }}
                </span>
              </td>
              <td class="whitespace-nowrap px-2.5 py-[7px] text-right font-mono text-neutral-900 dark:text-neutral-100">{{ row.freq }}</td>
              <td
                class="px-2.5 py-[7px] text-right font-mono"
                :class="row.q === null ? 'text-neutral-400 dark:text-neutral-500' : 'text-neutral-900 dark:text-neutral-100'"
              >{{ row.q ?? '—' }}</td>
              <td class="whitespace-nowrap px-2.5 py-[7px] font-mono text-neutral-500 dark:text-neutral-400">{{ row.order }}</td>
              <td class="px-2.5 py-[7px]">
                <span class="inline-flex gap-1">
                  <span v-if="row.isRhp" class="pz-pill pz-pill-rhp" title="Right half-plane: unstable for a pole, non-minimum-phase for a zero.">RHP</span>
                  <span v-if="row.inBand" class="pz-pill pz-pill-in">in band</span>
                  <span v-else class="pz-pill pz-pill-out"><WarnIcon :size="11" />out of band</span>
                </span>
              </td>
            </tr>
            <tr v-if="rows.length === 0" class="border-t border-neutral-100 dark:border-neutral-800">
              <td colspan="5" class="px-2.5 py-[7px] text-neutral-500 dark:text-neutral-400">No finite poles or zeros.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- The residual is what makes the table falsifiable. A pole list from a model that does not
           match the measurement is a description of nothing, so it is said plainly rather than left
           for the reader to work out from a number. -->
      <!-- First, because it explains most of the others. A chirp run whose removed delay is still
           out hands the fit a phase lead that is not a rational function of s, and the fit spends
           poles imitating it: the order climbs and a pair usually lands in the right half-plane.
           The |H(s)| surface said this from the start and the map did not, which is exactly how a
           2 kHz Butterworth came to be read as an order-7 model with a right-half-plane pair. -->
      <div v-if="delayStillRemoved" class="pz-callout">
        <WarnIcon />
        <span>
          <strong>The removed delay is still out.</strong> The chirp's removed delay
          ({{ delayStillRemoved.toFixed(1) }} samples) is not in the curve, so these roots are partly an
          artefact of it — expect too high an order and a right-half-plane pair. Tick
          <strong>Restore removed delay</strong> before reading them.
        </span>
      </div>

      <div v-if="poorFit" class="pz-callout">
        <WarnIcon />
        <span>
          <strong>The model does not follow the measurement.</strong> At {{ fit.rmsErrorDb.toFixed(2) }} dB
          rms, treat these values as meaningless until the fitted curve tracks the measured one — raise
          the order, or narrow the frequency window onto the region of interest.
        </span>
      </div>

      <div v-if="dcExtrapolated" class="pz-callout">
        <WarnIcon />
        <span>
          <strong>DC gain is extrapolated.</strong> The model's lowest root, a {{ dcExtrapolated.kind }} at
          {{ formatHz(dcExtrapolated.rootHz) }}, sits below the measured band, so the figure comes from a
          corner the sweep never reached rather than from the measurement. The passband gain is what the
          Bode trace reports.
        </span>
      </div>

      <div v-if="allRootsOutOfBand" class="pz-callout">
        <WarnIcon />
        <span>
          <strong>Every root lies outside the measured band.</strong> The sweep constrains no pole or zero —
          it says only that the response is featureless between its endpoints. Widen the sweep to place
          the components.
        </span>
      </div>

      <div v-if="mostlyExtrapolated" class="pz-callout">
        <WarnIcon />
        <span>
          <strong>Most of the model is extrapolation.</strong> Only {{ bandSplit.inside }} of the
          {{ bandSplit.total }} entries above {{ bandSplit.inside === 1 ? 'lies' : 'lie' }} inside the
          measured band. Untick <strong>Choose order automatically</strong> and try
          <strong>Poles {{ bandSplit.inside }}</strong>, with <strong>Zeros 0</strong> for an all-pole DUT
          such as a filter or an amplifier without an output transformer. Note the out-of-band roots are
          still part of H(s) and of the fit error — a root above the band edge, especially a high-Q one,
          can carry the whole top of the band.
        </span>
      </div>

      <!-- Not beside the note above: a fit whose roots are all outside the band is usually already at
           the lowest order the panel offers, where "lower the order" is advice that cannot be taken,
           and the out-of-band note says the more useful half of it. -->
      <div v-if="fit.cancellations.length > 0 && !allRootsOutOfBand" class="pz-callout">
        <WarnIcon />
        <span>
          <strong>{{ fit.cancellations.length }} pole–zero pair{{ fit.cancellations.length > 1 ? 's cancel' : ' cancels' }}.</strong>
          {{ fit.cancellations.length > 1 ? 'They move' : 'It moves' }} the response by under
          {{ CANCELLATION_SWING_DB }} dB across the measured band, which is the fit spending order on
          noise. Lower the order.
        </span>
      </div>

      <p class="text-[12.5px] leading-[1.55] text-neutral-500 dark:text-neutral-400">
        A rational s-domain fit of the plotted band. It cannot represent a pure delay, and it can only
        place a root where the data constrains one — a pole outside
        <template v-if="band">{{ formatHz(band.lowHz) }}–{{ formatHz(band.highHz) }}</template>
        <template v-else>the measured band</template>
        is an extrapolation. Widen the sweep rather than trusting one.
      </p>
    </template>
  </CollapsibleSection>
</template>
