<script setup lang="ts">
/**
 * A resonance with its two −3 dB corners marked: what a Q and a bandwidth are figures <em>of</em>.
 *
 * <p>The curve is computed from the same second-order magnitude the calculator's own corners come
 * from, so the drawing cannot say one thing while the numbers say another — `scope/mathFigures.ts`'s
 * rule. It is drawn at Q 1 rather than at whatever is typed: the figure illustrates what the corners
 * are, and a bell narrow enough to be a spike illustrates nothing.</p>
 *
 * <p>The axis is logarithmic, which is the half the figure exists for: the corners sit symmetrically
 * about the centre <em>here</em> and not on a linear scale, so the centre is their geometric mean
 * rather than their average.</p>
 */
import { BELL_FIGURE, BELL_PLOT } from './curves'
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
      aria-label="A resonance curve on a logarithmic frequency axis, with its centre frequency marked and its two minus three decibel corners falling symmetrically either side of it."
    >
      <!-- The plot's floor and the level the corners are measured at. -->
      <path :d="`M${BELL_PLOT.left} ${BELL_PLOT.bottom}H${BELL_PLOT.right}`" />
      <path
        class="dashed"
        :d="`M${BELL_PLOT.left} ${BELL_FIGURE.minusThreeDbY}H${BELL_PLOT.right}`"
      />
      <text class="muted" :x="BELL_PLOT.left - 6" :y="BELL_FIGURE.minusThreeDbY + 4" text-anchor="end">
        −3 dB
      </text>

      <!-- The resonance itself. -->
      <path :d="BELL_FIGURE.curve" />

      <!-- The centre, and the two corners it is the geometric mean of. -->
      <path
        class="dashed"
        :d="`M${BELL_FIGURE.centre.x} ${BELL_FIGURE.centre.y}V${BELL_PLOT.bottom}`"
      />
      <text :x="BELL_FIGURE.centre.x" :y="BELL_FIGURE.centre.y - 8" text-anchor="middle">f₀</text>

      <template v-for="(corner, index) in BELL_FIGURE.corners" :key="index">
        <circle class="node" :cx="corner.x" :cy="corner.y" r="3.5" />
        <path class="tap" :d="`M${corner.x} ${corner.y}V${BELL_PLOT.bottom + 8}`" />
        <text class="muted" :x="corner.x" :y="BELL_PLOT.bottom + 22" text-anchor="middle">
          {{ index === 0 ? 'f₁' : 'f₂' }}
        </text>
      </template>

      <text class="muted" :x="BELL_PLOT.right" :y="BELL_PLOT.bottom + 22" text-anchor="end">
        log frequency
      </text>
    </svg>
    <figcaption>
      Bandwidth is f₂ − f₁ and Q is f₀ / bandwidth. The centre is the geometric mean of the two
      corners, not their average.
    </figcaption>
  </figure>
</template>
