<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { DUT_TYPES, type DutType } from '../impedance/component'
import { COLUMN_TITLES } from '../impedance/comparison'
import { modelSubtitle, type ModelCell, type ModelTone } from '../impedance/modelTable'
import { isCardOpen, markerLabels, readingsCards, sweepAxisLabels, type ReadingsCard } from '../impedance/readingsCards'
import {
  EQUIVALENT_PRESETS,
  isAtFrequency,
  minimumJumpHz,
  sparkline,
  sparklineFrame,
  sweepLimitTitle,
  type ReadingsSubject,
  type ValueCell,
} from '../impedance/readingsTable'
import { formatHz } from '../response/format'
import CollapsibleSection from './CollapsibleSection.vue'
import type { OverlayEntry } from '../composables/useMeasurements'
import { dashAttr, impedanceOverlays, impedanceRunDash, overlayRunIndex } from '../measurements/sweepOverlayStyles'
import { lineStylePair, resolveLineStyle } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import { runTint } from '../charts/runTint'
import { useAppTheme } from '../composables/useAppTheme'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import {
  addedMassCandidates,
  addedMassParameters,
  formatAddedMass,
  isRefusal,
  pickAddedMassPair,
  sdFromDiameterCm,
} from '../impedance/addedMass'
import { vFrequency } from '../directives/frequency'

/**
 * Every reading this screen has, for every curve on the chart at once — the measurement on screen
 * and each checked history item — one card per curve.
 *
 * <p><b>This is the only readout now.</b> Until 2026-10-22 the settings rail also carried
 * Measurements, Component and Equivalent circuit panels describing the live curve alone; they were
 * the one-column case of what is here, and were removed on the ask (Joost). The two controls that
 * lived on them came with them, since they are what the cards are read against: the **Device under
 * test** dropdown, which decides whether there is a device model at all, and the frequency the
 * equivalent circuit is read at.</p>
 *
 * <p><b>Laid out as design "A · One card per measurement" of 2026-12-08</b>, which replaced the
 * compact table of 2026-12-06 and the separate device-model frame under it: each curve gets one
 * collapsible card holding <b>Over the sweep</b> (a |Z| sparkline with its own frequency axis and the
 * minimum, median and peak), <b>At</b> the chosen frequency (the equivalent circuit drawn, its four
 * figures and a coherence badge) and, when a Device under test is chosen, <b>that curve's model</b>
 * — "the Measurement and Model panels in one collapsible panel per reading". The first card opens;
 * the rest start as their header, which says when a card repeats an earlier one in every figure.
 * The arithmetic is in `impedance/readingsCards.ts`, `readingsTable.ts` and `modelTable.ts`, where it
 * is tested.</p>
 *
 * <p>A history result's <b>own</b> reference resistor and generator level are read from its
 * `params_json`, not taken from the screen: two runs of one measurement type can legitimately have
 * used different ones. Nothing on this panel prints them since the run-facts footer went
 * (2026-12-06) — and the run-facts line the 2026-12-08 design drew under each card was deliberately
 * not brought back — but `impedanceReadings` takes them, and a card read with another run's resistor
 * would be a second set of arithmetic from the one the report runs.</p>
 */
const props = defineProps<{
  /** The live measurement's curves — its Impedance trace is the first card when there is one. */
  traces: ImpedanceTrace[]
  /** The checked history items, already filtered to those carrying impedance curves. */
  overlays: OverlayEntry[]
  /** The live run's series resistor, and the level it drove with — for the live card only. */
  referenceOhms: number
  generatorAmpDbv: number | null
}>()

/**
 * What is on the fixture. `None` means no device model at all, which is why this control cannot
 * live inside a card: there would be no way back from it.
 */
const dutType = defineModel<DutType>('dutType', { required: true })

/** The one frequency every card's equivalent circuit is read at. */
const equivalentHz = defineModel<number>('equivalentHz', { required: true })

const { isDark } = useAppTheme()

/** The |Z| curve's colour and dash on the chart — ImpedanceChart's, through the line styles. */
const lineStyles = useLineStyles()
const CURVE_COLOR = computed(() => lineStylePair('imp.z', lineStyles.settings.value, lineStyles.overrides.value))
/** A card's swatch dash: the live curve's own, or the stored run's as the chart draws it. */
function cardDash(card: { id: string }): string | undefined {
  if (card.id === 'live') return dashAttr(resolveLineStyle('imp.z', false, lineStyles.settings.value, lineStyles.overrides.value).dash)
  const id = Number(card.id.replace('stored-', ''))
  const liveDrawn = subjects.value.some((s) => s.live)
  return dashAttr(impedanceRunDash(props.overlays, id, liveDrawn, lineStyles.settings.value, lineStyles.overrides.value))
}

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

  // The run index is the chart's, taken from the same list the chart takes it from, so a card's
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

const view = computed(() => readingsCards(subjects.value, equivalentHz.value, dutType.value))

/** The card a subject's trace belongs to — for its sparkline, which is drawn from the curve itself. */
const traceById = computed(() => new Map(subjects.value.map((s) => [s.id, s.trace])))

/**
 * The sweep sparkline: 300 by 96 for the curve, as the design drew it, and 12 px under that for the
 * frequency axis. One frame for every card, so two cards' curves can be compared by eye.
 */
const SPARK_WIDTH = 300
const SPARK_PLOT_HEIGHT = 96
const SPARK_HEIGHT = 108

const frame = computed(() => sparklineFrame(subjects.value.map((s) => s.trace), SPARK_WIDTH, SPARK_PLOT_HEIGHT, 6))

const axisLabels = computed(() => (frame.value ? sweepAxisLabels(frame.value) : []))

function sweepLineOf(card: ReadingsCard) {
  const f = frame.value
  const trace = traceById.value.get(card.id)
  if (!f || !trace) return null
  const line = sparkline(trace, f, equivalentHz.value)
  const hzOf = (cell: ValueCell) => {
    const n = Number(cell.value)
    if (!Number.isFinite(n)) return null
    return n * (cell.unit === 'MHz' ? 1e6 : cell.unit === 'kHz' ? 1e3 : 1)
  }
  const labels = markerLabels(line, hzOf(card.readings.cells.minHz), hzOf(card.readings.cells.peakHz), f)
  return { line, labels }
}

/** Each card's sparkline and its labels, worked out once per change rather than once per template read. */
const sweepLines = computed(() => new Map(view.value.cards.map((card) => [card.id, sweepLineOf(card)])))

function runColor(run: number): string {
  return runTint(isDark.value ? CURVE_COLOR.value[1] : CURVE_COLOR.value[0], run)
}

/** Which cards the user has opened or closed; any other card follows `isCardOpen`'s default. */
const chosen = ref(new Map<string, boolean>())

function toggle(card: ReadingsCard, index: number) {
  const next = new Map(chosen.value)
  next.set(card.id, !isCardOpen(chosen.value, card.id, index))
  chosen.value = next
}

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

/** Whether any open card shows an "edge" tag, so the line explaining it is drawn only where it explains something. */
const anyEdge = computed(() =>
  view.value.cards.some((c, i) => isCardOpen(chosen.value, c.id, i) && (c.readings.minLimit !== null || c.readings.peakLimit !== null)),
)

/** "at" a sweep limit, said on the figure it qualifies. */
const joined = (cell: ValueCell) => (cell.unit ? `${cell.value} ${cell.unit}` : cell.value)

const INK = {
  plain: 'text-neutral-900 dark:text-neutral-100',
  min: 'text-blue-700 dark:text-blue-400',
  peak: 'text-red-700 dark:text-red-400',
  loss: 'text-green-700 dark:text-green-400',
  inductive: 'text-orange-700 dark:text-orange-400',
  capacitive: 'text-cyan-700 dark:text-cyan-400',
} as const

const reactiveTone = (reactance: 'inductive' | 'capacitive' | null) => (reactance ? INK[reactance] : INK.plain)

interface Figure {
  key: string
  label: string
  title?: string
  cell: ValueCell
  ink: string
  /** A grey line under the figure: "at 354.8 Hz". */
  sub?: string
  tag?: string
  tagTitle?: string
}

function sweepFigures(card: ReadingsCard): Figure[] {
  const c = card.readings.cells
  const r = card.readings
  return [
    {
      key: 'min',
      label: 'Minimum |Z|',
      title: COLUMN_TITLES['Minimum |Z|'],
      cell: c.min,
      ink: INK.min,
      sub: c.minHz.value === '—' ? undefined : `at ${joined(c.minHz)}`,
      tag: r.minLimit ? 'edge' : undefined,
      tagTitle: sweepLimitTitle('minimum', r.minLimit),
    },
    { key: 'median', label: 'Median |Z|', cell: c.median, ink: INK.plain },
    {
      key: 'peak',
      label: 'Peak |Z|',
      title: 'For a driver this is its resonance.',
      cell: c.peak,
      ink: INK.peak,
      sub: c.peakHz.value === '—' ? undefined : `at ${joined(c.peakHz)}`,
      tag: r.peakLimit ? 'edge' : undefined,
      tagTitle: sweepLimitTitle('peak', r.peakLimit),
    },
  ]
}

function atFigures(card: ReadingsCard): Figure[] {
  const c = card.readings.cells
  const phase = { value: c.phase.replace('°', ''), unit: c.phase === '—' ? '' : '°' }
  return [
    {
      key: 'z',
      label: '|Z|',
      title: card.readings.measuredAtHz === null ? undefined : `Read from the column at ${formatHz(card.readings.measuredAtHz)}, the nearest to the frequency asked for.`,
      cell: c.z,
      ink: INK.plain,
    },
    { key: 'phase', label: 'Phase', cell: phase, ink: reactiveTone(card.readings.reactance) },
    { key: 'r', label: 'Series R', title: 'Series resistance: the real part of Z.', cell: c.r, ink: INK.loss },
    { key: 'x', label: 'Series X', title: 'Series reactance: the imaginary part of Z, positive for inductive.', cell: c.x, ink: reactiveTone(card.readings.reactance) },
  ]
}

const MODEL_INK: Record<ModelTone, string> = {
  inductive: INK.inductive,
  capacitive: INK.capacitive,
  loss: INK.loss,
  resonance: 'text-amber-700 dark:text-amber-400',
  plain: INK.plain,
}

function modelInk(cell: ModelCell): string {
  return MODEL_INK[cell.tone]
}

const COHERENCE_TITLE =
  'Coherence at the equivalent-circuit frequency: how much of the DUT channel is explained by the stimulus. A check from 0.99; below 0.9 the reading there is not to be trusted.'

/** Each kind's accent: its glyph in the dropdown, the model block's tint and its title glyph agree. */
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

const modelKind = computed(() => view.value.modelKind)

// ---------------------------------------------------------------------------
// Added mass: Mms, Cms, Vas and Bl from two of the cards above
// ---------------------------------------------------------------------------

/**
 * The mass added to the cone in grams, and the cone's effective area in cm². Stored with the
 * measurement like the Device under test, null where nothing has been typed. The two runs are not
 * stored: they are curves on the chart, chosen afresh whenever the history selection changes, and
 * by default the highest fs is free air and the lowest is loaded — see `impedance/addedMass.ts`.
 */
const addedMassG = defineModel<number | null>('addedMassG', { required: true })
const sdCm2 = defineModel<number | null>('sdCm2', { required: true })

const drafts = useNumberDrafts()

/**
 * Which card is the free-air run and which the loaded one, when the user has said; null is the
 * default pick. Models rather than local state so the report can print the same pair, but not stored:
 * a run id means nothing once the chart holds other curves.
 */
const freeId = defineModel<string | null>('freeRunId', { default: null })
const loadedId = defineModel<string | null>('loadedRunId', { default: null })

const massCandidates = computed(() => (modelKind.value === 'Loudspeaker' ? addedMassCandidates(subjects.value) : []))
const massPair = computed(() => pickAddedMassPair(massCandidates.value, freeId.value, loadedId.value))
const massResult = computed(() =>
  massPair.value ? addedMassParameters(massPair.value.free.resonance, massPair.value.loaded.resonance, addedMassG.value, sdCm2.value) : null,
)
const massFigures = computed(() => (massResult.value && !isRefusal(massResult.value) ? formatAddedMass(massResult.value) : null))
const massNotes = computed(() => {
  const r = massResult.value
  if (!r) return []
  return isRefusal(r) ? [r.refusal] : r.notes
})

/** A typed figure, committed on change: empty or non-positive clears it rather than storing a nonsense mass. */
function positiveOrNull(name: string, event: Event): number | null {
  drafts.end(name)
  const text = (event.target as HTMLInputElement).value.trim()
  const n = Number(text.replace(',', '.'))
  return text === '' || !Number.isFinite(n) || n <= 0 ? null : n
}

function commitMass(event: Event) {
  addedMassG.value = positiveOrNull('mass', event)
}

function commitSd(event: Event) {
  sdCm2.value = positiveOrNull('sd', event)
}

/** The box beside Sd that converts a diameter: not stored, only a way to type Sd. */
function commitDiameter(event: Event) {
  const text = (event.target as HTMLInputElement).value.trim()
  const d = Number(text.replace(',', '.'))
  if (text !== '' && Number.isFinite(d) && d > 0) sdCm2.value = Number(sdFromDiameterCm(d).toFixed(1))
  ;(event.target as HTMLInputElement).value = ''
}

const MASS_FIGURE_TITLES = {
  mms: 'Moving mass, including the air load on the cone: m / ((fs/fs′)² − 1).',
  cms: 'Suspension compliance: 1 / ((2π·fs)²·Mms), from the free-air fs.',
  vas: 'Equivalent compliance volume: ρc²·Sd²·Cms, with dry air at 20 °C.',
  bl: 'Force factor: √(2π·fs·Mms·Re / Qes), from the free-air run.',
} as const
</script>

<template>
  <!-- Rendered whatever is on the chart, unlike the cards inside it: these two controls are the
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
        <span class="font-semibold text-neutral-600 dark:text-neutral-300" title="The one frequency the equivalent circuit is read at, for every card.">
          Equivalent circuit at
        </span>
        <div class="flex flex-wrap items-center gap-2">
          <label
            class="tb-input flex h-[34px] w-[130px] shrink-0 items-center gap-1.5 focus-within:border-blue-600 focus-within:ring-[3px] focus-within:ring-blue-200 dark:focus-within:ring-blue-900"
          >
            <input v-frequency
              v-model.number="equivalentHz"
              type="text"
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
            :title="chip.key === 'min' ? (chip.hz === null ? 'Nothing measured yet' : `Jump to the lowest |Z| of the first card, at ${formatHz(chip.hz)}`) : undefined"
            @click="pick(chip.hz)"
          >
            {{ chip.label }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="view.cards.length > 0" class="mt-2.5 flex flex-col gap-2.5">
      <section
        v-for="(card, index) in view.cards"
        :key="card.id"
        class="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800"
      >
        <button
          type="button"
          class="flex w-full items-center gap-2.5 bg-[var(--surface-control)] px-3.5 py-2.5 text-left"
          :class="isCardOpen(chosen, card.id, index) ? 'border-b border-neutral-100 dark:border-neutral-800/60' : ''"
          :aria-expanded="isCardOpen(chosen, card.id, index)"
          @click="toggle(card, index)"
        >
          <svg width="16" height="4" class="shrink-0" aria-hidden="true">
            <line x1="0" y1="2" x2="16" y2="2" :stroke="runColor(card.run)" stroke-width="4" stroke-linecap="round" :stroke-dasharray="cardDash(card)" />
          </svg>
          <span class="min-w-0 truncate text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100" :title="card.name">{{ card.name }}</span>
          <span
            v-if="card.sameAs"
            class="readings-same ml-0 max-w-[14rem] truncate"
            :title="`Every reading on this card equals ${card.sameAs}'s. Usually the same capture saved twice.`"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="mr-1 inline align-[-1px]" aria-hidden="true">
              <path d="M5 12h14M5 7h14M5 17h14" />
            </svg>
            identical to {{ card.sameAs }}
          </span>
          <span class="flex-1" />
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-neutral-400" aria-hidden="true">
            <path :d="isCardOpen(chosen, card.id, index) ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'" />
          </svg>
        </button>

        <div v-if="isCardOpen(chosen, card.id, index)" class="@container">
          <div class="flex flex-col gap-4 px-3.5 pt-3 pb-3.5 @[700px]:flex-row">
            <!-- Over the sweep -->
            <div class="flex w-[300px] shrink-0 flex-col gap-1.5">
              <span class="readings-eyebrow">Over the sweep</span>
              <svg
                v-if="sweepLines.get(card.id)"
                :width="SPARK_WIDTH"
                :height="SPARK_HEIGHT"
                :viewBox="`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`"
                role="img"
                class="block overflow-visible"
                font-family="IBM Plex Mono, monospace"
                :aria-label="`|Z| against frequency, minimum at ${joined(card.readings.cells.minHz)} and peak at ${joined(card.readings.cells.peakHz)}`"
              >
                <path
                  :d="sweepLines.get(card.id)!.line.path"
                  fill="none"
                  :stroke="runColor(card.run)"
                  stroke-width="2"
                  :stroke-dasharray="cardDash(card)"
                />
                <path
                  v-if="sweepLines.get(card.id)!.line.cursorX !== null"
                  :d="`M${sweepLines.get(card.id)!.line.cursorX!.toFixed(1)} 2 V${SPARK_PLOT_HEIGHT - 2}`"
                  class="stroke-neutral-900 dark:stroke-neutral-100"
                  stroke-width="1"
                  stroke-dasharray="2 2"
                />
                <circle v-if="sweepLines.get(card.id)!.line.min" :cx="sweepLines.get(card.id)!.line.min!.x" :cy="sweepLines.get(card.id)!.line.min!.y" r="3" fill="#2563eb" />
                <circle v-if="sweepLines.get(card.id)!.line.peak" :cx="sweepLines.get(card.id)!.line.peak!.x" :cy="sweepLines.get(card.id)!.line.peak!.y" r="3" fill="#dc2626" />
                <text
                  v-if="sweepLines.get(card.id)!.labels.min"
                  :x="sweepLines.get(card.id)!.labels.min!.x"
                  :y="sweepLines.get(card.id)!.labels.min!.y"
                  font-size="10"
                  font-weight="600"
                  class="fill-blue-700 dark:fill-blue-400"
                >
                  {{ sweepLines.get(card.id)!.labels.min!.text }}
                </text>
                <text
                  v-if="sweepLines.get(card.id)!.labels.peak"
                  :x="sweepLines.get(card.id)!.labels.peak!.x"
                  :y="sweepLines.get(card.id)!.labels.peak!.y"
                  font-size="10"
                  font-weight="600"
                  class="fill-red-700 dark:fill-red-400"
                >
                  {{ sweepLines.get(card.id)!.labels.peak!.text }}
                </text>
                <text
                  v-for="tick in axisLabels"
                  :key="tick.label"
                  :x="tick.x"
                  :y="SPARK_HEIGHT - 2"
                  :text-anchor="tick.anchor"
                  font-size="9.5"
                  font-weight="500"
                  class="fill-neutral-400 dark:fill-neutral-500"
                >
                  {{ tick.label }}
                </text>
              </svg>

              <div class="mt-1.5 grid grid-cols-3 gap-2">
                <div v-for="figure in sweepFigures(card)" :key="figure.key" class="flex min-w-0 flex-col gap-px">
                  <span class="text-[11px] whitespace-nowrap text-neutral-500 dark:text-neutral-400" :title="figure.title">{{ figure.label }}</span>
                  <span class="font-mono text-[15px] font-semibold whitespace-nowrap">
                    <span :class="figure.cell.value === '—' ? 'text-neutral-300 dark:text-neutral-600' : figure.ink">{{ figure.cell.value }}</span><span v-if="figure.cell.unit" class="readings-unit">{{ figure.cell.unit }}</span>
                  </span>
                  <span v-if="figure.sub" class="text-[11px] whitespace-nowrap text-neutral-400 dark:text-neutral-500" :title="figure.tagTitle">
                    {{ figure.sub }}<span v-if="figure.tag" class="readings-limit">edge</span>
                  </span>
                </div>
              </div>
            </div>

            <!-- At the equivalent-circuit frequency -->
            <div class="flex min-w-0 flex-1 flex-col gap-2 @[700px]:border-l @[700px]:border-neutral-100 @[700px]:pl-4 dark:@[700px]:border-neutral-800/60">
              <div class="flex items-center gap-2">
                <span class="readings-eyebrow" title="The equivalent circuit is read from the measured column nearest this frequency.">At {{ formatHz(equivalentHz) }}</span>
                <span class="flex-1" />
                <span
                  v-if="card.readings.coherenceTone"
                  class="readings-badge"
                  :class="`readings-badge-${card.readings.coherenceTone}`"
                  :title="COHERENCE_TITLE"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path :d="card.readings.coherenceTone === 'good' ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 7v6M12 17.5v.01'" />
                  </svg>
                  coherence {{ card.readings.cells.coherence }}
                </span>
              </div>

              <div class="flex items-center gap-3.5 rounded-[10px] bg-[var(--surface-control)] px-2.5 py-2">
                <svg
                  width="150"
                  height="40"
                  viewBox="0 0 150 40"
                  role="img"
                  class="block shrink-0 text-slate-700 dark:text-slate-300"
                  font-family="IBM Plex Sans, sans-serif"
                  :aria-label="`Equivalent circuit: ${joined(card.readings.cells.r)}${card.readings.reactance ? ` in series with ${joined(card.readings.cells.lc)}` : ''}`"
                >
                  <template v-if="card.readings.reactance === 'inductive'">
                    <path d="M4 20H26M66 20H82M138 20H146" stroke="currentColor" stroke-width="1.6" />
                    <path d="M82 20a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0" class="stroke-orange-600 dark:stroke-orange-400" stroke-width="1.8" fill="none" />
                    <text x="110" y="9" text-anchor="middle" font-size="9.5" font-weight="700" class="fill-orange-700 dark:fill-orange-400">L</text>
                  </template>
                  <template v-else-if="card.readings.reactance === 'capacitive'">
                    <path d="M4 20H26M66 20H102M110 20H146" stroke="currentColor" stroke-width="1.6" />
                    <path d="M102 9V31M110 9V31" class="stroke-cyan-600 dark:stroke-cyan-400" stroke-width="2.2" />
                    <text x="106" y="7" text-anchor="middle" font-size="9.5" font-weight="700" class="fill-cyan-700 dark:fill-cyan-400">C</text>
                  </template>
                  <path v-else d="M4 20H26M66 20H146" stroke="currentColor" stroke-width="1.6" />
                  <rect x="26" y="13" width="40" height="14" rx="2" class="fill-green-50 stroke-green-600 dark:fill-transparent dark:stroke-green-400" stroke-width="1.8" />
                  <text x="46" y="9" text-anchor="middle" font-size="9.5" font-weight="700" class="fill-green-700 dark:fill-green-400">R</text>
                  <circle cx="4" cy="20" r="2.5" fill="currentColor" />
                  <circle cx="146" cy="20" r="2.5" fill="currentColor" />
                </svg>
                <span class="min-w-0 text-[12.5px] text-slate-700 dark:text-slate-300">
                  <b class="font-mono" :class="INK.loss">{{ joined(card.readings.cells.r) }}</b>
                  <template v-if="card.readings.reactance">
                    in series with <b class="font-mono" :class="reactiveTone(card.readings.reactance)">{{ joined(card.readings.cells.lc) }}</b>
                  </template>
                </span>
                <span class="flex-1" />
                <span v-if="card.readings.reactance" class="text-[11.5px] text-neutral-500 dark:text-neutral-400">{{ card.readings.reactance }}</span>
              </div>

              <div class="grid grid-cols-4 gap-2.5">
                <div v-for="figure in atFigures(card)" :key="figure.key" class="flex min-w-0 flex-col gap-px">
                  <span class="text-[11px] whitespace-nowrap text-neutral-500 dark:text-neutral-400" :title="figure.title">{{ figure.label }}</span>
                  <span class="font-mono text-[15px] font-semibold whitespace-nowrap">
                    <span :class="figure.cell.value === '—' ? 'text-neutral-300 dark:text-neutral-600' : figure.ink">{{ figure.cell.value }}</span><span v-if="figure.cell.unit" class="readings-unit">{{ figure.cell.unit }}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- The device model for this curve, when a Device under test is chosen -->
          <div v-if="card.model && modelKind" class="border-t border-neutral-100 dark:border-neutral-800/60" :class="KIND_CLASS[modelKind]">
            <div class="readings-model-head flex items-center gap-3 px-3.5 py-2">
              <span class="readings-model-glyph flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-lg" :class="KIND_INK[modelKind]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path :d="KIND_GLYPH[modelKind]" />
                </svg>
              </span>
              <div class="flex min-w-0 flex-col">
                <span class="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{{ view.modelTitle }}</span>
                <span class="readings-model-sub text-[11.5px]">{{ modelSubtitle(modelKind) }}</span>
              </div>
              <span class="flex-1" />
              <svg width="190" height="44" viewBox="0 0 190 44" role="img" :aria-label="view.modelCircuit ?? ''" class="block shrink-0 text-slate-700 dark:text-slate-300" font-family="IBM Plex Sans, sans-serif">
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

            <div class="flex flex-wrap items-start gap-x-5 gap-y-2.5 px-3.5 pt-2.5 pb-3">
              <div v-for="column in view.modelColumns" :key="column.key" class="flex min-w-[64px] flex-col gap-px">
                <span class="text-[11px] whitespace-nowrap text-neutral-500 dark:text-neutral-400" :title="column.title">{{ column.label }}</span>
                <span v-if="card.model.cells[column.key].absent" class="text-[12px] leading-[22px] text-neutral-400 dark:text-neutral-500">{{ card.model.cells[column.key].absent }}</span>
                <span v-else class="font-mono text-[15px] font-semibold whitespace-nowrap">
                  <span :class="card.model.cells[column.key].value === '—' ? 'text-neutral-300 dark:text-neutral-600' : modelInk(card.model.cells[column.key])">{{ card.model.cells[column.key].value }}</span><span v-if="card.model.cells[column.key].unit" class="readings-unit">{{ card.model.cells[column.key].unit }}</span><span v-if="card.model.cells[column.key].tag" class="readings-limit" :title="card.model.cells[column.key].tagTitle">{{ card.model.cells[column.key].tag }}</span>
                </span>
              </div>
              <div v-if="card.model.band" class="flex flex-col gap-0.5">
                <span
                  class="text-[11px] whitespace-nowrap text-neutral-500 dark:text-neutral-400"
                  :title="modelKind === 'Loudspeaker' ? COLUMN_TITLES['f1 / f2'] : 'The band the model was fitted over, on the sweep. The amber tick is the self-resonance.'"
                >
                  {{ modelKind === 'Loudspeaker' ? 'f1 – f2' : 'Fitted over' }}
                </span>
                <svg :width="view.bandWidth" height="18" :viewBox="`0 0 ${view.bandWidth} 18`" aria-hidden="true" class="block">
                  <path :d="`M4 9 H${view.bandWidth - 4}`" class="stroke-neutral-200 dark:stroke-neutral-700" stroke-width="4" stroke-linecap="round" />
                  <path v-for="x in view.bandTicks" :key="x" :d="`M${x.toFixed(1)} 5 V13`" class="stroke-neutral-300 dark:stroke-neutral-600" />
                  <path :d="`M${card.model.band.fromX.toFixed(1)} 9 H${card.model.band.toX.toFixed(1)}`" :stroke="runColor(card.run)" stroke-width="6" stroke-linecap="round" />
                  <path v-if="card.model.band.tickX !== null" :d="`M${card.model.band.tickX.toFixed(1)} 1 V17`" class="stroke-amber-600 dark:stroke-amber-400" stroke-width="2" />
                </svg>
                <span class="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">{{ card.model.band.label }}</span>
              </div>
            </div>

            <div v-if="card.model.notes.length > 0" class="readings-model-notes flex items-start gap-2 border-t border-neutral-100 px-3.5 py-2 text-[12px] dark:border-neutral-800/60">
              <svg class="mt-px shrink-0 text-amber-600 dark:text-amber-400" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
              </svg>
              <div class="flex flex-col gap-1">
                <p v-for="note in card.model.notes" :key="note">{{ note }}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Added mass: the parameters one sweep cannot give, from two of the cards above -->
      <section
        v-if="modelKind === 'Loudspeaker'"
        class="readings-model-loudspeaker overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800"
        aria-label="Added mass"
      >
        <div class="readings-model-head flex items-center gap-3 px-3.5 py-2">
          <span class="readings-model-glyph flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-lg" :class="KIND_INK.Loudspeaker">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M6 20h12l-2-9H8zM9.5 11a2.5 2.5 0 0 1 5 0M12 4v4" />
            </svg>
          </span>
          <div class="flex min-w-0 flex-col">
            <span class="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">Added mass</span>
            <span class="readings-model-sub text-[11.5px]">Mms, Cms, Vas and Bl from a free-air run and the same driver with a known mass on its cone</span>
          </div>
        </div>

        <div class="@container flex flex-col gap-3 px-3.5 pt-2.5 pb-3">
          <p v-if="massCandidates.length < 2" class="text-[12.5px] text-neutral-600 dark:text-neutral-300">
            Needs two curves of the same driver on the chart, each with one resonance: the free-air run and the run with the mass on.
            Measure both with Smoothing None, save them, and check them in History (or leave one as the measurement on screen).
            {{ massCandidates.length === 1 ? 'One curve on the chart qualifies so far.' : 'No curve on the chart qualifies yet.' }}
          </p>

          <div class="grid grid-cols-2 gap-x-3 gap-y-2.5 @[560px]:grid-cols-4">
            <label v-if="massPair" class="tb-field">
              <span class="font-semibold text-neutral-600 dark:text-neutral-300" title="The driver with nothing added. By default the curve with the highest fs.">Free-air run</span>
              <select class="tb-input h-[34px]" :value="massPair.free.id" @change="freeId = ($event.target as HTMLSelectElement).value">
                <option v-for="c in massCandidates" :key="c.id" v-memo="[c.id, c.name, c.resonance.fsHz]" :value="c.id">{{ c.name }} · {{ formatHz(c.resonance.fsHz) }}</option>
              </select>
            </label>
            <label v-if="massPair" class="tb-field">
              <span class="font-semibold text-neutral-600 dark:text-neutral-300" title="The same driver with the mass on. By default the curve with the lowest fs.">Mass-loaded run</span>
              <select class="tb-input h-[34px]" :value="massPair.loaded.id" @change="loadedId = ($event.target as HTMLSelectElement).value">
                <option v-for="c in massCandidates" :key="c.id" v-memo="[c.id, c.name, c.resonance.fsHz]" :value="c.id">{{ c.name }} · {{ formatHz(c.resonance.fsHz) }}</option>
              </select>
            </label>
            <label class="tb-field">
              <span class="font-semibold text-neutral-600 dark:text-neutral-300" title="What was added to the cone, weighed to 0.1 g. Aim for a mass that lowers fs by 25 to 50 %.">Added mass</span>
              <span class="tb-input flex h-[34px] items-center gap-1.5 focus-within:border-blue-600 focus-within:ring-[3px] focus-within:ring-blue-200 dark:focus-within:ring-blue-900">
                <input
                  type="number"
                  step="any"
                  aria-label="Added mass in grams"
                  class="min-w-0 flex-1 bg-transparent font-mono text-[14px] outline-none"
                  :value="drafts.show('mass', addedMassG ?? '')"
                  @input="drafts.type('mass', $event)"
                  @change="commitMass"
                  @blur="drafts.end('mass')"
                />
                <span class="text-[12px] text-neutral-500">g</span>
              </span>
            </label>
            <div class="tb-field">
              <span class="font-semibold text-neutral-600 dark:text-neutral-300" title="The cone's effective area, π·(D/2)² with D measured to the middle of the surround on each side. Needed for Vas only. The Ø box converts a diameter.">Sd</span>
              <div class="flex gap-1.5">
                <label class="tb-input flex h-[34px] min-w-0 flex-1 items-center gap-1.5 focus-within:border-blue-600 focus-within:ring-[3px] focus-within:ring-blue-200 dark:focus-within:ring-blue-900">
                  <input
                    type="number"
                    step="any"
                    aria-label="Sd, the cone area, in square centimetres"
                    class="min-w-0 flex-1 bg-transparent font-mono text-[14px] outline-none"
                    :value="drafts.show('sd', sdCm2 ?? '')"
                    @input="drafts.type('sd', $event)"
                    @change="commitSd"
                    @blur="drafts.end('sd')"
                  />
                  <span class="text-[12px] text-neutral-500">cm²</span>
                </label>
                <label class="tb-input flex h-[34px] w-[74px] shrink-0 items-center gap-1 focus-within:border-blue-600 focus-within:ring-[3px] focus-within:ring-blue-200 dark:focus-within:ring-blue-900" title="Type the effective diameter to fill in Sd">
                  <span class="text-[12px] text-neutral-500">Ø</span>
                  <input type="number" step="any" aria-label="Effective cone diameter in centimetres, converted to Sd" class="min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none" @change="commitDiameter" />
                  <span class="text-[11px] text-neutral-500">cm</span>
                </label>
              </div>
            </div>
          </div>

          <div v-if="massPair" class="flex flex-wrap items-start gap-x-5 gap-y-2.5">
            <div class="flex flex-col gap-px">
              <span class="text-[11px] whitespace-nowrap text-neutral-500 dark:text-neutral-400" title="Free-air fs, then the loaded fs, and how far the mass pulled it down.">fs → fs′</span>
              <span class="font-mono text-[15px] font-semibold whitespace-nowrap text-amber-700 dark:text-amber-400">
                {{ formatHz(massPair.free.resonance.fsHz) }} → {{ formatHz(massPair.loaded.resonance.fsHz) }}
              </span>
            </div>
            <template v-if="massFigures">
              <div v-for="key in (['mms', 'cms', 'vas', 'bl'] as const)" :key="key" class="flex min-w-[64px] flex-col gap-px">
                <span class="text-[11px] whitespace-nowrap text-neutral-500 dark:text-neutral-400" :title="MASS_FIGURE_TITLES[key]">{{ { mms: 'Mms', cms: 'Cms', vas: 'Vas', bl: 'Bl' }[key] }}</span>
                <span class="font-mono text-[15px] font-semibold whitespace-nowrap" :class="massFigures[key] === '—' ? 'text-neutral-300 dark:text-neutral-600' : INK.plain">{{ massFigures[key] }}</span>
              </div>
            </template>
          </div>
        </div>

        <div v-if="massNotes.length > 0" class="readings-model-notes flex items-start gap-2 border-t border-neutral-100 px-3.5 py-2 text-[12px] dark:border-neutral-800/60">
          <svg class="mt-px shrink-0 text-amber-600 dark:text-amber-400" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
          </svg>
          <div class="flex flex-col gap-1">
            <p v-for="note in massNotes" :key="note">{{ note }}</p>
          </div>
        </div>
      </section>

      <div v-if="anyEdge" class="flex justify-end text-[12px] text-neutral-500 dark:text-neutral-400">
        <span><span class="readings-limit ml-0">edge</span> = at the sweep limit</span>
      </div>
    </div>
  </CollapsibleSection>
</template>
