<script setup lang="ts">
/**
 * Level at a metre against amplifier power, for this loudspeaker.
 *
 * <p>A straight line on a log power axis, which is the fact the figure is for: every doubling of
 * power is the same three decibels, so reaching ten more takes ten times the amplifier. The marks
 * are the sensitivity itself and the two levels the calculator answers a wattage for.</p>
 *
 * <p>The level axis is pinned to the sensitivity rather than written in absolute decibels, so the
 * line crosses the 1 W gridline where the reading says whatever the loudspeaker is — an absolute
 * axis puts an 82 dB driver off the bottom and a 105 dB horn off the top.</p>
 */
import { computed } from 'vue'
import {
  SENS_BASE_Y,
  SENS_LEFT_X,
  SENS_RIGHT_X,
  SENS_TOP_Y,
  sensitivityFigure,
} from './speakerFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => sensitivityFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 216"
      role="img"
      aria-label="The level a loudspeaker reaches at one metre plotted against amplifier power, with its sensitivity marked and the power each target level needs."
    >
      <template v-for="tick in figure.ticks" :key="tick.label">
        <path :d="`M${tick.x} ${SENS_TOP_Y - 10} V${SENS_BASE_Y}`" class="faint" />
        <text :x="tick.x" y="208" text-anchor="middle" font-size="11" class="muted">
          {{ tick.label }}
        </text>
      </template>
      <template v-for="rung in figure.rungs" :key="rung.label">
        <path :d="`M${SENS_LEFT_X} ${rung.y} H${SENS_RIGHT_X}`" class="faint" />
        <text :x="SENS_LEFT_X - 8" :y="rung.y + 4" text-anchor="end" font-size="11" class="muted">
          {{ rung.label }}
        </text>
      </template>
      <path :d="`M${SENS_LEFT_X} ${SENS_BASE_Y} H${SENS_RIGHT_X}`" class="faint" stroke-width="1.4" />

      <path :d="figure.path" stroke-width="2.2" />

      <template v-for="mark in figure.marks" :key="mark.label">
        <path
          :d="`M${mark.x} ${SENS_BASE_Y} V${mark.y} H${SENS_LEFT_X}`"
          :stroke="`var(--kind-${mark.tone}-chip-fg)`"
          stroke-width="1.2"
          stroke-dasharray="3 3"
        />
        <circle
          :cx="mark.x"
          :cy="mark.y"
          r="5"
          :fill="`var(--kind-${mark.tone}-chip-fg)`"
          stroke="none"
        />
        <text
          :x="mark.x - 10"
          :y="mark.y - 10"
          text-anchor="end"
          font-weight="600"
          :fill="`var(--kind-${mark.tone}-chip-fg)`"
        >
          {{ mark.label }}
        </text>
      </template>

      <text :x="SENS_RIGHT_X" y="22" text-anchor="end" class="muted">
        +3 dB per doubling of power
      </text>
    </svg>
  </figure>
</template>
