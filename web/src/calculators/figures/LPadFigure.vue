<script setup lang="ts">
/**
 * An L-pad: one resistor in series with the driver and one across it.
 *
 * <p>The shape is the point. A plain series resistor attenuates and <em>raises</em> what the
 * amplifier sees; the shunt resistor is what brings the pair back to the driver's own impedance, so
 * the crossover above it still works into the load it was designed for. Both resistors have to
 * change together when the attenuation does, which the picture makes obvious and a formula does
 * not.</p>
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
      aria-label="An L-pad: a series resistor in the signal path, a shunt resistor to ground after it, and the driver across that same point."
    >
      <!-- In, through the series resistor, to the node. -->
      <circle class="node" cx="100" cy="60" r="4" />
      <text x="92" y="64" text-anchor="end">In</text>
      <path d="M100 60h65" />
      <rect x="165" y="48" width="50" height="24" />
      <text x="190" y="40" text-anchor="middle">series R</text>
      <path d="M215 60h85" />

      <!-- The node, with the shunt resistor and the driver both hanging off it. -->
      <circle class="node" cx="300" cy="60" r="4" />
      <path d="M300 60v25" />
      <rect x="288" y="85" width="24" height="46" />
      <text x="280" y="112" text-anchor="end">shunt R</text>
      <path d="M300 131v19" />

      <path d="M300 60h100" />
      <path d="M400 60v25" />
      <rect x="388" y="85" width="24" height="46" />
      <text x="424" y="112" text-anchor="start">driver</text>
      <path d="M400 131v19" />

      <!-- One ground rail under both. -->
      <path d="M270 150h160" />
      <path d="M338 155h24M342 160h16M346 165h8" />
    </svg>
    <figcaption>
      The shunt resistor is what keeps the pair looking like the driver′s own impedance. Both carry
      real power, and the series one carries most of it.
    </figcaption>
  </figure>
</template>
