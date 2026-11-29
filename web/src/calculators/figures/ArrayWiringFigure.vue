<script setup lang="ts">
/**
 * The drivers as they are actually wired: so many in series along a string, so many strings across
 * the amplifier.
 *
 * <p>That is the whole figure, and it is the thing a load figure on its own cannot say — four
 * eight-ohm drivers are two ohms or thirty-two or eight depending only on how they are joined up,
 * and the picture is the difference.</p>
 */
import { computed } from 'vue'
import {
  ARRAY_BOTTOM_RAIL_Y,
  ARRAY_LEFT_X,
  ARRAY_RIGHT_X,
  ARRAY_TOP_RAIL_Y,
  arrayFigure,
} from './speakerFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => arrayFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 200"
      role="img"
      aria-label="The drivers as they are wired: so many in series along each string, and the strings in parallel across the amplifier, with the load that presents."
    >
      <rect
        x="40"
        y="60"
        width="90"
        height="100"
        rx="8"
        fill="var(--surface-plot)"
        stroke-width="2"
      />
      <text x="85" y="108" text-anchor="middle" font-size="13" font-weight="600">amp</text>
      <text x="85" y="126" text-anchor="middle" font-weight="600" fill="var(--kind-teal-chip-fg)">
        sees {{ figure.load }}
      </text>

      <path
        :d="`M${ARRAY_LEFT_X} ${ARRAY_TOP_RAIL_Y} H${ARRAY_RIGHT_X} M${ARRAY_LEFT_X} ${ARRAY_BOTTOM_RAIL_Y} H${ARRAY_RIGHT_X}`"
        stroke-width="2"
      />
      <text :x="ARRAY_LEFT_X + 10" :y="ARRAY_TOP_RAIL_Y - 8" font-size="13" font-weight="700">+</text>
      <text :x="ARRAY_LEFT_X + 10" :y="ARRAY_BOTTOM_RAIL_Y + 18" font-size="13" font-weight="700">
        −
      </text>

      <template v-for="string in figure.strings" :key="string.label">
        <path
          :d="`M${string.x} ${ARRAY_TOP_RAIL_Y} V${ARRAY_BOTTOM_RAIL_Y}`"
          stroke-width="2"
        />
        <circle :cx="string.x" :cy="ARRAY_TOP_RAIL_Y" r="3.5" class="node" />
        <circle :cx="string.x" :cy="ARRAY_BOTTOM_RAIL_Y" r="3.5" class="node" />
        <!-- A driver: the magnet and the cone, which reads as a loudspeaker at this size. -->
        <path
          v-for="driver in string.drivers"
          :key="`${string.label}-${driver.y}`"
          :d="`M${driver.x - 8} ${driver.y - 8} h9 v16 h-9z M${driver.x + 1} ${driver.y - 8} l11 -10 v36 l-11 -10`"
          fill="var(--kind-orange-chip-bg)"
          stroke="var(--kind-orange-chip-fg)"
          stroke-width="2"
          stroke-linejoin="round"
        />
        <text
          :x="string.x"
          y="190"
          text-anchor="middle"
          font-weight="600"
          fill="var(--kind-orange-chip-fg)"
        >
          {{ string.label }}
        </text>
      </template>

      <text x="600" y="100" class="muted">each driver</text>
      <text x="600" y="118" font-weight="600" fill="var(--kind-orange-chip-fg)">
        {{ figure.driverOhms }}
      </text>
      <text x="600" y="136" font-weight="600" fill="var(--kind-blue-chip-fg)">
        {{ figure.share }} of the power
      </text>
      <text v-if="figure.truncated" x="600" y="154" font-size="11" class="muted">
        {{ figure.count }} in all — some not drawn
      </text>
    </svg>
  </figure>
</template>
