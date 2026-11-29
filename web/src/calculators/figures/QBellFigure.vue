<script setup lang="ts">
/**
 * A resonance, with its centre, its two −3 dB corners and the bandwidth between them.
 *
 * <p>Drawn on a log frequency axis, because that is the only axis on which the two corners sit
 * symmetrically about the centre — which is the whole fact the figure exists to make visible, and
 * the reason a bandwidth in hertz and one in octaves are two different readings of one resonance.
 * The curve is the same `bandpassDb` the corners are found with, so the drawing and the numbers
 * beside it cannot say different things.</p>
 */
import { computed } from 'vue'
import {
  BELL_BASE_Y,
  BELL_LEFT_X,
  BELL_RIGHT_X,
  BELL_TOP_Y,
  qBellFigure,
} from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => qBellFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 230"
      role="img"
      aria-label="A resonance curve on a logarithmic frequency axis, with its centre, its two three decibel corners and the bandwidth between them marked."
    >
      <path
        :d="`M${BELL_LEFT_X} ${BELL_TOP_Y} V${BELL_BASE_Y} H${BELL_RIGHT_X}`"
        class="faint"
        stroke-width="1.4"
      />
      <path :d="`M${BELL_LEFT_X} ${BELL_TOP_Y} H${BELL_RIGHT_X}`" class="faint dashed" />
      <text :x="BELL_LEFT_X - 8" :y="BELL_TOP_Y + 4" text-anchor="end" font-size="11" class="muted">
        0 dB
      </text>

      <!-- The corner level, and the two frequencies that reach it. -->
      <path
        :d="`M${BELL_LEFT_X} ${figure.cornerY} H${BELL_RIGHT_X}`"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="1"
        stroke-dasharray="3 3"
      />
      <text
        :x="BELL_LEFT_X - 8"
        :y="figure.cornerY + 4"
        text-anchor="end"
        font-size="11"
        fill="var(--kind-amber-chip-fg)"
      >
        −3 dB
      </text>

      <path :d="figure.path" stroke-width="2.2" />

      <path
        :d="`M${figure.centreX} ${BELL_TOP_Y - 10} V${BELL_BASE_Y}`"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="1.4"
        stroke-dasharray="4 3"
      />
      <circle
        :cx="figure.lowerX"
        :cy="figure.cornerY"
        r="4.5"
        fill="var(--kind-amber-chip-fg)"
        stroke="none"
      />
      <circle
        :cx="figure.upperX"
        :cy="figure.cornerY"
        r="4.5"
        fill="var(--kind-amber-chip-fg)"
        stroke="none"
      />

      <!-- The bandwidth, as the span between the two corners. -->
      <path
        :d="`M${figure.lowerX} 196 H${figure.upperX} M${figure.lowerX} 192 V200 M${figure.upperX} 192 V200`"
        stroke="var(--kind-teal-chip-fg)"
        stroke-width="1.8"
      />
      <text
        :x="(figure.lowerX + figure.upperX) / 2"
        y="216"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-teal-chip-fg)"
      >
        {{ figure.bandwidth }} · {{ figure.octaves }} oct
      </text>

      <text
        :x="figure.centreX"
        :y="BELL_TOP_Y - 16"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-violet-chip-fg)"
      >
        {{ figure.centre }}
      </text>
      <text x="744" :y="BELL_TOP_Y + 4" text-anchor="end" font-weight="600">Q {{ figure.q }}</text>
      <text v-if="figure.cornersOffPlot" x="744" y="216" text-anchor="end" font-size="11" class="muted">
        corners beyond the two octaves drawn
      </text>
    </svg>
  </figure>
</template>
