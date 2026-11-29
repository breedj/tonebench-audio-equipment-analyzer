<script setup lang="ts">
/**
 * The output transformer, with the valves on the primary and the speaker on the secondary.
 *
 * <p>What the figure is for is <em>where the two impedances are</em>: the valves never see the
 * speaker, they see whatever the transformer reflects back at them, and that is the speaker's
 * impedance multiplied by the square of the turns ratio. Drawn as a transformer rather than written
 * as a formula because the two sides being different things is the half people lose.</p>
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
      aria-label="An output transformer with the valves connected to its primary and the loudspeaker to its secondary, the primary impedance being the secondary's multiplied by the square of the turns ratio."
    >
      <!-- The core. -->
      <path d="M220 45v100M230 45v100" />

      <!-- Primary winding, on the valve side. -->
      <path d="M200 55Q218 67 200 79Q218 91 200 103Q218 115 200 127" />
      <path d="M200 55v-20h-80M200 127v18h-80" />
      <circle class="node" cx="120" cy="35" r="4" />
      <circle class="node" cx="120" cy="145" r="4" />
      <text x="112" y="94" text-anchor="end">valves</text>
      <text x="160" y="28" text-anchor="middle">Za</text>

      <!-- Secondary winding, on the speaker side. -->
      <path d="M250 65Q232 75 250 85Q232 95 250 105Q232 115 250 125" />
      <path d="M250 65v-20h173v27M250 125v15h173v-27" />
      <rect x="400" y="72" width="46" height="46" />
      <text x="458" y="98" text-anchor="start">Zs</text>

      <text class="muted" x="225" y="166" text-anchor="middle">n : 1</text>
    </svg>
    <figcaption>
      Za = n² × Zs. Halving the speaker impedance halves the load the valves see, which is why a
      transformer tap matters more than it looks like it should.
    </figcaption>
  </figure>
</template>
