<script setup lang="ts">
/**
 * A four-band resistor with the bands drawn in their own colours.
 *
 * <p>The one figure here that is a picture of a physical object rather than of a quantity, which
 * is why it is the one that names literal colours and the one that does not follow the theme: a
 * brown band is brown in any light. The colours are bound from `BAND_INK` rather than written
 * into this template, so the audit that forbids a hex in a figure needs no exemption for it —
 * see that table's own note.</p>
 *
 * <p>What it adds to four dropdowns of colour names is the reading order: the tolerance band sits
 * apart at the far end, and which end you read from is the thing that is actually hard about a
 * resistor.</p>
 */
import { computed } from 'vue'
import {
  BODY_EDGE,
  BODY_FILL,
  BODY_LEFT_X,
  BODY_RIGHT_X,
  resistorColourFigure,
} from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => resistorColourFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 194"
      role="img"
      aria-label="A four-band resistor with its bands drawn in their own colours, each labelled with what it means, and the value they come to."
    >
      <path :d="`M60 100 H${BODY_LEFT_X} M${BODY_RIGHT_X} 100 H690`" class="faint" stroke-width="3" />
      <rect
        :x="BODY_LEFT_X"
        y="62"
        :width="BODY_RIGHT_X - BODY_LEFT_X"
        height="76"
        rx="30"
        :fill="BODY_FILL"
        :stroke="BODY_EDGE"
        stroke-width="2"
      />

      <template v-for="band in figure.bands" :key="band.role">
        <rect :x="band.x" y="62" width="22" height="76" :fill="band.colour" stroke="none" />
        <!-- The reading is in the page's own ink and not the band's, which is the one place this
             figure departs from the design: a black band's digit is black, and the designs are a
             light-only page. It sits directly under its own band, so nothing is lost. -->
        <text :x="band.x + 11" y="164" text-anchor="middle" font-size="14" font-weight="700">
          {{ band.reading }}
        </text>
        <text :x="band.x + 11" y="182" text-anchor="middle" font-size="11" class="muted">
          {{ band.role }}
        </text>
      </template>

      <text x="60" y="84" class="muted">read from this end</text>
      <rect x="560" y="18" width="150" height="30" rx="15" fill="currentColor" stroke="none" />
      <text
        x="635"
        y="38"
        text-anchor="middle"
        font-size="13"
        font-weight="600"
        fill="var(--surface-plot)"
      >
        {{ figure.value }}
      </text>
    </svg>
  </figure>
</template>
