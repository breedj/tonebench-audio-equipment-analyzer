<script setup lang="ts">
/**
 * One filter block: its sliders, its editable figures, and its own two buttons.
 *
 * <p><b>This is the unit that survives into the patch canvas</b>, which is what makes building the
 * chain editor first free rather than a detour: a Vue Flow node body is an ordinary Vue component,
 * so this card becomes the node unchanged. It is therefore deliberately self-contained — it takes a
 * block and emits a change, and knows nothing about where in a chain it sits or what is drawing the
 * curve beside it.</p>
 *
 * <p><b>Every figure is editable as well as draggable.</b> A slider is how a corner is found by eye
 * against the curve; a box is how a figure somebody already knows is entered, and how what the
 * slider landed on is read. Both write the same value, and the value is snapped to three
 * significant figures so the two can never disagree about something unreachable — Autoset's own
 * rule.</p>
 */
import { computed } from 'vue'
import FilterConvolutionBody from './FilterConvolutionBody.vue'
import FilterEqualiserBody from './FilterEqualiserBody.vue'
import FilterResponseBody from './FilterResponseBody.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { realisedDelaySeconds } from '../filters/delay'
import type { SegmentedOption } from '../panels/segmented'
import {
  clampDelay,
  clampFrequency,
  clampGain,
  clampQ,
  delayFromSlider,
  FILTER_ORDERS,
  formatDelay,
  formatFrequency,
  formatGain,
  formatQ,
  frequencyFromSlider,
  GAIN_RANGE_DB,
  kindSpec,
  parseDelay,
  parseFrequency,
  parseNumber,
  qFromSlider,
  SLIDER_STEPS,
  sliderFromDelay,
  sliderFromFrequency,
  sliderFromQ,
  snapSignificant,
  type FilterBlockState,
} from '../filters/chain'

const props = defineProps<{
  block: FilterBlockState
  /** Drawn on its own curve beside the chain, so the card says which one that is. */
  selected: boolean
  sampleRateHz: number
  /** Its place in the chain, from 1 — what the badge shows. */
  index: number
}>()

const emit = defineEmits<{
  /** A changed property. The parent owns the array; this card never mutates its own prop. */
  update: [Partial<FilterBlockState>]
  select: []
  toggle: []
  remove: []
}>()

const drafts = useNumberDrafts()
const spec = computed(() => kindSpec(props.block.kind))

const orderOptions = computed<SegmentedOption<number>[]>(() =>
  FILTER_ORDERS.map((order) => ({
    value: order,
    label: String(order),
    title: `${order * 6} dB an octave`,
  })),
)

const order = computed({
  get: () => props.block.order,
  set: (value: number) => emit('update', { order: value }),
})

function setFrequencyFromSlider(event: Event) {
  const travel = Number((event.target as HTMLInputElement).value)
  emit('update', {
    frequencyHz: clampFrequency(snapSignificant(frequencyFromSlider(travel, props.sampleRateHz)), props.sampleRateHz),
  })
}

function setQFromSlider(event: Event) {
  emit('update', { q: clampQ(snapSignificant(qFromSlider(Number((event.target as HTMLInputElement).value)))) })
}

function setGainFromSlider(event: Event) {
  emit('update', { gainDb: clampGain(Number((event.target as HTMLInputElement).value)) })
}

/**
 * A typed figure, committed on change.
 *
 * <p>The draft is released first and the box is written back from the committed value, so a figure
 * the clamp rejected is replaced on screen rather than left reading something the chain does not
 * hold — the `clampNumberField` pattern. A value it cannot read leaves the setting alone.</p>
 */
function commitFrequency(event: Event) {
  drafts.end('frequency')
  const parsed = parseFrequency((event.target as HTMLInputElement).value)
  if (parsed !== null) {
    emit('update', { frequencyHz: clampFrequency(snapSignificant(parsed), props.sampleRateHz) })
  }
  ;(event.target as HTMLInputElement).value = formatFrequency(props.block.frequencyHz)
}

function commitQ(event: Event) {
  drafts.end('q')
  const parsed = parseNumber((event.target as HTMLInputElement).value)
  if (parsed !== null) emit('update', { q: clampQ(snapSignificant(parsed)) })
  ;(event.target as HTMLInputElement).value = formatQ(props.block.q)
}

function commitGain(event: Event) {
  drafts.end('gain')
  const parsed = parseNumber((event.target as HTMLInputElement).value)
  if (parsed !== null) emit('update', { gainDb: clampGain(parsed) })
  ;(event.target as HTMLInputElement).value = formatGain(props.block.gainDb)
}

const delaySeconds = computed(() => props.block.delaySeconds ?? 0)

/**
 * What the delay really comes to at this rate, where that differs from what was asked for.
 *
 * <p>Null where the two agree, which is every delay past the interpolating kernel's own
 * half-length -- so the note appears only at the short end, where it is the whole of what a reader
 * needs to know. This is the quantised-stimulus rule applied to a setting rather than to a
 * frequency: what is played is reported, never hidden.</p>
 */
const realisedNote = computed(() => {
  const asked = delaySeconds.value
  const realised = realisedDelaySeconds(asked, props.sampleRateHz)
  if (realised <= 0 || Math.abs(realised - asked) < asked * 1e-6) return null
  return formatDelay(realised)
})

const invert = computed({
  get: () => props.block.invert === true,
  set: (value: boolean) => emit('update', { invert: value }),
})

function setDelayFromSlider(event: Event) {
  const travel = Number((event.target as HTMLInputElement).value)
  emit('update', {
    delaySeconds: clampDelay(delayFromSlider(travel, props.sampleRateHz), props.sampleRateHz),
  })
}

function commitDelay(event: Event) {
  drafts.end('delay')
  const parsed = parseDelay((event.target as HTMLInputElement).value)
  if (parsed !== null) {
    emit('update', { delaySeconds: clampDelay(snapSignificant(parsed), props.sampleRateHz) })
  }
  ;(event.target as HTMLInputElement).value = formatDelay(delaySeconds.value)
}
</script>

<template>
  <div
    class="rounded-xl border p-3"
    :class="[
      props.selected
        ? 'border-[var(--kind-teal-chip-fg)] shadow-sm'
        : 'border-neutral-200 dark:border-neutral-700',
      props.block.bypassed ? 'opacity-55' : '',
    ]"
    :style="{ background: 'var(--surface-panel)' }"
  >
    <div class="mb-2 flex items-center gap-2">
      <button
        type="button"
        class="flex min-w-0 items-center gap-2 text-left text-[13px] font-semibold"
        :title="spec.title"
        @click="emit('select')"
      >
        <span
          class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] tabular-nums"
          :style="{
            background: props.selected ? 'var(--kind-teal-chip-bg)' : 'var(--surface-control)',
            color: props.selected ? 'var(--kind-teal-chip-fg)' : 'inherit',
          }"
          >{{ props.index }}</span
        >
        <span class="flex min-w-0 flex-col leading-tight">
          <span class="truncate">{{ spec.label }}</span>
          <!-- Only on the selected card, and only where there is a corner to drag: it names a
               gesture that exists nowhere else on screen, and a line on every card would be nine
               copies of a hint about one of them. -->
          <span
            v-if="props.selected && spec.hasFrequency"
            class="truncate text-[10.5px] font-normal text-neutral-500 dark:text-neutral-400"
          >
            selected · drag the dot in the graph too
          </span>
        </span>
      </button>
      <span class="ml-auto"></span>
      <!--
        Lit means bypassed, which is what the button's own name says and what `aria-pressed`
        reports: the toggle is "bypass", so engaged is bypassed. The card dims at the same time, so
        the two agree rather than the colour having to carry it alone — and nothing on this card
        rests on colour by itself.
      -->
      <button
        type="button"
        class="flex h-7 w-7 items-center justify-center rounded-md border"
        :class="props.block.bypassed ? 'border-transparent' : 'btn-toggle-off'"
        :style="
          props.block.bypassed
            ? { background: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }
            : undefined
        "
        :aria-pressed="props.block.bypassed"
        :aria-label="props.block.bypassed ? `Switch ${spec.label} back on` : `Bypass ${spec.label}`"
        :title="props.block.bypassed ? 'Bypassed — click to switch it back on' : 'Bypass this block'"
        @click="emit('toggle')"
      >
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          <path
            d="M4.6 4.4a4.6 4.6 0 106.8 0"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
        </svg>
      </button>
      <button
        type="button"
        class="flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:text-red-600"
        :aria-label="`Remove ${spec.label}`"
        title="Remove this block"
        @click="emit('remove')"
      >
        <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <!-- One body per `controls`, which the kind table names: the four with a corner take the
         sliders below, and the two that do not take a body of their own. A test on the kind here
         instead would be a branch a seventh kind could fall through. -->
    <FilterEqualiserBody
      v-if="spec.controls === 'equaliser' && props.block.equaliser"
      :eq="props.block.equaliser"
      :label="spec.label"
      @update="emit('update', { equaliser: $event })"
    />

    <FilterResponseBody
      v-else-if="spec.controls === 'response' && props.block.response"
      :response="props.block.response"
      :label="spec.label"
      :sample-rate-hz="props.sampleRateHz"
      @update="emit('update', { response: $event })"
    />

    <FilterConvolutionBody
      v-else-if="spec.controls === 'convolution' && props.block.convolution"
      :convolution="props.block.convolution"
      :label="spec.label"
      :sample-rate-hz="props.sampleRateHz"
      @update="emit('update', { convolution: $event })"
    />

    <template v-else-if="spec.controls === 'biquad'">
    <!-- Gated, because the two kinds that are not a shape take this same body and have no corner:
         a Frequency slider on a level would be a control that does nothing. -->
    <label v-if="spec.hasFrequency" class="tb-field">
      <span class="tb-field-row">
        <span>Frequency</span>
        <input
          type="text"
          class="tb-field-value w-[76px] rounded-md px-1 text-right"
          :style="{ background: 'var(--surface-control)' }"
          :value="drafts.show('frequency', formatFrequency(props.block.frequencyHz))"
          :aria-label="`${spec.label} frequency`"
          @input="drafts.type('frequency', $event)"
          @change="commitFrequency"
          @blur="commitFrequency"
        />
      </span>
      <input
        type="range"
        class="tb-range"
        min="0"
        :max="SLIDER_STEPS"
        step="1"
        :value="sliderFromFrequency(props.block.frequencyHz, props.sampleRateHz)"
        :aria-label="`${spec.label} frequency slider`"
        title="Logarithmic: every octave is the same distance, as on the chart"
        @input="setFrequencyFromSlider"
      />
    </label>

    <label v-if="spec.hasQ" class="tb-field mt-1">
      <span class="tb-field-row">
        <span>Q</span>
        <input
          type="text"
          class="tb-field-value w-[76px] rounded-md px-1 text-right"
          :style="{ background: 'var(--surface-control)' }"
          :value="drafts.show('q', formatQ(props.block.q))"
          :aria-label="`${spec.label} Q`"
          @input="drafts.type('q', $event)"
          @change="commitQ"
          @blur="commitQ"
        />
      </span>
      <input
        type="range"
        class="tb-range"
        min="0"
        :max="SLIDER_STEPS"
        step="1"
        :value="sliderFromQ(props.block.q)"
        :aria-label="`${spec.label} Q slider`"
        title="How wide. Logarithmic, because 0.5 to 2 is where almost every setting lives"
        @input="setQFromSlider"
      />
    </label>

    <label v-if="spec.hasGain" class="tb-field mt-1">
      <span class="tb-field-row">
        <span>Gain</span>
        <input
          type="text"
          class="tb-field-value w-[76px] rounded-md px-1 text-right"
          :style="{ background: 'var(--surface-control)' }"
          :value="drafts.show('gain', formatGain(props.block.gainDb))"
          :aria-label="`${spec.label} gain`"
          @input="drafts.type('gain', $event)"
          @change="commitGain"
          @blur="commitGain"
        />
      </span>
      <!-- Linear, because dB is already the perceptual scale, and 0 is a real stop on a 0.5 step. -->
      <input
        type="range"
        class="tb-range"
        :min="GAIN_RANGE_DB.min"
        :max="GAIN_RANGE_DB.max"
        :step="GAIN_RANGE_DB.step"
        :value="props.block.gainDb"
        :aria-label="`${spec.label} gain slider`"
        title="How far. Linear in dB, with 0 a stop of its own"
        @input="setGainFromSlider"
      />
      <!-- The centre of the travel, so flat is findable without reading the figure. -->
      <span class="relative block h-0">
        <span
          class="absolute h-[5px] w-px -translate-x-1/2"
          style="left: 50%; top: -3px; background: currentColor; opacity: 0.35"
          aria-hidden="true"
        ></span>
      </span>
    </label>

    <label v-if="spec.hasDelay" class="tb-field">
      <span class="tb-field-row">
        <span>Delay</span>
        <input
          type="text"
          class="tb-field-value w-[76px] rounded-md px-1 text-right"
          :style="{ background: 'var(--surface-control)' }"
          :value="drafts.show('delay', formatDelay(delaySeconds))"
          :aria-label="`${spec.label} time`"
          @input="drafts.type('delay', $event)"
          @change="commitDelay"
          @blur="commitDelay"
        />
      </span>
      <input
        type="range"
        class="tb-range"
        min="0"
        :max="SLIDER_STEPS"
        step="1"
        :value="sliderFromDelay(delaySeconds, props.sampleRateHz)"
        :aria-label="`${spec.label} time slider`"
        title="Logarithmic, over five decades: the bottom stop is one sample at this rate"
        @input="setDelayFromSlider"
      />
      <!-- Only where the two differ, which is only below the interpolating kernel's own reach --
           so this says what is applied rather than repeating what was asked for. -->
      <span v-if="realisedNote" class="mt-0.5 block text-[11px] text-neutral-500">
        Applied as {{ realisedNote }}: shorter than this rate can place between samples.
      </span>
    </label>

    <label v-if="spec.hasInvert" class="tb-check-row mt-1">
      <input v-model="invert" type="checkbox" class="tb-check" />
      <span>Invert</span>
      <span class="ml-auto text-[11px] text-neutral-500">180&deg;</span>
    </label>

    <div v-if="spec.hasOrder" class="tb-field mt-1">
      <span class="tb-field-row">
        <span>Order</span>
        <span class="tb-field-value">{{ props.block.order * 6 }} dB/oct</span>
      </span>
      <SegmentedToggle
        v-model="order"
        :options="orderOptions"
        :group-label="`${spec.label} order`"
      />
    </div>
    </template>
  </div>
</template>
