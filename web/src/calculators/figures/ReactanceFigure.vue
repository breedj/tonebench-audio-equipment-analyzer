<script setup lang="ts">
/**
 * Capacitive and inductive reactance against frequency, crossing where they cancel.
 *
 * <p>Both axes logarithmic, which is what makes the two straight lines of slope ∓1 and so makes the
 * crossing the obvious feature. Drawn relative to the resonance rather than at absolute values: the
 * shape is the same whatever the components are, and that is the whole thing worth illustrating.</p>
 */
import { REACTANCE_FIGURE, REACTANCE_PLOT } from './curves'
import { LEGACY_VIEWBOX } from './figureBox'
import type { FigureProps } from './figureBox'

// Handed every calculator's values like any figure, and reading none of them: this one has
// not taken its design yet, and is still the illustration it was.
defineProps<FigureProps>()
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      :viewBox="LEGACY_VIEWBOX"
      role="img"
      aria-label="Capacitive reactance falling and inductive reactance rising with frequency, as two straight lines on logarithmic axes crossing at the series resonance."
    >
      <!-- Axes. -->
      <path
        :d="`M${REACTANCE_PLOT.left} ${REACTANCE_PLOT.top}V${REACTANCE_PLOT.bottom}H${REACTANCE_PLOT.right}`"
      />

      <path :d="REACTANCE_FIGURE.capacitive" />
      <path :d="REACTANCE_FIGURE.inductive" />

      <!-- Where they cancel: the series resonance. -->
      <circle class="node" :cx="REACTANCE_FIGURE.crossing.x" :cy="REACTANCE_FIGURE.crossing.y" r="4" />
      <path
        class="dashed"
        :d="`M${REACTANCE_FIGURE.crossing.x} ${REACTANCE_FIGURE.crossing.y}V${REACTANCE_PLOT.bottom}`"
      />
      <text :x="REACTANCE_FIGURE.crossing.x" :y="REACTANCE_PLOT.bottom + 20" text-anchor="middle">
        resonance
      </text>

      <text :x="REACTANCE_PLOT.left + 14" :y="REACTANCE_PLOT.top + 16" text-anchor="start">Xc</text>
      <text :x="REACTANCE_PLOT.right - 14" :y="REACTANCE_PLOT.top + 16" text-anchor="end">Xl</text>
      <text class="muted" :x="REACTANCE_PLOT.left - 8" :y="REACTANCE_PLOT.top + 10" text-anchor="end">
        Ω
      </text>
      <text class="muted" :x="REACTANCE_PLOT.right" :y="REACTANCE_PLOT.bottom + 20" text-anchor="end">
        log frequency
      </text>
    </svg>
    <figcaption>
      Xc falls as 1/f and Xl rises as f, and they are of opposite sign — so in series they subtract,
      and where they cancel the impedance collapses to the series resistance.
    </figcaption>
  </figure>
</template>
