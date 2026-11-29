<script setup lang="ts">
/**
 * One ratio on three rules that share a scale: the bare factor, its decibels, its percentage.
 *
 * <p>Three rows against one logarithmic rule is the whole figure, and what it says is the thing a
 * dB figure is hardest to hold on to: that the three are one quantity written three ways, and that
 * the spacing which is even in decibels is not even in the other two. The red half is a loss and
 * the green half a gain, which is the other thing a reader checks first.</p>
 *
 * <p>A ratio off the rule — beyond a tenth or ten times — puts an arrow at the end it ran off
 * rather than a marker claiming to be on a value it is not, and the plaque still prints the real
 * figure. The rule is a place to find yourself on, not the answer.</p>
 */
import { computed } from 'vue'
import { RATIO_SCALE_LEFT_X, RATIO_SCALE_RIGHT_X, ratioScalesFigure } from './levelsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => ratioScalesFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 150"
      role="img"
      aria-label="One ratio marked on three rules that share a logarithmic scale: the plain factor, decibels and percent, with a loss half and a gain half."
    >
      <text x="0" y="50" class="muted">×</text>
      <text x="0" y="102" class="muted">dB</text>
      <text x="0" y="122" class="muted">%</text>

      <!-- The two halves, each in the tone its own caption carries. -->
      <path
        :d="`M${RATIO_SCALE_LEFT_X} 72 H${figure.unityX}`"
        stroke="var(--kind-red-chip-bg)"
        stroke-width="8"
        stroke-linecap="round"
      />
      <path
        :d="`M${figure.unityX} 72 H${RATIO_SCALE_RIGHT_X}`"
        stroke="var(--kind-green-chip-bg)"
        stroke-width="8"
        stroke-linecap="round"
      />

      <path
        :d="figure.ticks.filter((t) => !t.major).map((t) => `M${t.x} 68 V76`).join(' ')"
        class="faint"
        stroke-width="1"
      />
      <path
        :d="figure.ticks.filter((t) => t.major).map((t) => `M${t.x} 62 V82`).join(' ')"
        stroke-width="1.4"
      />

      <template v-for="tick in figure.ticks.filter((t) => t.major)" :key="tick.x">
        <text
          :x="tick.x"
          y="50"
          text-anchor="middle"
          font-size="12.5"
          font-weight="600"
          fill="var(--kind-blue-chip-fg)"
        >
          {{ tick.factor }}
        </text>
        <text :x="tick.x" y="102" text-anchor="middle" fill="var(--kind-violet-chip-fg)">
          {{ tick.db }}
        </text>
        <text :x="tick.x" y="122" text-anchor="middle" fill="var(--kind-orange-chip-fg)">
          {{ tick.percent }}
        </text>
      </template>

      <text
        :x="figure.lossX"
        y="142"
        text-anchor="middle"
        font-size="11"
        fill="var(--kind-red-chip-fg)"
      >
        loss · below 1
      </text>
      <text
        :x="figure.gainX"
        y="142"
        text-anchor="middle"
        font-size="11"
        fill="var(--kind-green-chip-fg)"
      >
        gain · above 1
      </text>

      <!-- The marker. On the rule it is a bead on the bar; off it, an arrow at the end it ran off. -->
      <template v-if="figure.pill">
        <path :d="`M${figure.markerX} 28 V128`" stroke-width="1.6" stroke-dasharray="3 3" />
        <circle
          v-if="!figure.offScale"
          :cx="figure.markerX"
          cy="72"
          r="7"
          fill="var(--surface-plot)"
          stroke-width="2.2"
        />
        <path
          v-else
          :d="
            figure.markerX > figure.unityX
              ? `M${figure.markerX - 4} 64 L${figure.markerX + 8} 72 L${figure.markerX - 4} 80 Z`
              : `M${figure.markerX + 4} 64 L${figure.markerX - 8} 72 L${figure.markerX + 4} 80 Z`
          "
          fill="currentColor"
          stroke="none"
        />
        <rect
          :x="figure.pillX"
          y="2"
          :width="figure.pillWidth"
          height="22"
          rx="11"
          fill="currentColor"
          stroke="none"
        />
        <text
          :x="figure.pillX + figure.pillWidth / 2"
          y="17"
          text-anchor="middle"
          font-weight="600"
          fill="var(--surface-plot)"
        >
          {{ figure.pill }}
        </text>
      </template>
    </svg>
  </figure>
</template>
