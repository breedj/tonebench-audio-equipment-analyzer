<script setup lang="ts">
/**
 * What one signal arriving twice does to a response.
 *
 * <p>The axis is <b>linear</b> in frequency, deliberately: the teeth are evenly spaced in hertz, so
 * that is the axis on which a comb looks like a comb. On the log axis every other chart in this app
 * uses, the same response crowds together at the top and reads as a mess — which is itself worth
 * knowing, and is why a comb is often mistaken for noise on a Bode plot.</p>
 *
 * <p>Drawn with the second arrival a little below the first rather than equal to it. Equal arrivals
 * cancel completely, so the notches would run off the bottom and the figure would be a picture of
 * its own clamp; a step down shows the depth and the peak that the calculator reports.</p>
 */
import { COMB_FIGURE, COMB_PLOT } from './curves'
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
      aria-label="A comb filter response against a linear frequency axis: a regular series of deep notches with peaks between them, the first notch at half the notch spacing."
    >
      <!-- The axis, and the level the two arrivals would give on their own. -->
      <path :d="`M${COMB_PLOT.left} ${COMB_PLOT.top}V${COMB_PLOT.bottom}H${COMB_PLOT.right}`" />
      <path class="dashed" :d="`M${COMB_PLOT.left} ${COMB_FIGURE.zeroDbY}H${COMB_PLOT.right}`" />
      <text class="muted" :x="COMB_PLOT.left - 8" :y="COMB_FIGURE.zeroDbY + 4" text-anchor="end">
        0 dB
      </text>

      <path :d="COMB_FIGURE.curve" />

      <!-- The first notch and the first peak, which is what the readings name. -->
      <path
        class="tap"
        :d="`M${COMB_FIGURE.firstNotch.x} ${COMB_FIGURE.firstNotch.y}V${COMB_PLOT.bottom + 6}`"
      />
      <text class="muted" :x="COMB_FIGURE.firstNotch.x" :y="COMB_PLOT.bottom + 20" text-anchor="middle">
        1 / 2Δt
      </text>
      <path
        class="tap"
        :d="`M${COMB_FIGURE.firstPeak.x} ${COMB_FIGURE.firstPeak.y}V${COMB_PLOT.bottom + 6}`"
      />
      <text class="muted" :x="COMB_FIGURE.firstPeak.x" :y="COMB_PLOT.bottom + 20" text-anchor="middle">
        1 / Δt
      </text>

      <text class="muted" :x="COMB_PLOT.right" :y="COMB_PLOT.bottom + 36" text-anchor="end">
        frequency, linear
      </text>
    </svg>
    <figcaption>
      The spacing is set by the delay; the depth is set by how closely the two arrivals match. A
      shallow comb is a room, and a deep one is usually a wiring fault.
    </figcaption>
  </figure>
</template>
