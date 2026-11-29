<script setup lang="ts">
/**
 * The two resistors of an L-pad in front of a driver, and where the power they divert goes.
 *
 * <p>Two things a reader needs and neither is the resistance: that the amplifier still sees the
 * load it had, which is what makes an L-pad an L-pad rather than a series resistor; and that
 * everything the driver does not get is burnt in the two resistors, which is why they are
 * routinely the largest components in a crossover. The share bar is the second of those.</p>
 */
import { computed } from 'vue'
import { lPadFigure } from './speakerFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => lPadFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 220"
      role="img"
      aria-label="An L-pad's series and shunt resistors in front of a driver, the load the amplifier still sees, and how the input power divides between the three."
    >
      <circle cx="70" cy="100" r="24" fill="var(--surface-plot)" stroke-width="2" />
      <path d="M57 100c4-9 9-9 13 0s9 9 13 0" stroke-width="2" />
      <text x="70" y="148" text-anchor="middle" class="muted">in</text>

      <path
        d="M70 76 V50 H170 M250 50 H520 V82 M330 50 V76 M330 124 V150 H70 V124 M520 118 V150 H330"
        stroke-width="2"
      />
      <rect
        x="170"
        y="38"
        width="80"
        height="24"
        rx="3"
        fill="var(--kind-violet-chip-bg)"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2.2"
      />
      <text x="210" y="28" text-anchor="middle" font-weight="600" fill="var(--kind-violet-chip-fg)">
        {{ figure.series }}
      </text>
      <rect
        x="318"
        y="76"
        width="24"
        height="48"
        rx="3"
        fill="var(--kind-green-chip-bg)"
        stroke="var(--kind-green-chip-fg)"
        stroke-width="2.2"
      />
      <text x="350" y="96" font-weight="600" fill="var(--kind-green-chip-fg)">Rp</text>
      <text x="350" y="112" fill="var(--kind-green-chip-fg)">{{ figure.shunt }}</text>
      <circle cx="330" cy="50" r="3.5" class="node" />

      <path
        d="M512 92 h9 v16 h-9z M521 92 l11 -10 v36 l-11 -10"
        fill="var(--kind-orange-chip-bg)"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text x="548" y="96" font-weight="600" fill="var(--kind-orange-chip-fg)">
        {{ figure.driver }}
      </text>
      <text x="548" y="112" fill="var(--kind-orange-chip-fg)">{{ figure.attenuation }}</text>

      <text x="150" y="140" font-weight="600" fill="var(--kind-teal-chip-fg)">
        {{ figure.presented }}
      </text>

      <rect
        v-for="(share, index) in figure.split"
        :key="index"
        :x="share.x"
        y="176"
        :width="share.width"
        height="18"
        rx="3"
        :fill="`var(--kind-${share.tone}-chip-fg)`"
        stroke="none"
      />
      <text x="76" y="212" font-weight="600" fill="var(--kind-violet-chip-fg)">
        {{ figure.seriesPower }}
      </text>
      <text x="300" y="212" text-anchor="middle" font-weight="600" fill="var(--kind-green-chip-fg)">
        {{ figure.shuntPower }}
      </text>
      <text x="720" y="212" text-anchor="end" font-weight="600" fill="var(--kind-orange-chip-fg)">
        {{ figure.driverPower }}
      </text>
    </svg>
  </figure>
</template>
