<script setup lang="ts">
/**
 * One resistance across one source: the circuit every one of Ohm's law's six pairs is about.
 *
 * <p>A circuit rather than the "magic triangle" mnemonic, deliberately. The triangle says which
 * letter to divide by which, which the four boxes beside it already do; a circuit says what the four
 * quantities <em>are</em> — that V is across the resistance and I is through it, which is the thing
 * a reader gets wrong when they put a speaker's impedance and an amplifier's rail voltage into the
 * same calculation.</p>
 *
 * <p>No colours anywhere and no `dark:` class: the figure inherits `stroke: currentColor` from
 * `.manual-figure` in style.css, so it follows the theme. Grey is `class="muted"`, which sets
 * `fill` and so reaches text only.</p>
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
      aria-label="A source on the left driving a single resistance on the right: the voltage is measured across the resistance, the current runs through the loop, and the power is dissipated in the resistance."
    >
      <!-- The loop. -->
      <path d="M80 45h300v100H80" />
      <path d="M80 45v28M80 117v28" />

      <!-- The source: a battery across the left side. -->
      <circle cx="80" cy="95" r="22" />
      <path d="M68 88h24M74 102h12" />

      <!-- The resistance, on the right side of the loop. -->
      <rect x="365" y="70" width="30" height="50" />
      <text x="412" y="99" text-anchor="start">R</text>

      <!-- Current through the loop, marked on the top wire. -->
      <path d="M232 39l13 6-13 6" />
      <text x="238" y="30" text-anchor="middle">I</text>

      <!-- Voltage across the resistance. -->
      <path d="M330 70v50M325 76l5-6 5 6M325 114l5 6 5-6" />
      <text x="312" y="99" text-anchor="end">V</text>

      <text class="muted" x="80" y="172" text-anchor="middle">source</text>
      <text class="muted" x="380" y="172" text-anchor="middle">load</text>
    </svg>
    <figcaption>P = V·I = I²R = V²/R. Any two of the four give the other two.</figcaption>
  </figure>
</template>
