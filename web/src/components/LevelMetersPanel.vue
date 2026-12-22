<script setup lang="ts">
/**
 * The FFT screen's Meters tab (2026-12-22): live level meters on both inputs -- dBFS, RMS in dBV or
 * dBu, VU, and a programme meter on a BBC, EBU, DIN or Nordic scale. A card per meter, each with the
 * settings that are its own.
 *
 * <p>The levels come about 25 times a second from the analyzer, which runs the ballistics on the
 * sample stream (Tonebench.Dsp.LevelMeter); this tab puts them on scales and keeps the highest. It
 * reads what the inputs are doing now: nothing here belongs to a capture, so a stopped analyzer
 * leaves the needles at rest and only the highest readings standing.</p>
 */
import { computed, ref, watch } from 'vue'
import type { LevelMetersFrame } from '../streaming/protocol'
import { CHANNEL_INK } from '../filters/chain'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { holdHighest, meterValue, type MeterLevels } from '../levelMeters/readings'
import { DBFS_SCALE, describeDbu, formatDb, PPM_SCALES, ppmScale, rmsScale, VU_SCALE } from '../levelMeters/scales'
import {
  METERS,
  ppmReferenceDbu,
  toggleMeter,
  validReference,
  withPpmScale,
  type LevelMeterSettings,
  type MeterId,
} from '../levelMeters/settings'
import LevelBar from './LevelBar.vue'
import LevelNeedle from './LevelNeedle.vue'
import SegmentedToggle from './SegmentedToggle.vue'

const settings = defineModel<LevelMeterSettings>('settings', { required: true })

const props = defineProps<{
  frames: Record<number, LevelMetersFrame | undefined>
  running: boolean
  /** The inputs being analysed: 0 left, 1 right. */
  channels: readonly number[]
  /** The open measurement, whose change clears the highest readings. */
  subject: number | null
}>()

const highest = ref<Record<number, MeterLevels>>({})
function reset() {
  highest.value = {}
}

// Each input's own frame, so a left frame does not count the right one's a second time.
for (const channel of [0, 1]) {
  watch(
    () => props.frames[channel],
    (frame) => {
      if (frame && props.running) highest.value = { ...highest.value, [channel]: holdHighest(highest.value[channel] ?? null, frame) }
    },
  )
}
watch(() => props.running, (running) => { if (running) reset() })
watch(() => props.subject, reset)

const NAMES = [
  { letter: 'L', name: 'Left', ink: CHANNEL_INK.left },
  { letter: 'R', name: 'Right', ink: CHANNEL_INK.right },
] as const

const levelsNow = (channel: number): MeterLevels | null => (props.running ? (props.frames[channel] ?? null) : null)
const intervalMs = computed(() => {
  const frame = props.channels.map((c) => props.frames[c]).find((f) => f)
  return props.running && frame ? Math.round(frame.intervalS * 1000) : 300
})

const programme = computed(() => ppmScale(settings.value.ppmScale))

function format(id: MeterId, value: number): string {
  return id === 'ppm' ? programme.value.format(value) : formatDb(value)
}
function unitOf(id: MeterId): string {
  if (id === 'dbfs') return 'dBFS'
  if (id === 'rms') return settings.value.rmsUnit === 'dbu' ? 'dBu' : 'dBV'
  if (id === 'vu') return 'VU'
  return programme.value.unit
}

function rowsOf(id: MeterId) {
  return props.channels.map((channel) => {
    const now = levelsNow(channel)
    const held = highest.value[channel] ?? null
    const value = now ? meterValue(id, now, settings.value) : null
    const max = held ? meterValue(id, held, settings.value) : null
    const reading = value === null ? '—' : format(id, value)
    const maxReading = max === null ? '—' : format(id, max)
    return {
      ...NAMES[channel]!,
      value,
      highest: max,
      reading,
      maxReading,
      over: id === 'dbfs' && (held?.over ?? false),
      label: `${NAMES[channel]!.name} input: ${reading} ${unitOf(id)}, highest ${maxReading} ${unitOf(id)}`,
    }
  })
}

const cards = computed(() =>
  METERS.filter((meter) => settings.value.shown.includes(meter.id)).map((meter) => {
    const rows = rowsOf(meter.id)
    const loudest = Math.max(-Infinity, ...rows.map((r) => r.highest ?? -Infinity))
    return {
      ...meter,
      unit: unitOf(meter.id),
      rows,
      needle: meter.id === 'vu' || (meter.id === 'ppm' && programme.value.needle),
      scale:
        meter.id === 'dbfs' ? DBFS_SCALE : meter.id === 'vu' ? VU_SCALE : meter.id === 'ppm' ? programme.value : rmsScale(Number.isFinite(loudest) ? loudest : 0),
    }
  }),
)

// The largest sine each input takes on the range in force, which is what 0 dBFS is.
const fullScale = computed(() => {
  const frame = props.running ? props.channels.map((c) => props.frames[c]).find((f) => f) : undefined
  return frame ? `0 dBFS = ${formatDb(frame.fullScaleDbv)} dBV on this input range` : null
})

const RMS_TIMES = [
  { value: 'fast' as const, label: 'Fast', title: 'Averaged over 125 ms.' },
  { value: 'slow' as const, label: 'Slow', title: 'Averaged over 1 s, for a level that will not stand still.' },
]
const RMS_UNITS = [
  { value: 'dbv' as const, label: 'dBV', title: '0 dBV is 1 V rms.' },
  { value: 'dbu' as const, label: 'dBu', title: '0 dBu is 0.775 V rms.' },
]
const rmsTime = computed({ get: () => settings.value.rmsTime, set: (rmsTime) => (settings.value = { ...settings.value, rmsTime }) })
const rmsUnit = computed({ get: () => settings.value.rmsUnit, set: (rmsUnit) => (settings.value = { ...settings.value, rmsUnit }) })

// Drafts while typing, this tab re-rendering on every frame.
const drafts = useNumberDrafts()
function commitReference(key: 'vuReferenceDbu' | 'ppmReferenceDbu', event: Event) {
  drafts.end(key)
  const input = event.target as HTMLInputElement
  const next = input.value.trim() === '' ? NaN : Number(input.value)
  if (validReference(next)) settings.value = { ...settings.value, [key]: next }
  else input.value = String(key === 'vuReferenceDbu' ? settings.value.vuReferenceDbu : ppmReferenceDbu(settings.value))
}
</script>

<template>
  <div class="@container flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <div class="tb-segment-track flex" role="group" aria-label="Meters shown">
        <button
          v-for="meter in METERS"
          :key="meter.id"
          type="button"
          class="tb-segment px-3"
          :class="settings.shown.includes(meter.id) ? 'tb-segment-on' : ''"
          :aria-pressed="settings.shown.includes(meter.id)"
          :title="meter.title"
          @click="settings = toggleMeter(settings, meter.id)"
        >
          {{ meter.name }}
        </button>
      </div>
      <p v-if="!running" class="text-[12px] text-neutral-500 dark:text-neutral-400">Press Run: the meters read the inputs while the analyzer is running.</p>
      <button type="button" class="btn-secondary ml-auto h-7 py-0" title="Forget the highest readings and the over mark." @click="reset">Reset highest</button>
    </div>

    <!-- Two by two, or four in a row where there is room for the needles; the tab's own width decides,
         as it may stand in a window of its own. -->
    <div class="grid gap-3" :class="cards.length > 1 ? '@min-[760px]:grid-cols-2' + (cards.length === 4 ? ' @min-[1640px]:grid-cols-4' : cards.length === 3 ? ' @min-[1240px]:grid-cols-3' : '') : ''">
      <section
        v-for="card in cards"
        :key="card.id"
        class="flex flex-col gap-2.5 rounded-lg border border-neutral-200 bg-[var(--surface-panel)] p-3 dark:border-neutral-800"
        :aria-label="card.name"
      >
        <header class="flex min-h-[32px] flex-wrap items-center gap-2" :title="card.title">
          <h3 class="text-[13px] font-semibold">{{ card.name }}</h3>
          <template v-if="card.id === 'rms'">
            <SegmentedToggle v-model="rmsTime" :options="RMS_TIMES" group-label="Averaging" class="ml-auto w-[112px]" />
            <SegmentedToggle v-model="rmsUnit" :options="RMS_UNITS" group-label="Unit" class="w-[112px]" />
          </template>
          <label v-else-if="card.id === 'vu'" class="ml-auto flex items-center gap-1.5 text-[12px]" :title="`The level that reads 0 VU: ${describeDbu(settings.vuReferenceDbu)}.`">
            0 VU at
            <input
              type="number"
              step="any"
              class="tb-input tb-input-sm w-16!"
              :value="drafts.show('vuReferenceDbu', settings.vuReferenceDbu)"
              @input="drafts.type('vuReferenceDbu', $event)"
              @change="commitReference('vuReferenceDbu', $event)"
            />
            dBu
          </label>
          <template v-else-if="card.id === 'ppm'">
            <select
              class="tb-input tb-input-sm ml-auto w-auto!"
              aria-label="Programme meter scale"
              :title="programme.title"
              :value="settings.ppmScale"
              @change="settings = withPpmScale(settings, ($event.target as HTMLSelectElement).value as LevelMeterSettings['ppmScale'])"
            >
              <option v-for="scale in PPM_SCALES" :key="scale.id" :value="scale.id">{{ scale.name }}</option>
            </select>
            <label class="flex items-center gap-1.5 text-[12px]" :title="`The level that reads ${programme.referenceMark}: ${describeDbu(ppmReferenceDbu(settings))}.`">
              {{ programme.referenceMark }} at
              <input
                type="number"
                step="any"
                class="tb-input tb-input-sm w-16!"
                :value="drafts.show('ppmReferenceDbu', ppmReferenceDbu(settings))"
                @input="drafts.type('ppmReferenceDbu', $event)"
                @change="commitReference('ppmReferenceDbu', $event)"
              />
              dBu
            </label>
          </template>
          <span v-else-if="fullScale" class="ml-auto text-[11.5px] text-neutral-500 dark:text-neutral-400">{{ fullScale }}</span>
        </header>

        <div v-if="card.needle" class="grid gap-2" :class="card.rows.length > 1 ? 'grid-cols-2' : 'grid-cols-1 justify-items-center'">
          <LevelNeedle
            v-for="row in card.rows"
            :key="row.letter"
            :scale="card.scale"
            :value="row.value"
            :highest="row.highest"
            :legend="card.id === 'vu' ? 'VU' : programme.name"
            :ink="row.ink"
            :interval-ms="intervalMs"
            :label="row.label"
          />
        </div>
        <LevelBar v-else :scale="card.scale" :rows="card.rows" :interval-ms="intervalMs" :plain="card.id === 'rms'" />

        <dl class="mt-auto grid gap-x-8 gap-y-1" :class="card.rows.length > 1 ? 'grid-cols-2' : 'grid-cols-1'">
          <div v-for="row in card.rows" :key="row.letter" class="flex items-baseline gap-1.5 whitespace-nowrap">
            <dt class="text-[13px] font-bold" :style="{ color: row.ink }">{{ row.letter }}</dt>
            <dd class="min-w-[3.4em] text-right text-[17px] font-semibold tabular-nums">{{ row.reading }}</dd>
            <dd class="text-[11px] text-neutral-500 dark:text-neutral-400">{{ card.unit }}</dd>
            <dd class="ml-auto text-[11.5px] tabular-nums text-neutral-500 dark:text-neutral-400" title="The highest reading since Run or Reset highest.">max {{ row.maxReading }}</dd>
            <dd
              v-if="row.over"
              class="rounded bg-red-600 px-1.5 text-[10.5px] font-bold text-white"
              title="A sample reached the converter's full scale: this input clipped. It stays until Reset highest or the next Run."
            >
              OVER
            </dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</template>
