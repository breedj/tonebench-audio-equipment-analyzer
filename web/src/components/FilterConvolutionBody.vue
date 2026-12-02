<script setup lang="ts">
/**
 * The impulse-response block's own card body: which file, which channel of it, how much to keep.
 *
 * <p><b>The only card body that reports back what it got</b>, and that is what most of it is for.
 * Every other kind's settings <i>are</i> the filter — a corner is a corner — where here they are
 * instructions for reading a file, and what came of reading it is the thing a reader has to be
 * able to see: the rate it was resampled from, whether the limit cut the response short, what
 * normalising took off, and how far in the response actually starts.</p>
 *
 * <p><b>And it is the only one that can fail.</b> A file goes missing between sessions, or turns
 * out to be a format this cannot read, so a failure has a line of its own rather than leaving a
 * flat curve to be interpreted — a flat curve is exactly what a block doing nothing looks like, and
 * the curve cannot say which it is.</p>
 */
import { computed, onMounted, ref, watch } from 'vue'
import FileBrowserDialog from './FileBrowserDialog.vue'
import { api } from '../api/client'
import type { ConvolutionSpec } from '../filters/biquad'
import {
  cachedKernel,
  DEFAULT_MAX_TAPS,
  kernelFileName,
  kernelLengthMs,
  kernelOnsetMs,
  kernelVersion,
  MAX_MAX_TAPS,
  MIN_MAX_TAPS,
  rememberKernel,
  resolveMaxTaps,
} from '../filters/convolution'

const props = defineProps<{
  convolution: ConvolutionSpec
  label: string
  sampleRateHz: number
}>()

const emit = defineEmits<{ update: [ConvolutionSpec] }>()

const browserOpen = ref(false)
const loading = ref(false)

const CHANNELS = [
  { value: 'Left' as const, label: 'Left' },
  { value: 'Right' as const, label: 'Right' },
  { value: 'Mix' as const, label: 'Mix' },
]

const maxTaps = computed(() => resolveMaxTaps(props.convolution.maxTaps || DEFAULT_MAX_TAPS))
const fileName = computed(() => kernelFileName(props.convolution.path))

/**
 * Where the Keep slider is while it is being dragged, or null when it is not.
 *
 * <p><b>The slider commits on release, not per step</b>, and this is what lets the number beside it
 * follow the drag anyway. A tap limit is an instruction for reading the file, so each committed
 * value is a request to <code>/filters/impulse</code> for a kernel resampled from disk — and until
 * 2026-12-02 the slider emitted on <code>@input</code>, so a drag across it was one such request
 * per step, every one of them answered and cached, of which only the last was ever wanted.</p>
 */
const draftMaxTaps = ref<number | null>(null)
const shownMaxTaps = computed(() => draftMaxTaps.value ?? maxTaps.value)

/** The kernel in hand, a message where the fetch failed, or undefined while it has not run. */
const loaded = computed(() => {
  kernelVersion.value
  return cachedKernel(props.convolution, props.sampleRateHz)
})

const kernel = computed(() => (typeof loaded.value === 'object' ? loaded.value : null))
const failure = computed(() => (typeof loaded.value === 'string' ? loaded.value : null))

/**
 * Fetches the kernel unless it is already in hand.
 *
 * <p>Run on mount and on every change to the four settings or the preview rate — which is the
 * whole set of things that decide what the taps are. Each of those is a commit rather than a drag:
 * the one slider here, Keep, emits on release — see {@link draftMaxTaps} — so this never fires
 * while something is moving.</p>
 */
async function load() {
  const spec = props.convolution
  if (!spec.path) return
  if (cachedKernel(spec, props.sampleRateHz) !== undefined) return

  loading.value = true
  try {
    const answer = await api.loadImpulseKernel({
      path: spec.path,
      channel: spec.channel,
      maxTaps: maxTaps.value,
      normalise: spec.normalise !== false,
      sampleRateHz: props.sampleRateHz,
    })

    rememberKernel(spec, props.sampleRateHz, {
      path: answer.path,
      taps: answer.taps,
      sampleRateHz: answer.sampleRateHz,
      sourceRateHz: answer.sourceRateHz,
      sourceFrames: answer.sourceFrames,
      truncated: answer.truncated,
      fadedTaps: answer.fadedTaps,
      normalisationDb: answer.normalisationDb,
      peakTapIndex: answer.peakTapIndex,
    })

    // The server answers the path in its STORED form -- relative to the project where the file
    // lives with it -- and that is the form the measurement has to hold, so it is taken rather
    // than the one that was browsed to. The cache was filled under the browsed key, which is why
    // the rewritten spec is remembered too: both spellings then answer without a second fetch.
    if (answer.path !== spec.path) {
      const stored = { ...spec, path: answer.path }
      rememberKernel(stored, props.sampleRateHz, {
        path: answer.path,
        taps: answer.taps,
        sampleRateHz: answer.sampleRateHz,
        sourceRateHz: answer.sourceRateHz,
        sourceFrames: answer.sourceFrames,
        truncated: answer.truncated,
        fadedTaps: answer.fadedTaps,
        normalisationDb: answer.normalisationDb,
        peakTapIndex: answer.peakTapIndex,
      })
      emit('update', stored)
    }
  } catch (error) {
    rememberKernel(
      spec,
      props.sampleRateHz,
      error instanceof Error ? error.message : 'The file could not be read.',
    )
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(
  () => [
    props.convolution.path,
    props.convolution.channel,
    maxTaps.value,
    props.convolution.normalise,
    props.sampleRateHz,
  ],
  () => void load(),
)

function onSelected(path: string) {
  browserOpen.value = false
  emit('update', { ...props.convolution, path })
}

function onChannel(event: Event) {
  emit('update', {
    ...props.convolution,
    channel: (event.target as HTMLSelectElement).value as ConvolutionSpec['channel'],
  })
}

/** While dragging: the number follows, nothing is sent. */
function dragMaxTaps(event: Event) {
  draftMaxTaps.value = Number((event.target as HTMLInputElement).value)
}

/** On release — or a keyboard step, which fires `change` too — the value is committed once. */
function setMaxTaps(event: Event) {
  draftMaxTaps.value = null
  emit('update', { ...props.convolution, maxTaps: Number((event.target as HTMLInputElement).value) })
}

function onNormalise(event: Event) {
  emit('update', { ...props.convolution, normalise: (event.target as HTMLInputElement).checked })
}

/** `44.1 kHz`, `48 kHz` — the shortest reading that still names the rate. */
function shortRate(rateHz: number): string {
  const kHz = rateHz / 1000
  return `${Number.isInteger(kHz) ? kHz : kHz.toFixed(1)} kHz`
}
</script>

<template>
  <div class="tb-field">
    <span class="tb-field-row">
      <span>File</span>
      <span v-if="loading" class="tb-field-value">reading…</span>
      <span v-else-if="kernel" class="tb-field-value">
        {{ kernel.taps.length }} taps · {{ kernelLengthMs(kernel).toFixed(2) }} ms
      </span>
    </span>

    <div class="mt-1 flex items-center gap-1">
      <span
        class="min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-[11px]"
        :class="props.convolution.path ? '' : 'text-neutral-400 dark:text-neutral-600'"
        :style="{ background: 'var(--surface-control)' }"
        :title="props.convolution.path || 'No file chosen'"
      >
        {{ fileName ?? 'No file chosen' }}
      </span>
      <button
        type="button"
        class="tb-segment shrink-0"
        title="Choose a .wav holding the impulse response"
        @click="browserOpen = true"
      >
        Choose…
      </button>
    </div>

    <!-- The failure has a line of its own: a block that is doing nothing draws the same flat curve
         as one that is working on a flat response, and the curve cannot say which. -->
    <p v-if="failure" class="mt-1 text-[10px] leading-snug text-red-600 dark:text-red-400">
      {{ failure }}
    </p>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="tb-field">
        <span class="tb-field-row">
          <span>Channel</span>
        </span>
        <select
          class="tb-input mt-0.5"
          :value="props.convolution.channel"
          :aria-label="`${props.label} channel`"
          title="Which channel of the file is the impulse response"
          @change="onChannel"
        >
          <option v-for="c in CHANNELS" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
      </label>
      <label class="tb-check-row mt-auto">
        <input
          type="checkbox"
          class="tb-check"
          :checked="props.convolution.normalise !== false"
          :aria-label="`${props.label} normalise`"
          title="Scale the kernel so its loudest frequency is 0 dB — the filter then only ever takes away"
          @change="onNormalise"
        />
        <span>Normalise</span>
      </label>
    </div>

    <span class="tb-field-row mt-2">
      <span>Keep</span>
      <span class="tb-field-value">{{ shownMaxTaps }} taps</span>
    </span>
    <input
      type="range"
      class="tb-range"
      :min="MIN_MAX_TAPS"
      :max="MAX_MAX_TAPS"
      step="16"
      :value="shownMaxTaps"
      :aria-label="`${props.label} tap limit`"
      title="How much of the response to keep. Longer follows it further down its tail and costs more per sample"
      @input="dragMaxTaps"
      @change="setMaxTaps"
    />

    <!-- What reading the file came to. Every line of it is a thing the settings above cannot say,
         which is why this card reports back where no other one does. -->
    <dl v-if="kernel" class="mt-1.5 space-y-0.5 text-[10px] text-neutral-500 dark:text-neutral-400">
      <div class="flex justify-between gap-2">
        <dt>From</dt>
        <dd class="tabular-nums">
          {{ shortRate(kernel.sourceRateHz) }} · {{ kernel.sourceFrames.toLocaleString() }} frames
        </dd>
      </div>
      <div v-if="kernel.truncated" class="flex justify-between gap-2">
        <dt>Truncated</dt>
        <dd class="tabular-nums" :title="`Faded out over the last ${kernel.fadedTaps} taps`">
          at {{ kernel.taps.length }} of
          {{ Math.round((kernel.sourceFrames * kernel.sampleRateHz) / kernel.sourceRateHz).toLocaleString() }}
        </dd>
      </div>
      <div v-if="kernel.normalisationDb !== 0" class="flex justify-between gap-2">
        <dt>Normalised</dt>
        <dd class="tabular-nums">
          {{ kernel.normalisationDb > 0 ? '+' : '' }}{{ kernel.normalisationDb.toFixed(2) }} dB
        </dd>
      </div>
      <div v-if="kernel.peakTapIndex > 0" class="flex justify-between gap-2">
        <dt>Onset</dt>
        <dd
          class="tabular-nums"
          title="Where the largest tap sits. Leading silence is kept, because it is part of what was measured — but it spends taps from the limit."
        >
          {{ kernelOnsetMs(kernel).toFixed(2) }} ms in
        </dd>
      </div>
    </dl>

    <p class="mt-1 text-[10px] leading-snug text-neutral-500">
      The measured phase, not linear — unlike Response. Read at
      {{ shortRate(props.sampleRateHz) }}; another rate is another kernel.
    </p>
  </div>

  <FileBrowserDialog
    :open="browserOpen"
    mode="open"
    extension=".wav"
    title="Choose an impulse response (.wav)"
    remember-as="impulse-filter"
    @close="browserOpen = false"
    @select="onSelected"
  />
</template>
