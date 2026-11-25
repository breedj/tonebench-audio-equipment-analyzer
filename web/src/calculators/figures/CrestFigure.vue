<script setup lang="ts">
/**
 * One sine with its three amplitudes marked: peak, peak-to-peak and rms.
 *
 * <p>The curve is sampled from the real sine rather than sketched with Beziers, because the rms
 * marker sits at exactly 0.707 of the peak and a curve whose actual peak is somewhere else would
 * make that marker a lie.</p>
 *
 * <p><b>0.707 is the sine's figure and nobody else's</b>, which is the thing the calculator beside
 * this is for: the crest factor is a property of the waveform, so the same marker sits at the peak
 * on a square and far below it on programme material. The caption says so, because a figure of a
 * sine invites exactly that generalisation.</p>
 */
import { SINE_FIGURE, SINE_PLOT } from './curves'
import { FIGURE_VIEWBOX } from './figureBox'
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      :viewBox="FIGURE_VIEWBOX"
      role="img"
      aria-label="Two cycles of a sine wave with its peak, its peak-to-peak swing and its root-mean-square level marked against the zero line."
    >
      <!-- Zero, and the rms level above it. -->
      <path class="dashed" :d="`M${SINE_PLOT.left - 8} ${SINE_FIGURE.midY}H${SINE_PLOT.right + 8}`" />
      <path class="dashed" :d="`M${SINE_PLOT.left - 8} ${SINE_FIGURE.rmsY}H${SINE_PLOT.right + 8}`" />

      <path :d="SINE_FIGURE.curve" />

      <!-- Peak, from zero to the top. -->
      <path
        :d="`M${SINE_PLOT.right + 24} ${SINE_FIGURE.midY}V${SINE_FIGURE.peakY}M${SINE_PLOT.right + 19} ${SINE_FIGURE.peakY + 6}l5-6 5 6`"
      />
      <text :x="SINE_PLOT.right + 32" :y="(SINE_FIGURE.midY + SINE_FIGURE.peakY) / 2 + 4">V peak</text>

      <!-- Peak-to-peak, the whole swing. Labelled under its own arrow and anchored at the middle:
           set to the left of it, as the peak label is to the right, the words run off the box. The
           in-box audit cannot see that -- a text element's width is not in its attributes -- so the
           label is kept short and centred over something rather than reaching away from it. -->
      <path
        :d="`M${SINE_PLOT.left - 22} ${SINE_FIGURE.peakY}V${SINE_FIGURE.troughY}M${SINE_PLOT.left - 27} ${SINE_FIGURE.peakY + 6}l5-6 5 6M${SINE_PLOT.left - 27} ${SINE_FIGURE.troughY - 6}l5 6 5-6`"
      />
      <text :x="SINE_PLOT.left - 22" :y="SINE_FIGURE.troughY + 18" text-anchor="middle">V pk-pk</text>

      <text class="muted" :x="SINE_PLOT.right + 12" :y="SINE_FIGURE.rmsY - 5">Vrms</text>
      <text class="muted" :x="SINE_PLOT.right + 12" :y="SINE_FIGURE.midY + 16">zero</text>
    </svg>
    <figcaption>
      On a sine the rms is 0.707 of the peak, so the crest factor is 1.414. On a square it is 1, and
      on programme material it is ten or more.
    </figcaption>
  </figure>
</template>
