<script setup lang="ts">
/**
 * One sine with its three amplitudes read off it, and the band between them that is the crest
 * factor.
 *
 * <p>The band is the only part that moves with the figures: zero stays in the middle and the peak
 * stays at the top whatever the voltage is, because what the picture says is <em>where</em> the
 * three amplitudes are, and a sine drawn to scale would be a hairline at 10 mV. So the one thing
 * that is drawn to scale is the ratio between rms and peak, which is the quantity the calculator
 * is about.</p>
 */
import { computed } from 'vue'
import {
  CREST_LEFT_X,
  CREST_PEAK_Y,
  CREST_RIGHT_X,
  CREST_ZERO_Y,
  crestFigure,
} from './levelsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => crestFigure(props))

const troughY = 2 * CREST_ZERO_Y - CREST_PEAK_Y
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 230"
      role="img"
      aria-label="A sine wave with its rms level, peak and peak-to-peak amplitudes marked, and the band between rms and peak drawn to the crest factor."
    >
      <!-- The rms band, in the tone the Vrms answer carries. Drawn first so the wave rides over it. -->
      <path
        v-if="figure.showRmsBand"
        :d="`M${CREST_LEFT_X} ${figure.rmsTopY} H${CREST_RIGHT_X} V${figure.rmsBottomY} H${CREST_LEFT_X} Z`"
        fill="var(--kind-violet-chip-bg)"
        stroke="none"
      />
      <path
        :d="`M${CREST_LEFT_X} ${CREST_ZERO_Y} H${CREST_RIGHT_X}`"
        class="faint dashed"
        stroke-width="1.2"
      />
      <text :x="CREST_RIGHT_X + 8" :y="CREST_ZERO_Y + 4" class="muted">0 V</text>

      <!-- The peak and trough rules, each in its own amplitude's tone. -->
      <path
        :d="`M${CREST_LEFT_X} ${CREST_PEAK_Y} H${CREST_RIGHT_X}`"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="1"
        stroke-dasharray="2 4"
        stroke-opacity="0.6"
      />
      <path
        :d="`M${CREST_LEFT_X} ${troughY} H${CREST_RIGHT_X}`"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="1"
        stroke-dasharray="2 4"
        stroke-opacity="0.6"
      />
      <path
        v-if="figure.showRmsBand"
        :d="`M${CREST_LEFT_X} ${figure.rmsTopY} H${CREST_RIGHT_X}`"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="1.6"
        stroke-dasharray="6 4"
      />

      <path :d="figure.path" stroke-width="2.2" />

      <!-- Peak to peak, spanning the whole wave. -->
      <path
        d="M70 32 V198 M64 40 70 31 76 40 M64 190 70 199 76 190"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text x="16" y="110" font-size="12.5" font-weight="600" fill="var(--kind-orange-chip-fg)">
        Pk-pk
      </text>
      <text x="16" y="127" fill="var(--kind-orange-chip-fg)">{{ figure.peakToPeakLabel }}</text>

      <!-- Peak, from zero to the top. -->
      <path
        d="M690 113 V32 M684 40 690 31 696 40"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text
        x="744"
        y="70"
        text-anchor="end"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        Peak
      </text>
      <text x="744" y="87" text-anchor="end" fill="var(--kind-blue-chip-fg)">
        {{ figure.peakLabel }}
      </text>

      <!-- The rms reading, on the band's own level. -->
      <rect
        v-if="figure.rmsLabel"
        x="540"
        :y="figure.rmsTopY - 26"
        width="110"
        height="22"
        rx="6"
        fill="var(--kind-violet-chip-bg)"
        stroke="none"
      />
      <text
        v-if="figure.rmsLabel"
        x="549"
        :y="figure.rmsTopY - 10"
        font-weight="600"
        fill="var(--kind-violet-chip-fg)"
      >
        {{ figure.rmsLabel }}
      </text>
    </svg>
  </figure>
</template>
