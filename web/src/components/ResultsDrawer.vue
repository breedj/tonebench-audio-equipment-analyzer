<script setup lang="ts">
/**
 * The results drawer under the chart (narrow design step 3; docs/design/Narrow design/HANDOVER.md
 * §2.7, board "Results drawer · how it works"). A docked card at the foot of the icon-rail frame's
 * chart column that shares the height with the chart card: a grip, a 38 px tab strip, and one tab's
 * body. The rules — the four states, how tall it may be, what a press does — are in
 * layout/resultsDrawer.ts; this draws them.
 *
 * <p><b>Every tab stays mounted.</b> A tab's body is hidden with `v-show`, never unmounted, for the
 * frame's own reason: the spectrogram's history is collected by the mounted chart, a half-typed
 * note is in its box, and the panels App.vue holds refs into must not be rebuilt by a tab switch.</p>
 *
 * <p><b>The chart makes room</b> without being told: the chart's fit (useResultChartHeight) reserves
 * whatever follows it in the column, and observes this element, so a drag here is a resize there.
 * The cap is read off the plot — see `drawerCapPx`.</p>
 *
 * <p>The drawer's tab, open state and height are remembered per measurement kind on the frame's
 * configuration document (useRailPins); being maximised is not, a page reopened maximised hiding the
 * chart it is a page of.</p>
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import DrawerTabHost from './DrawerTabHost.vue'
import { useProjects } from '../composables/useProjects'
import { useRailPins } from '../composables/useRailPins'
import { useDrawerRequest } from '../composables/useDrawerRequest'
import {
  DEFAULT_DRAWER_HEIGHT_PX,
  DRAWER_COLLAPSED_PX,
  DRAWER_KEY_STEP_PX,
  clampDrawerHeight,
  drawerCapPx,
  drawerTabPressed,
  drawerToggled,
  drawnDrawerHeight,
  heightFromGripDrag,
  normaliseDrawer,
  type DrawerState,
  type DrawerTabSpec,
} from '../layout/resultsDrawer'

const props = defineProps<{
  tabs: readonly DrawerTabSpec[]
  /** Per tab: a count drawn as a mono badge, `'dot'` for the green "has something" dot, or nothing. */
  badges?: Record<string, number | 'dot' | null | undefined>
}>()

const { types, currentTypeId } = useProjects()
const currentKind = computed(() => types.value.find((type) => type.id === currentTypeId.value)?.kind ?? null)

const { load, drawerFor, setDrawer } = useRailPins()
void load()

/** The tabs the strip shows. Every tab's body is mounted, a hidden one's included. */
const offered = computed(() => props.tabs.filter((tab) => !tab.hidden))
const state = computed<DrawerState>(() => normaliseDrawer(drawerFor(currentKind.value), props.tabs))
const maximised = ref(false)
/** The height mid-drag; null when no drag is in flight. */
const dragging = ref<number | null>(null)

function apply(next: DrawerState) {
  if (!next.open) maximised.value = false
  void setDrawer(currentKind.value, { tab: next.tab, open: next.open, heightPx: next.heightPx })
}

// ---- the cap: what the plot can spare -----------------------------------------------------------
const root = ref<HTMLElement | null>(null)
const capPx = ref(DEFAULT_DRAWER_HEIGHT_PX * 2)
let observer: ResizeObserver | null = null
let observedPlot: HTMLElement | null = null

/** The chart this drawer shares its column with: its plot box, which the fit marks. */
function plotElement(): HTMLElement | null {
  return root.value?.closest('[data-rail-chart-column]')?.querySelector<HTMLElement>('[data-fit-plot]') ?? null
}

let observedCard: Element | null = null

function measureCap() {
  const el = root.value
  const plot = plotElement()
  const column = el?.parentElement
  if (!el || !plot || !column) return
  if (plot !== observedPlot) {
    if (observedPlot) observer?.unobserve(observedPlot)
    observedPlot = plot
    observer?.observe(plot)
  }
  // The chart card as a whole: a toolbar that wraps changes it without the plot moving, once the
  // plot is at its floor.
  const card = Array.from(column.children).find((child) => child.contains(plot)) ?? null
  if (card !== observedCard) {
    if (observedCard) observer?.unobserve(observedCard)
    observedCard = card
    if (card) observer?.observe(card)
  }
  // Whatever the column overflows by comes off as well: with the plot held at its floor, nothing
  // else in the column can give way.
  const overflow = Math.max(0, column.scrollHeight - column.clientHeight)
  capPx.value = drawerCapPx(el.getBoundingClientRect().height, plot.getBoundingClientRect().height) - overflow
}

const drawnPx = computed(() => {
  if (dragging.value !== null) return dragging.value
  return drawnDrawerHeight(state.value, maximised.value, capPx.value)
})

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => measureCap())
    if (root.value) observer.observe(root.value)
  }
  requestAnimationFrame(measureCap)
})

onBeforeUnmount(() => {
  endDrag()
  observer?.disconnect()
  observer = null
})

// ---- tabs ---------------------------------------------------------------------------------------
const activeTab = computed(() => state.value.tab)

function pressTab(id: string) {
  apply(drawerTabPressed(state.value, id))
}

function toggle() {
  apply(drawerToggled(state.value))
}

function toggleMaximised() {
  if (!state.value.open) {
    apply({ ...state.value, open: true })
    maximised.value = true
    return
  }
  maximised.value = !maximised.value
}

/** Opens the drawer on one tab — what turning an extra view on in the View menu asks for. */
function openTab(id: string) {
  if (!offered.value.some((tab) => tab.id === id)) return
  apply({ ...state.value, tab: id, open: true })
}

defineExpose({ openTab })

// A view switched on in the View menu: its tab appears on the next render, so the open waits for it.
const { request } = useDrawerRequest()
watch(request, (next) => {
  if (next) void nextTick(() => openTab(next.tab))
})

/** Left/right arrows move between tabs, the tablist pattern; Home and End go to either end. */
function onTabKeydown(event: KeyboardEvent, index: number) {
  const count = offered.value.length
  let next = -1
  if (event.key === 'ArrowRight') next = (index + 1) % count
  else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = count - 1
  if (next < 0) return
  event.preventDefault()
  const id = offered.value[next]!.id
  apply({ ...state.value, tab: id })
  document.getElementById(`drawer-tab-${id}`)?.focus()
}

/** Each tab's tool area in the strip, handed to that tab's panels so they can put their header tools there. */
const toolEls = reactive<Record<string, HTMLElement | null>>({})

// A tab that stops being offered (its view switched off in the View menu) while it is the one open
// leaves the drawer on the first tab — normaliseDrawer does that on read; nothing to write.
watch(
  () => offered.value.map((tab) => tab.id).join(','),
  () => requestAnimationFrame(measureCap),
)

// ---- the grip -----------------------------------------------------------------------------------
let dragStartY = 0
let dragStartHeight = 0
let dragCap = 0
let pointerId: number | null = null
let collapseOnRelease = false
const grip = ref<HTMLElement | null>(null)

function onGripDown(event: PointerEvent) {
  if (event.button !== 0) return
  event.preventDefault()
  measureCap()
  dragStartY = event.clientY
  dragStartHeight = drawnPx.value
  // Taken once, at the start: the plot shrinks as the drawer grows, so the cap measured mid-drag
  // would be the cap of a layout the drag itself is changing.
  dragCap = capPx.value
  pointerId = event.pointerId
  collapseOnRelease = false
  dragging.value = dragStartHeight
  // Capture keeps the moves coming when the pointer leaves the 8 px grip; where it is refused the
  // document listeners below still carry the drag, so a refusal must not abort it.
  try {
    grip.value?.setPointerCapture?.(event.pointerId)
  } catch {
    // See above.
  }
  document.addEventListener('pointermove', onGripMove)
  document.addEventListener('pointerup', onGripUp)
  document.addEventListener('pointercancel', onGripCancel)
}

function onGripMove(event: PointerEvent) {
  if (pointerId === null) return
  // A collapsed drawer dragged upward opens from its strip; the remembered height is not used,
  // since the pointer is now saying how tall it should be.
  const start = state.value.open ? dragStartHeight : DRAWER_COLLAPSED_PX
  const landed = heightFromGripDrag(start, event.clientY - dragStartY, dragCap)
  collapseOnRelease = landed.collapse
  dragging.value = landed.collapse ? DRAWER_COLLAPSED_PX : landed.heightPx
}

function endDrag() {
  if (pointerId === null) return
  try {
    grip.value?.releasePointerCapture?.(pointerId)
  } catch {
    // Never captured: see onGripDown.
  }
  pointerId = null
  document.removeEventListener('pointermove', onGripMove)
  document.removeEventListener('pointerup', onGripUp)
  document.removeEventListener('pointercancel', onGripCancel)
}

function onGripUp() {
  const landed = dragging.value
  endDrag()
  dragging.value = null
  maximised.value = false
  if (landed === null) return
  if (collapseOnRelease) {
    if (state.value.open) apply({ ...state.value, open: false })
    return
  }
  // A press that never moved changes nothing — it is not "set the height to what it already is".
  if (Math.abs(landed - dragStartHeight) < 2 && state.value.open) return
  apply({ ...state.value, open: true, heightPx: landed })
}

function onGripCancel() {
  endDrag()
  dragging.value = null
}

function onGripKeydown(event: KeyboardEvent) {
  const step = event.key === 'ArrowUp' ? DRAWER_KEY_STEP_PX : event.key === 'ArrowDown' ? -DRAWER_KEY_STEP_PX : 0
  if (step !== 0) {
    event.preventDefault()
    measureCap()
    const from = state.value.open ? drawnPx.value : DRAWER_COLLAPSED_PX
    maximised.value = false
    apply({ ...state.value, open: true, heightPx: clampDrawerHeight(from + step, capPx.value) })
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    toggle()
  }
}

const gripTitle = 'Drag to resize the results. Double-click to maximise, and again to restore.'
</script>

<template>
  <section
    ref="root"
    data-results-drawer
    aria-label="Results"
    class="panel-surface flex flex-col overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800"
    :style="{ height: `${drawnPx}px` }"
  >
    <div
      ref="grip"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize results"
      :aria-valuenow="drawnPx"
      tabindex="0"
      :title="gripTitle"
      class="group/grip flex h-2 shrink-0 cursor-row-resize touch-none items-center justify-center focus-visible:outline-none"
      @pointerdown="onGripDown"
      @dblclick.prevent="toggleMaximised"
      @keydown="onGripKeydown"
    >
      <span
        class="h-1 w-10 rounded-sm bg-neutral-300 group-hover/grip:bg-neutral-400 group-focus-visible/grip:bg-blue-500 dark:bg-neutral-700 dark:group-hover/grip:bg-neutral-500"
      />
    </div>

    <div class="flex h-[38px] shrink-0 items-center gap-0.5 pl-1 pr-1.5">
      <div role="tablist" aria-label="Results" class="flex min-w-0 items-center gap-0.5 overflow-x-auto">
        <button
          v-for="(tab, index) in offered"
          :id="`drawer-tab-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="state.open && activeTab === tab.id"
          :aria-controls="`drawer-panel-${tab.id}`"
          :tabindex="activeTab === tab.id ? 0 : -1"
          class="inline-flex h-[38px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-[12.5px] whitespace-nowrap"
          :class="
            state.open && activeTab === tab.id
              ? 'font-semibold text-neutral-900 dark:text-neutral-100'
              : 'border-transparent font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
          "
          :style="state.open && activeTab === tab.id ? { borderBottomColor: tab.ink } : undefined"
          @click="pressTab(tab.id)"
          @keydown="onTabKeydown($event, index)"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            :stroke="tab.ink"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path v-for="(d, i) in tab.paths" :key="i" :d="d" />
          </svg>
          {{ tab.label }}
          <span
            v-if="badges?.[tab.id] === 'dot'"
            class="h-1.5 w-1.5 rounded-full bg-green-600"
            :title="`${tab.label} has text`"
          />
          <span
            v-else-if="typeof badges?.[tab.id] === 'number'"
            class="rounded-full bg-neutral-100 px-[5px] font-mono text-[10.5px] font-normal text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
          >
            {{ badges?.[tab.id] }}
          </span>
        </button>
      </div>
      <span class="flex-1" />
      <!-- Each tab's own tools, filled by its first panel (layout/drawerTabContext.ts). All are in
           the DOM so a panel can teleport into its tab's before that tab has ever been shown. -->
      <span
        v-for="tab in tabs"
        v-show="state.open && activeTab === tab.id"
        :key="tab.id"
        :ref="(el) => (toolEls[tab.id] = el as HTMLElement | null)"
        class="mr-1.5 flex min-w-0 items-center gap-2"
      />
      <button
        type="button"
        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
        :aria-label="maximised && state.open ? 'Restore results' : 'Maximise results'"
        :title="maximised && state.open ? 'Restore the results to their own height' : 'Maximise results: everything but the chart\'s minimum height'"
        :aria-pressed="maximised && state.open"
        @click="toggleMaximised"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="maximised && state.open" d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
          <path v-else d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
      </button>
      <button
        type="button"
        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        :aria-expanded="state.open"
        :aria-label="state.open ? 'Close results' : 'Open results'"
        :title="state.open ? 'Close the results: the chart takes the height back' : 'Open the results'"
        @click="toggle"
      >
        <svg
          class="h-4 w-4 transition-transform duration-150"
          :class="{ 'rotate-180': !state.open }"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
    </div>

    <div
      v-for="tab in tabs"
      v-show="state.open && activeTab === tab.id"
      :id="`drawer-panel-${tab.id}`"
      :key="tab.id"
      role="tabpanel"
      :aria-labelledby="`drawer-tab-${tab.id}`"
      class="min-h-0 flex-1 overflow-y-auto border-t border-neutral-200 dark:border-neutral-800"
    >
      <DrawerTabHost :tools="toolEls[tab.id] ?? null">
        <slot :name="`tab-${tab.id}`" />
      </DrawerTabHost>
    </div>
  </section>
</template>
