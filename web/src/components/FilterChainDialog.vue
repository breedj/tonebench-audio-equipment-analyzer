<script setup lang="ts">
/**
 * The filter editor: a response curve above the patch that produces it.
 *
 * <p><b>The curve is a strip across the top and the canvas fills what is left</b> — which is one
 * decision rather than two. The requirement is that the response redraws <em>while</em> a slider is
 * dragged, so both have to be in view at once; and a slider now lives on a node <em>on</em> the
 * canvas, so the canvas needs the width and the height while the curve needs the width (its axis is
 * three decades of log frequency, which a 340 px column cannot carry). Beside each other, one of
 * them would be too narrow. This is also the shape a patch editor usually has: the picture above,
 * the patch below.</p>
 *
 * <p>Earlier it was a curve beside a 320 px column of cards, which is what the artboards showed —
 * the right answer while the editor <em>was</em> that column, and the card is unchanged in the move:
 * it is the node's body now.</p>
 *
 * <p><b>All four positions are applied, and they are not the same kind of thing — which the footer
 * says per position rather than once.</b> A generator patch is filtered into the stimulus before it
 * reaches the DAC: it changes what the DUT is driven with. An analysis patch is applied to the
 * capture before the FFT: it changes what every reading on the screen <i>is</i> — a low-pass takes
 * H3 down further than H2, so the THD figure reads low, and a notch on the fundamental leaves
 * nothing to measure against. That one is amber for the same reason the external gain is: a setting
 * nobody remembers switching on is this feature's real hazard.</p>
 */
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import FilterResponseChart from './FilterResponseChart.vue'
import Modal from './Modal.vue'
import PickerFigureWell from './PickerFigureWell.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import type { SegmentedOption } from '../panels/segmented'
import {
  chainSummary,
  FILTER_KINDS,
  FILTER_POSITIONS,
  kindFigurePath,
  kindSpec,
  maxFrequencyHz,
  type FilterPosition,
} from '../filters/chain'
import { kernelVersion } from '../filters/convolution'
import { blockResponder, patchResponder, validatePatch } from '../filters/graph'
import { useFilterChains } from '../filters/useFilterChains'

/**
 * Vue Flow and its four d3 packages are some 130 kB that most sessions never open, so the canvas is
 * loaded on demand — the same arrangement the decay surface's charting engine already has.
 */
const FilterPatchCanvas = defineAsyncComponent(() => import('./FilterPatchCanvas.vue'))

const props = defineProps<{
  open: boolean
  /** The rate the preview is computed at — a filter is only ever a filter at a stated rate. */
  sampleRateHz: number
}>()

const emit = defineEmits<{ close: [] }>()

const { chains, wires, bypassAll, selectedId, add, toggleAll, reset } = useFilterChains()

const position = ref<FilterPosition>('generatorLeft')
const view = ref<'magnitude' | 'phase'>('magnitude')

const blocks = computed(() => chains.value[position.value])
const patchWires = computed(() => wires.value[position.value])
const allOff = computed(() => bypassAll.value[position.value])
const positionSpec = computed(() => FILTER_POSITIONS.find((p) => p.position === position.value)!)
const isAnalysis = computed(() => position.value.startsWith('analysis'))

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

// Switching position is switching to a different patch, so a selection from the old one is not
// meaningful in the new one.
watch(position, () => {
  selectedId.value = null
})

const chainCurve = computed(
  // kernelVersion is read so a loaded impulse response's taps arriving redraws this: the kernel
  // cache is a plain Map on purpose (see convolution.ts), so that counter is the dependency.
  () => (
    kernelVersion.value,
    patchResponder(blocks.value, patchWires.value, props.sampleRateHz, allOff.value).responseAt
  ),
)

/**
 * The selected block alone — and it is drawn even when it is bypassed or the whole patch is, which
 * is the point of having it: a bypassed block's own curve is what a reader looks at before deciding
 * to switch it back on.
 */
const soloCurve = computed(() =>
  // kernelVersion for the reason chainCurve reads it.
  selected.value ? (kernelVersion.value, blockResponder(selected.value, props.sampleRateHz)) : null,
)

const soloLabel = computed(() =>
  selected.value ? `${kindSpec(selected.value.kind).label} alone` : 'Select a block',
)

const summary = computed(() => chainSummary(blocks.value, allOff.value, patchWires.value))

/**
 * What is wrong with the patch, if anything. It should never say anything — the canvas refuses the
 * gesture that would make a loop, rather than the patch — so this is the backstop, and it is on
 * screen because a patch the server would refuse has to say so before Run does.
 */
const problem = computed(() => validatePatch(blocks.value, patchWires.value))

/** What the two ends of the patch are, in this position's own words. */
const terminals = computed(() =>
  isAnalysis.value
    ? {
        source: 'ADC in',
        sink: 'Analysis',
        sourceNote: 'The capture, as the analyzer read it',
        sinkNote: 'What the FFT and every reading are computed from',
      }
    : {
        source: 'Generator',
        sink: 'DAC out',
        sourceNote: 'The stimulus, as the generator panel composed it',
        sinkNote: 'What reaches the DAC, and the DUT',
      },
)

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
    title="Filter patch"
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

    <!-- The height is asked for here and nowhere else, because `size="full"` is a WIDTH:
         `Modal` sizes to its content, so a body of `h-full` resolves against a parent that has no
         height of its own and the canvas comes out at zero — which is exactly what it did.

         The figure is the viewport less the chrome rather than a fraction of it, and the parts are
         measured rather than guessed: the user agent caps a dialog at `calc(100% - 38px)`, and the
         header, the position strip and the footer come to 178 px — 216 in all, so 220 leaves a
         little. A fraction instead (78vh, which this had first) fits a tall window and overflows a
         short one by whatever the cap took off, and `max-h-full` does NOT catch that: the body's
         own height depends on this element, so the percentage has nothing definite to resolve
         against. Measured at a 760 px window, where the body is 542 and this comes to 540. -->
    <div class="flex h-[calc(100vh-220px)] max-h-full min-h-0 flex-col gap-3 p-3">
      <!-- The curve, above the patch rather than beside it: it has to stay in view while a slider on
           a node is dragged, and its axis needs the full width to carry three decades. -->
      <section class="dialog-card flex h-[244px] shrink-0 flex-col gap-2 p-3">
        <div class="flex items-center gap-2">
          <h2 class="text-[13px] font-semibold">Response</h2>
          <span class="ml-auto"></span>
          <span class="flex items-center gap-1.5 text-[11px] text-neutral-500">
            <span
              class="h-[3px] w-4 rounded-full"
              style="background: var(--kind-violet-chip-fg)"
              aria-hidden="true"
            ></span>
            Whole patch
          </span>
          <span
            class="flex items-center gap-1.5 text-[11px] text-neutral-500"
            :class="selected ? '' : 'opacity-50'"
          >
            <span
              class="h-[2px] w-4 rounded-full"
              style="background: var(--kind-teal-chip-fg)"
              aria-hidden="true"
            ></span>
            {{ soloLabel }}
          </span>
          <div class="ml-3 w-[180px]">
            <SegmentedToggle v-model="view" :options="viewOptions" group-label="Response view" />
          </div>
        </div>
        <div class="min-h-0 flex-1">
          <FilterResponseChart
            :chain="chainCurve"
            :solo="soloCurve"
            :view="view"
            :sample-rate-hz="props.sampleRateHz"
          />
        </div>
      </section>

      <section class="dialog-card flex min-h-0 flex-1 flex-col gap-2 p-3">
        <div class="flex items-center gap-2">
          <h2 class="shrink-0 text-[13px] font-semibold">Patch</h2>

          <!-- The palette sits with the canvas, because that is where a block lands. -->
          <div class="ml-2 flex min-w-0 items-center gap-1.5">
            <button
              v-for="spec in FILTER_KINDS"
              :key="spec.kind"
              type="button"
              class="flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 py-1 pl-1 pr-2 text-left text-[12px] hover:border-[var(--kind-violet-chip-fg)] dark:border-neutral-700"
              :style="{ background: 'var(--surface-panel)' }"
              :title="`Add: ${spec.title}`"
              @click="addBlock(spec.kind)"
            >
              <PickerFigureWell tone="violet" size="xs">
                <svg width="28" height="14" viewBox="0 0 40 16" aria-hidden="true">
                  <path
                    :d="kindFigurePath(spec.kind, 40, 16)"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                </svg>
              </PickerFigureWell>
              <span class="truncate">{{ spec.label }}</span>
            </button>
          </div>

          <span class="ml-auto"></span>
          <span v-if="problem" class="truncate text-[11px] text-amber-700 dark:text-amber-400">{{
            problem
          }}</span>
          <span class="text-[11px] text-neutral-500">{{ ceilingNote }}</span>
          <button
            type="button"
            class="tb-segment shrink-0"
            :class="allOff ? 'tb-segment-on' : ''"
            :aria-pressed="allOff"
            title="Switch the whole patch out of the path, keeping every block and wire as it is"
            @click="toggleAll(position)"
          >
            Bypass all
          </button>
        </div>

        <!-- The canvas is always rendered, empty patch or not: it is where the two terminals
             say what this position's signal is, and a section that swapped a line of text for a
             canvas would change height the moment the first block landed. -->
        <div class="min-h-0 flex-1">
          <FilterPatchCanvas
            :position="position"
            :sample-rate-hz="props.sampleRateHz"
            :source-label="terminals.source"
            :sink-label="terminals.sink"
            :source-note="terminals.sourceNote"
            :sink-note="terminals.sinkNote"
          />
        </div>
      </section>
    </div>

    <template #footer>
      <span class="min-w-0 flex-1 truncate text-[12px] text-neutral-500" :title="summary">{{
        summary
      }}</span>
      <!-- Per position rather than one line for the dialog, because the two halves differ: a
           generator patch is filtered into the stimulus, and an analysis patch changes what every
           reading is. It says what the note beside the tabs does not -- that note already says
           where the patch is applied, so repeating it here would spend the footer on a second copy
           of one sentence. -->
      <span
        class="text-[11px]"
        :class="isAnalysis ? 'text-amber-700 dark:text-amber-400' : 'text-neutral-500'"
        >{{
          isAnalysis
            ? 'Changes what every reading is. Saved with this measurement; no measurement run is filtered.'
            : 'Saved with this measurement. No measurement run is ever filtered.'
        }}</span
      >
      <button type="button" class="btn-secondary" @click="reset(position)">Reset</button>
      <button type="button" class="btn-primary" @click="emit('close')">Done</button>
    </template>
  </Modal>
</template>
