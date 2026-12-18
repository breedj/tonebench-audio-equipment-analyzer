<script setup lang="ts">
/**
 * The FFT screen's Dynamic range tab (design: docs/design/FFT · Ripple and Dynamic range tabs,
 * 2026-12-18): AES17 dynamic range, read off the THD+N the screen already measures
 * (dynamicRange/aes17.ts). A strip with the DUT's full scale -- stored with the measurement
 * (useChartDisplay) -- and the method; an alert with a picture of where the tone is and where AES17
 * wants it, and a one-press fix; and a card per input. The weighting and the band are the Bandwidth
 * & weighting panel's.
 */
import { computed, ref } from 'vue'
import type { MetersFrame, NoiseFiguresFrame } from '../streaming/protocol'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { CHANNEL_INK } from '../filters/chain'
import { weightingQualifier } from '../weighting'
import {
  AES17_TONE_DBFS,
  channelNote,
  conditionNotes,
  dynamicRange,
  dynamicRangeUnit,
  methodLine,
  signed,
  toneAlert,
  toneScale,
} from '../dynamicRange/aes17'

const props = defineProps<{
  meters: Record<number, MetersFrame | undefined>
  noise: Record<number, NoiseFiguresFrame | undefined>
  /** Whether the staged stimulus has a level the fix can move -- see canOffsetStimulusLevels. */
  canAdjustGenerator?: boolean
}>()

const emit = defineEmits<{
  /** Move every level of the staged stimulus by this many dB: the alert's fix. */
  adjustGenerator: [offsetDb: number]
}>()

const { dynamicRangeFullScaleDbv } = useChartDisplay()

const channels = computed(() => [0, 1].filter((ch) => props.meters[ch]))

const reading = computed(() =>
  dynamicRange(
    dynamicRangeFullScaleDbv.value,
    channels.value.map((ch) => ({
      channel: ch,
      fundamentalDbv: props.meters[ch]?.fundamentalDbv ?? null,
      thdNPercent: props.meters[ch]?.thdNPercent ?? null,
    })),
  ),
)

/** The noise frame the figures were read under: the first channel that has one. */
const noiseFrame = computed(() => channels.value.map((ch) => props.noise[ch]).find((n) => n) ?? null)
const qualifier = computed(() => weightingQualifier(noiseFrame.value?.weighting))
const unit = computed(() => dynamicRangeUnit(qualifier.value))
const notes = computed(() =>
  noiseFrame.value
    ? conditionNotes(noiseFrame.value.measurementLoHz, noiseFrame.value.measurementHiHz, noiseFrame.value.mainsExcluded)
    : [],
)

// ---- The alert ----
const alert = computed(() => toneAlert(reading.value))
// "Keep as is" hides it for the tone it was pressed for; a tone that moves by more than the
// standard's own tolerance brings it back, being a different capture.
const keptAtDbfs = ref<number | null>(null)
const alertShown = computed(() => {
  const a = alert.value
  if (!a) return false
  return keptAtDbfs.value === null || Math.abs(a.toneReFullScaleDb - keptAtDbfs.value) > 1
})

function keep() {
  if (alert.value) keptAtDbfs.value = alert.value.toneReFullScaleDb
}

function fix() {
  if (alert.value) emit('adjustGenerator', alert.value.correctionDb)
}

// The picture: a bar of dB FS with the AES17 tone, the tone on screen, and an arrow between.
const SVG_W = 560
const BAR_LEFT = 20
const BAR_RIGHT = 540
const scale = computed(() => toneScale(alert.value?.toneReFullScaleDb ?? 0))
const xFor = (dbfs: number) =>
  BAR_LEFT + ((BAR_RIGHT - BAR_LEFT) * (Math.min(scale.value.hi, Math.max(scale.value.lo, dbfs)) - scale.value.lo)) / (scale.value.hi - scale.value.lo)
const aesX = computed(() => xFor(AES17_TONE_DBFS))
const toneX = computed(() => xFor(alert.value?.toneReFullScaleDb ?? 0))
// The tone's label hangs left of its marker when there is no room to its right.
const toneLabelEnd = computed(() => toneX.value > SVG_W / 2)

/** The tone on screen, for "Use the tone as full scale": the first channel that measured one. */
const toneOnScreen = computed(() => {
  for (const ch of channels.value) {
    const dbv = props.meters[ch]?.fundamentalDbv
    const thdN = props.meters[ch]?.thdNPercent
    // Not an input with nothing on it, whose "fundamental" is its loudest noise bin.
    if (dbv != null && Number.isFinite(dbv) && thdN != null && thdN < 100) return dbv
  }
  return null
})

function fullScaleFromTone() {
  if (toneOnScreen.value != null) dynamicRangeFullScaleDbv.value = Math.round(toneOnScreen.value * 100) / 100
}

const channelName = (channel: number) => (channel === 0 ? 'Left' : 'Right')
const channelLetter = (channel: number) => (channel === 0 ? 'L' : 'R')
const ink = (channel: number) => (channel === 0 ? CHANNEL_INK.left : CHANNEL_INK.right)

function vrms(dbv: number): string {
  const v = 10 ** (dbv / 20)
  return v >= 1 ? `${v.toFixed(2)} Vrms` : `${(v * 1000).toPrecision(3)} mVrms`
}

// A draft while typing, the value on commit: this tab re-renders on every frame while running.
const drafts = useNumberDrafts()

function onFullScaleChange(event: Event) {
  drafts.end('fullScale')
  const input = event.target as HTMLInputElement
  if (input.value.trim() === '') {
    dynamicRangeFullScaleDbv.value = null
    return
  }
  const next = Number(input.value)
  if (!Number.isFinite(next) || Math.abs(next) > 100) {
    input.value = dynamicRangeFullScaleDbv.value == null ? '' : String(dynamicRangeFullScaleDbv.value)
    return
  }
  dynamicRangeFullScaleDbv.value = next
}

const toolButton =
  'h-[26px] rounded-[7px] border border-neutral-200 bg-[var(--surface-panel)] px-2.5 text-[12px] font-semibold text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'
</script>

<template>
  <div class="@container flex flex-col gap-3" data-dynamic-range-tab>
    <div
      class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[9px] border border-neutral-200 bg-[var(--surface-control)] px-3 py-2 text-[12px] text-neutral-500 dark:border-neutral-700 dark:text-neutral-400"
    >
      <label
        class="flex items-center gap-2"
        title="The DUT's full-scale output in dBV: a DAC's level at 0 dB FS, or an amplifier's rated output. 2 Vrms is 6.02 dBV."
      >
        <span>Full scale</span>
        <span class="inline-flex h-7 w-[90px] items-center gap-1 rounded-[7px] border border-neutral-300 bg-[var(--surface-panel)] px-2 dark:border-neutral-600">
          <input
            type="number"
            step="0.1"
            :value="drafts.show('fullScale', dynamicRangeFullScaleDbv ?? '')"
            class="min-w-0 flex-1 border-none bg-transparent p-0 font-mono text-[12.5px] text-neutral-900 outline-none dark:text-neutral-100"
            data-dynamic-range-full-scale
            @input="drafts.type('fullScale', $event)"
            @change="onFullScaleChange"
            @blur="drafts.end('fullScale')"
          />
          <span class="text-[11px] text-neutral-400">dBV</span>
        </span>
      </label>
      <span v-if="dynamicRangeFullScaleDbv != null" class="font-mono">= {{ vrms(dynamicRangeFullScaleDbv) }}</span>
      <button
        type="button"
        :class="toolButton"
        :disabled="toneOnScreen == null"
        title="Take the tone on screen as full scale: play the DUT at full scale first, press this, then turn the generator down 60 dB."
        @click="fullScaleFromTone"
      >
        Use the tone as full scale
      </button>
      <span class="flex-1" />
      <span class="text-[11.5px] text-neutral-400" data-dynamic-range-method>{{ methodLine(qualifier) }}</span>
    </div>

    <p v-if="reading.kind === 'noFullScale'" class="text-xs text-neutral-500 dark:text-neutral-400" data-dynamic-range-message>
      Enter the DUT's full scale, or play it at full scale and press Use the tone as full scale. Then set the generator 60 dB lower and Run.
    </p>
    <p v-else-if="reading.kind === 'noReading'" class="text-xs text-neutral-500 dark:text-neutral-400" data-dynamic-range-message>
      No THD+N to read yet: Run with one tone playing.
    </p>
    <template v-else>
      <div
        v-if="alert && alertShown"
        role="alert"
        class="flex flex-wrap items-center gap-3.5 rounded-[10px] border border-orange-200 bg-orange-50 px-3.5 py-2.5 dark:border-orange-900/60 dark:bg-orange-950/30"
        data-dynamic-range-alert
      >
        <div class="flex min-w-[260px] flex-1 flex-col gap-1 text-orange-800 dark:text-orange-200">
          <span class="text-[13.5px] font-semibold">{{ alert.headline }}</span>
          <span class="text-[12px]">{{ alert.body }}</span>
          <div class="mt-1 flex flex-wrap gap-2">
            <button
              v-if="canAdjustGenerator"
              type="button"
              class="h-[30px] rounded-[7px] border border-orange-600 bg-orange-600 px-2.5 text-[12px] font-semibold text-white hover:bg-orange-700"
              :title="`Moves every level of the stimulus by ${signed(alert.correctionDb)} dB, so the tone lands at −60 dB FS through a DUT whose gain stays the same.`"
              data-dynamic-range-fix
              @click="fix"
            >
              {{ alert.action }}
            </button>
            <button
              type="button"
              class="h-[30px] rounded-[7px] border border-orange-200 bg-[var(--surface-panel)] px-2.5 text-[12px] font-semibold text-orange-800 dark:border-orange-900/60 dark:text-orange-200"
              title="Hide this for the tone on screen. It comes back when the tone moves."
              @click="keep"
            >
              Keep as is
            </button>
          </div>
        </div>
        <svg
          :viewBox="`0 0 ${SVG_W} 92`"
          class="block h-auto w-full max-w-[560px] shrink"
          role="img"
          :aria-label="`Tone level against full scale: the tone is at ${signed(alert.toneReFullScaleDb)} dB FS, AES17 wants −60 dB FS`"
        >
          <rect :x="BAR_LEFT" y="30" :width="BAR_RIGHT - BAR_LEFT" height="12" rx="6" class="fill-slate-100 dark:fill-neutral-800" />
          <rect :x="aesX - 5.2" y="30" width="10.4" height="12" fill="#a7f3d0" />
          <path :d="`M${aesX} 22 V50`" stroke="#059669" stroke-width="2" />
          <text :x="aesX" y="16" text-anchor="middle" font-size="10.5" font-weight="600" class="fill-emerald-700 dark:fill-emerald-400">AES17 tone: −60 dB FS</text>
          <path :d="`M${toneX} 22 V50`" stroke="#dc2626" stroke-width="2.5" />
          <circle :cx="toneX" cy="36" r="5" fill="#dc2626" />
          <text
            :x="toneLabelEnd ? toneX - 4 : toneX + 4"
            y="16"
            :text-anchor="toneLabelEnd ? 'end' : 'start'"
            font-size="10.5"
            font-weight="600"
            class="fill-red-700 dark:fill-red-400"
            >your tone: {{ signed(alert.toneReFullScaleDb) }} dB FS</text
          >
          <template v-if="Math.abs(toneX - aesX) > 30">
            <path
              :d="`M${toneX > aesX ? toneX - 10 : toneX + 10} 58 H${toneX > aesX ? aesX + 10 : aesX - 10}`"
              class="stroke-slate-400"
              stroke-width="1.5"
              stroke-dasharray="4 3"
            />
            <path
              :d="toneX > aesX ? `M${aesX + 10} 54 l-8 4 8 4` : `M${aesX - 10} 54 l8 4 -8 4`"
              fill="none"
              class="stroke-slate-400"
              stroke-width="1.5"
            />
            <text :x="(toneX + aesX) / 2" y="72" text-anchor="middle" font-size="10.5" font-weight="600" class="fill-slate-500 dark:fill-neutral-400">{{ alert.action.toLowerCase() }}</text>
          </template>
          <text v-for="t in scale.ticks" :key="t" :x="xFor(t)" y="88" text-anchor="middle" font-size="9.5" font-weight="500" class="fill-slate-400 font-mono">{{ t === 0 ? '0' : signed(t).replace('.0', '') }}</text>
        </svg>
      </div>

      <div class="grid gap-3 @3xl:grid-cols-2">
        <section
          v-for="ch in reading.channels"
          :key="ch.channel"
          class="flex min-w-0 flex-col gap-2 rounded-[10px] border border-neutral-200 bg-[var(--surface-panel)] pb-3 pl-[18px] pr-3.5 pt-2.5 dark:border-neutral-700"
          :style="{ boxShadow: `inset 4px 0 0 ${ink(ch.channel)}` }"
          data-dynamic-range-channel
        >
          <div class="flex items-center gap-2">
            <span class="inline-flex h-5 items-center rounded px-[7px] text-[11px] font-bold text-white" :style="{ backgroundColor: ink(ch.channel) }">{{ channelLetter(ch.channel) }}</span>
            <span class="text-[12.5px] font-semibold">{{ channelName(ch.channel) }}</span>
            <span
              v-if="ch.toneOff"
              class="inline-flex h-[18px] items-center rounded-full bg-orange-100 px-[7px] text-[10.5px] font-bold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300"
              >not per AES17</span
            >
          </div>
          <div class="flex flex-wrap items-end gap-x-6 gap-y-2">
            <div class="flex flex-col gap-0.5">
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Dynamic range</span>
              <span class="whitespace-nowrap font-mono">
                <span
                  class="text-[30px] font-semibold"
                  :class="ch.toneOff ? 'text-neutral-400 dark:text-neutral-500' : 'text-indigo-700 dark:text-indigo-300'"
                  data-dynamic-range-value
                  >{{ ch.dynamicRangeDb.toFixed(1) }}</span
                >
                <span class="text-[13px] text-neutral-400">{{ ` ${unit}` }}</span>
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Residual</span>
              <span class="whitespace-nowrap font-mono">
                <span class="text-[16px] font-semibold">{{ signed(ch.residualDbv) }}</span>
                <span class="text-[11px] text-neutral-400"> dBV</span>
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Tone</span>
              <span class="whitespace-nowrap font-mono">
                <span class="text-[16px] font-semibold" :class="ch.toneOff ? 'text-red-700 dark:text-red-400' : ''">{{ signed(ch.toneReFullScaleDb) }}</span>
                <span class="text-[11px] text-neutral-400"> dB FS</span>
              </span>
            </div>
          </div>
          <span v-if="channelNote(ch)" class="text-[11.5px] text-neutral-400">{{ channelNote(ch) }}</span>
        </section>
        <section
          v-for="ch in reading.noTone"
          :key="`none-${ch}`"
          class="flex min-w-0 flex-col gap-2 rounded-[10px] border border-dashed border-neutral-300 bg-[var(--surface-control)] pb-3 pl-[18px] pr-3.5 pt-2.5 dark:border-neutral-600"
          data-dynamic-range-no-tone
        >
          <div class="flex items-center gap-2">
            <span
              class="inline-flex h-5 items-center rounded px-[7px] text-[11px] font-bold"
              :style="{ backgroundColor: `${ink(ch)}33`, color: ink(ch) }"
              >{{ channelLetter(ch) }}</span
            >
            <span class="text-[12.5px] font-semibold text-neutral-500 dark:text-neutral-400">{{ channelName(ch) }}</span>
          </div>
          <span class="text-[13px] text-neutral-600 dark:text-neutral-300">No tone on this input</span>
          <span class="text-[11.5px] text-neutral-400">
            Play the generator on {{ channelLetter(ch) }} as well (Generator › Play on) to read both channels.
          </span>
        </section>
      </div>
    </template>
    <p v-for="n in notes" :key="n" class="text-xs text-amber-700 dark:text-amber-400">{{ n }}</p>
  </div>
</template>
