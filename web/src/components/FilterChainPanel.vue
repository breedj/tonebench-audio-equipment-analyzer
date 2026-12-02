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
 * height as chains come and go — the furniture rule — and a reader can see that five of the six
 * are empty rather than having to infer it from their absence.</p>
 */
import { computed, ref } from 'vue'
import CollapsibleSection from './CollapsibleSection.vue'
import FilterChainDialog from './FilterChainDialog.vue'
import { useStagedSampleRate } from '../composables/useStagedSampleRate'
import type { FilterPositionGroup } from '../filters/chain'
import { ALL_FILTER_GROUPS, chainSummary, positionsInGroups } from '../filters/chain'
import { patchIsUnity } from '../filters/graph'
import { useFilterChains } from '../filters/useFilterChains'

/**
 * The preview rate is read from the shared store rather than taken as a prop, which is
 * `GeneratorPanel`'s own reason: App.vue reads the staged rate through a method on a child ref,
 * which nothing can watch, so a panel that has to <em>react</em> to it reads the store. A filter is
 * only a filter at a stated rate — the corner ceiling is 0.45 fs and the whole curve moves with
 * it — so this panel cannot be handed a figure that goes stale.
 */
const { stagedSampleRateHz } = useStagedSampleRate()
const props = withDefaults(
  defineProps<{
    /**
     * Which ends of the analyzer this screen has — both on the FFT screen, the generator alone
     * on the oscilloscope.
     *
     * <p>It narrows every part of this panel at once: the rows, the summary line, Bypass all and
     * the strip inside the dialog. One prop rather than four, because what it names is a property
     * of the <i>screen</i> rather than four separate opinions about it — see
     * <code>ALL_FILTER_GROUPS</code> for why the oscilloscope has one end and not two.</p>
     */
    groups?: readonly FilterPositionGroup[]
  }>(),
  { groups: () => ALL_FILTER_GROUPS },
)

const { chains, wires, bypassAll, droppedKinds, chainName, setAllBypassed } = useFilterChains()
const dialogOpen = ref(false)

const rows = computed(() =>
  positionsInGroups(props.groups).map((spec) => {
    const blocks = chains.value[spec.position]
    const patchWires = wires.value[spec.position]
    const off = bypassAll.value[spec.position]
    // Nothing is in the path unless something reaches the output, which is what makes a patch with
    // its last wire pulled read as "nothing filtered" rather than counting blocks that cannot be
    // heard. An unwired block beside a wired branch is still counted, which errs toward warning.
    const inThePath = !off && !patchIsUnity(blocks, patchWires)
    return {
      position: spec.position,
      label: spec.label,
      note: spec.note,
      applied: spec.applied,
      live: inThePath ? blocks.filter((b) => !b.bypassed).length : 0,
      summary: chainSummary(blocks, off, patchWires),
      // Which saved chain this position holds, and null the moment it has been edited into
      // something else -- see `chainName`, where that rule lives. Worth a place on the rail
      // because with several saved patches it is the one thing a reader cannot otherwise confirm
      // without opening the dialog, and it is provenance rather than a figure, so it reads before
      // the count rather than after it.
      saved: chainName(spec.position),
    }
  }),
)

/**
 * Split by stage, because the three do different things and only one of them changes the numbers.
 *
 * <p>A generator block changes what the DUT is driven with; a pass-through block changes what
 * reaches the amplifier; an analysis block changes what every reading on the screen <i>is</i>. The
 * analysis line wins when more than one is live, because it is the one a reader would otherwise be
 * wrong about: a THD figure taken through a low-pass is not the DUT's THD, and nothing else on
 * screen says so. The pass-through comes next, being a signal path somebody is listening to.</p>
 *
 * <p><b>The pass-through count was missing until 2026-12-02</b>, so a live insert patch read
 * "Nothing filtered" — the one state this line exists to rule out.</p>
 */
function liveIn(group: 'generator' | 'passthrough' | 'analysis'): number {
  return rows.value
    .filter((row) => row.position.startsWith(group))
    .reduce((total, row) => total + row.live, 0)
}
const analysisCount = computed(() => liveIn('analysis'))
const passthroughCount = computed(() => liveIn('passthrough'))
const generatorCount = computed(() => liveIn('generator'))

/**
 * The rail’s one switch for the whole feature, asked for 2026-11-24.
 *
 * <p><b>It bypasses rather than deletes</b>, which is the whole of what makes it worth having: a
 * patch is minutes of work and the question a reader has at the bench is "is this filter in the
 * path right now", which is exactly what the dialog’s per-position Bypass all answers one position
 * at a time. This is that for every position on the screen at once, so the comparison — with and
 * without — is one press rather than six and a dialog.</p>
 *
 * <p><b>Lit means bypassed</b>, as it does on a block’s own toggle and on the dialog’s button, so
 * the three cannot come to mean opposite things on one feature. It reads as "switched out".</p>
 */
const anyBlocks = computed(() => rows.value.some((row) => chains.value[row.position].length > 0))

/**
 * Whether anything is actually filtering, which is NOT `bypassAll` — a position can be live with
 * its blocks all individually bypassed, or with nothing wired to the output. `row.live` is already
 * that test (it reads `patchIsUnity`), so the button agrees with the summary beside it rather than
 * with a flag the summary may contradict.
 */
const anythingLive = computed(() => rows.value.some((row) => row.live > 0))

/** Bypassed when every position carries the flag, which is the state the press produces. */
const allBypassed = computed(() => rows.value.every((row) => bypassAll.value[row.position]))

/**
 * The header icon's explanation, which depends on which ends this screen has.
 *
 * <p>Computed rather than one paragraph covering both, because a screen with no analysis end would
 * otherwise be told what an analysis patch does to its readings — which on the oscilloscope is
 * nothing at all, there being no analysis patch to compose there.</p>
 */
const hint = computed(() => {
  const shared =
    'Filter blocks — biquads, a drawn response, a measured impulse, a level and a delay — wired ' +
    'as a patch on a canvas, with a live response curve. A junction sums, so ' +
    'a split and a sum need no block of their own — and two parallel branches of unity come to ' +
    '+6 dB. The generator patches are applied to the stimulus before it reaches the DAC.'
  const analysis = props.groups.includes('analysis')
    ? ' The analysis patches are applied to the capture before the FFT, so every level, THD and ' +
      'noise figure is of the filtered trace.'
    : ' This screen has no analysis patch: its capture is taken before the analysis pipeline, so ' +
      'there would be nothing for one to filter.'
  // The one position that is in the signal path rather than before a converter, so it is the one
  // whose sentence is about what reaches the DUT rather than about what is measured.
  const passthrough = props.groups.includes('passthrough')
    ? ' The pass-through patches are applied on the way through, from the input to the output: that ' +
      'is the analyzer used as an insert, and what they shape is what reaches the amplifier rather ' +
      'than any reading.'
    : ''
  return (
    shared +
    passthrough +
    analysis +
    ' Saved with the measurement. No measurement run is ever filtered — a sweep or a response ' +
    'measures through neither.'
  )
})
</script>

<template>
  <CollapsibleSection
    title="Filter patch"
    size="xs"
    panel-id="filter-chain"
    :hint="hint"
  >
    <ul class="flex flex-col gap-1">
      <li
        v-for="row in rows"
        :key="row.position"
        class="flex items-baseline justify-between gap-2 text-[12px]"
        :title="
          row.saved
            ? `${row.note} This patch is the saved chain ${row.saved}; editing it stops it being that one.`
            : row.note
        "
      >
        <span class="shrink-0 text-neutral-500">{{ row.label }}</span>
        <span
          class="min-w-0 truncate text-right tabular-nums"
          :class="row.live > 0 ? 'font-medium' : 'text-neutral-400 dark:text-neutral-500'"
          >{{ row.saved ? `${row.saved} · ${row.summary}` : row.summary }}</span
        >
      </li>
    </ul>

    <!-- State stays on screen; the explanation is on the header icon. This line is the former, and
         it counts the APPLIED blocks rather than every composed one: a reader needs to know that a
         filter is in the stimulus, which is the setting nobody remembers switching on. -->
    <p
      v-if="analysisCount > 0"
      class="mt-2 text-[11px] text-amber-700 dark:text-amber-400"
    >
      {{ analysisCount }} block{{ analysisCount === 1 ? '' : 's' }} on the analysis path: every
      level, THD and noise figure is of the filtered trace.
    </p>
    <p
      v-else-if="passthroughCount > 0"
      class="mt-2 text-[11px] text-amber-700 dark:text-amber-400"
    >
      {{ passthroughCount }} block{{ passthroughCount === 1 ? '' : 's' }} in the pass-through. What
      reaches the amplifier is filtered.
    </p>
    <p
      v-else-if="generatorCount > 0"
      class="mt-2 text-[11px] text-amber-700 dark:text-amber-400"
    >
      {{ generatorCount }} block{{ generatorCount === 1 ? '' : 's' }} in the stimulus. The DUT is
      driven through {{ generatorCount === 1 ? 'it' : 'them' }}.
    </p>
    <p v-else class="mt-2 text-[11px] text-neutral-500">Nothing filtered.</p>

    <!-- A stored block this build does not know, which only a file written by a NEWER one can hold.
         Its own line rather than folded into the counts above: those say what is being applied,
         and this says what is missing from them. Red rather than amber because the next save
         stores the chain WITHOUT it -- the loss is in the file from then on, not just on screen. -->
    <p
      v-if="droppedKinds.length > 0"
      class="mt-2 text-[11px] text-red-700 dark:text-red-400"
    >
      This measurement stores {{ droppedKinds.length === 1 ? 'a filter block' : 'filter blocks' }}
      this build does not know ({{ droppedKinds.join(', ') }}), so
      {{ droppedKinds.length === 1 ? 'it is' : 'they are' }} not drawn and not applied. Saving
      writes the chain without {{ droppedKinds.length === 1 ? 'it' : 'them' }}.
    </p>

    <div class="mt-2 flex items-center gap-2">
      <button type="button" class="btn-panel-accent min-w-0 flex-1" @click="dialogOpen = true">
        Edit filter patch
      </button>

      <!-- Disabled with nothing composed, rather than hidden: a control that comes and goes is one
           a reader has to find twice, and the furniture rule keeps this panel's height steady. -->
      <button
        type="button"
        class="tb-segment shrink-0"
        :class="allBypassed ? 'tb-segment-on' : ''"
        :disabled="!anyBlocks"
        :aria-pressed="allBypassed"
        :title="
          anyBlocks
            ? allBypassed
              ? 'Put every patch back in the path. Nothing was changed while they were out.'
              : 'Switch every patch out of the path, keeping every block and wire as it is'
            : 'Nothing is composed to switch'
        "
        @click="setAllBypassed(anythingLive, rows.map((row) => row.position))"
      >
        Bypass all
      </button>
    </div>

    <FilterChainDialog
      :open="dialogOpen"
      :sample-rate-hz="stagedSampleRateHz"
      :groups="props.groups"
      @close="dialogOpen = false"
    />
  </CollapsibleSection>
</template>
