<script setup lang="ts">
/**
 * One bin's power response, and the rectangle that has the same area.
 *
 * <p>That rectangle <em>is</em> the equivalent noise bandwidth, which is the whole reason the figure
 * is drawn against power rather than amplitude: ENBW is the width of a brick-wall filter that would
 * let through the same noise at the same peak gain. A Hann window's power response integrates to
 * exactly 1.5 bins, so the rectangle here is literally true rather than indicative.</p>
 *
 * <p>Drawn at Hann because that is what the FFT screen opens on. Every other window is the same
 * picture with a wider or narrower rectangle.</p>
 */
import { BIN_FIGURE, BIN_PLOT, HANN_ENBW_BINS } from './curves'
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
      aria-label="A Hann window's power response spread over several FFT bins, with a dashed rectangle of equal area and equal peak drawn across it: the equivalent noise bandwidth."
    >
      <!-- The bin axis, with a tick at every whole bin. -->
      <path :d="`M${BIN_PLOT.left} ${BIN_PLOT.bottom}H${BIN_PLOT.right}`" />
      <template v-for="tick in BIN_FIGURE.bins" :key="tick.bin">
        <path class="tap" :d="`M${tick.x} ${BIN_PLOT.bottom}v6`" />
        <text class="muted" :x="tick.x" :y="BIN_PLOT.bottom + 20" text-anchor="middle">
          {{ tick.bin }}
        </text>
      </template>

      <!-- The equal-area rectangle: same peak, ENBW bins wide. -->
      <path
        class="dashed"
        :d="`M${BIN_FIGURE.enbwLeft.x} ${BIN_PLOT.bottom}V${BIN_FIGURE.enbwLeft.y}H${BIN_FIGURE.enbwRight.x}V${BIN_PLOT.bottom}`"
      />

      <path :d="BIN_FIGURE.curve" />

      <text :x="BIN_FIGURE.enbwRight.x + 10" :y="BIN_FIGURE.enbwRight.y + 14" text-anchor="start">
        {{ HANN_ENBW_BINS }} bins
      </text>
      <text class="muted" :x="BIN_PLOT.left - 8" :y="BIN_PLOT.top + 10" text-anchor="end">power</text>
      <text class="muted" :x="BIN_PLOT.right" :y="BIN_PLOT.bottom + 36" text-anchor="end">bins</text>
    </svg>
    <figcaption>
      A tone does not land in one bin: the window spreads it. The equivalent noise bandwidth is the
      width of the brick-wall filter that would gather the same noise, and it is what a density
      figure is divided by.
    </figcaption>
  </figure>
</template>
