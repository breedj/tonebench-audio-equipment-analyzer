<script setup lang="ts">
import { computed, nextTick } from 'vue'
import type { ImpedanceView, ImpedanceZScale } from '../api/client'
import type { ZoomWindow } from '../charts/zoomHistory'
import type { Viewport } from '../charts/planeTransform'
import type { PlaneAxisWindow } from '../impedance/planeAxis'
import PlaneSetAxisPopover from './PlaneSetAxisPopover.vue'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { curveOverlayScreen } from '../measurements/overlayScope'
import { SWEEP_OVERLAY_DASH, impedanceRunDash, impedanceRunDashName } from '../measurements/sweepOverlayStyles'
import { LINE_ROLES, resolveLineStyle, resolvedDashName, resultLineKey, type LineStyleOverride } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import LineStylePicker from './LineStylePicker.vue'
import { formatOhms } from '../impedance/equivalent'
import { sweepLimit, sweepLimitTitle } from '../impedance/readingsTable'
import { impedanceReadings } from '../impedance/readings'
import { formatHz } from '../response/format'
import { useAppTheme } from '../composables/useAppTheme'
import ChartZoomControls from './ChartZoomControls.vue'
import ExpandToggle from './ExpandToggle.vue'
import ResponseSetAxisPopover from './ResponseSetAxisPopover.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The impedance chart card's three rows above the plot (HANDOVER.md §2.4–2.6, §3.6): the status
 * strip, the toolbar and the legend row — the response card's shape (ResponseChartChrome), drawn
 * inside whichever of the two impedance charts the view shows through its `chrome` slot, so the
 * chart's own root stays the card for ExpandToggle and the height fit.
 *
 * <p>The toolbar's chips are the curve's three headline figures — the lowest |Z|, the median and the
 * peak, with the frequency of each extreme — off the live measurement, by impedance/readings.ts, the
 * Readings tab's own arithmetic, so the two cannot disagree.</p>
 *
 * <p><b>Every switch is a model, never held here</b>: the view, the traces, the scale, the line
 * style and Autofit each measurement are App.vue's refs, the ones the rail's Display and Range
 * panels write.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    runDone?: number
    runTotal?: number
    runDetail?: string | null
    runSettings?: string | null
    traces: ImpedanceTrace[]
    referenceOhms: number
    generatorAmpDbv: number | null
    zoomed: boolean
    canGoBack: boolean
    expandTarget: HTMLElement | null | undefined
    /** The |Z| chart's window on screen, for Set axis to open on; null under the complex plane. */
    currentWindow: () => ZoomWindow | null
    /** The complex plane's R/X window on screen, and the way to set one; absent under |Z| + phase. */
    planeWindow?: () => Viewport | null
    setPlaneWindow?: (window: Viewport) => void
    xFromHz: number
    xToHz: number
    zTopOhms: number
    zBottomOhms: number
    /** Every stored result loaded; the chips are this screen's, drawn or not. */
    overlays: OverlayEntry[]
    /** The drawn ones, in the chart's order — what the dash is counted over. */
    drawnOverlays: OverlayEntry[]
  }>(),
  { runTone: 'idle', runLabel: 'Idle', runDone: 0, runTotal: 0, runDetail: null, runSettings: null },
)

const emit = defineEmits<{ autofit: []; back: []; reset: []; setAxis: [window: ZoomWindow] }>()

const view = defineModel<ImpedanceView>('view', { required: true })
const showPhase = defineModel<boolean>('showPhase', { required: true })
const showCoherence = defineModel<boolean>('showCoherence', { required: true })
const showShortCal = defineModel<boolean>('showShortCal', { required: true })
const zScale = defineModel<ImpedanceZScale>('zScale', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })
const showDataPoints = defineModel<boolean>('showDataPoints', { required: true })
const autofitOnDone = defineModel<boolean>('autofitOnDone', { required: true })

const { isDark } = useAppTheme()
const { setOverlayVisible } = useMeasurements()

const runLook = computed(() => runToneLook(props.runTone))
const runFraction = computed(() => progressFraction(props.runTone, props.runDone, props.runTotal))
const bode = computed(() => view.value === 'Bode')
const live = computed(() => props.traces.find((t) => t.kind === 'Impedance') ?? null)
const hasData = computed(() => live.value !== null && live.value.freqHz.length > 0)

/**
 * Min, median and peak |Z| of the live curve — the Readings tab's figures, on the chart.
 *
 * <p>An extreme on the first or last column carries the Readings table's <b>edge</b> tag (HANDOVER.md
 * §7): a curve still rising where the sweep stopped "peaks" at the top frequency, and on a chip
 * beside a real resonance's figure that reads as one.</p>
 */
const readoutChips = computed(() => {
  const trace = live.value
  const r = trace ? impedanceReadings(trace, props.referenceOhms, props.generatorAmpDbv) : null
  if (!trace || !r) return []
  const minEdge = sweepLimitTitle('minimum', sweepLimit(r.min.freqHz, trace))
  const peakEdge = sweepLimitTitle('peak', sweepLimit(r.peak.freqHz, trace))
  return [
    { key: 'min', label: 'Min |Z|', value: formatOhms(r.min.ohms), at: r.min.freqHz, edge: minEdge, ink: 'border-l-blue-600 dark:border-l-blue-400', title: minEdge ?? 'The lowest |Z| on the curve: the worst-case load.' },
    { key: 'median', label: 'Median', value: formatOhms(r.medianOhms), at: null, edge: undefined, ink: 'border-l-neutral-400 dark:border-l-neutral-500', title: 'The median |Z| over the curve’s columns.' },
    { key: 'peak', label: 'Peak |Z|', value: formatOhms(r.peak.ohms), at: r.peak.freqHz, edge: peakEdge, ink: 'border-l-red-600 dark:border-l-red-400', title: peakEdge ?? 'The highest |Z| on the curve — for a driver, its resonance.' },
  ]
})

/**
 * The line styles (charts/lineStyles.ts): each sample on this row is its line's, from the open
 * measurement's own choice, then the bench's, then the built-in — what the chart draws.
 */
const { settings: lineStyleSettings, overrides: storedOverrides, setOverride } = useLineStyles()
function lineOf(role: string) {
  const resolved = resolveLineStyle(role, isDark.value, lineStyleSettings.value, storedOverrides.value)
  return {
    role,
    label: LINE_ROLES[role]?.label ?? role,
    color: resolved.color,
    dash: resolved.dash,
    dashName: resolvedDashName(role, lineStyleSettings.value, storedOverrides.value),
    overridden: storedOverrides.value[role] !== undefined,
  }
}
function changeLine(key: string, override: LineStyleOverride) {
  setOverride(key, { ...storedOverrides.value[key], ...override })
}
const lines = computed(() => ({
  z: lineOf('imp.z'),
  phase: lineOf('imp.phase'),
  coherence: lineOf('imp.coherence'),
  short: lineOf('imp.short'),
}))

/** Every stored result this screen can draw, drawn or not; the eye on each chip is the same as History's. */
const historyChips = computed(() =>
  props.overlays
    .filter((o) => (o.impedanceTraces?.length ?? 0) > 0 && curveOverlayScreen(o.detail.kind) === 'Impedance')
    .map((o) => {
      // The chart's own rule, so a chip and its curves share a dash: the run's slot among the drawn
      // ones, or the dash set on that result. A hidden one has no slot and shows the first.
      const dash = o.visible
        ? impedanceRunDash(props.drawnOverlays, o.id, hasData.value, lineStyleSettings.value, storedOverrides.value)
        : SWEEP_OVERLAY_DASH[0]
      const key = resultLineKey(o.id, 'run')
      return {
        id: o.id,
        name: o.detail.name,
        visible: o.visible,
        key,
        dash: (dash ?? []).join(' '),
        dashArray: dash ?? undefined,
        dashName: impedanceRunDashName(props.drawnOverlays, o.id, hasData.value, lineStyleSettings.value, storedOverrides.value),
        overridden: storedOverrides.value[key]?.dash !== undefined,
      }
    }),
)

const VIEWS: { value: ImpedanceView; label: string; title: string }[] = [
  { value: 'Bode', label: '|Z| + phase', title: '|Z| and phase against frequency.' },
  { value: 'Nyquist', label: 'Complex plane', title: 'Reactance against resistance: above the line is inductive, below is capacitive.' },
]

// Set axis opens on the window on screen: the |Z| zoom when there is one, else the Range panel's.
// Read when the popover opens, never cached: currentWindow() reads uPlot's scales, which Vue does
// not track, so a computed kept the first window it saw and a later zoom never reached the boxes.
function setAxisSeed(): ZoomWindow {
  const w = bode.value ? props.currentWindow() : null
  return w ?? { xMin: props.xFromHz, xMax: props.xToHz, yMin: props.zBottomOhms, yMax: props.zTopOhms }
}
function applySetAxis(w: ZoomWindow) {
  emit('setAxis', w)
  void nextTick(() => emit('reset'))
}

// The plane's own window: the frequency pair goes to the Range panel exactly as under |Z| (no ohms,
// so App.vue writes only that), and the R/X window is set once the frequency change has landed —
// that change drops the plane's zoom, so setting it first would be undone.
// Read when the popover opens, like setAxisSeed: the plot's size is in it, which Vue does not track.
function planeSeed(): Viewport {
  return props.planeWindow?.() ?? { xMin: 0, xMax: 1, yMin: -1, yMax: 1 }
}
function applyPlaneAxis(w: PlaneAxisWindow) {
  emit('setAxis', { xMin: w.fromHz, xMax: w.toHz, yMin: Number.NaN, yMax: Number.NaN })
  void nextTick(() => props.setPlaneWindow?.(w.plane))
}

/** Autofit fits the panel's windows; on the plane it also lets go of the zoom, the fit being the plane's. */
function autofit() {
  emit('autofit')
  if (!bode.value) emit('reset')
}

const CHIP = 'inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium'
const CHIP_ON = 'border-neutral-300 text-neutral-800 dark:border-neutral-600 dark:text-neutral-100'
const CHIP_OFF = 'border-neutral-200 text-neutral-400 dark:border-neutral-800 dark:text-neutral-500'
const MENU_HEAD = 'px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500'
const SEG = 'inline-flex h-[26px] rounded-md border border-neutral-200 p-0.5 dark:border-neutral-700'
const segClass = (on: boolean) =>
  on
    ? 'rounded px-2 text-[12px] font-semibold bg-[var(--surface-control)] text-neutral-900 shadow-sm dark:text-neutral-100'
    : 'rounded px-2 text-[12px] text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
</script>

<template>
  <!-- STATUS STRIP -->
  <div
    class="flex h-7 shrink-0 items-center gap-2 border-b border-slate-100 px-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
    data-chart-status-strip
  >
    <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold" :class="runLook.label">
      <span class="h-[7px] w-[7px] shrink-0 rounded-full" :class="[runLook.dot, props.runTone === 'busy' ? 'animate-pulse' : '']"></span>
      <span>{{ props.runLabel }}</span>
    </span>
    <span v-if="props.runDetail" class="shrink-0 whitespace-nowrap text-[12px] text-neutral-600 dark:text-neutral-300">{{ props.runDetail }}</span>
    <span v-else-if="!hasData" class="shrink-0 whitespace-nowrap">No impedance measured yet.</span>
    <div
      class="h-[3px] min-w-[40px] flex-1 overflow-hidden rounded-full"
      style="background-color: var(--surface-progress)"
      role="progressbar"
      :aria-label="props.runLabel"
      :aria-valuemin="0"
      :aria-valuemax="props.runTotal || 100"
      :aria-valuenow="props.runTotal ? props.runDone : Math.round((runFraction ?? 0) * 100)"
    >
      <div class="h-full rounded-full transition-[width] duration-200" :class="runLook.fill" :style="{ width: `${(runFraction ?? 0) * 100}%` }"></div>
    </div>
    <span v-if="props.runSettings" class="min-w-0 max-w-[50%] shrink truncate font-mono text-[11.5px]" :title="props.runSettings">{{ props.runSettings }}</span>
  </div>

  <!-- TOOLBAR -->
  <div class="flex min-h-[44px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-impedance-readouts>
      <span
        v-for="chip in readoutChips"
        :key="chip.key"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 px-2 dark:border-neutral-700"
        :class="chip.ink"
        :title="chip.title"
      >
        <span class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">{{ chip.label }}</span>
        <span class="font-mono text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
        <span v-if="chip.at !== null" class="font-mono text-[11px] text-neutral-400">{{ formatHz(chip.at) }}</span>
        <span v-if="chip.edge" class="readings-limit" data-sweep-edge>edge</span>
      </span>
      <span v-if="readoutChips.length === 0" class="py-1.5 text-[12px] text-neutral-400 dark:text-neutral-500">
        Min, median and peak |Z| appear here once a curve is measured.
      </span>
    </div>

    <div class="flex h-[30px] shrink-0 items-center gap-1.5">
      <div class="inline-flex h-[30px] rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700" role="radiogroup" aria-label="Chart">
        <button
          v-for="option in VIEWS"
          :key="option.value"
          type="button"
          role="radio"
          class="rounded-md px-2.5 text-[12.5px] font-medium"
          :class="
            view === option.value
              ? 'bg-[var(--surface-control)] font-semibold text-teal-700 shadow-sm dark:text-teal-300'
              : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
          "
          :aria-checked="view === option.value"
          :title="option.title"
          @click="view = option.value"
        >
          {{ option.label }}
        </button>
      </div>

      <button
        type="button"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
        :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
        title="Fits every axis to what is drawn: the frequency window to the measured band, then the impedance and phase axes to the curves inside it (including the short standard when it is shown). On the complex plane it also lets go of a zoom."
        @click="autofit"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 20 20 4M14 4h6v6M10 20H4v-6" />
        </svg>
        Autofit
      </button>

      <ToolbarPopover label="Set axis" role="dialog" :width="300">
        <template #button="{ open, toggle }">
          <button
            type="button"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-semibold"
            :class="
              open
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                : 'border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-950/40'
            "
            :aria-expanded="open"
            aria-haspopup="dialog"
            title="Type the frequency window, and the impedance window under |Z| + phase or the resistance and reactance window on the complex plane. Opens on the window on screen, so zoom first and Apply to keep a zoom."
            @click="toggle"
          >
            <ToolbarIcon name="set-axis" />
            Set axis
          </button>
        </template>
        <template #default="{ close }">
          <ResponseSetAxisPopover
            v-if="bode"
            :seed="setAxisSeed()"
            :level="{ name: '|Z|', unit: 'Ω' }"
            level-precision="sig3"
            @apply="applySetAxis"
            @autofit="autofit"
            @close="close"
          />
          <PlaneSetAxisPopover
            v-else
            :seed="planeSeed()"
            :from-hz="props.xFromHz"
            :to-hz="props.xToHz"
            @apply="applyPlaneAxis"
            @autofit="autofit"
            @close="close"
          />
        </template>
      </ToolbarPopover>

      <ChartZoomControls
        icons
        :zoomed="props.zoomed"
        :can-go-back="props.canGoBack"
        :reset-title="bode ? 'Back to the frequency and impedance window set in the Range panel.' : 'Back to the plane fitted to every curve on it.'"
        @back="emit('back')"
        @reset="emit('reset')"
      />

      <ToolbarPopover label="View" role="menu" :width="270">
        <template #button="{ open, toggle }">
          <button
            type="button"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200"
            :class="open ? 'border-neutral-300 bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800' : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'"
            :aria-expanded="open"
            aria-haspopup="menu"
            title="The |Z| scale, the short calibration, line style and Autofit each measurement."
            @click="toggle"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
            View
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </template>
        <div class="flex flex-col p-1.5" data-impedance-view-menu>
          <template v-if="bode">
            <div :class="MENU_HEAD">|Z| axis</div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200">
              Scale
              <span :class="SEG" role="radiogroup" aria-label="|Z| scale">
                <button type="button" role="radio" :aria-checked="zScale === 'Linear'" :class="segClass(zScale === 'Linear')" title="How an impedance curve is usually drawn: a flat load reads flat." @click="zScale = 'Linear'">Linear</button>
                <button type="button" role="radio" :aria-checked="zScale === 'Log'" :class="segClass(zScale === 'Log')" title="The one scale that fits a fixture's milliohms and a driver's resonance peak in one window." @click="zScale = 'Log'">Log</button>
              </span>
            </div>
            <ToggleSwitch v-model="showShortCal">Short calibration</ToggleSwitch>
          </template>
          <div :class="MENU_HEAD">Lines</div>
          <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
          <ToggleSwitch v-if="bode" v-model="showDataPoints">Show data points</ToggleSwitch>
          <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
          <ToggleSwitch v-model="autofitOnDone">Autofit each measurement</ToggleSwitch>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-impedance-legend>
    <span v-if="bode || hasData || historyChips.length > 0" class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Show</span>
    <!-- The measured curve: |Z| under the Bode view, the locus on the plane. Not a switch, only its sample. -->
    <span v-if="hasData" :class="[CHIP, CHIP_ON, 'gap-1 pl-1']" :title="bode ? 'The measured |Z| curve.' : 'The measured locus.'">
      <LineStylePicker
        :label="lines.z.label"
        :color="lines.z.color"
        :dash="lines.z.dash"
        :dash-name="lines.z.dashName"
        :overridden="lines.z.overridden"
        @change="changeLine('imp.z', $event)"
        @reset="setOverride('imp.z', null)"
      />
      {{ bode ? '|Z|' : 'Locus' }}
    </span>
    <template v-if="bode">
      <span :class="[CHIP, showPhase ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
        <LineStylePicker
          :label="lines.phase.label"
          :color="lines.phase.color"
          :dash="lines.phase.dash"
          :dash-name="lines.phase.dashName"
          :overridden="lines.phase.overridden"
          @change="changeLine('imp.phase', $event)"
          @reset="setOverride('imp.phase', null)"
        />
        <button
          type="button"
          class="ml-1 h-full"
          :aria-pressed="showPhase"
          :title="`${showPhase ? 'Hide' : 'Draw'} the phase, on the top half of the plot.`"
          @click="showPhase = !showPhase"
        >
          Phase
        </button>
      </span>
      <span :class="[CHIP, showCoherence ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
        <LineStylePicker
          :label="lines.coherence.label"
          :color="lines.coherence.color"
          :dash="lines.coherence.dash"
          :dash-name="lines.coherence.dashName"
          :overridden="lines.coherence.overridden"
          @change="changeLine('imp.coherence', $event)"
          @reset="setOverride('imp.coherence', null)"
        />
        <button
          type="button"
          class="ml-1 h-full"
          :aria-pressed="showCoherence"
          :title="`${showCoherence ? 'Hide' : 'Draw'} the coherence: below about 0.99 the impedance there is not to be trusted.`"
          @click="showCoherence = !showCoherence"
        >
          Coherence
        </button>
      </span>
      <span :class="[CHIP, showShortCal ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
        <LineStylePicker
          :label="lines.short.label"
          :color="lines.short.color"
          :dash="lines.short.dash"
          :dash-name="lines.short.dashName"
          :overridden="lines.short.overridden"
          @change="changeLine('imp.short', $event)"
          @reset="setOverride('imp.short', null)"
        />
        <button
          type="button"
          class="ml-1 h-full"
          :aria-pressed="showShortCal"
          :title="`${showShortCal ? 'Hide' : 'Draw'} the stored short standard as impedance: the floor every reading sits on.`"
          @click="showShortCal = !showShortCal"
        >
          Short cal.
        </button>
      </span>
    </template>

    <template v-if="historyChips.length > 0">
      <span v-if="bode || hasData" class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <span v-for="chip in historyChips" :key="chip.id" :class="[CHIP, chip.visible ? CHIP_ON : CHIP_OFF, 'max-w-[240px] gap-0 pl-1']">
        <LineStylePicker
          v-if="chip.visible"
          :label="chip.name"
          color="currentColor"
          :dash="chip.dashArray"
          :dash-name="chip.dashName"
          style-only
          :overridden="chip.overridden"
          @change="changeLine(chip.key, { dash: $event.dash })"
          @reset="setOverride(chip.key, null)"
        />
        <svg v-else width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="mx-1 shrink-0 overflow-visible">
          <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="chip.dash" />
        </svg>
        <button
          type="button"
          class="ml-1 h-full min-w-0 truncate"
          :aria-pressed="chip.visible"
          :title="`${chip.name} — a stored result on the chart, drawn in its own dash. ${chip.visible ? 'Hide' : 'Show'} it; History in the drawer adds and removes them.`"
          @click="setOverlayVisible(chip.id, !chip.visible)"
        >
          {{ chip.name }}
        </button>
      </span>
    </template>

    <span class="min-w-0 flex-1 basis-0 truncate pl-2 text-right text-[11.5px] text-slate-400 dark:text-neutral-500" data-legend-meta>
      {{ bode ? 'Drag to zoom · double-click to reset' : 'Above the line is inductive, below is capacitive · drag to zoom' }}
    </span>
  </div>
</template>
