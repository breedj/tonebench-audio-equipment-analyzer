<script setup lang="ts">
import { computed, nextTick } from 'vue'
import type { PotTrackingBinJson, PotTrackingStatus } from '../api/client'
import type { ZoomWindow } from '../charts/zoomHistory'
import type { PotAxisWindow } from '../potTracking/setAxis'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import { progressFraction, runToneLook, type RunTone } from '../measurements/runStatus'
import { curveOverlayScreen } from '../measurements/overlayScope'
import { visibleCurveOverlays } from '../measurements/responseOverlayColors'
import { SWEEP_OVERLAY_DASH, responseOverlayDash } from '../measurements/sweepOverlayStyles'
import {
  formatPotAttenuationDb,
  formatPotErrorDb,
  potTrackingReadings,
  potVerdictLabel,
  type PotTolerance,
} from '../potTracking/readings'
import ChartZoomControls from './ChartZoomControls.vue'
import ExpandToggle from './ExpandToggle.vue'
import PotSetAxisPopover from './PotSetAxisPopover.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The potentiometer-tracking chart card's three rows above the plot, drawn inside the chart through
 * its `chrome` slot like every ported screen's: the status strip, the toolbar, the legend row.
 *
 * <p><b>The readouts are the ones a person turning a pot looks at</b>: each channel's attenuation
 * and their difference now, in large figures, then the largest error inside the tolerance and the
 * verdict. The last two are potTracking/readings.ts, the Measurements tab's and the report's own
 * arithmetic.</p>
 *
 * <p>Every switch is a model, never held here: they are App.vue's refs, the ones the rail's Display
 * item writes.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    runDetail?: string | null
    runSettings?: string | null
    status: PotTrackingStatus | null
    /** The curve the figures are read off: the live one, else the first stored run drawn. */
    bins: readonly PotTrackingBinJson[]
    binWidthDb: number
    tolerance: Readonly<PotTolerance>
    zoomed: boolean
    canGoBack: boolean
    expandTarget: HTMLElement | null | undefined
    /** The chart's window on screen, for Set axis to open on. */
    currentWindow: () => ZoomWindow | null
    /** The Range item's window, which Set axis opens on when nothing is zoomed. */
    xFromDb: number
    xToDb: number
    yTopDb: number
    yBottomDb: number
    overlays: OverlayEntry[]
  }>(),
  { runTone: 'idle', runLabel: 'Idle', runDetail: null, runSettings: null },
)

const emit = defineEmits<{ autofit: []; back: []; reset: []; setAxis: [window: PotAxisWindow] }>()

const showBand = defineModel<boolean>('showBand', { required: true })
const showTolerance = defineModel<boolean>('showTolerance', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })

const { setOverlayVisible } = useMeasurements()

const runLook = computed(() => runToneLook(props.runTone))
// A run that never ends has no fraction to fill: the bar is a busy track while it runs, full when it is over.
const runFraction = computed(() => progressFraction(props.runTone, 0, 0))

const live = computed(() => props.status?.live ?? null)
const readings = computed(() => potTrackingReadings(props.bins, props.tolerance, props.binWidthDb))
const verdict = computed(() => potVerdictLabel(readings.value.verdict, props.tolerance))

const VERDICT_INK: Record<string, string> = {
  pass: 'text-green-700 dark:text-green-400',
  fail: 'text-red-700 dark:text-red-400',
  incomplete: 'text-amber-700 dark:text-amber-400',
  none: 'text-neutral-400',
}

/** Every stored run, drawn or not -- the eye on each chip is the same as History's. */
const historyChips = computed(() => {
  const drawn = visibleCurveOverlays(props.overlays, 'PotTracking')
  return props.overlays
    .filter((o) => o.potTracking != null && curveOverlayScreen(o.detail.kind) === 'PotTracking')
    .map((o) => ({
      id: o.id,
      name: o.detail.name,
      visible: o.visible,
      dash: ((o.visible ? responseOverlayDash(drawn, o.id, (props.status?.bins.length ?? 0) > 0) : SWEEP_OVERLAY_DASH[0]) ?? []).join(' '),
    }))
})

// Set axis opens on the window on screen: the zoom when there is one, else the Range item's. A
// ZoomWindow is in uPlot's terms, the deeper end being xMin on this reversed axis.
// Read when the popover opens, never cached: currentWindow() reads uPlot's scales, which Vue does
// not track, so a computed kept the first window it saw and a later zoom never reached the boxes.
function setAxisSeed(): ZoomWindow {
  return (
    props.currentWindow() ?? {
      xMin: Math.min(props.xFromDb, props.xToDb),
      xMax: Math.max(props.xFromDb, props.xToDb),
      yMin: props.yBottomDb,
      yMax: props.yTopDb,
    }
  )
}
function applySetAxis(w: PotAxisWindow) {
  emit('setAxis', w)
  // The new window arrives as props on the next render; the zoom it replaces goes with it.
  void nextTick(() => emit('reset'))
}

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
    <span v-else-if="!props.status || props.status.pointCount === 0" class="shrink-0 whitespace-nowrap">Nothing tracked yet.</span>
    <div class="h-[3px] min-w-[40px] flex-1 overflow-hidden rounded-full" style="background-color: var(--surface-progress)" aria-hidden="true">
      <div
        class="h-full rounded-full"
        :class="[runLook.fill, props.runTone === 'busy' ? 'animate-pulse' : '']"
        :style="{ width: props.runTone === 'busy' ? '100%' : `${(runFraction ?? 0) * 100}%` }"
      ></div>
    </div>
    <span v-if="props.runSettings" class="min-w-0 max-w-[50%] shrink truncate font-mono text-[11.5px]" :title="props.runSettings">{{ props.runSettings }}</span>
  </div>

  <!-- TOOLBAR: the live figures and the verdict on the left; the chart's actions on the right. -->
  <div class="flex min-h-[48px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-pot-readouts>
      <span :class="READOUT" title="How far the left channel is below its reference, now.">
        <span class="text-[11px] font-semibold text-blue-600 dark:text-blue-400">Left</span>
        <span class="font-mono text-[16px] font-semibold text-neutral-900 dark:text-neutral-100">{{ formatPotAttenuationDb(live?.leftAttenuationDb) }}</span>
      </span>
      <span :class="READOUT" title="How far the right channel is below its reference, now.">
        <span class="text-[11px] font-semibold text-orange-600 dark:text-orange-400">Right</span>
        <span class="font-mono text-[16px] font-semibold text-neutral-900 dark:text-neutral-100">{{ formatPotAttenuationDb(live?.rightAttenuationDb) }}</span>
      </span>
      <span
        :class="READOUT"
        :title="live && !live.valid ? 'Under the floor margin: this record is not on the curve.' : 'Left minus right, now: positive where the left channel is the louder.'"
      >
        <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">Error</span>
        <span
          class="font-mono text-[16px] font-semibold"
          :class="live && !live.valid ? 'text-neutral-400' : 'text-neutral-900 dark:text-neutral-100'"
        >{{ formatPotErrorDb(live?.errorDb) }}</span>
        <span v-if="live && !live.valid" class="text-[11px] text-neutral-400">floor</span>
      </span>
      <span
        :class="READOUT"
        :title="`The largest mean error of any bin from 0 dB down to ${formatPotAttenuationDb(props.tolerance.downToDb)}, and where.`"
      >
        <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">Max</span>
        <span class="font-mono text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">{{ formatPotErrorDb(readings.maxError?.errorDb) }}</span>
        <span v-if="readings.maxError" class="font-mono text-[11px] text-neutral-400">at {{ formatPotAttenuationDb(readings.maxError.attenuationDb) }}</span>
      </span>
      <span :class="READOUT" :title="verdict.title" data-pot-verdict>
        <span class="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">±{{ props.tolerance.toleranceDb }} dB</span>
        <span class="text-[14px] font-semibold" :class="VERDICT_INK[readings.verdict]">{{ verdict.word }}</span>
      </span>
    </div>

    <div class="flex h-[34px] shrink-0 items-center gap-1.5">
      <button
        type="button"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
        :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
        title="Fits the error axis to the curve, never tighter than twice the tolerance, and the attenuation axis to where the curve stops."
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
            title="Type the tracking-error window and the attenuation window. Opens on the window on screen, so zoom first and Apply to keep a zoom."
            @click="toggle"
          >
            <ToolbarIcon name="set-axis" />
            Set axis
          </button>
        </template>
        <template #default="{ close }">
          <PotSetAxisPopover :seed="setAxisSeed()" @apply="applySetAxis" @autofit="emit('autofit')" @close="close" />
        </template>
      </ToolbarPopover>

      <ChartZoomControls
        icons
        :zoomed="props.zoomed"
        :can-go-back="props.canGoBack"
        reset-title="Back to the window the Range item sets."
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
            title="The spread band, the tolerance lines and the line weight."
            @click="toggle"
          >
            View
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </template>
        <div class="flex flex-col p-1.5" data-pot-view-menu>
          <ToggleSwitch v-model="showBand">Spread band</ToggleSwitch>
          <ToggleSwitch v-model="showTolerance">Tolerance lines</ToggleSwitch>
          <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-pot-legend>
    <span
      v-if="(props.status?.bins.length ?? 0) > 0"
      :class="[CHIP, CHIP_ON]"
      title="This run: each bin's mean error, with the spread of its records round it."
    >
      <span class="h-[3px] w-4 rounded-full bg-orange-600 dark:bg-orange-400" aria-hidden="true"></span>
      This run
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
      Turn the pot slowly, down and back · drag to zoom
    </span>
  </div>
</template>
