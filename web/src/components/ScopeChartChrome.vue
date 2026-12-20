<script setup lang="ts">
import { computed } from 'vue'
import type { DecayPalette } from '../api/client'
import { useMeasurements, type OverlayEntry } from '../composables/useMeasurements'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import { useOscilloscope } from '../composables/useOscilloscope'
import { useScopeMeasurements } from '../composables/useScopeMeasurements'
import { runToneLook, type RunTone } from '../measurements/runStatus'
import { curveOverlayScreen } from '../measurements/overlayScope'
import {
  recordSecondsForTimePerDivision,
  steppedCentre,
  steppedRecordSeconds,
  steppedTriggerLevel,
  steppedVoltsPerDivision,
  timePerDivisionRungs,
} from '../scope/chartToolbar'
import { SCOPE_CURSOR_STYLES, type ScopeCursorStyle } from '../scope/cursorOverlay'
import { SCOPE_CURSOR_MODES, withLevelCursors, withTimeCursors, type ScopeCursors } from '../scope/cursors'
import { SCOPE_DRAWINGS, drawingNeedsRawSlice, type ScopeDrawing } from '../scope/interpolation'
import { SCOPE_MATH_SLOTS, mathSpecDraws, mathSpecLabel, type ScopeMathSlot, type ScopeMathSpec } from '../scope/math'
import type { ScopeMeasurementRow } from '../scope/measurementRows'
import { SCOPE_PERSISTENCE_OPTIONS, type ScopeIntensityMode, type ScopePersistence } from '../scope/persistence'
import { formatScopeTime, timePerDivisionFor } from '../scope/timeAxis'
import { VOLTS_PER_DIVISION_LADDER, formatVoltsPerDivision, snapVoltsPerDivision, voltWindow } from '../scope/voltAxis'
import { SCOPE_VIEWS_OFFERED, scopeViewIsXy, type ScopeView } from '../scope/xy'
import ChartZoomControls from './ChartZoomControls.vue'
import LineStylePicker from './LineStylePicker.vue'
import { LINE_ROLES, resolveLineStyle, resolvedDashName, resultLineKey, type LineStyleOverride } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import { useAppTheme } from '../composables/useAppTheme'
import { scopeInks, storedCaptureSwatch } from '../scope/traceInks'
import ExpandToggle from './ExpandToggle.vue'
import ScopeToggleIcon from './ScopeToggleIcon.vue'
import StepperTile from './StepperTile.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import ToolbarPopover from './ToolbarPopover.vue'

/**
 * The oscilloscope's chart card: the three rows above the plot (HANDOVER.md §2.4–2.6, §3.4), drawn
 * inside whichever chart the view shows — the Y–T screen or the X–Y figure — through its `chrome`
 * slot, so the chart's own root stays the card for ExpandToggle and the height fit.
 *
 * <p><b>The status strip carries the trigger state, not a progress track</b>, which is the rule this
 * screen's status bar already had: a scope's run does not progress, Normal and Auto going round the
 * same loop for as long as they are left. The chart's header badges (Averaged, Untriggered, the
 * mask verdict, the capture rate) and its note ride there too.</p>
 *
 * <p><b>The toolbar's four steppers are the knobs turned most</b> — Time/div, V/div, Centre and
 * Trigger level — each in its group's colour; the panels keep the full settings, and both write
 * the same models through scope/chartToolbar.ts, so a press here and a press in the Vertical panel
 * land on the same rung.</p>
 *
 * <p><b>Every switch is a model, never held here</b>, and is the ref the rail's panels write. The
 * two cursor toggles place their pair on the way on through the same functions the Cursors section
 * uses, and say so with `cursorsCommitted`.</p>
 */
const props = withDefaults(
  defineProps<{
    runTone?: RunTone
    runLabel?: string
    /** The trigger state's word (Armed, Ready, Trig'd…), its tone and what it means. */
    triggerState?: { state: string; tone: RunTone; detail: string } | null
    /** The chart's own badges, from its slot. */
    flags?: readonly { key: string; label: string; detail: string; tone: 'amber' | 'emerald' | 'red' | 'neutral' }[]
    /** The chart's own note — the window and the record — from its slot. */
    notes?: string
    zoomed?: boolean
    canGoBack?: boolean
    expandTarget: HTMLElement | null | undefined
    /** The time and level window on screen; the cursors are placed inside it. */
    timeFromS: number
    timeToS: number
    /** Which inputs the record carries, so a channel not captured has nothing to draw. */
    captured: { left: boolean; right: boolean }
    /** Why the trigger level cannot be stepped (Roll, the stimulus source), or null. */
    triggerLevelBlocked?: string | null
    maths: readonly [ScopeMathSpec, ScopeMathSpec]
    /** The selected readings, as the drawer's table has them. */
    rows: readonly ScopeMeasurementRow[]
    overlays: OverlayEntry[]
  }>(),
  {
    runTone: 'idle',
    runLabel: 'Idle',
    triggerState: null,
    flags: () => [],
    notes: '',
    zoomed: false,
    canGoBack: false,
    triggerLevelBlocked: null,
  },
)

const emit = defineEmits<{
  autofit: []
  back: []
  reset: []
  apply: []
  /** The trigger level was set from here: the screen flushes the retune at once, as a drag does. */
  triggerLevelCommitted: []
  cursorsCommitted: []
  pickMeasurements: []
  openMath: [slot: ScopeMathSlot]
  clearPersistence: []
}>()

const recordSeconds = defineModel<number>('recordSeconds', { required: true })
const voltsPerDivision = defineModel<number>('voltsPerDivision', { required: true })
const voltOffsetV = defineModel<number>('voltOffsetV', { required: true })
const triggerLevelV = defineModel<number>('triggerLevelV', { required: true })
const chartView = defineModel<ScopeView>('chartView', { required: true })
const cursors = defineModel<ScopeCursors>('cursors', { required: true })
const cursorStyle = defineModel<ScopeCursorStyle>('cursorStyle', { required: true })
const drawing = defineModel<ScopeDrawing>('drawing', { required: true })
const thickLines = defineModel<boolean>('thickLines', { required: true })
const showDataPoints = defineModel<boolean>('showDataPoints', { required: true })
const showTriggerLevel = defineModel<boolean>('showTriggerLevel', { required: true })
const showResidual = defineModel<boolean>('showResidual', { required: true })
const showLeft = defineModel<boolean>('showLeft', { required: true })
const showRight = defineModel<boolean>('showRight', { required: true })
const persistence = defineModel<ScopePersistence>('persistence', { required: true })
const intensityMode = defineModel<ScopeIntensityMode>('intensityMode', { required: true })
const intensityPalette = defineModel<DecayPalette>('intensityPalette', { required: true })

const { record } = useOscilloscope()
const { remove } = useScopeMeasurements()
const { setOverlayVisible } = useMeasurements()
const drafts = useNumberDrafts()

const runLook = computed(() => runToneLook(props.runTone))
const triggerLook = computed(() => runToneLook(props.triggerState?.tone ?? 'idle'))
const xy = computed(() => scopeViewIsXy(chartView.value))

// --- The four steppers -----------------------------------------------------------------------

const timePerDivisionS = computed(() => timePerDivisionFor(recordSeconds.value))
const timeRungs = computed(() => timePerDivisionRungs(recordSeconds.value))
const timeFormat = (seconds: number) => formatScopeTime(seconds * 1000, seconds * 1000)
function stepTime(direction: 1 | -1) {
  const next = steppedRecordSeconds(recordSeconds.value, direction)
  if (Number.isFinite(next)) recordSeconds.value = next
}
function pickTime(seconds: number) {
  const next = recordSecondsForTimePerDivision(seconds)
  if (Number.isFinite(next)) recordSeconds.value = next
}

const voltFormat = (volts: number) => formatVoltsPerDivision(volts).replace('/div', '')
function stepVolts(direction: 1 | -1) {
  voltsPerDivision.value = steppedVoltsPerDivision(voltsPerDivision.value, direction)
}
function pickVolts(volts: number) {
  voltsPerDivision.value = snapVoltsPerDivision(volts)
}

function stepCentre(direction: 1 | -1) {
  voltOffsetV.value = steppedCentre(voltOffsetV.value, voltsPerDivision.value, direction)
}
function onCentreChange(event: Event) {
  const typed = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(typed)) voltOffsetV.value = typed
  else (event.target as HTMLInputElement).value = String(voltOffsetV.value)
}

function stepTrigger(direction: 1 | -1) {
  if (props.triggerLevelBlocked) return
  triggerLevelV.value = steppedTriggerLevel(triggerLevelV.value, voltsPerDivision.value, direction)
  emit('triggerLevelCommitted')
}
function onTriggerChange(event: Event) {
  const typed = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(typed)) {
    ;(event.target as HTMLInputElement).value = String(triggerLevelV.value)
    return
  }
  triggerLevelV.value = typed
  emit('triggerLevelCommitted')
}

// --- Cursors --------------------------------------------------------------------------------

function toggleTimeCursors() {
  cursors.value = withTimeCursors(cursors.value, !cursors.value.timeOn, props.timeFromS, props.timeToS)
  emit('cursorsCommitted')
}
function toggleLevelCursors() {
  const level = voltWindow(voltsPerDivision.value, voltOffsetV.value)
  cursors.value = withLevelCursors(cursors.value, !cursors.value.voltOn, level.bottomV, level.topV)
  emit('cursorsCommitted')
}
function setCursorMode(mode: ScopeCursors['mode']) {
  cursors.value = { ...cursors.value, mode }
  emit('cursorsCommitted')
}

// --- The View menu --------------------------------------------------------------------------

/** Chosen but not in force: a min/max slice draws lines whatever was chosen — the Display panel's rule. */
const drawingInForce = computed(() => !drawingNeedsRawSlice(drawing.value) || record.value?.channels?.[0]?.raw === true)

// --- The legend row -------------------------------------------------------------------------

/**
 * The line styles (charts/lineStyles.ts): every sample and ink on this row is its trace's, from the
 * open measurement's own choice, then the bench's, then the built-in -- what the chart draws
 * (scope/traceInks.ts). The math inks here were a shade darker than the traces until 2026-12-20.
 */
const { isDark } = useAppTheme()
const { settings: lineStyleSettings, overrides: storedOverrides, setOverride } = useLineStyles()
const inks = computed(() => scopeInks(isDark.value, lineStyleSettings.value, storedOverrides.value))
function lineOf(role: string) {
  const resolved = resolveLineStyle(role, isDark.value, lineStyleSettings.value, storedOverrides.value)
  return {
    role,
    label: LINE_ROLES[role]?.label ?? role,
    color: resolved.color,
    dash: resolved.dash,
    dashName: resolvedDashName(role, lineStyleSettings.value, storedOverrides.value),
    overridden: storedOverrides.value[role] !== undefined,
  }
}
function changeLine(key: string, override: LineStyleOverride) {
  setOverride(key, { ...storedOverrides.value[key], ...override })
}

const mathChips = computed(() =>
  SCOPE_MATH_SLOTS.map((slot) => {
    const spec = props.maths[slot - 1]
    const on = mathSpecDraws(spec)
    return { slot, on, text: on ? mathSpecLabel(spec) : 'off', line: lineOf(`scope.math.${slot}`) }
  }),
)

/** The residual's two lines, one per captured input, while the residual is drawn. */
const residualLines = computed(() =>
  showResidual.value
    ? (['left', 'right'] as const).filter((k) => props.captured[k]).map((k) => lineOf(`scope.residual.${k}`))
    : [],
)

/** A reading's ink is its source's: the trace it was taken off. */
function rowInk(row: ScopeMeasurementRow): string {
  if (row.sourceLabel === 'Left') return inks.value.channel[0]
  if (row.sourceLabel === 'Right') return inks.value.channel[1]
  if (row.sourceLabel.startsWith('Math 1')) return inks.value.math[0]
  if (row.sourceLabel.startsWith('Math 2')) return inks.value.math[1]
  return '#a3a3a3'
}

/**
 * Every stored capture this screen can draw, drawn or not; the eye is the same as History's. A
 * drawn one carries its ink and a picker for a colour of its own (`result:<id>:run`, both channels).
 */
const historyChips = computed(() => {
  const live = (record.value?.channels?.length ?? 0) > 0
  return props.overlays
    .filter((o) => o.scopeRecord != null && curveOverlayScreen(o.detail.kind) === 'Oscilloscope')
    .map((o) => {
      const key = resultLineKey(o.id, 'run')
      return {
        id: o.id,
        name: o.detail.name,
        visible: o.visible,
        key,
        ink: storedCaptureSwatch(props.overlays, o.id, live, inks.value, storedOverrides.value) ?? inks.value.reference[0],
        overridden: storedOverrides.value[key]?.color != null,
      }
    })
})

/** The scope chart's own trace inks, through the line styles. */
const LEGEND_CHANNELS = computed(() => [
  { key: 'left' as const, letter: 'L', name: 'Left', ink: inks.value.channel[0], line: lineOf('scope.left') },
  { key: 'right' as const, letter: 'R', name: 'Right', ink: inks.value.channel[1], line: lineOf('scope.right') },
])
/** Lit only while it is both asked for and captured, as ChannelPair did. */
function channelLit(key: 'left' | 'right'): boolean {
  return (key === 'left' ? showLeft.value : showRight.value) && props.captured[key]
}

const CHIP = 'inline-flex h-[28px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium'
const CHIP_ON = 'border-neutral-300 text-neutral-800 dark:border-neutral-600 dark:text-neutral-100'
const CHIP_OFF = 'border-neutral-200 text-neutral-400 dark:border-neutral-800 dark:text-neutral-500'
const MENU_HEAD = 'px-2.5 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500'
const SEG = 'inline-flex h-[26px] rounded-md border border-neutral-200 p-0.5 dark:border-neutral-700'
const segClass = (on: boolean) =>
  on
    ? 'rounded px-2 text-[12px] font-semibold bg-[var(--surface-control)] text-neutral-900 shadow-sm dark:text-neutral-100'
    : 'rounded px-2 text-[12px] text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
const FLAG: Record<'amber' | 'emerald' | 'red' | 'neutral', string> = {
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  red: 'bg-red-500/15 text-red-700 dark:text-red-300',
  neutral: 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-300',
}
/**
 * The Centre and Trig level boxes. Text boxes, not number boxes (Joost, 2026-12-10): the tile's own
 * − and + are the stepper, and a number box's spin buttons survived every CSS rule meant to hide
 * them in Edge, putting a second pair of arrows inside the first. The change handlers parse with
 * `Number()` and put an unreadable figure back.
 */
const STEPPER_INPUT =
  'w-full min-w-0 border-0 bg-transparent p-0 text-[14px] leading-[17px] font-semibold tabular-nums shadow-none outline-none focus:ring-0'
</script>

<template>
  <!-- STATUS STRIP: the run, the trigger state where a track would be, the chart's badges, its note. -->
  <div
    class="flex h-7 shrink-0 items-center gap-2 border-b border-slate-100 px-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
    data-chart-status-strip
  >
    <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold" :class="runLook.label">
      <span class="h-[7px] w-[7px] shrink-0 rounded-full" :class="[runLook.dot, props.runTone === 'busy' ? 'animate-pulse' : '']"></span>
      <span>{{ props.runLabel }}</span>
    </span>
    <span
      v-if="props.triggerState"
      class="inline-flex shrink-0 items-center rounded-md px-1.5 py-px font-mono text-[11.5px] font-semibold tabular-nums"
      :class="[triggerLook.label, triggerLook.badge]"
      role="status"
      :title="props.triggerState.detail"
      >{{ props.triggerState.state }}</span
    >
    <span
      v-for="flag in props.flags"
      :key="flag.key"
      class="shrink-0 rounded px-1.5 py-px text-[11px] font-medium"
      :class="FLAG[flag.tone]"
      :title="flag.detail"
      >{{ flag.label }}</span
    >
    <span class="min-w-0 flex-1"></span>
    <span v-if="props.notes" class="min-w-0 shrink truncate font-mono text-[11.5px]" :title="props.notes" data-scope-notes>{{ props.notes }}</span>
  </div>

  <!-- TOOLBAR -->
  <div class="flex min-h-[44px] shrink-0 items-start gap-1.5 px-2.5 py-[7px] text-xs text-neutral-500 dark:text-neutral-400">
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-scope-steppers>
      <StepperTile
        v-if="!xy"
        compact
        class="w-[148px] shrink-0"
        label="Time/div"
        tone="orange"
        :display="timeFormat(timePerDivisionS)"
        :ladder="timeRungs"
        :value="timePerDivisionS"
        :format="timeFormat"
        title="The timebase — the record is ten divisions of it. The Acquire panel holds the same control and its Autoscale."
        @step="stepTime"
        @pick="pickTime"
      />
      <StepperTile
        compact
        class="w-[132px] shrink-0"
        label="V/div"
        tone="violet"
        :display="voltFormat(voltsPerDivision)"
        :ladder="VOLTS_PER_DIVISION_LADDER"
        :value="voltsPerDivision"
        :format="voltFormat"
        title="How many volts one vertical division is worth. The Vertical panel holds the same control and its Autoscale."
        @step="stepVolts"
        @pick="pickVolts"
      />
      <StepperTile
        v-if="!xy"
        compact
        class="w-[132px] shrink-0"
        label="Centre (V)"
        tone="violet"
        title="Where the middle of the graticule sits. The buttons move it one division."
        @step="stepCentre"
      >
        <input
          :value="drafts.show('centre', voltOffsetV)"
          type="text"
          inputmode="decimal"
          :class="STEPPER_INPUT"
          :style="{ color: 'var(--kind-violet-chip-fg)' }"
          aria-label="Centre in volts"
          @input="drafts.type('centre', $event)"
          @change="drafts.end('centre'); onCentreChange($event)"
          @blur="drafts.end('centre')"
        />
      </StepperTile>
      <StepperTile
        compact
        class="w-[132px] shrink-0"
        :class="props.triggerLevelBlocked ? 'opacity-50' : ''"
        label="Trig level (V)"
        tone="red"
        :title="
          props.triggerLevelBlocked ??
          'The trigger level. The buttons move it a tenth of a division; drag the dashed line on the chart, or type a figure.'
        "
        @step="stepTrigger"
      >
        <input
          :value="drafts.show('trigger', triggerLevelV)"
          type="text"
          inputmode="decimal"
          :disabled="!!props.triggerLevelBlocked"
          :class="STEPPER_INPUT"
          :style="{ color: 'var(--kind-red-chip-fg)' }"
          aria-label="Trigger level in volts"
          @input="drafts.type('trigger', $event)"
          @change="drafts.end('trigger'); onTriggerChange($event)"
          @blur="drafts.end('trigger')"
        />
      </StepperTile>
    </div>

    <div class="flex h-[36px] shrink-0 items-center gap-1.5">
      <div class="inline-flex h-[30px] rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700" role="radiogroup" aria-label="Chart view">
        <button
          v-for="option in SCOPE_VIEWS_OFFERED"
          :key="option.value"
          type="button"
          role="radio"
          class="rounded-md px-2.5 text-[12.5px] font-medium"
          :class="
            chartView === option.value
              ? 'bg-[var(--surface-control)] font-semibold text-blue-700 shadow-sm dark:text-blue-300'
              : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
          "
          :aria-checked="chartView === option.value"
          :title="option.title"
          @click="chartView = option.value"
        >
          {{ option.label }}
        </button>
      </div>

      <!-- The two cursor pairs, the Cursors section's own buttons. -->
      <template v-if="!xy">
        <button
          type="button"
          class="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border transition"
          :class="cursors.timeOn ? 'btn-action' : 'btn-toggle-off'"
          :aria-pressed="cursors.timeOn"
          aria-label="Time cursors"
          title="Time cursors — two vertical lines reading the time between them. While they are on, the readings are of the stretch between them."
          @click="toggleTimeCursors"
        >
          <ScopeToggleIcon name="cursorTime" :size="16" />
        </button>
        <button
          type="button"
          class="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border transition"
          :class="cursors.voltOn ? 'btn-action' : 'btn-toggle-off'"
          :aria-pressed="cursors.voltOn"
          aria-label="Level cursors"
          title="Level cursors — two horizontal lines reading the level difference between them."
          @click="toggleLevelCursors"
        >
          <ScopeToggleIcon name="cursorLevel" :size="16" />
        </button>
      </template>

      <button
        type="button"
        class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold hover:brightness-95"
        :style="{ backgroundColor: 'var(--kind-violet-chip-bg)', color: 'var(--kind-violet-chip-fg)' }"
        title="Fits both axes to the record on screen: the time window to the whole record, the V/div and centre to the trace inside it."
        @click="emit('autofit')"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 20 20 4M14 4h6v6M10 20H4v-6" />
        </svg>
        Autofit
      </button>

      <ChartZoomControls
        v-if="!xy"
        icons
        :zoomed="props.zoomed"
        :can-go-back="props.canGoBack"
        reset-title="Back to the time and level window the panels set."
        apply-title="Write this window into the time window and the vertical: V/div and centre."
        @back="emit('back')"
        @apply="emit('apply')"
        @reset="emit('reset')"
      />

      <ToolbarPopover label="View" role="menu" :width="280">
        <template #button="{ open, toggle }">
          <button
            type="button"
            class="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200"
            :class="open ? 'border-neutral-300 bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800' : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800'"
            :aria-expanded="open"
            aria-haspopup="menu"
            title="How the trace is drawn, what is shown with it, persistence and the cursors' style and mode."
            @click="toggle"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
            View
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </template>
        <div class="flex flex-col p-1.5" data-scope-view-menu>
          <template v-if="!xy">
            <div :class="MENU_HEAD">Drawing</div>
            <div class="px-2.5 py-1.5">
              <span :class="SEG" role="radiogroup" aria-label="Drawing">
                <button
                  v-for="option in SCOPE_DRAWINGS"
                  :key="option.value"
                  type="button"
                  role="radio"
                  :aria-checked="drawing === option.value"
                  :class="[segClass(drawing === option.value), drawing === option.value && !drawingInForce ? 'opacity-50' : '']"
                  :title="
                    drawing === option.value && !drawingInForce
                      ? `${option.label} — lines for now: this window is wide enough that the analyzer is sending both extremes of each column. Zoom in until every sample is drawn.`
                      : `${option.label} — ${option.title}`
                  "
                  @click="drawing = option.value"
                >
                  {{ option.label }}
                </button>
              </span>
            </div>

            <div :class="MENU_HEAD">Show</div>
            <ToggleSwitch v-model="showTriggerLevel">Trigger level</ToggleSwitch>
            <ToggleSwitch v-model="showResidual">Residual</ToggleSwitch>
            <ToggleSwitch v-model="thickLines">Thick lines</ToggleSwitch>
            <ToggleSwitch v-model="showDataPoints">Show data points</ToggleSwitch>
          </template>

          <div :class="MENU_HEAD">Persistence</div>
          <div class="flex items-center gap-2 px-2.5 py-1.5">
            <span :class="SEG" role="radiogroup" aria-label="Persistence">
              <button
                v-for="option in SCOPE_PERSISTENCE_OPTIONS"
                :key="option.value"
                type="button"
                role="radio"
                :aria-checked="persistence === option.value"
                :class="segClass(persistence === option.value)"
                :title="option.label"
                @click="persistence = option.value"
              >
                {{ option.shortLabel }}
              </button>
            </span>
            <button
              v-if="persistence !== 'Off'"
              type="button"
              class="text-[11.5px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
              title="Throws away what has been accumulated and starts again from the next record."
              @click="emit('clearPersistence')"
            >
              Clear
            </button>
          </div>
          <p v-if="persistence !== 'Off'" class="px-2.5 pb-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            {{ intensityMode }} · {{ intensityPalette }} — colour in the Display panel.
          </p>

          <template v-if="!xy">
            <div :class="MENU_HEAD">Cursors</div>
            <div class="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
              <span :class="SEG" role="radiogroup" aria-label="Cursor style">
                <button
                  v-for="option in SCOPE_CURSOR_STYLES"
                  :key="option.value"
                  type="button"
                  role="radio"
                  :aria-checked="cursorStyle === option.value"
                  :class="segClass(cursorStyle === option.value)"
                  :title="option.title"
                  @click="cursorStyle = option.value"
                >
                  {{ option.label }}
                </button>
              </span>
              <span :class="SEG" role="radiogroup" aria-label="Cursor mode">
                <button
                  v-for="option in SCOPE_CURSOR_MODES"
                  :key="option.value"
                  type="button"
                  role="radio"
                  :aria-checked="cursors.mode === option.value"
                  :class="segClass(cursors.mode === option.value)"
                  :title="option.title"
                  @click="setCursorMode(option.value)"
                >
                  {{ option.label }}
                </button>
              </span>
            </div>
          </template>
        </div>
      </ToolbarPopover>

      <ExpandToggle :target="props.expandTarget ?? null" />
    </div>
  </div>

  <!-- LEGEND ROW: the channels drawn, the two math channels, the selected readings, stored captures. -->
  <div class="flex min-h-[36px] shrink-0 flex-wrap items-center gap-1.5 px-2.5 pb-1.5" data-scope-legend>
    <span class="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400 dark:text-neutral-500">Show</span>
    <!-- The THD sweep legend's L and R (Joost, 2026-12-10): a button each, filled in the trace's own
         colour when drawn, the letter in that colour when not -- the chip row's own height, where
         ChannelPair's segment track stood a dozen pixels taller than everything beside it. A
         channel that is not being captured is disabled and says where to turn it on. -->
    <template v-for="ch in LEGEND_CHANNELS" :key="ch.key">
    <LineStylePicker
      :label="ch.line.label"
      :color="ch.line.color"
      :dash="undefined"
      dash-name="solid"
      colour-only
      :overridden="ch.line.overridden"
      @change="changeLine(ch.line.role, { color: $event.color })"
      @reset="setOverride(ch.line.role, null)"
    />
    <button
      type="button"
      class="flex h-[28px] w-[30px] shrink-0 items-center justify-center rounded-md border text-[12px] font-bold disabled:cursor-not-allowed disabled:opacity-40"
      :style="channelLit(ch.key) ? { backgroundColor: ch.ink, borderColor: ch.ink, color: '#ffffff' } : { color: ch.ink }"
      :class="channelLit(ch.key) ? '' : 'border-neutral-200 dark:border-neutral-700'"
      :disabled="!props.captured[ch.key]"
      :aria-pressed="channelLit(ch.key)"
      :aria-label="`Draw ${ch.name.toLowerCase()}`"
      :title="
        props.captured[ch.key]
          ? `Draws the ${ch.name.toLowerCase()} input's trace. Which inputs are captured is Acquire ▸ Channels.`
          : `Not being captured — tick ${ch.letter} under Acquire ▸ Channels.`
      "
      data-scope-channel
      @click="ch.key === 'left' ? (showLeft = !showLeft) : (showRight = !showRight)"
    >
      {{ ch.letter }}
    </button>
    </template>
    <span v-for="chip in mathChips" :key="chip.slot" :class="[CHIP, chip.on ? CHIP_ON : CHIP_OFF, 'gap-0 pl-1']">
      <LineStylePicker
        :label="chip.line.label"
        :color="chip.line.color"
        :dash="chip.line.dash"
        :dash-name="chip.line.dashName"
        :overridden="chip.line.overridden"
        @change="changeLine(chip.line.role, $event)"
        @reset="setOverride(chip.line.role, null)"
      />
      <button
        type="button"
        class="ml-1 h-full"
        :title="`Math ${chip.slot}: ${chip.on ? chip.text : 'no trace'}. Opens the Math panel to choose the operation and its inputs.`"
        @click="emit('openMath', chip.slot)"
      >
        Math {{ chip.slot }} · {{ chip.text }}
      </button>
    </span>
    <span v-if="residualLines.length > 0" :class="[CHIP, CHIP_ON, 'gap-0 pl-1']">
      <LineStylePicker
        v-for="line in residualLines"
        :key="line.role"
        :label="line.label"
        :color="line.color"
        :dash="line.dash"
        :dash-name="line.dashName"
        :overridden="line.overridden"
        @change="changeLine(line.role, $event)"
        @reset="setOverride(line.role, null)"
      />
      <button
        type="button"
        class="ml-1 h-full"
        aria-pressed="true"
        title="The THD residual: each trace with its fundamental taken out. Hide it."
        @click="showResidual = false"
      >
        Residual
      </button>
    </span>

    <template v-if="props.rows.length > 0">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <span
        v-for="row in props.rows"
        :key="row.key"
        class="group inline-flex h-[28px] shrink-0 items-center gap-1.5 rounded-lg border border-l-[3px] border-neutral-200 pl-2 pr-1 dark:border-neutral-700"
        :style="{ borderLeftColor: rowInk(row) }"
        :title="`${row.sourceLabel} · ${row.title}`"
        data-scope-reading
      >
        <span class="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">{{ row.label }}</span>
        <span class="font-mono text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ row.text }}</span>
        <button
          type="button"
          class="px-0.5 text-[11px] text-neutral-300 hover:text-red-500 dark:text-neutral-600"
          :aria-label="`Take ${row.label} on ${row.sourceLabel} off`"
          title="Take this reading off. Only this source — the same measurement on the other input stays."
          @click="remove(row.key)"
        >
          ✕
        </button>
      </span>
    </template>
    <button
      type="button"
      class="inline-flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-300 text-neutral-500 hover:bg-neutral-50 dark:border-neutral-600 dark:hover:bg-neutral-800"
      aria-label="Add or remove measurements"
      title="Add or remove measurements… The full table, with statistics, is the drawer's Selected measurements tab."
      @click="emit('pickMeasurements')"
    >
      +
    </button>

    <template v-if="historyChips.length > 0">
      <span class="mx-1 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" aria-hidden="true"></span>
      <span v-for="chip in historyChips" :key="chip.id" :class="[CHIP, chip.visible ? CHIP_ON : CHIP_OFF, 'max-w-[240px] gap-0 pl-1']">
        <LineStylePicker
          v-if="chip.visible"
          :label="chip.name"
          :color="chip.ink"
          :dash="undefined"
          dash-name="solid"
          colour-only
          :overridden="chip.overridden"
          @change="changeLine(chip.key, { color: $event.color })"
          @reset="setOverride(chip.key, null)"
        />
        <button
          type="button"
          class="ml-1 h-full min-w-0 truncate"
          :aria-pressed="chip.visible"
          :title="`${chip.name} — a stored capture drawn under the live one. ${chip.visible ? 'Hide' : 'Show'} it; History in the drawer adds and removes them.`"
          @click="setOverlayVisible(chip.id, !chip.visible)"
        >
          {{ chip.name }}
        </button>
      </span>
    </template>
  </div>
</template>
