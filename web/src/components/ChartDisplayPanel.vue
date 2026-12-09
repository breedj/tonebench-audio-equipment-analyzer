<script setup lang="ts">
import { computed, watch } from 'vue'
import type { DeviceRanges } from '../api/client'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useSpectrumConfig } from '../composables/useSpectrumConfig'
import {
  FREQ_FROM_PRESETS,
  FREQ_TO_PRESETS,
  freqRangeAfterFromChange,
  freqRangeAfterToChange,
} from '../freqRangePresets'
import { SPECTRUM_UNIT_OPTIONS } from '../spectrumUnits'
import type { SegmentedOption } from '../panels/segmented'
import type { HarmonicMarkerUnit } from '../spectrumUnits'
import {
  OSCILLOSCOPE_ANNOTATION_VIEW,
  SPECTROGRAM_ANNOTATION_VIEW,
  SPECTRUM_ANNOTATION_VIEW,
} from '../charts/annotationViews'
import { DEFAULT_ANNOTATION_STYLES, type AnnotationStyle } from '../measurements/chartAnnotations'
import AnnotationsDrawerPanel, { type AnnotationTableView } from './AnnotationsDrawerPanel.vue'
import CollapsibleSection from './CollapsibleSection.vue'
import SegmentedToggle from './SegmentedToggle.vue'

/**
 * The bench's rate ladders, for the one preset that depends on them. Handed down from the app's own
 * range read rather than fetched here: a panel that polls is the fault ConfigDialog's draft-string
 * bug was, and `useDevice` is not a singleton -- calling it would start a second poll.
 */
const props = defineProps<{
  ranges?: DeviceRanges | null
  /**
   * Which of the panel's sections this instance draws. The FFT screen moved to the icon-rail frame
   * on 2026-12-08, where each of these is its own rail item — Level, Freq., Display and Annotations —
   * so one component is rendered four times, once per item, each drawing one section. They all read
   * and write the one useChartDisplay store, so four instances are four views of one state, not four
   * copies of it. The Autofit button that used to head this rail is on the chart's own header now.
   */
  section: 'level' | 'freq' | 'display' | 'annotations'
}>()

const {
  yTop,
  yBottom,
  xFrom,
  xTo,
  thickLines,
  showDataPoints,
  visibleL,
  visibleR,
  showMinMax,
  showMean,
  showPeakHold,
  showFftTrace,
  autofitOnDone,
  showSpectrogram,
  showOscilloscope,
  showHarmonics,
  showOtherPeaks,
  spectrumUnit,
  dutGainDb,
  showWeightingCurve,
  showHarmonicMarkers,
  harmonicMarkerUnit,
  requestAutofitY,
  requestResetPeakHold,
} = useChartDisplay()

/**
 * Which style the Add button arms the chart for. A local ref rather than a stored setting: it is a
 * choice about the next click, not about the measurement, and it is the one control here that
 * nothing is read back from.
 */
/** This chart's click snaps, which no other chart's does -- see SpectrumChart's readAnnotationAt. */
const POINT_HINT = 'Click the chart to place it \u2014 the click snaps to the nearest peak.'

/**
 * The spectrogram offers the rule and nothing else.
 *
 * <p>Its y axis is an <b>age</b> in a rolling buffer: a point stored at -4 s names a different
 * moment one second later, and the window moves on every tick as the history fills. A dashed
 * rule at a frequency is the one honest thing to mark there, which is also why that style
 * stayed in the model after this chart's own picker stopped offering it.</p>
 */
const SPECTROGRAM_STYLES: readonly AnnotationStyle[] = ['frequency']

/** The charts the Annotations tab lists, in the order they are stacked on screen. */
const annotationViews = computed<AnnotationTableView[]>(() => [
  { view: SPECTRUM_ANNOTATION_VIEW, label: 'Spectrum', styles: DEFAULT_ANNOTATION_STYLES, pointHint: POINT_HINT },
  ...(showSpectrogram.value
    ? [{ view: SPECTROGRAM_ANNOTATION_VIEW, label: 'Spectrogram', styles: SPECTROGRAM_STYLES, pointHint: 'Click the spectrogram to rule a line at that frequency.' }]
    : []),
  ...(showOscilloscope.value
    ? [{ view: OSCILLOSCOPE_ANNOTATION_VIEW, label: 'Oscilloscope', styles: DEFAULT_ANNOTATION_STYLES, pointHint: 'Click the oscilloscope to place it.' }]
    : []),
])

// FFT settings' L/R checkboxes (SpectrumConfigPanel.vue) are the source of truth for whether a
// channel is processed at all — a channel turned off there has no data to show, so its own
// show/hide checkbox here is forced to match and locked rather than left toggleable.
const { config: spectrumConfig } = useSpectrumConfig()
const processLeft = computed(() => spectrumConfig.value?.processLeft ?? true)
const processRight = computed(() => spectrumConfig.value?.processRight ?? false)

watch(processLeft, (enabled) => { visibleL.value = enabled }, { immediate: true })
watch(processRight, (enabled) => { visibleR.value = enabled }, { immediate: true })

/**
 * Nyquist's own bucket for the 384 kHz rate (the top of Autofit's ladder — see autofitFreqToFor in
 * SpectrumChart.vue), offered only on a bench that can reach it: the list otherwise ends at
 * 100 kHz, which is the whole of a 192 kHz capture and all any other rate can show.
 *
 * It has to be a *preset* rather than something Autofit leaves behind. withCurrentValue below folds
 * whatever is selected into the list, so pressing Autofit at 384 kHz did put 200000 in the dropdown
 * — and picking any other entry dropped it again, with no way back to the band short of another
 * Autofit. A window wider than Nyquist just shows empty spectrum above it, which 100 kHz already
 * does at 48 and 96 kHz.
 *
 * <p><b>Keyed on the rates the bench reports, not on the experimental checkbox.</b> It was that
 * checkbox until a split's halves started offering the rate unasked — see
 * <c>AnalyzerDeviceFactory.BuildHalf</c> — which left the rate reachable on exactly the bench it
 * exists for and no window in which to see it. The reported ladder is a property of the bench
 * rather than of the staged rate, so the original reasoning survives: the entry does not appear and
 * vanish as the rate is changed.</p>
 */
const EXPERIMENTAL_384K_FREQ_TO_HZ = 200000
const canReach384k = computed(() => (props.ranges?.sampleRatesHz ?? []).includes(384000))

// Dropdowns, like Stimulus — but Autofit can land on a value outside the preset list (e.g. 25000,
// from the sample-rate-derived target), so the current value is folded into its own list rather
// than dropped, the same way a value loaded from a saved measurement wouldn't be silently lost.
function withCurrentValue(presets: number[], current: number): number[] {
  return presets.includes(current) ? presets : [...presets, current].sort((a, b) => a - b)
}
const fromOptions = computed(() => withCurrentValue([...FREQ_FROM_PRESETS], xFrom.value))
const toOptions = computed(() =>
  withCurrentValue(
    canReach384k.value ? [...FREQ_TO_PRESETS, EXPERIMENTAL_384K_FREQ_TO_HZ] : [...FREQ_TO_PRESETS],
    xTo.value,
  ),
)

/**
 * The two selects are bound to the pick rather than to `xFrom`/`xTo` directly, because the lists
 * overlap across the whole band (freqRangePresets.ts) and so a pick can reverse the window. The
 * other end is moved to the next entry past it instead -- which is why these are `@change`
 * handlers on a `:value` and not a `v-model`: v-model writes the reversed value first, and the
 * chart redraws on it before the rule can answer.
 */
function onFromPicked(event: Event) {
  const picked = Number((event.target as HTMLSelectElement).value)
  const next = freqRangeAfterFromChange(picked, { fromHz: xFrom.value, toHz: xTo.value }, toOptions.value)
  xFrom.value = next.fromHz
  xTo.value = next.toHz
}

function onToPicked(event: Event) {
  const picked = Number((event.target as HTMLSelectElement).value)
  const next = freqRangeAfterToChange(picked, { fromHz: xFrom.value, toHz: xTo.value }, fromOptions.value)
  xFrom.value = next.fromHz
  xTo.value = next.toHz
}

// A unit switch moves every level on the chart by the same constant (about -6 dB for a 4 Hz ENBW,
// -20 dB more for a DUT of 20 dB gain), so the window that fitted the old unit is wrong for the
// new one. Refit rather than keep it; the user can still type a range afterwards.
function onUnitChange() {
  requestAutofitY()
}

// The DUT gain is only ever *read* by the input-referred unit and by the "Noise in nV/√Hz" tile, and
// both of those divide by a gain of 0 dB, i.e. by nothing. So the field is shown when it is selected
// (the unit) or when it is doing something (a non-zero value) and hidden otherwise — hidden always
// means 0 dB, so nothing on screen is ever changed by a value the user cannot see. Note the
// consequence: with the chart in dBV and the gain at 0, the way to reach the field is to pick the
// input-referred unit; it then stays visible after switching back, because it still divides the tile.
// The Units tooltip says so.
/**
 * What the harmonic markers are labelled with. A segmented toggle rather than a dropdown because
 * there are only two answers and both are two characters wide; shown only while the markers are,
 * since it describes nothing otherwise.
 */
const HARMONIC_MARKER_UNIT_OPTIONS: SegmentedOption<HarmonicMarkerUnit>[] = [
  { value: 'dBc', label: 'dBc', title: "Each harmonic's level relative to the fundamental -- the figure a distortion number is quoted in." },
  { value: 'dBV', label: 'dBV', title: "Each harmonic's own absolute level, for reading it against the noise floor beside it. Needs a fundamental to be measured." },
]

const showDutGain = computed(() => spectrumUnit.value === 'dBVPerRootHzInput' || dutGainDb.value !== 0)
</script>

<template>
  <!-- `contents`: the annotations instance draws up to three sections, which are laid out directly
       by the rail item host they sit in. -->
  <div class="contents">
    <CollapsibleSection v-if="section === 'level'" title="Level range" size="xs">
      <label class="tb-field" title="dBV per bin, or a noise density in dBV/√Hz (the bin's power spread over the window's noise bandwidth), optionally referred to the DUT's input by its gain. Picking the input-referred unit reveals the DUT gain field below, which also divides the Noise in nV/√Hz tile. See the manual's FFT analysis page.">
        Units
        <select
          v-model="spectrumUnit"
          class="rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700"
          @change="onUnitChange"
        >
          <option v-for="u in SPECTRUM_UNIT_OPTIONS" :key="u.value" :value="u.value">{{ u.label }}</option>
        </select>
      </label>
      <label
        v-if="showDutGain"
        class="tb-field"
        title="The DUT's gain from its input to the analyzer's input, in dB. The input-referred unit and the Noise in nV/√Hz tile divide the measured noise density by it, so a preamp's output floor reads as the noise at its input. 0 for a loopback. Saved with the measurement."
      >
        DUT gain (dB)
        <input
          v-model.number="dutGainDb"
          type="number"
          step="0.1"
          class="rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700"
        />
      </label>
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field">
          Top
          <input
            v-model.number="yTop"
            type="number"
            step="10"
            class="rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700"
          />
        </label>
        <label class="tb-field">
          Bottom
          <input
            v-model.number="yBottom"
            type="number"
            step="10"
            class="rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700"
          />
        </label>
      </div>
    </CollapsibleSection>

    <CollapsibleSection v-if="section === 'freq'" title="Frequency range" size="xs">
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field">
          From
          <select
            :value="xFrom"
            class="rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700"
            @change="onFromPicked"
          >
            <option v-for="f in fromOptions" :key="f" :value="f">{{ f }}</option>
          </select>
        </label>
        <label class="tb-field">
          To
          <select
            :value="xTo"
            class="rounded border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700"
            @change="onToPicked"
          >
            <option v-for="f in toOptions" :key="f" :value="f">{{ f }}</option>
          </select>
        </label>
      </div>
    </CollapsibleSection>

    <!-- text-xs throughout, the same size SweepDisplayPanel uses, so the two screens' display
         rails read alike; the Channels row is that panel's too (caption, then Left/Right side by side). -->
    <CollapsibleSection v-if="section === 'display'" title="Display">
      <section class="flex flex-col gap-2">
        <label class="tb-check-row">
          <input v-model="thickLines" type="checkbox" class="tb-check" />
          Thick lines
        </label>
        <label class="tb-check-row">
          <input v-model="showDataPoints" type="checkbox" class="tb-check" />
          Show data points
        </label>
        <label class="tb-check-row">
          <input v-model="autofitOnDone" type="checkbox" class="tb-check" />
          Autofit when measurement done
        </label>
      </section>

      <div class="flex flex-col gap-2">
        <span class="tb-group">Channels</span>
        <div class="flex gap-3">
          <label class="tb-check-row" :class="{ 'opacity-40': !processLeft }">
            <input v-model="visibleL" type="checkbox" :disabled="!processLeft" />
            Left
          </label>
          <label class="tb-check-row" :class="{ 'opacity-40': !processRight }">
            <input v-model="visibleR" type="checkbox" :disabled="!processRight" />
            Right
          </label>
        </div>
      </div>

      <section class="flex flex-col gap-2">
        <label
          class="tb-check-row"
          title="The live capture: the spectrum line and the min/max band under it, which is the same data. Unchecking it clears Min/max too and leaves the peak-hold trace on its own — a still picture of the worst case so far, with nothing redrawn over the top of it. Ticking it back on restores the band."
        >
          <input v-model="showFftTrace" type="checkbox" class="tb-check" />
          FFT data
        </label>
        <label class="tb-check-row">
          <input v-model="showMinMax" type="checkbox" class="tb-check" />
          Min/max
        </label>
        <label
          class="tb-check-row"
          title="Draws each column's mean as a second line. The solid trace is a column's loudest bin, which on a noise floor reads 2 to 4 dB above the level Noise dBV/√Hz reports — more to the right, where one column covers hundreds of bins. The mean reads where that figure says, which is the curve to publish. The max line dims while this is on but stays: a mean erases a single-bin spur, which is what the max is for. On a tone the mean reads far below the peak, which is correct — a tone is a few bins out of a column's hundreds."
        >
          <input v-model="showMean" type="checkbox" class="tb-check" />
          Mean
        </label>
        <label class="tb-check-row">
          <input v-model="showPeakHold" type="checkbox" class="tb-check" />
          Peak-hold
        </label>
        <button
          v-if="showPeakHold"
          type="button"
          class="btn-panel-accent"
          title="Clears the peak-hold trace and starts capturing fresh maximums."
          @click="requestResetPeakHold"
        >
          Reset peak-hold
        </button>
        <label
          class="tb-check-row"
          title="The vertical lines at H2, H3 … over the spectrum, each labelled with its level in whichever unit is picked below. The harmonics table below the chart reads the same figures either way."
        >
          <input v-model="showHarmonicMarkers" type="checkbox" class="tb-check" />
          Harmonic markers
        </label>
        <SegmentedToggle
          v-if="showHarmonicMarkers"
          v-model="harmonicMarkerUnit"
          :options="HARMONIC_MARKER_UNIT_OPTIONS"
          group-label="Harmonic marker unit"
        />
        <label
          class="tb-check-row"
          title="Draws the weighting in effect as a dashed amber curve — shape only, hung 20 dB below the top of the level range. Nothing is drawn while the weighting is None."
        >
          <input v-model="showWeightingCurve" type="checkbox" class="tb-check" />
          Weighting curve
        </label>
      </section>

      <!-- Which of the secondary panels the FFT screen draws at all. Unlike the toggles above,
           these are not about the spectrum chart's own content: they show and hide whole panels
           under it, so a measurement that only needs the spectrum doesn't have to scroll past the
           three that come with it. Oscilloscope and Harmonics are on by default, Spectrogram and Other
           peaks off -- see useChartDisplay.ts. Spectrogram and Oscilloscope are hidden rather than
           unmounted (App.vue), so what they showed comes back. -->
      <section class="flex flex-col gap-1.5 border-t border-neutral-200 pt-2 text-xs dark:border-neutral-800">
        <label class="tb-check-row">
          <input v-model="showSpectrogram" type="checkbox" class="tb-check" />
          Spectrogram
        </label>
        <label class="tb-check-row">
          <input v-model="showOscilloscope" type="checkbox" class="tb-check" />
          Oscilloscope
        </label>
        <label class="tb-check-row">
          <input v-model="showHarmonics" type="checkbox" class="tb-check" />
          Harmonics
        </label>
        <label class="tb-check-row">
          <input v-model="showOtherPeaks" type="checkbox" class="tb-check" />
          Other peaks
        </label>
      </section>
    </CollapsibleSection>

    <!-- Under Display and above History, which is where the other six screens' rails already put
         their notes, so one rule holds everywhere: display sections, then the notes, then History
         (Joost, 2026-10-18). It also puts these three after the checkboxes that summon two of them,
         which live in Display -- a panel appearing above the box that turns its chart on reads
         backwards. -->
    <template v-if="section === 'annotations'">
      <!-- One table for all three charts, the handover's "FFT · Annotations open" (Joost,
           2026-12-09). A chart's rows are listed only while that chart is on screen; the table
           counts the rest in a line rather than letting them be edited blind. -->
      <AnnotationsDrawerPanel :views="annotationViews" />
    </template>
  </div>
</template>
