<script setup lang="ts">
import { computed } from 'vue'
import type { InputNoiseCurves, InputNoiseStatus } from '../api/client'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { curveOverlayScreen } from '../measurements/overlayScope'
import { visibleCurveOverlays } from '../measurements/responseOverlayColors'
import { SWEEP_OVERLAY_DASH, drawnOverlayDash } from '../measurements/sweepOverlayStyles'
import type { InputNoiseTrace, InputNoiseUnit } from '../inputNoise/display'
import { inputNoiseChips } from '../inputNoise/readings'
import ChartZoomControls from './ChartZoomControls.vue'
import ExpandToggle from './ExpandToggle.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The input-noise chart card's three rows above the plot, drawn inside the chart through its
 * `chrome` slot like every ported screen's: the status strip, the toolbar, the legend row.
 *
 * <p><b>The chips are the first drawn input's readings</b> -- inputNoise/readings.ts, the
 * Measurements tab's and the report's own wording. Every switch is a model, never held here: they
 * are App.vue's refs, the ones the rail's View items write.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    runDetail?: string | null
    runSettings?: string | null
    runFraction?: number | null
    status: InputNoiseStatus | null
    /** The curves the chips read: the live run's, else the first stored run drawn. */
    curves: InputNoiseCurves | null
    zoomed: boolean
    canGoBack: boolean
    expandTarget: HTMLElement | null | undefined
    overlays: OverlayEntry[]
  }>(),
  { runTone: 'idle', runLabel: 'Idle', runDetail: null, runSettings: null, runFraction: null },
)

const emit = defineEmits<{ autofit: []; back: []; reset: [] }>()

const trace = defineModel<InputNoiseTrace>('trace', { required: true })
const unit = defineModel<InputNoiseUnit>('unit', { required: true })
const showLeft = defineModel<boolean>('showLeft', { required: true })
const showRight = defineModel<boolean>('showRight', { required: true })
const showGain = defineModel<boolean>('showGain', { required: true })
const showFloor = defineModel<boolean>('showFloor', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })

const { setOverlayVisible } = useMeasurements()

const runLook = computed(() => runToneLook(props.runTone))
const barFraction = computed(() => props.runFraction ?? progressFraction(props.runTone, 0, 0) ?? 0)

const channel = computed<'left' | 'right'>(() => {
  if (showLeft.value && props.curves?.left?.readings) return 'left'
  if (showRight.value && props.curves?.right?.readings) return 'right'
  return props.curves?.right && !props.curves.left ? 'right' : 'left'
})

const chips = computed(() => inputNoiseChips(props.curves?.[channel.value]?.readings ?? null))

const TRACES = [
  { value: 'input' as InputNoiseTrace, label: 'Input', title: 'The noise referred to the DUT’s input: the output’s divided by the gain.' },
  { value: 'output' as InputNoiseTrace, label: 'Output', title: 'The noise at the DUT’s output, as measured.' },
]
const UNITS = [
  { value: 'nv' as InputNoiseUnit, label: 'nV/√Hz', title: 'Linear volts on a log axis — the datasheet’s unit.' },
  { value: 'dbv' as InputNoiseUnit, label: 'dBV/√Hz', title: 'Decibels re 1 V on a linear axis.' },
]

const historyChips = computed(() => {
  const drawn = visibleCurveOverlays(props.overlays, 'InputNoise')
  return props.overlays
    .filter((o) => o.inputNoise != null && curveOverlayScreen(o.detail.kind) === 'InputNoise')
    .map((o) => ({
      id: o.id,
      name: o.detail.name,
      visible: o.visible,
      dash: ((o.visible ? drawnOverlayDash(drawn, o.id, props.status?.curves != null) : SWEEP_OVERLAY_DASH[0]) ?? []).join(' '),
    }))
})

/** Whether any curve on the chart carries an analyzer floor, so its legend chip has something to name. */
const hasFloor = computed(() =>
  [props.curves?.left, props.curves?.right].some((c) => (c?.floorDbv.length ?? 0) > 0)
  || props.overlays.some((o) => o.visible && [o.inputNoise?.curves.left, o.inputNoise?.curves.right].some((c) => (c?.floorDbv.length ?? 0) > 0)),
)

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
    <span v-else-if="!props.status?.curves" class="shrink-0 whitespace-nowrap">Nothing measured yet.</span>
    <div class="h-[3px] min-w-[40px] flex-1 overflow-hidden rounded-full" style="background-color: var(--surface-progress)" aria-hidden="true">
      <div class="h-full rounded-full" :class="runLook.fill" :style="{ width: `${barFraction * 100}%` }"></div>
    </div>
    <span v-if="props.runSettings" class="min-w-0 max-w-[50%] shrink truncate font-mono text-[11.5px]" :title="props.runSettings">{{ props.runSettings }}</span>
  </div>

  <!-- TOOLBAR -->
  <div class="flex min-h-[48px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-input-noise-readouts>
      <span v-for="chip in chips" :key="chip.label" :class="READOUT" :title="`${chip.title} The ${channel} input.`">
        <span class="text-[11px] font-semibold" :class="channel === 'left' ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'">
          {{ chip.label }}
        </span>
        <span class="font-mono text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
      </span>
    </div>

    <div class="flex h-[34px] shrink-0 items-center gap-1.5">
      <SegmentedToggle v-model="trace" group-label="Density" :options="TRACES" />
      <SegmentedToggle v-model="unit" group-label="Unit" :options="UNITS" />

      <button
        type="button"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
        :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
        title="Fits the density axis to the curves."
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
        reset-title="Back to the Range item's window."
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
            title="The gain, the analyzer's floor and the line weight."
            @click="toggle"
          >
            View
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </template>
        <div class="flex flex-col p-1.5" data-input-noise-view-menu>
          <ToggleSwitch v-model="showGain">Gain (right axis)</ToggleSwitch>
          <ToggleSwitch v-model="showFloor">Analyzer floor</ToggleSwitch>
          <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-input-noise-legend>
    <button type="button" :class="[CHIP, showLeft ? CHIP_ON : CHIP_OFF]" :aria-pressed="showLeft" title="The left input." @click="showLeft = !showLeft">
      <span class="h-[3px] w-4 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true"></span>
      L
    </button>
    <button type="button" :class="[CHIP, showRight ? CHIP_ON : CHIP_OFF]" :aria-pressed="showRight" title="The right input." @click="showRight = !showRight">
      <span class="h-[3px] w-4 rounded-full bg-orange-600 dark:bg-orange-400" aria-hidden="true"></span>
      R
    </button>
    <span class="mx-0.5 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
    <span
      :class="[CHIP, CHIP_ON]"
      :title="`The ${trace === 'input' ? 'input-referred' : 'output'} noise density, solid, read on the left axis.`"
      data-legend-noise
    >
      <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
        <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" />
      </svg>
      {{ trace === 'input' ? 'Input noise' : 'Output noise' }}
      <span class="text-neutral-400 dark:text-neutral-500">· left axis</span>
    </span>
    <button
      type="button"
      :class="[CHIP, showGain ? CHIP_ON : CHIP_OFF]"
      :aria-pressed="showGain"
      title="The gain measured in the gain pass, dashed with a dot at each stepped point, read on the right axis. Show or hide it."
      data-legend-gain
      @click="showGain = !showGain"
    >
      <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
        <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" stroke-dasharray="6 4" />
        <circle cx="8" cy="3" r="2" fill="currentColor" />
      </svg>
      Gain
      <span class="text-neutral-400 dark:text-neutral-500">· right axis</span>
    </button>
    <button
      v-if="hasFloor"
      type="button"
      :class="[CHIP, showFloor ? CHIP_ON : CHIP_OFF]"
      :aria-pressed="showFloor"
      title="The analyzer's own floor at the range the noise was read on, dotted, read on the left axis. Show or hide it."
      data-legend-floor
      @click="showFloor = !showFloor"
    >
      <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
        <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 3" />
      </svg>
      Analyzer floor
      <span class="text-neutral-400 dark:text-neutral-500">· left axis</span>
    </button>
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
      Colour is the input · drag to zoom
    </span>
  </div>
</template>
