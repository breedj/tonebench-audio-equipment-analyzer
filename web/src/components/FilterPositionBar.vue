<script setup lang="ts">
/**
 * The strip at the top of the filter editor: which of the six positions is being composed.
 *
 * <p><b>One strip rather than a stage apiece</b> — the published design's "B · One strip", asked
 * for 2026-11-29 after the three-stage row came out cramped: at six positions each carrying a
 * badge and the word <em>Left</em> or <em>Right</em>, the arrows between the stages had nowhere to
 * go and sat against the blocks either side of them. The arrows are <b>real items in the row</b>
 * now rather than something drawn between two separate controls, which is the whole of the fix:
 * they are laid out, so they cannot collide with what they point at.</p>
 *
 * <p><b>What that costs is the two words, and the line under the strip is what pays it back.</b>
 * A button is its channel badge and nothing else, so the breadcrumb beneath — <code>Generator ·
 * Left</code> — is the one place the channel is written out at all. That is also why the badge of
 * an unselected position is dimmed to 0.55 rather than the design's 0.45: the letter is no longer
 * a decoration beside a word, it <em>is</em> the name.</p>
 *
 * <p><b>The stage figure is the other half of it.</b> With the row this dense a stage has to be
 * found at a glance rather than read, so each carries its own glyph and its own hue — a sine wave
 * in blue for the generator, a line with an arrow at each end in teal for the insert, a bank of
 * bars in green for the analysis. Both come off <see>FILTER_POSITION_GROUPS</see>, so a stage
 * cannot be added without them.</p>
 *
 * <p><b>The dot is the half that cannot be got any other way.</b> It marks a position that holds
 * blocks, so a patch on the channel you are not looking at is visible without switching to it —
 * and switching is the only thing that would otherwise reveal it, which is a gesture nobody makes
 * on a position they believe is empty. The key beside the breadcrumb says what it means.</p>
 *
 * <p>Its own component rather than markup in the dialog because the arithmetic beneath it is
 * worth a test, and nothing in a `.vue` is testable here.</p>
 */
import { computed, nextTick, ref } from 'vue'
import {
  ALL_FILTER_GROUPS,
  CHANNEL_INK,
  channelLetter,
  FILTER_POSITION_GROUPS,
  FILTER_POSITIONS,
  positionsInGroup,
  positionToneColor,
  positionToneTint,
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
     * <p>All three on the FFT screen; the generator alone on the oscilloscope, whose capture is
     * taken before the pipeline and so has nothing an analysis patch could filter. With one group
     * no chevron is drawn either, there being no second stage for it to point at.</p>
     */
    groups?: readonly FilterPositionGroup[]
  }>(),
  { groups: () => ALL_FILTER_GROUPS },
)

const shownGroups = computed(() =>
  FILTER_POSITION_GROUPS.filter((group) => props.groups.includes(group.group)),
)

/**
 * Which stage holds the selection — what tints a stage's well and inks its name.
 *
 * <p>The selected button already says which position; this says which <em>stage</em>, which is the
 * thing a reader is choosing by and the reason the six are drawn as three pairs at all.</p>
 */
const selectedGroup = computed(
  () => FILTER_POSITIONS.find((spec) => spec.position === position.value)?.group,
)

/** Every position this strip offers, in the order it draws them — the order the arrow keys walk. */
const shownPositions = computed(() =>
  shownGroups.value.flatMap((group) => positionsInGroup(group.group).map((spec) => spec.position)),
)

const strip = ref<HTMLElement | null>(null)

/**
 * The arrow keys, as a radiogroup answers them (2026-12-02): one Tab stop for the whole strip —
 * the selected button, the rest being `tabindex="-1"` — and the arrows moving the selection and the
 * focus together, wrapping at either end; Home and End go to the first and the last. Before this
 * each of the six was its own Tab stop and the arrows did nothing.
 */
function onStripKey(event: KeyboardEvent): void {
  const order = shownPositions.value
  const at = order.indexOf(position.value)
  if (at < 0) return

  let next: number
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (at + 1) % order.length
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (at - 1 + order.length) % order.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = order.length - 1
  else return

  event.preventDefault()
  position.value = order[next]
  void nextTick(() =>
    strip.value?.querySelector<HTMLElement>(`[data-position="${order[next]}"]`)?.focus(),
  )
}
</script>

<template>
  <div class="flex items-center gap-2.5">
    <span
      class="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-neutral-500"
    >
      Signal path
    </span>

    <!-- One radiogroup over all six, not one per stage: it is one choice of six, and the chevrons
         between the stages are part of the same control rather than something laid over it. -->
    <div
      ref="strip"
      role="radiogroup"
      aria-label="Filter position"
      class="tb-segment-track flex items-center"
      @keydown="onStripKey"
    >
      <template v-for="(group, index) in shownGroups" :key="group.group">
        <!-- The chevron, between stages and nowhere else: it says the signal goes out, may come
             back through, and is then analysed, which is the one thing the six names do not. -->
        <svg
          v-if="index > 0"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          class="shrink-0 text-neutral-300 dark:text-neutral-600"
          aria-hidden="true"
        >
          <path
            d="M9 6l6 6-6 6"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
          />
        </svg>

        <div
          class="flex items-center gap-1.5 rounded-lg py-[1px] pl-2.5 pr-2"
          :style="
            selectedGroup === group.group ? { background: positionToneTint(group.tone) } : undefined
          "
        >
          <span
            class="inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap text-[12.5px] font-semibold"
            :style="
              selectedGroup === group.group
                ? { color: positionToneColor(group.tone) }
                : undefined
            "
            :class="selectedGroup === group.group ? undefined : 'text-neutral-500'"
            :title="group.note"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              class="shrink-0"
              :style="{ color: positionToneColor(group.tone) }"
              aria-hidden="true"
            >
              <path
                :d="group.figure"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            {{ group.label }}
          </span>

          <button
            v-for="spec in positionsInGroup(group.group)"
            :key="spec.position"
            type="button"
            role="radio"
            :data-position="spec.position"
            :tabindex="position === spec.position ? 0 : -1"
            :aria-checked="position === spec.position"
            :aria-label="`${group.label} ${spec.channel} channel${props.filled.has(spec.position) ? ', has a patch' : ''}`"
            :title="`${group.label} · ${spec.channel === 'left' ? 'Left' : 'Right'} — ${spec.note}`"
            class="flex h-[30px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-md transition-colors"
            :style="
              position === spec.position
                ? {
                    background: 'var(--segment-selected-bg)',
                    boxShadow: 'var(--segment-selected-shadow)',
                  }
                : undefined
            "
            @click="position = spec.position"
          >
            <!-- The channel as a badge in its own trace colour, dimmed when not selected. With the
                 words gone this letter is the whole of the name, which is why it is dimmed rather
                 than faded right down. -->
            <span
              class="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-[11px] font-bold text-white"
              :style="{
                background: CHANNEL_INK[spec.channel],
                opacity: position === spec.position ? 1 : 0.55,
              }"
              aria-hidden="true"
            >
              {{ channelLetter(spec.channel) }}
            </span>
            <!-- Holds blocks. Drawn for every filled position, selected or not: a patch you are
                 not looking at is exactly the one worth knowing about. Its place is kept when it
                 is not drawn, so a dot appearing cannot shift the row it is in. -->
            <span
              class="h-[5px] w-[5px] shrink-0 rounded-full"
              :style="{
                background: props.filled.has(spec.position)
                  ? 'var(--kind-violet-chip-fg)'
                  : 'transparent',
              }"
              aria-hidden="true"
            ></span>
          </button>
        </div>
      </template>
    </div>
  </div>
</template>
