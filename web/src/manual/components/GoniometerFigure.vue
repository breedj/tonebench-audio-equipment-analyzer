<script setup lang="ts">
/**
 * What the goniometer draws for two tones of one frequency, computed: the same directions, levels
 * and outline as the Goniometer tab (goniometer/picture.ts), from the tones' levels and phase.
 */
import { computed } from 'vue'
import { outlinePath } from '../../goniometer/picture'

const props = defineProps<{
  /** Peak of each input, as a fraction of the outer ring. */
  left: number
  right: number
  /** How far the right input is behind the left, degrees. */
  phaseDeg?: number
  label: string
  caption: string
}>()

const DIRECTIONS = 120
const STEPS = 14400

const path = computed(() => {
  const highest = new Array<number>(DIRECTIONS).fill(0)
  const phase = ((props.phaseDeg ?? 0) * Math.PI) / 180
  for (let i = 0; i < STEPS; i++) {
    const t = (2 * Math.PI * i) / STEPS
    const l = props.left * Math.cos(t)
    const r = props.right * Math.cos(t - phase)
    const turn = Math.atan2(r - l, l + r) / Math.PI
    const direction = ((Math.round(turn * DIRECTIONS) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS
    highest[direction] = Math.max(highest[direction]!, Math.hypot(l, r))
  }
  return outlinePath(highest.map((v) => (v > 0 ? 20 * Math.log10(v) : -200)), 0, 20, 100)
})
</script>

<template>
  <figure class="m-0! flex w-[150px] flex-col items-center gap-1">
    <svg viewBox="-116 -116 232 232" class="w-full" role="img" :aria-label="label">
      <g fill="none" class="stroke-neutral-300 dark:stroke-neutral-600" stroke-width="1">
        <circle v-for="r in [100, 75, 50, 25]" :key="r" :r="r" />
        <path d="M-100 0H100M0 -100V100" />
      </g>
      <path :d="path" fill="#0d9488" fill-opacity="0.35" stroke="#0d9488" stroke-width="3" stroke-linejoin="round" />
      <g font-size="14" font-weight="700" text-anchor="middle" fill="currentColor">
        <text x="0" y="-103">M</text><text x="0" y="115">S</text><text x="-109" y="5">L</text><text x="109" y="5">R</text>
      </g>
    </svg>
    <figcaption class="m-0! text-center text-[12.5px]!">{{ caption }}</figcaption>
  </figure>
</template>
