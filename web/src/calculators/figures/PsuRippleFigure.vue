<script setup lang="ts">
/**
 * The sawtooth on a reservoir capacitor: a slow discharge into the load, then a refill at each
 * rectifier pulse.
 *
 * <p>Drawn as a sawtooth rather than a sine because that is what it is, and the shape carries the
 * two facts a figure in volts cannot: the capacitor is discharging for most of the cycle, which is
 * why the load current sets the ripple, and the refill is the short part, which is why the
 * rectifier's peak current is so much larger than the average.</p>
 */
import { computed } from 'vue'
import {
  RIPPLE_BOTTOM_Y,
  RIPPLE_DC_Y,
  RIPPLE_LEFT_X,
  RIPPLE_RIGHT_X,
  RIPPLE_TOP_Y,
  rippleFigure,
} from './tubeFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => rippleFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 196"
      role="img"
      aria-label="The ripple sawtooth on a reservoir capacitor: the slow discharge into the load, the refill at each rectifier pulse, and the peak-to-peak volts between them."
    >
      <path
        :d="`M${RIPPLE_LEFT_X} ${RIPPLE_DC_Y} H${RIPPLE_RIGHT_X}`"
        class="faint dashed"
      />
      <text x="744" :y="RIPPLE_DC_Y + 4" text-anchor="end" font-size="11" class="muted">DC</text>

      <path :d="figure.path" stroke="var(--kind-violet-chip-fg)" stroke-width="2.4" stroke-linejoin="round" />

      <!-- One period, measured trough to trough. -->
      <path
        :d="`M${figure.periodLeftX} ${RIPPLE_BOTTOM_Y} V170 M${figure.periodRightX} ${RIPPLE_BOTTOM_Y} V170`"
        class="faint"
      />
      <path
        :d="`M${figure.periodLeftX} 166 H${figure.periodRightX}`"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="1.8"
      />
      <text
        :x="(figure.periodLeftX + figure.periodRightX) / 2"
        y="186"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        {{ figure.period }}
      </text>

      <!-- The ripple itself, between the two levels the sawtooth reaches. -->
      <path
        :d="`M40 ${RIPPLE_TOP_Y} V${RIPPLE_BOTTOM_Y} M34 ${RIPPLE_TOP_Y + 8} 40 ${RIPPLE_TOP_Y - 1} 46 ${RIPPLE_TOP_Y + 8} M34 ${RIPPLE_BOTTOM_Y - 8} 40 ${RIPPLE_BOTTOM_Y + 1} 46 ${RIPPLE_BOTTOM_Y - 8}`"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <!-- The two readings go above the wave, not beside the arrow: `369.0 mV rms` anchored at the
           arrow's own x runs off the left of the box, where the design's shorter `21.28 V` did
           not. -->
      <text x="6" y="24" font-weight="600" fill="var(--kind-violet-chip-fg)">
        {{ figure.peakToPeak }}
      </text>
      <text x="6" y="42" fill="var(--kind-violet-chip-fg)">{{ figure.rms }}</text>

      <text
        :x="figure.dischargeX"
        :y="RIPPLE_TOP_Y - 8"
        text-anchor="middle"
        font-size="11.5"
        fill="var(--kind-red-chip-fg)"
      >
        discharges into the load
      </text>
      <text
        :x="figure.refillX"
        :y="RIPPLE_TOP_Y - 12"
        text-anchor="middle"
        font-size="11.5"
        font-weight="600"
        fill="var(--kind-green-chip-fg)"
      >
        refilled
      </text>
    </svg>
  </figure>
</template>
