<script setup lang="ts">
/**
 * One needle meter of the Meters tab: a VU meter's or a BBC / EBU programme meter's face for one
 * input. The needle's movement is the server's (Tonebench.Dsp.LevelMeter); the CSS transition only
 * joins one frame to the next, over the time the frame covers.
 */
import { computed } from 'vue'
import { deflection, type MeterScale } from '../levelMeters/scales'

const props = defineProps<{
  scale: MeterScale
  /** The value on the scale; null puts the needle at rest. */
  value: number | null
  /** The highest since Reset, as a tick on the arc. */
  highest: number | null
  /** What the face is printed with: "VU", "PPM". */
  legend: string
  ink: string
  intervalMs: number
  /** Names the picture for a screen reader. */
  label: string
}>()

const CX = 110
const CY = 126
const R = 92
const SWEEP_DEG = 49

const angle = (fraction: number) => -SWEEP_DEG + 2 * SWEEP_DEG * fraction
function point(fraction: number, radius: number): [number, number] {
  const a = (angle(fraction) * Math.PI) / 180
  return [CX + radius * Math.sin(a), CY - radius * Math.cos(a)]
}
function arc(from: number, to: number, radius: number): string {
  const [x0, y0] = point(from, radius)
  const [x1, y1] = point(to, radius)
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}
function tick(fraction: number, inner: number, outer: number) {
  const [x1, y1] = point(fraction, inner)
  const [x2, y2] = point(fraction, outer)
  return { x1, y1, x2, y2 }
}

const red = computed(() => deflection(props.scale, props.scale.redFrom))
const ticks = computed(() =>
  props.scale.marks.map((mark) => {
    const f = props.scale.fraction(mark.value)
    const [tx, ty] = point(f, R + 11)
    return { ...tick(f, R, R + 6), tx, ty, label: mark.label, red: mark.value >= props.scale.redFrom }
  }),
)
const minor = computed(() => (props.scale.minor ?? []).map((v) => ({ ...tick(props.scale.fraction(v), R, R + 3), red: v >= props.scale.redFrom })))
const needleDeg = computed(() => angle(props.value === null ? 0 : deflection(props.scale, props.value, 0.03)))
const held = computed(() => {
  if (props.highest === null) return null
  const f = deflection(props.scale, props.highest)
  return f > 0 ? tick(f, R - 7, R - 1) : null
})
</script>

<template>
  <svg viewBox="0 12 220 122" class="block w-full max-w-[300px]" role="img" :aria-label="label">
    <path :d="arc(0, red, R)" fill="none" stroke="currentColor" stroke-width="1.5" />
    <path :d="arc(red, 1, R)" fill="none" class="stroke-red-600 dark:stroke-red-500" stroke-width="4" />
    <line v-for="(t, i) in minor" :key="`m${i}`" :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" stroke-width="1" :class="t.red ? 'stroke-red-600 dark:stroke-red-500' : 'stroke-current'" />
    <g v-for="t in ticks" :key="t.label + t.tx">
      <line :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" stroke-width="1.5" :class="t.red ? 'stroke-red-600 dark:stroke-red-500' : 'stroke-current'" />
      <text :x="t.tx" :y="t.ty + 3" text-anchor="middle" font-size="9" font-weight="600" :class="t.red ? 'fill-red-600 dark:fill-red-400' : 'fill-current'">{{ t.label }}</text>
    </g>
    <text :x="CX" :y="82" text-anchor="middle" font-size="13" font-weight="700" class="fill-current">{{ legend }}</text>
    <line v-if="held" :x1="held.x1" :y1="held.y1" :x2="held.x2" :y2="held.y2" stroke-width="3" :stroke="ink" />
    <g :style="{ transform: `rotate(${needleDeg}deg)`, transformOrigin: `${CX}px ${CY}px`, transition: `transform ${intervalMs}ms linear` }">
      <line :x1="CX" :y1="CY" :x2="CX" :y2="CY - R - 2" stroke-width="1.8" :stroke="ink" stroke-linecap="round" />
    </g>
    <circle :cx="CX" :cy="CY" r="6" class="fill-current" />
  </svg>
</template>
