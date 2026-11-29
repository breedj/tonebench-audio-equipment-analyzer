<script setup lang="ts">
/**
 * The span a word length buys, from full scale down to the quantisation floor.
 *
 * <p>Drawn against a dBV scale rather than as a bare number of decibels, because the question a
 * reader has is where the floor actually <em>is</em> — and the second mark answers the other one:
 * a real converter reaches about 120 dB whatever its word length says, so the part of a 24-bit
 * span below that is arithmetic rather than anything a bench will measure.</p>
 */
import { computed } from 'vue'
import { DEPTH_LEFT_X, DEPTH_RIGHT_X, REAL_ADC_RANGE_DB, bitDepthFigure } from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => bitDepthFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 180"
      role="img"
      aria-label="The span a word length buys, from full scale down to the quantisation floor, against the level a real converter reaches."
    >
      <path
        :d="`M${DEPTH_LEFT_X} 90 H${DEPTH_RIGHT_X}`"
        class="faint"
        stroke-width="18"
        stroke-linecap="round"
      />
      <path
        :d="`M${figure.floorX} 90 H${figure.fullScaleX}`"
        stroke="var(--kind-green-chip-fg)"
        stroke-width="18"
      />
      <path
        v-if="figure.beyondReal"
        :d="`M${figure.realX} 90 H${figure.fullScaleX}`"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="6"
      />

      <path :d="`M${figure.fullScaleX} 60 V120`" stroke="var(--kind-red-chip-fg)" stroke-width="2.4" />
      <text
        :x="figure.fullScaleX"
        y="52"
        text-anchor="end"
        font-weight="600"
        fill="var(--kind-red-chip-fg)"
      >
        {{ figure.fullScale }}
      </text>
      <path :d="`M${figure.floorX} 60 V120`" stroke="var(--kind-green-chip-fg)" stroke-width="2.4" />
      <text
        :x="figure.floorX"
        y="52"
        text-anchor="start"
        font-weight="600"
        fill="var(--kind-green-chip-fg)"
      >
        {{ figure.floor }}
      </text>

      <template v-if="figure.beyondReal">
        <path :d="`M${figure.realX} 100 V132`" stroke="var(--kind-blue-chip-fg)" stroke-width="1.6" stroke-dasharray="3 3" />
        <text
          :x="figure.realX"
          y="146"
          text-anchor="middle"
          font-size="11.5"
          font-weight="600"
          fill="var(--kind-blue-chip-fg)"
        >
          a real converter: about {{ REAL_ADC_RANGE_DB }} dB
        </text>
      </template>

      <path
        :d="`M${figure.floorX} 24 H${figure.fullScaleX}`"
        stroke="var(--kind-green-chip-fg)"
        stroke-width="1.6"
      />
      <text
        :x="(figure.floorX + figure.fullScaleX) / 2"
        y="18"
        text-anchor="middle"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-green-chip-fg)"
      >
        {{ figure.range }}
      </text>

      <text
        v-for="tick in figure.ticks"
        :key="tick.label"
        :x="tick.x"
        y="172"
        text-anchor="middle"
        font-size="11"
        class="muted"
      >
        {{ tick.label }}
      </text>
      <text :x="DEPTH_RIGHT_X + 44" y="172" text-anchor="end" font-size="11" class="muted">dBV</text>
    </svg>
  </figure>
</template>
