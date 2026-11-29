<script setup lang="ts">
/**
 * A meter scale in dBFS beside the same scale in dBV, with the alignment level across both.
 *
 * <p>Two scales on one meter is the figure: an alignment level is exactly the statement that this
 * mark on the digital scale is that voltage on the analogue one, and everything above it is
 * headroom. A pair of numbers says the same thing and leaves the reader to line them up.</p>
 */
import { computed } from 'vue'
import { METER_BOTTOM_Y, METER_TOP_Y, METER_X, alignmentFigure } from './workshopFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => alignmentFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 210"
      role="img"
      aria-label="A meter scale in decibels full scale beside the same scale in dBV, with the alignment level marked across both and the headroom above it."
    >
      <rect
        :x="METER_X"
        :y="METER_TOP_Y"
        width="12"
        :height="METER_BOTTOM_Y - METER_TOP_Y"
        rx="3"
        class="faint"
        fill="var(--kind-slate-chip-bg)"
        stroke="none"
      />
      <rect
        :x="METER_X"
        :y="figure.belowY"
        width="12"
        :height="figure.belowHeight"
        fill="var(--kind-green-chip-fg)"
        stroke="none"
      />
      <rect
        :x="METER_X"
        :y="figure.headroomTopY"
        width="12"
        :height="figure.headroomHeight"
        fill="var(--kind-amber-chip-bg)"
        stroke="none"
      />

      <template v-for="rung in figure.rungs" :key="rung.dbfs">
        <path :d="`M${METER_X - 4} ${rung.y} H${METER_X + 16}`" class="faint" />
        <text :x="METER_X - 14" :y="rung.y + 4" text-anchor="end" font-size="11" class="muted">
          {{ rung.dbfs }}
        </text>
        <text :x="METER_X + 26" :y="rung.y + 4" font-size="11" class="muted">{{ rung.dbv }}</text>
      </template>
      <text :x="METER_X - 14" y="22" text-anchor="end" font-size="11" font-weight="600" class="muted">
        dBFS
      </text>
      <text :x="METER_X + 26" y="22" font-size="11" font-weight="600" class="muted">dBV</text>

      <path
        :d="`M${METER_X - 34} ${figure.alignmentY} H${METER_X + 86}`"
        stroke="var(--kind-blue-chip-fg)"
        stroke-width="2.4"
      />
      <rect
        x="250"
        :y="figure.alignmentY - 14"
        width="210"
        height="28"
        rx="14"
        fill="var(--kind-blue-chip-bg)"
        stroke="none"
      />
      <text
        x="355"
        :y="figure.alignmentY + 5"
        text-anchor="middle"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-blue-chip-fg)"
      >
        {{ figure.alignment }}
      </text>
      <text x="470" :y="figure.alignmentY + 45" fill="var(--kind-blue-chip-fg)">
        {{ figure.alsoWritten }}
      </text>

      <path
        :d="`M${METER_X - 34} ${METER_TOP_Y} H${METER_X + 86}`"
        stroke="var(--kind-red-chip-fg)"
        stroke-width="2.4"
      />
      <text x="250" :y="METER_TOP_Y + 4" font-size="12.5" font-weight="600" fill="var(--kind-red-chip-fg)">
        {{ figure.clipping }}
      </text>

      <path
        :d="`M226 ${METER_TOP_Y + 3} V${figure.alignmentY - 3}`"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="1.8"
      />
      <text
        x="260"
        :y="(METER_TOP_Y + figure.alignmentY) / 2 + 4"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-amber-chip-fg)"
      >
        {{ figure.headroom }}
      </text>
    </svg>
  </figure>
</template>
