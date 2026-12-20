<script setup lang="ts">
import { computed, nextTick } from 'vue'
import type { ImpedanceZScale } from '../api/client'
import type { ZoomWindow } from '../charts/zoomHistory'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import { useAppTheme } from '../composables/useAppTheme'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { curveOverlayScreen } from '../measurements/overlayScope'
import { SWEEP_OVERLAY_DASH, impedanceRunDash, impedanceRunDashName } from '../measurements/sweepOverlayStyles'
import { LINE_ROLES, resolveLineStyle, resolvedDashName, resultLineKey, type LineStyleOverride } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import LineStylePicker from './LineStylePicker.vue'
import { formatZoutDampingFactor, formatZoutOhms, zoutReadings, type ZoutReading } from '../outputImpedance/readings'
import { formatHz } from '../response/format'
import ChartZoomControls from './ChartZoomControls.vue'
import ExpandToggle from './ExpandToggle.vue'
import ResponseSetAxisPopover from './ResponseSetAxisPopover.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The output-impedance chart card's three rows above the plot (ported 2026-12-09): the status strip,
 * the toolbar and the legend row — the impedance card's shape with its view switch, coherence and
 * short standard taken out and the damping factor put in.
 *
 * <p><b>Drawn inside ImpedanceChart through its `chrome` slot</b>, so ExpandToggle expands the whole
 * card and the chart's height fit counts these rows as its own; the slot hands up the zoom, Back,
 * Reset, the root and the window on screen.</p>
 *
 * <p><b>Every switch is a model, never held here</b>: the ohms scale, the damping-factor and phase
 * switches, the line style and Autofit when done are App.vue's refs, the same ones the rail's Range
 * and Display items write. The readout chips are outputImpedance/readings.ts — the Measurements tab's
 * and the report's own arithmetic, resolution marks included — so the card cannot quote a figure the
 * tab does not.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    runDone?: number
    runTotal?: number
    runDetail?: string | null
    runSettings?: string | null
    /** The live Zout curve; null before the second pass has two points. */
    trace: ImpedanceTrace | null
    nominalOhms: number
    /** Whether the run on screen measured a phase: the Phase chip is offered only then. */
    phaseAvailable: boolean
    resolutionOhms: number | null
    unresolvedHz: readonly number[]
    zoomed: boolean
    canGoBack: boolean
    expandTarget: HTMLElement | null | undefined
    /** The chart's window on screen, for Set axis to open on. */
    currentWindow: () => ZoomWindow | null
    xFromHz: number
    xToHz: number
    zTopOhms: number
    zBottomOhms: number
    /** Every overlay loaded, for the chips; and the ones drawn, for their dashes (the chart's own list). */
    overlays: OverlayEntry[]
    drawnOverlays: OverlayEntry[]
  }>(),
  { runTone: 'idle', runLabel: 'Idle', runDone: 0, runTotal: 0, runDetail: null, runSettings: null },
)

const emit = defineEmits<{ autofit: []; back: []; reset: []; setAxis: [window: ZoomWindow] }>()

const zScale = defineModel<ImpedanceZScale>('zScale', { required: true })
const showDampingFactor = defineModel<boolean>('showDampingFactor', { required: true })
const showPhase = defineModel<boolean>('showPhase', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })
const showDataPoints = defineModel<boolean>('showDataPoints', { required: true })
const autofitOnDone = defineModel<boolean>('autofitOnDone', { required: true })

const { isDark } = useAppTheme()
const { setOverlayVisible } = useMeasurements()

const runLook = computed(() => runToneLook(props.runTone))
const runFraction = computed(() => progressFraction(props.runTone, props.runDone, props.runTotal))

const readings = computed(() =>
  props.trace
    ? zoutReadings(props.trace, props.nominalOhms, props.phaseAvailable, {
        resolutionOhms: props.resolutionOhms,
        unresolvedHz: props.unresolvedHz,
      })
    : null,
)

/** The 1 kHz figure, the worst point and the median — Zout, then its damping factor. */
const readoutChips = computed(() => {
  const r = readings.value
  if (!r) return []
  const df = (p: ZoutReading) => formatZoutDampingFactor(p.dampingFactor, p.belowResolution, props.nominalOhms, r.resolutionOhms)
  return [
    {
      key: 'at1k',
      label: formatHz(r.at1k.freqHz),
      value: formatZoutOhms(r.at1k.ohms, r.at1k.belowResolution, r.resolutionOhms),
      sub: `DF ${df(r.at1k)}`,
      title: 'Zout and damping factor at the measured point nearest 1 kHz — the figure a specification quotes.',
    },
    {
      key: 'worst',
      label: 'Worst',
      value: formatZoutOhms(r.worst.ohms, r.worst.belowResolution, r.resolutionOhms),
      sub: `DF ${df(r.worst)} · ${formatHz(r.worst.freqHz)}`,
      title: 'The highest impedance on the curve — the lowest damping factor — and where it is.',
    },
    {
      key: 'median',
      label: 'Median',
      value: formatZoutOhms(r.medianOhms, r.medianBelowResolution, r.resolutionOhms),
      sub: null,
      title: 'The median |Zout| over the curve.',
    },
  ]
})

/**
 * The line styles (charts/lineStyles.ts), shared with the impedance screen's chart: each sample on
 * this row is its line's, from the open measurement's own choice, then the bench's, then the built-in.
 */
const { settings: lineStyleSettings, overrides: storedOverrides, setOverride } = useLineStyles()
function lineOf(role: string) {
  const resolved = resolveLineStyle(role, isDark.value, lineStyleSettings.value, storedOverrides.value)
  return {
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
const zLine = computed(() => lineOf('imp.z'))
const phaseLine = computed(() => lineOf('imp.phase'))

/** Every stored Zout result, drawn or not — the eye on each chip is the same as History's. */
const historyChips = computed(() =>
  props.overlays
    .filter((o) => (o.impedanceTraces?.length ?? 0) > 0 && curveOverlayScreen(o.detail.kind) === 'OutputImpedance')
    .map((o) => {
      // The chart's own rule, so a chip and its curves share a dash; a hidden one shows the first.
      const dash = o.visible
        ? impedanceRunDash(props.drawnOverlays, o.id, props.trace !== null, lineStyleSettings.value, storedOverrides.value)
        : SWEEP_OVERLAY_DASH[0]
      const key = resultLineKey(o.id, 'run')
      return {
        id: o.id,
        name: o.detail.name,
        visible: o.visible,
        key,
        dash: (dash ?? []).join(' '),
        dashArray: dash ?? undefined,
        dashName: impedanceRunDashName(props.drawnOverlays, o.id, props.trace !== null, lineStyleSettings.value, storedOverrides.value),
        overridden: storedOverrides.value[key]?.dash !== undefined,
      }
    }),
)

// Set axis opens on the window on screen: the zoom when there is one, else the Range item's.
// Read when the popover opens, never cached: currentWindow() reads uPlot's scales, which Vue does
// not track, so a computed kept the first window it saw and a later zoom never reached the boxes.
function setAxisSeed(): ZoomWindow {
  return props.currentWindow() ?? { xMin: props.xFromHz, xMax: props.xToHz, yMin: props.zBottomOhms, yMax: props.zTopOhms }
}
function applySetAxis(w: ZoomWindow) {
  emit('setAxis', w)
  // The new window arrives as props on the next render; the zoom it replaces goes with it.
  void nextTick(() => emit('reset'))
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
  <!-- STATUS STRIP: what the run is doing, a thin progress bar, and its figures in mono at the right. -->
  <div
    class="flex h-7 shrink-0 items-center gap-2 border-b border-slate-100 px-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
    data-chart-status-strip
  >
    <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold" :class="runLook.label">
      <span class="h-[7px] w-[7px] shrink-0 rounded-full" :class="[runLook.dot, props.runTone === 'busy' ? 'animate-pulse' : '']"></span>
      <span>{{ props.runLabel }}</span>
    </span>
    <span v-if="props.runDetail" class="shrink-0 whitespace-nowrap text-[12px] text-neutral-600 dark:text-neutral-300">{{ props.runDetail }}</span>
    <span v-else-if="!props.trace" class="shrink-0 whitespace-nowrap">No output impedance measured yet.</span>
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

  <!-- TOOLBAR: the readings on the left; the chart's actions on the right. -->
  <div class="flex min-h-[44px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-output-impedance-readouts>
      <span
        v-for="chip in readoutChips"
        :key="chip.key"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 !border-l-blue-600 px-2 dark:border-neutral-700 dark:!border-l-blue-400"
        :title="chip.title"
      >
        <span class="text-[11px] font-semibold text-blue-700 dark:text-blue-400">{{ chip.label }}</span>
        <span class="font-mono text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
        <span v-if="chip.sub" class="font-mono text-[11px] text-neutral-400">{{ chip.sub }}</span>
      </span>
      <span v-if="readoutChips.length === 0" class="py-1.5 text-[12px] text-neutral-400 dark:text-neutral-500">
        Zout and the damping factor appear here once the second pass has measured.
      </span>
    </div>

    <div class="flex h-[30px] shrink-0 items-center gap-1.5">
      <button
        type="button"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
        :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
        title="Fits every axis to what is drawn, live and history: the frequency window to the measured band, then the ohms and phase axes to the curves inside it. The damping-factor axis follows the ohms one — it is that window inverted."
        @click="emit('autofit')"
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
            title="Type the frequency window and the Zout window. Opens on the window on screen, so zoom first and Apply to keep a zoom."
            @click="toggle"
          >
            <ToolbarIcon name="set-axis" />
            Set axis
          </button>
        </template>
        <template #default="{ close }">
          <ResponseSetAxisPopover
            :seed="setAxisSeed()"
            :level="{ name: 'Zout', unit: 'Ω' }"
            level-precision="sig3"
            @apply="applySetAxis"
            @autofit="emit('autofit')"
            @close="close"
          />
        </template>
      </ToolbarPopover>

      <ChartZoomControls
        icons
        :zoomed="props.zoomed"
        :can-go-back="props.canGoBack"
        reset-title="Back to the frequency and Zout window set in the Range item."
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
            title="The ohms scale, line style and Autofit when measurement done."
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
        <div class="flex flex-col p-1.5" data-output-impedance-view-menu>
          <div :class="MENU_HEAD">Axis</div>
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200">
            Zout scale
            <span :class="SEG" role="radiogroup" aria-label="Zout scale">
              <button type="button" role="radio" :aria-checked="zScale === 'Linear'" :class="segClass(zScale === 'Linear')" title="Reads a flat Zout as flat." @click="zScale = 'Linear'">Linear</button>
              <button type="button" role="radio" :aria-checked="zScale === 'Log'" :class="segClass(zScale === 'Log')" title="Fits milliohms and ohms in one window, and mirrors the damping-factor axis." @click="zScale = 'Log'">Log</button>
            </span>
          </div>
          <div :class="MENU_HEAD">Lines</div>
          <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
          <ToggleSwitch v-model="showDataPoints">Show data points</ToggleSwitch>
          <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
          <ToggleSwitch v-model="autofitOnDone">Autofit when measurement done</ToggleSwitch>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW: the damping-factor axis and the phase, then the stored results with their eye. -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-output-impedance-legend>
    <span class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Show</span>
    <span v-if="props.trace !== null" :class="[CHIP, CHIP_ON, 'gap-1 pl-1']" title="The measured |Zout| curve.">
      <LineStylePicker
        :label="zLine.label"
        :color="zLine.color"
        :dash="zLine.dash"
        :dash-name="zLine.dashName"
        :overridden="zLine.overridden"
        @change="changeLine('imp.z', $event)"
        @reset="setOverride('imp.z', null)"
      />
      |Zout|
    </span>
    <button
      type="button"
      :class="[CHIP, showDampingFactor ? CHIP_ON : CHIP_OFF]"
      :aria-pressed="showDampingFactor"
      :title="`${showDampingFactor ? 'Hide' : 'Draw'} the damping factor — ${props.nominalOhms} Ω over |Zout| — on a right-hand axis that mirrors the ohms axis.`"
      @click="showDampingFactor = !showDampingFactor"
    >
      DF axis
    </button>
    <span v-if="props.phaseAvailable" :class="[CHIP, showPhase ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
      <LineStylePicker
        :label="phaseLine.label"
        :color="phaseLine.color"
        :dash="phaseLine.dash"
        :dash-name="phaseLine.dashName"
        :overridden="phaseLine.overridden"
        @change="changeLine('imp.phase', $event)"
        @reset="setOverride('imp.phase', null)"
      />
      <button
        type="button"
        class="ml-1 h-full"
        :aria-pressed="showPhase"
        :title="`${showPhase ? 'Hide' : 'Draw'} the phase of Zout: positive is inductive (an output coil), near zero resistive.`"
        @click="showPhase = !showPhase"
      >
        Phase
      </button>
    </span>

    <template v-if="historyChips.length > 0">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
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
      Drag to zoom · double-click to reset
    </span>
  </div>
</template>
