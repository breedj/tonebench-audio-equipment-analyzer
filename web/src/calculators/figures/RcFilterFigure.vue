<script setup lang="ts">
/**
 * An RC section, drawn as a low pass or a high pass, beside the response it gives.
 *
 * <p>The two drawings are the whole of the low/high switch: the same two parts, swapped. The curve
 * is plotted two decades either side of the corner, which is enough to see the 6 dB per octave
 * settle into a straight line, and the read-at frequency is the point marked on it.</p>
 */
import { computed } from 'vue'
import {
  FILTER_PLOT_BASE_Y,
  FILTER_PLOT_LEFT_X,
  FILTER_PLOT_RIGHT_X,
  FILTER_PLOT_TOP_Y,
  rcFilterFigure,
} from './filterFigures'
import { orDash } from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => rcFilterFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 240"
      role="img"
      aria-label="A resistor and a capacitor wired as a low pass or a high pass, beside the response they give on a logarithmic frequency axis with the corner marked."
    >
      <!-- Low pass: R in series, C across the output. -->
      <g v-if="!figure.highPass">
        <path d="M30 80 H90 M150 80 H260 M200 80 V122 M200 140 V180 M30 180 H260" stroke-width="2" />
        <rect
          x="90"
          y="68"
          width="60"
          height="24"
          rx="3"
          fill="var(--kind-violet-chip-bg)"
          stroke="var(--kind-violet-chip-fg)"
          stroke-width="2.2"
        />
        <path d="M180 122 H220 M180 140 H220" stroke="var(--kind-blue-chip-fg)" stroke-width="3" />
        <circle cx="200" cy="80" r="3.5" class="node" />
        <text x="120" y="58" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-violet-chip-fg)">
          R
        </text>
        <text x="120" y="112" text-anchor="middle" fill="var(--kind-violet-chip-fg)">{{ orDash(figure.first) }}</text>
        <text x="230" y="128" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">C</text>
        <text x="230" y="146" fill="var(--kind-blue-chip-fg)">{{ orDash(figure.second) }}</text>
      </g>
      <!-- High pass: C in series, R across the output. -->
      <g v-else>
        <path d="M30 80 H114 M126 80 H260 M200 80 V100 M200 160 V180 M30 180 H260" stroke-width="2" />
        <path d="M114 64 V96 M126 64 V96" stroke="var(--kind-blue-chip-fg)" stroke-width="3" />
        <rect
          x="188"
          y="100"
          width="24"
          height="60"
          rx="3"
          fill="var(--kind-violet-chip-bg)"
          stroke="var(--kind-violet-chip-fg)"
          stroke-width="2.2"
        />
        <circle cx="200" cy="80" r="3.5" class="node" />
        <text x="120" y="52" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">
          C
        </text>
        <text x="120" y="116" text-anchor="middle" fill="var(--kind-blue-chip-fg)">{{ orDash(figure.second) }}</text>
        <text x="222" y="128" font-size="14" font-weight="600" fill="var(--kind-violet-chip-fg)">R</text>
        <text x="222" y="146" fill="var(--kind-violet-chip-fg)">{{ orDash(figure.first) }}</text>
      </g>
      <circle cx="30" cy="80" r="5" class="node" />
      <circle cx="260" cy="80" r="5" class="node" />
      <circle cx="30" cy="180" r="5" class="node" />
      <circle cx="260" cy="180" r="5" class="node" />
      <text x="24" y="208" class="muted">in</text>
      <text x="250" y="208" class="muted">out</text>

      <!-- The response. -->
      <path
        :d="`M${FILTER_PLOT_LEFT_X} ${FILTER_PLOT_TOP_Y} V${FILTER_PLOT_BASE_Y} H${FILTER_PLOT_RIGHT_X}`"
        class="faint"
        stroke-width="1.4"
      />
      <path :d="`M${FILTER_PLOT_LEFT_X} ${figure.zeroY} H${FILTER_PLOT_RIGHT_X}`" class="faint dashed" />
      <text :x="FILTER_PLOT_LEFT_X - 8" :y="figure.zeroY + 4" text-anchor="end" font-size="11" class="muted">
        0 dB
      </text>
      <path
        :d="`M${FILTER_PLOT_LEFT_X} ${figure.cornerY} H${FILTER_PLOT_RIGHT_X}`"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="1"
        stroke-dasharray="3 3"
      />
      <text
        :x="FILTER_PLOT_LEFT_X - 8"
        :y="figure.cornerLabelY"
        text-anchor="end"
        font-size="11"
        fill="var(--kind-amber-chip-fg)"
      >
        −3 dB
      </text>
      <path
        :d="`M${figure.cornerX} ${FILTER_PLOT_TOP_Y - 8} V${FILTER_PLOT_BASE_Y}`"
        stroke="var(--kind-teal-chip-fg)"
        stroke-width="1.4"
        stroke-dasharray="4 3"
      />
      <path v-if="figure.path" :d="figure.path" stroke-width="2.2" />
      <circle
        v-if="figure.readX !== null && figure.readY !== null"
        :cx="figure.readX"
        :cy="figure.readY"
        r="4.5"
        fill="var(--kind-amber-chip-fg)"
        stroke="none"
      />
      <text
        v-if="figure.readX !== null && figure.readY !== null"
        :x="Math.min(Math.max(figure.readX, FILTER_PLOT_LEFT_X + 30), FILTER_PLOT_RIGHT_X - 30)"
        :y="figure.readY < FILTER_PLOT_TOP_Y + 24 ? figure.readY + 20 : figure.readY - 10"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-amber-chip-fg)"
      >
        {{ figure.gain }}
      </text>
      <text
        :x="figure.cornerX"
        :y="FILTER_PLOT_BASE_Y + 20"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-teal-chip-fg)"
      >
        fc {{ orDash(figure.corner) }}
      </text>
      <text :x="FILTER_PLOT_LEFT_X" :y="FILTER_PLOT_BASE_Y + 20" font-size="11" class="muted">÷ 100</text>
      <text :x="FILTER_PLOT_RIGHT_X" :y="FILTER_PLOT_BASE_Y + 20" text-anchor="end" font-size="11" class="muted">
        × 100
      </text>
    </svg>
  </figure>
</template>
