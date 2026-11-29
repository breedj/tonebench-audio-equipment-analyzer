<script setup lang="ts">
/**
 * A point source, the cone of sound spreading away from it, and the two distances the levels are
 * read at.
 *
 * <p>The cone is the law: the same power crossing a wavefront whose area goes as the square of the
 * distance. The three wavefronts are drawn at the two distances and at the geometric middle of
 * them, which on this law is where half the loss has happened — the midpoint in decibels rather
 * than in metres, and the one place a reader's intuition is usually wrong.</p>
 *
 * <p>Scaled so the farther distance reaches the end of the cone, because what the figure is about
 * is the <em>ratio</em> of the two and not either on its own.</p>
 */
import { computed } from 'vue'
import { CONE_SOURCE_X, CONE_SOURCE_Y, inverseSquareFigure } from './acousticsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => inverseSquareFigure(props))

const RULER_Y = 262
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 296"
      role="img"
      aria-label="A point source with the sound spreading away from it, and the level marked at two distances, with the wavefront drawn at each and at the point half the loss has happened."
    >
      <path :d="figure.cone" class="faint" stroke-width="1.4" />
      <path
        :d="`M${CONE_SOURCE_X} ${CONE_SOURCE_Y} H${figure.rulerRight + 90}`"
        class="faint dashed"
        stroke-width="1.2"
      />

      <path :d="figure.midArc" class="faint" stroke-width="2.6" />
      <path :d="figure.nearArc" stroke="var(--kind-blue-chip-fg)" stroke-width="2.6" />
      <path :d="figure.farArc" stroke="var(--kind-orange-chip-fg)" stroke-width="2.6" />

      <circle :cx="CONE_SOURCE_X" :cy="CONE_SOURCE_Y" r="7" class="node" />
      <text :x="CONE_SOURCE_X" :y="CONE_SOURCE_Y + 26" text-anchor="middle" class="muted">
        source
      </text>

      <text
        :x="figure.nearX + 14"
        y="94"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        {{ figure.nearLevel }}
      </text>
      <text v-if="!figure.sameDistance" :x="figure.midX + 14" y="70" font-size="11.5" class="muted">
        {{ figure.change }} over the whole span
      </text>
      <text
        x="744"
        y="24"
        text-anchor="end"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-orange-chip-fg)"
      >
        {{ figure.farLevel }}
      </text>

      <!-- The ruler along the foot, with a tick at each wavefront. -->
      <path
        :d="`M${CONE_SOURCE_X} ${RULER_Y} H${figure.rulerRight} M${CONE_SOURCE_X} ${RULER_Y - 6} V${RULER_Y + 6} M${figure.nearX} ${RULER_Y - 6} V${RULER_Y + 6} M${figure.midX} ${RULER_Y - 6} V${RULER_Y + 6} M${figure.farX} ${RULER_Y - 6} V${RULER_Y + 6}`"
        stroke-width="1.6"
      />
      <text
        :x="figure.nearX"
        :y="RULER_Y + 24"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        {{ figure.nearDistance }}
      </text>
      <text
        v-if="!figure.sameDistance"
        :x="figure.midX"
        :y="RULER_Y + 24"
        text-anchor="middle"
        class="muted"
      >
        {{ figure.midDistance }}
      </text>
      <text
        :x="figure.farX"
        :y="RULER_Y + 24"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-orange-chip-fg)"
      >
        {{ figure.farDistance }}
      </text>
    </svg>
  </figure>
</template>
