<script setup lang="ts">
import type { InputNoiseCurves } from '../api/client'
import type { InputNoiseTrace, InputNoiseUnit } from '../inputNoise/display'
import { densityWindow, inputNoiseChartSeries } from '../inputNoise/series'
import CollapsibleSection from './CollapsibleSection.vue'
import FrequencyRangeBoxes from './FrequencyRangeBoxes.vue'
import SegmentedToggle from './SegmentedToggle.vue'

/**
 * The input-noise screen's View items, one instance per item through `section`: <b>Range</b> (the
 * frequency window and the density axis, fitted or held) and <b>Display</b> (which density, its
 * unit, the gain and floor curves, which inputs).
 *
 * <p>The density window is held in <b>dBV/√Hz whatever the unit</b>, so switching to nV/√Hz keeps
 * the window rather than reading −160 as a voltage. Number boxes are `:value` + `@change` with the
 * bound applied on commit -- see PotTrackingDisplayPanel.</p>
 */
const props = defineProps<{
  section: 'range' | 'display'
  /** The curves on screen, live or stored, for Autofit. */
  curves: InputNoiseCurves | null
}>()

const trace = defineModel<InputNoiseTrace>('trace', { required: true })
const unit = defineModel<InputNoiseUnit>('unit', { required: true })
const showGain = defineModel<boolean>('showGain', { required: true })
const showFloor = defineModel<boolean>('showFloor', { required: true })
const showLeft = defineModel<boolean>('showLeft', { required: true })
const showRight = defineModel<boolean>('showRight', { required: true })
const freqFromHz = defineModel<number>('freqFromHz', { required: true })
const freqToHz = defineModel<number>('freqToHz', { required: true })
const yAuto = defineModel<boolean>('yAuto', { required: true })
const yTop = defineModel<number>('yTop', { required: true })
const yBottom = defineModel<number>('yBottom', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })

/** The typed figure if it is a number on the right side of `other`, the old one otherwise. */
function commitEdge(event: Event, current: number, other: number, above: boolean): number {
  const el = event.target as HTMLInputElement
  const typed = Number(el.value)
  const ok = Number.isFinite(typed) && el.value.trim() !== '' && (above ? typed > other : typed < other)
  const next = ok ? typed : current
  el.value = String(next)
  return next
}

/** Fits the density axis to the curves now and holds the fitted window in Top and Bottom (dBV/√Hz). */
function autofitAll() {
  if (!props.curves) return
  const display = {
    trace: trace.value,
    unit: 'dbv' as InputNoiseUnit,
    showGain: false,
    showFloor: showFloor.value,
    showLeft: showLeft.value,
    showRight: showRight.value,
    freqFromHz: freqFromHz.value,
    freqToHz: freqToHz.value,
    yAuto: true,
    yTop: yTop.value,
    yBottom: yBottom.value,
    thickLines: thickLines.value,
  }
  const w = densityWindow(inputNoiseChartSeries([{ run: 'live', curves: props.curves }], display).columns, display)
  yTop.value = w.max
  yBottom.value = w.min
  yAuto.value = true
}

const TRACES = [
  { value: 'input' as InputNoiseTrace, label: 'Input-referred', title: 'The noise referred to the DUT’s input: the output’s divided by the gain.' },
  { value: 'output' as InputNoiseTrace, label: 'Output', title: 'The noise at the DUT’s output, as measured.' },
]
const UNITS = [
  { value: 'nv' as InputNoiseUnit, label: 'nV/√Hz', title: 'Linear volts on a log axis — the datasheet’s unit.' },
  { value: 'dbv' as InputNoiseUnit, label: 'dBV/√Hz', title: 'Decibels re 1 V on a linear axis.' },
]

defineExpose({ autofitAll })
</script>

<template>
  <template v-if="props.section === 'range'">
    <CollapsibleSection title="Frequency range" icon="rangeX" tone="cyan" size="xs">
      <FrequencyRangeBoxes v-model:from="freqFromHz" v-model:to="freqToHz" from-label="From" to-label="To" />
    </CollapsibleSection>
    <CollapsibleSection title="Density range (dBV/√Hz)" icon="rangeY" tone="violet" size="xs">
      <label class="tb-check-row" title="Fit the density axis to the curves. Off, the axis holds Top and Bottom.">
        <input v-model="yAuto" type="checkbox" class="tb-check" /> Fit always
      </label>
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field" title="In dBV/√Hz whatever the unit on the chart: −160 is 10 nV/√Hz, −180 is 1 nV/√Hz.">
          Top
          <input :value="yTop" type="number" step="any" :disabled="yAuto" class="tb-input" @change="yTop = commitEdge($event, yTop, yBottom, true)" />
        </label>
        <label class="tb-field">
          Bottom
          <input :value="yBottom" type="number" step="any" :disabled="yAuto" class="tb-input" @change="yBottom = commitEdge($event, yBottom, yTop, false)" />
        </label>
      </div>
    </CollapsibleSection>
  </template>

  <CollapsibleSection v-if="props.section === 'display'" title="Display">
    <div class="tb-field">
      Density
      <SegmentedToggle v-model="trace" group-label="Density" :options="TRACES" />
    </div>
    <div class="tb-field">
      Unit
      <SegmentedToggle v-model="unit" group-label="Unit" :options="UNITS" />
    </div>
    <div class="flex flex-wrap gap-x-4 gap-y-1">
      <label class="tb-check-row"><input v-model="showLeft" type="checkbox" class="tb-check" /> Left input</label>
      <label class="tb-check-row"><input v-model="showRight" type="checkbox" class="tb-check" /> Right input</label>
    </div>
    <label class="tb-check-row" title="The gain the density was divided by, dashed, on the right axis.">
      <input v-model="showGain" type="checkbox" class="tb-check" /> Gain
    </label>
    <label class="tb-check-row" title="The analyzer's own floor at the range the noise was read at, dotted -- where the run captured it.">
      <input v-model="showFloor" type="checkbox" class="tb-check" /> Analyzer floor
    </label>
    <label class="tb-check-row"><input v-model="thickLines" type="checkbox" class="tb-check" /> Thick lines</label>
  </CollapsibleSection>
</template>
