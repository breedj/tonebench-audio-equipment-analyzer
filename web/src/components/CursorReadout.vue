<script setup lang="ts">
/**
 * The cursor readout the response charts share — the 2026-12-06 design's table, one row per curve
 * with its figures side by side, in either of its two forms:
 *
 * <ul>
 *   <li><b>floating</b>: a card over the plot beside the cursor line, which the chart positions
 *   (`charts/cursorReadout.ts` decides which side); nothing reflows;</li>
 *   <li><b>docked</b>: the body of a fixed column beside the plot, always the same width filled or
 *   not, so the chart is never resized by the pointer entering it.</li>
 * </ul>
 *
 * <p>The chart owns the cursor, the pin and where the card sits; this draws what it is handed. The
 * pin button is the way out of a pin as much as the way in — the click that pins is on the plot.</p>
 */
import type { ReadoutColumn, ReadoutRow } from '../charts/cursorReadout'

const props = withDefaults(defineProps<{
  variant: 'floating' | 'docked'
  /** The cursor's frequency, already formatted; null when there is no cursor. */
  freqLabel: string | null
  pinned: boolean
  /** Whether pinning means anything here: a chart whose parent does not keep a pin shows no button. */
  canPin: boolean
  columns: ReadoutColumn[]
  rows: ReadoutRow[]
  /** What the docked column says while there is no cursor. */
  emptyText?: string
  /** The grey line at the foot of the card or column. */
  footnote?: string
  /**
   * Whether the docked header carries the fold button. Off where the column holds more than the
   * readout and its own header already offers the fold (the Nyquist and Nichols column).
   */
  collapsible?: boolean
  /** The floating card's width in px: 270 for two or three figures, more where a row carries four. */
  cardWidth?: number
}>(), { collapsible: true, cardWidth: 270 })

const emit = defineEmits<{
  togglePin: []
  collapse: []
}>()

function cellClass(tone: string | undefined): string {
  if (tone === 'phase') return 'text-violet-700 dark:text-violet-300'
  if (tone === 'muted') return 'text-neutral-400 dark:text-neutral-500'
  return 'font-semibold text-neutral-900 dark:text-neutral-50'
}
</script>

<template>
  <div
    :class="
      props.variant === 'floating'
        ? 'readout-card flex flex-col gap-1.5 rounded-xl border px-2.5 pb-2 pt-2.5'
        : 'flex h-full flex-col gap-2 p-3'
    "
    :style="props.variant === 'floating' ? { width: `${props.cardWidth}px` } : undefined"
    role="status"
    aria-live="off"
  >
    <!-- Header: the frequency, and the pin. Docked, it also names the column and offers to fold it. -->
    <div class="flex items-center gap-2" :class="props.variant === 'floating' ? 'px-1.5' : ''">
      <span
        v-if="props.variant === 'docked'"
        class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-500 dark:text-neutral-400"
      >
        Cursor
      </span>
      <span
        class="font-mono font-semibold text-neutral-900 dark:text-neutral-50"
        :class="props.variant === 'floating' ? 'text-[14px]' : 'text-[15px]'"
      >
        {{ props.freqLabel ?? '' }}
      </span>
      <span class="flex-1"></span>

      <template v-if="props.canPin && props.freqLabel">
        <button
          v-if="props.variant === 'floating'"
          type="button"
          class="readout-pin flex size-[26px] items-center justify-center rounded-[7px] border"
          :class="props.pinned ? 'readout-pin-on' : ''"
          :aria-pressed="props.pinned"
          :aria-label="props.pinned ? 'Release the pinned readout' : 'Pin the readout'"
          :title="props.pinned ? 'Pinned: hovering no longer moves it. Click to release.' : 'Pin the readout at this frequency.'"
          @click="emit('togglePin')"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 17v5M8 3h8l-1 6 3 3H6l3-3z" />
          </svg>
        </button>
        <button
          v-else-if="props.pinned"
          type="button"
          class="inline-flex h-[22px] items-center gap-1 rounded-full bg-blue-50 px-2 text-[11px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
          title="Held at this frequency; hovering the chart no longer moves it. Click to release."
          @click="emit('togglePin')"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 17v5M8 3h8l-1 6 3 3H6l3-3z" />
          </svg>
          pinned
        </button>
      </template>

      <button
        v-if="props.variant === 'docked' && props.collapsible"
        type="button"
        class="flex size-6 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        aria-label="Collapse the side column"
        title="Fold this column away, giving its width to the chart."
        @click="emit('collapse')"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
    </div>

    <table v-if="props.freqLabel && props.rows.length > 0" class="w-full border-collapse">
      <thead>
        <tr class="text-left text-[10.5px] text-neutral-400 dark:text-neutral-500">
          <!-- The figures are `w-px`: each column takes its own width and the names take the rest.
               Left to the table, the spare width went to the figures and a name read "M…". -->
          <th class="px-1.5 py-0.5 font-semibold">Trace</th>
          <th
            v-for="column in props.columns"
            :key="column.key"
            class="w-px whitespace-nowrap px-1.5 py-0.5 text-right font-semibold"
            :title="column.title"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in props.rows"
          :key="row.key"
          :class="row.separated ? 'border-t border-neutral-200 dark:border-neutral-700' : ''"
        >
          <td class="max-w-0 px-1.5" :class="row.separated ? 'pb-0.5 pt-1.5' : 'py-[3px]'">
            <span class="inline-flex max-w-full items-center gap-[7px]">
              <svg v-if="row.dashed" class="shrink-0" width="22" height="8" aria-hidden="true">
                <path d="M1 4h20" :stroke="row.color" stroke-width="2.4" stroke-dasharray="5 3" />
              </svg>
              <span v-else class="inline-block h-[3px] w-3.5 shrink-0 rounded-sm" :style="{ backgroundColor: row.color }"></span>
              <span class="truncate text-[12.5px] text-neutral-800 dark:text-neutral-100" :title="row.title ?? row.name">{{ row.name }}</span>
            </span>
          </td>
          <td
            v-for="(cell, i) in row.cells"
            :key="i"
            class="w-px whitespace-nowrap px-1.5 text-right font-mono text-[12.5px] tabular-nums"
            :class="[cellClass(cell.tone), row.separated ? 'pb-0.5 pt-1.5' : 'py-[3px]']"
          >
            {{ cell.text }}
          </td>
        </tr>
      </tbody>
    </table>

    <p
      v-else-if="props.variant === 'docked'"
      class="text-xs text-neutral-500 dark:text-neutral-400"
    >
      {{ props.emptyText ?? 'Hover the plot for values at a frequency.' }}
    </p>

    <slot />

    <span
      v-if="props.footnote"
      class="text-[11px] text-neutral-400 dark:text-neutral-500"
      :class="props.variant === 'floating' ? 'px-1.5' : 'mt-auto rounded-lg bg-neutral-50 px-2.5 py-2 leading-normal text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400'"
    >
      {{ props.footnote }}
    </span>
  </div>
</template>
