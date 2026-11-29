<script setup lang="ts">
/**
 * A source driving a resistive load, with the four quantities marked where they are measured.
 *
 * <p>The point of drawing it at all is that the four are not four separate things: the current
 * goes <em>round</em> the loop, the voltage sits <em>across</em> the load, and the power is what
 * that pair does in it. A box per quantity says none of that.</p>
 *
 * <p>Laid out across 750 rather than the design's 500: stretched to the card, a narrower figure
 * renders its strokes and type half again the size of its neighbours', which reads as one
 * calculator's figure being zoomed. See `figureBox.ts`.</p>
 */
import { computed } from 'vue'
import { ohmsLawFigure } from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => ohmsLawFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 230"
      role="img"
      aria-label="A source driving a resistive load: the current flows round the loop, the voltage sits across the load, and the power is what the two do in it."
    >
      <!-- The loop, with a gap at the source and another at the load. -->
      <path d="M130 60 H600 V78 M600 162 V180 H130 M130 60 V88 M130 152 V180" stroke-width="2" />

      <!-- The source. Filled with the figure's own ground so the wire does not show through it. -->
      <circle cx="130" cy="120" r="32" fill="var(--surface-plot)" stroke-width="2" />
      <path d="M116 112 H144 M116 120 H144" stroke-width="1.6" />
      <path d="M120 128 H140" stroke-width="1.6" class="dashed" />
      <text x="96" y="212" class="muted">source</text>

      <!-- The load. -->
      <rect
        x="586"
        y="78"
        width="28"
        height="84"
        rx="3"
        fill="var(--kind-green-chip-bg)"
        stroke="var(--kind-green-chip-fg)"
        stroke-width="2.2"
      />
      <text x="626" y="114" font-size="14" font-weight="600" fill="var(--kind-green-chip-fg)">R</text>
      <text x="626" y="132" fill="var(--kind-green-chip-fg)">{{ figure.resistance }}</text>
      <text x="626" y="158" class="muted">load</text>

      <!-- The current, round the top of the loop. -->
      <path
        d="M300 60 H360 M350 52 362 60 350 68"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2.4"
        stroke-linejoin="round"
      />
      <text x="298" y="40" font-size="14" font-weight="600" fill="var(--kind-orange-chip-fg)">I</text>
      <text x="312" y="40" fill="var(--kind-orange-chip-fg)">{{ figure.current }}</text>

      <!-- The voltage, across the load. -->
      <path
        d="M540 84 V156 M533 93 540 83 547 93 M533 147 540 157 547 147"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2.2"
        stroke-linejoin="round"
      />
      <text x="470" y="116" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">V</text>
      <text x="470" y="134" fill="var(--kind-blue-chip-fg)">{{ figure.voltage }}</text>

      <!-- The power, on its own plaque: it is not a place on the loop, it is what the loop does. -->
      <rect
        x="520"
        y="190"
        width="150"
        height="26"
        rx="13"
        fill="var(--kind-red-chip-bg)"
        stroke="none"
      />
      <path
        d="M534 196 l-4 7 h5 l-4 7"
        stroke="var(--kind-red-chip-fg)"
        stroke-width="1.8"
        stroke-linejoin="round"
      />
      <text x="546" y="207" font-weight="600" fill="var(--kind-red-chip-fg)">
        P {{ figure.power }}
      </text>
    </svg>
  </figure>
</template>
