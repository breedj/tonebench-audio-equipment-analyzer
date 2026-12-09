<script setup lang="ts">
/**
 * The results drawer's Annotations tab: the handover's "FFT · Annotations open".
 *
 * <p>One table for every chart the screen stacks, where the rail carried a section per chart
 * (AnnotationsPanel, which the screens not yet on the icon rail still use). The tools are a row at
 * the top of the panel rather than in the drawer's tab strip (Joost, 2026-12-09): the style picker,
 * <b>+ Add on chart</b>, <b>Show</b> and <b>Remove all</b>. The body is {@link AnnotationRows} in its
 * table mode, so a row here and a row in the Edit dialog are one definition.</p>
 *
 * <p>The picker offers every style the charts listed here take, in the usual order — Point and Box,
 * and Rule once the spectrogram is on screen, a rule being the only style that chart can honestly
 * carry. Arming is global, as it always was: the next click on whichever chart places the note
 * there.</p>
 */
import { computed, ref, watch } from 'vue'
import {
  ANNOTATION_STYLES,
  MAX_ANNOTATIONS,
  annotationStyleOptions,
  numberedAnnotations,
  removeAnnotationsOfView,
  type AnnotationStyle,
} from '../measurements/chartAnnotations'
import { useAnnotations } from '../composables/useAnnotations'
import AnnotationRows from './AnnotationRows.vue'
import CollapsibleSection from './CollapsibleSection.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import ToggleSwitch from './ToggleSwitch.vue'

export interface AnnotationTableView {
  /** Which chart — see ChartAnnotation.view. */
  view: string
  /** The chart's name, for the group row once the table holds more than one chart. */
  label: string
  /** The styles that chart takes. */
  styles: readonly AnnotationStyle[]
  /** What a click on that chart does, for the hint under the table while armed. */
  pointHint: string
}

const props = defineProps<{ views: readonly AnnotationTableView[] }>()

const { shown, source, sourceName, error, armed, arm, show } = useAnnotations()

const styles = computed(() => ANNOTATION_STYLES.filter((s) => props.views.some((v) => v.styles.includes(s))))
const options = computed(() => annotationStyleOptions(styles.value))
const style = ref<AnnotationStyle>('point')
// A style no chart here takes any more (the spectrogram switched off under a chosen Rule) falls back
// to the first one offered, rather than leaving the picker with nothing lit.
watch(
  styles,
  (offered) => {
    if (!offered.includes(style.value)) style.value = offered[0] ?? 'point'
  },
  { immediate: true },
)

const viewIds = computed(() => props.views.map((v) => v.view))
const viewLabels = computed(() => Object.fromEntries(props.views.map((v) => [v.view, v.label])))

const mine = computed(() => viewIds.value.reduce((n, view) => n + numberedAnnotations(shown.value, view).length, 0))
/** Notes on charts this table does not list -- one switched off -- said rather than hidden. */
const elsewhere = computed(() => shown.value.length - mine.value)
const full = computed(() => shown.value.length >= MAX_ANNOTATIONS)

const resultShown = computed(() => (typeof source.value === 'number' ? sourceName.value : null))

/** The Show switch: whether this measurement's own notes are the ones on the charts. */
const showLive = computed({
  get: () => source.value === 'live',
  set: (on: boolean) => {
    if (on !== (source.value === 'live')) void show('live')
  },
})

/** The hint while armed: a box is a drag on any chart; a click names the chart it lands on. */
const armedHint = computed(() => {
  if (armed.value === 'box') return 'Drag a rectangle on the chart to mark a region. Dragging zooms again once this is cancelled.'
  if (armed.value === null) return null
  if (props.views.length === 1) return props.views[0].pointHint
  return 'Click a chart to place it there.'
})

function onAdd() {
  arm(armed.value === null ? style.value : null)
}

function removeAll() {
  let next = shown.value
  for (const view of viewIds.value) next = removeAnnotationsOfView(next, view)
  shown.value = next
  arm(null)
}
</script>

<template>
  <CollapsibleSection title="Annotations" size="xs" icon="notes" tone="violet">
    <div class="flex flex-col gap-1.5" data-annotations-drawer>
      <!-- The tools, one row in the panel rather than in the tab strip (Joost, 2026-12-09). -->
      <div class="flex flex-wrap items-center gap-1.5 pb-1" data-annotations-tools>
        <SegmentedToggle v-if="options.length > 1" v-model="style" :options="options" group-label="Annotation style" />
        <button
          type="button"
          class="h-[26px] whitespace-nowrap rounded-md bg-[var(--kind-violet-chip-bg)] px-2.5 text-[12px] font-medium text-[var(--kind-violet-chip-fg)] hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="full && armed === null"
          :aria-pressed="armed !== null"
          :title="
            full && armed === null
              ? `${MAX_ANNOTATIONS} is the most one measurement carries.`
              : armed === null
                ? 'Arms the charts: the next click (or, for a box, drag) on one places an annotation.'
                : 'Stops placing. Esc on the chart does the same.'
          "
          @click="onAdd"
        >
          {{ armed === null ? '+ Add on chart' : 'Cancel' }}
        </button>
        <span class="w-[96px] shrink-0">
          <ToggleSwitch
            v-model="showLive"
            :title="
              showLive
                ? 'This measurement\'s annotations are on the charts. Switch off to hide them.'
                : 'Show this measurement\'s own annotations on the charts.'
            "
          >
            Show
          </ToggleSwitch>
        </span>
        <button
          type="button"
          class="h-[26px] whitespace-nowrap rounded-md border border-neutral-200 px-2.5 text-[12px] font-medium text-neutral-600 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
          :disabled="mine === 0"
          title="Removes every annotation from the charts listed here."
          @click="removeAll"
        >
          Remove all
        </button>
      </div>
      <!-- Which set is being edited, where that is not the obvious one: it changes what Add means. -->
      <p v-if="resultShown !== null" class="text-[11.5px] leading-snug text-violet-700 dark:text-violet-300">
        The saved result <strong>{{ resultShown }}</strong
        >. Anything changed here is saved to that result, not to this measurement.
      </p>
      <p v-else-if="source === null" class="text-[11.5px] leading-snug text-neutral-500 dark:text-neutral-400">
        No annotations are shown. <b>Show</b> puts this measurement's own back on the charts.
      </p>
      <p v-if="error !== null" class="text-[11.5px] leading-snug text-red-600 dark:text-red-400">{{ error }}</p>

      <AnnotationRows v-model="shown" table :views="viewIds" :view-labels="viewLabels" />

      <p v-if="armedHint !== null" class="text-[11.5px] leading-snug text-violet-700 dark:text-violet-300">{{ armedHint }}</p>
      <p v-else-if="mine === 0 && source !== null" class="text-[11.5px] leading-snug text-neutral-500 dark:text-neutral-400">
        No annotations yet. <b>+ Add on chart</b>, then click the chart. They are drawn on screenshots and in the
        report, and a saved result keeps the ones it was saved with.
      </p>
      <p v-else-if="mine > 0" class="text-[11.5px] leading-snug text-neutral-400 dark:text-neutral-500">
        Hover a row to highlight its label · drag a label or a box edge on the chart and the row follows · values are
        editable here
      </p>
      <p v-if="elsewhere > 0" class="text-[11.5px] leading-snug text-neutral-500 dark:text-neutral-400">
        {{ elsewhere }} more on charts that are switched off.
      </p>
    </div>
  </CollapsibleSection>
</template>
