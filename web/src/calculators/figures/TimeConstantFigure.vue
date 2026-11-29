<script setup lang="ts">
/**
 * An RC low-pass and the step it answers with, with the time constant and the rise time marked on
 * the same curve.
 *
 * <p>Those two readings are the figure: they are the same exponential measured two ways, and the
 * fixed 2.197 between them — the 10 % and 90 % crossings being ln(10/9) and ln(10) time constants
 * in — is the thing nobody remembers and the picture makes obvious. The corner frequency is the
 * third face of it, printed under the circuit where it belongs rather than on the curve, because
 * it is a property of the network and not of this step.</p>
 */
import { computed } from 'vue'
import {
  STEP_BASE_Y,
  STEP_LEFT_X,
  STEP_RIGHT_X,
  STEP_TOP_Y,
  timeConstantFigure,
} from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => timeConstantFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 240"
      role="img"
      aria-label="An RC low-pass filter beside its step response, with the time constant and the ten to ninety per cent rise time marked on the curve."
    >
      <!-- The circuit: in, through R, down through C, out. -->
      <path d="M30 70 H90 M150 70 H260 M200 70 V112 M200 130 V170 M30 170 H260" stroke-width="2" />
      <rect
        x="90"
        y="58"
        width="60"
        height="24"
        rx="3"
        fill="var(--kind-violet-chip-bg)"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2.2"
      />
      <path d="M180 112 H220 M180 130 H220" stroke="var(--kind-blue-chip-fg)" stroke-width="3" />
      <circle cx="30" cy="70" r="5" class="node" />
      <circle cx="260" cy="70" r="5" class="node" />
      <circle cx="200" cy="70" r="3.5" class="node" />
      <circle cx="30" cy="170" r="5" class="node" />
      <circle cx="260" cy="170" r="5" class="node" />

      <text x="120" y="48" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-violet-chip-fg)">
        R
      </text>
      <text x="120" y="102" text-anchor="middle" fill="var(--kind-violet-chip-fg)">
        {{ figure.resistance }}
      </text>
      <text x="230" y="118" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">C</text>
      <text x="230" y="136" fill="var(--kind-blue-chip-fg)">{{ figure.capacitance }}</text>
      <text x="24" y="200" class="muted">in</text>
      <text x="250" y="200" class="muted">out</text>
      <text x="145" y="226" text-anchor="middle" font-weight="600" fill="var(--kind-teal-chip-fg)">
        corner {{ figure.corner }}
      </text>

      <!-- The step response. -->
      <path d="M420 20 V230" class="faint" />
      <path
        :d="`M${STEP_LEFT_X} ${STEP_TOP_Y} V${STEP_BASE_Y} H${STEP_RIGHT_X}`"
        class="faint"
        stroke-width="1.4"
      />
      <path :d="`M${STEP_LEFT_X} ${STEP_TOP_Y} H${STEP_RIGHT_X}`" class="faint dashed" />

      <!-- The two levels the rise time is measured between, and the one the time constant is. -->
      <path
        :d="`M${STEP_LEFT_X} ${figure.ninetyY} H${figure.ninetyX} M${STEP_LEFT_X} ${figure.tenY} H${figure.tenX}`"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="1"
        stroke-dasharray="3 3"
      />
      <path
        :d="`M${figure.tauX} ${STEP_BASE_Y} V${figure.tauY} H${STEP_LEFT_X}`"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="1.2"
        stroke-dasharray="4 3"
      />

      <path :d="figure.path" stroke-width="2.2" />
      <circle
        :cx="figure.tauX"
        :cy="figure.tauY"
        r="4.5"
        fill="var(--kind-violet-chip-fg)"
        stroke="none"
      />

      <text
        :x="STEP_LEFT_X - 6"
        :y="figure.tauY + 4"
        text-anchor="end"
        font-size="11"
        font-weight="600"
        fill="var(--kind-violet-chip-fg)"
      >
        63 %
      </text>
      <text
        :x="STEP_LEFT_X - 6"
        :y="figure.ninetyY + 4"
        text-anchor="end"
        font-size="11"
        fill="var(--kind-amber-chip-fg)"
      >
        90 %
      </text>
      <text
        :x="STEP_LEFT_X - 6"
        :y="figure.tenY + 4"
        text-anchor="end"
        font-size="11"
        fill="var(--kind-amber-chip-fg)"
      >
        10 %
      </text>
      <text
        :x="figure.tauX"
        y="206"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-violet-chip-fg)"
      >
        τ {{ figure.tau }}
      </text>

      <path
        :d="`M${figure.tenX} 216 H${figure.ninetyX} M${figure.tenX} 212 V220 M${figure.ninetyX} 212 V220`"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="1.8"
      />
      <text x="744" y="221" text-anchor="end" font-weight="600" fill="var(--kind-amber-chip-fg)">
        rise {{ figure.rise }}
      </text>
      <text :x="STEP_RIGHT_X" y="184" text-anchor="end" font-size="11" class="muted">t</text>
    </svg>
  </figure>
</template>
