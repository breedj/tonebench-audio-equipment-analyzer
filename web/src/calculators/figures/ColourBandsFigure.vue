<script setup lang="ts">
/**
 * A four-band resistor, with each band labelled by what it means.
 *
 * <p>Outlined rather than filled, and labelled beneath: this figure draws no colours — the
 * calculator's own dropdowns name them — so what it can usefully say is <em>which band is which</em>.
 * That is the half a reader actually gets wrong, because the tolerance band is read from the other
 * end and gold means a multiplier in one position and five per cent in the other.</p>
 *
 * <p>The gap before the fourth band is how a real resistor is printed, and is what tells you which
 * end to start from.</p>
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
      aria-label="A resistor with four bands: two digit bands, a multiplier band, and a tolerance band set apart by a gap at the far end."
    >
      <!-- Leads and body. -->
      <path d="M50 95h100M370 95h100" />
      <rect x="150" y="68" width="220" height="54" rx="10" />

      <!-- The four bands. The gap before the last is how a real one is printed. -->
      <rect x="176" y="68" width="18" height="54" />
      <rect x="214" y="68" width="18" height="54" />
      <rect x="252" y="68" width="18" height="54" />
      <rect x="326" y="68" width="18" height="54" />

      <!-- What each one says. -->
      <path class="tap" d="M185 122v16M223 122v16M261 122v22M335 122v16" />
      <text class="muted" x="185" y="152" text-anchor="middle">1st</text>
      <text class="muted" x="223" y="152" text-anchor="middle">2nd</text>
      <text class="muted" x="261" y="158" text-anchor="middle">× 10ⁿ</text>
      <text class="muted" x="335" y="152" text-anchor="middle">± %</text>

      <text class="muted" x="50" y="80" text-anchor="start">read from this end</text>
    </svg>
    <figcaption>
      Two digits and a power of ten, then the tolerance set apart at the far end. Black 0, brown 1,
      red 2, orange 3, yellow 4, green 5, blue 6, violet 7, grey 8, white 9.
    </figcaption>
  </figure>
</template>
