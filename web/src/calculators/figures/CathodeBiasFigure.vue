<script setup lang="ts">
/**
 * The cathode resistor and its bypass capacitor under a valve, with the working beside them.
 *
 * <p>Two things the numbers on their own leave out. The current through the resistor is the plate
 * current <em>plus</em> the screen current, which is where a pentode bias is usually got wrong,
 * and the figure draws one arrow through both. And the bypass capacitor is across the resistor
 * rather than in series with anything, which is what makes its corner an RC with the resistor
 * above it — the formula beside it is the same one the reading comes from.</p>
 */
import { computed } from 'vue'
import { cathodeBiasFigure } from './tubeFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => cathodeBiasFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 246"
      role="img"
      aria-label="A cathode resistor and its bypass capacitor under a valve, with the cathode current, the bias voltage it develops and the working behind it."
    >
      <!-- The valve. -->
      <circle cx="200" cy="60" r="42" fill="var(--surface-plot)" stroke-width="2" />
      <path d="M178 76 H222 M180 82 V88 H220 V82" stroke-width="2" />
      <path d="M182 46 H218" stroke-width="2" class="dashed" />
      <text x="260" y="56" class="muted">valve</text>

      <path
        d="M200 88 V130 M120 130 H300 M150 130 V150 M150 198 V220 M260 130 V160 M260 172 V220 M100 220 H320"
        stroke-width="2"
      />
      <rect
        x="138"
        y="150"
        width="24"
        height="48"
        rx="3"
        fill="var(--kind-red-chip-bg)"
        stroke="var(--kind-red-chip-fg)"
        stroke-width="2.2"
      />
      <path d="M244 160 H276 M244 172 H276" stroke="var(--kind-blue-chip-fg)" stroke-width="3" />
      <path d="M190 228 H230 M197 234 H223 M204 240 H216" stroke-width="2" />

      <text x="110" y="172" text-anchor="end" font-size="13" font-weight="600" fill="var(--kind-red-chip-fg)">
        Rk
      </text>
      <text x="110" y="190" text-anchor="end" font-weight="600" fill="var(--kind-red-chip-fg)">
        {{ figure.resistor }}
      </text>
      <text x="110" y="208" text-anchor="end" fill="var(--kind-red-chip-fg)">
        {{ figure.dissipation }}
      </text>
      <text x="290" y="166" font-weight="600" fill="var(--kind-blue-chip-fg)">
        {{ figure.bypass }}
      </text>
      <text x="290" y="184" fill="var(--kind-blue-chip-fg)">{{ figure.corner }}</text>

      <!-- The current, through the valve and down into the resistor. -->
      <path
        d="M214 96 V122 M208 114 214 122 220 114"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text x="226" y="114" font-weight="600" fill="var(--kind-orange-chip-fg)">
        {{ figure.current }}
      </text>

      <!-- The bias the resistor develops, across it. -->
      <path
        d="M60 136 V214 M54 144 60 135 66 144 M54 206 60 215 66 206"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <text x="48" y="180" text-anchor="end" font-weight="600" fill="var(--kind-violet-chip-fg)">
        {{ figure.bias }}
      </text>

      <path d="M470 20 V230" class="faint" />
      <text
        v-for="(line, index) in figure.working"
        :key="line"
        x="500"
        :y="60 + index * 32"
        font-size="13"
      >
        {{ line }}
      </text>
      <text x="500" :y="60 + figure.working.length * 32" font-size="13" class="muted">
        {{ figure.rated }}
      </text>
    </svg>
  </figure>
</template>
