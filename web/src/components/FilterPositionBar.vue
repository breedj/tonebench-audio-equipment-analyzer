<script setup lang="ts">
/**
 * The strip at the top of the filter editor: which of the four positions is being composed.
 *
 * <p><b>Two groups rather than four flat segments</b>, to the published design. The four positions
 * are a 2 × 2 and the flat row could only say which was selected; what a reader has to get right
 * before composing anything is that the two on the left change <em>what the DUT is driven with</em>
 * and the two on the right change <em>what every reading is</em>. Grouping says it, the arrow
 * between them says which order the signal goes in, and the line at the end says what the selected
 * group does.</p>
 *
 * <p><b>The dot is the half that cannot be got any other way.</b> It marks a position that holds
 * blocks, so a patch on the channel you are not looking at is visible without switching to it —
 * and switching is the only thing that would otherwise reveal it, which is a gesture nobody makes
 * on a position they believe is empty.</p>
 *
 * <p>Its own component rather than markup in the dialog because the arithmetic beneath it is
 * worth a test, and nothing in a `.vue` is testable here.</p>
 */
import { computed } from 'vue'
import {
  ALL_FILTER_GROUPS,
  CHANNEL_INK,
  channelLetter,
  FILTER_POSITION_GROUPS,
  positionsInGroup,
  type FilterPosition,
  type FilterPositionGroup,
} from '../filters/chain'

const position = defineModel<FilterPosition>({ required: true })

const props = withDefaults(
  defineProps<{
    /** Which positions hold at least one block — what the dot is drawn from. */
    filled: ReadonlySet<FilterPosition>
    /**
     * Which ends of the analyzer this screen has.
     *
     * <p>Both on the FFT screen; the generator alone on the oscilloscope, whose capture is taken
     * before the pipeline and so has nothing an analysis patch could filter. With one group the
     * arrow between them is not drawn either, there being no second end for it to point at.</p>
     */
    groups?: readonly FilterPositionGroup[]
  }>(),
  { groups: () => ALL_FILTER_GROUPS },
)

const shownGroups = computed(() =>
  FILTER_POSITION_GROUPS.filter((group) => props.groups.includes(group.group)),
)

/** The selected group's own line, which is what the strip has room to say. */
defineExpose({})
</script>

<template>
  <div class="flex items-center gap-3">
    <template v-for="(group, index) in shownGroups" :key="group.group">
      <!-- The arrow, between the two groups and nowhere else: it says the signal goes out and
           comes back, which is the one thing the four names do not. -->
      <svg
        v-if="index > 0"
        width="34"
        height="12"
        viewBox="0 0 34 12"
        class="shrink-0 text-neutral-300 dark:text-neutral-600"
        aria-hidden="true"
      >
        <path
          d="M1 6h29M25 2l5 4-5 4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>

      <div class="flex items-center gap-2">
        <span
          class="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-neutral-500"
        >
          {{ group.label }}
        </span>

        <div
          role="radiogroup"
          :aria-label="`${group.label} filter position`"
          class="flex items-center gap-0.5 rounded-lg border border-neutral-200 p-[3px] dark:border-neutral-700"
          :style="{ background: 'var(--surface-control)' }"
        >
          <button
            v-for="spec in positionsInGroup(group.group)"
            :key="spec.position"
            type="button"
            role="radio"
            :aria-checked="position === spec.position"
            :title="spec.note"
            class="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] transition-colors"
            :class="
              position === spec.position
                ? 'font-semibold text-neutral-900 shadow-sm dark:text-neutral-100'
                : 'font-medium text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
            "
            :style="
              position === spec.position ? { background: 'var(--surface-panel)' } : undefined
            "
            @click="position = spec.position"
          >
            <!-- The channel as a badge in its own trace colour, dimmed when not selected: it is
                 the one part of the label a reader matches against the chart. -->
            <span
              class="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] text-[10.5px] font-bold text-white"
              :style="{
                background: CHANNEL_INK[spec.channel],
                opacity: position === spec.position ? 1 : 0.55,
              }"
              aria-hidden="true"
            >
              {{ channelLetter(spec.channel) }}
            </span>
            <span>{{ channelLetter(spec.channel) === 'L' ? 'Left' : 'Right' }}</span>
            <!-- Holds blocks. Drawn for every filled position, selected or not: a patch you are
                 not looking at is exactly the one worth knowing about. -->
            <span
              v-if="props.filled.has(spec.position)"
              class="h-1.5 w-1.5 shrink-0 rounded-full"
              style="background: var(--kind-violet-chip-fg)"
              :title="`${spec.label} holds a patch`"
            ></span>
          </button>
        </div>
      </div>
    </template>
  </div>
</template>
