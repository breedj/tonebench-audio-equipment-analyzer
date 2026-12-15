<script setup lang="ts">
import type { WowFlutterChannel } from '../api/client'
import { RPM_LABELS, type WowFlutterDisplay, type WowFlutterRpm, type WowFlutterView } from '../wowFlutter/display'
import { niceCeiling, wowFlutterChartSeries, wowFlutterWindow } from '../wowFlutter/series'
import CollapsibleSection from './CollapsibleSection.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import { vFrequency } from '../directives/frequency'

/**
 * The wow and flutter screen's View items, one instance per item through `section`: <b>Range</b>
 * (the deviation axis, the spectrum's frequency window and its height, fitted or held) and
 * <b>Display</b> (which view, weighted or not, which inputs, the rotation markers, the line
 * weight). Number boxes are `:value` + `@change` with the bound applied on commit -- see
 * PotTrackingDisplayPanel. The frequency boxes go below 1 Hz, which FrequencyRangeBoxes does not:
 * a record's rotation is 0.556 Hz.
 */
const props = defineProps<{
  section: 'range' | 'display'
  /** The inputs on screen, live or stored, for Autofit. */
  left: WowFlutterChannel | null
  right: WowFlutterChannel | null
}>()

const view = defineModel<WowFlutterView>('view', { required: true })
const weighted = defineModel<boolean>('weighted', { required: true })
const showLeft = defineModel<boolean>('showLeft', { required: true })
const showRight = defineModel<boolean>('showRight', { required: true })
const yAuto = defineModel<boolean>('yAuto', { required: true })
const yPercent = defineModel<number>('yPercent', { required: true })
const spectrumAuto = defineModel<boolean>('spectrumAuto', { required: true })
const spectrumTopPercent = defineModel<number>('spectrumTopPercent', { required: true })
const freqFromHz = defineModel<number>('freqFromHz', { required: true })
const freqToHz = defineModel<number>('freqToHz', { required: true })
const rpm = defineModel<WowFlutterRpm>('rpm', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })

/** The typed figure if it is a positive number, the old one otherwise. */
function commitPositive(event: Event, current: number): number {
  const el = event.target as HTMLInputElement
  const typed = Number(el.value)
  const next = Number.isFinite(typed) && el.value.trim() !== '' && typed > 0 ? typed : current
  el.value = String(next)
  return next
}

/** The typed frequency if it is on the right side of `other`, the old one otherwise. */
function commitEdge(event: Event, current: number, other: number, above: boolean): number {
  const el = event.target as HTMLInputElement
  const typed = Number(el.value)
  const ok = Number.isFinite(typed) && el.value.trim() !== '' && typed > 0 && (above ? typed > other : typed < other)
  const next = ok ? typed : current
  el.value = String(next)
  return next
}

function displayNow(v: WowFlutterView): WowFlutterDisplay {
  return {
    view: v,
    weighted: weighted.value,
    showLeft: showLeft.value,
    showRight: showRight.value,
    yAuto: true,
    yPercent: yPercent.value,
    spectrumAuto: true,
    spectrumTopPercent: spectrumTopPercent.value,
    freqFromHz: freqFromHz.value,
    freqToHz: freqToHz.value,
    rpm: rpm.value,
    thickLines: thickLines.value,
  }
}

/** Fits both axes to what is on screen now and holds the fitted figures in the boxes. */
function autofitAll() {
  if (!props.left && !props.right) return
  const runs = [{ run: 'live' as const, left: props.left, right: props.right }]
  const deviation = displayNow('deviation')
  const d = wowFlutterChartSeries(runs, deviation)
  const dw = wowFlutterWindow(d.x, d.columns, deviation)
  const spectrum = displayNow('spectrum')
  const s = wowFlutterChartSeries(runs, spectrum)
  const sw = wowFlutterWindow(s.x, s.columns, spectrum)
  yPercent.value = niceCeiling(dw.yMax) || yPercent.value
  spectrumTopPercent.value = niceCeiling(sw.yMax) || spectrumTopPercent.value
  yAuto.value = true
  spectrumAuto.value = true
}

const VIEWS = [
  { value: 'deviation' as WowFlutterView, label: 'Speed', title: 'The speed deviation against time, in % of the mean frequency.' },
  { value: 'spectrum' as WowFlutterView, label: 'Spectrum', title: 'The spectrum of the speed deviation: each line a rate at which the speed wanders, and how far.' },
]

const RPMS = (Object.keys(RPM_LABELS) as WowFlutterRpm[]).map((value) => ({ value, label: RPM_LABELS[value] }))

defineExpose({ autofitAll })
</script>

<template>
  <template v-if="props.section === 'range'">
    <CollapsibleSection title="Speed range" icon="rangeY" tone="violet" size="xs">
      <label class="tb-check-row" title="Fit the speed axis to the largest excursion. Off, the axis holds ± the figure below.">
        <input v-model="yAuto" type="checkbox" class="tb-check" /> Fit always
      </label>
      <label class="tb-field">
        ± (%)
        <input :value="yPercent" type="number" step="any" :disabled="yAuto" class="tb-input" @change="yPercent = commitPositive($event, yPercent)" />
      </label>
    </CollapsibleSection>
    <CollapsibleSection title="Spectrum range" icon="rangeX" tone="cyan" size="xs">
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field">
          From (Hz)
          <input v-frequency="{ below: freqToHz, belowName: 'To' }" :value="freqFromHz" type="text" class="tb-input" @change="freqFromHz = commitEdge($event, freqFromHz, freqToHz, false)" />
        </label>
        <label class="tb-field">
          To (Hz)
          <input v-frequency="{ above: freqFromHz, aboveName: 'From' }" :value="freqToHz" type="text" class="tb-input" @change="freqToHz = commitEdge($event, freqToHz, freqFromHz, true)" />
        </label>
      </div>
      <label class="tb-check-row" title="Fit the spectrum's height to its largest line. Off, it holds the figure below.">
        <input v-model="spectrumAuto" type="checkbox" class="tb-check" /> Fit always
      </label>
      <label class="tb-field">
        Top (%)
        <input :value="spectrumTopPercent" type="number" step="any" :disabled="spectrumAuto" class="tb-input" @change="spectrumTopPercent = commitPositive($event, spectrumTopPercent)" />
      </label>
    </CollapsibleSection>
  </template>

  <CollapsibleSection v-if="props.section === 'display'" title="Display">
    <div class="tb-field">
      View
      <SegmentedToggle v-model="view" group-label="View" :options="VIEWS" />
    </div>
    <label class="tb-check-row" title="Draw the speed through the CCIR 409 weighting, the deviation the weighted figures are read from. Off: unweighted, 0.2–200 Hz.">
      <input v-model="weighted" type="checkbox" class="tb-check" /> Weighted
    </label>
    <div class="flex flex-wrap gap-x-4 gap-y-1">
      <label class="tb-check-row"><input v-model="showLeft" type="checkbox" class="tb-check" /> Left input</label>
      <label class="tb-check-row"><input v-model="showRight" type="checkbox" class="tb-check" /> Right input</label>
    </div>
    <label class="tb-field" title="Marks the turntable's rotation rate and its harmonics on the spectrum, and names the lines that sit on them: an eccentric record or spindle is the 1× line, a warp the 2×.">
      Rotation markers
      <select v-model="rpm" class="tb-input">
        <option v-for="r in RPMS" :key="r.value" :value="r.value">{{ r.label }}</option>
      </select>
    </label>
    <label class="tb-check-row"><input v-model="thickLines" type="checkbox" class="tb-check" /> Thick lines</label>
  </CollapsibleSection>
</template>
