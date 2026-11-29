<script setup lang="ts">
/**
 * The chain a microphone sensitivity is a statement about: a level, the pressure it is, the
 * microphone, and the volts that come out.
 *
 * <p>The middle box is the whole reason for drawing it. A sensitivity in millivolts per pascal is
 * a statement about <em>pressure</em>, and the step from a level in dB SPL to pascals is the one
 * everybody skips — 94 dB SPL being one pascal by definition is the hinge the rest turns on.</p>
 */
import { computed } from 'vue'
import { micSensitivityFigure } from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => micSensitivityFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 160"
      role="img"
      aria-label="The chain a microphone sensitivity describes: a sound level, the pressure it is, the microphone, and the voltage that comes out."
    >
      <template v-for="stage in figure.stages" :key="stage.name">
        <rect
          :x="stage.x"
          :y="stage.capsule ? 42 : 50"
          :width="stage.width"
          :height="stage.capsule ? 80 : 64"
          :rx="stage.capsule ? 40 : 12"
          :fill="`var(--kind-${stage.tone}-chip-bg)`"
          :stroke="`var(--kind-${stage.tone}-chip-fg)`"
          stroke-width="1.6"
        />
        <text
          :x="stage.x + stage.width / 2"
          :y="stage.capsule ? 74 : 76"
          text-anchor="middle"
          font-weight="600"
          :fill="`var(--kind-${stage.tone}-chip-fg)`"
        >
          {{ stage.name }}
        </text>
        <text
          :x="stage.x + stage.width / 2"
          :y="stage.capsule ? 96 : 98"
          text-anchor="middle"
          font-size="13"
          font-weight="600"
          :fill="`var(--kind-${stage.tone}-chip-fg)`"
        >
          {{ stage.value }}
        </text>
      </template>

      <path
        v-for="x in figure.arrows"
        :key="x"
        :d="`M${x} 82 H${x + 38} M${x + 30} 76 ${x + 38} 82 ${x + 30} 88`"
        class="faint"
        stroke-width="2"
        stroke-linejoin="round"
      />

      <text x="455" y="150" text-anchor="middle" font-weight="600" fill="var(--kind-green-chip-fg)">
        {{ figure.reference }}
      </text>
    </svg>
  </figure>
</template>
