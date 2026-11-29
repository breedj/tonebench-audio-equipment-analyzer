<script setup lang="ts">
/**
 * One source spreading into a cone: the same energy over four times the area at twice the distance.
 *
 * <p>The cone is the whole of why the law is what it is, and it is the half a pair of numbers cannot
 * say. Drawn as two straight edges with an arc capping each measuring distance, because what falls
 * is the energy <em>per unit area</em> of those caps.</p>
 *
 * <p>Both distances are dimensioned from the source rather than from each other, which is the
 * mistake the figure exists to prevent: the law is about absolute distance from the source, so a
 * reader measuring the second distance from the first gets the wrong answer.</p>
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
      aria-label="A point source at the left radiating into a widening cone, with an arc at each of two measuring distances. Both distances are dimensioned from the source itself."
    >
      <!-- The source, and the axis out from it. -->
      <circle class="node" cx="60" cy="80" r="5" />
      <path class="dashed" d="M60 80h420" />

      <!-- The cone it spreads into, drawn a step lighter than the arcs it caps. -->
      <path class="tap" d="M60 80L480 14M60 80L480 146" />

      <!-- The two measuring distances, capped by an arc each. -->
      <path d="M190 60Q200 80 190 100" />
      <text x="198" y="52" text-anchor="start">L₁</text>
      <path d="M400 27Q414 80 400 133" />
      <text x="408" y="20" text-anchor="start">L₂</text>

      <!-- Dimensioned from the source, both of them. -->
      <path d="M60 165h130M60 159v12M190 159v12" />
      <text class="muted" x="125" y="157" text-anchor="middle">d₁</text>
      <path d="M60 183h340M60 177v12M400 177v12" />
      <text class="muted" x="230" y="175" text-anchor="middle">d₂</text>
    </svg>
    <figcaption>
      L₂ = L₁ − 20·log₁₀(d₂ / d₁): 6.02 dB for every doubling of distance from the source.
    </figcaption>
  </figure>
</template>
