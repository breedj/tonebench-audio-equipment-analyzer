<script setup lang="ts">
/**
 * The amplifier's own output impedance, in series with the loudspeaker it is driving.
 *
 * <p>Drawn as the divider it is, because that is what a damping factor <em>is</em> and the number
 * on its own hides it: DF 8.89 says nothing, where a bar showing a tenth of the voltage never
 * leaving the amplifier says the whole thing. The share bar underneath is the same divider read as
 * a percentage, which is the form the loss in decibels comes from.</p>
 */
import { computed } from 'vue'
import { dampingFigure } from './speakerFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => dampingFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 214"
      role="img"
      aria-label="An amplifier's output impedance drawn in series with the loudspeaker it drives, and the share of the voltage each of them takes."
    >
      <circle cx="80" cy="90" r="26" fill="var(--surface-plot)" stroke-width="2" />
      <path d="M66 90c4-10 10-10 14 0s10 10 14 0" stroke-width="2" />
      <text x="80" y="140" text-anchor="middle" class="muted">amplifier</text>

      <path d="M80 64 V40 H200 M270 40 H470 V68 M470 112 V140 H80 V116" stroke-width="2" />
      <rect
        x="200"
        y="28"
        width="70"
        height="24"
        rx="3"
        fill="var(--kind-red-chip-bg)"
        stroke="var(--kind-red-chip-fg)"
        stroke-width="2.2"
      />
      <text x="235" y="20" text-anchor="middle" font-weight="600" fill="var(--kind-red-chip-fg)">
        {{ figure.outputOhms }}
      </text>

      <path
        d="M462 82 h9 v16 h-9z M471 82 l11 -10 v36 l-11 -10"
        fill="var(--kind-blue-chip-bg)"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text x="500" y="94" font-weight="600" fill="var(--kind-blue-chip-fg)">
        {{ figure.loadOhms }}
      </text>

      <rect x="600" y="70" width="120" height="40" rx="20" fill="currentColor" stroke="none" />
      <text
        x="660"
        y="96"
        text-anchor="middle"
        font-size="15"
        font-weight="600"
        fill="var(--surface-plot)"
      >
        {{ figure.dampingFactor }}
      </text>

      <rect
        v-for="(share, index) in figure.split"
        :key="index"
        :x="share.x"
        y="170"
        :width="share.width"
        height="16"
        rx="3"
        :fill="`var(--kind-${share.tone}-chip-fg)`"
        stroke="none"
      />
      <text x="80" y="206" fill="var(--kind-red-chip-fg)">{{ figure.keptNote }}</text>
      <text x="720" y="206" text-anchor="end" fill="var(--kind-blue-chip-fg)">
        {{ figure.reachedNote }}
      </text>
    </svg>
  </figure>
</template>
