<script setup lang="ts">
/**
 * The results drawer's History tab: one row per stored result (Joost, 2026-12-09). It merges the two
 * lists every other screen still shows — the History checklist (tick it to draw it) and History
 * details (date, headline, actions) — which listed the same result twice, once in each.
 *
 * <p>A row reads left to right: a <b>view toggle</b> (draw it on the chart or not — the checklist's
 * checkbox, as a button that says what it does), the swatch the chart draws it in, its name with the
 * SIM and SUSPECT chips and any note, the date, the headline figure, its own annotations, and a
 * <b>⋯</b> menu holding Edit, Re-analyse, the CSV links, Report and Delete (HistoryRowMenu.vue).
 * One grid for every row, so the columns line up down the list.</p>
 *
 * <p>The header tools — Import sim… and the plotted count — are the section's
 * header-right, which the drawer moves into its tab strip (layout/drawerTabContext.ts).</p>
 *
 * <p>It also owns what History details owned and nothing else did: <b>loading the list</b> for the
 * open measurement, on every change of it. A screen that drops History details for this must not
 * be left with nothing calling `load`.</p>
 *
 * <p>Built for the FFT screen first; the other screens keep the checklist and History details until
 * each is ported, which is why both components are left as they are.</p>
 */
import { computed, reactive, ref, watch } from 'vue'
import { api, type MeasurementSummary } from '../api/client'
import { useProjects } from '../composables/useProjects'
import { useMeasurements } from '../composables/useMeasurements'
import { useSweep } from '../composables/useSweep'
import { useAnnotations } from '../composables/useAnnotations'
import { useAppTheme } from '../composables/useAppTheme'
import {
  FFT_SPECTRUM_KIND,
  THD_VS_AMPLITUDE_KIND,
  THD_VS_FREQUENCY_KIND,
  isFrequencyResponseKind,
  isImpedanceKind,
  isImpulseResponseKind,
  isOscilloscopeKind,
  isSweepKind,
} from '../measurements/kinds'
import { groupHistory, isSimulation, showsGroupHeaders } from '../measurements/historyGroups'
import { historySuspectTitle } from '../sweep/suspect'
import { curveRunDash, dashAttr, familyRunDash, impedanceRunDash, sweepOverlayStyledDash } from '../measurements/sweepOverlayStyles'
import type { OverlayEntry } from '../composables/useMeasurements'
import { curveOverlayScreen, sweepOverlayScreen } from '../measurements/overlayScope'
import { crosstalkRunDash, responseResultPair, visibleCurveOverlays } from '../measurements/responseOverlayColors'
import { useFrequencyResponse } from '../composables/useFrequencyResponse'
import { useImpedance } from '../composables/useImpedance'
import { useOutputImpedance } from '../composables/useOutputImpedance'
import { fftOverlayColor } from '../measurements/spectrumOverlayColors'
import { useLineStyles } from '../composables/useLineStyles'
import { useOscilloscope } from '../composables/useOscilloscope'
import { useCmrr } from '../composables/useCmrr'
import { useInputNoise } from '../composables/useInputNoise'
import { useMonitor } from '../composables/useMonitor'
import { useWowFlutter } from '../composables/useWowFlutter'
import { usePotTracking } from '../composables/usePotTracking'
import { scopeInks, storedCaptureSwatch } from '../scope/traceInks'
import { openSimulationImport } from '../measurements/simulationImport'
import AnnotationToggle from './AnnotationToggle.vue'
import CollapsibleSection from './CollapsibleSection.vue'
import HistoryRowMenu from './HistoryRowMenu.vue'
import EditMeasurementDialog from './EditMeasurementDialog.vue'
import SimulationReanalyzeDialog from './SimulationReanalyzeDialog.vue'
import AcSimulationReanalyzeDialog from './AcSimulationReanalyzeDialog.vue'
import AcImpedanceReanalyzeDialog from './AcImpedanceReanalyzeDialog.vue'

const emit = defineEmits<{ error: [message: string]; report: [resultId: number] }>()

const props = withDefaults(
  defineProps<{
    /**
     * The impulse screen's stored runs while one of its four curve views is on screen (impulse,
     * harmonics, step, decay), which tell a run by its dash, `impulse.run.N`: the list the chart
     * counts slots over, whether a live run is drawn, and the line run 0 stands in for. Null on the
     * gated response, which tells a run by its colour, and on a decay surface. Only that screen
     * passes it, the view being App's.
     */
    impulseRuns?: { drawn: OverlayEntry[]; liveDrawn: boolean; quantityRole: string } | null
  }>(),
  { impulseRuns: null },
)

const { currentTypeId, types } = useProjects()
const { items, overlays, filter, error, load, remove, reloadOverlay, addOverlay, setOverlayVisible, visibleOverlayCount } =
  useMeasurements()
const { points: sweepPoints } = useSweep()
const { traces: responseTraces } = useFrequencyResponse()
const { traces: impedanceTraces } = useImpedance()
const { trace: outputImpedanceTrace } = useOutputImpedance()
const { source: annotationSource, show: showAnnotations } = useAnnotations()
const { isDark } = useAppTheme()

const currentKind = computed(() => types.value.find((t) => t.id === currentTypeId.value)?.kind ?? null)
const groups = computed(() => groupHistory(items.value))
const withHeaders = computed(() => showsGroupHeaders(groups.value))

// ---- the list, filtered by date -----------------------------------------------------------------
const form = reactive({ fromDate: '', toDate: '' })

function applyFilter() {
  filter.value = {
    measurementTypeId: currentTypeId.value ?? undefined,
    from: form.fromDate ? new Date(`${form.fromDate}T00:00:00Z`).toISOString() : undefined,
    // Exclusive upper bound server-side, so a day is added to keep the picked end date's own results.
    to: form.toDate ? new Date(new Date(`${form.toDate}T00:00:00Z`).getTime() + 86_400_000).toISOString() : undefined,
  }
  void load()
}

watch(currentTypeId, applyFilter, { immediate: true })

// ---- drawing it ---------------------------------------------------------------------------------
function isShown(resultId: number): boolean {
  return overlays.value.find((o) => o.id === resultId)?.visible ?? false
}

async function toggleShown(item: MeasurementSummary) {
  try {
    if (isShown(item.resultId)) setOverlayVisible(item.resultId, false)
    else if (currentKind.value !== null) await addOverlay(item.resultId)
  } catch (e) {
    emit('error', (e as Error).message)
  }
}

// The chart line styles, so a swatch is the colour the chart draws its run in (charts/lineStyles.ts).
const lineStyles = useLineStyles()
const { record: scopeRecord } = useOscilloscope()
const { status: cmrrStatus } = useCmrr()
const { status: inputNoiseStatus } = useInputNoise()
const { status: monitorStatus } = useMonitor()
const { status: wowFlutterStatus } = useWowFlutter()
const { status: potTrackingStatus } = usePotTracking()

/**
 * The swatch: how the chart tells this run apart — a colour on the FFT and response charts, a dash
 * on the sweep charts. Null while the run is not drawn, the slot staying so nothing shifts.
 */
function swatchFor(resultId: number): { color?: string; dash?: string } | null {
  if (!isShown(resultId)) return null
  const kind = currentKind.value
  if (kind === FFT_SPECTRUM_KIND) {
    return { color: fftOverlayColor(overlays.value, resultId, isDark.value, lineStyles.settings.value, lineStyles.overrides.value) }
  }
  if (isSweepKind(kind)) {
    const dash = sweepOverlayStyledDash(
      overlays.value,
      resultId,
      sweepPoints.value.length > 0,
      sweepOverlayScreen(kind),
      isDark.value,
      lineStyles.settings.value,
      lineStyles.overrides.value,
    )
    return { dash: dashAttr(dash) ?? '' }
  }
  const screen = curveOverlayScreen(kind)
  if (screen === 'ImpulseResponse' && props.impulseRuns) {
    const r = props.impulseRuns
    const dash = familyRunDash('impulse', r.drawn, resultId, r.liveDrawn, r.quantityRole, lineStyles.settings.value, lineStyles.overrides.value)
    return dash === null ? null : { dash: dashAttr(dash) ?? '' }
  }
  if (screen === 'Response' || screen === 'SteppedResponse' || screen === 'ImpulseResponse') {
    const drawn = visibleCurveOverlays(overlays.value, screen)
    if (drawn.some((o) => o.id === resultId)) {
      const pair = responseResultPair(drawn, resultId, lineStyles.settings.value, lineStyles.overrides.value)
      return { color: isDark.value ? pair[1] : pair[0] }
    }
  }
  if (screen === 'Crosstalk') {
    // The crosstalk chart tells a stored run by its dash, the colour saying which channel drove.
    const live = responseTraces.value.some((t) => t.kind === 'CrosstalkLeftToRight' || t.kind === 'CrosstalkRightToLeft')
    const dash = crosstalkRunDash(visibleCurveOverlays(overlays.value, 'Crosstalk'), resultId, live, lineStyles.settings.value, lineStyles.overrides.value)
    return { dash: dashAttr(dash) ?? '' }
  }
  if (screen === 'Impedance' || screen === 'OutputImpedance') {
    // A stored impedance run is told apart by its dash, which its |Z| and phase curves share.
    const live =
      screen === 'Impedance' ? impedanceTraces.value.some((t) => t.kind === 'Impedance') : outputImpedanceTrace.value !== null
    const dash = impedanceRunDash(visibleCurveOverlays(overlays.value, screen), resultId, live, lineStyles.settings.value, lineStyles.overrides.value)
    return { dash: dashAttr(dash) ?? '' }
  }
  if (screen === 'Cmrr' || screen === 'InputNoise' || screen === 'Monitor' || screen === 'WowFlutter' || screen === 'PotTracking') {
    // The curve screens tell a stored run apart by its dash, the colour being its input's.
    const live =
      screen === 'Cmrr'
        ? cmrrStatus.value?.curves != null
        : screen === 'InputNoise'
          ? inputNoiseStatus.value?.curves != null
          : screen === 'Monitor'
            ? (monitorStatus.value?.pointCount ?? 0) > 0
            : screen === 'WowFlutter'
              ? wowFlutterStatus.value?.left != null || wowFlutterStatus.value?.right != null
              : (potTrackingStatus.value?.bins.length ?? 0) > 0
    const dash = curveRunDash(
      visibleCurveOverlays(overlays.value, screen),
      resultId,
      live,
      screen === 'PotTracking' ? 'pot.trace' : 'curve.left',
      lineStyles.settings.value,
      lineStyles.overrides.value,
    )
    return { dash: dashAttr(dash) ?? '' }
  }
  if (screen === 'Oscilloscope') {
    // A stored capture is told apart by its colour, the scope drawing nothing it captured dashed.
    const live = (scopeRecord.value?.channels?.length ?? 0) > 0
    const inks = scopeInks(isDark.value, lineStyles.settings.value, lineStyles.overrides.value)
    const color = storedCaptureSwatch(overlays.value, resultId, live, inks, lineStyles.overrides.value)
    if (color) return { color }
  }
  return { dash: '' }
}

// ---- annotations --------------------------------------------------------------------------------
function annotationTitle(item: MeasurementSummary): string {
  if (annotationSource.value === item.resultId) return "This result's annotations are on the charts. Click to hide them."
  const count = item.annotationCount
  return count === 0
    ? `"${item.name}" has no annotations. Showing it lets you add some, which are saved to that result.`
    : `Show the ${count} annotation${count === 1 ? '' : 's'} saved with "${item.name}".`
}

async function onAnnotationToggle(resultId: number) {
  try {
    await showAnnotations(resultId)
  } catch (e) {
    emit('error', (e as Error).message)
  }
}

// ---- importing a simulation ---------------------------------------------------------------------
const canImport = computed(
  () =>
    currentKind.value === FFT_SPECTRUM_KIND ||
    isFrequencyResponseKind(currentKind.value) ||
    isImpedanceKind(currentKind.value) ||
    currentKind.value === THD_VS_FREQUENCY_KIND ||
    currentKind.value === THD_VS_AMPLITUDE_KIND ||
    isOscilloscopeKind(currentKind.value),
)

const importsWhat = computed(() => {
  if (isImpedanceKind(currentKind.value)) return 'a voltage and a current from a simulated .ac sweep'
  if (isFrequencyResponseKind(currentKind.value)) return 'a simulated .ac sweep'
  if (currentKind.value === THD_VS_FREQUENCY_KIND) return 'a tone-stepped (.step) simulated .tran run as a sweep'
  if (currentKind.value === THD_VS_AMPLITUDE_KIND) return 'a level-stepped (.step) simulated .tran run as a sweep'
  if (isOscilloscopeKind(currentKind.value)) return 'a simulated .tran run as a waveform'
  return 'a simulated .tran run'
})

// ---- the row's actions --------------------------------------------------------------------------
function csvLinksFor(item: MeasurementSummary) {
  if (!isImpulseResponseKind(currentKind.value)) return [{ label: 'CSV', href: api.measurementCsvExportUrl(item.resultId) }]
  // An impulse response's three grids cannot share a table -- see CsvExporter.ExportImpulse.
  return [
    { label: 'CSV — impulse', href: api.measurementCsvExportUrl(item.resultId), title: 'The impulse response itself, one row per sample, at full resolution.' },
    { label: 'CSV — curves', href: api.measurementCsvExportUrl(item.resultId, 'curves'), title: 'The gated magnitude, phase and coherence against frequency.' },
    { label: 'CSV — harmonics', href: api.measurementCsvExportUrl(item.resultId, 'harmonics'), title: 'The harmonic-distortion curves against fundamental frequency.' },
  ]
}

/** Only an imported simulation carries what re-analysing works from, and a sweep or waveform cannot. */
const canReanalyseKind = computed(() => !isSweepKind(currentKind.value) && !isOscilloscopeKind(currentKind.value))

const reanalyseTitle = computed(() => {
  if (isImpedanceKind(currentKind.value)) return 'Turn this simulated impedance over, rebuilt from the curve stored with it.'
  if (isFrequencyResponseKind(currentKind.value)) return 'Change the band, the bandwidth reference or the level offset and rebuild the curves.'
  return 'Change the window, FFT size, level offset, start time or band and recompute the spectrum from the stored samples.'
})

const editingItem = ref<MeasurementSummary | null>(null)
const editOpen = ref(false)
function onEdit(item: MeasurementSummary) {
  editingItem.value = item
  editOpen.value = true
}

const reanalyseId = ref<number | null>(null)
const reanalyseOpen = ref(false)
const reanalyseAcOpen = ref(false)
const reanalyseImpedanceOpen = ref(false)
// Which dialog is decided by the measurement's kind, not the row.
function onReanalyse(item: MeasurementSummary) {
  reanalyseId.value = item.resultId
  if (isImpedanceKind(currentKind.value)) reanalyseImpedanceOpen.value = true
  else if (isFrequencyResponseKind(currentKind.value)) reanalyseAcOpen.value = true
  else reanalyseOpen.value = true
}

async function onReanalysed(resultId: number) {
  try {
    await load()
    await reloadOverlay(resultId)
  } catch (e) {
    emit('error', (e as Error).message)
  }
}

async function onDelete(item: MeasurementSummary) {
  try {
    await remove(item.resultId)
  } catch (e) {
    emit('error', (e as Error).message)
  }
}

function headline(item: MeasurementSummary): string {
  return Object.entries(item.channelHeadlines ?? {})
    .map(([channel, h]) => `ch${channel} THD ${h.thdPercent.toFixed(3)} %`)
    .join(' · ')
}

/** One grid for every row: toggle, swatch, name, date, headline, annotations, menu. */
const ROW_GRID = 'grid grid-cols-[28px_22px_minmax(0,1fr)_auto_auto_28px_28px] items-center gap-x-2'
</script>

<template>
  <CollapsibleSection title="History" size="xs">
    <template #header-right>
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-if="canImport && currentTypeId !== null"
          type="button"
          class="h-[26px] rounded-md border px-2 text-[12px] btn-action"
          :title="`Import ${importsWhat} (.raw or .qraw) as a trace on this chart.`"
          @click="openSimulationImport()"
        >
          Import sim…
        </button>
        <span
          v-if="currentKind !== null && items.length > 0"
          class="font-mono text-[10.5px] text-neutral-400 dark:text-neutral-500"
          :title="`${visibleOverlayCount(currentKind)} of ${items.length} history items plotted.`"
        >
          {{ visibleOverlayCount(currentKind) }}/{{ items.length }}
        </span>
      </div>
    </template>

    <!-- The date filter is in the body rather than the strip: in the strip it squeezed the tabs
         into a scrollbar at the drawer's ordinary width. -->
    <div v-if="currentTypeId !== null" class="mb-1.5 flex flex-wrap items-center gap-3 text-[12px] text-neutral-500 dark:text-neutral-400">
      <label class="flex items-center gap-1.5">
        From
        <input v-model="form.fromDate" type="date" class="tb-input h-[26px] w-[8.5rem] text-[12px]" @change="applyFilter" />
      </label>
      <label class="flex items-center gap-1.5">
        To
        <input v-model="form.toDate" type="date" class="tb-input h-[26px] w-[8.5rem] text-[12px]" @change="applyFilter" />
      </label>
    </div>
    <p v-if="error" class="text-xs text-red-600 dark:text-red-400">{{ error }}</p>
    <p v-if="currentTypeId === null" class="text-xs text-neutral-400 dark:text-neutral-600">No measurement selected.</p>
    <template v-else>
      <div v-for="group in groups" :key="group.id" class="flex flex-col" data-history-group>
        <p
          v-if="withHeaders"
          class="mt-2 pb-1 text-[10.5px] font-semibold tracking-[0.06em] text-neutral-400 uppercase first:mt-0 dark:text-neutral-500"
        >
          {{ group.label }}
        </p>
        <div
          v-for="item in group.items"
          :key="item.resultId"
          :class="ROW_GRID"
          class="min-h-[36px] border-t border-neutral-100 text-[13px] first:border-t-0 dark:border-neutral-800"
          data-history-row
        >
          <!-- The view toggle: the checklist's checkbox, as a button that says what it does. -->
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center rounded-md"
            :class="
              isShown(item.resultId)
                ? 'text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40'
                : 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200'
            "
            :aria-pressed="isShown(item.resultId)"
            :aria-label="isShown(item.resultId) ? `Hide ${item.name} from the chart` : `Show ${item.name} on the chart`"
            :title="isShown(item.resultId) ? 'On the chart. Click to hide it.' : 'Show it on the chart.'"
            @click="toggleShown(item)"
          >
            <svg v-if="isShown(item.resultId)" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9.9 4.24A9.6 9.6 0 0 1 12 4c6.4 0 10 7 10 7a17 17 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
              <path d="M2 2l20 20" />
            </svg>
          </button>

          <!-- Reserved even while hidden, so showing a run does not shift every name. -->
          <svg width="22" height="6" viewBox="0 0 22 6" aria-hidden="true" class="overflow-visible text-neutral-500 dark:text-neutral-400">
            <line
              v-if="swatchFor(item.resultId)"
              x1="0"
              y1="3"
              x2="22"
              y2="3"
              :stroke="swatchFor(item.resultId)?.color ?? 'currentColor'"
              :stroke-width="swatchFor(item.resultId)?.color ? 2.5 : 1.5"
              stroke-linecap="round"
              :stroke-dasharray="swatchFor(item.resultId)?.dash || undefined"
            />
          </svg>

          <span class="flex min-w-0 items-center gap-1.5">
            <span class="truncate text-neutral-900 dark:text-neutral-100" :title="item.notes ? `${item.name} — ${item.notes}` : item.name">{{ item.name }}</span>
            <span
              v-if="isSimulation(item)"
              class="shrink-0 rounded bg-violet-100 px-1 text-[9px] font-semibold tracking-wide text-violet-700 uppercase dark:bg-violet-950 dark:text-violet-300"
              title="Imported from an LTspice simulation, not measured."
            >
              sim
            </span>
            <span
              v-if="item.suspect"
              class="shrink-0 rounded bg-amber-100 px-1 text-[9px] font-semibold tracking-wide text-amber-800 uppercase dark:bg-amber-950 dark:text-amber-300"
              :title="historySuspectTitle(item.suspect, isSweepKind(currentKind))"
            >
              suspect
            </span>
            <span v-if="item.notes" class="truncate text-neutral-400 dark:text-neutral-500">— {{ item.notes }}</span>
          </span>

          <span class="whitespace-nowrap text-[12px] text-neutral-500 tabular-nums dark:text-neutral-400">
            {{ new Date(item.timestampUtc).toLocaleString() }}
          </span>
          <span class="whitespace-nowrap font-mono text-[11.5px] text-neutral-500 dark:text-neutral-400">{{ headline(item) }}</span>

          <AnnotationToggle
            :active="annotationSource === item.resultId"
            :empty="item.annotationCount === 0"
            :title="annotationTitle(item)"
            @click="onAnnotationToggle(item.resultId)"
          />

          <HistoryRowMenu
            :name="item.name"
            :csv-links="csvLinksFor(item)"
            :can-reanalyse="isSimulation(item) && canReanalyseKind"
            :reanalyse-title="reanalyseTitle"
            @edit="onEdit(item)"
            @reanalyse="onReanalyse(item)"
            @report="emit('report', item.resultId)"
            @delete="onDelete(item)"
          />
        </div>
      </div>
      <p v-if="items.length === 0" class="text-xs text-neutral-400 dark:text-neutral-600">No measurements saved yet.</p>
    </template>

    <EditMeasurementDialog :open="editOpen" :item="editingItem" @close="editOpen = false" />
    <SimulationReanalyzeDialog :open="reanalyseOpen" :result-id="reanalyseId" @close="reanalyseOpen = false" @reanalyzed="onReanalysed" />
    <AcSimulationReanalyzeDialog :open="reanalyseAcOpen" :result-id="reanalyseId" @close="reanalyseAcOpen = false" @reanalyzed="onReanalysed" />
    <AcImpedanceReanalyzeDialog :open="reanalyseImpedanceOpen" :result-id="reanalyseId" @close="reanalyseImpedanceOpen = false" @reanalyzed="onReanalysed" />
  </CollapsibleSection>
</template>
