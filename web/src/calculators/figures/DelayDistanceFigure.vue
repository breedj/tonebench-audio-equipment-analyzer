<script setup lang="ts">
/**
 * A sound sent, and the same sound arriving.
 *
 * <p>Two marks on a timeline with the delay between them, and the distance it crossed drawn
 * underneath — which is the whole of what the calculator says: that a delay and a distance are one
 * quantity read two ways, through the speed of sound. The sample counts are under it because that
 * is the third way, and the one this app's own screens are set in.</p>
 */
import { computed } from 'vue'
import { delayDistanceFigure } from './acousticsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => delayDistanceFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 170"
      role="img"
      aria-label="A sound sent at time zero and the same sound arriving later, with the delay between them and the distance it crossed."
    >
      <path d="M60 70 H690" class="faint" stroke-width="1.4" />

      <path d="M90 70 V22" stroke="var(--kind-blue-chip-fg)" stroke-width="4" />
      <text x="90" y="16" text-anchor="middle" font-weight="600" fill="var(--kind-blue-chip-fg)">
        sent
      </text>
      <path d="M620 70 V30" stroke="var(--kind-teal-chip-fg)" stroke-width="4" />
      <text x="620" y="22" text-anchor="middle" font-weight="600" fill="var(--kind-teal-chip-fg)">
        arrives
      </text>

      <path
        d="M98 50 H612 M604 44 613 50 604 56"
        stroke="var(--kind-pink-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <!-- Two rects, not one: a tint is 24-alpha in the dark theme, so the arrow this plaque sits
           on top of shows straight through a single tinted one. The ground underneath is what
           makes it opaque in both themes. -->
      <rect x="290" y="36" width="130" height="26" rx="13" fill="var(--surface-plot)" stroke="none" />
      <rect x="290" y="36" width="130" height="26" rx="13" fill="var(--kind-pink-chip-bg)" stroke="none" />
      <text x="355" y="54" text-anchor="middle" font-size="13" font-weight="600" fill="var(--kind-pink-chip-fg)">
        {{ figure.delay }}
      </text>

      <text x="60" y="92" font-size="11" class="muted">0 ms</text>
      <text x="690" y="92" text-anchor="end" font-size="11" class="muted">time</text>

      <path d="M90 130 H620 M90 124 V136 M620 124 V136" stroke-width="1.8" />
      <text x="355" y="122" text-anchor="middle" font-size="12.5" font-weight="600">
        {{ figure.distance }} at {{ figure.speed }}
      </text>
      <text x="90" y="160" class="muted">{{ figure.samples }}</text>
    </svg>
  </figure>
</template>
