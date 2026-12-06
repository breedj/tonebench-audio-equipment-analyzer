<script setup lang="ts">
import { computed } from 'vue'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { DUT_TYPES, type DutType } from '../impedance/component'
import { COLUMN_TITLES } from '../impedance/comparison'
import { modelSubtitle, modelTable, type ModelCell, type ModelKind, type ModelTone } from '../impedance/modelTable'
import {
  EQUIVALENT_PRESETS,
  equivalentHeader,
  isAtFrequency,
  minimumJumpHz,
  readingsTable,
  sparkline,
  sparklineFrame,
  type ReadingsSubject,
} from '../impedance/readingsTable'
import { formatHz } from '../response/format'
import CollapsibleSection from './CollapsibleSection.vue'
import type { OverlayEntry } from '../composables/useMeasurements'
import { dashAttr, impedanceOverlays, overlayRunIndex, runDash } from '../measurements/sweepOverlayStyles'
import { runTint } from '../charts/runTint'
import { useAppTheme } from '../composables/useAppTheme'

/**
 * Every reading this screen has, for every curve on the chart at once — the measurement on screen
 * and each checked history item — one row per curve.
 *
 * <p><b>This is the only readout now.</b> Until 2026-10-22 the settings rail also carried
 * Measurements, Component and Equivalent circuit panels describing the live curve alone; they were
 * the one-column case of what is here, and were removed on the ask (Joost). The two controls that
 * lived on them came with them, since they are what the table is read against: the **Device under
 * test** dropdown, which decides whether there is a device model at all, and the frequency the
 * equivalent circuit is read at.</p>
 *
 * <p><b>Laid out as design "B · Compact table" of 2026-12-06, as revised that evening in "Readings
 * with the device model"</b>: the Measurements and Equivalent circuit tables are one table under two
 * grouped headers, **each value carries its own unit**, a frequency that is only the end of the
 * sweep is tagged "edge", a row that repeats an earlier one exactly is dimmed and names it, and every
 * row has a |Z| sparkline in the colour and dash its curve wears on the chart. The arithmetic is in
 * `impedance/readingsTable.ts` and `impedance/modelTable.ts`, where it is tested. When a Device under
 * test is chosen, the model table follows in a frame of its own, headed by the circuit its columns
 * are parameters of.</p>
 *
 * <p>A history result's <b>own</b> reference resistor and generator level are read from its
 * `params_json`, not taken from the screen: two runs of one measurement type can legitimately have
 * used different ones. Nothing on this panel prints them since the run-facts footer went
 * (2026-12-06), but `impedanceReadings` takes them, and a row read with another run's resistor
 * would be a second set of arithmetic from the one the report runs.</p>
 */
const props = defineProps<{
  /** The live measurement's curves — its Impedance trace is the first row when there is one. */
  traces: ImpedanceTrace[]
  /** The checked history items, already filtered to those carrying impedance curves. */
  overlays: OverlayEntry[]
  /** The live run's series resistor, and the level it drove with — for the live row only. */
  referenceOhms: number
  generatorAmpDbv: number | null
}>()

/**
 * What is on the fixture. `None` means no device model at all, which is why this control cannot
 * live inside that table: there would be no way back from it.
 */
const dutType = defineModel<DutType>('dutType', { required: true })

/** The one frequency every row's equivalent circuit is read at. */
const equivalentHz = defineModel<number>('equivalentHz', { required: true })

const { isDark } = useAppTheme()

/** The |Z| curve's colour on the chart, light and dark — ImpedanceChart's IMPEDANCE_COLOR. */
const CURVE_COLOR = ['#111827', '#f3f4f6'] as const

/** A result's own reference resistor and generator level, off its stored `params_json`. */
function runFacts(paramsJson: string): { referenceOhms: number; generatorAmpDbv: number | null } {
  try {
    const params = JSON.parse(paramsJson) as { referenceOhms?: unknown; generatorAmpDbv?: unknown }
    return {
      referenceOhms: typeof params.referenceOhms === 'number' && params.referenceOhms > 0 ? params.referenceOhms : 0,
      generatorAmpDbv: typeof params.generatorAmpDbv === 'number' ? params.generatorAmpDbv : null,
    }
  } catch {
    return { referenceOhms: 0, generatorAmpDbv: null }
  }
}

const subjects = computed<ReadingsSubject[]>(() => {
  const rows: ReadingsSubject[] = []

  const live = props.traces.find((t) => t.kind === 'Impedance')
  const liveDrawn = !!live && live.freqHz.length > 0
  if (live && liveDrawn) {
    rows.push({
      id: 'live',
      name: 'Current measurement',
      trace: live,
      referenceOhms: props.referenceOhms,
      generatorAmpDbv: props.generatorAmpDbv,
      run: 0,
      live: true,
    })
  }

  // The run index is the chart's, taken from the same list the chart takes it from, so a row's
  // swatch is the curve it describes even where an overlay without an |Z| curve is skipped here.
  const drawn = impedanceOverlays(props.overlays)
  for (const overlay of props.overlays) {
    const trace = (overlay.impedanceTraces ?? []).find((t) => t.kind === 'Impedance')
    if (!trace || trace.freqHz.length === 0) continue
    const facts = runFacts(overlay.detail.paramsJson)
    const slot = drawn.findIndex((o) => o.id === overlay.id)
    rows.push({
      id: `stored-${overlay.id}`,
      name: overlay.detail.name,
      trace,
      referenceOhms: facts.referenceOhms,
      generatorAmpDbv: facts.generatorAmpDbv,
      run: slot < 0 ? rows.length : overlayRunIndex(slot, liveDrawn),
      live: false,
    })
  }

  return rows
})

const table = computed(() => readingsTable(subjects.value, equivalentHz.value))

/**
 * 76 px where the design drew 90: at a 1600 px window the chart column is 889 px, and with a unit
 * beside every value the table fits it only with the line this much shorter -- a sideways scrollbar
 * would hide the coherence.
 */
const SPARK_WIDTH = 76
const SPARK_HEIGHT = 28

const frame = computed(() => sparklineFrame(subjects.value.map((s) => s.trace), SPARK_WIDTH, SPARK_HEIGHT))

const sparklines = computed(() => {
  const f = frame.value
  return new Map(subjects.value.map((s) => [s.id, f ? sparkline(s.trace, f, equivalentHz.value) : null]))
})

function runColor(run: number): string {
  return runTint(isDark.value ? CURVE_COLOR[1] : CURVE_COLOR[0], run)
}

const model = computed(() => modelTable(subjects.value, dutType.value))

const minimumHz = computed(() => minimumJumpHz(subjects.value))

const chips = computed(() => [
  ...EQUIVALENT_PRESETS.map((preset) => ({ key: String(preset.hz), label: preset.label, hz: preset.hz as number | null })),
  { key: 'min', label: 'Min |Z|', hz: minimumHz.value },
])

function pick(hz: number | null) {
  if (hz !== null && hz > 0) equivalentHz.value = hz
}

const countLabel = computed(() => {
  const n = subjects.value.length
  return n === 0 ? '' : n === 1 ? '1 measurement' : `${n} measurements`
})

/**
 * There is no footer of run facts. The drive current and the reference resistor sat under the table
 * until 2026-12-06 and were taken out on the ask (Joost): the resistor repeats the Fixture setting
 * for the live run and was never stored with older results, and the drive current is a rough figure
 * — a sweep's current varies with |Z| across the band. The report's impedance chapter still prints
 * the drive current, where a stored record of how the run was taken is the point.
 */
/** Whether any row carries an "edge" tag, so the legend explaining it is drawn only where it explains something. */
const anyEdge = computed(() => table.value.rows.some((r) => r.minLimit !== null || r.peakLimit !== null))

/** "at" a sweep limit, said on the cell it qualifies. */
function limitTitle(which: 'peak' | 'minimum', limit: 'bottom' | 'top' | null): string | undefined {
  if (limit === null) return undefined
  return `The ${which} is at the ${limit} end of the sweep: the curve is still going there, so this is where the sweep stopped rather than a ${which === 'peak' ? 'resonance' : 'dip'}. Widen the sweep to see past it.`
}

const header = 'whitespace-nowrap px-1 py-1.5 text-[11.5px] font-semibold text-neutral-500 dark:text-neutral-400'
const groupHeader = 'px-2 pt-2 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]'
const cell = 'whitespace-nowrap px-1 py-2 text-right font-mono text-[13px]'
const unitClass = 'ml-0.5 text-[11px] text-neutral-400 dark:text-neutral-500'
const divider = 'border-l border-neutral-200 dark:border-neutral-800'

const reactiveTone = (reactance: 'inductive' | 'capacitive' | null) =>
  reactance === 'inductive'
    ? 'text-orange-700 dark:text-orange-400'
    : reactance === 'capacitive'
      ? 'text-cyan-700 dark:text-cyan-400'
      : 'text-neutral-900 dark:text-neutral-100'

const MODEL_TONE: Record<ModelTone, string> = {
  inductive: 'font-semibold text-orange-700 dark:text-orange-400',
  capacitive: 'font-semibold text-cyan-700 dark:text-cyan-400',
  loss: 'text-green-700 dark:text-green-400',
  resonance: 'font-semibold text-amber-700 dark:text-amber-400',
  plain: 'text-neutral-900 dark:text-neutral-100',
}

/** The model's bar and tick, in the row's own chart colour. */
function cellTone(c: ModelCell): string {
  return MODEL_TONE[c.tone]
}

const coherenceText = {
  good: 'text-green-700 dark:text-green-400',
  fair: 'text-amber-700 dark:text-amber-400',
  poor: 'text-red-700 dark:text-red-400',
} as const

const COHERENCE_TITLE =
  'Coherence at the equivalent-circuit frequency: how much of the DUT channel is explained by the stimulus. A check from 0.99; below 0.9 the reading there is not to be trusted.'

/** Each kind's accent: its glyph in the dropdown, the model frame's tint and its title glyph agree. */
const KIND_CLASS: Record<DutType, string> = {
  None: 'readings-model-none',
  Inductor: 'readings-model-inductor',
  Capacitor: 'readings-model-capacitor',
  Loudspeaker: 'readings-model-loudspeaker',
}
const KIND_INK: Record<DutType, string> = {
  None: 'text-neutral-500 dark:text-neutral-400',
  Inductor: 'text-orange-600 dark:text-orange-400',
  Capacitor: 'text-cyan-600 dark:text-cyan-400',
  Loudspeaker: 'text-violet-600 dark:text-violet-400',
}
/** One path per kind, in a 24-unit box: a coil, two plates, a cone, and a plain part for None. */
const KIND_GLYPH: Record<DutType, string> = {
  None: 'M4 12h4M16 12h4M8 8h8v8H8z',
  Inductor: 'M3 12h3a3 3 0 0 1 6 0a3 3 0 0 1 6 0h3',
  Capacitor: 'M3 12h7M14 12h7M10 6v12M14 6v12',
  Loudspeaker: 'M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11',
}

const modelKind = computed<ModelKind | null>(() => (model.value ? model.value.kind : null))
</script>

<template>
  <!-- Rendered whatever is on the chart, unlike the table inside it: these two controls are the
       measurement's own settings, and a panel that appears only once something has been measured
       would take them with it until the first run. -->
  <CollapsibleSection title="Readings" size="sm">
    <template #header-right>
      <span v-if="countLabel" class="text-[12px] text-neutral-500 dark:text-neutral-400">{{ countLabel }}</span>
    </template>

    <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-3">
      <label class="tb-field">
        <span
          class="font-semibold text-neutral-600 dark:text-neutral-300"
          title="What is on the fixture. Nothing in an impedance curve can tell a choke's self-resonance from a driver's motional resonance -- they are the same shape -- so the readout asks rather than guesses."
        >
          Device under test
        </span>
        <span class="relative">
          <span
            class="readings-model-chip pointer-events-none absolute top-1/2 left-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md"
            :class="[KIND_CLASS[dutType], KIND_INK[dutType]]"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="KIND_GLYPH[dutType]" />
            </svg>
          </span>
          <select
            v-model="dutType"
            class="tb-input h-[34px] pl-10"
            :class="dutType === 'None' ? 'text-neutral-400 dark:text-neutral-500' : ''"
          >
            <option
              v-for="option in DUT_TYPES"
              :key="option.value"
              :value="option.value"
              class="text-neutral-900 dark:text-neutral-100"
            >
              {{ option.value === 'None' ? 'None — pick one to fit its model' : option.label }}
            </option>
          </select>
        </span>
      </label>

      <div class="tb-field">
        <span class="font-semibold text-neutral-600 dark:text-neutral-300" title="The one frequency the equivalent circuit is read at, for every row.">
          Equivalent circuit at
        </span>
        <div class="flex flex-wrap items-center gap-2">
          <label
            class="tb-input flex h-[34px] w-[130px] shrink-0 items-center gap-1.5 focus-within:border-blue-600 focus-within:ring-[3px] focus-within:ring-blue-200 dark:focus-within:ring-blue-900"
          >
            <input
              v-model.number="equivalentHz"
              type="number"
              min="1"
              step="any"
              aria-label="Frequency in hertz"
              class="min-w-0 flex-1 bg-transparent font-mono text-[14px] outline-none"
            />
            <span class="text-[12px] text-neutral-500">Hz</span>
          </label>
          <button
            v-for="chip in chips"
            :key="chip.key"
            type="button"
            class="readings-chip"
            :class="isAtFrequency(equivalentHz, chip.hz) ? 'readings-chip-on' : ''"
            :aria-pressed="isAtFrequency(equivalentHz, chip.hz)"
            :disabled="chip.hz === null"
            :title="chip.key === 'min' ? (chip.hz === null ? 'Nothing measured yet' : `Jump to the lowest |Z| of the first row, at ${formatHz(chip.hz)}`) : undefined"
            @click="pick(chip.hz)"
          >
            {{ chip.label }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="table.rows.length > 0" class="mt-2.5 flex flex-col gap-2.5">
      <div class="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
        <table class="w-full border-collapse">
          <thead class="bg-[var(--surface-control)]">
            <tr>
              <th colspan="2" :class="groupHeader" class="text-left text-neutral-500 dark:text-neutral-400">Measurement</th>
              <th colspan="5" :class="groupHeader" class="text-center text-neutral-500 dark:text-neutral-400">Over the sweep · |Z|</th>
              <th colspan="6" :class="[groupHeader, divider]" class="text-center text-indigo-600 dark:text-indigo-400">
                {{ equivalentHeader(equivalentHz, table.circuit) }}
              </th>
            </tr>
            <tr>
              <th :class="header" class="pl-2.5 text-left" />
              <th :class="header" class="text-left">|Z| vs f</th>
              <th :class="header" class="text-right" :title="COLUMN_TITLES['Minimum |Z|']">Min</th>
              <th :class="header" class="text-right">at</th>
              <th :class="header" class="text-right">Median</th>
              <th :class="header" class="text-right" title="For a driver this is its resonance.">Peak</th>
              <th :class="header" class="text-right">at</th>
              <th :class="[header, divider]" class="text-right">|Z|</th>
              <th :class="header" class="text-right">Phase</th>
              <th :class="header" class="text-right" title="Series resistance: the real part of Z.">R</th>
              <th :class="header" class="text-right" title="Series reactance: the imaginary part of Z, positive for inductive.">X</th>
              <th :class="header" class="text-right" title="The inductance or capacitance the series reactance corresponds to at this frequency.">L / C</th>
              <th :class="header" class="text-right" :title="COHERENCE_TITLE">Coherence</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in table.rows"
              :key="row.id"
              class="border-t border-neutral-100 dark:border-neutral-800/60"
              :class="row.sameAs ? 'opacity-60' : ''"
            >
              <td class="max-w-[9.5rem] py-2 pr-1.5 pl-2.5">
                <span
                  class="flex items-center gap-2 text-[13px]"
                  :class="row.sameAs ? 'text-neutral-500 dark:text-neutral-400' : 'text-neutral-900 dark:text-neutral-100'"
                  :title="row.name"
                >
                  <svg width="16" height="4" class="shrink-0" aria-hidden="true">
                    <line x1="0" y1="2" x2="16" y2="2" :stroke="runColor(row.run)" stroke-width="3" :stroke-dasharray="dashAttr(runDash(row.run))" />
                  </svg>
                  <span class="min-w-[3.5rem] truncate">{{ row.name }}</span>
                  <span v-if="row.sameAs" class="readings-same max-w-[6rem] truncate" :title="`Every reading in this row equals ${row.sameAs}'s. Usually the same capture saved twice.`">= {{ row.sameAs }}</span>
                </span>
              </td>
              <td class="px-2 py-1">
                <svg
                  v-if="sparklines.get(row.id)"
                  :width="SPARK_WIDTH"
                  :height="SPARK_HEIGHT"
                  :viewBox="`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`"
                  role="img"
                  class="block"
                  :aria-label="`|Z| against frequency, minimum at ${row.cells.minHz.value} ${row.cells.minHz.unit} and peak at ${row.cells.peakHz.value} ${row.cells.peakHz.unit}`"
                >
                  <path
                    :d="sparklines.get(row.id)!.path"
                    fill="none"
                    :stroke="runColor(row.run)"
                    stroke-width="1.6"
                    :stroke-dasharray="dashAttr(runDash(row.run)?.map((d) => d / 2))"
                  />
                  <path
                    v-if="sparklines.get(row.id)!.cursorX !== null"
                    :d="`M${sparklines.get(row.id)!.cursorX!.toFixed(1)} 2 V${SPARK_HEIGHT - 2}`"
                    class="stroke-neutral-900 dark:stroke-neutral-100"
                    stroke-width="1"
                    stroke-dasharray="2 2"
                  />
                  <circle v-if="sparklines.get(row.id)!.min" :cx="sparklines.get(row.id)!.min!.x" :cy="sparklines.get(row.id)!.min!.y" r="3" fill="#2563eb" />
                  <circle v-if="sparklines.get(row.id)!.peak" :cx="sparklines.get(row.id)!.peak!.x" :cy="sparklines.get(row.id)!.peak!.y" r="3" fill="#dc2626" />
                </svg>
              </td>
              <td :class="cell"><span class="text-blue-700 dark:text-blue-400">{{ row.cells.min.value }}</span><span :class="unitClass">{{ row.cells.min.unit }}</span></td>
              <td :class="cell" :title="limitTitle('minimum', row.minLimit)">
                <span class="text-neutral-500 dark:text-neutral-400">{{ row.cells.minHz.value }}</span><span :class="unitClass">{{ row.cells.minHz.unit }}</span><span v-if="row.minLimit" class="readings-limit">edge</span>
              </td>
              <td :class="cell"><span class="text-neutral-900 dark:text-neutral-100">{{ row.cells.median.value }}</span><span :class="unitClass">{{ row.cells.median.unit }}</span></td>
              <td :class="cell"><span class="text-red-700 dark:text-red-400">{{ row.cells.peak.value }}</span><span :class="unitClass">{{ row.cells.peak.unit }}</span></td>
              <td :class="cell" :title="limitTitle('peak', row.peakLimit)">
                <span class="text-neutral-500 dark:text-neutral-400">{{ row.cells.peakHz.value }}</span><span :class="unitClass">{{ row.cells.peakHz.unit }}</span><span v-if="row.peakLimit" class="readings-limit">edge</span>
              </td>
              <td
                :class="[cell, divider]"
                :title="row.measuredAtHz === null ? undefined : `Read from the column at ${formatHz(row.measuredAtHz)}, the nearest to the frequency asked for.`"
              >
                <span class="text-neutral-900 dark:text-neutral-100">{{ row.cells.z.value }}</span><span :class="unitClass">{{ row.cells.z.unit }}</span>
              </td>
              <td :class="[cell, reactiveTone(row.reactance)]">{{ row.cells.phase }}</td>
              <td :class="cell"><span class="text-green-700 dark:text-green-400">{{ row.cells.r.value }}</span><span :class="unitClass">{{ row.cells.r.unit }}</span></td>
              <td :class="cell"><span :class="reactiveTone(row.reactance)">{{ row.cells.x.value }}</span><span :class="unitClass">{{ row.cells.x.unit }}</span></td>
              <td :class="cell"><span :class="reactiveTone(row.reactance)">{{ row.cells.lc.value }}</span><span :class="unitClass">{{ row.cells.lc.unit }}</span></td>
              <td :class="cell">
                <span v-if="row.coherenceTone" class="inline-flex items-center gap-1 text-[12.5px]" :class="coherenceText[row.coherenceTone]" :title="COHERENCE_TITLE">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path :d="row.coherenceTone === 'good' ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 7v6M12 17.5v.01'" />
                  </svg>
                  {{ row.cells.coherence }}
                </span>
                <span v-else class="text-neutral-400">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="anyEdge" class="flex justify-end text-[12px] text-neutral-500 dark:text-neutral-400">
        <span><span class="readings-limit ml-0">edge</span> = at the sweep limit</span>
      </div>

      <section v-if="model && modelKind" class="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800" :class="KIND_CLASS[modelKind]">
        <div class="readings-model-head flex items-center gap-3.5 px-3 py-2.5">
          <span class="readings-model-glyph flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg" :class="KIND_INK[modelKind]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="KIND_GLYPH[modelKind]" />
            </svg>
          </span>
          <div class="flex min-w-0 flex-col">
            <span class="text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ model.title }}</span>
            <span class="readings-model-sub text-[11.5px]">{{ modelSubtitle(modelKind) }}</span>
          </div>
          <span class="flex-1" />
          <svg width="190" height="44" viewBox="0 0 190 44" role="img" :aria-label="model.circuit" class="block shrink-0 text-slate-700 dark:text-slate-300" font-family="IBM Plex Sans, sans-serif">
            <template v-if="modelKind === 'Inductor'">
              <path d="M4 16H30M70 16H82M138 16H186M24 16V36H91M97 36H166V16" stroke="currentColor" stroke-width="1.5" fill="none" />
              <path d="M82 16a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0" class="stroke-orange-600 dark:stroke-orange-400" stroke-width="1.8" fill="none" />
              <rect x="30" y="10" width="40" height="12" rx="2" class="fill-green-50 stroke-green-600 dark:fill-transparent dark:stroke-green-400" stroke-width="1.6" />
              <path d="M91 30V42M97 30V42" class="stroke-amber-600 dark:stroke-amber-400" stroke-width="2" />
              <text x="50" y="8" text-anchor="middle" font-size="9" font-weight="700" class="fill-green-700 dark:fill-green-400">DCR</text>
              <text x="110" y="8" text-anchor="middle" font-size="9" font-weight="700" class="fill-orange-700 dark:fill-orange-400">L</text>
              <text x="104" y="43" font-size="8.5" font-weight="600" class="fill-amber-700 dark:fill-amber-400">Cp → SRF</text>
            </template>
            <template v-else-if="modelKind === 'Capacitor'">
              <path d="M4 22H24M64 22H86M98 22H118M174 22H186" stroke="currentColor" stroke-width="1.5" fill="none" />
              <rect x="24" y="16" width="40" height="12" rx="2" class="fill-green-50 stroke-green-600 dark:fill-transparent dark:stroke-green-400" stroke-width="1.6" />
              <path d="M86 10V34M98 10V34" class="stroke-cyan-600 dark:stroke-cyan-400" stroke-width="2.2" />
              <path d="M118 22a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0" class="stroke-orange-600 dark:stroke-orange-400" stroke-width="1.8" fill="none" />
              <text x="44" y="12" text-anchor="middle" font-size="9" font-weight="700" class="fill-green-700 dark:fill-green-400">ESR</text>
              <text x="92" y="7" text-anchor="middle" font-size="9" font-weight="700" class="fill-cyan-700 dark:fill-cyan-400">C</text>
              <text x="146" y="12" text-anchor="middle" font-size="9" font-weight="700" class="fill-orange-700 dark:fill-orange-400">ESL</text>
              <text x="146" y="40" text-anchor="middle" font-size="8.5" font-weight="600" class="fill-amber-700 dark:fill-amber-400">C with ESL → SRF</text>
            </template>
            <template v-else>
              <path d="M4 22H16M44 22H54M82 22H112M112 8V36M172 8V36M172 22H186M112 8H128M156 8H172M112 22H128M156 22H172M112 36H138M146 36H172" stroke="currentColor" stroke-width="1.5" fill="none" />
              <rect x="16" y="16" width="28" height="12" rx="2" class="fill-green-50 stroke-green-600 dark:fill-transparent dark:stroke-green-400" stroke-width="1.6" />
              <path d="M54 22a7 7 0 0 1 14 0a7 7 0 0 1 14 0" class="stroke-orange-600 dark:stroke-orange-400" stroke-width="1.8" fill="none" />
              <rect x="128" y="3" width="28" height="10" rx="2" class="fill-transparent stroke-violet-600 dark:stroke-violet-400" stroke-width="1.6" />
              <path d="M128 22a7 7 0 0 1 14 0a7 7 0 0 1 14 0" class="stroke-violet-600 dark:stroke-violet-400" stroke-width="1.8" fill="none" />
              <path d="M138 30V42M146 30V42" class="stroke-violet-600 dark:stroke-violet-400" stroke-width="2" />
              <text x="30" y="12" text-anchor="middle" font-size="9" font-weight="700" class="fill-green-700 dark:fill-green-400">Re</text>
              <text x="68" y="12" text-anchor="middle" font-size="9" font-weight="700" class="fill-orange-700 dark:fill-orange-400">Le</text>
              <text x="100" y="40" text-anchor="middle" font-size="8.5" font-weight="600" class="fill-violet-700 dark:fill-violet-400">fs</text>
            </template>
            <circle cx="4" :cy="modelKind === 'Inductor' ? 16 : 22" r="2.4" fill="currentColor" />
            <circle cx="186" :cy="modelKind === 'Inductor' ? 16 : 22" r="2.4" fill="currentColor" />
          </svg>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full border-collapse">
            <thead class="bg-[var(--surface-control)]">
              <tr>
                <th :class="header" class="pl-2.5 text-left">Measurement</th>
                <th v-for="column in model.columns" :key="column.key" :class="header" :style="{ textAlign: column.band ? 'left' : 'right' }" :title="column.title">
                  {{ column.label }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in model.rows"
                :key="row.id"
                class="border-t border-neutral-100 dark:border-neutral-800/60"
                :class="row.sameAs ? 'opacity-60' : ''"
              >
                <td class="max-w-[12rem] py-2 pr-1.5 pl-2.5">
                  <span
                    class="flex items-center gap-2 text-[13px]"
                    :class="row.sameAs ? 'text-neutral-500 dark:text-neutral-400' : 'text-neutral-900 dark:text-neutral-100'"
                    :title="row.name"
                  >
                    <svg width="16" height="4" class="shrink-0" aria-hidden="true">
                      <line x1="0" y1="2" x2="16" y2="2" :stroke="runColor(row.run)" stroke-width="3" :stroke-dasharray="dashAttr(runDash(row.run))" />
                    </svg>
                    <span class="min-w-[3.5rem] truncate">{{ row.name }}</span>
                    <span v-if="row.sameAs" class="readings-same max-w-[6rem] truncate" :title="`Every reading in this row equals ${row.sameAs}'s.`">= {{ row.sameAs }}</span>
                  </span>
                </td>
                <template v-for="column in model.columns" :key="column.key">
                  <td v-if="column.band" class="px-2.5 py-1.5">
                    <div v-if="row.band" class="flex flex-col gap-0.5">
                      <svg :width="model.bandWidth" height="18" :viewBox="`0 0 ${model.bandWidth} 18`" aria-hidden="true" class="block">
                        <path :d="`M4 9 H${model.bandWidth - 4}`" class="stroke-neutral-200 dark:stroke-neutral-700" stroke-width="4" stroke-linecap="round" />
                        <path v-for="x in model.bandTicks" :key="x" :d="`M${x.toFixed(1)} 5 V13`" class="stroke-neutral-300 dark:stroke-neutral-600" />
                        <path :d="`M${row.band.fromX.toFixed(1)} 9 H${row.band.toX.toFixed(1)}`" :stroke="runColor(row.run)" stroke-width="6" stroke-linecap="round" />
                        <path v-if="row.band.tickX !== null" :d="`M${row.band.tickX.toFixed(1)} 1 V17`" class="stroke-amber-600 dark:stroke-amber-400" stroke-width="2" />
                      </svg>
                      <span class="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">{{ row.band.label }}</span>
                    </div>
                    <span v-else class="text-neutral-300 dark:text-neutral-600">—</span>
                  </td>
                  <td v-else :class="cell">
                    <span v-if="row.cells[column.key].absent" class="font-sans text-[12px] text-neutral-400 dark:text-neutral-500">{{ row.cells[column.key].absent }}</span>
                    <span v-else-if="row.cells[column.key].value === '—'" class="text-neutral-300 dark:text-neutral-600">—</span>
                    <template v-else>
                      <span :class="cellTone(row.cells[column.key])">{{ row.cells[column.key].value }}</span>
                      <span v-if="row.cells[column.key].unit" :class="unitClass">{{ row.cells[column.key].unit }}</span>
                      <span v-if="row.cells[column.key].tag" class="readings-limit" :title="row.cells[column.key].tagTitle">{{ row.cells[column.key].tag }}</span>
                    </template>
                  </td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="model.notes.length > 0" class="readings-model-notes flex items-start gap-2 border-t border-neutral-100 px-3 py-2 text-[12px] dark:border-neutral-800/60">
          <svg class="mt-px shrink-0 text-amber-600 dark:text-amber-400" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
          </svg>
          <div class="flex flex-col gap-1">
            <p v-for="note in model.notes" :key="note">{{ note }}</p>
          </div>
        </div>
      </section>
    </div>
  </CollapsibleSection>
</template>
