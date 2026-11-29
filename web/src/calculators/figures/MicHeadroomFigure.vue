<script setup lang="ts">
/**
 * The sound pressure a microphone and preamp can take before the preamp clips, on a scale of
 * dB SPL.
 *
 * <p>Drawn against the levels a reader knows: 94 dB SPL is the reference a sensitivity is quoted
 * at, 130 is a loud snare at a foot, and where the red begins is where the chain runs out. The
 * number on its own is hard to place; the scale is not.</p>
 */
import { computed } from 'vue'
import { SPL_LEFT_X, SPL_RIGHT_X, micHeadroomFigure } from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => micHeadroomFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 170"
      role="img"
      aria-label="A scale of sound pressure level with the reference and a loud source marked, and the point at which the preamp clips."
    >
      <rect
        :x="SPL_LEFT_X"
        y="70"
        :width="figure.safeWidth"
        height="22"
        rx="4"
        fill="var(--kind-green-chip-bg)"
        stroke="none"
      />
      <rect
        :x="figure.overX"
        y="70"
        :width="figure.overWidth"
        height="22"
        fill="var(--kind-red-chip-bg)"
        stroke="none"
      />
      <path :d="`M${SPL_LEFT_X} 92 H${SPL_RIGHT_X}`" class="faint" stroke-width="1.4" />

      <text
        v-for="tick in figure.ticks"
        :key="tick.label"
        :x="tick.x"
        y="110"
        text-anchor="middle"
        font-size="11"
        class="muted"
      >
        {{ tick.label }}
      </text>
      <text :x="SPL_RIGHT_X" y="128" text-anchor="end" font-size="11" class="muted">dB SPL</text>

      <template v-for="mark in figure.marks" :key="mark.label">
        <path :d="`M${mark.x} 60 V92`" :stroke="`var(--kind-${mark.tone}-chip-fg)`" stroke-width="2.4" />
        <text
          :x="mark.x"
          y="54"
          text-anchor="middle"
          font-weight="600"
          :fill="`var(--kind-${mark.tone}-chip-fg)`"
        >
          {{ mark.label }}
        </text>
      </template>

      <path :d="`M${figure.clipX} 46 V92`" stroke="var(--kind-red-chip-fg)" stroke-width="2.4" />
      <text
        :x="figure.clipX"
        y="40"
        text-anchor="end"
        font-weight="600"
        fill="var(--kind-red-chip-fg)"
      >
        {{ figure.clipping }}
      </text>
      <text v-if="figure.offScale" :x="SPL_LEFT_X" y="152" font-size="11" class="muted">
        beyond the levels drawn
      </text>
    </svg>
  </figure>
</template>
