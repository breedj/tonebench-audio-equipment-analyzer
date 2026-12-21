<script setup lang="ts">
/**
 * The supply the calculator is working out: transformer, rectifier, filter and load, after the
 * drawings in Hammond's guide.
 *
 * <p>Three pieces chosen independently — half wave, centre tap or bridge; resistive, capacitor or
 * choke input; the load — which is the same choice the two switches above the boxes make, so the
 * picture changes exactly when the arithmetic does. The centre tap's return is drawn from the middle
 * of the winding, which is the whole reason its secondary voltage is the winding end to end.</p>
 */
import { computed } from 'vue'
import { orDash } from './electricalFigures'
import type { FigureProps } from './figureBox'
import { rectifierFigure } from './rectifierFigures'

const props = defineProps<FigureProps>()
const figure = computed(() => rectifierFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 232"
      role="img"
      aria-label="A transformer feeding a half-wave, centre-tapped full-wave or bridge rectifier, then a resistive, capacitor-input or choke-input filter and the load, with the secondary voltage and the DC voltage and current written on it."
    >
      <!-- The transformer. -->
      <path d="M20 74 H60 M20 186 H60 M84 66 V194 M90 66 V194" stroke-width="2" />
      <path
        d="M60 74 q-14 7 0 14 q-14 7 0 14 q-14 7 0 14 q-14 7 0 14 q-14 7 0 14 q-14 7 0 14 q-14 7 0 14 q-14 7 0 14"
        stroke-width="2"
      />
      <path
        d="M112 74 q14 7 0 14 q14 7 0 14 q14 7 0 14 q14 7 0 14 q14 7 0 14 q14 7 0 14 q14 7 0 14 q14 7 0 14"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2.2"
      />
      <text x="22" y="134" font-size="11" class="muted">Pri</text>
      <text x="100" y="212" text-anchor="middle" font-size="11" class="muted">Sec</text>
      <text x="100" y="228" text-anchor="middle" font-weight="600" fill="var(--kind-blue-chip-fg)">
        {{ orDash(figure.secondary) }}
      </text>

      <!-- Half wave: one diode in the top lead, the bottom lead the return. -->
      <g v-if="figure.rectifier === 0">
        <path d="M112 74 H170 M190 74 H330 M112 186 H140 V206 H330" stroke-width="2" />
        <path d="M170 64 L190 74 L170 84 Z" fill="var(--kind-amber-chip-fg)" stroke="var(--kind-amber-chip-fg)" />
        <path d="M190 64 V84" stroke="var(--kind-amber-chip-fg)" stroke-width="2.4" />
      </g>
      <!-- Full wave: a diode in each lead, the centre tap the return. -->
      <g v-else-if="figure.rectifier === 1">
        <path
          d="M112 74 H170 M190 74 H330 M112 186 H170 M190 186 H240 V74 M112 130 H140 V206 H330"
          stroke-width="2"
        />
        <path
          d="M170 64 L190 74 L170 84 Z M170 176 L190 186 L170 196 Z"
          fill="var(--kind-amber-chip-fg)"
          stroke="var(--kind-amber-chip-fg)"
        />
        <path d="M190 64 V84 M190 176 V196" stroke="var(--kind-amber-chip-fg)" stroke-width="2.4" />
        <circle cx="240" cy="74" r="3.5" class="node" />
        <circle cx="112" cy="130" r="3.5" class="node" />
      </g>
      <!-- Bridge: four diodes, the AC in at top and bottom, + out on the right and − on the left. -->
      <g v-else>
        <path
          d="M200 84 L246 130 L200 176 L154 130 Z M112 74 H200 V84 M112 186 H200 V176 M246 130 H270 V74 H330 M154 130 H140 V206 H330"
          stroke-width="2"
        />
        <path
          d="M213.1 107 L227.9 111.9 L223 97.1 Z M223 162.9 L227.9 148.1 L213.1 153 Z M177 116.9 L181.9 102.1 L167.1 107 Z M167.1 153 L181.9 157.9 L177 143.1 Z"
          fill="var(--kind-amber-chip-fg)"
          stroke="var(--kind-amber-chip-fg)"
        />
        <path
          d="M223 116.9 L232.9 107 M232.9 153 L223 143.1 M186.9 107 L177 97.1 M177 162.9 L186.9 153"
          stroke="var(--kind-amber-chip-fg)"
          stroke-width="2.4"
        />
        <circle cx="200" cy="84" r="3.5" class="node" />
        <circle cx="246" cy="130" r="3.5" class="node" />
        <circle cx="200" cy="176" r="3.5" class="node" />
        <circle cx="154" cy="130" r="3.5" class="node" />
      </g>

      <text v-if="figure.missing" x="470" y="140" text-anchor="middle" class="muted">
        No figures for this pairing
      </text>
      <g v-else>
        <!-- The filter. -->
        <g v-if="figure.filter === 0">
          <path d="M330 74 H600 M330 206 H600" stroke-width="2" />
        </g>
        <g v-else-if="figure.filter === 1">
          <path d="M330 74 H600 M330 206 H600 M420 74 V132 M420 148 V206" stroke-width="2" />
          <path d="M400 132 H440 M400 148 H440" stroke="var(--kind-teal-chip-fg)" stroke-width="3" />
          <circle cx="420" cy="74" r="3.5" class="node" />
          <circle cx="420" cy="206" r="3.5" class="node" />
          <text x="448" y="145" font-size="14" font-weight="600" fill="var(--kind-teal-chip-fg)">C</text>
        </g>
        <g v-else>
          <path d="M330 74 H380 M436 74 H600 M330 206 H600 M480 74 V132 M480 148 V206" stroke-width="2" />
          <path d="M380 74 q7 -16 14 0 q7 -16 14 0 q7 -16 14 0 q7 -16 14 0" stroke-width="2.2" />
          <path d="M380 50 H436 M380 54 H436" stroke-width="1.6" />
          <path d="M460 132 H500 M460 148 H500" stroke="var(--kind-teal-chip-fg)" stroke-width="3" />
          <circle cx="480" cy="74" r="3.5" class="node" />
          <circle cx="480" cy="206" r="3.5" class="node" />
          <text x="408" y="42" text-anchor="middle" font-size="14" font-weight="600">L</text>
          <text x="508" y="145" font-size="14" font-weight="600" fill="var(--kind-teal-chip-fg)">C</text>
        </g>

        <!-- The load. -->
        <path d="M600 74 V110 M600 170 V206 M600 74 H640 M600 206 H640" stroke-width="2" />
        <rect
          x="588"
          y="110"
          width="24"
          height="60"
          rx="3"
          fill="var(--kind-violet-chip-bg)"
          stroke="var(--kind-violet-chip-fg)"
          stroke-width="2.2"
        />
        <circle cx="600" cy="74" r="3.5" class="node" />
        <circle cx="600" cy="206" r="3.5" class="node" />
        <circle cx="640" cy="74" r="5" class="node" />
        <circle cx="640" cy="206" r="5" class="node" />
        <text x="652" y="80" font-size="16" font-weight="600" fill="var(--kind-violet-chip-fg)">+</text>
        <text x="652" y="212" font-size="16" font-weight="600" fill="var(--kind-violet-chip-fg)">−</text>
        <text x="744" y="124" text-anchor="end" font-size="11" class="muted">DC out</text>
        <text x="744" y="142" text-anchor="end" font-weight="600" fill="var(--kind-violet-chip-fg)">
          {{ orDash(figure.dc) }}
        </text>
        <text x="744" y="160" text-anchor="end" font-weight="600" fill="var(--kind-pink-chip-fg)">
          {{ orDash(figure.current) }}
        </text>
      </g>
    </svg>
  </figure>
</template>
