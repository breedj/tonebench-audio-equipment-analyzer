<script setup lang="ts">
/**
 * However many resistors are filled in, wired the way the dropdown says, and what they come to.
 *
 * <p>The wiring is the whole figure: in series the resistances add and in parallel their
 * reciprocals do, and which of those is happening is a picture rather than a formula. Each
 * resistor is drawn in its own box's colour, so a reader matches a body on the page to the figure
 * they typed without counting along.</p>
 *
 * <p>Four are drawn of the six slots — see `MAX_DRAWN_RESISTORS` — and the figure says so when it
 * has left one out, because the answer below is of all of them.</p>
 */
import { computed } from 'vue'
import {
  RESISTORS_LEFT_X,
  RESISTORS_MID_Y,
  RESISTORS_RIGHT_X,
  resistorsFigure,
} from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => resistorsFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 210"
      role="img"
      aria-label="However many resistors are filled in, drawn in series or in parallel as the setting says, with the equivalent resistance they come to."
    >
      <!-- The two terminals and the wire between them. -->
      <path
        :d="`M100 ${RESISTORS_MID_Y} H${RESISTORS_LEFT_X} M${RESISTORS_RIGHT_X} ${RESISTORS_MID_Y} H${RESISTORS_RIGHT_X + 50}`"
        stroke-width="2"
      />
      <circle cx="100" :cy="RESISTORS_MID_Y" r="5" class="node" />
      <circle :cx="RESISTORS_RIGHT_X + 50" :cy="RESISTORS_MID_Y" r="5" class="node" />
      <path :d="figure.rails" stroke-width="2" />
      <template v-if="figure.parallel">
        <circle :cx="RESISTORS_LEFT_X" :cy="RESISTORS_MID_Y" r="3.5" class="node" />
        <circle :cx="RESISTORS_RIGHT_X" :cy="RESISTORS_MID_Y" r="3.5" class="node" />
      </template>

      <template v-for="resistor in figure.resistors" :key="resistor.name">
        <path v-if="resistor.leads" :d="resistor.leads" stroke-width="2" />
        <rect
          :x="resistor.x"
          :y="resistor.y"
          :width="resistor.width"
          :height="resistor.height"
          rx="3"
          :fill="`var(--kind-${resistor.tone}-chip-bg)`"
          :stroke="`var(--kind-${resistor.tone}-chip-fg)`"
          stroke-width="2.2"
        />
        <text
          :x="resistor.labelX"
          :y="resistor.labelY"
          :text-anchor="resistor.anchor"
          font-size="13"
          font-weight="600"
          :fill="`var(--kind-${resistor.tone}-chip-fg)`"
        >
          {{ resistor.name }}
        </text>
        <text
          :x="resistor.labelX"
          :y="resistor.labelY + 18"
          :text-anchor="resistor.anchor"
          :fill="`var(--kind-${resistor.tone}-chip-fg)`"
        >
          {{ resistor.value }}
        </text>
      </template>

      <text v-if="figure.truncated" x="100" y="198" class="muted">
        drawing {{ figure.drawnCount }} of {{ figure.filledCount }} — the answer is of all of
        them
      </text>

      <!-- What they come to, on the far side of the second terminal. -->
      <text
        v-if="figure.equivalent"
        x="744"
        :y="RESISTORS_MID_Y + 5"
        text-anchor="end"
        font-size="13"
        font-weight="600"
      >
        {{ figure.equivalent }}
      </text>
    </svg>
  </figure>
</template>
