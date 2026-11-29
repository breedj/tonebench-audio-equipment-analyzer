<script setup lang="ts">
/**
 * An output transformer with its turns ratio, and the primary impedance each tap presents.
 *
 * <p>The three bars are the figure: a transformer has no impedance of its own, only a ratio, so
 * the plate load is whatever is on the secondary times that ratio squared — which is why moving a
 * speaker from the 8 Ω tap to the 4 Ω one halves the load the valves see, and why that is a change
 * to the amplifier and not to the speaker.</p>
 */
import { computed } from 'vue'
import { TAP_BAR_LEFT_X, optLoadFigure } from './tubeFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => optLoadFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 226"
      role="img"
      aria-label="An output transformer with its turns ratio, and the primary impedance each of the four, eight and sixteen ohm taps presents to the valves."
    >
      <circle cx="70" cy="40" r="5.5" class="node" />
      <circle cx="70" cy="184" r="5.5" class="node" />
      <path d="M70 40 H190 V58 M190 166 V184 H70" stroke-width="2" />

      <!-- The two windings, and the core between them. -->
      <path
        d="M190 58 q18 9 0 18 q18 9 0 18 q18 9 0 18 q18 9 0 18 q18 9 0 18 q18 9 0 18"
        stroke="var(--kind-red-chip-fg)"
        stroke-width="2.4"
      />
      <path
        d="M258 58 q-18 9 0 18 q-18 9 0 18 q-18 9 0 18 q-18 9 0 18 q-18 9 0 18 q-18 9 0 18"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2.4"
      />
      <path d="M216 48 V176 M224 48 V176 M232 48 V176" class="faint" stroke-width="2.4" />

      <path d="M258 58 V40 H420 V96 M258 166 V184 H420 V128" stroke-width="2" />
      <path
        d="M412 104 h9 v16 h-9z M421 104 l11 -10 v36 l-11 -10"
        fill="var(--kind-blue-chip-bg)"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />

      <text x="60" y="118" text-anchor="end" font-size="13" class="muted">valves</text>
      <text x="130" y="30" text-anchor="middle" font-size="13" font-weight="600" fill="var(--kind-red-chip-fg)">
        {{ figure.primary }}
      </text>
      <text x="455" y="108" font-size="13" font-weight="600" fill="var(--kind-blue-chip-fg)">
        {{ figure.secondary }}
      </text>
      <rect x="174" y="196" width="100" height="24" rx="12" fill="currentColor" stroke="none" />
      <text
        x="224"
        y="213"
        text-anchor="middle"
        font-size="12.5"
        font-weight="600"
        fill="var(--surface-plot)"
      >
        {{ figure.ratio }}
      </text>

      <!-- What each tap would present. -->
      <path d="M520 20 V220" class="faint" />
      <text x="545" y="34" font-weight="600">Primary at each tap</text>
      <template v-for="tap in figure.taps" :key="tap.secondary">
        <text
          x="545"
          :y="tap.y + 15"
          :font-weight="tap.chosen ? 600 : 400"
          :fill="tap.chosen ? 'var(--kind-blue-chip-fg)' : undefined"
          :class="tap.chosen ? undefined : 'muted'"
        >
          {{ tap.secondary }}
        </text>
        <rect
          :x="TAP_BAR_LEFT_X"
          :y="tap.y"
          :width="tap.width"
          height="22"
          rx="4"
          :fill="tap.chosen ? 'var(--kind-red-chip-fg)' : 'var(--kind-red-chip-bg)'"
          stroke="none"
        />
        <text
          x="744"
          :y="tap.y + 15"
          text-anchor="end"
          font-weight="600"
          fill="var(--kind-red-chip-fg)"
        >
          {{ tap.primary }}
        </text>
      </template>
    </svg>
  </figure>
</template>
