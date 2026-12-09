<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { DecayChartMode, DecayPalette, DecaySurface } from '../api/client'
import { DecayGlScene } from '../charts/decayGl'
import { MESH_LINE_COLOR } from '../charts/surfaceMesh'
import { useResultChartHeight } from '../charts/useResultChartHeight'
import { useAppTheme } from '../composables/useAppTheme'
import {
  decayCameraAngles,
  decayCameraDistance,
  decayCenterPercent,
  decayColormap,
  decayMeshAxes,
  decayPoints,
  decayVerticalRatio,
} from '../measurements/decay3d'

/**
 * PROTOTYPE (2026-12-09): the 3D decay surface on three.js/WebGL, prop-compatible with
 * DecaySurface3dChart so App.vue can swap one for the other — which it does only when
 * `localStorage['tb.decayGl'] === '1'`. See charts/decayGl.ts for what it draws and what it leaves
 * out.
 *
 * <p>It redraws <b>synchronously on every change</b> and on every pointer move of a drag, because
 * a frame costs a millisecond or two here; the badge in the corner says what the last one cost.</p>
 */
const props = defineProps<{
  chrome?: boolean
  surface: DecaySurface | null
  mode: DecayChartMode
  palette: DecayPalette
  coloredCurves: boolean
  filled: boolean
  meshFrequency: boolean
  meshTime: boolean
  rotationDeg: number
  depthPercent: number
  moveX: number
  moveY: number
  magnification: number
  explodeZ: number
  rangeDb: number
  thickLines: boolean
  computing: boolean
  error: string | null
  emptyMessage: string
  pageHeightPx?: number
}>()

const { isDark } = useAppTheme()
const card = ref<HTMLDivElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const fitRoot = computed<HTMLElement | null>(() => (props.chrome ? card.value : container.value))
const chartHeight = useResultChartHeight(fitRoot, canvas, { pageHeightPx: () => props.pageHeightPx })

const failure = ref<string | null>(null)
const lastFrameMs = ref<number | null>(null)
const cells = ref(0)
let scene: DecayGlScene | null = null
let observer: ResizeObserver | null = null

/** A drag on the plot turns the camera here, on top of what the sliders say. */
const drag = { active: false, x: 0, y: 0, dh: 0, dv: 0 }

const back = computed(() => (isDark.value ? '#15181d' : '#ffffff'))

function width(): number {
  return Math.max(200, Math.round(container.value?.clientWidth ?? 200))
}

function currentView() {
  const angles = decayCameraAngles(props.rotationDeg, props.depthPercent)
  const centre = decayCenterPercent(props.moveX, props.moveY)
  return {
    horizontal: angles.horizontal + drag.dh,
    vertical: Math.min(Math.PI / 2, Math.max(0, angles.vertical + drag.dv)),
    distance: decayCameraDistance(props.magnification),
    centerX: parseFloat(centre.xCenter) / 100,
    centerY: parseFloat(centre.yCenter) / 100,
    verticalRatio: decayVerticalRatio(props.explodeZ),
  }
}

function draw() {
  if (!scene) return
  lastFrameMs.value = scene.render()
}

function rebuildSurface() {
  if (!scene) return
  const surface = props.surface
  const cloud = surface && surface.slices.length > 0 ? decayPoints(surface, props.mode, props.rangeDb) : null
  cells.value = cloud?.points.length ?? 0
  if (!cloud || cloud.points.length === 0) {
    scene.setSurface({ points: [], rows: 0, cols: 0, acrossIsFrequency: true, depthIsFrequency: false, omitted: 0 }, props.rangeDb, colours(), meshFor(null))
  } else {
    scene.setSurface(cloud, props.rangeDb, colours(), meshFor(cloud))
  }
  scene.setView(currentView())
  draw()
}

function colours() {
  const dark = isDark.value
  return {
    lut: decayColormap(props.palette, dark),
    back: back.value,
    ink: dark ? '#d4d4d4' : '#404040',
    grid: dark ? '#3f3f46' : '#d4d4d4',
    mesh: MESH_LINE_COLOR,
  }
}

function meshFor(cloud: { acrossIsFrequency: boolean; depthIsFrequency: boolean } | null) {
  return decayMeshAxes(cloud ?? { acrossIsFrequency: true, depthIsFrequency: false }, {
    frequency: props.meshFrequency,
    time: props.meshTime,
  })
}

function resize() {
  if (!scene) return
  scene.setSize(width(), chartHeight.value)
  draw()
}

function onPointerDown(event: PointerEvent) {
  drag.active = true
  drag.x = event.clientX
  drag.y = event.clientY
  ;(event.target as HTMLElement).setPointerCapture(event.pointerId)
}
function onPointerMove(event: PointerEvent) {
  if (!drag.active || !scene) return
  drag.dh += (event.clientX - drag.x) * 0.006
  drag.dv += (event.clientY - drag.y) * 0.006
  drag.x = event.clientX
  drag.y = event.clientY
  scene.setView(currentView())
  draw()
}
function onPointerUp() {
  drag.active = false
}

/**
 * For measuring from the console: turns the camera through `frames` steps, waiting for the GPU to
 * finish each one, and returns the mean and worst frame in ms.
 */
function benchmark(frames = 120): { meanMs: number; worstMs: number; cells: number } {
  if (!scene) return { meanMs: NaN, worstMs: NaN, cells: 0 }
  let total = 0
  let worst = 0
  for (let i = 0; i < frames; i++) {
    drag.dh = (i / frames) * Math.PI * 0.5
    scene.setView(currentView())
    const ms = scene.renderAndFinish()
    total += ms
    worst = Math.max(worst, ms)
  }
  drag.dh = 0
  scene.setView(currentView())
  draw()
  return { meanMs: total / frames, worstMs: worst, cells: cells.value }
}

onMounted(() => {
  if (!canvas.value) return
  try {
    scene = new DecayGlScene(canvas.value)
  } catch (e) {
    failure.value = e instanceof Error ? e.message : 'WebGL is not available.'
    return
  }
  scene.setSize(width(), chartHeight.value)
  rebuildSurface()
  ;(window as unknown as { __decayGlBench?: typeof benchmark }).__decayGlBench = benchmark
  if (container.value) {
    observer = new ResizeObserver(() => resize())
    observer.observe(container.value)
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  scene?.dispose()
  scene = null
})

watch(() => [props.surface, props.mode, props.rangeDb, props.palette, isDark.value, props.meshFrequency, props.meshTime], () => rebuildSurface())
watch(
  () => [props.rotationDeg, props.depthPercent, props.magnification, props.moveX, props.moveY, props.explodeZ],
  () => {
    scene?.setView(currentView())
    draw()
  },
)
watch(chartHeight, () => resize())

defineExpose({ benchmark })
</script>

<template>
  <div ref="card" :class="props.chrome ? 'relative flex flex-col panel-surface rounded-xl border border-neutral-200 dark:border-neutral-800' : 'contents'">
    <slot name="chrome" v-bind="{ root: card }" />
    <div :class="props.chrome ? 'px-3 pb-3' : 'contents'">
      <div ref="container" class="relative w-full">
        <canvas
          ref="canvas"
          class="block w-full cursor-grab touch-none"
          :style="{ height: `${chartHeight}px`, backgroundColor: back }"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
        ></canvas>
        <span
          class="pointer-events-none absolute left-2 top-2 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300"
          data-decay-gl-badge
        >
          three.js prototype · {{ cells.toLocaleString() }} cells · {{ lastFrameMs === null ? '—' : `${lastFrameMs.toFixed(1)} ms` }}
        </span>
        <p
          v-if="computing"
          class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded border border-neutral-300 bg-white/95 px-4 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-900/95"
        >
          Analysing…
        </p>
        <p
          v-else-if="error || failure"
          class="absolute inset-x-16 top-1/2 -translate-y-1/2 rounded border border-red-300 bg-white/95 px-3 py-2 text-center text-xs text-red-700 dark:border-red-800 dark:bg-neutral-900/95 dark:text-red-400"
        >
          {{ error || failure }}
        </p>
        <p v-else-if="!surface" class="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xs text-neutral-500">
          {{ emptyMessage }}
        </p>
      </div>
    </div>
  </div>
</template>
