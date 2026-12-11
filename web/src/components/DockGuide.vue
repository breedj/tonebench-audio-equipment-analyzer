<script setup lang="ts">
/**
 * The dock guide (layout/dock.ts), Joost's "mini-map" design of 2026-12-11: while a panel is dragged
 * off the tab strip, a small map of the page in page order — above the chart, the chart, between the
 * chart and the tabs, the tabs, below the tabs — so each target sits where the panel will land, with
 * a window of its own set off below a divider.
 *
 * <p>Four things the design asked for, each a choice: the <b>chart is a fixed block</b>, not a
 * disabled row, being something the targets are placed around rather than a place; <b>where the
 * panel is now is a state</b>, green and saying "here now", not a target that does nothing; the
 * <b>target under the pointer grows and says what will happen</b>; and <b>each target carries the
 * key that drops on it</b>, numbered in page order (layout/dock.ts, guideTargets — one function for
 * the drawing and the keyboard, so the number printed is the number that works).</p>
 *
 * <p><b>Why a guide rather than targets in the column itself:</b> targets in the flow appear when
 * the drag starts, and appearing moves everything under them — measured 2026-12-11, a 44 px target
 * plus its gap shifted the column by 56 px (and scroll anchoring moved it again), so a target was
 * never where the pointer had been aimed. A fixed overlay moves nothing, and is in view however the
 * column is scrolled.</p>
 *
 * <p>Hidden while the pointer is over the tab strip, where the drag reorders the tabs instead
 * (layout/dockDrag.ts). The label following the pointer is drawn in both modes. The hit test is the
 * drag's own (`data-dock-drop`); this only draws.</p>
 */
import { computed } from 'vue'
import { guideTargets, windowAllowedFor, zoneOf, type DockZone, type GuideRow } from '../layout/dock'
import { dockDragKey, dockDragMeta, dockDragMode, dockDragPos, dockHoverZone, liveDock } from '../layout/dockDrag'

const from = computed<DockZone>(() => (dockDragKey.value ? zoneOf(liveDock.value, dockDragKey.value) : 'home'))
const rows = computed<GuideRow[]>(() =>
  dockDragKey.value ? guideTargets(from.value, windowAllowedFor(dockDragKey.value)) : [],
)
const pageRows = computed(() => rows.value.filter((row) => row.zone !== 'window'))
const windowRow = computed(() => rows.value.find((row) => row.zone === 'window') ?? null)

const TEXT: Record<DockZone, { label: string; does: string }> = {
  'center-top': { label: 'Above the chart', does: 'Own section; the chart gets shorter to make room' },
  'center-mid': { label: 'Between chart and tabs', does: 'Own section, the tabs stay below' },
  home: { label: 'In the tabs', does: 'Back as a tab in the strip' },
  'center-bottom': { label: 'Below the tabs', does: 'Own section under the tabs' },
  right: { label: 'On the right', does: '' },
  window: { label: 'Own window', does: 'A browser window of its own, for a second monitor' },
}

const showGuide = computed(() => dockDragKey.value !== null && dockDragMode.value === 'dock')
const meta = computed(() => dockDragMeta.value)
</script>

<template>
  <!-- The label that follows the pointer, in both modes: what is being carried. -->
  <div
    v-if="dockDragKey !== null && dockDragPos && meta"
    class="pointer-events-none fixed z-[61] flex -rotate-2 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px] font-semibold text-neutral-900 shadow-lg dark:text-neutral-100"
    :style="{
      left: `${dockDragPos.x + 14}px`,
      top: `${dockDragPos.y + 10}px`,
      backgroundColor: 'var(--surface-panel)',
      borderColor: meta.ink,
    }"
    aria-hidden="true"
  >
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" :stroke="meta.ink" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path v-for="(d, i) in meta.paths" :key="i" :d="d" />
    </svg>
    {{ meta.label }}
  </div>

  <div v-if="showGuide" class="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center" aria-hidden="true">
    <div
      class="pointer-events-auto w-[272px] rounded-2xl border border-neutral-200 p-2.5 shadow-xl dark:border-neutral-700"
      :style="{ backgroundColor: 'var(--surface-panel)' }"
    >
      <div class="flex items-center gap-1.5 px-0.5 pb-2 text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100">
        Move
        <span
          v-if="meta"
          class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px]"
          :style="{ color: meta.ink, backgroundColor: `color-mix(in srgb, ${meta.ink} 14%, transparent)` }"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path v-for="(d, i) in meta.paths" :key="i" :d="d" />
          </svg>
          {{ meta.label }}
        </span>
        to…
        <span class="ml-auto text-[11px] font-normal text-neutral-400 dark:text-neutral-500">Esc</span>
      </div>

      <div class="flex flex-col gap-1.5">
        <template v-for="row in pageRows" :key="row.zone ?? 'chart'">
          <!-- The chart: a fixed block the targets are placed around, not a place. -->
          <div
            v-if="row.zone === null"
            class="flex h-12 items-center justify-center gap-1.5 rounded-lg bg-neutral-100 text-[12px] text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 17l5-6 4 4 8-9" />
            </svg>
            Chart
          </div>

          <!-- Where the panel is now: a state, green. -->
          <div
            v-else-if="row.current"
            class="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 dark:border-emerald-500/50 dark:bg-emerald-500/10"
          >
            <div v-if="row.zone === 'home' && meta?.strip" class="mb-1.5 flex gap-1">
              <span
                v-for="tab in meta.strip"
                :key="tab.id"
                class="h-2.5 flex-1 rounded-sm"
                :class="tab.dragged ? 'bg-emerald-500' : 'bg-neutral-300 dark:bg-neutral-600'"
              />
            </div>
            <div class="flex items-center gap-1.5 text-[12px] font-semibold text-emerald-800 dark:text-emerald-300">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
              {{ TEXT[row.zone!].label }}
              <span class="ml-auto font-normal">here now</span>
            </div>
          </div>

          <!-- A target: dashed, and grown with what it will do while the pointer is on it. -->
          <div
            v-else
            :data-dock-drop="row.zone"
            class="rounded-lg border px-2.5 transition-[padding,background-color,border-color] duration-100"
            :class="
              dockHoverZone === row.zone
                ? 'border-solid border-blue-500 bg-blue-50 py-2 dark:border-blue-400 dark:bg-blue-400/15'
                : 'border-dashed border-neutral-300 py-1.5 dark:border-neutral-600'
            "
          >
            <div v-if="row.zone === 'home' && meta?.strip" class="mb-1.5 flex gap-1">
              <span v-for="tab in meta.strip" :key="tab.id" class="h-2.5 flex-1 rounded-sm bg-neutral-300 dark:bg-neutral-600" />
              <span class="h-2.5 w-6 rounded-sm" :class="dockHoverZone === row.zone ? 'bg-blue-500' : 'border border-dashed border-neutral-400'" />
            </div>
            <div
              class="flex items-center gap-1.5 text-[12px]"
              :class="dockHoverZone === row.zone ? 'font-semibold text-blue-800 dark:text-blue-200' : 'text-neutral-700 dark:text-neutral-200'"
            >
              <span class="w-3 text-center text-neutral-400">+</span>
              {{ TEXT[row.zone!].label }}
              <span class="ml-auto font-mono text-[11px] text-neutral-400">{{ row.key }}</span>
            </div>
            <div v-if="dockHoverZone === row.zone" class="pl-[18px] text-[11px] text-blue-700 dark:text-blue-300">
              {{ TEXT[row.zone!].does }}
            </div>
          </div>
        </template>
      </div>

      <!-- A window of its own, off the page's map: split off below a divider. -->
      <template v-if="windowRow">
        <div class="my-2 border-t border-neutral-200 dark:border-neutral-700" />
        <div
          v-if="windowRow.current"
          class="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[12px] font-semibold text-emerald-800 dark:border-emerald-500/50 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          ✓ Own window <span class="float-right font-normal">here now</span>
        </div>
        <div
          v-else
          data-dock-drop="window"
          class="rounded-lg border px-2.5 py-1.5"
          :class="
            dockHoverZone === 'window'
              ? 'border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-400/15'
              : 'border-neutral-200 dark:border-neutral-700'
          "
        >
          <div class="flex items-center gap-1.5 text-[12px] text-neutral-700 dark:text-neutral-200" :class="dockHoverZone === 'window' ? 'font-semibold' : ''">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
            </svg>
            Own window
            <span class="ml-auto font-mono text-[11px] text-neutral-400">{{ windowRow.key }}</span>
          </div>
          <div class="pl-[19px] text-[11px] text-neutral-500 dark:text-neutral-400">
            {{ dockHoverZone === 'window' ? TEXT.window.does : 'or drop anywhere outside the page' }}
          </div>
        </div>
      </template>

      <p class="px-0.5 pt-2 text-[11px] text-neutral-400 dark:text-neutral-500">Drop on a row, or press its number</p>
    </div>
  </div>
</template>
