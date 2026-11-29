<script setup lang="ts">
/**
 * The walk from a loudspeaker's sensitivity to the level where you are standing, one step a column.
 *
 * <p>A waterfall rather than a row of numbers because the sum is the point: a sensitivity, plus
 * what the amplifier adds, minus what the distance takes, is the level — and the two middle
 * columns are the only part anyone gets wrong. Each is drawn from where the one before it left
 * off, so the arithmetic is the picture.</p>
 */
import { computed } from 'vue'
import {
  WATERFALL_LEFT_X,
  WATERFALL_RIGHT_X,
  splFromPowerFigure,
} from './speakerFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => splFromPowerFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 244"
      role="img"
      aria-label="The walk from a loudspeaker's sensitivity to the level where you are standing: the sensitivity, plus what the amplifier adds, minus what the distance takes."
    >
      <template v-for="rung in figure.rungs" :key="rung.label">
        <path :d="`M${WATERFALL_LEFT_X} ${rung.y} H${WATERFALL_RIGHT_X}`" class="faint" />
        <text
          :x="WATERFALL_LEFT_X - 8"
          :y="rung.y + 4"
          text-anchor="end"
          font-size="11"
          class="muted"
        >
          {{ rung.label }}
        </text>
      </template>

      <template v-for="(step, index) in figure.steps" :key="step.name">
        <rect
          :x="step.x"
          :y="step.y"
          :width="step.width"
          :height="step.height"
          rx="5"
          :fill="`var(--kind-${step.tone}-chip-bg)`"
          :stroke="`var(--kind-${step.tone}-chip-fg)`"
          stroke-width="1.6"
        />
        <text
          :x="step.x + step.width / 2"
          :y="step.y - 8"
          text-anchor="middle"
          font-size="13"
          font-weight="600"
          :fill="`var(--kind-${step.tone}-chip-fg)`"
        >
          {{ step.value }}
        </text>
        <text :x="step.x + step.width / 2" y="220" text-anchor="middle" font-size="12.5" font-weight="600">
          {{ step.name }}
        </text>
        <text :x="step.x + step.width / 2" y="236" text-anchor="middle" font-size="11.5" class="muted">
          {{ step.note }}
        </text>
        <path
          v-if="step.connectorY !== null"
          :d="`M${step.x + step.width} ${step.connectorY} H${figure.steps[index + 1].x}`"
          class="faint dashed"
          stroke-width="1.2"
        />
      </template>
    </svg>
  </figure>
</template>
