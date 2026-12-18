<script setup lang="ts">
/**
 * The FFT screen's Dynamic range tab: AES17 dynamic range, read off the THD+N the screen already
 * measures (dynamicRange/aes17.ts). The one setting is the DUT's full scale, stored with the
 * measurement (useChartDisplay); the weighting and the band are the Bandwidth & weighting panel's.
 */
import { computed } from 'vue'
import type { MetersFrame, NoiseFiguresFrame } from '../streaming/protocol'
import CollapsibleSection from './CollapsibleSection.vue'
import { useChartDisplay } from '../composables/useChartDisplay'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { weightingQualifier } from '../weighting'
import {
  conditionNotes,
  dynamicRange,
  dynamicRangeUnit,
  toneOffNote,
} from '../dynamicRange/aes17'

const props = defineProps<{
  meters: Record<number, MetersFrame | undefined>
  noise: Record<number, NoiseFiguresFrame | undefined>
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
const unit = computed(() => dynamicRangeUnit(weightingQualifier(noiseFrame.value?.weighting)))
const notes = computed(() =>
  noiseFrame.value
    ? conditionNotes(noiseFrame.value.measurementLoHz, noiseFrame.value.measurementHiHz, noiseFrame.value.mainsExcluded)
    : [],
)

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

function channelName(channel: number): string {
  return channel === 0 ? 'Left' : 'Right'
}

function vrms(dbv: number): string {
  const v = 10 ** (dbv / 20)
  return v >= 1 ? `${v.toPrecision(3)} Vrms` : `${(v * 1000).toPrecision(3)} mVrms`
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
</script>

<template>
  <CollapsibleSection
    title="Dynamic range (AES17)"
    icon="rangeY"
    tone="indigo"
    size="xs"
    hint="AES17 dynamic range: play a tone 60 dB below the DUT's full scale, and read full scale over the noise and distortion left with the tone taken out. That residual is the tone times THD+N, under the weighting and band set in the Bandwidth & weighting panel: 20 Hz – 20 kHz, A-weighted for the usual figure. AES17 uses a 997 Hz tone."
  >
    <div class="flex flex-col gap-3">
      <div class="flex flex-wrap items-end gap-4 text-xs text-neutral-500 dark:text-neutral-400">
        <label
          class="flex flex-col gap-1"
          title="The DUT's full-scale output in dBV: a DAC's level at 0 dB FS, or an amplifier's rated output. 2 Vrms is 6.02 dBV."
        >
          <span>Full scale (dBV)</span>
          <span class="flex items-center gap-2">
            <input
              type="number"
              step="0.1"
              :value="drafts.show('fullScale', dynamicRangeFullScaleDbv ?? '')"
              class="w-24 rounded border border-neutral-300 px-2 py-0.5 font-mono dark:border-neutral-700"
              data-dynamic-range-full-scale
              @input="drafts.type('fullScale', $event)"
              @change="onFullScaleChange"
              @blur="drafts.end('fullScale')"
            />
            <span v-if="dynamicRangeFullScaleDbv != null" class="font-mono">{{ vrms(dynamicRangeFullScaleDbv) }}</span>
          </span>
        </label>
        <button
          type="button"
          class="btn-panel"
          :disabled="toneOnScreen == null"
          title="Take the tone on screen as full scale: play the DUT at full scale first, press this, then turn the generator down 60 dB."
          @click="fullScaleFromTone"
        >
          Use the tone as full scale
        </button>
      </div>

      <p v-if="reading.kind === 'noFullScale'" class="text-xs text-neutral-500 dark:text-neutral-400" data-dynamic-range-message>
        Enter the DUT's full scale, or play it at full scale and press Use the tone as full scale. Then set the generator 60 dB lower and Run.
      </p>
      <p v-else-if="reading.kind === 'noReading'" class="text-xs text-neutral-500 dark:text-neutral-400" data-dynamic-range-message>
        No THD+N to read yet: Run with one tone playing.
      </p>
      <template v-else>
        <div
          v-for="ch in reading.channels"
          :key="ch.channel"
          class="flex flex-col gap-1"
          data-dynamic-range-channel
        >
          <p class="text-sm">
            <span class="text-neutral-500 dark:text-neutral-400">{{ channelName(ch.channel) }} · Dynamic range</span>
            <span class="ml-1 font-mono font-semibold" data-dynamic-range-value>{{ ch.dynamicRangeDb.toFixed(1) }} {{ unit }}</span>
            <span class="text-neutral-500 dark:text-neutral-400"> · residual</span>
            <span class="ml-1 font-mono">{{ ch.residualDbv.toFixed(1) }} dBV</span>
            <span class="text-neutral-500 dark:text-neutral-400"> · tone</span>
            <span class="ml-1 font-mono">{{ ch.toneReFullScaleDb.toFixed(1) }} dB FS</span>
          </p>
          <p v-if="ch.toneOff" class="text-xs text-amber-700 dark:text-amber-400">{{ toneOffNote(ch) }}</p>
        </div>
        <p v-for="ch in reading.noTone" :key="`none-${ch}`" class="text-xs text-neutral-500 dark:text-neutral-400" data-dynamic-range-no-tone>
          {{ channelName(ch) }} · no tone on this input.
        </p>
      </template>
      <p v-for="note in notes" :key="note" class="text-xs text-amber-700 dark:text-amber-400">{{ note }}</p>
    </div>
  </CollapsibleSection>
</template>
