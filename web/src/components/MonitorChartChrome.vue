<script setup lang="ts">
import { computed } from 'vue'
import type { MonitorPoint, MonitorStatus } from '../api/client'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { curveOverlayScreen } from '../measurements/overlayScope'
import { visibleCurveOverlays } from '../measurements/responseOverlayColors'
import { SWEEP_OVERLAY_DASH, drawnOverlayDash } from '../measurements/sweepOverlayStyles'
import {
  formatFigure,
  formatSettle,
  metricsFor,
  monitorMetric,
  monitorSeries,
  seriesReadings,
  type MonitorChannel,
  type MonitorMetric,
} from '../monitor/readings'
import ChartZoomControls from './ChartZoomControls.vue'
import ExpandToggle from './ExpandToggle.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The monitor chart card's three rows above the plot, drawn inside the chart through its `chrome`
 * slot like every ported screen's: the status strip, the toolbar, the legend row.
 *
 * <p><b>The readouts are the chosen figure's</b>, on the first input drawn: what it reads now, what
 * it read at the start, how far it has drifted, its extremes and how long it took to settle -- all
 * monitor/readings.ts, the Measurements tab's and the report's own arithmetic.</p>
 *
 * <p>Every switch is a model, never held here: they are App.vue's refs, the ones the rail's View
 * items write.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    runDetail?: string | null
    runSettings?: string | null
    /** How far the run is, 0..1; null for a run that goes on until stopped. */
    runFraction?: number | null
    status: MonitorStatus | null
    /** The readings the figures are read off: the live run's, else the first stored run drawn. */
    points: readonly MonitorPoint[]
    /** Whether those readings have a tone, so which figures are offered. */
    toneOn: boolean
    tolerance: number
    /** The figure on the right axis, or null for none -- set in the Figures panel, so only named here. */
    metric2?: MonitorMetric | null
    zoomed: boolean
    canGoBack: boolean
    expandTarget: HTMLElement | null | undefined
    overlays: OverlayEntry[]
  }>(),
  { runTone: 'idle', runLabel: 'Idle', runDetail: null, runSettings: null, runFraction: null, metric2: null },
)

const emit = defineEmits<{ autofit: []; back: []; reset: [] }>()

const metric = defineModel<MonitorMetric>('metric', { required: true })
const showLeft = defineModel<boolean>('showLeft', { required: true })
const showRight = defineModel<boolean>('showRight', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })
const showPoints = defineModel<boolean>('showPoints', { required: true })

const { setOverlayVisible } = useMeasurements()

const runLook = computed(() => runToneLook(props.runTone))
const barFraction = computed(() => props.runFraction ?? progressFraction(props.runTone, 0, 0) ?? 0)

/** The input the chips read: the left one when it is drawn and has the figure, else the right. */
const channel = computed<MonitorChannel>(() => {
  const leftHas = monitorSeries(props.points, 'left', metric.value).v.length > 0
  if (showLeft.value && leftHas) return 'left'
  if (showRight.value && monitorSeries(props.points, 'right', metric.value).v.length > 0) return 'right'
  return 'left'
})

const readings = computed(() => seriesReadings(monitorSeries(props.points, channel.value, metric.value), props.tolerance))
const meta = computed(() => monitorMetric(metric.value))
const meta2 = computed(() => (props.metric2 ? monitorMetric(props.metric2) : null))

/** Every stored run, drawn or not -- the eye on each chip is the same as History's. */
const historyChips = computed(() => {
  const drawn = visibleCurveOverlays(props.overlays, 'Monitor')
  return props.overlays
    .filter((o) => o.monitor != null && curveOverlayScreen(o.detail.kind) === 'Monitor')
    .map((o) => ({
      id: o.id,
      name: o.detail.name,
      visible: o.visible,
      dash: ((o.visible ? drawnOverlayDash(drawn, o.id, (props.status?.pointCount ?? 0) > 0) : SWEEP_OVERLAY_DASH[0]) ?? []).join(' '),
    }))
})

const CHIP = 'inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium'
const CHIP_ON = 'border-neutral-300 text-neutral-800 dark:border-neutral-600 dark:text-neutral-100'
const CHIP_OFF = 'border-neutral-200 text-neutral-400 dark:border-neutral-800 dark:text-neutral-500'
const READOUT = 'inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 dark:border-neutral-700'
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
    <span v-else-if="!props.status || props.status.pointCount === 0" class="shrink-0 whitespace-nowrap">Nothing monitored yet.</span>
    <div class="h-[3px] min-w-[40px] flex-1 overflow-hidden rounded-full" style="background-color: var(--surface-progress)" aria-hidden="true">
      <div
        class="h-full rounded-full"
        :class="[runLook.fill, props.runTone === 'busy' && props.runFraction === null ? 'animate-pulse' : '']"
        :style="{ width: props.runTone === 'busy' && props.runFraction === null ? '100%' : `${barFraction * 100}%` }"
      ></div>
    </div>
    <span v-if="props.runSettings" class="min-w-0 max-w-[50%] shrink truncate font-mono text-[11.5px]" :title="props.runSettings">{{ props.runSettings }}</span>
  </div>

  <!-- TOOLBAR: the chosen figure's readings on the left; the chart's actions on the right. -->
  <div class="flex min-h-[48px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-monitor-readouts>
      <span :class="READOUT" :title="`${meta.label} at the newest reading, on the ${channel} input.`">
        <span class="text-[11px] font-semibold" :class="channel === 'left' ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'">
          {{ meta.label }} now
        </span>
        <span class="font-mono text-[16px] font-semibold text-neutral-900 dark:text-neutral-100">{{ formatFigure(readings.end, metric) }}</span>
      </span>
      <span :class="READOUT" title="At the first reading.">
        <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">Start</span>
        <span class="font-mono text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">{{ formatFigure(readings.start, metric) }}</span>
      </span>
      <span :class="READOUT" title="The newest reading less the first.">
        <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">Drift</span>
        <span class="font-mono text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">{{ formatFigure(readings.drift, metric, true) }}</span>
      </span>
      <span :class="READOUT" title="The lowest and highest readings of the run.">
        <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">Min / max</span>
        <span class="font-mono text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
          {{ formatFigure(readings.min, metric) }} / {{ formatFigure(readings.max, metric) }}
        </span>
      </span>
      <span
        :class="READOUT"
        :title="`From the first reading to the first one after which every reading stays within ±${props.tolerance} ${meta.deltaUnit} of the newest — counted only once the figure has stayed in that band at least as long as it took to get there, and for five readings. 'Not yet' until then. The tolerance is in Figures.`"
        data-monitor-settled
      >
        <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">Settled ±{{ props.tolerance }}</span>
        <span class="text-[14px] font-semibold" :class="readings.settleS === null ? 'text-amber-700 dark:text-amber-400' : 'text-green-700 dark:text-green-400'">
          {{ formatSettle(readings.settleS) }}
        </span>
      </span>
    </div>

    <div class="flex h-[34px] shrink-0 items-center gap-1.5">
      <select
        v-model="metric"
        class="tb-input h-[30px] w-auto py-0 text-[12.5px]"
        aria-label="Figure on the chart"
        title="The figure on the left axis; the Figures item adds a second one on the right."
      >
        <option v-for="m in metricsFor(props.toneOn)" :key="m.id" :value="m.id" :title="m.title">{{ m.label }}</option>
      </select>

      <button
        type="button"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
        :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
        title="Fits the value axis to the curves, and goes on fitting it as readings arrive."
        @click="emit('autofit')"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 20 20 4M14 4h6v6M10 20H4v-6" />
        </svg>
        Autofit
      </button>

      <ChartZoomControls
        icons
        :zoomed="props.zoomed"
        :can-go-back="props.canGoBack"
        reset-title="Back to the whole run."
        @back="emit('back')"
        @reset="emit('reset')"
      />

      <ToolbarPopover label="View" role="menu" :width="240">
        <template #button="{ open, toggle }">
          <button
            type="button"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200"
            :class="open ? 'border-neutral-300 bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800' : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'"
            :aria-expanded="open"
            aria-haspopup="menu"
            title="The reading markers and the line weight."
            @click="toggle"
          >
            View
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </template>
        <div class="flex flex-col p-1.5" data-monitor-view-menu>
          <ToggleSwitch v-model="showPoints">Reading markers</ToggleSwitch>
          <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-monitor-legend>
    <button type="button" :class="[CHIP, showLeft ? CHIP_ON : CHIP_OFF]" :aria-pressed="showLeft" title="The left input." @click="showLeft = !showLeft">
      <span class="h-[3px] w-4 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true"></span>
      L
    </button>
    <button type="button" :class="[CHIP, showRight ? CHIP_ON : CHIP_OFF]" :aria-pressed="showRight" title="The right input." @click="showRight = !showRight">
      <span class="h-[3px] w-4 rounded-full bg-orange-600 dark:bg-orange-400" aria-hidden="true"></span>
      R
    </button>
    <span class="mx-0.5 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
    <span :class="[CHIP, CHIP_ON]" :title="`${meta.label}, solid, read on the left axis. Chosen in the toolbar.`" data-legend-left-axis>
      <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
        <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" />
      </svg>
      {{ meta.label }}
      <span class="text-neutral-400 dark:text-neutral-500">· left axis</span>
    </span>
    <span
      v-if="meta2"
      :class="[CHIP, CHIP_ON]"
      :title="`${meta2.label}, dashed, read on the right axis. Chosen in the Figures panel.`"
      data-legend-right-axis
    >
      <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
        <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" stroke-dasharray="5 4" />
      </svg>
      {{ meta2.label }}
      <span class="text-neutral-400 dark:text-neutral-500">· right axis</span>
    </span>
    <button
      v-for="chip in historyChips"
      :key="chip.id"
      type="button"
      :class="[CHIP, chip.visible ? CHIP_ON : CHIP_OFF, 'max-w-[220px]']"
      :aria-pressed="chip.visible"
      :title="`${chip.name} — a stored run on the chart, drawn in its own dash. ${chip.visible ? 'Hide' : 'Show'} it; History in the drawer adds and removes them.`"
      @click="setOverlayVisible(chip.id, !chip.visible)"
    >
      <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
        <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="chip.dash" />
      </svg>
      <span class="truncate">{{ chip.name }}</span>
    </button>
    <span class="min-w-0 flex-1 basis-0 truncate pl-2 text-right text-[11.5px] text-slate-400 dark:text-neutral-500" data-legend-meta>
      A ring is a reading that broke twice · a dotted line is a range step · drag to zoom
    </span>
  </div>
</template>
