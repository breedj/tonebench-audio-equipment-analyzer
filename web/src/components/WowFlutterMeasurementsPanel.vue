<script setup lang="ts">
import { computed, ref } from 'vue'
import type { WowFlutterChannel } from '../api/client'
import { splitUnit } from '../response/format'
import type { WowFlutterRpm } from '../wowFlutter/display'
import { formatDbv, formatHz, formatPercent, formatSeconds, rotationOrder, wowFlutterRows } from '../wowFlutter/readings'
import {
  SPEED_GAUGE_PERCENT,
  belowResolution,
  dropoutsLabel,
  formatPeriod,
  formatYTick,
  lineBand,
  lineChartGeometry,
  lineX,
  lineXTicks,
  lineY,
  lineYTicks,
  resolutionNote,
  wowFlutterCards,
} from '../wowFlutter/summary'

/**
 * The wow and flutter Measurements tab (design of 2026-12-16): a strip of the run's context, four
 * cards -- Weighted, Unweighted, Wow vs flutter, Speed -- and the spectrum's largest lines drawn on
 * a frequency axis beside their table. Every figure is written by wowFlutter/readings.ts, the chips'
 * and the report's own words, and placed by wowFlutter/summary.ts; this file draws.
 *
 * <p>One input is shown at a time, switched from the L / R badge in the strip when both were read:
 * a card per input at once would be two screens tall, and a drawer is never taller than one view.</p>
 */
const props = defineProps<{
  /** The inputs the tab is read off: the live run's, else the first stored run drawn. */
  left: WowFlutterChannel | null
  right: WowFlutterChannel | null
  /** The stored result those are, when they are not the live run's. */
  storedName: string | null
  /** The tone the run read against, Hz; null before a run. */
  carrierHz: number | null
  rpm: WowFlutterRpm
  warning: string | null
}>()

const picked = ref<'left' | 'right'>('left')
const bothRead = computed(() => props.left != null && props.right != null)
/** The input on screen: the one picked, else the one there is. */
const side = computed<'left' | 'right' | null>(() => {
  if (picked.value === 'right' ? props.right != null : props.left != null) return picked.value
  return props.left != null ? 'left' : props.right != null ? 'right' : null
})
const channel = computed(() => (side.value === 'right' ? props.right : side.value === 'left' ? props.left : null))

const cards = computed(() => (channel.value ? wowFlutterCards(channel.value, props.carrierHz) : null))

/** The tooltip each figure's row carries in the report and used to carry here. */
const titles = computed(() => {
  const map = new Map<string, string>()
  for (const row of wowFlutterRows(null, null)) map.set(row.label, row.title)
  return map
})
const title = (label: string) => titles.value.get(label)

const fig = splitUnit

const strip = computed(() => {
  const ch = channel.value
  if (!ch) return null
  const r = ch.readings
  return {
    tone: props.carrierHz != null ? `${props.carrierHz.toFixed(2)} Hz` : '—',
    mean: formatHz(r.meanFrequencyHz),
    carrier: formatDbv(ch.carrierLevelDbv),
    analysed: formatSeconds(r.analysedSeconds),
    dropouts: dropoutsLabel(r.dropouts),
  }
})

// ---- the gauge ----------------------------------------------------------------------------
const GAUGE = { left: 10, right: 240, centre: 125 }
const gaugeX = computed(() => GAUGE.centre + (cards.value?.speed.position ?? 0) * ((GAUGE.right - GAUGE.left) / 2))
const gaugeTicks = [
  { x: GAUGE.left, label: '−1 %' },
  { x: 67.5, label: '−0.5' },
  { x: GAUGE.centre, label: '0' },
  { x: 182.5, label: '+0.5' },
  { x: GAUGE.right, label: '+1 %' },
]

// ---- the lines ----------------------------------------------------------------------------
const PLOT = { left: 46, right: 746, top: 12, bottom: 122 }
/** A hatched strip narrower than this has no room for its words; the dashed edge and its figure still say it. */
const HATCH_LABEL_MIN_PX = 56
const hatchId = `wf-hatch-${Math.random().toString(36).slice(2, 8)}`

const lines = computed(() => channel.value?.peaks ?? [])
const geometry = computed(() => lineChartGeometry(lines.value, PLOT))
const resolutionHz = computed(() => channel.value?.spectrumResolutionHz ?? 0)
const hatchWidth = computed(() => (resolutionHz.value > geometry.value.xMinHz ? lineX(geometry.value, resolutionHz.value) - PLOT.left : 0))

/** A label at the line's top, on its right unless that would leave the plot. */
const LABEL_CHARS_PX = 7.4
const drawn = computed(() =>
  lines.value.map((line, i) => {
    const g = geometry.value
    const x = lineX(g, line.frequencyHz)
    const y = lineY(g, line.percent)
    const text = `${formatHz(line.frequencyHz)} · ${formatPercent(line.percent)}`
    const flip = x + 8 + text.length * LABEL_CHARS_PX > PLOT.right
    return { line, x, y, text, band: lineBand(line.frequencyHz), flip, labelled: i < 3 }
  }),
)

const lineRows = computed(() =>
  lines.value.map((line) => {
    const k = rotationOrder(line.frequencyHz, props.rpm)
    return {
      freq: fig(formatHz(line.frequencyHz)),
      percent: fig(formatPercent(line.percent)),
      period: fig(formatPeriod(line.frequencyHz)),
      band: lineBand(line.frequencyHz),
      below: belowResolution(line, resolutionHz.value),
      rotation: k == null ? '' : `${k}× rotation`,
    }
  }),
)

const note = computed(() => (channel.value ? resolutionNote(lines.value, resolutionHz.value, channel.value.readings.analysedSeconds) : null))
/** The two bands' inks: the split bar, the line stems and the table swatches all use these, so one colour is one band. */
const BAND_VAR = { wow: '#7c3aed', flutter: '#db2777' } as const
</script>

<template>
  <div class="flex flex-col p-3 gap-2 text-[12.5px]" data-wow-flutter-measurements>
    <p v-if="!channel" class="text-xs text-neutral-500 dark:text-neutral-400">Nothing measured yet. Press Run.</p>
    <template v-else-if="cards && strip">
      <p v-if="props.storedName" class="text-xs text-neutral-500 dark:text-neutral-400">{{ props.storedName }}</p>
      <p v-if="props.warning" class="text-xs text-amber-700 dark:text-amber-400">{{ props.warning }}</p>

      <!-- The run's context -->
      <div
        class="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-[9px] border border-neutral-200 px-3 py-2 dark:border-neutral-800"
        style="background-color: var(--surface-control)"
        data-wow-flutter-strip
      >
        <div v-if="bothRead" class="flex gap-1" role="group" aria-label="Input shown">
          <button
            v-for="s in ['left', 'right'] as const"
            :key="s"
            type="button"
            class="inline-flex h-[18px] items-center rounded px-1.5 text-[10.5px] font-bold"
            :class="
              side === s
                ? s === 'left'
                  ? 'bg-blue-600 text-white'
                  : 'bg-orange-600 text-white'
                : 'border border-neutral-300 text-neutral-500 hover:text-neutral-900 dark:border-neutral-600 dark:text-neutral-400 dark:hover:text-neutral-100'
            "
            :aria-pressed="side === s"
            :title="s === 'left' ? 'Show the left input' : 'Show the right input'"
            @click="picked = s"
          >
            {{ s === 'left' ? 'L' : 'R' }}
          </button>
        </div>
        <span
          v-else
          class="inline-flex h-[18px] items-center rounded px-1.5 text-[10.5px] font-bold text-white"
          :class="side === 'right' ? 'bg-orange-600' : 'bg-blue-600'"
        >
          {{ side === 'right' ? 'R' : 'L' }}
        </span>

        <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" :title="title('Mean frequency')">
          <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Test tone</span>
          <span class="font-mono text-[13px] font-semibold">{{ fig(strip.tone).value }}</span>
          <span class="font-mono text-[11px] text-neutral-400">{{ fig(strip.tone).unit }}</span>
        </span>
        <span class="h-[18px] w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
        <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" :title="title('Mean frequency')">
          <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Mean</span>
          <span class="font-mono text-[13px] font-semibold">{{ fig(strip.mean).value }}</span>
          <span class="font-mono text-[11px] text-neutral-400">{{ fig(strip.mean).unit }}</span>
        </span>
        <span class="h-[18px] w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
        <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" :title="title('Carrier level')">
          <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Carrier</span>
          <span class="font-mono text-[13px] font-semibold">{{ fig(strip.carrier).value }}</span>
          <span class="font-mono text-[11px] text-neutral-400">{{ fig(strip.carrier).unit }}</span>
        </span>
        <span class="h-[18px] w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
        <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" :title="title('Analysed')">
          <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Analysed</span>
          <span class="font-mono text-[13px] font-semibold">{{ fig(strip.analysed).value }}</span>
          <span class="font-mono text-[11px] text-neutral-400">{{ fig(strip.analysed).unit }}</span>
        </span>
        <span class="h-[18px] w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
        <span
          class="inline-flex h-[22px] items-center gap-[5px] rounded-full px-2 text-xs font-semibold"
          :style="{
            backgroundColor: strip.dropouts.clean ? 'var(--kind-green-chip-bg)' : 'var(--kind-amber-chip-bg)',
            color: strip.dropouts.clean ? 'var(--kind-green-chip-fg)' : 'var(--kind-amber-chip-fg)',
          }"
          :title="title('Dropouts')"
        >
          <svg v-if="strip.dropouts.clean" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          <svg v-else width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 6v7M12 17.5v.5" />
          </svg>
          {{ strip.dropouts.text }}
        </span>
        <span class="ml-auto text-[11.5px] text-neutral-400">Weighted per CCIR 409 / IEC 60386 · DIN/IEC quasi-peak not given</span>
      </div>

      <!-- The four cards -->
      <div class="flex flex-wrap items-stretch gap-3">
        <section class="wf-card border border-neutral-200 dark:border-neutral-800" style="flex: 1.25 1 320px; --wf-accent: var(--kind-teal-chip-fg); --wf-tint: var(--kind-teal-chip-bg)" data-wow-flutter-card="weighted">
          <header class="wf-card-head border-b border-neutral-100 dark:border-neutral-800">
            <span class="wf-card-icon">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18c3 0 4-12 9-12s6 12 9 12" /></svg>
            </span>
            <h3>Weighted</h3>
            <span class="wf-card-sub text-neutral-400">CCIR 409 / IEC 60386</span>
          </header>
          <div class="wf-card-body">
            <div class="flex flex-col gap-1" :title="title('Weighted 2σ (AES6)')">
              <span class="wf-label text-neutral-500 dark:text-neutral-400">Weighted 2σ · AES6</span>
              <span>
                <span class="whitespace-nowrap">
                  <span class="font-mono text-[30px] font-semibold leading-none">{{ fig(cards.weighted.headline).value }}</span>
                  <span class="font-mono text-base text-neutral-400 ml-[0.25em]">{{ fig(cards.weighted.headline).unit }}</span>
                </span>
                <span class="ml-1.5 text-[11px] text-neutral-400">headline figure</span>
              </span>
              <span class="wf-bar" style="max-width: 250px"><span :style="{ width: cards.weighted.headlineBar * 100 + '%', backgroundColor: 'var(--wf-accent)' }"></span></span>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div class="flex flex-col gap-1" :title="title('Weighted RMS (JIS)')">
                <span class="wf-label text-neutral-500 dark:text-neutral-400">Weighted RMS · JIS</span>
                <span class="whitespace-nowrap">
                  <span class="font-mono text-[17px] font-semibold">{{ fig(cards.weighted.rms).value }}</span>
                  <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ fig(cards.weighted.rms).unit }}</span>
                </span>
                <span class="wf-bar" style="max-width: 190px"><span :style="{ width: cards.weighted.rmsBar * 100 + '%', backgroundColor: 'var(--wf-accent)' }"></span></span>
              </div>
              <div class="flex flex-col gap-1" :title="title('Weighted peak')">
                <span class="wf-label text-neutral-500 dark:text-neutral-400">Weighted peak</span>
                <span class="whitespace-nowrap">
                  <span class="font-mono text-[17px] font-semibold">{{ fig(cards.weighted.peak).value }}</span>
                  <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ fig(cards.weighted.peak).unit }}</span>
                </span>
                <span class="wf-bar" style="max-width: 190px"><span :style="{ width: cards.weighted.peakBar * 100 + '%', backgroundColor: 'var(--wf-accent)' }"></span></span>
              </div>
            </div>
          </div>
        </section>

        <section class="wf-card border border-neutral-200 dark:border-neutral-800" style="flex: 1 1 230px; --wf-accent: var(--kind-slate-chip-fg); --wf-tint: var(--kind-slate-chip-bg)" data-wow-flutter-card="unweighted">
          <header class="wf-card-head border-b border-neutral-100 dark:border-neutral-800">
            <span class="wf-card-icon">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h3l2-6 4 12 3-9 2 3h4" /></svg>
            </span>
            <h3>Unweighted</h3>
            <span class="wf-card-sub text-neutral-400">flat</span>
          </header>
          <div class="wf-card-body">
            <div class="flex flex-col gap-1" :title="title('Unweighted peak')">
              <span class="wf-label text-neutral-500 dark:text-neutral-400">Unweighted peak</span>
              <span class="whitespace-nowrap">
                <span class="font-mono text-[17px] font-semibold">{{ fig(cards.unweighted.peak).value }}</span>
                <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ fig(cards.unweighted.peak).unit }}</span>
              </span>
              <span class="wf-bar" style="max-width: 190px"><span :style="{ width: cards.unweighted.peakBar * 100 + '%', backgroundColor: 'var(--wf-accent)' }"></span></span>
            </div>
            <div class="flex flex-col gap-1" :title="title('Unweighted RMS')">
              <span class="wf-label text-neutral-500 dark:text-neutral-400">Unweighted RMS</span>
              <span class="whitespace-nowrap">
                <span class="font-mono text-[17px] font-semibold">{{ fig(cards.unweighted.rms).value }}</span>
                <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ fig(cards.unweighted.rms).unit }}</span>
              </span>
              <span class="wf-bar" style="max-width: 190px"><span :style="{ width: cards.unweighted.rmsBar * 100 + '%', backgroundColor: 'var(--wf-accent)' }"></span></span>
            </div>
          </div>
        </section>

        <section class="wf-card border border-neutral-200 dark:border-neutral-800" style="flex: 1 1 230px; --wf-accent: var(--kind-violet-chip-fg); --wf-tint: var(--kind-violet-chip-bg)" data-wow-flutter-card="split">
          <header class="wf-card-head border-b border-neutral-100 dark:border-neutral-800">
            <span class="wf-card-icon">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12c3-6 6-6 9 0s6 6 9 0M3 8c3-6 6-6 9 0s6 6 9 0" /></svg>
            </span>
            <h3>Wow vs flutter</h3>
            <span class="wf-card-sub text-neutral-400">split by modulation rate</span>
          </header>
          <div class="wf-card-body">
            <div class="grid grid-cols-2 gap-2.5">
              <div class="flex flex-col gap-0.5" :title="title('Wow (RMS)')">
                <span class="wf-label text-neutral-500 dark:text-neutral-400">Wow · RMS</span>
                <span class="whitespace-nowrap">
                  <span class="font-mono text-[22px] font-semibold" style="color: var(--kind-violet-chip-fg)">{{ fig(cards.wow).value }}</span>
                  <span class="font-mono text-xs text-neutral-400 ml-[0.25em]">{{ fig(cards.wow).unit }}</span>
                </span>
              </div>
              <div class="flex flex-col gap-0.5" :title="title('Flutter (RMS)')">
                <span class="wf-label text-neutral-500 dark:text-neutral-400">Flutter · RMS</span>
                <span class="whitespace-nowrap">
                  <span class="font-mono text-[22px] font-semibold" style="color: var(--kind-pink-chip-fg)">{{ fig(cards.flutter).value }}</span>
                  <span class="font-mono text-xs text-neutral-400 ml-[0.25em]">{{ fig(cards.flutter).unit }}</span>
                </span>
              </div>
            </div>
            <span v-if="cards.split" class="flex h-[22px] overflow-hidden rounded-md font-mono text-[11px] font-semibold text-white" role="img" :aria-label="`wow ${cards.split.wowShare} percent, flutter ${cards.split.flutterShare} percent`">
              <span class="flex items-center pl-2" :style="{ width: cards.split.wowShare + '%', backgroundColor: BAND_VAR.wow }">{{ cards.split.wowShare >= 18 ? 'wow' : '' }}</span>
              <span class="flex flex-1 items-center pl-2" :style="{ backgroundColor: BAND_VAR.flutter }">{{ cards.split.flutterShare >= 24 ? 'flutter' : '' }}</span>
            </span>
            <span class="text-[11.5px] text-neutral-400">{{ cards.split ? cards.split.text : 'Nothing to split: no wow or flutter was read.' }}</span>
          </div>
        </section>

        <section class="wf-card border border-neutral-200 dark:border-neutral-800" style="flex: 1 1 260px; --wf-accent: var(--kind-orange-chip-fg); --wf-tint: var(--kind-orange-chip-bg)" data-wow-flutter-card="speed">
          <header class="wf-card-head border-b border-neutral-100 dark:border-neutral-800">
            <span class="wf-card-icon">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" /></svg>
            </span>
            <h3>Speed</h3>
            <span class="wf-card-sub text-neutral-400">mean vs test tone</span>
          </header>
          <div class="wf-card-body">
            <div class="flex flex-col gap-0.5" :title="title('Speed error')">
              <span class="wf-label text-neutral-500 dark:text-neutral-400">Speed error</span>
              <span class="whitespace-nowrap">
                <span class="font-mono text-[22px] font-semibold" style="color: var(--kind-orange-chip-fg)">{{ fig(cards.speed.value).value }}</span>
                <span class="font-mono text-xs text-neutral-400 ml-[0.25em]">{{ fig(cards.speed.value).unit }}</span>
              </span>
              <span class="text-[11px] text-neutral-400">{{ cards.speed.text }}</span>
            </div>
            <svg
              viewBox="0 0 250 38"
              class="block w-full"
              style="max-width: 250px"
              role="img"
              :aria-label="`Speed error ${cards.speed.value} on a −${SPEED_GAUGE_PERCENT} to +${SPEED_GAUGE_PERCENT} % scale`"
            >
              <rect x="10" y="10" width="230" height="8" rx="4" style="fill: var(--surface-track)" />
              <rect :x="Math.min(GAUGE.centre, gaugeX)" y="10" :width="Math.abs(gaugeX - GAUGE.centre)" height="8" style="fill: var(--kind-orange-chip-fg)" />
              <path d="M125 6 V22" stroke="currentColor" stroke-width="1.5" />
              <circle v-if="cards.speed.direction !== 'unknown'" :cx="gaugeX" cy="14" r="5" stroke-width="2" style="fill: var(--surface-panel); stroke: var(--kind-orange-chip-fg)" />
              <text v-for="t in gaugeTicks" :key="t.x" :x="t.x" y="34" text-anchor="middle" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ t.label }}</text>
            </svg>
            <div class="flex items-baseline gap-1.5" :title="title('Drift')">
              <span class="wf-label text-neutral-500 dark:text-neutral-400">Drift</span>
              <span class="whitespace-nowrap">
                <span class="font-mono text-sm font-semibold">{{ fig(cards.drift).value }}</span>
                <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ fig(cards.drift).unit }}</span>
              </span>
              <span class="text-[11px] text-neutral-400">over {{ strip.analysed }}</span>
            </div>
          </div>
        </section>
      </div>

      <!-- The spectrum's largest lines -->
      <section v-if="lines.length > 0" class="wf-card border border-neutral-200 dark:border-neutral-800" style="--wf-accent: var(--kind-indigo-chip-fg); --wf-tint: var(--kind-indigo-chip-bg)" data-wow-flutter-peaks>
        <header class="wf-card-head border-b border-neutral-100 dark:border-neutral-800">
          <span class="wf-card-icon">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M9 20V4M14 20V8M19 20v-6" /></svg>
          </span>
          <h3>Largest lines</h3>
          <span class="wf-card-sub text-neutral-400">modulation spectrum · resolution {{ resolutionHz.toFixed(2) }} Hz</span>
        </header>
        <div class="wf-card-body">
          <div class="flex flex-wrap items-start gap-4">
            <svg
              viewBox="0 0 760 150"
              class="block"
              style="flex: 1 1 420px; min-width: 0; max-width: 760px"
              role="img"
              :aria-label="'Largest modulation lines: ' + drawn.map((d) => d.text).join(', ')"
            >
              <defs>
                <pattern :id="hatchId" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" style="fill: var(--kind-amber-chip-bg)" fill-opacity="0.45" />
                  <path d="M0 0V6" stroke-width="2" style="stroke: var(--kind-amber-chip-fg); stroke-opacity: 0.22" />
                </pattern>
              </defs>
              <template v-if="hatchWidth > 0">
                <rect :x="PLOT.left" :y="PLOT.top" :width="hatchWidth" :height="PLOT.bottom - PLOT.top" :fill="`url(#${hatchId})`" />
                <template v-if="hatchWidth >= HATCH_LABEL_MIN_PX">
                <text :x="PLOT.left + hatchWidth / 2" :y="PLOT.top + 12" text-anchor="middle" font-size="9.5" font-weight="600" font-family="IBM Plex Sans, sans-serif" style="fill: var(--kind-amber-chip-fg)">below</text>
                <text :x="PLOT.left + hatchWidth / 2" :y="PLOT.top + 24" text-anchor="middle" font-size="9.5" font-weight="600" font-family="IBM Plex Sans, sans-serif" style="fill: var(--kind-amber-chip-fg)">resolution</text>
                </template>
              </template>
              <g v-for="v in lineYTicks(geometry)" :key="'y' + v">
                <path :d="`M${PLOT.left} ${lineY(geometry, v).toFixed(1)} H${PLOT.right}`" class="stroke-neutral-200 dark:stroke-neutral-700" />
                <text :x="PLOT.left - 6" :y="lineY(geometry, v) + 3.5" text-anchor="end" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ formatYTick(v, geometry.yStepPercent) }}</text>
              </g>
              <g v-for="t in lineXTicks(geometry)" :key="'x' + t">
                <path :d="`M${lineX(geometry, t).toFixed(1)} ${PLOT.bottom} v4`" stroke="currentColor" class="text-neutral-400" />
                <text :x="lineX(geometry, t)" y="140" text-anchor="middle" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ t }}{{ t === lineXTicks(geometry)[lineXTicks(geometry).length - 1] ? ' Hz' : '' }}</text>
              </g>
              <g v-if="hatchWidth > 0">
                <path :d="`M${PLOT.left + hatchWidth} ${PLOT.top} V${PLOT.bottom}`" stroke-dasharray="3 3" style="stroke: var(--kind-amber-chip-fg)" />
                <text :x="PLOT.left + hatchWidth + 4" :y="PLOT.bottom - 6" font-size="9.5" font-weight="600" font-family="IBM Plex Mono, monospace" style="fill: var(--kind-amber-chip-fg)">{{ resolutionHz.toFixed(2) }} Hz</text>
              </g>
              <g v-for="(d, i) in drawn" :key="i">
                <path :d="`M${d.x.toFixed(1)} ${PLOT.bottom} V${d.y.toFixed(1)}`" stroke-width="3" :style="{ stroke: BAND_VAR[d.band] }" />
                <circle :cx="d.x" :cy="d.y" r="4" :style="{ fill: BAND_VAR[d.band] }" />
                <text
                  v-if="d.labelled"
                  :x="d.flip ? d.x - 8 : d.x + 8"
                  :y="d.y + 4"
                  :text-anchor="d.flip ? 'end' : 'start'"
                  font-size="10.5"
                  font-weight="600"
                  font-family="IBM Plex Mono, monospace"
                  fill="currentColor"
                >{{ d.text }}</text>
              </g>
              <text :x="PLOT.right" y="22" text-anchor="end" font-size="9.5" font-weight="500" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-400">deviation %</text>
            </svg>

            <div class="flex min-w-0 flex-col gap-2" style="flex: 1 1 320px">
              <table class="w-full border-collapse tabular-nums">
                <thead>
                  <tr class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                    <th class="px-2.5 py-1 text-left">Line</th>
                    <th class="px-2.5 py-1 text-right">Deviation</th>
                    <th class="px-2.5 py-1 text-right">Period</th>
                    <th class="px-2.5 py-1"></th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, i) in lineRows" :key="i" class="border-t border-neutral-100 dark:border-neutral-800">
                    <td class="whitespace-nowrap px-2.5 py-1.5 text-left">
                      <span class="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" :style="{ backgroundColor: BAND_VAR[row.band] }" :title="row.band === 'wow' ? 'Wow band: under 6 Hz' : 'Flutter band: 6 Hz and up'"></span>
                      <span class="font-mono text-sm font-semibold">{{ row.freq.value }}</span>
                      <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ row.freq.unit }}</span>
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-1.5 text-right">
                      <span class="font-mono text-sm font-semibold">{{ row.percent.value }}</span>
                      <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ row.percent.unit }}</span>
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-1.5 text-right">
                      <span class="font-mono text-[13px] font-semibold">{{ row.period.value }}</span>
                      <span class="font-mono text-[11px] text-neutral-400 ml-[0.25em]">{{ row.period.unit }}</span>
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-1.5 text-left">
                      <span v-if="row.below" class="inline-flex h-[17px] items-center rounded px-1.5 text-[10px] font-bold" style="background-color: var(--kind-amber-chip-bg); color: var(--kind-amber-chip-fg)">below resolution</span>
                      <span v-else-if="row.rotation" class="inline-flex h-[17px] items-center rounded px-1.5 text-[10px] font-bold" style="background-color: var(--kind-indigo-chip-bg); color: var(--kind-indigo-chip-fg)">{{ row.rotation }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <div v-if="note" class="rounded-md px-2 py-1.5 text-[11.5px] leading-[1.45]" style="background-color: var(--kind-amber-chip-bg); color: var(--kind-amber-chip-fg)" data-wow-flutter-note>{{ note }}</div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* A card: a hairline box with its accent down the left edge, the way the design draws all five. */
.wf-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border-radius: 10px;
  box-shadow: inset 4px 0 0 var(--wf-accent);
}
.wf-card-head {
  display: flex;
  height: 36px;
  align-items: center;
  gap: 8px;
  padding: 0 12px 0 16px;
}
.wf-card-head h3 {
  margin: 0;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
}
.wf-card-icon {
  display: flex;
  height: 22px;
  width: 22px;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background-color: var(--wf-tint);
  color: var(--wf-accent);
}
.wf-card-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
}
.wf-card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px 12px 16px;
}
.wf-label {
  font-size: 11.5px;
}
/* One bar scale for every % figure on the tab (summary.ts barScalePercent), so they compare by eye. */
.wf-bar {
  display: block;
  height: 6px;
  width: 100%;
  overflow: hidden;
  border-radius: 3px;
  background-color: var(--surface-track);
}
.wf-bar > span {
  display: block;
  height: 100%;
}
</style>
