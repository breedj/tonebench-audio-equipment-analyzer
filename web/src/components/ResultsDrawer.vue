<script setup lang="ts">
/**
 * The results drawer under the chart (narrow design step 3; docs/design/Narrow design/HANDOVER.md
 * §2.7, board "Results drawer · how it works"). A docked card at the foot of the icon-rail frame's
 * chart column: a 38 px tab strip and one tab's body, as tall as that body's content and never
 * taller than one view. The rules — what a press does — are in layout/resultsDrawer.ts; this draws
 * them.
 *
 * <p><b>It opens downward and the chart keeps its size</b> (Joost, 2026-12-09). The chart's fit
 * (useResultChartHeight) reserves only this drawer's closed strip, so pressing a tab adds the body
 * below and the chart column scrolls. The handover had the two share the height instead; that was
 * built first and changed on review.</p>
 *
 * <p><b>Every tab stays mounted.</b> A tab's body is hidden with `v-show`, never unmounted, for the
 * frame's own reason: the spectrogram's history is collected by the mounted chart, a half-typed
 * note is in its box, and the panels App.vue holds refs into must not be rebuilt by a tab switch.</p>
 *
 * <p>The drawer's tab and open state are remembered per measurement kind on the frame's
 * configuration document (useRailPins).</p>
 *
 * <p><b>A tab can be taken out of the drawer</b> (Joost, 2026-12-11; layout/dock.ts): dragged by its
 * tab, or moved from its own ⋯ menu, to a card of its own above the chart, between the chart and the
 * drawer, or below the drawer. The body is <b>teleported</b>, never remounted, so it keeps what it
 * holds; while it is out it has no tab in the strip. The two zones beside the drawer are this
 * component's own extra root nodes, so the drawer stays a direct child of the chart column, which
 * is how the chart's height fit finds it; the zone above the chart is the frame's.</p>
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import DrawerTabHost from './DrawerTabHost.vue'
import type { ResultsDrawerStored } from '../api/client'
import ToolbarPopover from './ToolbarPopover.vue'
import { useProjects } from '../composables/useProjects'
import { useRailPins } from '../composables/useRailPins'
import { useDrawerRequest } from '../composables/useDrawerRequest'
import {
  drawerTabPressed,
  drawerToggled,
  normaliseDrawer,
  orderedTabs,
  tabOrderAfterDrop,
  type DrawerState,
  type DrawerTabSpec,
} from '../layout/resultsDrawer'
import {
  CENTER_ZONES,
  ZONE_LABELS,
  docked,
  inZone,
  normaliseDock,
  tabKey,
  windowAllowedFor,
  zoneOf,
  type DockState,
  type DockZone,
} from '../layout/dock'
import { beginDockDrag, consumeDockDragClick, dockDragKey, dockDragMode, dockReorderIndex, liveDock } from '../layout/dockDrag'
import {
  claimPanelWindows,
  closePanelWindow,
  onPanelWindowClosed,
  openPanelWindow,
  panelWindowMount,
} from '../layout/panelWindows'

const props = defineProps<{
  tabs: readonly DrawerTabSpec[]
  /** Per tab: a count drawn as a mono badge, `'dot'` for the green "has something" dot, or nothing. */
  badges?: Record<string, number | 'dot' | null | undefined>
}>()

const { types, currentTypeId } = useProjects()
const currentKind = computed(() => types.value.find((type) => type.id === currentTypeId.value)?.kind ?? null)

const { load, drawerFor, setDrawer, dockFor, setDock } = useRailPins()
void load()

// ---- the dock: which tabs are out of the drawer, and where ------------------------------------
const dock = computed<DockState>(() => normaliseDock(dockFor(currentKind.value), props.tabs.map((tab) => tabKey(tab.id))))
// The rail's own entries (`item:` keys) share the stored map; the frame reads those itself.
// The frame draws the zone above the chart, and needs to know whether anything is in it: what is
// drawn, so a view switched off while it was up there does not leave an empty gap above the chart.
watch(
  [dock, () => props.tabs.map((tab) => tab.hidden === true)],
  ([next]) => {
    const hidden = new Set(props.tabs.filter((tab) => tab.hidden).map((tab) => tabKey(tab.id)))
    liveDock.value = Object.fromEntries(Object.entries(next).filter(([key]) => !hidden.has(key)))
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  liveDock.value = {}
})

function zoneOfTab(id: string): DockZone {
  return zoneOf(dock.value, tabKey(id))
}
/** A view the View menu has switched off: kept mounted at home, and drawn nowhere. */
function isHiddenView(id: string): boolean {
  return props.tabs.find((tab) => tab.id === id)?.hidden === true
}
/** The window a tab is drawn in, when its dock says `window` and that window is open. */
function windowOf(id: string): HTMLElement | null {
  return zoneOfTab(id) === 'window' && !isHiddenView(id) ? panelWindowMount(tabKey(id)) : null
}
/**
 * At home: in the drawer. A tab whose window is not open — after a reload, which closes them all —
 * is drawn at home too, with the strip offering to reopen it, rather than not at all. So is a view
 * switched off in the View menu wherever it was moved to: at home it is a hidden tab, mounted and
 * drawn nowhere, and its card or window comes back when the view does — its window meanwhile saying
 * why it is empty.
 */
function isHome(id: string): boolean {
  const zone = zoneOfTab(id)
  return zone === 'home' || isHiddenView(id) || (zone === 'window' && windowOf(id) === null)
}
function inWindow(id: string): boolean {
  return windowOf(id) !== null
}
/** The browser window a tab is drawn in, handed to its panels (composables/usePanelHost.ts). */
function hostOf(id: string): Window {
  return windowOf(id)?.ownerDocument.defaultView ?? window
}
function orderOf(id: string): number {
  return Math.max(0, inZone(dock.value, zoneOfTab(id)).indexOf(tabKey(id)))
}

/** Where a tab's body is teleported: its zone's element or its window, or (disabled) its own place in the drawer. */
function targetOf(id: string): string | HTMLElement {
  const win = windowOf(id)
  if (win) return win
  const zone = zoneOfTab(id)
  return `[data-dock-zone="${zone === 'home' || zone === 'window' ? 'center-mid' : zone}"]`
}

/** Shown in the strip for a moment when the browser refused to open a window. */
const windowRefused = ref<string | null>(null)

/**
 * One tab moved. Into a window, the window is opened first — from the gesture that asked for it,
 * the only thing a pop-up blocker lets through — and the dock is written only if it opened. Out of
 * one, the window is closed. Brought back home, the drawer opens on it: that is where the reader
 * just put it.
 */
function moveTab(id: string, zone: DockZone) {
  const tab = props.tabs.find((t) => t.id === id)
  const key = tabKey(id)
  if (zone === 'window') {
    if (!tab || !windowAllowedFor(key)) return
    if (!openPanelWindow(key, tab.label)) {
      windowRefused.value = `The browser blocked the ${tab.label} window. Allow pop-ups for this page and try again.`
      setTimeout(() => (windowRefused.value = null), 6000)
      return
    }
    if (zoneOfTab(id) !== 'window') void setDock(currentKind.value, docked(dock.value, key, 'window'), 'tab:')
    return
  }
  if (zone === zoneOfTab(id) && !(zone === 'home' && zoneOfTab(id) === 'window')) return
  const wasWindow = zoneOfTab(id) === 'window'
  void setDock(currentKind.value, docked(dock.value, key, zone), 'tab:')
  if (wasWindow) closePanelWindow(key)
  if (zone === 'home') apply({ ...state.value, tab: id, open: true })
}

/**
 * A drag from a tab, or from a card's grip. Over the strip it reorders the tabs (a card dropped
 * there comes home at that place); anywhere else the guide offers the places a panel can go
 * (layout/dockDrag.ts). The drag carries the tab's name and icon, and a picture of the strip, for
 * the guide and the label following the pointer.
 */
function startTabDrag(id: string, event: PointerEvent) {
  const tab = props.tabs.find((t) => t.id === id)
  beginDockDrag(tabKey(id), event, (zone) => moveTab(id, zone), {
    allowWindow: windowAllowedFor(tabKey(id)),
    meta: tab
      ? { label: tab.label, paths: tab.paths, ink: tab.ink, strip: offered.value.map((t) => ({ id: t.id, dragged: t.id === id })) }
      : undefined,
    strip: { el: () => stripEl.value, onReorder: (index) => dropInStrip(id, index) },
  })
}

// ---- the tab order: dragged along the strip (Joost, 2026-12-11) --------------------------------
const stripEl = ref<HTMLElement | null>(null)
/** The order the tabs were dragged into, as stored for this kind; null is the screen's own. */
const storedOrder = computed(() => drawerFor(currentKind.value)?.order ?? null)
/** Every tab, hidden ones included, in the stored order. */
const orderedAll = computed(() => orderedTabs(props.tabs, storedOrder.value))

/** A tab dropped on the strip at `index` of the tabs it shows: moved there, and brought home first if it was out. */
function dropInStrip(id: string, index: number) {
  const order = tabOrderAfterDrop(
    orderedAll.value.map((t) => t.id),
    offered.value.map((t) => t.id),
    id,
    index,
  )
  const wasOut = !isHome(id)
  if (wasOut) moveTab(id, 'home')
  void setDrawer(currentKind.value, { ...currentStored(), ...(wasOut ? { tab: id, open: true } : {}), order })
}

/** The stored drawer as it stands, so a write of one field keeps the others. */
function currentStored(): ResultsDrawerStored {
  const stored = drawerFor(currentKind.value)
  return { tab: state.value.tab, open: state.value.open, heightPx: 0, order: stored?.order ?? null }
}

/** The mark where a tab dragged along the strip will land: a bar before tab `index`, or after the last. */
function stripMark(index: number): Record<string, string> {
  if (dockDragMode.value !== 'reorder' || dockReorderIndex.value === null) return {}
  if (dockReorderIndex.value === index) return { boxShadow: 'inset 3px 0 0 #2563eb' }
  if (index === offered.value.length - 1 && dockReorderIndex.value === offered.value.length) return { boxShadow: 'inset -3px 0 0 #2563eb' }
  return {}
}

// ---- windows: what this screen draws in them, and what to offer back after a reload ------------
let claimedKeys: string[] = []
watch(
  () => props.tabs.filter((tab) => inWindow(tab.id)).map((tab) => tabKey(tab.id)),
  (keys) => {
    claimPanelWindows(keys, claimedKeys)
    claimedKeys = keys
  },
  { immediate: true },
)

/** The bench closed a window itself: the panel comes back to the drawer, where it can be found. */
const stopClosedWatch = onPanelWindowClosed((key) => {
  const id = key.startsWith('tab:') ? key.slice(4) : null
  if (id && zoneOfTab(id) === 'window') void setDock(currentKind.value, docked(dock.value, key, 'home'), 'tab:')
})
onBeforeUnmount(() => {
  stopClosedWatch()
  claimPanelWindows([], claimedKeys)
  claimedKeys = []
})

/** Tabs this screen puts in a window whose window is not open: one click reopens the first. */
const toReopen = computed(() => props.tabs.filter((tab) => zoneOfTab(tab.id) === 'window' && !tab.hidden && !inWindow(tab.id)))
function reopenNext() {
  const tab = toReopen.value[0]
  if (tab) moveTab(tab.id, 'window')
}

// A zone takes room only while something is in it: the drop targets are the dock guide's, which
// floats over the page, so starting a drag moves nothing (DockGuide.vue says why that matters).
/** Whether anything is drawn in a zone: a view switched off is not, though it keeps its place there. */
const drawnIn = (zone: DockZone) => props.tabs.some((tab) => !tab.hidden && zoneOfTab(tab.id) === zone)
const midShown = computed(() => drawnIn('center-mid'))
const bottomShown = computed(() => drawnIn('center-bottom'))

/** The tabs the strip shows, in the order dragged into: offered by the screen, and not moved out. Every tab's body is mounted. */
const offered = computed(() => orderedAll.value.filter((tab) => !tab.hidden && isHome(tab.id)))
const state = computed<DrawerState>(() =>
  normaliseDrawer(
    drawerFor(currentKind.value),
    props.tabs.map((tab) => (isHome(tab.id) ? tab : { ...tab, hidden: true })),
  ),
)

function apply(next: DrawerState) {
  // 0 is the stored document's "default": the height is no longer chosen, the content decides it.
  // The order goes with it, every write sending the whole of this kind's drawer.
  void setDrawer(currentKind.value, { tab: next.tab, open: next.open, heightPx: 0, order: drawerFor(currentKind.value)?.order ?? null })
}

// ---- one view: the most the drawer may be ---------------------------------------------------------
const root = ref<HTMLElement | null>(null)
const viewPx = ref(560)
let observer: ResizeObserver | null = null

function measureView() {
  const column = root.value?.parentElement
  if (column) viewPx.value = column.clientHeight
}

onMounted(() => {
  measureView()
  const column = root.value?.parentElement
  if (column && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measureView)
    observer.observe(column)
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

// ---- tabs ---------------------------------------------------------------------------------------
const activeTab = computed(() => state.value.tab)

function pressTab(id: string) {
  if (consumeDockDragClick()) return
  apply(drawerTabPressed(state.value, id))
}

function toggle() {
  apply(drawerToggled(state.value))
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
/** The same, in the header of the card a tab is drawn in while it is out of the drawer. */
const cardToolEls = reactive<Record<string, HTMLElement | null>>({})

function toolsOf(id: string): HTMLElement | null {
  return (isHome(id) ? toolEls[id] : cardToolEls[id]) ?? null
}

/** The places a card's ⋯ menu offers: every zone it is not in, a window where the tab can be one. */
function movesFor(id: string): DockZone[] {
  const here = zoneOfTab(id)
  const zones: DockZone[] = ['home', ...CENTER_ZONES]
  if (windowAllowedFor(tabKey(id))) zones.push('window')
  return zones.filter((zone) => zone !== here)
}

</script>

<template>
  <!-- Between the chart and the drawer: a tab moved out lands here (layout/dock.ts). An extra root
       rather than a wrapper, so the drawer below stays a direct child of the chart column. -->
  <div v-show="midShown" data-dock-zone="center-mid" class="flex shrink-0 flex-col gap-3" />
  <section
    ref="root"
    data-results-drawer
    aria-label="Results"
    class="panel-surface flex flex-col overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800"
    :style="{ maxHeight: `${viewPx}px` }"
  >
    <div class="flex h-[38px] shrink-0 items-center gap-0.5 pl-1 pr-1.5">
      <div ref="stripEl" role="tablist" aria-label="Results" class="flex min-w-0 items-center gap-0.5 overflow-x-auto">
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
          :style="{
            ...(state.open && activeTab === tab.id ? { borderBottomColor: tab.ink } : {}),
            ...(dockDragKey === tabKey(tab.id) ? { opacity: '0.45' } : {}),
            ...stripMark(index),
          }"
          :aria-label="tab.label"
          :data-dragging="dockDragKey === tabKey(tab.id) ? '' : undefined"
          title="Drag along the strip to reorder the tabs, or off it to put this panel elsewhere"
          @click="pressTab(tab.id)"
          @pointerdown="startTabDrag(tab.id, $event)"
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
      <span v-if="windowRefused" class="mr-2 truncate text-[12px] text-amber-700 dark:text-amber-400" :title="windowRefused">{{ windowRefused }}</span>
      <button
        v-if="toReopen.length > 0"
        type="button"
        class="mr-1.5 inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-blue-300 px-2 text-[12px] font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-400/60 dark:text-blue-300 dark:hover:bg-blue-400/10"
        :title="`These panels were in windows of their own before the page was reloaded: ${toReopen.map((t) => t.label).join(', ')}. A browser opens one window per click.`"
        @click="reopenNext"
      >
        Reopen {{ toReopen[0]!.label }} window<template v-if="toReopen.length > 1"> (+{{ toReopen.length - 1 }})</template>
      </button>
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
        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        :aria-expanded="state.open"
        :aria-label="state.open ? 'Close results' : 'Open results'"
        :title="state.open ? 'Close the results' : 'Open the results'"
        @click="toggle"
      >
        <svg
          class="h-4 w-4 transition-transform duration-150"
          :class="{ 'rotate-180': state.open }"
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

    <!-- Every tab's body, at home or teleported out to its card (layout/dock.ts). One element in
         both places, only its classes changing, so moving a tab never remounts what is in it. -->
    <!-- `defer` only for a tab that is out: its target may be a zone rendered after it. A tab at home
         mounts in place at once — deferred, its body (and every teleport target inside it, the sweep
         chart's #sweep-readings-host among them) would not exist yet when a sibling's own teleport
         looked for it, and Vue mounts such a teleport's content nowhere and then fails on every
         update of it (found 2026-12-11 as two or three errors on every measurement switch). -->
    <Teleport v-for="tab in tabs" :key="tab.id" :defer="!isHome(tab.id)" :to="targetOf(tab.id)" :disabled="isHome(tab.id)">
      <div
        v-show="isHome(tab.id) ? state.open && activeTab === tab.id : true"
        :id="`drawer-panel-${tab.id}`"
        :role="isHome(tab.id) ? 'tabpanel' : 'region'"
        :aria-labelledby="isHome(tab.id) ? `drawer-tab-${tab.id}` : undefined"
        :aria-label="isHome(tab.id) ? undefined : tab.label"
        :data-docked-tab="isHome(tab.id) ? undefined : tab.id"
        :class="
          isHome(tab.id)
            ? 'min-h-0 flex-auto overflow-y-auto border-t border-neutral-200 dark:border-neutral-800'
            : inWindow(tab.id)
              ? 'panel-surface flex min-h-0 flex-1 flex-col rounded-xl border border-neutral-200 dark:border-neutral-800'
              : 'panel-surface flex shrink-0 flex-col rounded-xl border border-neutral-200 dark:border-neutral-800'
        "
        :style="isHome(tab.id) ? undefined : { order: String(orderOf(tab.id)) }"
      >
        <!-- The card's header while the tab is out: drag it back by the grip, or move it from ⋯. -->
        <div v-show="!isHome(tab.id)" class="flex h-[38px] shrink-0 items-center gap-1.5 border-b border-neutral-200 pl-1 pr-1.5 dark:border-neutral-800">
          <button
            v-if="!inWindow(tab.id)"
            type="button"
            class="flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
            :aria-label="`Move ${tab.label}`"
            title="Drag to move this panel: above or below the chart, or back onto the tabs"
            @pointerdown="startTabDrag(tab.id, $event)"
          >
            <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true">
              <circle cx="1.6" cy="2" r="1.1" /><circle cx="6.4" cy="2" r="1.1" />
              <circle cx="1.6" cy="7" r="1.1" /><circle cx="6.4" cy="7" r="1.1" />
              <circle cx="1.6" cy="12" r="1.1" /><circle cx="6.4" cy="12" r="1.1" />
            </svg>
          </button>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" :stroke="tab.ink" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path v-for="(d, i) in tab.paths" :key="i" :d="d" />
          </svg>
          <span class="text-[12.5px] font-semibold text-neutral-900 dark:text-neutral-100">{{ tab.label }}</span>
          <span class="flex-1" />
          <span :ref="(el) => (cardToolEls[tab.id] = el as HTMLElement | null)" class="mr-1 flex min-w-0 items-center gap-2" />
          <ToolbarPopover :label="`Move ${tab.label}`" role="menu" :width="230">
            <template #button="{ toggle, open }">
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                :aria-expanded="open"
                :aria-label="`Move ${tab.label} to…`"
                title="Move this panel"
                @click="toggle"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
                </svg>
              </button>
            </template>
            <template #default="{ close }">
              <div class="flex flex-col p-1">
                <button
                  v-for="zone in movesFor(tab.id)"
                  :key="zone"
                  type="button"
                  role="menuitem"
                  class="rounded-lg px-2.5 py-1.5 text-left text-[13px] text-neutral-800 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800"
                  @click="close(); moveTab(tab.id, zone)"
                >
                  {{ ZONE_LABELS[zone] }}
                </button>
              </div>
            </template>
          </ToolbarPopover>
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            :aria-label="`Put ${tab.label} back on the tabs`"
            title="Back to the tabs"
            @click="moveTab(tab.id, 'home')"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div :class="inWindow(tab.id) ? 'min-h-0 flex-1 overflow-y-auto' : 'contents'">
          <DrawerTabHost :tools="toolsOf(tab.id)" :host="hostOf(tab.id)">
            <slot :name="`tab-${tab.id}`" />
          </DrawerTabHost>
        </div>
      </div>
    </Teleport>

  </section>
  <!-- Below the drawer: the last place a tab can be moved to in the column. -->
  <div v-show="bottomShown" data-dock-zone="center-bottom" class="flex shrink-0 flex-col gap-3" />
</template>
