<script setup lang="ts">
/**
 * How hard the valve is being run, as a share of what it is rated for.
 *
 * <p>The bands are the figure, and the scale runs past 100 % on purpose: a plate dissipation is
 * only meaningful against the rating, and the question a reader actually has is whether they are
 * inside it, near it or over it. Those are three answers and a bare percentage is one number.</p>
 */
import { computed } from 'vue'
import { PLATE_LEFT_X, plateFigure } from './tubeFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => plateFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 160"
      role="img"
      aria-label="The valve's plate dissipation drawn as a share of its rated maximum, on a scale that runs past the rating."
    >
      <rect
        v-for="(band, index) in figure.bands"
        :key="index"
        :x="band.x"
        y="70"
        :width="band.width"
        height="26"
        :fill="`var(--kind-${band.tone}-chip-bg)`"
        :fill-opacity="band.deep ? 1 : 0.7"
        stroke="none"
      />
      <rect
        :x="PLATE_LEFT_X"
        y="76"
        :width="figure.barWidth"
        height="14"
        rx="4"
        fill="var(--kind-red-chip-fg)"
        stroke="none"
      />
      <path :d="`M${figure.markerX} 54 V112`" stroke-width="2.4" />
      <path :d="`M${figure.ratingX} 66 V100`" stroke="var(--kind-red-chip-fg)" stroke-width="1.4" />

      <template v-for="tick in figure.ticks" :key="tick.label">
        <path :d="`M${tick.x} 96 V104`" class="faint" />
        <text :x="tick.x" y="128" text-anchor="middle" font-size="11" class="muted">
          {{ tick.label }}
        </text>
      </template>

      <text
        :x="figure.readingX"
        y="46"
        text-anchor="middle"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-red-chip-fg)"
      >
        {{ figure.reading }}
      </text>
      <text :x="PLATE_LEFT_X" y="26" font-size="12.5" font-weight="600">
        {{ figure.operating }}
      </text>
      <text
        v-if="figure.overRating"
        x="744"
        y="150"
        text-anchor="end"
        font-size="11.5"
        font-weight="600"
        fill="var(--kind-red-chip-fg)"
      >
        over the rating
      </text>
      <text v-else x="744" y="150" text-anchor="end" font-size="11.5" class="muted">
        90 % and up is as hard as a valve is usually run
      </text>
    </svg>
  </figure>
</template>
