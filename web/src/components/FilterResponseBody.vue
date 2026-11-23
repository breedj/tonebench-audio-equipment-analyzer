<script setup lang="ts">
/**
 * The FIR block's own card body: the points of the wanted curve, and how long a kernel to build.
 *
 * <p><b>Points rather than bands, which is the whole difference from the equaliser beside it.</b>
 * A graphic equaliser is a level at fixed centres; this is a curve a reader puts wherever the curve
 * needs a point — a corner at 2.3 kHz, a shelf between two frequencies nothing else names. What it
 * buys in exchange for the typing is linear phase, which no arrangement of biquads can give.</p>
 *
 * <p><b>The delay is on the card rather than in the manual</b>, because it is the one thing about
 * this kind that reaches past itself: a kernel delays every frequency by half its length, so two
 * channels filtered differently are no longer comparable, and a reader has to be able to see the
 * figure while they choose it.</p>
 */
import { computed } from 'vue'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { DEFAULT_TAPS, kernelDelayMs, MAX_TAPS, MIN_TAPS, resolveTaps, type ResponseSpec } from '../filters/fir'
import {
  clampFrequency,
  formatFrequency,
  maxFrequencyHz,
  parseFrequency,
  parseNumber,
  snapSignificant,
} from '../filters/chain'

const props = defineProps<{
  response: ResponseSpec
  label: string
  sampleRateHz: number
}>()

const emit = defineEmits<{ update: [ResponseSpec] }>()

const drafts = useNumberDrafts()

const MAX_POINTS = 32
const MAX_GAIN_DB = 60

const taps = computed(() => resolveTaps(props.response.taps || DEFAULT_TAPS))
const delayMs = computed(() => kernelDelayMs(taps.value, props.sampleRateHz))

/**
 * The points, always in rising frequency.
 *
 * <p>Sorted here and sent sorted, because the endpoint refuses a list that does not rise: sorting
 * there would answer for a filter nobody composed, and sorting as the reader types is what keeps
 * the two from ever disagreeing.</p>
 */
const points = computed(() => props.response.points)

function write(next: { freqHz: number; gainDb: number }[]) {
  emit('update', { ...props.response, points: [...next].sort((a, b) => a.freqHz - b.freqHz) })
}

function commitFreq(index: number, event: Event) {
  drafts.end(`f${index}`)
  const typed = parseFrequency((event.target as HTMLInputElement).value)
  if (typed === null) {
    ;(event.target as HTMLInputElement).value = formatFrequency(points.value[index].freqHz)
    return
  }
  const next = [...points.value]
  next[index] = {
    ...next[index],
    freqHz: clampFrequency(snapSignificant(typed), props.sampleRateHz),
  }
  write(next)
}

function commitGain(index: number, event: Event) {
  drafts.end(`g${index}`)
  const typed = parseNumber((event.target as HTMLInputElement).value)
  if (typed === null) {
    ;(event.target as HTMLInputElement).value = points.value[index].gainDb.toFixed(1)
    return
  }
  const next = [...points.value]
  next[index] = {
    ...next[index],
    gainDb: Math.round(Math.min(Math.max(typed, -MAX_GAIN_DB), MAX_GAIN_DB) * 10) / 10,
  }
  write(next)
}

/**
 * A new point half way along the widest gap in log frequency, at the level the curve already has
 * there — so adding one changes nothing until it is moved, which is what makes it safe to press.
 */
function addPoint() {
  const list = points.value
  if (list.length >= MAX_POINTS) return
  if (list.length === 0) {
    write([{ freqHz: 1000, gainDb: 0 }])
    return
  }
  if (list.length === 1) {
    const only = list[0]
    const freqHz = clampFrequency(snapSignificant(only.freqHz * 4), props.sampleRateHz)
    write([...list, { freqHz, gainDb: only.gainDb }])
    return
  }

  let at = 0
  let widest = 0
  for (let i = 1; i < list.length; i++) {
    const gap = Math.log(list[i].freqHz / list[i - 1].freqHz)
    if (gap > widest) {
      widest = gap
      at = i
    }
  }

  const low = list[at - 1]
  const high = list[at]
  write([
    ...list,
    {
      freqHz: clampFrequency(snapSignificant(Math.sqrt(low.freqHz * high.freqHz)), props.sampleRateHz),
      gainDb: Math.round(((low.gainDb + high.gainDb) / 2) * 10) / 10,
    },
  ])
}

function removePoint(index: number) {
  // One point is the fewest a curve can be made of -- it is a flat level, which is a filter. None
  // at all is a block the endpoint refuses, so the last one cannot be taken away here.
  if (points.value.length <= 1) return
  write(points.value.filter((_, i) => i !== index))
}

function setTaps(event: Event) {
  emit('update', { ...props.response, taps: Number((event.target as HTMLInputElement).value) })
}

const ceiling = computed(() => maxFrequencyHz(props.sampleRateHz))
</script>

<template>
  <div class="tb-field">
    <span class="tb-field-row">
      <span>Curve</span>
      <span class="tb-field-value">{{ points.length }} point{{ points.length === 1 ? '' : 's' }}</span>
    </span>

    <div class="mt-1 flex flex-col gap-1">
      <div
        v-for="(point, index) in points"
        :key="index"
        class="flex items-center gap-1 text-[11px]"
      >
        <input
          type="text"
          class="tb-field-value min-w-0 flex-1 rounded-md px-1 text-right"
          :style="{ background: 'var(--surface-control)' }"
          :value="drafts.show(`f${index}`, formatFrequency(point.freqHz))"
          :aria-label="`${props.label} point ${index + 1} frequency`"
          @input="drafts.type(`f${index}`, $event)"
          @change="commitFreq(index, $event)"
          @blur="commitFreq(index, $event)"
        />
        <input
          type="text"
          class="tb-field-value w-[58px] rounded-md px-1 text-right"
          :style="{ background: 'var(--surface-control)' }"
          :value="drafts.show(`g${index}`, `${point.gainDb > 0 ? '+' : ''}${point.gainDb.toFixed(1)}`)"
          :aria-label="`${props.label} point ${index + 1} level in dB`"
          @input="drafts.type(`g${index}`, $event)"
          @change="commitGain(index, $event)"
          @blur="commitGain(index, $event)"
        />
        <button
          type="button"
          class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-neutral-400 hover:text-red-600 disabled:opacity-30 disabled:hover:text-neutral-400"
          :disabled="points.length <= 1"
          :aria-label="`Remove point ${index + 1}`"
          :title="points.length <= 1 ? 'A curve needs at least one point' : 'Remove this point'"
          @click="removePoint(index)"
        >
          <svg width="9" height="9" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <button
      type="button"
      class="tb-segment mt-1 w-full"
      :disabled="points.length >= MAX_POINTS"
      title="Add a point in the widest gap, at the level the curve already has there"
      @click="addPoint"
    >
      + Point
    </button>

    <span class="tb-field-row mt-2">
      <span>Kernel</span>
      <span class="tb-field-value">{{ taps }} taps · {{ delayMs.toFixed(2) }} ms</span>
    </span>
    <input
      type="range"
      class="tb-range"
      :min="MIN_TAPS"
      :max="MAX_TAPS"
      step="2"
      :value="taps"
      :aria-label="`${props.label} kernel length`"
      title="Longer follows the curve more closely and delays by more — the delay is half the kernel"
      @input="setTaps"
    />

    <p class="mt-1 text-[10px] leading-snug text-neutral-500">
      Linear phase: every frequency is delayed by {{ delayMs.toFixed(2) }} ms. Points above
      {{ formatFrequency(ceiling) }} cannot be reached at this rate.
    </p>
  </div>
</template>
