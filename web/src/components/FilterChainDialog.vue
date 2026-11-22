<script setup lang="ts">
/**
 * The filter editor: a response curve beside the chain that produces it.
 *
 * <p><b>A dialog rather than a rail panel, and the curve is beside the chain rather than above
 * it</b> — those two are one decision. The requirement is that the response redraws <em>while</em>
 * a slider is dragged, which means both have to be in view at once; a 226 px rail cannot hold a
 * slider and a readable curve side by side, and those rails are already short of height (a section
 * was taken off the oscilloscope's on 2026-11-21 to buy some).</p>
 *
 * <p><b>Both halves are applied, and they are not the same kind of thing — which the footer says
 * per position rather than once.</b> A generator chain is filtered into the stimulus before it
 * reaches the DAC: it changes what the DUT is driven with. An analysis chain is applied to the
 * capture before the FFT: it changes what every reading on the screen <i>is</i> — a low-pass takes
 * H3 down further than H2, so the THD figure reads low, and a notch on the fundamental leaves
 * nothing to measure against. That one is amber for the same reason the external gain is: a
 * setting nobody remembers switching on is this feature's real hazard.</p>
 */
import { computed, ref, watch } from 'vue'
import FilterBlockCard from './FilterBlockCard.vue'
import FilterResponseChart from './FilterResponseChart.vue'
import Modal from './Modal.vue'
import PickerFigureWell from './PickerFigureWell.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import type { SegmentedOption } from '../panels/segmented'
import { sectionsFor } from '../filters/biquad'
import {
  chainSections,
  chainSummary,
  FILTER_KINDS,
  FILTER_POSITIONS,
  kindFigurePath,
  kindSpec,
  maxFrequencyHz,
  type FilterPosition,
} from '../filters/chain'
import { useFilterChains } from '../filters/useFilterChains'

const props = defineProps<{
  open: boolean
  /** The rate the preview is computed at — a filter is only ever a filter at a stated rate. */
  sampleRateHz: number
}>()

const emit = defineEmits<{ close: [] }>()

const { chains, bypassAll, add, remove, update, toggle, toggleAll, reset } = useFilterChains()

const position = ref<FilterPosition>('generatorLeft')
const selectedId = ref<number | null>(null)
const view = ref<'magnitude' | 'phase'>('magnitude')

const blocks = computed(() => chains.value[position.value])
const allOff = computed(() => bypassAll.value[position.value])
const positionSpec = computed(() => FILTER_POSITIONS.find((p) => p.position === position.value)!)

const positionOptions = computed<SegmentedOption<FilterPosition>[]>(() =>
  FILTER_POSITIONS.map((spec) => ({ value: spec.position, label: spec.label, title: spec.note })),
)

const viewOptions: SegmentedOption<'magnitude' | 'phase'>[] = [
  { value: 'magnitude', label: 'Magnitude', title: 'Level against frequency, in dB' },
  { value: 'phase', label: 'Phase', title: 'Phase against frequency, wrapped into ±180°' },
]

/**
 * The selected block, or null. Chosen by id rather than by index so it survives a removal above it,
 * and cleared when the block it names has gone — a selection pointing at nothing would draw the
 * teal curve from a block the reader can no longer see.
 */
const selected = computed(() => blocks.value.find((b) => b.id === selectedId.value) ?? null)

watch([blocks, selectedId], () => {
  if (selectedId.value !== null && !blocks.value.some((b) => b.id === selectedId.value)) {
    selectedId.value = null
  }
})

// Switching position is switching to a different chain, so a selection from the old one is not
// meaningful in the new one.
watch(position, () => {
  selectedId.value = null
})

const chainCurve = computed(() => chainSections(blocks.value, props.sampleRateHz, allOff.value))

/**
 * The selected block alone — and it is drawn even when it is bypassed or the whole chain is, which
 * is the point of having it: a bypassed block's own curve is what a reader looks at before deciding
 * to switch it back on.
 */
const soloCurve = computed(() =>
  selected.value ? sectionsFor(selected.value, props.sampleRateHz) : null,
)

const soloLabel = computed(() =>
  selected.value ? `${kindSpec(selected.value.kind).label} alone` : 'Select a block',
)

const summary = computed(() => chainSummary(blocks.value, allOff.value))

function addBlock(kind: Parameters<typeof add>[1]) {
  selectedId.value = add(position.value, kind, props.sampleRateHz).id
}

const ceilingNote = computed(
  () => `Preview at ${(props.sampleRateHz / 1000).toFixed(0)} kS/s · corners up to ${
    maxFrequencyHz(props.sampleRateHz) >= 1000
      ? `${(maxFrequencyHz(props.sampleRateHz) / 1000).toFixed(1)} kHz`
      : `${maxFrequencyHz(props.sampleRateHz).toFixed(0)} Hz`
  }`,
)
</script>

<template>
  <Modal
    :open="props.open"
    title="Filter chain"
    icon="sliders"
    tone="violet"
    size="full"
    ground
    flush
    @close="emit('close')"
  >
    <template #under-header>
      <div class="flex items-center gap-3 px-4 py-2">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Position</span>
        <div class="w-[380px]">
          <SegmentedToggle v-model="position" :options="positionOptions" group-label="Filter position" />
        </div>
        <span class="text-[12px] text-neutral-500">{{ positionSpec.note }}</span>
      </div>
    </template>

    <div class="flex gap-3 p-3" style="min-height: 0">
      <!-- The curve, beside the chain rather than above it: it has to stay in view while a slider
           is dragged, which is the whole requirement this layout answers. -->
      <section class="dialog-card flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div class="flex items-center gap-2">
          <h2 class="text-[13px] font-semibold">Response</h2>
          <span class="ml-auto"></span>
          <div class="w-[180px]">
            <SegmentedToggle v-model="view" :options="viewOptions" group-label="Response view" />
          </div>
        </div>
        <div class="min-h-[320px] flex-1">
          <FilterResponseChart
            :chain="chainCurve"
            :solo="soloCurve"
            :view="view"
            :sample-rate-hz="props.sampleRateHz"
          />
        </div>
        <div class="flex items-center gap-4 text-[11px] text-neutral-500">
          <span class="flex items-center gap-1.5">
            <span
              class="h-[3px] w-4 rounded-full"
              style="background: var(--kind-violet-chip-fg)"
              aria-hidden="true"
            ></span>
            Whole chain
          </span>
          <span class="flex items-center gap-1.5" :class="selected ? '' : 'opacity-50'">
            <span
              class="h-[2px] w-4 rounded-full"
              style="background: var(--kind-teal-chip-fg)"
              aria-hidden="true"
            ></span>
            {{ soloLabel }}
          </span>
          <span class="ml-auto"></span>
          <span>{{ ceilingNote }}</span>
        </div>
      </section>

      <section class="dialog-card flex w-[320px] shrink-0 flex-col gap-2 overflow-y-auto p-3">
        <div class="flex items-center gap-2">
          <h2 class="text-[13px] font-semibold">Chain</h2>
          <span class="ml-auto"></span>
          <button
            type="button"
            class="tb-segment"
            :class="allOff ? 'tb-segment-on' : ''"
            :aria-pressed="allOff"
            title="Switch the whole chain out of the path, keeping every block as it is"
            @click="toggleAll(position)"
          >
            Bypass all
          </button>
        </div>

        <p v-if="blocks.length === 0" class="py-6 text-center text-[12px] text-neutral-500">
          Nothing in this chain yet. Add a block below.
        </p>

        <FilterBlockCard
          v-for="(block, i) in blocks"
          :key="block.id"
          :block="block"
          :index="i + 1"
          :selected="block.id === selectedId"
          :sample-rate-hz="props.sampleRateHz"
          @select="selectedId = block.id === selectedId ? null : block.id"
          @toggle="toggle(position, block.id)"
          @remove="remove(position, block.id)"
          @update="update(position, block.id, $event)"
        />

        <div class="mt-1">
          <span class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500"
            >Add a block</span
          >
          <div class="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              v-for="spec in FILTER_KINDS"
              :key="spec.kind"
              type="button"
              class="flex items-center gap-2 rounded-lg border border-neutral-200 p-1.5 text-left text-[12px] hover:border-[var(--kind-violet-chip-fg)] dark:border-neutral-700"
              :style="{ background: 'var(--surface-panel)' }"
              :title="spec.title"
              @click="addBlock(spec.kind)"
            >
              <PickerFigureWell tone="violet" size="sm">
                <svg width="40" height="16" viewBox="0 0 40 16" aria-hidden="true">
                  <path
                    :d="kindFigurePath(spec.kind, 40, 16)"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.6"
                    stroke-linejoin="round"
                  />
                </svg>
              </PickerFigureWell>
              <span class="min-w-0 truncate">{{ spec.label }}</span>
            </button>
          </div>
        </div>
      </section>
    </div>

    <template #footer>
      <span class="min-w-0 flex-1 truncate text-[12px] text-neutral-500" :title="summary">{{
        summary
      }}</span>
      <!-- Per position rather than one line for the dialog, because the two halves differ: a
           generator chain is filtered into the stimulus and stored with the measurement, and an
           analysis chain is still only drawn. It says what the note beside the tabs does not --
           that note already says where the chain is applied, so repeating it here would spend the
           footer on a second copy of one sentence. -->
      <span
        class="text-[11px]"
        :class="
          positionSpec.position.startsWith('analysis')
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-neutral-500'
        "
        >{{
          positionSpec.position.startsWith('analysis')
            ? 'Changes what every reading is. Saved with this measurement; no measurement run is filtered.'
            : 'Saved with this measurement. No measurement run is ever filtered.'
        }}</span
      >
      <button type="button" class="btn-secondary" @click="reset(position)">Reset</button>
      <button type="button" class="btn-primary" @click="emit('close')">Done</button>
    </template>
  </Modal>
</template>
