<script setup lang="ts">
/**
 * Four drivers as two series pairs in parallel — the arrangement that brings four 8 Ω drivers back
 * to 8 Ω, and the reason the calculator takes two numbers rather than offering a list of wirings.
 *
 * <p>Drawn at two by two because every other arrangement is this picture with a different count in
 * one direction: along a string the impedances add, and across the strings they divide. A reader who
 * sees that reads their own wiring off it.</p>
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
      aria-label="Four drivers wired as two series pairs, the two pairs in parallel across the amplifier terminals."
    >
      <!-- The amplifier's two terminals and the busses they feed. -->
      <circle class="node" cx="70" cy="90" r="4" />
      <text x="70" y="78" text-anchor="middle">Amp</text>
      <path d="M70 90h50M120 60v60" />
      <circle class="node" cx="470" cy="90" r="4" />
      <path d="M420 90h50M420 60v60" />

      <!-- Top string: two in series. -->
      <path d="M120 60h40" />
      <rect x="160" y="48" width="44" height="24" />
      <text x="182" y="65" text-anchor="middle">Z</text>
      <path d="M204 60h46" />
      <rect x="250" y="48" width="44" height="24" />
      <text x="272" y="65" text-anchor="middle">Z</text>
      <path d="M294 60h126" />

      <!-- Bottom string: the same again, in parallel with it. -->
      <path d="M120 120h40" />
      <rect x="160" y="108" width="44" height="24" />
      <text x="182" y="125" text-anchor="middle">Z</text>
      <path d="M204 120h46" />
      <rect x="250" y="108" width="44" height="24" />
      <text x="272" y="125" text-anchor="middle">Z</text>
      <path d="M294 120h126" />

      <text class="muted" x="227" y="36" text-anchor="middle">in series: impedances add</text>
      <text class="muted" x="227" y="156" text-anchor="middle">strings in parallel: they divide</text>
    </svg>
    <figcaption>
      Two 8 Ω drivers in series are 16 Ω; two such strings in parallel are 8 Ω again. The power is
      shared equally between identical drivers.
    </figcaption>
  </figure>
</template>
