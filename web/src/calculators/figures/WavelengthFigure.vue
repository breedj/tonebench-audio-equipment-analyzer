<script setup lang="ts">
/**
 * One wave with its wavelength, its half and its quarter marked under it.
 *
 * <p>The three spans are the figure: a quarter wavelength is where a reflecting surface cancels
 * and a half is where it reinforces, which is most of what a wavelength is used for on a bench and
 * is far easier to hold on to as three nested bars than as three numbers.</p>
 *
 * <p>The wave is drawn at a fixed period, whatever the wavelength is in metres: it is a picture of
 * one cycle rather than a scale drawing, and a wave drawn to scale would be a hairline at 20 kHz
 * and off the box at 20 Hz.</p>
 */
import { computed } from 'vue'
import { WAVE_LEFT_X, WAVE_MID_Y, WAVE_RIGHT_X, wavelengthFigure } from './acousticsFigures'
import type { FigureProps } from './figureBox'

const props = defineProps<FigureProps>()
const figure = computed(() => wavelengthFigure(props))
</script>

<template>
  <figure class="manual-figure manual-figure-card">
    <svg
      viewBox="0 0 750 190"
      role="img"
      aria-label="One cycle of a wave with its wavelength marked above it, and the half and quarter wavelength marked as nested spans below."
    >
      <!-- A loudspeaker, to say which end the sound comes from. -->
      <path
        d="M40 92 V68 L58 54 V130 L40 116 V92z M24 82 H40 V102 H24z"
        fill="var(--kind-teal-chip-bg)"
        stroke="var(--kind-teal-chip-fg)"
        stroke-width="2"
        stroke-linejoin="round"
      />

      <path
        :d="`M${WAVE_LEFT_X - 10} ${WAVE_MID_Y} H${WAVE_RIGHT_X + 10}`"
        class="faint dashed"
        stroke-width="1.2"
      />
      <path :d="figure.path" stroke="var(--kind-teal-chip-fg)" stroke-width="2.4" />

      <!-- The three spans, each in its own answer's tone. -->
      <path
        :d="`M${WAVE_LEFT_X} 26 V36 M${WAVE_LEFT_X} 31 H${figure.fullX} M${figure.fullX} 26 V36`"
        stroke="var(--kind-teal-chip-fg)"
        stroke-width="2"
        stroke-linecap="round"
      />
      <text
        :x="(WAVE_LEFT_X + figure.fullX) / 2"
        y="20"
        text-anchor="middle"
        font-size="13"
        font-weight="600"
        fill="var(--kind-teal-chip-fg)"
      >
        λ {{ figure.wavelength }}
      </text>

      <path
        :d="`M${WAVE_LEFT_X} 148 V158 M${WAVE_LEFT_X} 153 H${figure.halfX} M${figure.halfX} 148 V158`"
        stroke="var(--kind-pink-chip-fg)"
        stroke-width="2"
        stroke-linecap="round"
      />
      <text
        :x="figure.halfX + 10"
        y="157"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-pink-chip-fg)"
      >
        λ/2 {{ figure.half }}
      </text>

      <path
        :d="`M${WAVE_LEFT_X} 168 V178 M${WAVE_LEFT_X} 173 H${figure.quarterX} M${figure.quarterX} 168 V178`"
        stroke="var(--kind-amber-chip-fg)"
        stroke-width="2"
        stroke-linecap="round"
      />
      <text
        :x="figure.quarterX + 10"
        y="178"
        font-size="12.5"
        font-weight="600"
        fill="var(--kind-amber-chip-fg)"
      >
        λ/4 {{ figure.quarter }}
      </text>

      <text x="744" y="20" text-anchor="end" class="muted">
        {{ figure.frequency }} · one period {{ figure.period }}
      </text>
    </svg>
  </figure>
</template>
