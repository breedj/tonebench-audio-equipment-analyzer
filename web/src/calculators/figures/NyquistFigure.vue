<script setup lang="ts">
/**
 * The band a sample rate buys: flat most of the way, then a cliff into Nyquist.
 *
 * <p>Two things the numbers leave out. The usable band stops short of Nyquist — about 94 % of it
 * on this hardware, measured — so the last few per cent is a cliff rather than a corner, which is
 * what the red block is. And the audio band is marked on the same scale, because at 192 kS/s
 * everything a listener can hear is in the first fifth of the picture and that is worth seeing
 * once.</p>
 */
import { computed } from 'vue'
import { BAND_LEFT_X, BAND_RIGHT_X, nyquistFigure } from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => nyquistFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 156"
      role="img"
      aria-label="The band a sample rate buys: flat across most of it, then a cliff into Nyquist, with the audio band marked on the same scale."
    >
      <rect
        :x="BAND_LEFT_X"
        y="60"
        :width="figure.usableWidth"
        height="44"
        rx="6"
        fill="var(--kind-green-chip-bg)"
        stroke="none"
      />
      <rect
        :x="figure.cliffX"
        y="60"
        :width="figure.cliffWidth"
        height="44"
        fill="var(--kind-red-chip-bg)"
        stroke="none"
      />
      <path :d="`M${figure.nyquistX} 44 V130`" stroke-width="2.2" />
      <text :x="figure.nyquistX" y="36" text-anchor="middle" font-weight="600">
        {{ figure.nyquist }}
      </text>

      <path :d="`M${figure.audioX} 52 V112`" class="faint dashed" stroke-width="2" />
      <text
        :x="(BAND_LEFT_X + figure.audioX) / 2"
        y="87"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-green-chip-fg)"
      >
        audio band
      </text>
      <text
        :x="(figure.audioX + figure.cliffX) / 2"
        y="87"
        text-anchor="middle"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-green-chip-fg)"
      >
        {{ figure.usable }}
      </text>
      <text
        :x="figure.cliffX + figure.cliffWidth / 2"
        y="126"
        text-anchor="middle"
        font-size="11.5"
        font-weight="600"
        fill="var(--kind-red-chip-fg)"
      >
        cliff
      </text>

      <path :d="`M${BAND_LEFT_X} 130 H${BAND_RIGHT_X}`" class="faint" stroke-width="1.4" />
      <template v-for="tick in figure.ticks" :key="tick.label">
        <path :d="`M${tick.x} 130 V135`" class="faint" />
        <text :x="tick.x" y="148" text-anchor="middle" font-size="11" class="muted">
          {{ tick.label }}
        </text>
      </template>
    </svg>
  </figure>
</template>
