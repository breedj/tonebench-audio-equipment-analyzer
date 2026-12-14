<script setup lang="ts">
import type { CmrrCurves } from '../api/client'
import type { CmrrTrace } from '../cmrr/display'
import { cmrrChartSeries, cmrrWindow } from '../cmrr/series'
import CollapsibleSection from './CollapsibleSection.vue'
import FrequencyRangeBoxes from './FrequencyRangeBoxes.vue'
import SegmentedToggle from './SegmentedToggle.vue'

/**
 * The CMRR screen's View items, one instance per item through `section`: <b>Range</b> (the
 * frequency window and the dB axis, fitted or held) and <b>Display</b> (the rejection or the two
 * gains, which inputs, the line weight). Number boxes are `:value` + `@change` with the bound
 * applied on commit -- see PotTrackingDisplayPanel.
 */
const props = defineProps<{
  section: 'range' | 'display'
  /** The curves on screen, live or stored, for Autofit. */
  curves: CmrrCurves | null
}>()

const trace = defineModel<CmrrTrace>('trace', { required: true })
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

/** Fits the dB axis to the curves now and holds the fitted window in Top and Bottom. */
function autofitAll() {
  if (!props.curves) return
  const display = {
    trace: trace.value,
    showLeft: showLeft.value,
    showRight: showRight.value,
    freqFromHz: freqFromHz.value,
    freqToHz: freqToHz.value,
    yAuto: true,
    yTop: yTop.value,
    yBottom: yBottom.value,
    thickLines: thickLines.value,
  }
  const w = cmrrWindow(cmrrChartSeries([{ run: 'live', curves: props.curves }], display).columns, display)
  // One write of the pair: see dbWindow.test.ts on why two settles read back the window being replaced.
  const next = { top: w.max, bottom: w.min }
  yTop.value = next.top
  yBottom.value = next.bottom
  yAuto.value = true
}

const TRACES = [
  { value: 'cmrr' as CmrrTrace, label: 'CMRR', title: 'The rejection: differential gain less common-mode gain. Larger is better.' },
  { value: 'gains' as CmrrTrace, label: 'Gains', title: 'The two gains the rejection is the difference of.' },
]

defineExpose({ autofitAll })
</script>

<template>
  <template v-if="props.section === 'range'">
    <CollapsibleSection title="Frequency range" icon="rangeX" tone="cyan" size="xs">
      <FrequencyRangeBoxes v-model:from="freqFromHz" v-model:to="freqToHz" from-label="From" to-label="To" />
    </CollapsibleSection>
    <CollapsibleSection title="dB range" icon="rangeY" tone="violet" size="xs">
      <label class="tb-check-row" title="Fit the dB axis to the curves. Off, the axis holds Top and Bottom.">
        <input v-model="yAuto" type="checkbox" class="tb-check" /> Fit always
      </label>
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field">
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
      Trace
      <SegmentedToggle v-model="trace" group-label="Trace" :options="TRACES" />
    </div>
    <div class="flex flex-wrap gap-x-4 gap-y-1">
      <label class="tb-check-row"><input v-model="showLeft" type="checkbox" class="tb-check" /> Left input</label>
      <label class="tb-check-row"><input v-model="showRight" type="checkbox" class="tb-check" /> Right input</label>
    </div>
    <label class="tb-check-row"><input v-model="thickLines" type="checkbox" class="tb-check" /> Thick lines</label>
  </CollapsibleSection>
</template>
