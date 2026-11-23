<script setup lang="ts">
/**
 * A graphic equaliser's own card body: one slider per band, upright, with its centre under it.
 *
 * <p><b>Upright sliders because that is what the instrument is.</b> A graphic equaliser is read as
 * a <em>shape</em> — the line the handles make is the response — and a column of horizontal sliders
 * says nothing at a glance. It is also the only layout in which ten or thirty-one of them fit a
 * card at all.</p>
 *
 * <p><b>Switching the spacing resamples rather than resetting.</b> Going from ten bands to
 * thirty-one reads the old curve at each new centre, so the shape a reader built survives the
 * change; starting again from flat would throw away the only thing on the card.</p>
 */
import { computed } from 'vue'
import SegmentedToggle from './SegmentedToggle.vue'
import type { SegmentedOption } from '../panels/segmented'
import { eqCentreHz, EQ_MAX_GAIN_DB, type GraphicEqSpec } from '../filters/biquad'
import { formatFrequency } from '../filters/chain'

const props = defineProps<{
  eq: GraphicEqSpec
  label: string
}>()

const emit = defineEmits<{ update: [GraphicEqSpec] }>()

/**
 * The two band sets offered, and where each starts.
 *
 * <p>Both are chosen so the series lands on the round numbers: five octaves below 1 kHz for the
 * ten-band set, and seventeen thirds below it for the thirty-one-band one, which puts 125, 250,
 * 500, 1k, 2k and 4k on bands of their own.</p>
 */
const SPACINGS = [
  { value: 1, label: 'Octave', bands: 10, startHz: 31.25, title: 'Ten bands, 31.25 Hz to 16 kHz' },
  {
    value: 3,
    label: 'Third',
    bands: 31,
    startHz: 1000 / Math.pow(2, 17 / 3),
    title: 'Thirty-one bands, 19.7 Hz to 20 kHz',
  },
] as const

const spacingOptions = computed<SegmentedOption<number>[]>(() =>
  SPACINGS.map((s) => ({ value: s.value, label: s.label, title: s.title })),
)

const spacing = computed({
  get: () => (props.eq.bandsPerOctave === 3 ? 3 : 1),
  set: (value: number) => {
    const next = SPACINGS.find((s) => s.value === value) ?? SPACINGS[0]
    // Read the curve that is there at each new centre, so the shape survives the change.
    const gainsDb = Array.from({ length: next.bands }, (_, i) =>
      round(gainAt(next.startHz * Math.pow(2, i / next.value))),
    )
    emit('update', { gainsDb, startHz: next.startHz, bandsPerOctave: next.value })
  },
})

/** The level the current bands say at a frequency, interpolated in dB against log frequency. */
function gainAt(freqHz: number): number {
  const gains = props.eq.gainsDb
  if (gains.length === 0) return 0

  const centres = gains.map((_, i) => eqCentreHz(props.eq, i))
  if (freqHz <= centres[0]) return gains[0]
  if (freqHz >= centres[centres.length - 1]) return gains[gains.length - 1]

  for (let i = 1; i < centres.length; i++) {
    if (freqHz > centres[i]) continue
    const t = Math.log(freqHz / centres[i - 1]) / Math.log(centres[i] / centres[i - 1])
    return gains[i - 1] + t * (gains[i] - gains[i - 1])
  }

  return gains[gains.length - 1]
}

function round(value: number): number {
  return Math.round(value * 2) / 2
}

const bands = computed(() =>
  props.eq.gainsDb.map((gainDb, index) => ({
    index,
    gainDb,
    centreHz: eqCentreHz(props.eq, index),
    // At thirty-one bands only every third fits a label, which is also where the round numbers are.
    labelled: props.eq.gainsDb.length <= 12 || index % 3 === 2,
  })),
)

function setBand(index: number, event: Event) {
  const gainsDb = [...props.eq.gainsDb]
  gainsDb[index] = Number((event.target as HTMLInputElement).value)
  emit('update', { ...props.eq, gainsDb })
}

function flatten() {
  emit('update', { ...props.eq, gainsDb: props.eq.gainsDb.map(() => 0) })
}

/** `1.0k`, `250`, `31` — the shortest reading that still names the band. */
function shortHz(freqHz: number): string {
  if (freqHz >= 1000) return `${(freqHz / 1000).toFixed(freqHz >= 10000 ? 0 : 1)}k`
  return freqHz.toFixed(0)
}
</script>

<template>
  <div class="tb-field">
    <span class="tb-field-row">
      <span>Bands</span>
      <span class="tb-field-value">{{ props.eq.gainsDb.length }} · ±{{ EQ_MAX_GAIN_DB }} dB</span>
    </span>

    <div class="mt-1 flex items-end justify-between gap-px">
      <label
        v-for="band in bands"
        :key="band.index"
        class="flex min-w-0 flex-1 flex-col items-center gap-0.5"
        :title="`${formatFrequency(band.centreHz)} — ${band.gainDb > 0 ? '+' : ''}${band.gainDb.toFixed(1)} dB`"
      >
        <span class="text-[9px] tabular-nums text-neutral-400 dark:text-neutral-500">{{
          band.gainDb === 0 ? '·' : band.gainDb.toFixed(0)
        }}</span>
        <input
          type="range"
          class="tb-range tb-range-v"
          :min="-EQ_MAX_GAIN_DB"
          :max="EQ_MAX_GAIN_DB"
          step="0.5"
          :value="band.gainDb"
          :aria-label="`${props.label} band at ${formatFrequency(band.centreHz)}`"
          @input="setBand(band.index, $event)"
        />
        <span class="h-[11px] text-[9px] tabular-nums text-neutral-400 dark:text-neutral-500">{{
          band.labelled ? shortHz(band.centreHz) : ''
        }}</span>
      </label>
    </div>

    <div class="mt-1.5 flex items-center gap-2">
      <div class="min-w-0 flex-1">
        <SegmentedToggle
          v-model="spacing"
          :options="spacingOptions"
          :group-label="`${props.label} band spacing`"
        />
      </div>
      <button
        type="button"
        class="tb-segment shrink-0"
        title="Put every band back to 0 dB"
        @click="flatten"
      >
        Flat
      </button>
    </div>
  </div>
</template>
