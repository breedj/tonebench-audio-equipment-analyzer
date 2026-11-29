<script setup lang="ts">
/**
 * The two lines a distortion figure is a ratio between: the fundamental, and the harmonic under it.
 *
 * <p>It is the picture of what a percentage and a dBc reading are the same statement about, which
 * is the thing the two boxes below cannot say — that one is the drop between two lines of a
 * spectrum, read on an axis a reader of this app already knows.</p>
 *
 * <p>The axis's floor follows the harmonic rather than sitting at the design's fixed 80 dB; see
 * `levelsFigures.ts`, where that is the arithmetic and the reason.</p>
 */
import { computed } from 'vue'
import {
  SPECTRUM_FLOOR_Y,
  SPECTRUM_LEFT_X,
  SPECTRUM_RIGHT_X,
  SPECTRUM_TOP_Y,
  thdSpectrumFigure,
} from './levelsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => thdSpectrumFigure(props))

const FUNDAMENTAL_X = 170
const HARMONIC_X = 330
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 200"
      role="img"
      aria-label="A spectrum showing the fundamental and one harmonic below it, with the drop between them marked in decibels relative to the carrier and as a percentage."
    >
      <path
        :d="figure.rungs.map((rung) => `M${SPECTRUM_LEFT_X} ${rung.y} H${SPECTRUM_RIGHT_X}`).join(' ')"
        class="faint"
        stroke-width="1"
      />
      <text
        v-for="rung in figure.rungs"
        :key="rung.y"
        :x="SPECTRUM_LEFT_X - 8"
        :y="rung.y + 4"
        text-anchor="end"
        class="muted"
      >
        {{ rung.label }}
      </text>

      <!-- The two lines, each in its own box's tone. A spectrum line is a bar, as the app draws one. -->
      <path
        :d="`M${FUNDAMENTAL_X} ${SPECTRUM_FLOOR_Y} V${SPECTRUM_TOP_Y}`"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="10"
        stroke-linecap="butt"
      />
      <text :x="FUNDAMENTAL_X" y="190" text-anchor="middle" fill="var(--kind-blue-chip-fg)">
        fundamental
      </text>
      <path
        :d="`M${HARMONIC_X} ${SPECTRUM_FLOOR_Y} V${figure.harmonicTopY}`"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="10"
        stroke-linecap="butt"
      />
      <text :x="HARMONIC_X" y="190" text-anchor="middle" fill="var(--kind-orange-chip-fg)">
        harmonic
      </text>

      <!-- The two levels carried across to where the drop is measured. -->
      <path
        :d="`M${FUNDAMENTAL_X - 20} ${SPECTRUM_TOP_Y} H560`"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="1.2"
        stroke-dasharray="4 4"
      />
      <path
        v-if="!figure.noDrop"
        :d="`M${HARMONIC_X - 20} ${figure.harmonicTopY} H560`"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="1.2"
        stroke-dasharray="4 4"
      />

      <!-- The drop itself, in the tone the two readings carry. -->
      <path
        v-if="!figure.noDrop"
        :d="`M545 ${SPECTRUM_TOP_Y + 2} V${figure.harmonicTopY - 2} M539 ${SPECTRUM_TOP_Y + 10} 545 ${SPECTRUM_TOP_Y + 1} 551 ${SPECTRUM_TOP_Y + 10} M539 ${figure.harmonicTopY - 10} 545 ${figure.harmonicTopY - 1} 551 ${figure.harmonicTopY - 10}`"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <rect
        x="562"
        :y="(SPECTRUM_TOP_Y + figure.harmonicTopY) / 2 - 26"
        width="152"
        height="52"
        rx="10"
        fill="var(--kind-violet-chip-bg)"
        stroke="none"
      />
      <text
        x="574"
        :y="(SPECTRUM_TOP_Y + figure.harmonicTopY) / 2 - 6"
        font-size="13"
        font-weight="600"
        fill="var(--kind-violet-chip-fg)"
      >
        {{ figure.dbcLabel }}
      </text>
      <text
        x="574"
        :y="(SPECTRUM_TOP_Y + figure.harmonicTopY) / 2 + 14"
        font-size="12.5"
        fill="var(--kind-violet-chip-fg)"
      >
        {{ figure.percentLabel }}
      </text>

      <text
        :x="FUNDAMENTAL_X + 16"
        :y="SPECTRUM_TOP_Y + 16"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        {{ figure.fundamentalLabel }}
      </text>
      <text
        v-if="!figure.noDrop"
        :x="HARMONIC_X + 16"
        :y="figure.harmonicTopY - 8"
        font-weight="600"
        fill="var(--kind-orange-chip-fg)"
      >
        {{ figure.harmonicLabel }}
      </text>
    </svg>
  </figure>
</template>
