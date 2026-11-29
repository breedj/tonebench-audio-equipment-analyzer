<script setup lang="ts">
/**
 * One of the header’s six icons. The geometry is in `headerIcons.ts`; the button around it is
 * the caller’s.
 */
import { computed } from 'vue'
import { HEADER_ICON_DRAWINGS as DRAWINGS, type HeaderIconName } from './headerIcons'

export type { HeaderIconName }

const props = withDefaults(defineProps<{ name: HeaderIconName; size?: number }>(), { size: 20 })

const drawing = computed(() => DRAWINGS[props.name])

/**
 * Whether the tinted shape is stroked too.
 *
 * <p>Default true, because five of the six are one outline filled in. The exception strokes a
 * different path instead, so stroking its fill would add edges the drawing does not have.</p>
 */
const strokeFilled = computed(() => drawing.value.strokeFilled !== false)
</script>

<template>
  <svg
    :width="props.size"
    :height="props.size"
    viewBox="0 0 24 24"
    fill="none"
    :stroke="drawing.stroke"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      v-if="drawing.filled.kind === 'path'"
      :d="(drawing.filled as { d: string }).d"
      :fill="drawing.stroke"
      fill-opacity="0.18"
      :stroke="strokeFilled ? undefined : 'none'"
    />
    <circle
      v-else-if="drawing.filled.kind === 'circle'"
      :cx="(drawing.filled as { cx: number }).cx"
      :cy="(drawing.filled as { cy: number }).cy"
      :r="(drawing.filled as { r: number }).r"
      :fill="drawing.stroke"
      fill-opacity="0.18"
      :stroke="strokeFilled ? undefined : 'none'"
    />
    <rect
      v-else
      :x="(drawing.filled as { x: number }).x"
      :y="(drawing.filled as { y: number }).y"
      :width="(drawing.filled as { width: number }).width"
      :height="(drawing.filled as { height: number }).height"
      :rx="(drawing.filled as { rx: number }).rx"
      :fill="drawing.stroke"
      fill-opacity="0.18"
      :stroke="strokeFilled ? undefined : 'none'"
    />
    <path :d="drawing.outline" />
    <!-- A dimension marked on the shape rather than part of it: thinner, and dashed. -->
    <path v-if="drawing.dashed" :d="drawing.dashed" stroke-width="1.2" stroke-dasharray="1.6 1.6" />
  </svg>
</template>
