<script setup lang="ts">
/**
 * Two runs of cable out to a speaker, and the conductor they are made of.
 *
 * <p>Two resistors and not one, because that is the thing a figure in ohms per metre hides: the
 * current goes out and comes back, so a five-metre run is ten metres of copper in series with the
 * driver. The disc beside it is drawn to the conductor's own area, so doubling the cross-section
 * looks like what it is.</p>
 */
import { computed } from 'vue'
import { CORE_CENTRE_X, CORE_CENTRE_Y, cableFigure } from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => cableFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 224"
      role="img"
      aria-label="Two runs of cable from an amplifier out to a speaker, each with its own resistance, and the conductor's cross-section drawn to area."
    >
      <rect x="30" y="60" width="90" height="100" rx="8" fill="var(--surface-plot)" stroke-width="2" />
      <text x="75" y="114" text-anchor="middle" font-size="13" font-weight="600">amp</text>

      <path
        d="M120 80 H200 M280 80 H460 M120 140 H200 M280 140 H460 M460 80 V96 M460 124 V140"
        stroke-width="2"
      />
      <rect
        x="200"
        y="70"
        width="80"
        height="20"
        rx="3"
        fill="var(--kind-orange-chip-bg)"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
      />
      <rect
        x="200"
        y="130"
        width="80"
        height="20"
        rx="3"
        fill="var(--kind-orange-chip-bg)"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
      />
      <text x="240" y="62" text-anchor="middle" font-weight="600" fill="var(--kind-orange-chip-fg)">
        {{ figure.runOhms }}
      </text>
      <text x="240" y="172" text-anchor="middle" font-weight="600" fill="var(--kind-orange-chip-fg)">
        {{ figure.runOhms }}
      </text>

      <path
        d="M452 102 h9 v16 h-9z M461 102 l11 -10 v36 l-11 -10"
        fill="var(--kind-blue-chip-bg)"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text x="482" y="108" font-weight="600" fill="var(--kind-blue-chip-fg)">{{ figure.load }}</text>
      <text x="482" y="126" fill="var(--kind-blue-chip-fg)">{{ figure.loss }}</text>

      <path d="M200 196 H280 M200 190 V202 M280 190 V202" class="faint" stroke-width="1.6" />
      <text x="240" y="214" text-anchor="middle" class="muted">{{ figure.length }}</text>

      <path d="M560 20 V220" class="faint" />
      <circle
        :cx="CORE_CENTRE_X"
        :cy="CORE_CENTRE_Y"
        :r="figure.coreRadius"
        fill="var(--kind-orange-chip-bg)"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
      />
      <text
        :x="CORE_CENTRE_X"
        :y="CORE_CENTRE_Y + 6"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-orange-chip-fg)"
      >
        {{ figure.area }}
      </text>
      <text :x="CORE_CENTRE_X" y="176" text-anchor="middle" fill="var(--kind-orange-chip-fg)">
        {{ figure.gauge }}
      </text>
      <text v-if="figure.oversize" :x="CORE_CENTRE_X" y="196" text-anchor="middle" font-size="11" class="muted">
        drawn at full size
      </text>
    </svg>
  </figure>
</template>
