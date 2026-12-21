<script setup lang="ts">
/**
 * An LC section into its load, drawn as a low pass or a high pass, beside the response it gives.
 *
 * <p>The load is drawn because it is part of the filter: the resistance across the shunt part sets
 * the Q, and the curve's knee — flat, peaked or drooping into the corner — is that Q made visible.
 * The level the curve passes the corner at is marked rather than a fixed −3 dB, because for a
 * second-order section it <em>is</em> the Q, in decibels.</p>
 */
import { computed } from 'vue'
import {
  FILTER_PLOT_BASE_Y,
  FILTER_PLOT_LEFT_X,
  FILTER_PLOT_RIGHT_X,
  FILTER_PLOT_TOP_Y,
  lcFilterFigure,
} from './filterFigures'
import { orDash } from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => lcFilterFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 240"
      role="img"
      aria-label="A coil and a capacitor wired as a low pass or a high pass into a load resistor, beside the response they give on a logarithmic frequency axis with the corner marked."
    >
      <!-- Low pass: L in series, C across the load. -->
      <g v-if="!figure.highPass">
        <path
          d="M30 80 H76 M132 80 H260 M180 80 V122 M180 140 V180 M240 80 V100 M240 160 V180 M30 180 H260"
          stroke-width="2"
        />
        <path
          d="M76 80 q7 -16 14 0 q7 -16 14 0 q7 -16 14 0 q7 -16 14 0"
          stroke="var(--kind-orange-chip-fg)"
          stroke-width="2.2"
        />
        <path d="M160 122 H200 M160 140 H200" stroke="var(--kind-blue-chip-fg)" stroke-width="3" />
        <text x="104" y="54" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-orange-chip-fg)">
          L
        </text>
        <text x="104" y="108" text-anchor="middle" fill="var(--kind-orange-chip-fg)">{{ orDash(figure.first) }}</text>
        <text x="154" y="128" text-anchor="end" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">
          C
        </text>
        <text x="154" y="146" text-anchor="end" fill="var(--kind-blue-chip-fg)">{{ orDash(figure.second) }}</text>
      </g>
      <!-- High pass: C in series, L across the load. -->
      <g v-else>
        <path
          d="M30 80 H98 M110 80 H260 M180 80 V92 M180 148 V180 M240 80 V100 M240 160 V180 M30 180 H260"
          stroke-width="2"
        />
        <path d="M98 64 V96 M110 64 V96" stroke="var(--kind-blue-chip-fg)" stroke-width="3" />
        <path
          d="M180 92 q16 7 0 14 q16 7 0 14 q16 7 0 14 q16 7 0 14"
          stroke="var(--kind-orange-chip-fg)"
          stroke-width="2.2"
        />
        <text x="104" y="52" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">
          C
        </text>
        <text x="104" y="116" text-anchor="middle" fill="var(--kind-blue-chip-fg)">{{ orDash(figure.second) }}</text>
        <text x="172" y="128" text-anchor="end" font-size="14" font-weight="600" fill="var(--kind-orange-chip-fg)">
          L
        </text>
        <text x="172" y="146" text-anchor="end" fill="var(--kind-orange-chip-fg)">{{ orDash(figure.first) }}</text>
      </g>
      <!-- The load, the same in both. -->
      <rect
        x="228"
        y="100"
        width="24"
        height="60"
        rx="3"
        fill="var(--kind-violet-chip-bg)"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2.2"
      />
      <text x="258" y="128" font-size="14" font-weight="600" fill="var(--kind-violet-chip-fg)">R</text>
      <text x="258" y="146" fill="var(--kind-violet-chip-fg)">{{ orDash(figure.load) }}</text>
      <circle cx="180" cy="80" r="3.5" class="node" />
      <circle cx="240" cy="80" r="3.5" class="node" />
      <circle cx="180" cy="180" r="3.5" class="node" />
      <circle cx="240" cy="180" r="3.5" class="node" />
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
        v-if="figure.path"
        :d="`M${FILTER_PLOT_LEFT_X} ${figure.cornerY} H${FILTER_PLOT_RIGHT_X}`"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="1"
        stroke-dasharray="3 3"
      />
      <text
        v-if="figure.path"
        :x="FILTER_PLOT_LEFT_X - 8"
        :y="figure.cornerLabelY"
        text-anchor="end"
        font-size="11"
        fill="var(--kind-amber-chip-fg)"
      >
        {{ figure.cornerLevel }}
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
        f₀ {{ orDash(figure.corner) }}
      </text>
      <text x="744" :y="FILTER_PLOT_TOP_Y - 14" text-anchor="end" font-weight="600" fill="var(--kind-violet-chip-fg)">
        Q {{ orDash(figure.q) }}
      </text>
      <text :x="FILTER_PLOT_LEFT_X" :y="FILTER_PLOT_BASE_Y + 20" font-size="11" class="muted">÷ 100</text>
      <text :x="FILTER_PLOT_RIGHT_X" :y="FILTER_PLOT_BASE_Y + 20" text-anchor="end" font-size="11" class="muted">
        × 100
      </text>
    </svg>
  </figure>
</template>
