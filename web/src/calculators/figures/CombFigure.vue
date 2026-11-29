<script setup lang="ts">
/**
 * The response two arrivals make together: a comb, with the first notch, the first peak and the
 * spacing between them marked.
 *
 * <p>A comb is unreadable as numbers and obvious as a picture, which is the whole case for drawing
 * it. The two things a reader takes from it are that the notches are evenly spaced in <em>hertz</em>
 * rather than in octaves, and that how deep they go is set by how closely the two arrivals match
 * and not by the delay at all — the delay only moves them along.</p>
 *
 * <p>The axis runs to five whole periods of the comb whatever the delay is, so the picture reads
 * the same at a metre and at a centimetre; what changes are the frequencies on it.</p>
 */
import { computed } from 'vue'
import {
  COMB_BASE_Y,
  COMB_LEFT_X,
  COMB_RIGHT_X,
  COMB_TOP_Y,
  combFigure,
} from './acousticsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => combFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 226"
      role="img"
      aria-label="The comb-filter response two arrivals make together, with the first notch, the first peak and the spacing between successive notches marked."
    >
      <template v-for="tick in figure.ticks" :key="tick.label">
        <path :d="`M${tick.x} ${COMB_TOP_Y} V${COMB_BASE_Y}`" class="faint" />
        <text :x="tick.x" y="200" text-anchor="middle" font-size="11" class="muted">
          {{ tick.label }}
        </text>
      </template>
      <template v-for="rung in figure.rungs" :key="rung.label">
        <path :d="`M${COMB_LEFT_X} ${rung.y} H${COMB_RIGHT_X}`" class="faint" />
        <text :x="COMB_LEFT_X - 8" :y="rung.y + 4" text-anchor="end" font-size="11" class="muted">
          {{ rung.label }}
        </text>
      </template>
      <path :d="`M${COMB_LEFT_X} ${COMB_BASE_Y} H${COMB_RIGHT_X}`" class="faint" stroke-width="1.4" />

      <path v-if="!figure.noDelay" :d="figure.path" stroke-width="2" />
      <text v-else :x="(COMB_LEFT_X + COMB_RIGHT_X) / 2" :y="(COMB_TOP_Y + COMB_BASE_Y) / 2" text-anchor="middle" class="muted">
        No delay between the two arrivals, so there is no comb to draw.
      </text>

      <template v-if="!figure.noDelay">
        <circle
          :cx="figure.firstNotchX"
          :cy="COMB_BASE_Y"
          r="5"
          fill="var(--kind-pink-chip-fg)"
          stroke="none"
        />
        <text
          :x="figure.firstNotchX + 8"
          :y="COMB_BASE_Y - 8"
          font-weight="600"
          fill="var(--kind-pink-chip-fg)"
        >
          {{ figure.notchLabel }}
        </text>
        <circle
          :cx="figure.firstPeakX"
          :cy="COMB_TOP_Y"
          r="5"
          fill="var(--kind-teal-chip-fg)"
          stroke="none"
        />
        <text
          :x="figure.firstPeakX"
          :y="COMB_TOP_Y - 10"
          text-anchor="middle"
          font-weight="600"
          fill="var(--kind-teal-chip-fg)"
        >
          {{ figure.peakLabel }}
        </text>

        <path
          :d="`M${figure.spacingLeftX} 214 H${figure.spacingRightX} M${figure.spacingLeftX} 209 V219 M${figure.spacingRightX} 209 V219`"
          stroke="var(--kind-amber-chip-fg)"
          stroke-width="1.8"
        />
        <text
          :x="figure.spacingRightX + 8"
          y="219"
          font-weight="600"
          fill="var(--kind-amber-chip-fg)"
        >
          repeats every {{ figure.spacing }}
        </text>
      </template>
    </svg>
  </figure>
</template>
