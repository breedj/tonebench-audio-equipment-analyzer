<script setup lang="ts">
/**
 * R, L and C in series, and the impedance they come to drawn as a phasor.
 *
 * <p>Two halves saying one thing. On the left the three components; on the right the plane they
 * add up in, where resistance runs along the real axis and reactance up and down the imaginary
 * one. What the plane is for is the part a pair of numbers cannot say: that the two reactances
 * <em>subtract</em>, so the impedance of a series LC is the difference and not the sum, and that
 * the phase is simply which way the phasor points.</p>
 *
 * <p>The plane scales itself to the impedance, so the phasor fills it at one ohm and at a megohm
 * alike; the ohms it is drawn at are printed, because a plane with no scale is a picture of a
 * direction only.</p>
 */
import { computed } from 'vue'
import {
  orDash,
  PHASOR_BOTTOM_Y,
  PHASOR_MAX_X,
  PHASOR_ORIGIN_X,
  PHASOR_ORIGIN_Y,
  PHASOR_TOP_Y,
  reactanceFigure,
} from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => reactanceFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 220"
      role="img"
      aria-label="A resistor, an inductor and a capacitor in series, with the impedance they come to drawn as a phasor on a plane of resistance against reactance."
    >
      <!-- The chain: wire, resistor, coil, capacitor, wire. -->
      <path d="M30 110 H70 M126 110 H170 M226 110 H270 M288 110 H330" stroke-width="2" />
      <rect
        x="70"
        y="98"
        width="56"
        height="24"
        rx="3"
        fill="var(--kind-green-chip-bg)"
        stroke="var(--kind-green-chip-fg)"
        stroke-width="2.2"
      />
      <path
        d="M170 110 q7 -16 14 0 q7 -16 14 0 q7 -16 14 0 q7 -16 14 0"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2.2"
      />
      <path d="M276 90 V130 M288 90 V130" stroke="var(--kind-blue-chip-fg)" stroke-width="3" />
      <circle cx="30" cy="110" r="5" class="node" />
      <circle cx="330" cy="110" r="5" class="node" />

      <text x="98" y="86" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-green-chip-fg)">
        R
      </text>
      <text x="98" y="146" text-anchor="middle" fill="var(--kind-green-chip-fg)">
        {{ orDash(figure.resistance) }}
      </text>
      <text x="198" y="86" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-orange-chip-fg)">
        L
      </text>
      <text x="198" y="146" text-anchor="middle" fill="var(--kind-orange-chip-fg)">
        {{ orDash(figure.inductance) }}
      </text>
      <text x="282" y="80" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">
        C
      </text>
      <text x="282" y="152" text-anchor="middle" fill="var(--kind-blue-chip-fg)">
        {{ orDash(figure.capacitance) }}
      </text>
      <text x="180" y="196" text-anchor="middle" class="muted">at {{ figure.frequency }}</text>

      <!-- The plane. -->
      <path d="M420 20 V210" class="faint" />
      <path
        :d="`M${PHASOR_ORIGIN_X} ${PHASOR_ORIGIN_Y} H${PHASOR_MAX_X} M${PHASOR_ORIGIN_X} ${PHASOR_TOP_Y} V${PHASOR_BOTTOM_Y}`"
        class="faint"
        stroke-width="1.4"
      />
      <text :x="PHASOR_MAX_X - 4" :y="PHASOR_ORIGIN_Y - 8" text-anchor="end" font-size="11" class="muted">
        R
      </text>
      <text :x="PHASOR_ORIGIN_X + 8" :y="PHASOR_TOP_Y + 10" font-size="11" class="muted">+jX</text>
      <text :x="PHASOR_ORIGIN_X + 8" :y="PHASOR_BOTTOM_Y - 4" font-size="11" class="muted">
        −jX
      </text>

      <!-- The impedance itself, from the origin to wherever it lands. -->
      <path
        :d="`M${PHASOR_ORIGIN_X} ${PHASOR_ORIGIN_Y} L${figure.tipX} ${figure.tipY}`"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="3"
        stroke-linecap="round"
      />
      <circle
        :cx="figure.tipX"
        :cy="figure.tipY"
        r="5"
        fill="var(--kind-violet-chip-fg)"
        stroke="none"
      />

      <text x="470" y="166" font-weight="600" fill="var(--kind-blue-chip-fg)">
        Xc {{ orDash(figure.xc) }}
      </text>
      <text x="470" y="184" font-weight="600" fill="var(--kind-orange-chip-fg)">
        XL {{ orDash(figure.xl) }}
      </text>
      <text x="744" y="166" text-anchor="end" font-weight="600" fill="var(--kind-violet-chip-fg)">
        |Z| {{ orDash(figure.magnitude) }}
      </text>
      <text x="744" y="184" text-anchor="end" font-weight="600" fill="var(--kind-violet-chip-fg)">
        {{ orDash(figure.phase) }}
      </text>
      <text x="744" y="202" text-anchor="end" font-size="11" class="muted">
        plane drawn to {{ figure.scale }}
      </text>
    </svg>
  </figure>
</template>
