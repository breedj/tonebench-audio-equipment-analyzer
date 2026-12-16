<script setup lang="ts">
import { computed } from 'vue'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { formatInductance, formatOhms } from '../impedance/equivalent'
import {
  MIN_MEASURABLE_OHMS,
  formatMedianDampingFactor,
  formatZoutDampingFactor,
  formatZoutOhms,
  zoutReadings,
} from '../outputImpedance/readings'
import {
  RESOLUTION_STEP_DB,
  allBelowResolution,
  axisX,
  formatLimitOhms,
  gainsNote,
  hz,
  limitWorking,
  ohmsAxis,
  sameLimitChips,
  spotList,
  warningWithoutLimitNote,
  zoutSummary,
} from '../outputImpedance/summary'
import MtBanner from './MtBanner.vue'
import MtCard from './MtCard.vue'

/**
 * The output-impedance Measurements tab (design of 2026-12-16): the result in words first -- a
 * reading, or "too low to measure" when every point sat below what this setup resolves -- then Zout
 * and the damping factor as two large cards, a log scale that shows where the true value lies, and
 * a "how it was measured" card with the loads, the two gains, the generator, the range, the model
 * and, for a limit, the formula behind it and the lever that lowers it. The figures are
 * outputImpedance/readings.ts', which the report reads too, so paper and screen agree.
 */
const props = defineProps<{
  trace: ImpedanceTrace | null
  nominalOhms: number
  loadOhms: number
  secondLoadOhms: number | null
  rightChannelIsReference: boolean
  generatorAmpDbv: number
  inputRangeDbv: number | null
  firstGainAt1kDb: number | null
  secondGainAt1kDb: number | null
  warning: string | null
  /** The run's resolution bound and the points below it -- quoted as "<" and ">" rather than as figures. */
  resolutionOhms?: number | null
  unresolvedHz?: readonly number[]
}>()

const readings = computed(() =>
  props.trace
    ? zoutReadings(props.trace, props.nominalOhms, props.rightChannelIsReference, {
        resolutionOhms: props.resolutionOhms ?? null,
        unresolvedHz: props.unresolvedHz ?? [],
      })
    : null,
)
const loads = computed(() => ({ firstOhms: props.loadOhms, secondOhms: props.secondLoadOhms }))
const summary = computed(() => (readings.value ? zoutSummary(readings.value, props.nominalOhms, props.rightChannelIsReference, loads.value) : null))
const limited = computed(() => (readings.value ? allBelowResolution(readings.value) : false))
const shownWarning = computed(() => (limited.value ? warningWithoutLimitNote(props.warning) : props.warning))
const working = computed(() => (limited.value ? limitWorking(loads.value, readings.value?.resolutionOhms ?? null) : null))
const spots = computed(() => (readings.value ? spotList(readings.value) : []))
const chips = computed(() => (readings.value ? sameLimitChips(readings.value) : []))

const fmtLoad = (ohms: number) => formatOhms(ohms).replace(/\.0+\s/, ' ')
const secondWord = computed(() => (props.secondLoadOhms === null ? 'open' : fmtLoad(props.secondLoadOhms)))

// ---- the log scale -------------------------------------------------------------------------
const BOX = { left: 40, right: 560 }
const axis = computed(() => {
  const r = readings.value
  if (!r) return null
  const values = limited.value && r.resolutionOhms ? [r.resolutionOhms] : [r.low.ohms, r.at1k.ohms, r.high.ohms, r.worst.ohms, r.medianOhms]
  return ohmsAxis(values, props.nominalOhms)
})
const limitX = computed(() => (axis.value && readings.value?.resolutionOhms ? axisX(axis.value, BOX, readings.value.resolutionOhms) : null))
const measured = computed(() => {
  const r = readings.value
  const a = axis.value
  if (!r || !a || limited.value) return null
  const values = [r.low.ohms, r.at1k.ohms, r.high.ohms, r.medianOhms, r.worst.ohms].filter((v) => v > MIN_MEASURABLE_OHMS)
  if (values.length === 0) return null
  return {
    x0: axisX(a, BOX, Math.min(...values)),
    x1: axisX(a, BOX, Math.max(...values)),
    at: r.at1k.ohms > MIN_MEASURABLE_OHMS ? axisX(a, BOX, r.at1k.ohms) : null,
    worst: axisX(a, BOX, r.worst.ohms),
  }
})
const hatchId = `oz-hatch-${Math.random().toString(36).slice(2, 8)}`
/** Two decimals with a true minus, and a figure that rounds to nothing is 0.00, never −0.00. */
const fmtV = (v: number) => {
  const t = v.toFixed(2)
  return t === '-0.00' ? '0.00' : t.replace('-', '\u2212')
}
</script>

<template>
  <div class="flex flex-col p-3 gap-3 text-[12.5px]" data-output-impedance-measurements>
    <p v-if="!readings || !summary" class="text-xs text-neutral-400 dark:text-neutral-600">No output impedance measured yet.</p>
    <template v-else>
      <MtBanner :tone="summary.state === 'limit' ? 'green' : summary.state === 'ideal' ? 'amber' : 'slate'" :title="summary.title" data-output-impedance-banner>
        <p class="m-0">{{ summary.text }}</p>
      </MtBanner>
      <!-- Outside the banner: the Zout curve needs two points of the second pass, and a probe that
           settled short or a point flagged in the first pass is said while the run is still on it. -->
      <p v-if="shownWarning" class="m-0 text-xs text-amber-700 dark:text-amber-400">{{ shownWarning }}</p>

      <div class="flex flex-wrap items-stretch gap-3">
        <div class="flex min-w-[420px] flex-[3_1_560px] flex-col gap-3">
          <div class="grid grid-cols-2 gap-3">
            <MtCard hue="teal" data-output-impedance-card="zout">
              <div class="flex flex-col gap-1.5" :title="'The output impedance at the point nearest 1 kHz.'">
                <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Output impedance</span>
                <span class="whitespace-nowrap">
                  <span v-if="summary.zout.bound" class="mr-0.5 font-mono text-[26px] font-semibold" style="color: var(--kind-amber-chip-fg)">{{ summary.zout.bound }}</span>
                  <span class="font-mono text-[40px] font-semibold leading-none">{{ summary.zout.value }}</span>
                  <span class="ml-[0.25em] font-mono text-base text-neutral-400">{{ summary.zout.unit }}</span>
                </span>
                <span class="text-[11.5px] text-neutral-400">{{ summary.zoutNote }}</span>
              </div>
            </MtCard>
            <MtCard hue="violet" data-output-impedance-card="df">
              <div class="flex flex-col gap-1.5" :title="`Damping factor: ${props.nominalOhms} Ω over |Zout|.`">
                <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Damping factor</span>
                <span class="whitespace-nowrap">
                  <span v-if="summary.df.bound" class="mr-0.5 font-mono text-[26px] font-semibold" style="color: var(--kind-amber-chip-fg)">{{ summary.df.bound }}</span>
                  <span class="font-mono text-[40px] font-semibold leading-none">{{ summary.df.value }}</span>
                </span>
                <span class="text-[11.5px] text-neutral-400">{{ summary.dfNote }}</span>
              </div>
            </MtCard>
          </div>

          <div v-if="limited" class="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400" data-output-impedance-same>
            <span>Same limit at</span>
            <span v-for="c in chips" :key="c" class="rounded-full px-2.5 py-0.5 font-mono text-[12px] text-neutral-700 dark:text-neutral-200" style="background-color: var(--surface-control); box-shadow: 0 0 0 1px var(--surface-track) inset">{{ c }}</span>
            <span>— one line instead of five identical rows</span>
          </div>
          <div v-else class="overflow-hidden rounded-[10px] border border-neutral-200 dark:border-neutral-800" data-output-impedance-table>
            <table class="w-full border-collapse tabular-nums">
              <thead>
                <tr class="text-left text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400" style="background-color: var(--surface-control)">
                  <th class="px-3 py-1.5 font-medium"></th>
                  <th class="px-3 py-1.5 text-right font-medium">Zout</th>
                  <th class="px-3 py-1.5 text-right font-medium" :title="`Damping factor: ${props.nominalOhms} Ω over |Zout|.`">DF</th>
                </tr>
              </thead>
              <tbody class="font-mono">
                <tr v-for="row in spots" :key="row.key" class="border-t border-neutral-100 dark:border-neutral-800">
                  <td class="px-3 py-1.5 font-sans text-neutral-600 dark:text-neutral-300">{{ row.label }}</td>
                  <td class="px-3 py-1.5 text-right font-semibold">{{ formatZoutOhms(row.reading.ohms, row.reading.belowResolution, readings.resolutionOhms) }}</td>
                  <td class="px-3 py-1.5 text-right">{{ formatZoutDampingFactor(row.reading.dampingFactor, row.reading.belowResolution, props.nominalOhms, readings.resolutionOhms) }}</td>
                </tr>
                <tr class="border-t border-neutral-100 dark:border-neutral-800">
                  <td class="px-3 py-1.5 font-sans text-neutral-600 dark:text-neutral-300" title="The highest impedance on the curve — the lowest damping factor — and where it is.">Worst <span class="text-neutral-400">at {{ hz(readings.worst.freqHz) }}</span></td>
                  <td class="px-3 py-1.5 text-right font-semibold">{{ formatZoutOhms(readings.worst.ohms, readings.worst.belowResolution, readings.resolutionOhms) }}</td>
                  <td class="px-3 py-1.5 text-right">{{ formatZoutDampingFactor(readings.worst.dampingFactor, readings.worst.belowResolution, props.nominalOhms, readings.resolutionOhms) }}</td>
                </tr>
                <tr class="border-t border-neutral-100 dark:border-neutral-800">
                  <td class="px-3 py-1.5 font-sans text-neutral-600 dark:text-neutral-300">Median</td>
                  <td class="px-3 py-1.5 text-right font-semibold">{{ formatZoutOhms(readings.medianOhms, readings.medianBelowResolution, readings.resolutionOhms) }}</td>
                  <td class="px-3 py-1.5 text-right">{{ formatMedianDampingFactor(readings, props.nominalOhms) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="axis" class="rounded-[10px] border border-neutral-200 p-2 dark:border-neutral-800" data-output-impedance-scale>
            <svg viewBox="0 0 600 112" class="block h-auto w-full max-w-[720px]" role="img" :aria-label="limited ? `True output impedance is below ${formatLimitOhms(readings.resolutionOhms ?? 0)}` : 'Output impedance on a log scale'">
              <defs>
                <pattern :id="hatchId" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" style="fill: var(--kind-green-chip-bg)" fill-opacity="0.8" />
                  <path d="M0 0V6" stroke-width="2" style="stroke: var(--kind-green-chip-fg); stroke-opacity: 0.35" />
                </pattern>
              </defs>
              <rect :x="BOX.left" y="34" :width="BOX.right - BOX.left" height="14" rx="7" style="fill: var(--surface-track)" />
              <template v-if="limited && limitX !== null">
                <rect :x="BOX.left" y="34" :width="Math.max(2, limitX - BOX.left)" height="14" rx="7" :fill="`url(#${hatchId})`" style="stroke: var(--kind-green-chip-fg)" />
                <path :d="`M${limitX} 28 V54`" stroke-width="2" style="stroke: var(--kind-green-chip-fg)" />
                <text :x="limitX + 6" y="24" font-size="11" font-weight="600" font-family="IBM Plex Mono, monospace" style="fill: var(--kind-green-chip-fg)">{{ formatLimitOhms(readings.resolutionOhms ?? 0) }} · resolution limit</text>
                <text :x="BOX.left + Math.max(2, limitX - BOX.left) / 2" y="72" text-anchor="middle" font-size="10.5" font-weight="600" font-family="IBM Plex Sans, sans-serif" style="fill: var(--kind-green-chip-fg)">true Zout is here</text>
              </template>
              <template v-else-if="measured">
                <rect :x="measured.x0" y="34" :width="Math.max(3, measured.x1 - measured.x0)" height="14" rx="7" style="fill: var(--kind-teal-chip-fg)" fill-opacity="0.4" />
                <circle v-if="measured.at !== null" :cx="measured.at" cy="41" r="6" stroke-width="2" style="fill: var(--surface-panel); stroke: var(--kind-teal-chip-fg)" />
                <text :x="measured.x0" y="24" font-size="10.5" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-500">20 Hz – 20 kHz: {{ formatZoutOhms(readings.low.ohms, false, null) }} to {{ formatZoutOhms(readings.worst.ohms, false, null) }}</text>
              </template>
              <g v-for="t in axis.ticks" :key="t.label">
                <path :d="`M${axisX(axis, BOX, t.ohms).toFixed(1)} 52 v5`" stroke="currentColor" class="text-neutral-400" />
                <text :x="axisX(axis, BOX, t.ohms)" y="86" text-anchor="middle" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-500">{{ t.label }}</text>
                <text :x="axisX(axis, BOX, t.ohms)" y="99" text-anchor="middle" font-size="9" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ t.df }}</text>
              </g>
            </svg>
          </div>
        </div>

        <MtCard hue="blue" title="How it was measured" class="min-w-[300px] flex-[2_1_340px]" data-output-impedance-method>
          <div class="flex flex-col">
            <div class="grid grid-cols-[112px_1fr] items-baseline gap-x-3 border-b border-neutral-100 py-1.5 dark:border-neutral-800" title="The two loads the passes were measured into — the R₁ and R₂ the output impedance is solved from.">
              <span class="text-neutral-500 dark:text-neutral-400">Loads</span>
              <span class="flex flex-wrap items-baseline gap-x-2"><span class="font-mono text-[14px] font-semibold">{{ fmtLoad(props.loadOhms) }}</span><span class="font-mono text-[14px] font-semibold">{{ secondWord }}</span><span class="text-[11.5px] text-neutral-400">two passes</span></span>
            </div>
            <div v-if="props.firstGainAt1kDb !== null && props.secondGainAt1kDb !== null" class="grid grid-cols-[112px_1fr] items-baseline gap-x-3 border-b border-neutral-100 py-1.5 dark:border-neutral-800" title="The two gains the 1 kHz reading was taken from. Their difference is the whole measurement, which is why both passes share one input range.">
              <span class="text-neutral-500 dark:text-neutral-400">Gain at 1 kHz</span>
              <span class="flex flex-wrap items-baseline gap-x-2">
                <span class="font-mono text-[14px] font-semibold">{{ fmtV(props.firstGainAt1kDb) }} <span class="text-[11px] font-normal text-neutral-400">dB</span></span>
                <span class="font-mono text-[14px] font-semibold">{{ fmtV(props.secondGainAt1kDb) }} <span class="text-[11px] font-normal text-neutral-400">dB</span></span>
                <span class="text-[11.5px] text-neutral-400">{{ gainsNote(props.firstGainAt1kDb, props.secondGainAt1kDb) }}</span>
              </span>
            </div>
            <div class="grid grid-cols-[112px_1fr] items-baseline gap-x-3 border-b border-neutral-100 py-1.5 dark:border-neutral-800" title="The generator level both passes ran at — probed in the first pass for an output-referred target.">
              <span class="text-neutral-500 dark:text-neutral-400">Generator</span>
              <span class="font-mono text-[14px] font-semibold">{{ fmtV(props.generatorAmpDbv) }} <span class="text-[11px] font-normal text-neutral-400">dBV</span></span>
            </div>
            <div v-if="props.inputRangeDbv !== null" class="grid grid-cols-[112px_1fr] items-baseline gap-x-3 border-b border-neutral-100 py-1.5 dark:border-neutral-800" title="The one input range both passes were read at.">
              <span class="text-neutral-500 dark:text-neutral-400">Input range</span>
              <span class="font-mono text-[14px] font-semibold">{{ props.inputRangeDbv.toFixed(0) }} <span class="text-[11px] font-normal text-neutral-400">dBV</span></span>
            </div>
            <div class="grid grid-cols-[112px_1fr] items-baseline gap-x-3 py-1.5">
              <span class="text-neutral-500 dark:text-neutral-400">Model</span>
              <span class="flex flex-wrap items-baseline gap-x-2"><span class="font-semibold">{{ props.rightChannelIsReference ? 'complex' : 'magnitude only' }}</span><span class="text-[11.5px] text-neutral-400">{{ props.rightChannelIsReference ? 'right channel is the reference' : 'Zout taken as in phase with the load' }}</span></span>
            </div>
            <div v-if="readings.topEquivalent" class="grid grid-cols-[112px_1fr] items-baseline gap-x-3 border-t border-neutral-100 py-1.5 dark:border-neutral-800" title="The series equivalent of Zout at the top of the band: the resistance and, when the phase is inductive, the inductance — an output coil reads here.">
              <span class="text-neutral-500 dark:text-neutral-400">Series at {{ hz(readings.high.freqHz) }}</span>
              <span class="font-mono text-[14px] font-semibold">R {{ formatOhms(readings.topEquivalent.resistanceOhms) }} · L {{ formatInductance(readings.topEquivalent.inductanceH) }}</span>
            </div>
          </div>
          <div v-if="working" class="rounded-lg px-3 py-2 text-[12px] leading-snug" style="background-color: var(--surface-control)" data-output-impedance-limit>
            <p class="m-0"><b>Limit:</b> <span class="font-mono">{{ working.formula }}</span> → <span class="font-mono">{{ working.limit }}</span> <span class="text-neutral-400">at {{ RESOLUTION_STEP_DB }} dB</span></p>
            <p v-if="working.advice" class="m-0 mt-1 text-neutral-600 dark:text-neutral-300">{{ working.advice }}</p>
          </div>
        </MtCard>
      </div>

      <p v-if="readings.worst.ohms <= MIN_MEASURABLE_OHMS" class="m-0 text-[11.5px] text-amber-700 dark:text-amber-400">
        On the simulator that is the status bar's Zout dropdown at None; pick one of its two impedances and a load.
      </p>
    </template>
  </div>
</template>
