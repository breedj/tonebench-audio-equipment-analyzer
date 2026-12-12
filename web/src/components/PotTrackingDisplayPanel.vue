<script setup lang="ts">
import type { PotTrackingBinJson } from '../api/client'
import CollapsibleSection from './CollapsibleSection.vue'

/**
 * The potentiometer-tracking screen's View items, one instance per item through `section`:
 * <b>Tolerance</b> (what the curve is judged against), <b>Range</b> (the two axes) and
 * <b>Display</b> (the band, the tolerance lines, the line weight).
 *
 * <p>The tolerance is here rather than with the run settings because it judges the curve rather
 * than measuring it: a change re-judges a run already on screen, the chips and the Measurements
 * tab following at once.</p>
 *
 * <p>Number boxes are `:value` + `@change` with the bound applied on commit, never on input -- a
 * figure is typed a digit at a time, and a box clamped as it is typed cannot be typed into.</p>
 */
const props = defineProps<{
  section: 'tolerance' | 'range' | 'display'
  /** The curve on screen, live or stored, for Autofit. */
  bins: readonly PotTrackingBinJson[]
}>()

const toleranceDb = defineModel<number>('toleranceDb', { required: true })
const toleranceDownToDb = defineModel<number>('toleranceDownToDb', { required: true })
const xFromDb = defineModel<number>('xFromDb', { required: true })
const xToDb = defineModel<number>('xToDb', { required: true })
const yTopDb = defineModel<number>('yTopDb', { required: true })
const yBottomDb = defineModel<number>('yBottomDb', { required: true })
const showBand = defineModel<boolean>('showBand', { required: true })
const showTolerance = defineModel<boolean>('showTolerance', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })

/** The typed figure if it is a number inside [lo, hi], the old one otherwise; the box is rewritten to what was kept. */
function commit(event: Event, current: number, lo: number, hi: number): number {
  const el = event.target as HTMLInputElement
  const typed = Number(el.value)
  const next = Number.isFinite(typed) && el.value.trim() !== '' ? Math.min(hi, Math.max(lo, typed)) : current
  el.value = String(next)
  return next
}

/**
 * Fits the error axis to the curve, symmetric about zero and never tighter than twice the
 * tolerance -- an axis that just covers the curve hides how near it runs to the limit -- and the
 * attenuation axis from 0 dB to a little past where the curve stops.
 */
function autofitAll() {
  if (props.bins.length === 0) return
  let worst = 0
  let deepest = 0
  for (const b of props.bins) {
    worst = Math.max(worst, Math.abs(b.minErrorDb), Math.abs(b.maxErrorDb))
    deepest = Math.min(deepest, b.attenuationDb)
  }
  const half = Math.max(2 * toleranceDb.value, Math.ceil(worst * 1.2 * 2) / 2)
  yTopDb.value = half
  yBottomDb.value = -half
  xFromDb.value = 0
  xToDb.value = Math.floor((deepest - 5) / 10) * 10
}

defineExpose({ autofitAll })
</script>

<template>
  <CollapsibleSection
    v-if="props.section === 'tolerance'"
    title="Tolerance"
    icon="rangeY"
    tone="green"
    hint="What the curve is judged against: every bin's mean error within ± this many dB, from 0 dB down to the depth below. A change re-judges the curve on screen; nothing is measured again."
  >
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="The largest tracking error allowed, either way.">
        ± (dB)
        <input :value="toleranceDb" type="number" step="0.5" class="tb-input" @change="toleranceDb = commit($event, toleranceDb, 0.1, 20)" />
      </label>
      <label class="tb-field" title="How far down the tolerance applies. A pot is rarely held to anything below about −60 dB.">
        Down to (dB)
        <input
          :value="toleranceDownToDb"
          type="number"
          step="5"
          class="tb-input"
          @change="toleranceDownToDb = commit($event, toleranceDownToDb, -120, -1)"
        />
      </label>
    </div>
  </CollapsibleSection>

  <template v-if="props.section === 'range'">
    <CollapsibleSection title="Attenuation range (dB)" icon="rangeX" tone="cyan" size="xs">
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field" title="The left edge: normally 0 dB, full volume.">
          From
          <input :value="xFromDb" type="number" step="5" class="tb-input" @change="xFromDb = commit($event, xFromDb, xToDb + 5, 20)" />
        </label>
        <label class="tb-field" title="The right edge: the deepest attenuation shown.">
          To
          <input :value="xToDb" type="number" step="5" class="tb-input" @change="xToDb = commit($event, xToDb, -200, xFromDb - 5)" />
        </label>
      </div>
    </CollapsibleSection>
    <CollapsibleSection title="Error range (dB)" icon="rangeY" tone="violet" size="xs">
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field">
          Top
          <input :value="yTopDb" type="number" step="0.5" class="tb-input" @change="yTopDb = commit($event, yTopDb, yBottomDb + 0.5, 60)" />
        </label>
        <label class="tb-field">
          Bottom
          <input :value="yBottomDb" type="number" step="0.5" class="tb-input" @change="yBottomDb = commit($event, yBottomDb, -60, yTopDb - 0.5)" />
        </label>
      </div>
    </CollapsibleSection>
  </template>

  <CollapsibleSection v-if="props.section === 'display'" title="Display">
    <label class="tb-check-row" title="The spread of the records in each bin round its mean: how far the strokes disagreed there.">
      <input v-model="showBand" type="checkbox" class="tb-check" /> Spread band
    </label>
    <label class="tb-check-row" title="The ±tolerance lines and the depth they stop at.">
      <input v-model="showTolerance" type="checkbox" class="tb-check" /> Tolerance lines
    </label>
    <label class="tb-check-row"><input v-model="thickLines" type="checkbox" class="tb-check" /> Thick lines</label>
  </CollapsibleSection>
</template>
