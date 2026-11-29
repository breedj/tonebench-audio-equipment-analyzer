<script setup lang="ts">
/**
 * What the amplifier has to do, on a scale of watts.
 *
 * <p>Two marks on one logarithmic scale: the power the average level needs, and the power the
 * peaks need. The gap between them is the headroom, and drawing it on a log scale is the whole
 * point — ten decibels of headroom is ten times the amplifier, which reads as a modest step on
 * this axis and as an alarming number anywhere else.</p>
 */
import { computed } from 'vue'
import { POWER_LEFT_X, POWER_RIGHT_X, amplifierPowerFigure } from './speakerFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => amplifierPowerFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 160"
      role="img"
      aria-label="A logarithmic scale of watts with the power the average level needs and the power the peaks need, and the headroom between them."
    >
      <template v-for="tick in figure.ticks" :key="tick.label">
        <path :d="`M${tick.x} 60 V130`" class="faint" />
        <text :x="tick.x" y="150" text-anchor="middle" font-size="11" class="muted">
          {{ tick.label }}
        </text>
      </template>
      <path :d="`M${POWER_LEFT_X} 130 H${POWER_RIGHT_X}`" class="faint" stroke-width="1.4" />

      <!-- The headroom band, drawn behind the average bar so the two read as one span. -->
      <rect
        :x="figure.averageX"
        y="74"
        :width="figure.headroomWidth"
        height="40"
        fill="var(--kind-blue-chip-bg)"
        stroke="none"
      />
      <rect
        :x="POWER_LEFT_X"
        y="84"
        :width="figure.averageWidth"
        height="20"
        rx="4"
        fill="var(--kind-orange-chip-fg)"
        stroke="none"
      />
      <path :d="`M${figure.averageX} 64 V130`" stroke="var(--kind-orange-chip-fg)" stroke-width="2" />
      <path :d="`M${figure.headroomX} 64 V130`" stroke="var(--kind-blue-chip-fg)" stroke-width="2.4" />

      <text
        :x="figure.averageX"
        y="56"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-orange-chip-fg)"
      >
        {{ figure.average }}
      </text>
      <text
        :x="figure.headroomX"
        y="36"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        {{ figure.withHeadroom }}
      </text>
      <text
        :x="(figure.averageX + figure.headroomX) / 2"
        y="98"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        {{ figure.headroom }}
      </text>
      <text v-if="figure.offScale" :x="POWER_LEFT_X" y="22" font-size="11" class="muted">
        beyond the watts drawn
      </text>
    </svg>
  </figure>
</template>
