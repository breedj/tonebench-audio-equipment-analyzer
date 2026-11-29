<script setup lang="ts">
/**
 * The speed of sound against air temperature, with the chosen temperature marked on the curve.
 *
 * <p>What it is for is the shape: the speed is not a constant, and over the range a room can
 * actually be it moves by about eight metres a second — which is two per cent of every wavelength,
 * every delay and every comb spacing derived from it. A single number cannot say that.</p>
 *
 * <p>Drawn from `speedOfSoundMs`, the calculator's own square-root form, so the curve really is
 * the arithmetic the reading comes from rather than the straight line the figure is usually drawn
 * as.</p>
 */
import { computed } from 'vue'
import {
  SPEED_BASE_Y,
  SPEED_LEFT_X,
  SPEED_RIGHT_X,
  SPEED_TOP_Y,
  speedOfSoundFigure,
} from './acousticsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => speedOfSoundFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 200"
      role="img"
      aria-label="The speed of sound in air plotted against temperature, with the chosen temperature marked on the curve and the speed it gives."
    >
      <path
        v-for="rung in figure.rungs"
        :key="rung.label"
        :d="`M${SPEED_LEFT_X} ${rung.y} H${SPEED_RIGHT_X}`"
        class="faint"
      />
      <text
        v-for="rung in figure.rungs"
        :key="`${rung.label}-label`"
        :x="SPEED_LEFT_X - 8"
        :y="rung.y + 4"
        text-anchor="end"
        font-size="11"
        class="muted"
      >
        {{ rung.label }}
      </text>
      <path :d="`M${SPEED_LEFT_X} ${SPEED_BASE_Y} H${SPEED_RIGHT_X}`" class="faint" stroke-width="1.4" />
      <text
        v-for="tick in figure.ticks"
        :key="tick.label"
        :x="tick.x"
        y="190"
        text-anchor="middle"
        font-size="11"
        class="muted"
      >
        {{ tick.label }}
      </text>

      <path :d="figure.path" stroke="var(--kind-teal-chip-fg)" stroke-width="2.6" />

      <path
        :d="`M${figure.markerX} ${SPEED_BASE_Y} V${figure.markerY} H${SPEED_LEFT_X}`"
        stroke="var(--kind-pink-chip-fg)"
        stroke-width="1.3"
        stroke-dasharray="4 3"
      />
      <circle
        :cx="figure.markerX"
        :cy="figure.markerY"
        r="5.5"
        fill="var(--kind-pink-chip-fg)"
        stroke="none"
      />

      <rect
        :x="figure.plaqueX"
        :y="figure.plaqueY"
        :width="figure.plaqueWidth"
        height="26"
        rx="13"
        fill="var(--kind-pink-chip-bg)"
        stroke="none"
      />
      <text
        :x="figure.plaqueX + figure.plaqueWidth / 2"
        :y="figure.plaqueY + 18"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-pink-chip-fg)"
      >
        {{ figure.reading }}
      </text>

      <!-- The axis's unit goes with its rung labels, and the slope at the top right where nothing
           else is: at the foot it lands on the last temperature tick. -->
      <text :x="SPEED_LEFT_X - 8" :y="SPEED_TOP_Y - 6" text-anchor="end" font-size="11" class="muted">
        m/s
      </text>
      <text x="744" :y="SPEED_TOP_Y - 6" text-anchor="end" font-weight="600" fill="var(--kind-teal-chip-fg)">
        {{ figure.perDegree }}
      </text>
      <text v-if="figure.offPlot" x="744" :y="SPEED_TOP_Y + 12" text-anchor="end" font-size="11" class="muted">
        beyond the range drawn
      </text>
    </svg>
  </figure>
</template>
