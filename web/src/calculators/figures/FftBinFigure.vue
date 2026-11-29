<script setup lang="ts">
/**
 * A window's main lobe in bins, with the equivalent noise bandwidth drawn across it as the brick
 * wall it is defined to be.
 *
 * <p>That rectangle is the figure. An ENBW is the width of a perfect filter that would let through
 * as much noise as this window does, so a rectangle of the same area <em>is</em> the definition —
 * and seeing it wider than one bin is the thing that explains why a noise reading depends on the
 * window at all.</p>
 */
import { computed } from 'vue'
import { BIN_BASE_Y, BIN_LEFT_X, BIN_RIGHT_X, BIN_TOP_Y, fftBinFigure } from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => fftBinFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 224"
      role="img"
      aria-label="A window's main lobe measured in bins, with its equivalent noise bandwidth drawn across it as an equal-area rectangle."
    >
      <rect
        :x="figure.enbwLeftX"
        :y="BIN_TOP_Y"
        :width="figure.enbwRightX - figure.enbwLeftX"
        :height="BIN_BASE_Y - BIN_TOP_Y"
        fill="var(--kind-green-chip-bg)"
        stroke="none"
      />
      <path
        :d="`M${figure.enbwLeftX} ${BIN_BASE_Y} V${BIN_TOP_Y} H${figure.enbwRightX} V${BIN_BASE_Y}`"
        stroke="var(--kind-green-chip-fg)"
        stroke-width="2"
        stroke-dasharray="6 4"
      />

      <path :d="`M${BIN_LEFT_X - 10} ${BIN_BASE_Y} H${BIN_RIGHT_X + 10}`" class="faint" stroke-width="1.4" />
      <template v-for="tick in figure.ticks" :key="tick.label">
        <path :d="`M${tick.x} ${BIN_BASE_Y} V${BIN_BASE_Y + 6}`" class="faint" />
        <text :x="tick.x" y="202" text-anchor="middle" font-size="11" class="muted">
          {{ tick.label }}
        </text>
      </template>

      <path :d="figure.path" stroke-width="2.2" />

      <text :x="figure.enbwRightX + 12" y="56" font-weight="600" fill="var(--kind-green-chip-fg)">
        equivalent noise bandwidth
      </text>
      <text :x="figure.enbwRightX + 12" y="74" font-weight="600" fill="var(--kind-green-chip-fg)">
        {{ figure.enbw }}
      </text>

      <path
        :d="`M${figure.binLeftX} 214 H${figure.binRightX} M${figure.binLeftX} 209 V219 M${figure.binRightX} 209 V219`"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="1.8"
      />
      <text :x="figure.binRightX + 8" y="219" font-weight="600" fill="var(--kind-blue-chip-fg)">
        {{ figure.bin }}
      </text>

      <!-- Top left, which is the one corner every one of the seven lobes leaves clear: set beside
           the curve it would be legible for a Hann and struck through by a Flat Top, whose lobe is
           two and a half times as wide. -->
      <text :x="BIN_LEFT_X" :y="BIN_TOP_Y + 10">{{ figure.windowName }} main lobe</text>
      <text x="744" y="202" text-anchor="end" font-size="11" class="muted">bins</text>
    </svg>
  </figure>
</template>
