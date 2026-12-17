<script setup lang="ts">
import { computed, nextTick } from 'vue'
import type { NyquistRadiusName, ResponseProjection, SPlaneScaleName } from '../api/client'
import type { ZoomWindow } from '../charts/zoomHistory'
import { useChartReadout } from '../composables/useChartReadout'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { visibleCurveOverlays } from '../measurements/responseOverlayColors'
import { curveOverlayScreen, type CurveOverlayScreen } from '../measurements/overlayScope'
import { SWEEP_OVERLAY_DASH, responseOverlayDash } from '../measurements/sweepOverlayStyles'
import type { StabilityMargins } from '../response/margins'
import { formatHz } from '../response/format'
import {
  RESPONSE_TARGET_HINTS,
  targetActive,
  targetLabel,
  type DeviationReadings,
  type ResponseTargetSettings,
} from '../response/target'
import { useAppTheme } from '../composables/useAppTheme'
import ChartZoomControls from './ChartZoomControls.vue'
import ExpandToggle from './ExpandToggle.vue'
import ResponseSetAxisPopover from './ResponseSetAxisPopover.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The frequency-response chart card's three rows above the plot (HANDOVER.md §2.4–2.6, §3.3): the
 * status strip, the toolbar and the legend row — the FFT and sweep cards' shape, over whichever of
 * the three response charts the projection draws (Bode, the polar views, |H(s)|).
 *
 * <p><b>One component for three charts, drawn inside each through its `chrome` slot</b>, rather than
 * a card around them: the chart's own root stays the card, so ExpandToggle expands the whole thing
 * and the chart's height fit counts these rows as its own furniture. The slot hands up what only the
 * chart knows — whether it is zoomed, its Back and Reset, its root, and (Bode) the window on screen.</p>
 *
 * <p><b>Every switch is a model, never held here</b>: the projection, the channels and traces, the
 * radius, the line style and Autofit when done are App.vue's refs, the same ones the rail's Display
 * panel writes, so a chip here and a switch there cannot disagree. The readout form and the Nichols
 * phase are the viewer preferences in useChartReadout, shared with the charts.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    runDone?: number
    runTotal?: number
    runDetail?: string | null
    runSettings?: string | null
    hasData: boolean
    /** Whether the four complex projections are open to this run (a phase measured against one reference). */
    complexAvailable: boolean
    projectionHint: string
    /**
     * The projection on screen, which is the stored choice unless this run cannot draw it — then Bode
     * (App.vue's activeResponseProjection). The switch lights this one and writes the model.
     */
    activeProjection: ResponseProjection
    /** The contour views' margins; null under the other three, where there is no −1 point. */
    margins: StabilityMargins | null
    zoomed: boolean
    canGoBack: boolean
    expandTarget: HTMLElement | null | undefined
    /** The Bode chart's window on screen, for Set axis to open on; null elsewhere. */
    currentWindow: () => ZoomWindow | null
    xFromHz: number
    xToHz: number
    /** The Bode value axis's name, unit and window — what Set axis types under Bode. */
    level: { name: string; unit: string; top: number; bottom: number }
    /**
     * Under dB SPL, which ticked input is not drawn and why (response/splTrace.ts's
     * `responseSplMissingNote`); null otherwise. An absent curve with nothing to say why reads as a
     * dead input.
     */
    levelNote?: string | null
    allowCoherence: boolean
    phaseAvailable: boolean
    rightIsReference: boolean
    overlays: OverlayEntry[]
    screen: CurveOverlayScreen
    /**
     * The curve the target readings are of, read against the target in force (response/target.ts's
     * `deviationReadings`, computed in App.vue from the curve the view is about) — the figures the
     * Measurements tab and the report print, so the chip and the table cannot disagree. Null with no
     * target or nothing measured.
     */
    targetReadings?: DeviationReadings | null
  }>(),
  { runTone: 'idle', runLabel: 'Idle', runDone: 0, runTotal: 0, runDetail: null, runSettings: null, targetReadings: null },
)

const emit = defineEmits<{ autofit: []; back: []; reset: []; setAxis: [window: ZoomWindow] }>()

const projection = defineModel<ResponseProjection>('projection', { required: true })
const showLeft = defineModel<boolean>('showLeft', { required: true })
const showRight = defineModel<boolean>('showRight', { required: true })
const showPhase = defineModel<boolean>('showPhase', { required: true })
const showCoherence = defineModel<boolean>('showCoherence', { required: true })
const showFittedModel = defineModel<boolean>('showFittedModel', { required: true })
const hideOutOfBandRoots = defineModel<boolean>('hideOutOfBandRoots', { required: true })
const nyquistRadius = defineModel<NyquistRadiusName>('nyquistRadius', { required: true })
const surfaceScale = defineModel<SPlaneScaleName>('surfaceScale', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })
const showDataPoints = defineModel<boolean>('showDataPoints', { required: true })
const autofitOnDone = defineModel<boolean>('autofitOnDone', { required: true })
/** The target settings, the same object the Display rail's Target curve section writes. */
const target = defineModel<ResponseTargetSettings>('target', { required: true })

const { mode: readoutMode, nicholsPhase } = useChartReadout()
const { isDark } = useAppTheme()
const { setOverlayVisible } = useMeasurements()

const runLook = computed(() => runToneLook(props.runTone))
const runFraction = computed(() => progressFraction(props.runTone, props.runDone, props.runTotal))

const bode = computed(() => props.activeProjection === 'Bode')
const contour = computed(() => props.activeProjection === 'Nyquist' || props.activeProjection === 'Nichols')
const sPlane = computed(() => props.activeProjection === 'PoleZero' || props.activeProjection === 'SPlane')

/** The handover's segmented view switch, in its labels; the complex four off when this run has no complex response. */
const PROJECTIONS: { value: ResponseProjection; label: string; title: string }[] = [
  { value: 'Bode', label: 'Bode', title: 'Magnitude and phase against frequency.' },
  { value: 'Nyquist', label: 'Nyquist', title: 'The response as one complex curve: real against imaginary.' },
  { value: 'Nichols', label: 'Nichols', title: 'Gain in dB against phase — the margins read off directly.' },
  { value: 'PoleZero', label: 'P/Z', title: 'The fitted model’s poles and zeros in the s-plane.' },
  { value: 'SPlane', label: '|H(s)|', title: 'The fitted model’s magnitude over the whole s-plane.' },
]

function formatDeg(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(1)}°`
}
function formatDb(v: number | null): string {
  return v === null ? '—' : `${(v + 0).toFixed(2).replace(/^-0\.00$/, '0.00')} dB`
}

/** PM and GM as the toolbar's readout chips — the Stability panel's two figures, on the chart. */
const marginChips = computed(() => {
  const m = contour.value ? props.margins : null
  // Two dashes say less than the sentence the empty case prints, so neither crossing means no chips.
  if (!m || (m.phaseMarginDeg === null && m.gainMarginDb === null)) return []
  return [
    { key: 'pm', label: 'PM', value: formatDeg(m.phaseMarginDeg), at: m.gainCrossoverHz, bad: m.phaseMarginDeg !== null && m.phaseMarginDeg < 0, title: 'Phase margin: how far the phase is from −180° where the gain crosses 1.' },
    { key: 'gm', label: 'GM', value: formatDb(m.gainMarginDb), at: m.phaseCrossoverHz, bad: m.gainMarginDb !== null && m.gainMarginDb < 0, title: 'Gain margin: how far the gain is below 1 where the phase crosses −180°.' },
  ]
})

/** Whether a target is set, which is what puts its chips and its switch on the card. */
const targetSet = computed(() => bode.value && targetActive(target.value))

/**
 * Autofit fits the panel's windows, and a drag zoom sits on top of those: where the fit lands on the
 * windows the panel already holds, nothing changes, nothing rebuilds and the zoom stays on screen —
 * which read as an Autofit that did nothing (Joost, 2026-12-14). So the zoom goes first.
 */
function autofit() {
  emit('reset')
  emit('autofit')
}

function setTargetMode(mode: ResponseTargetSettings['mode']) {
  target.value = { ...target.value, mode }
}

/** The target's chips: which target, its worst deviation and the verdict against the tolerance. */
const targetChips = computed(() => {
  const r = props.targetReadings
  if (!targetSet.value || !r) return []
  const tol = Math.abs(target.value.tolDb)
  return [
    {
      key: 'worst',
      label: 'Worst',
      value: formatDb(r.worstDb),
      at: r.worstHz as number | null,
      bad: !r.pass,
      title: `The largest deviation from ${targetLabel(target.value)} between ${formatHz(r.fromHz)} and ${formatHz(r.toHz)}, normalised at ${formatHz(r.normHz)}.`,
    },
    {
      key: 'verdict',
      label: r.pass ? 'Pass' : 'Fail',
      value: `±${tol.toFixed(2)} dB`,
      at: null,
      bad: !r.pass,
      title: r.pass
        ? `Inside ±${tol} dB of the target everywhere from ${formatHz(r.fromHz)} to ${formatHz(r.toHz)}.`
        : `Outside ±${tol} dB somewhere between ${formatHz(r.fromHz)} and ${formatHz(r.toHz)}: +${r.maxDevDb.toFixed(2)} / ${r.minDevDb.toFixed(2)} dB.`,
    },
  ]
})

/** Every stored result this screen can draw, drawn or not — the eye on each chip is the same as History's. */
const historyChips = computed(() => {
  const drawn = visibleCurveOverlays(props.overlays, props.screen)
  return props.overlays
    .filter((o) => (o.responseTraces?.length ?? 0) > 0 && curveOverlayScreen(o.detail.kind) === props.screen)
    .map((o) => ({
      id: o.id,
      name: o.detail.name,
      visible: o.visible,
      // The chart's own rule (responseOverlayDash over the drawn list), so a chip and its curve share a
      // dash — none at all for a lone stored result drawn solid; a hidden one has no place in that
      // list and is drawn as the first history dash.
      dash: ((o.visible ? responseOverlayDash(drawn, o.id, props.hasData) : SWEEP_OVERLAY_DASH[0]) ?? []).join(' '),
    }))
})

const legendMeta = computed(() => {
  switch (props.activeProjection) {
    case 'Bode':
      return props.levelNote ? `${props.levelNote} · click to pin` : 'Click to pin · drag to zoom'
    case 'Nyquist':
      return `${nyquistRadius.value === 'Linear' ? 'Linear radius' : 'dB radius'} · |G| rings in dB`
    case 'Nichols':
      return `Phase ${nicholsPhase.value === 'Wrapped' ? 'wrapped' : 'unwrapped'} · drag to zoom`
    case 'PoleZero':
      return `${surfaceScale.value === 'Linear' ? 'Linear' : 'Log'} s-plane radius · hover a root`
    default:
      return 'Drag to turn the surface'
  }
})

// Set axis opens on the window on screen: Bode's zoom when there is one, else the Range panel's.
// Read when the popover opens, never cached: currentWindow() reads uPlot's scales, which Vue does
// not track, so a computed kept the first window it saw and a later zoom never reached the boxes.
function setAxisSeed(): ZoomWindow {
  const w = bode.value ? props.currentWindow() : null
  return w ?? { xMin: props.xFromHz, xMax: props.xToHz, yMin: props.level.bottom, yMax: props.level.top }
}
function applySetAxis(w: ZoomWindow) {
  emit('setAxis', w)
  // The new window arrives as props on the next render; the zoom it replaces goes with it.
  void nextTick(() => emit('reset'))
}

const CHANNEL_COLOR = ['#2563eb', '#dc2626']
const PHASE_COLOR = ['#7c3aed', '#a78bfa']
const COHERENCE_COLOR = ['#059669', '#34d399']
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
    <span v-else-if="!props.hasData" class="shrink-0 whitespace-nowrap">No response measured yet.</span>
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

  <!-- TOOLBAR: the margins on the left; the view switch and the chart's actions on the right. -->
  <div class="flex min-h-[44px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-response-readouts>
      <span
        v-for="chip in marginChips"
        :key="chip.key"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 px-2 dark:border-neutral-700"
        :class="chip.bad ? '!border-l-red-600 dark:!border-l-red-400' : '!border-l-emerald-600 dark:!border-l-emerald-400'"
        :title="chip.title"
      >
        <span class="text-[11px] font-semibold" :class="chip.bad ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'">{{ chip.label }}</span>
        <span class="font-mono text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
        <span v-if="chip.at !== null" class="font-mono text-[11px] text-neutral-400">{{ formatHz(chip.at) }}</span>
      </span>
      <!-- Under Bode with a target set, the target's own figures where the margins would be. -->
      <span v-if="targetSet" class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 px-2 text-[12px] font-semibold text-teal-700 dark:border-neutral-700 dark:text-teal-300" :title="RESPONSE_TARGET_HINTS[target.name]" data-response-target-chip>
        vs {{ targetLabel(target) }}
      </span>
      <span
        v-for="chip in targetChips"
        :key="chip.key"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 px-2 dark:border-neutral-700"
        :class="chip.bad ? '!border-l-red-600 dark:!border-l-red-400' : '!border-l-emerald-600 dark:!border-l-emerald-400'"
        :title="chip.title"
      >
        <span class="text-[11px] font-semibold" :class="chip.bad ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'">{{ chip.label }}</span>
        <span class="font-mono text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ chip.value }}</span>
        <span v-if="chip.at !== null" class="font-mono text-[11px] text-neutral-400">{{ formatHz(chip.at) }}</span>
      </span>
      <span v-if="marginChips.length === 0 && !targetSet" class="py-1.5 text-[12px] text-neutral-400 dark:text-neutral-500">
        {{ contour ? 'No margins: nothing measured crosses unity gain or −180°.' : 'Phase and gain margins appear under Nyquist and Nichols.' }}
      </span>
    </div>

    <div class="flex h-[30px] shrink-0 items-center gap-1.5">
      <div class="inline-flex h-[30px] rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700" role="radiogroup" aria-label="Projection" :title="props.projectionHint">
        <button
          v-for="option in PROJECTIONS"
          :key="option.value"
          type="button"
          role="radio"
          class="rounded-md px-2.5 text-[12.5px] font-medium disabled:cursor-not-allowed disabled:opacity-40"
          :class="
            props.activeProjection === option.value
              ? 'bg-[var(--surface-control)] font-semibold text-red-600 shadow-sm dark:text-red-400'
              : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
          "
          :aria-checked="props.activeProjection === option.value"
          :disabled="option.value !== 'Bode' && !props.complexAvailable"
          :title="option.value !== 'Bode' && !props.complexAvailable ? props.projectionHint : option.title"
          @click="projection = option.value"
        >
          {{ option.label }}
        </button>
      </div>

      <button
        type="button"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
        :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
        title="Fits every axis the chart is showing to what is drawn: the frequency window to the measured band, and then whichever value axes the projection has."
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
            title="Type the frequency window, and under Bode the level window. Opens on the window on screen, so zoom first and Apply to keep a zoom."
            @click="toggle"
          >
            <ToolbarIcon name="set-axis" />
            Set axis
          </button>
        </template>
        <template #default="{ close }">
          <ResponseSetAxisPopover
            :seed="setAxisSeed()"
            :level="bode ? { name: props.level.name, unit: props.level.unit } : null"
            @apply="applySetAxis"
            @autofit="autofit"
            @close="close"
          />
        </template>
      </ToolbarPopover>

      <ChartZoomControls
        icons
        :zoomed="props.zoomed"
        :can-go-back="props.canGoBack"
        reset-title="Back to the window this view opens on."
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
            title="Radius, readout, the fitted model, line style and Autofit when measurement done."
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
        <div class="flex flex-col p-1.5" data-response-view-menu>
          <template v-if="props.activeProjection === 'Nyquist'">
            <div :class="MENU_HEAD">Radius</div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200">
              Nyquist radius
              <span :class="SEG" role="radiogroup" aria-label="Nyquist radius">
                <button type="button" role="radio" :aria-checked="nyquistRadius === 'Linear'" :class="segClass(nyquistRadius === 'Linear')" title="The textbook plot: distances mean what they look like." @click="nyquistRadius = 'Linear'">Linear</button>
                <button type="button" role="radio" :aria-checked="nyquistRadius === 'Db'" :class="segClass(nyquistRadius === 'Db')" title="Keeps a wide range on screen, but distance to −1 is no longer metric." @click="nyquistRadius = 'Db'">dB</button>
              </span>
            </div>
          </template>
          <template v-if="props.activeProjection === 'Nichols'">
            <div :class="MENU_HEAD">Phase</div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200">
              Nichols phase
              <span :class="SEG" role="radiogroup" aria-label="Nichols phase">
                <button type="button" role="radio" :aria-checked="nicholsPhase === 'Wrapped'" :class="segClass(nicholsPhase === 'Wrapped')" title="One turn, −360° to 0°." @click="nicholsPhase = 'Wrapped'">Wrapped</button>
                <button type="button" role="radio" :aria-checked="nicholsPhase === 'Unwrapped'" :class="segClass(nicholsPhase === 'Unwrapped')" title="Every turn the phase makes." @click="nicholsPhase = 'Unwrapped'">Unwrapped</button>
              </span>
            </div>
          </template>
          <template v-if="sPlane">
            <div :class="MENU_HEAD">Radius</div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200">
              s-plane radius
              <span :class="SEG" role="radiogroup" aria-label="s-plane radius">
                <button type="button" role="radio" :aria-checked="surfaceScale === 'Linear'" :class="segClass(surfaceScale === 'Linear')" title="The plane as a textbook draws it." @click="surfaceScale = 'Linear'">Linear</button>
                <button type="button" role="radio" :aria-checked="surfaceScale === 'LogModulus'" :class="segClass(surfaceScale === 'LogModulus')" title="|s| on a log scale, the angle kept, so every decade of roots is visible." @click="surfaceScale = 'LogModulus'">Log</button>
              </span>
            </div>
          </template>
          <template v-if="targetSet">
            <div :class="MENU_HEAD">Target</div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200">
              Read against target
              <span :class="SEG" role="radiogroup" aria-label="Target view">
                <button type="button" role="radio" :aria-checked="target.mode === 'Deviation'" :class="segClass(target.mode === 'Deviation')" title="The response minus the target, with the ± tolerance band." @click="setTargetMode('Deviation')">Deviation</button>
                <button type="button" role="radio" :aria-checked="target.mode === 'Overlay'" :class="segClass(target.mode === 'Overlay')" title="The target drawn over the response." @click="setTargetMode('Overlay')">Overlay</button>
              </span>
            </div>
          </template>
          <template v-if="bode || contour">
            <div :class="MENU_HEAD">Readout</div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] text-neutral-700 dark:text-neutral-200">
              Cursor readout
              <span :class="SEG" role="radiogroup" aria-label="Cursor readout">
                <button type="button" role="radio" :aria-checked="readoutMode === 'Floating'" :class="segClass(readoutMode === 'Floating')" title="A card beside the cursor, over the chart: nothing moves." @click="readoutMode = 'Floating'">Floating</button>
                <button type="button" role="radio" :aria-checked="readoutMode === 'Docked'" :class="segClass(readoutMode === 'Docked')" title="A fixed column beside the chart." @click="readoutMode = 'Docked'">Docked</button>
              </span>
            </div>
          </template>
          <template v-if="!bode">
            <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
            <ToggleSwitch v-if="contour" v-model="showFittedModel">Show fitted model</ToggleSwitch>
            <ToggleSwitch v-model="hideOutOfBandRoots">Hide roots out of band</ToggleSwitch>
          </template>
          <div :class="MENU_HEAD">Lines</div>
          <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
          <ToggleSwitch v-if="!sPlane" v-model="showDataPoints">Show data points</ToggleSwitch>
          <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
          <ToggleSwitch v-model="autofitOnDone">Autofit when measurement done</ToggleSwitch>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW: what is drawn, and the switches that draw it. -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-response-legend>
    <!-- The pole–zero map and the surface draw no trace chips, so the heading waits for something to head. -->
    <span v-if="bode || contour || historyChips.length > 0" class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">{{ bode ? 'Show' : 'Traces' }}</span>
    <template v-if="bode">
      <button
        v-for="ch in props.rightIsReference ? [0] : [0, 1]"
        :key="ch"
        type="button"
        class="flex h-[26px] w-[30px] shrink-0 items-center justify-center rounded-md border text-[12px] font-bold"
        :style="
          (ch === 0 ? showLeft : showRight)
            ? { backgroundColor: CHANNEL_COLOR[ch], borderColor: CHANNEL_COLOR[ch], color: '#ffffff' }
            : { color: CHANNEL_COLOR[ch] }
        "
        :class="(ch === 0 ? showLeft : showRight) ? '' : 'border-neutral-200 dark:border-neutral-700'"
        :aria-pressed="ch === 0 ? showLeft : showRight"
        :aria-label="ch === 0 ? 'Show the left input' : 'Show the right input'"
        :title="`Draws the ${ch === 0 ? 'left' : 'right'} input's curve.`"
        @click="ch === 0 ? (showLeft = !showLeft) : (showRight = !showRight)"
      >
        {{ ch === 0 ? 'L' : 'R' }}
      </button>
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <button
        v-if="props.phaseAvailable"
        type="button"
        :class="[CHIP, showPhase ? CHIP_ON : CHIP_OFF]"
        :aria-pressed="showPhase"
        :title="`${showPhase ? 'Hide' : 'Draw'} the phase, on the lower half of the plot.`"
        @click="showPhase = !showPhase"
      >
        <span class="h-[3px] w-4 rounded-full" :style="{ backgroundColor: PHASE_COLOR[isDark ? 1 : 0] }" aria-hidden="true"></span>
        Phase
      </button>
      <button
        v-if="props.allowCoherence"
        type="button"
        :class="[CHIP, showCoherence ? CHIP_ON : CHIP_OFF]"
        :aria-pressed="showCoherence"
        :title="`${showCoherence ? 'Hide' : 'Draw'} the coherence: how much of the output the stimulus explains.`"
        @click="showCoherence = !showCoherence"
      >
        <span class="h-[3px] w-4 rounded-full" :style="{ backgroundColor: COHERENCE_COLOR[isDark ? 1 : 0] }" aria-hidden="true"></span>
        Coherence
      </button>
    </template>
    <button
      v-else-if="contour"
      type="button"
      :class="[CHIP, showFittedModel ? CHIP_ON : CHIP_OFF]"
      :aria-pressed="showFittedModel"
      :title="`${showFittedModel ? 'Hide' : 'Draw'} the Poles & zeros tab's rational model over the measurement, dashed.`"
      @click="showFittedModel = !showFittedModel"
    >
      <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
        <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2" />
      </svg>
      Fitted model
    </button>

    <template v-if="historyChips.length > 0">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <button
        v-for="chip in historyChips"
        :key="chip.id"
        type="button"
        :class="[CHIP, chip.visible ? CHIP_ON : CHIP_OFF, 'max-w-[220px]']"
        :aria-pressed="chip.visible"
        :title="`${chip.name} — a stored result on the chart, drawn in its own dash. ${chip.visible ? 'Hide' : 'Show'} it; History in the drawer adds and removes them.`"
        @click="setOverlayVisible(chip.id, !chip.visible)"
      >
        <svg width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="shrink-0 overflow-visible">
          <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="chip.dash" />
        </svg>
        <span class="truncate">{{ chip.name }}</span>
      </button>
    </template>

    <span class="min-w-0 flex-1 basis-0 truncate pl-2 text-right text-[11.5px] text-slate-400 dark:text-neutral-500" data-legend-meta>
      {{ legendMeta }}
    </span>
  </div>
</template>
