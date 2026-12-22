<script setup lang="ts">
import { useChartDisplay } from '../composables/useChartDisplay'
import type { SegmentedOption } from '../panels/segmented'
import type { HarmonicMarkerUnit } from '../spectrumUnits'
import SegmentedToggle from './SegmentedToggle.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import { useDrawerRequest } from '../composables/useDrawerRequest'

/**
 * The FFT chart toolbar's **View ▾** menu: the display switches that were checkboxes on the old
 * right-hand column (HANDOVER.md §3.1), grouped as the design board draws them — Lines, Overlays,
 * Extra views, then Autofit when measurement done on its own below a rule.
 *
 * <p><b>A shortcut, never a copy</b> (the handover's rule 1): every switch here is bound to the one
 * <code>useChartDisplay</code> store the rail's Display panel also writes, so the two can never
 * disagree. What is <i>not</i> here is on the legend row — the channels and the four trace
 * switches, which say what is drawn and so sit where what is drawn is named.</p>
 */
defineProps<{
  /** The weighting in force, as the chart's annunciator names it, or null for none. */
  weightingLabel?: string | null
}>()

const {
  thickLines,
  showDataPoints,
  autofitOnDone,
  showSpectrogram,
  showOscilloscope,
  showHarmonics,
  showOtherPeaks,
  showRipple,
  showDynamicRange,
  showMeters,
  showGoniometer,
  showWeightingCurve,
  showHarmonicMarkers,
  harmonicMarkerUnit,
} = useChartDisplay()

// The extra views are results-drawer tabs (layout/fftRailItems.ts): switching one on opens it.
const { requestDrawerTab } = useDrawerRequest()
function shown(tab: string) {
  return (on: boolean) => {
    if (on) requestDrawerTab(tab)
  }
}

const HARMONIC_MARKER_UNIT_OPTIONS: SegmentedOption<HarmonicMarkerUnit>[] = [
  { value: 'dBc', label: 'dBc', title: "Each harmonic's level relative to the fundamental -- the figure a distortion number is quoted in." },
  { value: 'dBV', label: 'dBV', title: "Each harmonic's own absolute level, for reading it against the noise floor beside it. Needs a fundamental to be measured." },
]
</script>

<template>
  <div class="flex flex-col p-1.5" data-fft-view-menu>
    <div class="px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Lines</div>
    <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
    <ToggleSwitch v-model="showDataPoints">Show data points</ToggleSwitch>

    <div class="px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Overlays</div>
    <ToggleSwitch
      v-model="showHarmonicMarkers"
      hint="H2…H10"
      title="The vertical lines at H2, H3 … over the spectrum, each labelled with its level in the unit picked below. The harmonics table under the chart reads the same figures either way."
    >
      Harmonic markers
    </ToggleSwitch>
    <div v-if="showHarmonicMarkers" class="px-2.5 pb-1 pl-[48px]">
      <SegmentedToggle v-model="harmonicMarkerUnit" :options="HARMONIC_MARKER_UNIT_OPTIONS" group-label="Harmonic marker unit" />
    </div>
    <ToggleSwitch
      v-model="showWeightingCurve"
      :hint="weightingLabel ?? 'none'"
      title="Draws the weighting in effect as a dashed amber curve — shape only, hung 20 dB below the top of the level range. Nothing is drawn while the weighting is None."
    >
      Weighting curve
    </ToggleSwitch>

    <div class="px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Extra views</div>
    <ToggleSwitch v-model="showSpectrogram" hint="tab" @update:model-value="shown('spectrogram')($event)">Spectrogram</ToggleSwitch>
    <ToggleSwitch v-model="showOscilloscope" hint="tab" @update:model-value="shown('oscilloscope')($event)">Oscilloscope</ToggleSwitch>
    <ToggleSwitch v-model="showHarmonics" hint="tab" @update:model-value="shown('harmonics')($event)">Harmonics</ToggleSwitch>
    <ToggleSwitch v-model="showOtherPeaks" hint="tab" @update:model-value="shown('other-peaks')($event)">Other peaks</ToggleSwitch>
    <ToggleSwitch v-model="showRipple" hint="tab" @update:model-value="shown('ripple')($event)">Ripple (PSRR)</ToggleSwitch>
    <ToggleSwitch v-model="showDynamicRange" hint="tab" @update:model-value="shown('dynamic-range')($event)">Dynamic range (AES17)</ToggleSwitch>
    <ToggleSwitch v-model="showMeters" hint="tab" @update:model-value="shown('meters')($event)">Meters</ToggleSwitch>
    <ToggleSwitch v-model="showGoniometer" hint="tab" @update:model-value="shown('goniometer')($event)">Goniometer</ToggleSwitch>

    <div class="mx-1 my-1.5 h-px bg-neutral-100 dark:bg-neutral-800" aria-hidden="true"></div>
    <ToggleSwitch v-model="autofitOnDone">Autofit when measurement done</ToggleSwitch>
  </div>
</template>

