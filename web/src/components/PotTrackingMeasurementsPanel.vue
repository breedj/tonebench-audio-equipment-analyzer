<script setup lang="ts">
import { computed } from 'vue'
import type { PotTrackingBinJson, PotTrackingStatus } from '../api/client'
import { formatPotAttenuationDb, formatPotErrorDb, potTrackingReadings, type PotTolerance } from '../potTracking/readings'
import { followedNote, plotX, plotY, potBanner, potPlot, potRecords, stepChips } from '../potTracking/summary'
import MtBanner from './MtBanner.vue'
import MtCard from './MtCard.vue'

/**
 * The potentiometer tracking Measurements tab (design of 2026-12-16): the verdict as a banner -- how
 * far down the pot tracked inside the tolerance against the target, and which channel ends up
 * louder -- then the curve of L − R against the attenuation with the tolerance band drawn on it and
 * the stretch that was followed but not judged hatched, the quoted steps as chips under it in the
 * same order, and the run's own facts beside it. The figures are potTracking/readings.ts', the
 * chart card's chips' and the report's; potTracking/summary.ts places and words them.
 */
const props = defineProps<{
  status: PotTrackingStatus | null
  /** The curve the figures are read off: the live one, else the first stored run drawn. */
  bins: readonly PotTrackingBinJson[]
  binWidthDb: number
  /** Set when `bins` is a stored run rather than the live one: what the tab is describing. */
  storedName: string | null
  tolerance: Readonly<PotTolerance>
}>()

const emit = defineEmits<{
  /** Open the Tolerance item of the rail. */
  (e: 'tolerance'): void
}>()

const readings = computed(() => potTrackingReadings(props.bins, props.tolerance, props.binWidthDb))
const banner = computed(() => potBanner(readings.value, props.bins, props.tolerance))
const chips = computed(() => stepChips(readings.value, props.tolerance))

const BOX = { left: 46, right: 700, top: 16, bottom: 196 }
const plot = computed(() => potPlot(props.bins, props.tolerance, readings.value, BOX))
const curvePath = computed(() => (plot.value?.points ?? []).map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '))
/** The dots sit on the quoted steps, so the chips and the curve line up. */
const stepDots = computed(() => {
  const p = plot.value
  if (!p) return []
  return readings.value.at
    .filter((row) => row.attenuationDb != null && row.errorDb != null)
    .map((row) => ({
      x: plotX(p, BOX, row.attenuationDb!),
      y: plotY(p, BOX, row.errorDb!),
      bad: row.atDb >= props.tolerance.downToDb - 1e-9 && Math.abs(row.errorDb!) > props.tolerance.toleranceDb + 1e-9,
    }))
})
const worstLabel = computed(() => {
  const p = plot.value
  const m = readings.value.maxError
  if (!p || !m || banner.value.tone !== 'red') return null
  return { x: plotX(p, BOX, m.attenuationDb), y: plotY(p, BOX, m.errorDb), text: formatPotErrorDb(m.errorDb) }
})

const hatchId = `pt-hatch-${Math.random().toString(36).slice(2, 8)}`
const formatDbv = (dbv: number) => `${dbv < 0 ? '\u2212' : ''}${Math.abs(dbv).toFixed(1)} dBV`
const REFERENCE_WORDS: Record<string, string> = {
  AtStart: 'measured at Run; errors are relative to this',
  Stored: 'a stored reference; errors are relative to this',
  None: 'no reference: the generator level',
}
const live = computed(() => (props.storedName ? null : props.status))
const records = computed(() => (live.value ? potRecords(live.value) : null))
const tick = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `\u2212${Math.abs(v)}` : '0')
const toneColor = { ok: 'var(--kind-green-chip-fg)', plain: undefined, bad: 'var(--kind-red-chip-fg)', none: undefined } as const
</script>

<template>
  <div class="flex flex-col p-3 gap-3 text-[12.5px]" data-pot-measurements>
    <p v-if="props.bins.length === 0" class="text-xs text-neutral-500 dark:text-neutral-400">
      Nothing tracked yet. Press Run with the pot at full volume, then turn it slowly down to its end stop and back up.
    </p>
    <template v-else>
      <p v-if="props.storedName" class="m-0 text-xs text-neutral-500 dark:text-neutral-400">The stored run <span class="font-medium">{{ props.storedName }}</span>:</p>

      <MtBanner :tone="banner.tone" :title="banner.title" data-pot-banner>
        <template #chip>
          <span
            class="inline-flex h-[26px] flex-none items-center gap-1 rounded-md px-2 text-[13px] font-semibold text-white"
            :style="{ backgroundColor: `var(--kind-${banner.tone}-chip-fg)` }"
            :title="`The verdict against ±${props.tolerance.toleranceDb} dB down to ${formatPotAttenuationDb(props.tolerance.downToDb)}`"
          >
            <svg v-if="banner.tone === 'green'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            <svg v-else-if="banner.tone === 'red'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            {{ banner.word }}
          </span>
        </template>
        <p v-if="banner.detail" class="m-0">{{ banner.detail }}</p>
        <template #actions>
          <button
            type="button"
            class="h-7 whitespace-nowrap rounded-[7px] border px-2.5 text-xs font-semibold"
            :style="{ backgroundColor: 'var(--surface-panel)', borderColor: `var(--kind-${banner.tone}-chip-fg)`, color: `var(--kind-${banner.tone}-chip-fg)` }"
            @click="emit('tolerance')"
          >
            Change tolerance
          </button>
        </template>
      </MtBanner>

      <p v-if="live?.warning" class="m-0 text-xs text-amber-700 dark:text-amber-400">{{ live.warning }}</p>

      <div class="flex flex-wrap items-stretch gap-3">
        <MtCard hue="slate" class="min-w-[420px] flex-[3_1_560px]" data-pot-curve>
          <template #header>
            <h3>Tracking error · L − R</h3>
            <span class="mt-card-sub-inline text-[11.5px] text-neutral-400">at each 10 dB step, relative to the reference</span>
          </template>
          <svg v-if="plot" viewBox="0 0 740 232" class="block h-auto w-full max-w-[860px]" role="img" :aria-label="`Tracking error L minus R against attenuation: ${banner.title}`">
            <defs>
              <pattern :id="hatchId" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" style="fill: var(--kind-slate-chip-bg)" fill-opacity="0.6" />
                <path d="M0 0V6" stroke-width="1.5" style="stroke: var(--kind-slate-chip-fg); stroke-opacity: 0.18" />
              </pattern>
            </defs>
            <rect :x="plot.band.x0" :y="plot.band.yTop" :width="plot.band.x1 - plot.band.x0" :height="plot.band.yBottom - plot.band.yTop" style="fill: var(--kind-green-chip-bg)" fill-opacity="0.75" />
            <rect v-if="plot.followedBeyond" :x="plot.followedBeyond.x0" :y="BOX.top" :width="plot.followedBeyond.x1 - plot.followedBeyond.x0" :height="BOX.bottom - BOX.top" :fill="`url(#${hatchId})`" />
            <g v-for="v in plot.yTicks" :key="'y' + v">
              <path :d="`M${BOX.left} ${plotY(plot, BOX, v).toFixed(1)} H${BOX.right}`" :class="v === 0 ? 'stroke-neutral-300 dark:stroke-neutral-600' : 'stroke-neutral-200 dark:stroke-neutral-700'" />
              <text :x="BOX.left - 8" :y="plotY(plot, BOX, v) + 3.5" text-anchor="end" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ tick(v) }}</text>
            </g>
            <g v-for="t in plot.xTicks" :key="'x' + t">
              <text :x="plotX(plot, BOX, t)" :y="BOX.bottom + 16" text-anchor="middle" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-400">{{ t === 0 ? '0' : '\u2212' + Math.abs(t) }}</text>
            </g>
            <path :d="`M${plot.band.x0} ${plot.band.yTop} H${plot.band.x1} M${plot.band.x0} ${plot.band.yBottom} H${plot.band.x1}`" stroke-dasharray="4 3" fill="none" style="stroke: var(--kind-green-chip-fg)" />
            <text :x="BOX.left + 8" :y="plot.band.yTop - 5" font-size="10" font-weight="600" font-family="IBM Plex Sans, sans-serif" style="fill: var(--kind-green-chip-fg)">±{{ props.tolerance.toleranceDb }} dB to {{ formatPotAttenuationDb(props.tolerance.downToDb).replace('.0', '') }}</text>
            <text :x="BOX.left + 8" :y="BOX.bottom - 8" font-size="10" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-400">+ = left louder · − = right louder</text>
            <template v-if="plot.followedBeyond">
              <text :x="(plot.followedBeyond.x0 + plot.followedBeyond.x1) / 2" :y="BOX.top + 12" text-anchor="middle" font-size="10" font-weight="600" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-400">followed, not judged</text>
              <path :d="`M${plot.followedBeyond.x1} ${BOX.top} V${BOX.bottom}`" stroke-dasharray="3 3" class="stroke-neutral-400" />
              <text :x="plot.followedBeyond.x1 - 4" :y="BOX.bottom - 6" text-anchor="end" font-size="9.5" font-weight="600" font-family="IBM Plex Mono, monospace" fill="currentColor" class="text-neutral-500">{{ formatPotAttenuationDb(readings.followedDownToDb).replace('.0', '') }}</text>
            </template>
            <template v-if="plot.leave">
              <path :d="`M${plot.leave.x.toFixed(1)} ${BOX.top} V${BOX.bottom}`" stroke-dasharray="3 3" style="stroke: var(--kind-red-chip-fg)" />
              <text :x="plot.leave.x - 6" :y="BOX.top + 8" text-anchor="end" font-size="10" font-weight="600" font-family="IBM Plex Sans, sans-serif" style="fill: var(--kind-red-chip-fg)">leaves ±{{ props.tolerance.toleranceDb }} dB at ≈ {{ formatPotAttenuationDb(banner.leavesAtDb).replace('.0', '') }}</text>
            </template>
            <path :d="curvePath" fill="none" stroke-width="2" stroke-linejoin="round" stroke="currentColor" class="text-neutral-900 dark:text-neutral-100" />
            <circle v-for="(d, i) in stepDots" :key="i" :cx="d.x" :cy="d.y" r="3.5" :style="{ fill: d.bad ? 'var(--kind-red-chip-fg)' : undefined }" class="fill-neutral-900 dark:fill-neutral-100" />
            <circle v-if="plot.leave" :cx="plot.leave.x" :cy="plot.leave.y" r="5.5" fill="none" stroke-width="2" style="stroke: var(--kind-red-chip-fg)" />
            <text v-if="worstLabel" :x="worstLabel.x + 8" :y="worstLabel.y + 4" font-size="11" font-weight="600" font-family="IBM Plex Mono, monospace" style="fill: var(--kind-red-chip-fg)">{{ worstLabel.text }} dB</text>
            <text :x="BOX.right + 34" :y="BOX.bottom + 30" text-anchor="end" font-size="10" font-weight="600" font-family="IBM Plex Sans, sans-serif" fill="currentColor" class="text-neutral-500">Attenuation (dB)</text>
          </svg>

          <div class="grid grid-cols-[repeat(auto-fit,minmax(84px,1fr))] gap-2" data-pot-steps>
            <div
              v-for="c in chips"
              :key="c.atDb"
              class="flex flex-col items-center gap-0.5 rounded-lg border px-1.5 py-1.5 font-mono"
              :class="c.tone === 'bad' ? '' : 'border-neutral-200 dark:border-neutral-700'"
              :style="c.tone === 'bad' ? { backgroundColor: 'var(--kind-red-chip-bg)', borderColor: 'color-mix(in srgb, var(--kind-red-chip-fg) 35%, transparent)' } : undefined"
              :title="`The error at ${c.label}`"
            >
              <span class="text-[11px] text-neutral-500 dark:text-neutral-400">{{ c.label }}</span>
              <span class="whitespace-nowrap">
                <span class="text-[15px] font-semibold" :style="{ color: toneColor[c.tone] }">{{ c.value }}</span>
                <span v-if="c.unit" class="ml-[0.25em] text-[11px] text-neutral-400">{{ c.unit }}</span>
              </span>
            </div>
          </div>
        </MtCard>

        <MtCard hue="slate" title="The run" class="min-w-[260px] flex-[1_1_300px]" data-pot-run>
          <div class="flex flex-col">
            <div class="grid grid-cols-[88px_1fr] gap-x-3 border-b border-neutral-100 py-2 dark:border-neutral-800" :title="`The verdict is judged on each bin's mean error`">
              <span class="text-neutral-500 dark:text-neutral-400">Tolerance</span>
              <span class="flex flex-col"><span class="font-mono text-[15px] font-semibold">±{{ props.tolerance.toleranceDb }} <span class="text-[11px] font-normal text-neutral-400">dB</span></span><span class="text-[11.5px] text-neutral-400">to {{ formatPotAttenuationDb(props.tolerance.downToDb).replace('.0', '') }}</span></span>
            </div>
            <div class="grid grid-cols-[88px_1fr] gap-x-3 border-b border-neutral-100 py-2 dark:border-neutral-800" title="The deepest attenuation any record on the curve reached: below it the tone is too near the floor to be read.">
              <span class="text-neutral-500 dark:text-neutral-400">Followed to</span>
              <span class="flex flex-col"><span class="font-mono text-[15px] font-semibold">{{ formatPotAttenuationDb(readings.followedDownToDb).replace(' dB', '') }} <span class="text-[11px] font-normal text-neutral-400">dB</span></span><span class="text-[11.5px] text-neutral-400">{{ followedNote(readings, props.tolerance) }}</span></span>
            </div>
            <template v-if="live && records">
              <div class="grid grid-cols-[88px_1fr] gap-x-3 border-b border-neutral-100 py-2 dark:border-neutral-800" :title="`${live.validCount} on the curve, ${live.invalidCount} under the floor margin, ${live.discardedRecords} thrown away across a stream break or a range step.`">
                <span class="text-neutral-500 dark:text-neutral-400">Records</span>
                <span class="flex flex-col gap-1">
                  <span class="font-mono text-[15px] font-semibold">{{ records.valid }} / {{ records.total }}</span>
                  <span class="block h-1.5 w-full max-w-[180px] overflow-hidden rounded-[3px]" style="background-color: var(--kind-amber-chip-bg)"><span class="block h-full" :style="{ width: records.fraction * 100 + '%', backgroundColor: 'var(--kind-teal-chip-fg)' }"></span></span>
                  <span class="text-[11.5px] text-neutral-400">{{ records.missing }} missing<template v-if="records.discarded > 0"> · {{ records.discarded }} discarded</template></span>
                </span>
              </div>
              <div v-if="live.reference" class="grid grid-cols-[88px_1fr] gap-x-3 border-b border-neutral-100 py-2 dark:border-neutral-800">
                <span class="text-neutral-500 dark:text-neutral-400">Reference</span>
                <span class="flex flex-col">
                  <span class="font-mono text-[14px] font-semibold">
                    <span style="color: var(--kind-blue-chip-fg)">L {{ formatPotErrorDb(live.reference.leftGainDb).replace(' dB', '') }}</span>
                    <span class="ml-[0.25em] text-[11px] font-normal text-neutral-400">dB</span>
                    <span class="ml-2" style="color: var(--kind-orange-chip-fg)">R {{ formatPotErrorDb(live.reference.rightGainDb).replace(' dB', '') }}</span>
                    <span class="ml-[0.25em] text-[11px] font-normal text-neutral-400">dB</span>
                  </span>
                  <span class="text-[11.5px] text-neutral-400">{{ REFERENCE_WORDS[live.reference.mode] }}</span>
                </span>
              </div>
              <div class="grid grid-cols-[88px_1fr] gap-x-3 py-2">
                <span class="text-neutral-500 dark:text-neutral-400">Tone</span>
                <span class="flex flex-col"><span class="font-mono text-[15px] font-semibold">{{ live.frequencyHz.toFixed(1) }} <span class="text-[11px] font-normal text-neutral-400">Hz</span></span><span class="text-[11.5px] text-neutral-400">at {{ formatDbv(live.generatorAmpDbv) }}</span></span>
              </div>
            </template>
          </div>
        </MtCard>
      </div>
    </template>
  </div>
</template>

<style scoped>
.mt-card-sub-inline {
  white-space: nowrap;
}
</style>
