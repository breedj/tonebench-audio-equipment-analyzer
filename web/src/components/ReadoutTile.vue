<script setup lang="ts">
/**
 * One tile of the Readouts tab (ReadoutsPanel.vue, readouts/widgets.ts): a reading set large enough
 * to read from across the bench, its decibel twin under it, and optionally a level bar.
 *
 * <p>The figure scales with the tile: the figure box is a size container and the type is sized off
 * its height and off its width divided by the number of characters it has to hold, so a 0.00085 %
 * fills a wide tile and still fits a narrow one.</p>
 *
 * <p>Everything a chip on the chart's toolbar says about a reading, this says too — the n/a and its
 * reason, the warning on a fundamental that is not the tone, the weighting and the band — because
 * it is the same `MetricTile`.</p>
 */
import { computed } from 'vue'
import type { MetricTile } from '../metrics'
import { barFraction, barTicks, formatBarTick, readoutParts, secondaryFontPx, type ReadoutWidget } from '../readouts/widgets'
import { readoutAccent } from '../readouts/accent'
import { sparkGeometry, type SparkValue } from '../readouts/spark'
import { useAppTheme } from '../composables/useAppTheme'

const props = defineProps<{
  widget: ReadoutWidget
  /** The reading, or undefined before there is one (nothing captured, or a reading this stimulus does not produce). */
  tile?: MetricTile
  secondaryTile?: MetricTile
  /** The place and span to draw at: the widget's own, except while it or another is being dragged. */
  x: number
  y: number
  cols: number
  rows: number
  /** Being dragged: lifted above its neighbours while it follows the pointer. */
  lifted?: boolean
  /** Whether the tile's reading is an input's, so its L/R badge means something. Default true. */
  showChannel?: boolean
  /**
   * The sparkline, when the tile asks for one and the screen has a series to draw (readouts/spark.ts):
   * the values in order, which one to ring, whether each is a measured point to dot, and the caption
   * that says what the line is of.
   */
  spark?: { values: (SparkValue | null)[]; marked: number | null; dots: boolean; caption: string } | null
}>()

const emit = defineEmits<{
  edit: []
  remove: []
  moveStart: [event: PointerEvent]
  /** An arrow key on the grip: one cell that way. */
  nudge: [dx: number, dy: number]
  resizeStart: [event: PointerEvent]
}>()

function onBarDown(event: PointerEvent) {
  if (event.button !== 0) return
  const target = event.target as HTMLElement | null
  // Not `instanceof Element`: in a panel window the node is that window's Element.
  const button = target?.closest?.('button')
  if (button && !button.hasAttribute('data-readout-grip')) return
  emit('moveStart', event)
}

const parts = computed(() => readoutParts(props.tile?.value ?? '—'))
const noFigure = computed(() => !props.tile || props.tile.caveat !== undefined || parts.value.figure === '—')
/** How many characters the big line holds, the unit counted at its smaller size. */
const chars = computed(() => Math.max(3, parts.value.figure.length + (parts.value.unit ? 0.5 + parts.value.unit.length * 0.5 : 0)))

const showBar = computed(() => props.widget.bar !== null && props.rows >= 2)
const barValue = computed(() => props.tile?.bar?.value ?? NaN)
const fraction = computed(() => (props.widget.bar ? barFraction(barValue.value, props.widget.bar) : 0))
const ticks = computed(() => (props.widget.bar ? barTicks(props.widget.bar) : []))
const barUnit = computed(() => props.tile?.bar?.unit ?? '')

/**
 * The second line's size, by the tile's height (Joost, 2026-12-13: at 13 px it was small under a
 * figure that fills the tile). Two rows keep the old 14; a tall tile reads it from the bench too.
 */
const secondaryPx = computed(() => secondaryFontPx(props.rows))

const caption = computed(() => [props.tile?.qualifier, props.tile?.band].filter(Boolean).join(' · '))

const title = computed(() => {
  if (!props.tile) return `${props.widget.metric}: no reading yet. Press Run, or check that this input is being captured.`
  return props.tile.caveat ? `${props.widget.metric} is not available: ${props.tile.caveat}.` : (props.tile.warning ?? undefined)
})

/**
 * The figure and its bar: green on the left input, orange on the right (Joost, 2026-12-11: two tiles
 * of the same reading on the two inputs read as one figure twice). Green rather than the chart's
 * left blue, at Joost's choice — the readouts keep the mockup's green, and the right takes the
 * right input's orange. A warning keeps its amber.
 */
const ink = computed(() =>
  props.widget.channel === 'L'
    ? { text: 'text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' }
    : { text: 'text-orange-600 dark:text-orange-400', bar: 'bg-orange-500' },
)

/** The reading's own colour, down the tile's left side (readouts/accent.ts). */
const { isDark } = useAppTheme()
const side = computed(() => readoutAccent(props.widget.metric, isDark.value))

/** The sparkline in a 1000-unit-wide box, stretched to the tile; dots are placed in percent so they stay round. */
const SPARK_HEIGHT_PX = 26
const sparkLine = computed(() => (props.spark ? sparkGeometry(props.spark.values, 1000, SPARK_HEIGHT_PX, 3) : null))

const accent = computed(() =>
  props.widget.channel === 'L'
    ? 'text-blue-600 bg-blue-50 dark:text-blue-300 dark:bg-blue-400/10'
    : 'text-orange-600 bg-orange-50 dark:text-orange-300 dark:bg-orange-400/10',
)
</script>

<template>
  <div
    class="group/tile relative flex min-h-0 min-w-0 flex-col rounded-xl border border-l-[3px] border-[color:var(--border-readout)] bg-[var(--surface-readout)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
    :data-readout-id="widget.id"
    :class="lifted ? 'z-10 shadow-lg ring-2 ring-[var(--kind-blue-chip-fg)]' : ''"
    :style="{ gridColumn: `${x + 1} / span ${cols}`, gridRow: `${y + 1} / span ${rows}`, borderLeftColor: side }"
  >
    <!-- The whole title bar moves the tile, not only the 16 px grip (Joost, 2026-12-12: a drag that
         just missed the grip selected text instead); its ⚙ and × stay buttons. -->
    <div class="flex h-8 shrink-0 cursor-grab touch-none select-none items-center gap-1.5 pl-1 pr-1" @pointerdown="onBarDown">
      <button
        type="button"
        class="flex h-6 w-4 shrink-0 cursor-grab touch-none items-center justify-center text-neutral-300 hover:text-neutral-500 dark:text-neutral-600 dark:hover:text-neutral-300"
        title="Drag to move this tile anywhere on the grid; the arrow keys move it one cell"
        aria-label="Move this tile"
        data-readout-grip
        @keydown.left.prevent="emit('nudge', -1, 0)"
        @keydown.right.prevent="emit('nudge', 1, 0)"
        @keydown.up.prevent="emit('nudge', 0, -1)"
        @keydown.down.prevent="emit('nudge', 0, 1)"
      >
        <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true">
          <circle cx="1.6" cy="2" r="1.1" /><circle cx="6.4" cy="2" r="1.1" />
          <circle cx="1.6" cy="7" r="1.1" /><circle cx="6.4" cy="7" r="1.1" />
          <circle cx="1.6" cy="12" r="1.1" /><circle cx="6.4" cy="12" r="1.1" />
        </svg>
      </button>
      <span class="min-w-0 truncate text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{{ widget.metric }}</span>
      <span v-if="showChannel !== false" class="shrink-0 rounded px-1 font-mono text-[10.5px] font-semibold" :class="accent">{{ widget.channel }}</span>
      <span class="flex-1" />
      <button
        type="button"
        class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-neutral-400 opacity-0 transition-opacity hover:bg-neutral-100 hover:text-neutral-900 focus-visible:opacity-100 group-hover/tile:opacity-100 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        :aria-label="`Edit the ${widget.metric} tile`"
        title="Edit this tile: reading, input, second line, bar and size"
        @click="emit('edit')"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      <button
        type="button"
        class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-neutral-400 opacity-0 transition-opacity hover:bg-neutral-100 hover:text-neutral-900 focus-visible:opacity-100 group-hover/tile:opacity-100 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        :aria-label="`Remove the ${widget.metric} tile`"
        title="Remove this tile"
        @click="emit('remove')"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>

    <!-- The figure. A size container, so the type below can be sized off the box it sits in. -->
    <div class="readout-figure-box min-h-0 flex-1 overflow-hidden px-3" :title="title">
      <div
        class="readout-figure flex h-full items-center justify-center whitespace-nowrap font-semibold tabular-nums"
        :class="
          noFigure
            ? 'text-neutral-400 dark:text-neutral-500'
            : tile?.warning
              ? 'text-amber-600 dark:text-amber-400'
              : ink.text
        "
        :style="{ '--chars': String(chars) }"
      >
        <span>{{ parts.figure }}</span>
        <span v-if="tile?.warning" class="ml-[0.05em]">*</span>
        <span v-if="parts.unit" class="ml-[0.25em] text-[0.42em] font-medium text-neutral-500 dark:text-neutral-400">{{ parts.unit }}</span>
      </div>
    </div>

    <div
      v-if="rows >= 2 && (secondaryTile || caption)"
      class="flex shrink-0 items-baseline justify-center gap-2 truncate px-3 tabular-nums text-neutral-500 dark:text-neutral-400"
      :style="{ fontSize: `${secondaryPx}px` }"
      data-readout-secondary
    >
      <span v-if="secondaryTile">{{ secondaryTile.caveat ? 'n/a' : secondaryTile.value }}</span>
      <span v-if="caption" class="truncate text-[11px]" :title="caption">{{ caption }}</span>
    </div>

    <!-- The sparkline (readouts/spark.ts): the reading across the sweep's points or the last
         readings, on its own scale, a gap where a point has no figure, the point read ringed. -->
    <div v-if="spark && sparkLine && rows >= 2" class="shrink-0 px-7 pt-1" data-readout-spark>
      <div class="truncate text-[10px] leading-3 text-neutral-400 dark:text-neutral-500">{{ spark.caption }}</div>
      <div class="relative" :style="{ height: `${SPARK_HEIGHT_PX}px` }">
        <svg class="absolute inset-0 h-full w-full overflow-visible" :viewBox="`0 0 1000 ${SPARK_HEIGHT_PX}`" preserveAspectRatio="none" aria-hidden="true">
          <path :d="sparkLine.path" fill="none" :stroke="side" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
        </svg>
        <template v-for="(p, i) in sparkLine.points" :key="i">
          <span
            v-if="p && (spark.dots || i === spark.marked)"
            class="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
            :class="i === spark.marked ? 'h-2.5 w-2.5 border-2' : 'h-1.5 w-1.5'"
            :style="
              i === spark.marked
                ? { left: `${p.x / 10}%`, top: `${p.y}px`, borderColor: side, backgroundColor: 'var(--surface-readout)' }
                : { left: `${p.x / 10}%`, top: `${p.y}px`, backgroundColor: side }
            "
          />
        </template>
      </div>
    </div>

    <!-- px-7, not px-3: the end tick ("+3") otherwise ran under the 24 px resize grip in the
         corner (Joost, 2026-12-13). Both sides, so the bar stays centred under the figure. -->
    <div v-if="showBar && widget.bar" class="shrink-0 px-7 pb-2 pt-1.5" data-readout-bar>
      <div
        class="h-2.5 overflow-hidden rounded-full bg-[var(--surface-readout-track)]"
        role="meter"
        :aria-label="`${widget.metric} bar`"
        :aria-valuemin="widget.bar.min"
        :aria-valuemax="widget.bar.max"
        :aria-valuenow="Number.isFinite(barValue) ? barValue : undefined"
      >
        <div
          class="h-full rounded-full transition-[width] duration-150"
          :class="tile?.warning ? 'bg-amber-500' : ink.bar"
          :style="{ width: `${fraction * 100}%` }"
        />
      </div>
      <div class="relative mt-1 h-3.5 text-[10.5px] tabular-nums text-neutral-500 dark:text-neutral-400">
        <span
          v-for="(tick, i) in ticks"
          :key="i"
          class="absolute top-0"
          :style="{
            left: `${(i / (ticks.length - 1)) * 100}%`,
            transform: i === 0 ? 'none' : i === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
          }"
        >{{ formatBarTick(tick, widget.bar) }}</span>
      </div>
      <div v-if="barUnit" class="text-center text-[10px] leading-3 text-neutral-400 dark:text-neutral-500">{{ barUnit }}</div>
    </div>

    <!-- The resize grip: whole columns and rows, previewed while dragged. 24 px with three strokes
         (Joost, 2026-12-13, rafko87's mockup): the 16 px corner of two strokes was hard to find and hit. -->
    <button
      type="button"
      class="absolute bottom-0.5 right-0.5 flex h-6 w-6 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
      :aria-label="`Resize the ${widget.metric} tile`"
      title="Drag to resize this tile"
      @pointerdown="emit('resizeStart', $event)"
    >
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
        <path d="M14 2L2 14M14 6.5L6.5 14M14 11L11 14" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.readout-figure-box {
  container-type: size;
}
/* Sized off the box: at most 70 % of its height, and no wider than the box allows for the number of
   characters the line holds (a digit of this face is about 0.6 em). */
.readout-figure {
  font-size: clamp(14px, min(70cqh, calc(160cqw / var(--chars))), 160px);
  line-height: 1;
}
</style>
