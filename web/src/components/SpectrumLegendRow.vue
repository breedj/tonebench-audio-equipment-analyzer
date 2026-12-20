<script setup lang="ts">
import { computed } from 'vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useMeasurements } from '../composables/useMeasurements'
import { useSpectrumConfig } from '../composables/useSpectrumConfig'
import { CHANNEL_INK } from '../filters/chain'
import { FFT_LIVE_COLOR, fftOverlayStyle, fftOverlays } from '../measurements/spectrumOverlayColors'
import ToolbarIcon from './ToolbarIcon.vue'
import LineStylePicker from './LineStylePicker.vue'
import { useLineStyles } from '../composables/useLineStyles'
import { useAppTheme } from '../composables/useAppTheme'
import { LINE_ROLES, resolveLineStyle, resolvedDashName, resultLineKey, type LineStyleOverride } from '../charts/lineStyles'

/**
 * The FFT chart's legend row (HANDOVER.md §2.6): SHOW, the two channel toggles, a pill per trace
 * the chart can draw, a pill per stored result on it, and the axis in grey at the right end — or
 * the cursor's reading while the pointer is over the plot.
 *
 * <p><b>Every pill is a switch on the one display store</b> that the rail's Display panel also
 * writes (rule 1 of the handover: one home, any number of shortcuts), and the pills are the
 * <i>legend</i> as well: each carries the swatch the chart draws that trace with, so what is drawn
 * and what turns it off are the same thing on screen.</p>
 *
 * <p>The cursor reading lives here rather than in the toolbar because this row has a fixed height
 * and its right end is empty space: a reading that appears and disappears as the pointer crosses
 * the plot then moves nothing — the jump the old header's fixed slots existed to prevent. It is a
 * zero-basis flex item for the same reason the old strip's reading was: line breaking never counts
 * it, so a longer reading can truncate but can never wrap a pill onto a second row.</p>
 *
 * <p>A channel the FFT settings do not process has no data, so its toggle is disabled rather than
 * merely off — ChartDisplayPanel forces the show flag to match, and this reads the same lock.</p>
 */
defineProps<{
  /** "dBV · 10 Hz – 50 kHz": the axis, in grey at the far right. */
  meta: string
  /** The cursor's reading, shown in the meta's place while there is one. */
  cursor?: string | null
}>()

const { visibleL, visibleR, showFftTrace, showMinMax, showMean, showPeakHold, requestResetPeakHold } = useChartDisplay()
const { config: spectrumConfig } = useSpectrumConfig()
const processLeft = computed(() => spectrumConfig.value?.processLeft ?? true)
const processRight = computed(() => spectrumConfig.value?.processRight ?? false)

const { overlays, setOverlayVisible } = useMeasurements()
const historyChips = computed(() => fftOverlays(overlays.value))

/**
 * Each pill's swatch is the line itself, resolved the way SpectrumChart resolves it, and a button
 * that restyles that line on this measurement (LineStylePicker). The pill's name is still the
 * switch that shows or hides it.
 */
const { settings, overrides, setOverride } = useLineStyles()
const { isDark } = useAppTheme()
function styleOf(role: string) {
  return resolveLineStyle(role, isDark.value, settings.value, overrides.value)
}
function dashOf(role: string) {
  return resolvedDashName(role, settings.value, overrides.value)
}
function labelOf(role: string) {
  return LINE_ROLES[role]?.label ?? role
}
function change(key: string, override: LineStyleOverride) {
  setOverride(key, { ...overrides.value[key], ...override })
}

/** A stored result is one colour on both channels, its dash being the channel's — so one picker writes both. */
function resultStyle(id: number) {
  return fftOverlayStyle(overlays.value, id, 0, isDark.value, settings.value, overrides.value)
}
function resultOverridden(id: number): boolean {
  return [resultLineKey(id, 'left'), resultLineKey(id, 'right')].some((k) => overrides.value[k]?.color != null)
}
function changeResult(id: number, override: LineStyleOverride) {
  for (const key of [resultLineKey(id, 'left'), resultLineKey(id, 'right')]) change(key, { color: override.color })
}
function resetResult(id: number) {
  for (const key of [resultLineKey(id, 'left'), resultLineKey(id, 'right')]) {
    setOverride(key, overrides.value[key] ? { ...overrides.value[key], color: null } : null)
  }
}
// The min/max band keeps its own fixed blue/orange pair (see SpectrumChart's CHANNEL_BAND_COLORS), so
// its swatch is the built-in blue and not the line's colour.
const LIVE_ROLES = ['fft.live.left', 'fft.live.right'] as const
const MEAN_ROLES = ['fft.mean.left', 'fft.mean.right'] as const

const CHIP =
  'inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors'
const CHIP_ON = 'border-blue-200 bg-blue-50/60 text-neutral-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-neutral-100'
const CHIP_OFF = 'border-neutral-200 text-neutral-400 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-500 dark:hover:bg-neutral-800'
</script>

<template>
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-spectrum-legend>
    <span class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Show</span>

    <button
      v-for="ch in [0, 1]"
      :key="ch"
      type="button"
      class="flex h-[26px] w-[30px] shrink-0 items-center justify-center rounded-md border text-[12px] font-bold disabled:cursor-not-allowed disabled:opacity-35"
      :style="
        (ch === 0 ? visibleL : visibleR)
          ? { backgroundColor: ch === 0 ? CHANNEL_INK.left : CHANNEL_INK.right, borderColor: ch === 0 ? CHANNEL_INK.left : CHANNEL_INK.right, color: '#ffffff' }
          : { color: ch === 0 ? CHANNEL_INK.left : CHANNEL_INK.right }
      "
      :class="(ch === 0 ? visibleL : visibleR) ? '' : 'border-neutral-200 dark:border-neutral-700'"
      :disabled="ch === 0 ? !processLeft : !processRight"
      :aria-pressed="ch === 0 ? visibleL : visibleR"
      :aria-label="ch === 0 ? 'Show the left channel' : 'Show the right channel'"
      :title="
        (ch === 0 ? processLeft : processRight)
          ? `Draws the ${ch === 0 ? 'left' : 'right'} channel. The right is drawn dashed.`
          : `The ${ch === 0 ? 'left' : 'right'} channel is not processed — tick it in the FFT panel first.`
      "
      @click="ch === 0 ? (visibleL = !visibleL) : (visibleR = !visibleR)"
    >
      {{ ch === 0 ? 'L' : 'R' }}
    </button>

    <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>

    <span :class="[CHIP, showFftTrace ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
      <LineStylePicker
        v-for="role in LIVE_ROLES"
        :key="role"
        :label="labelOf(role)"
        :color="styleOf(role).color"
        :dash="styleOf(role).dash"
        :dash-name="dashOf(role)"
        :overridden="overrides[role] !== undefined"
        @change="change(role, $event)"
        @reset="setOverride(role, null)"
      />
      <button
        type="button"
        class="ml-1 h-full"
        :aria-pressed="showFftTrace"
        title="The live capture: the spectrum line and the min/max band under it, which is the same data. Turning it off leaves the peak-hold trace on its own — a still picture of the worst case so far."
        @click="showFftTrace = !showFftTrace"
      >
        FFT data
      </button>
    </span>
    <button
      type="button"
      :class="[CHIP, showMinMax ? CHIP_ON : CHIP_OFF]"
      :aria-pressed="showMinMax"
      title="The band between each display column's lowest and highest bin."
      @click="showMinMax = !showMinMax"
    >
      <span class="h-2 w-4 rounded-sm opacity-30" :style="{ backgroundColor: FFT_LIVE_COLOR }" aria-hidden="true"></span>
      Min/max
    </button>
    <span :class="[CHIP, showMean ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
      <LineStylePicker
        v-for="role in MEAN_ROLES"
        :key="role"
        :label="labelOf(role)"
        :color="styleOf(role).color"
        :dash="styleOf(role).dash"
        :dash-name="dashOf(role)"
        :overridden="overrides[role] !== undefined"
        @change="change(role, $event)"
        @reset="setOverride(role, null)"
      />
      <button
        type="button"
        class="ml-1 h-full"
        :aria-pressed="showMean"
        title="Each column's mean as a second line, which reads where Noise dBV/√Hz says on a noise floor. The max line dims while this is on but stays: a mean erases a single-bin spur."
        @click="showMean = !showMean"
      >
        Mean
      </button>
    </span>
    <span class="inline-flex shrink-0 items-center">
      <span :class="[CHIP, showPeakHold ? CHIP_ON : CHIP_OFF, showPeakHold ? 'rounded-r-none border-r-0 pr-2' : '', 'gap-0 pl-1']">
        <LineStylePicker
          :label="labelOf('fft.peakHold')"
          :color="styleOf('fft.peakHold').color"
          :dash="styleOf('fft.peakHold').dash"
          :dash-name="dashOf('fft.peakHold')"
          :overridden="overrides['fft.peakHold'] !== undefined"
          @change="change('fft.peakHold', $event)"
          @reset="setOverride('fft.peakHold', null)"
        />
        <button
          type="button"
          class="ml-1 h-full"
          :aria-pressed="showPeakHold"
          title="The highest level each column has reached since peak-hold was last reset, dotted."
          @click="showPeakHold = !showPeakHold"
        >
          Peak-hold
        </button>
      </span>
      <button
        v-if="showPeakHold"
        type="button"
        :class="[CHIP, CHIP_ON, 'rounded-l-none px-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100']"
        title="Reset peak-hold: clears the trace and starts capturing fresh maximums."
        aria-label="Reset peak-hold"
        @click="requestResetPeakHold"
      >
        <ToolbarIcon name="reset" />
      </button>
    </span>

    <template v-if="historyChips.length > 0">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <span
        v-for="overlay in historyChips"
        :key="overlay.id"
        :class="[CHIP, overlay.visible ? CHIP_ON : CHIP_OFF, 'max-w-[240px] gap-0 pl-1']"
      >
        <LineStylePicker
          :label="overlay.detail.name"
          :color="resultStyle(overlay.id).color"
          :dash="undefined"
          dash-name="solid"
          colour-only
          :overridden="resultOverridden(overlay.id)"
          @change="changeResult(overlay.id, $event)"
          @reset="resetResult(overlay.id)"
        />
        <button
          type="button"
          class="ml-1 h-full min-w-0 truncate"
          :aria-pressed="overlay.visible"
          :title="`${overlay.detail.name} — a stored result on the chart. ${overlay.visible ? 'Hide' : 'Show'} it; History in the rail adds and removes them.`"
          @click="setOverlayVisible(overlay.id, !overlay.visible)"
        >
          {{ overlay.detail.name }}
        </button>
      </span>
    </template>

    <span
      class="min-w-0 flex-1 basis-0 truncate pl-2 text-right text-[11.5px]"
      :class="cursor ? 'font-mono text-neutral-700 dark:text-neutral-300' : 'text-slate-400 dark:text-neutral-500'"
      data-legend-meta
    >
      {{ cursor ?? meta }}
    </span>
  </div>
</template>
