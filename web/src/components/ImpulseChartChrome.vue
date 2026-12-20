<script setup lang="ts">
import { computed, nextTick } from 'vue'
import type { BurstDecayResolutionName, DecayChartMode, ImpulseResponseStatus, ImpulseView } from '../api/client'
import type { ZoomWindow } from '../charts/zoomHistory'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import { useAppTheme } from '../composables/useAppTheme'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { impulsePolarity, polarityLabel, polarityMeaning } from '../measurements/polarity'
import { responseResultPair } from '../measurements/responseOverlayColors'
import { useLineStyles } from '../composables/useLineStyles'
import { DECAY_DEPTH_PERCENT, DECAY_ROTATION_DEG, describeCsdFftLength } from '../measurements/decay'
import {
  DECAY_EXPLODE_Z,
  DECAY_VIEW_MAGNIFICATION,
  DECAY_VIEW_MOVE_X,
  DECAY_VIEW_MOVE_Y,
  decayViewDefaults,
} from '../measurements/decay3d'
import { HARMONIC_ORDERS, harmonicOrdersWith } from '../measurements/harmonicOrders'
import { impulseHarmonicRole, resultLineKey } from '../charts/lineStyles'
import LineStylePicker from './LineStylePicker.vue'
import LegendLineChip from './LegendLineChip.vue'
import { formatSliderValue } from '../numberField'
import ChartZoomControls from './ChartZoomControls.vue'
import ExpandToggle from './ExpandToggle.vue'
import ImpulseSetAxisPopover from './ImpulseSetAxisPopover.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The impulse response chart card's three rows above the plot (HANDOVER.md §2.4–2.6, §3.2): the
 * status strip, the toolbar and the legend row — the response and impedance cards' shape, drawn
 * inside whichever chart the view shows through its `chrome` slot (the impulse, the gated response,
 * the harmonics or the primary decay surface), so that chart's root stays the card for ExpandToggle
 * and the height fit.
 *
 * <p>The toolbar's chips are what the run on screen was taken with — the gate, the frequency it
 * resolves above, and on a decay view what the analysis resolves; the view switch is a select (five
 * views); the decay views get the <b>3D view</b> popover — rotation, tilt and, on the turnable
 * surface, the camera — where the other three get Autofit, Set axis and the zoom buttons. The
 * legend row is the curves on the three curve views, and on the decay views a DRAW row: the chart
 * type and the mesh lines.</p>
 *
 * <p><b>Every switch is a model, never held here</b>: each is one of App.vue's refs, the ones the
 * rail's Display panel writes.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    runDone?: number
    runTotal?: number
    runDetail?: string | null
    runSettings?: string | null
    status: ImpulseResponseStatus | null
    /** Whether the live measurement draws anything on this view, for the dash rule. */
    liveDrawn: boolean
    /** The turnable 3D surface rather than the flat projection, on a decay view. */
    surface3d: boolean
    csdFftLength: number
    burstResolution: BurstDecayResolutionName
    /** Below this the burst decay's record cannot hold the whole depth asked for; 0 where it can. */
    burstFullDepthHz: number
    burstMaxPeriods: number
    zoomed: boolean
    canGoBack: boolean
    expandTarget: HTMLElement | null | undefined
    currentWindow: () => ZoomWindow | null
    canAutofit: boolean
    autofitTitle?: string
    timeFromMs: number
    timeToMs: number
    freqFromHz: number
    freqToHz: number
    yTopDb: number
    yBottomDb: number
    /** Every stored result loaded; the chips are this screen's. */
    overlays: OverlayEntry[]
    /** The drawn ones on this view, in the chart's order — what the dash is counted over. */
    drawnOverlays: OverlayEntry[]
    /**
     * The step or energy decay's own figures, on those two views — measurements/impulseAnalysis.ts's
     * `analysisChips`, the wording the Acoustics tab and the report use.
     */
    analysisChips?: { key: string; label: string; value: string; title: string }[]
    /** The octaves the energy decay holds, for the band chips; empty off that view. */
    energyOctavesHz?: number[]
  }>(),
  {
    runTone: 'idle',
    runLabel: 'Idle',
    runDone: 0,
    runTotal: 0,
    runDetail: null,
    runSettings: null,
    autofitTitle: undefined,
    analysisChips: () => [],
    energyOctavesHz: () => [],
  },
)

const emit = defineEmits<{ autofit: []; back: []; reset: []; setAxis: [window: ZoomWindow] }>()

const view = defineModel<ImpulseView>('view', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })
const normalised = defineModel<boolean>('normalised', { required: true })
const showPhase = defineModel<boolean>('showPhase', { required: true })
const showCoherence = defineModel<boolean>('showCoherence', { required: true })
const showDataPoints = defineModel<boolean>('showDataPoints', { required: true })
const harmonicOrders = defineModel<number[]>('harmonicOrders', { required: true })
const decayMode = defineModel<DecayChartMode>('decayMode', { required: true })
const decayFilled = defineModel<boolean>('decayFilled', { required: true })
const decayColoredCurves = defineModel<boolean>('decayColoredCurves', { required: true })
const decayMeshFrequency = defineModel<boolean>('decayMeshFrequency', { required: true })
const decayMeshTime = defineModel<boolean>('decayMeshTime', { required: true })
const rotationDeg = defineModel<number>('rotationDeg', { required: true })
const depthPercent = defineModel<number>('depthPercent', { required: true })
const moveX = defineModel<number>('moveX', { required: true })
const moveY = defineModel<number>('moveY', { required: true })
const magnification = defineModel<number>('magnification', { required: true })
const explodeZ = defineModel<number>('explodeZ', { required: true })
/** The energy decay's band on the chart: null for broadband, else an octave's centre. */
const energyBandHz = defineModel<number | null>('energyBandHz', { default: null })

/*
 * The view sliders write their model on every step of a drag, so the chart turns with the thumb.
 * They wrote only on release for a day (2026-12-09), while vis-graph3d took 50–300 ms a redraw;
 * three.js draws a frame in well under a millisecond, and the chart coalesces a burst of steps onto
 * one animation frame (Joost, 2026-12-09).
 */

const { isDark } = useAppTheme()
const { setOverlayVisible } = useMeasurements()

const runLook = computed(() => runToneLook(props.runTone))
const runFraction = computed(() => progressFraction(props.runTone, props.runDone, props.runTotal))
const decay = computed(() => view.value === 'Csd' || view.value === 'BurstDecay')
/** The two analysis views: curves, like the three above, but of a computation rather than a reading. */
const analysis = computed(() => view.value === 'Step' || view.value === 'EnergyDecay')
/** The 3D view popover is offered where there is a camera: every decay view but the flat sonogram. */
const hasCamera = computed(() => decay.value && decayMode.value !== 'Sonogram')

const VIEWS: { value: ImpulseView; label: string }[] = [
  { value: 'Impulse', label: 'Impulse response' },
  { value: 'Response', label: 'Gated response' },
  { value: 'Harmonics', label: 'Harmonics' },
  { value: 'Csd', label: 'Cumulative spectral decay' },
  { value: 'BurstDecay', label: 'Burst decay' },
  { value: 'Step', label: 'Step response' },
  { value: 'EnergyDecay', label: 'Energy decay (RT60)' },
]

const CHART_MODES: { value: DecayChartMode; label: string; title: string }[] = [
  { value: 'Waterfall', label: 'Waterfall (f)', title: 'Frequency across the curves, receding in time: where in the band something rings.' },
  { value: 'WaterfallPeriods', label: 'Waterfall (p)', title: 'Time across the curves, receding in frequency: each curve is one frequency’s decay.' },
  { value: 'Sonogram', label: 'Sonogram', title: 'The same surface as a flat colour map.' },
]

const BURST_LABELS: Record<BurstDecayResolutionName, string> = {
  PreferTime: '2/3 oct',
  PreferFrequency: '1/3 oct',
  SixthOctave: '1/6 oct',
}

/** The run's own figures, off the status rather than the panel: they describe what is on screen. */
const readoutChips = computed(() => {
  const s = props.status
  if (!s || s.averagesTaken === 0) return []
  const chips: { key: string; label: string; value: string; detail: string | null; ink: string; title: string }[] = [
    {
      key: 'gate',
      label: 'Gate',
      value: `−${s.gatePreMs} / +${s.gatePostMs}`,
      detail: 'ms',
      ink: 'border-l-teal-600 dark:border-l-teal-400',
      title: 'How much of the impulse is kept before and after its peak. Everything outside it is cut.',
    },
    {
      key: 'resolved',
      label: 'Resolved',
      value: `≥ ${s.gateResolutionHz.toFixed(0)} Hz`,
      detail: null,
      ink: view.value === 'Response' ? 'border-l-amber-500 dark:border-l-amber-400' : 'border-l-emerald-600 dark:border-l-emerald-400',
      title: 'The lowest frequency the gate leaves long enough to describe. Below it the gated curve is the window’s, not the DUT’s, however convincing it looks there.',
    },
  ]
  // The DUT's polarity, off the left impulse (the one the screen draws): measurements/polarity.ts.
  // On every view, being a fact about the run rather than about the picture.
  const impulse = s.impulses.find((i) => i.kind === 'Left') ?? s.impulses[0] ?? null
  const polarity = impulsePolarity(impulse)
  if (polarity) {
    chips.push({
      key: 'polarity',
      label: 'Polarity',
      value: polarityLabel(polarity.verdict),
      detail: null,
      ink:
        polarity.verdict === 'normal'
          ? 'border-l-green-600 dark:border-l-green-400'
          : polarity.verdict === 'inverted'
            ? 'border-l-red-600 dark:border-l-red-400'
            : 'border-l-neutral-400 dark:border-l-neutral-500',
      title: polarityMeaning(polarity),
    })
  }
  if (view.value === 'Csd') {
    chips.push({
      key: 'csd',
      label: 'CSD',
      value: `${props.csdFftLength} pts`,
      detail: describeCsdFftLength(props.csdFftLength, s.sampleRateHz).replace(' window, resolves ', ' · ≥'),
      ink: 'border-l-violet-600 dark:border-l-violet-400',
      title: 'The transform each slice is taken with: its length in time, and the lowest frequency it resolves.',
    })
  } else if (view.value === 'BurstDecay') {
    chips.push({
      key: 'burst',
      label: 'Burst',
      value: BURST_LABELS[props.burstResolution],
      detail: null,
      ink: 'border-l-violet-600 dark:border-l-violet-400',
      title: 'The analysis wavelet’s width, as a fraction of an octave (Decay ▸ Time-frequency resolution).',
    })
    if (props.burstFullDepthHz > 0) {
      chips.push({
        key: 'depth',
        label: 'Full depth',
        value: `≥ ${props.burstFullDepthHz.toFixed(0)} Hz`,
        detail: null,
        ink: 'border-l-amber-500 dark:border-l-amber-400',
        title: `Curves stop short at the left because the record does: only above this does it hold ${props.burstMaxPeriods} whole periods plus the analysis window, so the lower ones end early. A finer resolution lengthens the record.`,
      })
    }
  }
  if (analysis.value) {
    for (const chip of props.analysisChips) {
      chips.push({ ...chip, detail: null, ink: 'border-l-violet-600 dark:border-l-violet-400' })
    }
  }
  if (s.latencySamples !== null) {
    chips.push({
      key: 'delay',
      label: 'DUT delay',
      value: s.latencySamples.toFixed(1),
      detail: 'samples',
      ink: 'border-l-neutral-400 dark:border-l-neutral-500',
      title: 'The delay the deconvolution removed, measured against the reference input.',
    })
  }
  return chips
})

const lineStyles = useLineStyles()

/** The four curve views, whose stored runs are told by their dash (impulse.run.N) rather than a colour or a surface. */
const runStyled = computed(() => !decay.value && view.value !== 'Response')

/** Every stored impulse result, drawn or not; the eye on each chip is the same as History's. */
const historyChips = computed(() =>
  props.overlays
    .filter((o) => o.detail.kind === 'ImpulseResponse')
    .map((o) => {
      // The gated response is the frequency-response chart, which tells a stored run by its colour
      // (responseOverlayColors.ts), solid -- so its chip shows that colour. The four curve views draw
      // these as LegendLineChips (runStyled), and a decay surface's chip has no sample at all.
      const response = !decay.value && view.value === 'Response'
      const color =
        response && o.visible
          ? responseResultPair(props.drawnOverlays, o.id, lineStyles.settings.value, lineStyles.overrides.value)[isDark.value ? 1 : 0]
          : null
      return {
        id: o.id,
        name: o.detail.name,
        visible: o.visible,
        color,
        key: resultLineKey(o.id, 'run'),
        overridden: lineStyles.overrides.value[resultLineKey(o.id, 'run')]?.color !== undefined,
      }
    }),
)

// Set axis: the time window on the impulse, the frequency window on the gated response and the
// harmonics; decibels where the view types them — not the impulse in volts, which fits its own.
const axisX = computed(() => (view.value === 'Impulse' || analysis.value ? 'time' : 'frequency') as 'time' | 'frequency')
const axisLevel = computed(() => {
  if (view.value === 'Impulse') return normalised.value ? { name: 'Level', unit: 'dB' } : null
  if (view.value === 'Step') return { name: 'Step', unit: 'V/V' }
  if (view.value === 'EnergyDecay') return { name: 'Level', unit: 'dB' }
  if (view.value === 'Harmonics') return { name: 'Level', unit: 'dBc' }
  return { name: 'Level', unit: 'dB' }
})
// Read when the popover opens, never cached: currentWindow() reads uPlot's scales, which Vue does
// not track, so a computed kept the first window it saw and a later zoom never reached the boxes.
function setAxisSeed(): ZoomWindow {
  const w = props.currentWindow()
  if (w) return w
  return view.value === 'Impulse'
    ? { xMin: props.timeFromMs, xMax: props.timeToMs, yMin: props.yBottomDb, yMax: props.yTopDb }
    : { xMin: props.freqFromHz, xMax: props.freqToHz, yMin: props.yBottomDb, yMax: props.yTopDb }
}
function applySetAxis(w: ZoomWindow) {
  emit('setAxis', axisLevel.value ? w : { ...w, yMin: Number.NaN, yMax: Number.NaN })
  // The two analysis views store no window: there Set axis *is* a zoom of the chart, and the reset
  // that hands the other views their new stored window back would undo it.
  if (!analysis.value) void nextTick(() => emit('reset'))
}

function octaveLabel(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`
}

function setHarmonicShown(order: number, visible: boolean) {
  harmonicOrders.value = harmonicOrdersWith(harmonicOrders.value, order, visible)
}

function resetView() {
  const d = decayViewDefaults()
  rotationDeg.value = d.decayRotationDeg
  depthPercent.value = d.decayDepthPercent
  moveX.value = d.decayMoveX
  moveY.value = d.decayMoveY
  magnification.value = d.decayMagnification
  explodeZ.value = d.decayExplodeZ
}

const depthQuantity = computed(() => (view.value === 'BurstDecay' ? 'Period' : 'Time'))

/** The legend row's right-hand line, and the sentence behind it on hover. */
const meta = computed(() => {
  if (view.value === 'Impulse') return { text: '0 ms is the impulse · drag to zoom · double-click to reset', title: undefined }
  if (view.value === 'Step')
    return {
      text: 'Output per unit input · read near the impulse',
      title: 'The running sum of the impulse. The stimulus did not reach DC, so the step droops further out by the stimulus’ own doing; the figures are read only where that droop is under 5 %.',
    }
  if (view.value === 'EnergyDecay')
    return {
      text: 'Schroeder curve · 0 dB is the onset · fits dashed',
      title: 'The energy still to come, integrated backwards from where the decay meets its own noise floor, with that floor taken out first. The dashed line is the T30 fit (T20 where there is no T30).',
    }
  if (view.value === 'Csd')
    return {
      text: '0 dB is the loudest point of the whole surface',
      title: '0 dB is the loudest point of the whole surface, so the front slice still carries the DUT’s frequency response. The CSD chip says what the transform resolves.',
    }
  if (view.value === 'BurstDecay')
    return {
      text: '0 dB is each frequency’s own maximum',
      title: 'Every frequency is normalised to its own maximum, so this says how long each one rings and nothing about how loud it is. The first period or two is the analysis opening up, not the DUT.',
    }
  return { text: 'Drag to zoom · double-click to reset', title: undefined }
})

// The gated response's phase and coherence, in the colours that chart draws them in (`resp.phase`,
// `resp.coherence`, charts/lineStyles.ts).
const CHIP = 'inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium'
const CHIP_ON = 'border-neutral-300 text-neutral-800 dark:border-neutral-600 dark:text-neutral-100'
const CHIP_OFF = 'border-neutral-200 text-neutral-400 dark:border-neutral-800 dark:text-neutral-500'
const MENU_HEAD = 'px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500'
const SLIDER_ROW = 'flex flex-col gap-1 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200'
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
    <span v-if="props.runSettings" class="min-w-0 max-w-[55%] shrink truncate font-mono text-[11.5px]" :title="props.runSettings">{{ props.runSettings }}</span>
  </div>

  <!-- TOOLBAR -->
  <div class="flex min-h-[44px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-impulse-readouts>
      <span
        v-for="chip in readoutChips"
        :key="chip.key"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 px-2 dark:border-neutral-700"
        :class="chip.ink"
        :title="chip.title"
      >
        <span class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">{{ chip.label }}</span>
        <span class="font-mono text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
        <span v-if="chip.detail" class="font-mono text-[11px] text-neutral-400">{{ chip.detail }}</span>
      </span>
      <span v-if="readoutChips.length === 0" class="py-1.5 text-[12px] text-neutral-400 dark:text-neutral-500">
        The gate and what it resolves appear here once an impulse is measured.
      </span>
    </div>

    <div class="flex h-[30px] shrink-0 items-center gap-1.5">
      <select
        v-model="view"
        class="h-[30px] rounded-lg border border-neutral-200 bg-[var(--surface-control)] py-0 pl-2.5 pr-7 text-[12.5px] font-medium text-neutral-800 dark:border-neutral-700 dark:text-neutral-100"
        aria-label="View"
        title="What the card shows: the impulse itself, its gated frequency response, the harmonic distortion it carries, or one of the two decay surfaces."
      >
        <option v-for="option in VIEWS" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>

      <ToolbarPopover v-if="hasCamera" label="3D view" role="dialog" :width="290">
        <template #button="{ open, toggle }">
          <button
            type="button"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold"
            :class="open ? 'bg-blue-700 text-white' : 'bg-blue-600 text-white hover:bg-blue-700'"
            :aria-expanded="open"
            aria-haspopup="dialog"
            title="Turn and tilt the surface, and on the 3D surface move, magnify and stretch it. Dragging the plot does the same."
            @click="toggle"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 3 3 8l9 5 9-5-9-5ZM3 8v8l9 5 9-5V8M12 13v8" />
            </svg>
            3D view
          </button>
        </template>
        <div class="flex flex-col p-1.5" data-impulse-3d-view>
          <div :class="MENU_HEAD">Rotate</div>
          <label :class="SLIDER_ROW">
            <span class="flex justify-between"><span>Rotation</span><span class="font-mono">{{ formatSliderValue(rotationDeg) }}°</span></span>
            <input
              v-model.number="rotationDeg"
              type="range"
              :min="DECAY_ROTATION_DEG.min"
              :max="DECAY_ROTATION_DEG.max"
              step="1"
              class="tb-range"
              title="Which way the stack recedes, in degrees from straight down. Positive leans it to the left, as ARTA draws it."
            />
          </label>
          <label :class="SLIDER_ROW">
            <span class="flex justify-between"><span>Tilt</span><span class="font-mono">{{ formatSliderValue(depthPercent) }}%</span></span>
            <input
              v-model.number="depthPercent"
              type="range"
              :min="DECAY_DEPTH_PERCENT.min"
              :max="DECAY_DEPTH_PERCENT.max"
              step="1"
              class="tb-range"
              title="How far the view is tilted back: on the flat projection how much of the height the depth axis takes, on the 3D surface how high the camera sits."
            />
          </label>
          <template v-if="props.surface3d">
            <div :class="MENU_HEAD">Position</div>
            <label :class="SLIDER_ROW">
              <span class="flex justify-between"><span>Move horizontally</span><span class="font-mono">{{ formatSliderValue(moveX) }}</span></span>
              <input v-model.number="moveX" type="range" :min="DECAY_VIEW_MOVE_X.min" :max="DECAY_VIEW_MOVE_X.max" :step="DECAY_VIEW_MOVE_X.step" class="tb-range" title="Slides the surface across the plot." />
            </label>
            <label :class="SLIDER_ROW">
              <span class="flex justify-between"><span>Move vertically</span><span class="font-mono">{{ formatSliderValue(moveY) }}</span></span>
              <input v-model.number="moveY" type="range" :min="DECAY_VIEW_MOVE_Y.min" :max="DECAY_VIEW_MOVE_Y.max" :step="DECAY_VIEW_MOVE_Y.step" class="tb-range" title="Slides the surface up and down the plot." />
            </label>
            <label :class="SLIDER_ROW">
              <span class="flex justify-between"><span>Magnification</span><span class="font-mono">{{ formatSliderValue(magnification) }}%</span></span>
              <input
                v-model.number="magnification"
                type="range"
                :min="DECAY_VIEW_MAGNIFICATION.min"
                :max="DECAY_VIEW_MAGNIFICATION.max"
                step="5"
                class="tb-range"
                title="How large the surface is drawn, against the framing the plot's own shape gives it."
              />
            </label>
            <label :class="SLIDER_ROW">
              <span class="flex justify-between"><span>Explode Z axis</span><span class="font-mono">{{ formatSliderValue(explodeZ) }}</span></span>
              <input
                v-model.number="explodeZ"
                type="range"
                :min="DECAY_EXPLODE_Z.min"
                :max="DECAY_EXPLODE_Z.max"
                :step="DECAY_EXPLODE_Z.step"
                class="tb-range"
                title="How tall the box is drawn against its floor — the level axis, which is the one a decay is read along."
              />
            </label>
          </template>
          <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
          <div class="flex items-center justify-between gap-2 px-2.5 pb-1 pt-0.5">
            <span class="text-[11.5px] text-slate-400 dark:text-neutral-500">or drag the plot</span>
            <button
              type="button"
              class="h-7 rounded-md bg-[var(--kind-violet-chip-bg)] px-3 text-[12px] font-semibold text-[var(--kind-violet-chip-fg)] hover:brightness-95"
              title="Puts the camera and the box back where a new measurement starts — every slider here."
              @click="resetView"
            >
              Reset view
            </button>
          </div>
        </div>
      </ToolbarPopover>

      <template v-if="!decay">
        <button
          type="button"
          class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95 disabled:opacity-50"
          :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
          :disabled="!props.canAutofit"
          :title="props.autofitTitle"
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
              title="Type the window: time on the impulse, frequency on the gated response and harmonics, and the decibel window where the view has one. Opens on the window on screen, so zoom first and Apply to keep a zoom."
              @click="toggle"
            >
              <ToolbarIcon name="set-axis" />
              Set axis
            </button>
          </template>
          <template #default="{ close }">
            <ImpulseSetAxisPopover
              :seed="setAxisSeed()"
              :x="axisX"
              :level="axisLevel"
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
          reset-title="Back to the window set in the Range panel."
          @back="emit('back')"
          @reset="emit('reset')"
        />
      </template>

      <ToolbarPopover label="View" role="menu" :width="250">
        <template #button="{ open, toggle }">
          <button
            type="button"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200"
            :class="open ? 'border-neutral-300 bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800' : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'"
            :aria-expanded="open"
            aria-haspopup="menu"
            title="Line style, and what this view draws."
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
        <div class="flex flex-col p-1.5" data-impulse-view-menu>
          <div :class="MENU_HEAD">Lines</div>
          <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
          <ToggleSwitch v-if="view === 'Impulse'" v-model="normalised">Normalised (dB re peak)</ToggleSwitch>
          <ToggleSwitch v-if="view === 'Harmonics'" v-model="showDataPoints">Show data points</ToggleSwitch>
          <template v-if="decay && !props.surface3d && decayMode !== 'Sonogram'">
            <div :class="MENU_HEAD">Surface</div>
            <ToggleSwitch v-model="decayFilled">Filled surface</ToggleSwitch>
            <ToggleSwitch v-if="!decayFilled" v-model="decayColoredCurves">Coloured curves</ToggleSwitch>
          </template>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-impulse-legend>
    <template v-if="decay">
      <span class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Draw</span>
      <button
        v-for="mode in CHART_MODES"
        :key="mode.value"
        type="button"
        :class="[CHIP, decayMode === mode.value ? CHIP_ON : CHIP_OFF]"
        :aria-pressed="decayMode === mode.value"
        :title="mode.title"
        @click="decayMode = mode.value"
      >
        {{ mode.label }}
      </button>
      <template v-if="props.surface3d && decayMode !== 'Sonogram'">
        <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
        <button
          type="button"
          :class="[CHIP, decayMeshFrequency ? CHIP_ON : CHIP_OFF]"
          :aria-pressed="decayMeshFrequency"
          title="Rule the surface along the frequency axis — one line per slice."
          @click="decayMeshFrequency = !decayMeshFrequency"
        >
          Frequency mesh
        </button>
        <button
          type="button"
          :class="[CHIP, decayMeshTime ? CHIP_ON : CHIP_OFF]"
          :aria-pressed="decayMeshTime"
          :title="`Rule the surface along the ${depthQuantity.toLowerCase()} axis — one line per frequency column.`"
          @click="decayMeshTime = !decayMeshTime"
        >
          {{ depthQuantity }} mesh
        </button>
      </template>
    </template>

    <template v-else>
      <span class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Show</span>
      <template v-if="view === 'Response'">
        <!-- The gated response is the frequency-response chart, so these are its resp.* lines. -->
        <LegendLineChip role="resp.gain" title="The gated response. The sample at the start sets its colour and style for this measurement.">
          Gated response
        </LegendLineChip>
        <LegendLineChip
          role="resp.phase"
          :pressed="showPhase"
          :title="`${showPhase ? 'Hide' : 'Draw'} the phase of the gated response. The sample at the start sets its colour and style.`"
          @toggle="showPhase = !showPhase"
        >
          Phase
        </LegendLineChip>
        <LegendLineChip
          role="resp.coherence"
          :pressed="showCoherence"
          title="Only meaningful from two averages upward — a single record always reads 1. The sample at the start sets its colour and style."
          @toggle="showCoherence = !showCoherence"
        >
          Coherence
        </LegendLineChip>
      </template>
      <template v-else-if="view === 'Harmonics'">
        <LegendLineChip
          v-for="order in HARMONIC_ORDERS"
          :key="order"
          :role="impulseHarmonicRole(order)"
          :pressed="harmonicOrders.includes(order)"
          :title="`${harmonicOrders.includes(order) ? 'Hide' : 'Draw'} the order-${order} harmonic. The sample at the start sets its colour for this measurement.`"
          @toggle="setHarmonicShown(order, !harmonicOrders.includes(order))"
        >
          H{{ order }}
        </LegendLineChip>
      </template>
      <LegendLineChip
        v-else-if="view === 'Step'"
        role="impulse.trace"
        title="The step response. The sample at the start sets its colour and style for this measurement."
      >
        Step response
      </LegendLineChip>
      <template v-else-if="view === 'EnergyDecay'">
        <LegendLineChip role="impulse.trace" title="The energy decay. The sample at the start sets its colour and style for this measurement.">
          Decay
        </LegendLineChip>
        <LegendLineChip role="impulse.fit" title="The T30 fit (T20 where there is no T30). The sample at the start sets its colour and style for this measurement.">
          Fit
        </LegendLineChip>
        <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
        <button
          type="button"
          :class="[CHIP, energyBandHz === null ? CHIP_ON : CHIP_OFF]"
          :aria-pressed="energyBandHz === null"
          title="The whole band's decay."
          @click="energyBandHz = null"
        >
          Broadband
        </button>
        <button
          v-for="hz in props.energyOctavesHz"
          :key="hz"
          type="button"
          :class="[CHIP, energyBandHz === hz ? CHIP_ON : CHIP_OFF]"
          :aria-pressed="energyBandHz === hz"
          :title="`The ${octaveLabel(hz)}Hz octave's decay.`"
          @click="energyBandHz = hz"
        >
          {{ octaveLabel(hz) }}
        </button>
      </template>
      <LegendLineChip
        v-if="view === 'Impulse'"
        role="impulse.trace"
        title="The impulse. The sample at the start sets its colour and style for this measurement."
      >
        Impulse
      </LegendLineChip>
      <button
        v-if="view === 'Impulse'"
        type="button"
        :class="[CHIP, normalised ? CHIP_ON : CHIP_OFF]"
        :aria-pressed="normalised"
        title="Show the impulse as dB below its own peak instead of volts. Easier to read a decay off; harder to see polarity, which only the volts view carries."
        @click="normalised = !normalised"
      >
        Normalised (dB re peak)
      </button>
    </template>

    <template v-if="historyChips.length > 0 && runStyled">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <!-- The curve views tell a stored run by its dash, impulse.run.N, which its sample changes. -->
      <LegendLineChip
        v-for="chip in historyChips"
        :key="chip.id"
        :run="{ id: chip.id, drawn: props.drawnOverlays, liveDrawn: props.liveDrawn, quantityRole: view === 'Harmonics' ? 'impulse.h2' : 'impulse.trace', family: 'impulse' }"
        :label="chip.name"
        :pressed="chip.visible"
        :title="`${chip.name} — a stored result, drawn in its own dash. ${chip.visible ? 'Hide' : 'Show'} it; the sample at the start sets its style. History in the drawer adds and removes them.`"
        class="max-w-[220px]"
        @toggle="setOverlayVisible(chip.id, !chip.visible)"
      >
        <span class="truncate">{{ chip.name }}</span>
      </LegendLineChip>
    </template>
    <template v-else-if="historyChips.length > 0 && view === 'Response' && !decay">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <!-- A stored gated response is told by its colour, as on the frequency-response card: colour only. -->
      <span v-for="chip in historyChips" :key="chip.id" :class="[CHIP, chip.visible ? CHIP_ON : CHIP_OFF, 'max-w-[220px] gap-0 pl-1']">
        <LineStylePicker
          v-if="chip.color !== null"
          :label="chip.name"
          :color="chip.color"
          :dash="undefined"
          dash-name="solid"
          colour-only
          :overridden="chip.overridden"
          @change="lineStyles.setOverride(chip.key, { ...lineStyles.overrides.value[chip.key], color: $event.color })"
          @reset="lineStyles.setOverride(chip.key, null)"
        />
        <span v-else class="mx-1 h-[3px] w-4 shrink-0 rounded-full bg-current opacity-40" aria-hidden="true"></span>
        <button
          type="button"
          class="ml-1 h-full min-w-0 truncate"
          :aria-pressed="chip.visible"
          :title="`${chip.name} — a stored result, drawn in its own colour, which its sample sets. ${chip.visible ? 'Hide' : 'Show'} it; History in the drawer adds and removes them.`"
          @click="setOverlayVisible(chip.id, !chip.visible)"
        >
          {{ chip.name }}
        </button>
      </span>
    </template>
    <template v-else-if="historyChips.length > 0">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <button
        v-for="chip in historyChips"
        :key="chip.id"
        type="button"
        :class="[CHIP, chip.visible ? CHIP_ON : CHIP_OFF, 'max-w-[220px]']"
        :aria-pressed="chip.visible"
        :title="`${chip.name} — a stored result: ${decay ? 'its own surface under this one' : 'drawn in its own dash'}. ${chip.visible ? 'Hide' : 'Show'} it; History in the drawer adds and removes them.`"
        @click="setOverlayVisible(chip.id, !chip.visible)"
      >
        <svg v-if="!decay" width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
          <line x1="0" y1="3" x2="16" y2="3" :stroke="chip.color ?? 'currentColor'" :stroke-width="chip.color ? 2.5 : 1.5" />
        </svg>
        <span class="truncate">{{ chip.name }}</span>
      </button>
    </template>

    <span class="min-w-0 flex-1 basis-0 truncate pl-2 text-right text-[11.5px] text-slate-400 dark:text-neutral-500" data-legend-meta :title="meta.title">
      {{ meta.text }}
    </span>
  </div>
</template>
