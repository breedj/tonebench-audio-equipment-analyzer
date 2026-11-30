<script setup lang="ts">
/**
 * One readout on the FFT screen's one-strip header — Joost's "A · one strip" mockup of 2026-11-28,
 * where the status bar, the metric tiles and the chart's own header collapse into a single 46 px
 * row at the top of the chart card. A tile that was a 66 px box with a label over a large number
 * becomes a 30 px chip with the label and the number side by side.
 *
 * <p>**It is one line and stays one line**, and that is the whole constraint the shape is built
 * around: the row has a fixed height, so a chip that could grow would take it with it. A value of
 * several lines — which today is only the Gen summary, one line per tone — shows its first line and
 * a `+N` marker, with the whole of it on the chip's own tooltip. That is `splitTileLines`' own rule
 * (a summary may not grow without bound) answered in the shape a strip allows: the tile could
 * afford a disclosure control that expands in place, and a chip cannot.</p>
 *
 * <p>The accent is a 3 px left border rather than the mockup's inset shadow, because that is how
 * every other readout in this app has carried its channel since the tiles were drawn, and the two
 * ways of saying it must not both be in the codebase. Gen is violet (the generator's own colour
 * here, where the mockup draws it slate), L blue and R orange — the trace colours, so a chip ties
 * back to a curve without being read.</p>
 */
import { computed } from 'vue'
import { NOT_APPLICABLE, splitTileLines } from '../metrics'

const props = defineProps<{
  /** Which readout this is: the channel-independent generator summary, or one channel's figure. */
  accent: 'gen' | 'left' | 'right'
  /** The short name, set in the accent's own colour: "Gen", "L · THD %". */
  label: string
  /** The figure. May carry several lines; only the first is drawn — see the note above. */
  value: string
  /** How the figure was integrated ("A", "A+U1, hum excl."), where that applies. See MetricTile.qualifier. */
  qualifier?: string
  /** The band it was integrated over, for the tooltip — there is no room for it on the chip. */
  band?: string
  /** Why this reads n/a rather than a number. See MetricTile.caveat. */
  caveat?: string
  /**
   * Something is wrong with the figure although it has one — today, the analysis locking onto a peak
   * other than the tone being played. See MetricTile.warning.
   *
   * <p>Marked the way the harmonics table marks a displaced row: the figure in amber with a `*`
   * after it, and the sentence on the chip's own tooltip. One idiom for "this number is real but it
   * is about something else", in both places that can say it.</p>
   */
  warning?: string
  /** What the × removes, for its accessible name. */
  removeLabel: string
}>()

defineEmits<{ remove: [] }>()

const ACCENTS = {
  gen: { border: 'border-l-violet-500 dark:border-l-violet-400', text: 'text-violet-600 dark:text-violet-400' },
  left: { border: 'border-l-blue-500 dark:border-l-blue-400', text: 'text-blue-600 dark:text-blue-400' },
  right: { border: 'border-l-orange-500 dark:border-l-orange-400', text: 'text-orange-600 dark:text-orange-400' },
} as const

const look = computed(() => ACCENTS[props.accent])
const split = computed(() => splitTileLines(props.value, 1))

/** Everything the chip cannot show: the lines past the first, the band, and why it reads n/a. */
const tooltip = computed(() => {
  const parts = [`${props.label}: ${props.caveat ? NOT_APPLICABLE : props.value}`]
  if (props.caveat) parts.push(`Not applicable — ${props.caveat}.`)
  // Before the weighting and the band, which qualify a figure that is right; this says it is not.
  if (props.warning) parts.push(props.warning)
  if (props.qualifier) parts.push(`Weighted: ${props.qualifier}`)
  if (props.band) parts.push(props.band)
  return parts.join('\n')
})
</script>

<template>
  <span
    class="inline-flex h-[30px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-l-[3px] border-neutral-200 bg-[var(--surface-control)] pl-2 pr-1 dark:border-neutral-800"
    :class="look.border"
    :title="tooltip"
  >
    <span class="text-[11px] font-semibold" :class="look.text">{{ label }}</span>
    <span
      v-if="qualifier"
      class="rounded bg-amber-100 px-1 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
      >{{ qualifier }}</span
    >
    <span v-if="caveat" class="font-mono text-[13px] font-semibold italic text-neutral-400 dark:text-neutral-500">{{
      NOT_APPLICABLE
    }}</span>
    <span
      v-else
      class="font-mono text-[13px] font-semibold"
      :class="warning ? 'text-amber-600 dark:text-amber-500' : 'text-neutral-900 dark:text-neutral-100'"
      >{{ split.head }}<span v-if="warning">&nbsp;*</span></span
    >
    <!-- The lines a one-line chip cannot show. A count rather than a bare ellipsis, for the reason
         splitTileLines gives: six tones and sixty are the same ellipsis and only one of them is
         worth opening — and here the way to open it is the tooltip, which carries all of them. -->
    <span v-if="split.hidden > 0" class="text-[10px] font-medium text-neutral-400 dark:text-neutral-500"
      >+{{ split.hidden }}</span
    >
    <button
      type="button"
      class="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded text-neutral-300 hover:text-red-500 dark:text-neutral-600 dark:hover:text-red-400"
      title="Remove this readout"
      :aria-label="`Remove ${removeLabel}`"
      @click="$emit('remove')"
    >
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </button>
  </span>
</template>
