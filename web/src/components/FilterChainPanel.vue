<script setup lang="ts">
/**
 * The rail's way into the filter editor: what each chain adds up to, and a button that opens it.
 *
 * <p><b>The rail carries the summary and the dialog carries the controls</b>, which is the split the
 * external-gain popover and the measurement picker already use: a reader needs to see at a glance
 * whether a filter is in the path (a setting nobody remembers switching on is this feature's one
 * real hazard, the stored-gain lesson), and needs the width of a dialog to change one.</p>
 *
 * <p>Each position gets its own line whether or not it holds anything, so the panel does not change
 * height as chains come and go — the furniture rule — and a reader can see that three of the four
 * are empty rather than having to infer it from their absence.</p>
 */
import { computed, ref } from 'vue'
import CollapsibleSection from './CollapsibleSection.vue'
import FilterChainDialog from './FilterChainDialog.vue'
import { useStagedSampleRate } from '../composables/useStagedSampleRate'
import { chainSummary, FILTER_POSITIONS } from '../filters/chain'
import { useFilterChains } from '../filters/useFilterChains'

/**
 * The preview rate is read from the shared store rather than taken as a prop, which is
 * `GeneratorPanel`'s own reason: App.vue reads the staged rate through a method on a child ref,
 * which nothing can watch, so a panel that has to <em>react</em> to it reads the store. A filter is
 * only a filter at a stated rate — the corner ceiling is 0.45 fs and the whole curve moves with
 * it — so this panel cannot be handed a figure that goes stale.
 */
const { stagedSampleRateHz } = useStagedSampleRate()
const { chains, bypassAll } = useFilterChains()
const dialogOpen = ref(false)

const rows = computed(() =>
  FILTER_POSITIONS.map((spec) => {
    const blocks = chains.value[spec.position]
    const off = bypassAll.value[spec.position]
    const live = off ? 0 : blocks.filter((b) => !b.bypassed).length
    return {
      position: spec.position,
      label: spec.label,
      note: spec.note,
      applied: spec.applied,
      live,
      summary: chainSummary(blocks, off),
    }
  }),
)

// Split, because the two halves mean different things: an applied block changes every reading on
// the screen, and a preview block changes nothing at all.
const appliedCount = computed(() =>
  rows.value.filter((row) => row.applied).reduce((total, row) => total + row.live, 0),
)
const previewCount = computed(() =>
  rows.value.filter((row) => !row.applied).reduce((total, row) => total + row.live, 0),
)
</script>

<template>
  <CollapsibleSection
    title="Filter chain"
    size="xs"
    panel-id="filter-chain"
    hint="Biquad filters built as a chain of blocks, with a live response curve. The two generator chains are applied to the stimulus before it reaches the DAC and are saved with the measurement; the two analysis chains are drawn but not applied yet. No measurement run is ever filtered — a runner's generator carries no chain at all."
  >
    <ul class="flex flex-col gap-1">
      <li
        v-for="row in rows"
        :key="row.position"
        class="flex items-baseline justify-between gap-2 text-[12px]"
        :title="row.note"
      >
        <span class="shrink-0 text-neutral-500">{{ row.label }}</span>
        <span
          class="min-w-0 truncate text-right tabular-nums"
          :class="row.live > 0 ? 'font-medium' : 'text-neutral-400 dark:text-neutral-500'"
          >{{ row.summary }}</span
        >
      </li>
    </ul>

    <!-- State stays on screen; the explanation is on the header icon. This line is the former, and
         it counts the APPLIED blocks rather than every composed one: a reader needs to know that a
         filter is in the stimulus, which is the setting nobody remembers switching on. -->
    <p
      v-if="appliedCount > 0"
      class="mt-2 text-[11px] text-amber-700 dark:text-amber-400"
    >
      {{ appliedCount }} block{{ appliedCount === 1 ? '' : 's' }} in the stimulus. Levels and
      distortion are measured through {{ appliedCount === 1 ? 'it' : 'them' }}.
    </p>
    <p v-else class="mt-2 text-[11px] text-neutral-500">
      {{
        previewCount === 0
          ? 'Nothing filtered.'
          : `${previewCount} block${previewCount === 1 ? '' : 's'} composed on the analysis side, which is not filtered yet.`
      }}
    </p>

    <button type="button" class="btn-panel-accent mt-2" @click="dialogOpen = true">
      Edit filter chain
    </button>

    <FilterChainDialog
      :open="dialogOpen"
      :sample-rate-hz="stagedSampleRateHz"
      @close="dialogOpen = false"
    />
  </CollapsibleSection>
</template>
