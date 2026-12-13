<script setup lang="ts">
import type { MonitorPoint } from '../api/client'
import { MONITOR_METRICS, monitorMetric, monitorSeries, type MonitorMetric } from '../monitor/readings'
import { columnExtent, MIN_SPAN, monitorChartSeries, paddedWindow } from '../monitor/series'
import CollapsibleSection from './CollapsibleSection.vue'

/**
 * The monitor screen's View items, one instance per item through `section`: <b>Figures</b> (which
 * figure on each axis, which inputs, the settle tolerance of each), <b>Range</b> (the value axis:
 * fitted or held) and <b>Display</b>.
 *
 * <p>Number boxes are `:value` + `@change` with the bound applied on commit, never on input -- see
 * PotTrackingDisplayPanel.</p>
 */
const props = defineProps<{
  section: 'figures' | 'range' | 'display'
  /** The readings on screen, live or stored, for Autofit and for which figures exist. */
  points: readonly MonitorPoint[]
  /** Whether the run plays a tone: without one only the level and the noise density exist. */
  toneOn: boolean
}>()

const metric = defineModel<MonitorMetric>('metric', { required: true })
const metric2 = defineModel<MonitorMetric | null>('metric2', { required: true })
const showLeft = defineModel<boolean>('showLeft', { required: true })
const showRight = defineModel<boolean>('showRight', { required: true })
const yAuto = defineModel<boolean>('yAuto', { required: true })
const yTop = defineModel<number>('yTop', { required: true })
const yBottom = defineModel<number>('yBottom', { required: true })
const tolerances = defineModel<Partial<Record<MonitorMetric, number>>>('tolerances', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })
const showPoints = defineModel<boolean>('showPoints', { required: true })

function offered() {
  return props.toneOn ? MONITOR_METRICS : MONITOR_METRICS.filter((m) => !m.needsTone)
}

function onMetric2(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  metric2.value = value === '' ? null : (value as MonitorMetric)
}

function toleranceOf(id: MonitorMetric): number {
  return tolerances.value[id] ?? monitorMetric(id).defaultTolerance
}

function commitTolerance(event: Event, id: MonitorMetric) {
  const el = event.target as HTMLInputElement
  const typed = Number(el.value)
  if (Number.isFinite(typed) && typed > 0 && el.value.trim() !== '') {
    tolerances.value = { ...tolerances.value, [id]: typed }
  } else {
    el.value = String(toleranceOf(id))
  }
}

/** The typed figure if it is a number on the right side of `other`, the old one otherwise. */
function commitEdge(event: Event, current: number, other: number, above: boolean): number {
  const el = event.target as HTMLInputElement
  const typed = Number(el.value)
  const ok = Number.isFinite(typed) && el.value.trim() !== '' && (above ? typed > other : typed < other)
  const next = ok ? typed : current
  el.value = String(next)
  return next
}

/** Fits the value axis to the curves now and holds it: Fit always is the other half, the axis that follows every reading. */
function autofitAll() {
  const s = monitorChartSeries({
    live: props.points,
    stored: [],
    metric: metric.value,
    metric2: null,
    showLeft: showLeft.value,
    showRight: showRight.value,
  })
  const extent = columnExtent(s.columns, 'y')
  if (!extent) return
  const w = paddedWindow(extent, MIN_SPAN[metric.value])
  const digits = Math.max(0, monitorMetric(metric.value).decimals)
  const scale = 10 ** digits
  yTop.value = Math.ceil(w.max * scale) / scale
  yBottom.value = Math.floor(w.min * scale) / scale
  yAuto.value = true
}

/** Whether a figure has any reading in the points on screen -- a figure the run never had is still offered, and reads absent. */
function hasReadings(id: MonitorMetric): boolean {
  return monitorSeries(props.points, 'left', id).v.length > 0 || monitorSeries(props.points, 'right', id).v.length > 0
}

defineExpose({ autofitAll })
</script>

<template>
  <CollapsibleSection
    v-if="props.section === 'figures'"
    title="Figures"
    icon="rangeY"
    tone="green"
    hint="Which figure the chart draws on its left axis, an optional second one on the right, which inputs, and how near its final value each figure must stay to count as settled. A change re-reads the run on screen; nothing is measured again."
  >
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="The figure on the left axis.">
        Left axis
        <select v-model="metric" class="tb-input">
          <option v-for="m in offered()" :key="m.id" :value="m.id" :title="m.title">{{ m.label }}</option>
        </select>
      </label>
      <label class="tb-field" title="A second figure on the right axis, for the run being measured; stored runs draw the left axis's figure only.">
        Right axis
        <select :value="metric2 ?? ''" class="tb-input" @change="onMetric2">
          <option value="">None</option>
          <option v-for="m in offered()" :key="m.id" :value="m.id" :title="m.title">{{ m.label }}</option>
        </select>
      </label>
    </div>
    <div class="flex flex-wrap gap-x-4 gap-y-1">
      <label class="tb-check-row"><input v-model="showLeft" type="checkbox" class="tb-check" /> Left input</label>
      <label class="tb-check-row"><input v-model="showRight" type="checkbox" class="tb-check" /> Right input</label>
    </div>
    <div class="grid grid-cols-[1fr_auto] items-center gap-x-2.5 gap-y-1.5 text-xs" title="Settled is from the first reading after which every reading stays within ± this of the newest, once it has stayed there as long as it took to get there.">
      <template v-for="m in offered()" :key="m.id">
        <span :class="hasReadings(m.id) ? 'text-neutral-700 dark:text-neutral-300' : 'text-neutral-400 dark:text-neutral-500'">
          Settled within ± ({{ m.deltaUnit }}) · {{ m.label }}
        </span>
        <input
          :value="toleranceOf(m.id)"
          type="number"
          step="any"
          class="tb-input w-24"
          :aria-label="`Settle tolerance, ${m.label}`"
          @change="commitTolerance($event, m.id)"
        />
      </template>
    </div>
  </CollapsibleSection>

  <CollapsibleSection
    v-if="props.section === 'range'"
    :title="`${monitorMetric(metric).label} range (${monitorMetric(metric).unit})`"
    icon="rangeY"
    tone="violet"
    size="xs"
  >
    <label class="tb-check-row" title="Fit the value axis to the curves on every reading. Off, the axis holds Top and Bottom.">
      <input v-model="yAuto" type="checkbox" class="tb-check" /> Fit always
    </label>
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field">
        Top
        <input :value="yTop" type="number" step="any" :disabled="yAuto" class="tb-input" @change="yTop = commitEdge($event, yTop, yBottom, true)" />
      </label>
      <label class="tb-field">
        Bottom
        <input :value="yBottom" type="number" step="any" :disabled="yAuto" class="tb-input" @change="yBottom = commitEdge($event, yBottom, yTop, false)" />
      </label>
    </div>
  </CollapsibleSection>

  <CollapsibleSection v-if="props.section === 'display'" title="Display">
    <label class="tb-check-row" title="A marker on every reading, as well as the line between them.">
      <input v-model="showPoints" type="checkbox" class="tb-check" /> Reading markers
    </label>
    <label class="tb-check-row"><input v-model="thickLines" type="checkbox" class="tb-check" /> Thick lines</label>
  </CollapsibleSection>
</template>
