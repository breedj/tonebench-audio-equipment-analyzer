<script setup lang="ts">
import { computed } from 'vue'
import type { ThdSweepPoint } from '../api/client'
import CollapsibleSection from './CollapsibleSection.vue'
import {
  formatBandHz,
  noiseModulation,
  noiseModulationLeftOut,
  noiseModulationSummary,
  type NoiseModulationReading,
} from '../sweep/noiseModulation'

/**
 * The THD-vs-amplitude screen's Noise modulation tab: per channel, each one-third-octave band's
 * quietest and loudest reading across the sweep's levels, against the spread noise alone would show
 * (sweep/noiseModulation.ts). One block for the live run and one per stored result on the chart.
 */
const props = defineProps<{
  /** The runs to read: the live one first, then each stored result drawn on the chart. */
  runs: { key: string; label: string | null; points: readonly ThdSweepPoint[]; averages: number }[]
  /** A sweep is running: its points arrive without their noise bands, which come with the finished run. */
  running?: boolean
}>()

interface Block {
  key: string
  label: string | null
  channel: number
  reading: NoiseModulationReading
}

const blocks = computed<Block[]>(() => {
  const out: Block[] = []
  for (const run of props.runs) {
    const channels = [...new Set(run.points.filter((p) => p.noiseBands).map((p) => p.channel))].sort()
    if (channels.length === 0) {
      if (run.label === null) out.push({ key: run.key, label: null, channel: -1, reading: { kind: 'tooFew', levels: 0 } })
      continue
    }
    for (const channel of channels)
      out.push({ key: `${run.key}:${channel}`, label: run.label, channel, reading: noiseModulation(run.points, channel, run.averages) })
  }
  return out
})

function channelName(channel: number): string {
  return channel === 0 ? 'Left' : channel === 1 ? 'Right' : ''
}

function dbv(value: number): string {
  return `${value.toFixed(1)}`
}
</script>

<template>
  <CollapsibleSection
    title="Noise modulation"
    icon="waveform"
    tone="pink"
    size="xs"
    hint="How far the noise moves with the signal. At every level of the sweep the noise is read in each one-third-octave band, with the tone and its harmonics cut out; a band whose noise changes with the level is noise modulation. A spread no larger than what noise alone would show across these levels is drawn grey. Use a low tone (41 Hz is usual) so its harmonics leave most bands clear, and hold the input range (Ranging Manual), since the analyzer's own floor steps with the range."
  >
    <div class="flex flex-col gap-4">
      <div v-for="block in blocks" :key="block.key" class="flex flex-col gap-2" data-noise-modulation-block>
        <p v-if="block.label || block.channel >= 0" class="text-xs font-medium text-neutral-600 dark:text-neutral-300">
          <span v-if="block.label">{{ block.label }} · </span>{{ channelName(block.channel) }}
        </p>
        <p v-if="running && block.label === null && block.channel < 0" class="text-sm" data-noise-modulation-headline>
          Read when the sweep ends: each level's noise bands arrive with the finished run.
        </p>
        <p v-else class="text-sm" data-noise-modulation-headline>{{ noiseModulationSummary(block.reading) }}</p>
        <p v-if="noiseModulationLeftOut(block.reading)" class="text-xs text-amber-700 dark:text-amber-400">
          {{ noiseModulationLeftOut(block.reading) }}
        </p>
        <div v-if="block.reading.kind === 'bands'" class="overflow-x-auto">
          <table class="w-full min-w-[30rem] table-fixed text-left text-sm">
            <thead>
              <tr class="text-xs text-neutral-500 dark:text-neutral-400">
                <th class="w-[16%] py-1 pr-4 font-medium" title="The band's centre frequency.">Band (Hz)</th>
                <th class="w-[18%] py-1 pr-4 font-medium" title="The quietest the band read across the levels, with the output level it read it at.">Lowest (dBV)</th>
                <th class="w-[18%] py-1 pr-4 font-medium" title="The loudest the band read across the levels.">Highest (dBV)</th>
                <th class="w-[16%] py-1 pr-4 font-medium" title="Highest less lowest: how far the band moved.">Spread (dB)</th>
                <th class="py-1 font-medium" title="How far a band this narrow moves from noise alone across this many levels. A spread at or below it is not a finding.">Scatter (dB)</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="band in block.reading.bands"
                :key="band.centreHz"
                class="border-t border-neutral-100 font-mono dark:border-neutral-800"
                :class="
                  band.spreadDb <= band.scatterDb
                    ? 'text-neutral-400 dark:text-neutral-600'
                    : band === block.reading.headline
                      ? 'font-semibold text-pink-700 dark:text-pink-400'
                      : ''
                "
                :data-noise-band-above="band.spreadDb > band.scatterDb ? '' : undefined"
              >
                <td class="py-1 pr-4">{{ formatBandHz(band.centreHz) }}</td>
                <td class="py-1 pr-4" :title="`At ${band.atMinLevelDbv.toFixed(1)} dBV out`">{{ dbv(band.minDbv) }}</td>
                <td class="py-1 pr-4" :title="`At ${band.atMaxLevelDbv.toFixed(1)} dBV out`">{{ dbv(band.maxDbv) }}</td>
                <td class="py-1 pr-4">{{ band.spreadDb.toFixed(1) }}</td>
                <td class="py-1">{{ band.scatterDb.toFixed(1) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </CollapsibleSection>
</template>
