<script setup lang="ts">
/**
 * A dropping resistor in series with a valve heater, and how the supply divides between them.
 *
 * <p>The share bar is the point: everything the heater does not take is turned into heat in the
 * resistor, at the heater's own current — which is why running a 6.3 V heater from 12.6 V burns
 * exactly as much in the resistor as in the valve, and why that resistor is always the part that
 * gets hot.</p>
 */
import { computed } from 'vue'
import { HEATER_SPLIT_LEFT_X, filamentFigure } from './tubeFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => filamentFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 232"
      role="img"
      aria-label="A dropping resistor in series with a valve heater, and how the supply voltage divides between the two."
    >
      <circle cx="80" cy="100" r="5.5" class="node" />
      <text x="70" y="104" text-anchor="end" font-size="13" font-weight="600">
        {{ figure.supply }}
      </text>

      <path d="M80 100 H180 M260 100 H330 V60 H420 M500 60 H560 V160 H80" stroke-width="2" />
      <rect
        x="180"
        y="86"
        width="80"
        height="28"
        rx="4"
        fill="var(--kind-red-chip-bg)"
        stroke="var(--kind-red-chip-fg)"
        stroke-width="2.2"
      />
      <!-- The heat coming off it, which is the thing this calculator exists to size. -->
      <path
        d="M195 80c-4-8 4-10 0-18M220 80c-4-8 4-10 0-18M245 80c-4-8 4-10 0-18"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="1.6"
      />
      <text x="220" y="138" text-anchor="middle" font-size="12.5" font-weight="600" fill="var(--kind-red-chip-fg)">
        {{ figure.resistor }}
      </text>
      <text x="220" y="154" text-anchor="middle" fill="var(--kind-red-chip-fg)">
        {{ figure.dissipation }}
      </text>
      <text x="220" y="170" text-anchor="middle" font-size="11" class="muted">
        {{ figure.rated }}
      </text>

      <path
        d="M420 60 l10 -10 10 20 10 -20 10 20 10 -20 10 20 10 -10"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="2.4"
        stroke-linejoin="round"
      />
      <text x="460" y="34" text-anchor="middle" font-size="12.5" font-weight="600" fill="var(--kind-amber-chip-fg)">
        {{ figure.heater }}
      </text>

      <path d="M80 160 V172 M70 172 H90" stroke-width="2" />
      <path
        d="M120 100 H160 M150 94 161 100 150 106"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text x="140" y="90" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--kind-orange-chip-fg)">
        {{ figure.current }}
      </text>

      <rect
        :x="HEATER_SPLIT_LEFT_X"
        y="190"
        :width="figure.droppedWidth"
        height="16"
        rx="3"
        fill="var(--kind-red-chip-fg)"
        stroke="none"
      />
      <rect
        :x="HEATER_SPLIT_LEFT_X + figure.droppedWidth"
        y="190"
        :width="figure.heaterWidth"
        height="16"
        rx="3"
        fill="var(--kind-amber-chip-fg)"
        stroke="none"
      />
      <text x="84" y="226" fill="var(--kind-red-chip-fg)">{{ figure.droppedNote }}</text>
      <text x="680" y="226" text-anchor="end" fill="var(--kind-amber-chip-fg)">
        {{ figure.heaterNote }}
      </text>
      <text v-if="figure.noDrop" x="744" y="206" text-anchor="end" font-size="11" class="muted">
        the supply is not above the heater, so there is nothing to drop
      </text>
    </svg>
  </figure>
</template>
