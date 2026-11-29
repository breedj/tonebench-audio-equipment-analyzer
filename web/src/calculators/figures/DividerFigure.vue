<script setup lang="ts">
/**
 * Two resistors and the thing hanging off the middle of them.
 *
 * <p>The load is drawn because it is the whole point of the calculator: the unloaded ratio is one
 * line of arithmetic, and what catches people is that whatever the divider feeds sits in
 * <em>parallel</em> with the lower resistor. Drawn beside R2 rather than mentioned in the caption,
 * because that parallel is a picture and not a sentence — dashed while there is no load, so the
 * open-output case is the same drawing with the branch not yet connected.</p>
 */
import { computed } from 'vue'
import { dividerFigure } from './electricalFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => dividerFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 280"
      role="img"
      aria-label="A voltage divider: a series resistor from the input down to a node, a shunt resistor from that node to ground, and the load sitting in parallel with the shunt resistor."
    >
      <!-- In along the top, down through the two resistors to ground, and out to the right. -->
      <path
        d="M150 40 H330 V62 M330 128 V176 M330 236 V250 M330 150 H560 V176 M560 236 V250 M290 250 H610"
        stroke-width="2"
      />
      <path d="M440 258 H480 M447 264 H473 M454 270 H466" stroke-width="2" />

      <rect
        x="318"
        y="62"
        width="24"
        height="66"
        rx="3"
        fill="var(--kind-violet-chip-bg)"
        stroke="var(--kind-violet-chip-fg)"
        stroke-width="2.2"
      />
      <rect
        x="318"
        y="176"
        width="24"
        height="60"
        rx="3"
        fill="var(--kind-green-chip-bg)"
        stroke="var(--kind-green-chip-fg)"
        stroke-width="2.2"
      />
      <!-- The load: solid once there is one, dashed and empty while the output is open. -->
      <rect
        x="548"
        y="176"
        width="24"
        height="60"
        rx="3"
        :fill="figure.loaded ? 'var(--kind-orange-chip-bg)' : 'var(--surface-plot)'"
        stroke="var(--kind-orange-chip-fg)"
        stroke-width="2"
        :stroke-dasharray="figure.loaded ? undefined : '5 4'"
      />

      <circle cx="150" cy="40" r="6" fill="var(--kind-blue-chip-fg)" stroke="none" />
      <circle cx="330" cy="150" r="4.5" class="node" />
      <circle cx="560" cy="150" r="6" fill="var(--kind-teal-chip-fg)" stroke="none" />

      <text x="108" y="45" font-size="14" font-weight="600" fill="var(--kind-blue-chip-fg)">Vin</text>
      <text x="150" y="24" text-anchor="middle" fill="var(--kind-blue-chip-fg)">
        {{ figure.input }}
      </text>

      <text x="270" y="92" font-size="14" font-weight="600" fill="var(--kind-violet-chip-fg)">
        R1
      </text>
      <text x="270" y="110" fill="var(--kind-violet-chip-fg)">{{ figure.series }}</text>
      <text x="270" y="204" font-size="14" font-weight="600" fill="var(--kind-green-chip-fg)">
        R2
      </text>
      <text x="270" y="222" fill="var(--kind-green-chip-fg)">{{ figure.shunt }}</text>

      <text x="560" y="132" text-anchor="middle" font-size="14" font-weight="600" fill="var(--kind-teal-chip-fg)">
        Vout
      </text>
      <rect
        v-if="figure.output"
        x="590"
        y="126"
        width="130"
        height="26"
        rx="13"
        fill="var(--kind-teal-chip-bg)"
        stroke="none"
      />
      <text
        v-if="figure.output"
        x="655"
        y="144"
        text-anchor="middle"
        font-weight="600"
        fill="var(--kind-teal-chip-fg)"
      >
        {{ figure.output }}
      </text>

      <text x="584" y="202" font-size="14" font-weight="600" fill="var(--kind-orange-chip-fg)">
        Load
      </text>
      <text x="584" y="220" fill="var(--kind-orange-chip-fg)">{{ figure.load }}</text>
      <text v-if="figure.loadingLoss" x="584" y="238" fill="var(--kind-orange-chip-fg)">
        costs {{ figure.loadingLoss }}
      </text>

      <!-- What the output looks like from downstream, which is the other half of loading. -->
      <path d="M380 150 V236" class="faint dashed" />
      <text x="388" y="196" font-weight="600" fill="var(--kind-cyan-chip-fg)">
        Zout {{ figure.outputImpedance }}
      </text>
      <text x="388" y="212" font-size="11" class="muted">R1 in parallel with R2</text>
    </svg>
  </figure>
</template>
