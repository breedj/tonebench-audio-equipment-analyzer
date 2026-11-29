<script setup lang="ts">
/**
 * Two resistors and the thing hanging off the middle of them.
 *
 * <p>The load is drawn because it is the whole point of the calculator: the unloaded ratio is one
 * line of arithmetic, and what catches people is that whatever the divider feeds sits in
 * <em>parallel</em> with the lower resistor. Drawn beside R2 rather than mentioned in the caption,
 * because that parallel is a picture and not a sentence.</p>
 */
import { LEGACY_VIEWBOX } from './figureBox'
import type { FigureProps } from './figureBox'

// Handed every calculator's values like any figure, and reading none of them: this one has
// not taken its design yet, and is still the illustration it was.
defineProps<FigureProps>()
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      :viewBox="LEGACY_VIEWBOX"
      role="img"
      aria-label="A voltage divider: a series resistor from the input down to a node, a shunt resistor from that node to ground, and the load sitting in parallel with the shunt resistor."
    >
      <!-- In, down through the series resistor to the node. -->
      <circle class="node" cx="120" cy="28" r="4" />
      <text x="112" y="22" text-anchor="end">Vin</text>
      <path d="M120 28h120v17" />
      <rect x="225" y="45" width="30" height="38" />
      <text x="218" y="68" text-anchor="end">R1</text>
      <path d="M240 83v17" />

      <!-- The node, and the tap out to the load. -->
      <circle class="node" cx="240" cy="100" r="4" />
      <path d="M240 100h140" />
      <circle class="node" cx="380" cy="100" r="4" />
      <text x="380" y="90" text-anchor="middle">Vout</text>

      <!-- The shunt resistor to ground. -->
      <path d="M240 100v12" />
      <rect x="225" y="112" width="30" height="38" />
      <text x="218" y="135" text-anchor="end">R2</text>
      <path d="M240 150v12" />

      <!-- The load, in parallel with it. -->
      <path d="M380 100v12" />
      <rect x="365" y="112" width="30" height="38" />
      <text x="402" y="135" text-anchor="start">Load</text>
      <path d="M380 150v12" />

      <!-- One ground rail under both. -->
      <path d="M200 162h220" />
      <path d="M298 167h24M303 172h14M308 177h4" />
    </svg>
    <figcaption>
      The load is in parallel with R2, so it pulls the output down: a high-impedance divider feeding
      a low-impedance input loses several decibels of what it was designed for.
    </figcaption>
  </figure>
</template>
