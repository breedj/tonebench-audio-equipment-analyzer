<script setup lang="ts">
/**
 * The narrow-design measurement frame (docs/design/Narrow design/HANDOVER.md, 2026-12): one 64 px
 * icon rail where the old MeasurementLayout had two permanent side columns, a docked column of pinned panels
 * that the chart makes room for, and the chart column taking everything else. A panel opens as a
 * 300 px fly-out over the chart, or is pinned into the column; several pins stack, top first. The
 * rules are in layout/iconRail.ts; this component draws them.
 *
 * <p>The FFT screen was the first to use it (2026-12-08); since 2026-12-09 every screen does,
 * and MeasurementLayout is gone. A screen passes its rail items and one named slot per item
 * (<code>#item-&lt;id&gt;</code>); the default slot is the chart column.</p>
 *
 * <p><b>The frame fills the view and does not scroll; its three columns do.</b> <code>&lt;main&gt;</code>
 * scrolls on every other screen, but a fly-out has to stay beside the chart whatever is scrolled,
 * and the docked column has to scroll on its own when its stack is taller than the window. So the
 * frame takes the height left under the measurement bar — inline `flex: 1 1 0`, which outranks
 * main's `[&>*]:shrink-0` — and the rail, the column and the chart column each carry their own
 * overflow. useResultChartHeight fits the chart to that column: it adds every scroll offset between
 * the chart and <code>&lt;main&gt;</code>, and observes the column marked
 * <code>data-rail-chart-column</code>, whose width a pin changes without <code>&lt;main&gt;</code>
 * moving.</p>
 */
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import IconRail from './IconRail.vue'
import RailItemHost from './RailItemHost.vue'
import SimulatorHint from './SimulatorHint.vue'
import DockGuide from './DockGuide.vue'
import { useProjects } from '../composables/useProjects'
import { useRailPins } from '../composables/useRailPins'
import { panelOrderAfterDrop } from '../panels/panelOrder'
import {
  PANEL_COLUMN_WIDTH_PX,
  flyoutLeftPx,
  normalisePins,
  pinnedOn,
  placementOf,
  railFlyoutClosed,
  railItemForShortcut,
  railItemPressed,
  railItemsInOrder,
  railPinToggled,
  type RailItemSpec,
  type RailState,
} from '../layout/iconRail'
import { RAIL_ITEM_REGISTRY_KEY, createRailItemContext, type RailItemContext } from '../layout/railItemContext'
import { docked, itemKey, normaliseDock, windowAllowedFor, zoneOccupied, zoneOf, type DockState } from '../layout/dock'
import { liveDock } from '../layout/dockDrag'
import {
  claimPanelWindows,
  closePanelWindow,
  onPanelWindowClosed,
  openPanelWindow,
  panelWindowMount,
} from '../layout/panelWindows'

const props = defineProps<{ items: readonly RailItemSpec[] }>()

const { types, currentTypeId } = useProjects()
const currentKind = computed(() => types.value.find((type) => type.id === currentTypeId.value)?.kind ?? null)

const { load, pinsFor, setPins, shortcutModifier, dockFor, setDock } = useRailPins()
void load()

const ordered = computed(() => railItemsInOrder(props.items))
/** The fly-out. Session state only: a panel left floating is not something to come back to. */
const open = ref<string | null>(null)
const pinned = computed(() => normalisePins(pinsFor(currentKind.value), props.items))

/**
 * Where the rail's panels are other than the left column (Joost, 2026-12-11; layout/dock.ts):
 * `right` for a pinned panel on the right of the chart, `window` for one in a window of its own.
 * Stored beside the drawer's tabs, under `item:` keys this component alone writes.
 */
const itemDock = computed<DockState>(() => normaliseDock(dockFor(currentKind.value), props.items.map((item) => itemKey(item.id))))
const zoneOfItem = (id: string) => zoneOf(itemDock.value, itemKey(id))
const right = computed(() => props.items.filter((item) => zoneOfItem(item.id) === 'right').map((item) => item.id))
/** In a window that is open; one whose window is not open is drawn where it would be otherwise. */
const windowed = computed(() =>
  props.items.filter((item) => zoneOfItem(item.id) === 'window' && panelWindowMount(itemKey(item.id)) !== null).map((item) => item.id),
)
const state = computed<RailState>(() => ({ open: open.value, pinned: pinned.value, right: right.value, windowed: windowed.value }))
const leftPinned = computed(() => pinnedOn(state.value, 'left'))
const rightPinned = computed(() => pinnedOn(state.value, 'right'))

const rightColumn = ref<HTMLElement | null>(null)

/** Where a panel's body is teleported: the right-hand column, its window, or nowhere (drawn in place). */
function targetOf(id: string): HTMLElement | null {
  const placement = placementOf(state.value, id)
  if (placement === 'pinned-right') return rightColumn.value
  if (placement === 'window') return panelWindowMount(itemKey(id))
  return null
}

function writeItemDock(next: DockState) {
  void setDock(currentKind.value, next, 'item:')
}

function toggleSide(id: string) {
  writeItemDock(docked(itemDock.value, itemKey(id), zoneOfItem(id) === 'right' ? 'home' : 'right'))
}

/** Shown above the chart for a moment when the browser refused a window. */
const windowRefused = ref<string | null>(null)

/** Into a window of its own, from the click that asked — or back out of one, into the left column. */
function toggleWindow(id: string) {
  const key = itemKey(id)
  const item = props.items.find((it) => it.id === id)
  if (!item || !windowAllowedFor(key)) return
  if (windowed.value.includes(id)) {
    writeItemDock(docked(itemDock.value, key, 'home'))
    closePanelWindow(key)
    return
  }
  if (!openPanelWindow(key, item.title)) {
    windowRefused.value = `The browser blocked the ${item.title} window. Allow pop-ups for this page and try again.`
    window.setTimeout(() => (windowRefused.value = null), 6000)
    return
  }
  if (zoneOfItem(id) !== 'window') writeItemDock(docked(itemDock.value, key, 'window'))
  if (open.value === id) open.value = null
}

// What this screen draws in windows, and the bench closing one itself: that panel comes back.
let claimedKeys: string[] = []
watch(
  () => windowed.value.map(itemKey),
  (keys) => {
    claimPanelWindows(keys, claimedKeys)
    claimedKeys = keys
  },
  { immediate: true },
)
const stopClosedWatch = onPanelWindowClosed((key) => {
  const id = key.startsWith('item:') ? key.slice(5) : null
  if (id && zoneOfItem(id) === 'window') writeItemDock(docked(itemDock.value, key, 'home'))
})
onBeforeUnmount(() => {
  stopClosedWatch()
  claimPanelWindows([], claimedKeys)
  claimedKeys = []
})

/** Panels this screen puts in a window whose window is not open (after a reload): one click each. */
const toReopen = computed(() => props.items.filter((item) => zoneOfItem(item.id) === 'window' && !windowed.value.includes(item.id)))

/** Applies a transition: the fly-out locally, the pins through the stored document. */
function apply(next: RailState) {
  open.value = next.open
  const before = pinned.value
  if (next.pinned.length !== before.length || next.pinned.some((id, i) => id !== before[i])) {
    void setPins(currentKind.value, next.pinned)
  }
}

const column = ref<HTMLElement | null>(null)
const railHost = ref<InstanceType<typeof IconRail> | null>(null)

/** A panel's body, in whichever column it is drawn (or its window, which reveal then focuses). */
function hostOf(id: string): HTMLElement | null {
  const selector = `[data-rail-item-body="${CSS.escape(id)}"]`
  return column.value?.querySelector<HTMLElement>(selector) ?? rightColumn.value?.querySelector<HTMLElement>(selector) ?? null
}

/**
 * A pinned panel's button scrolls the column to it and outlines it for a moment: the panel is
 * already on screen, so "show me that panel" is the one thing the press can usefully mean.
 */
function reveal(id: string) {
  if (windowed.value.includes(id)) {
    panelWindowMount(itemKey(id))?.ownerDocument.defaultView?.focus()
    return
  }
  const el = hostOf(id)
  if (!el) return
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  const section = el.querySelector<HTMLElement>('[data-panel-id]') ?? el
  section.style.outline = '2px solid var(--kind-blue-chip-fg)'
  section.style.outlineOffset = '-2px'
  window.setTimeout(() => {
    section.style.outline = ''
    section.style.outlineOffset = ''
  }, 700)
}

function press(id: string) {
  const wasPinned = pinned.value.includes(id) || windowed.value.includes(id)
  apply(railItemPressed(state.value, id))
  if (wasPinned) reveal(id)
}

/**
 * Opens one item from outside the rail — a chip on the chart that names a panel (the oscilloscope's
 * Math chips). A press would close it again if it were already the fly-out, so only a closed item is
 * pressed; a pinned one is revealed, as its own button does.
 */
function openItem(id: string) {
  if (!props.items.some((item) => item.id === id)) return
  if (pinned.value.includes(id) || windowed.value.includes(id)) reveal(id)
  else if (open.value !== id) press(id)
}
defineExpose({ openItem })

function togglePin(id: string) {
  apply(railPinToggled(state.value, id))
}

function close() {
  apply(railFlyoutClosed(state.value))
}

/**
 * One context per item id, made on first asking and kept: a section's claim lives in it, so it must
 * not be rebuilt under a mounted section. Handed to each host, and through the registry to
 * RailItemPortal (layout/railItemContext.ts).
 */
const contexts = new Map<string, RailItemContext>()
function contextFor(id: string): RailItemContext {
  let context = contexts.get(id)
  if (!context) {
    context = createRailItemContext(
      computed(() => placementOf(state.value, id)),
      () => togglePin(id),
      close,
      {
        toggleSide: () => toggleSide(id),
        ...(windowAllowedFor(itemKey(id)) ? { toggleWindow: () => toggleWindow(id) } : {}),
      },
    )
    contexts.set(id, context)
  }
  return context
}
provide(RAIL_ITEM_REGISTRY_KEY, {
  contextFor: (id) => (props.items.some((item) => item.id === id) ? contextFor(id) : null),
})

// A measurement of another kind keeps its own pins; a fly-out does not carry across.
watch(currentKind, () => {
  open.value = null
})

/** An open modal dialog owns the keyboard and the pointer; the frame stays out of its way. */
function dialogOpen(): boolean {
  return document.querySelector('dialog[open]') !== null
}

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || dialogOpen()) return
  if (event.key === 'Escape') {
    if (open.value !== null) {
      event.preventDefault()
      close()
    }
    return
  }
  const id = railItemForShortcut(props.items, event, shortcutModifier.value)
  if (id === null) return
  event.preventDefault()
  press(id)
}

/**
 * A press anywhere that is not the fly-out or the rail closes the fly-out — the handover's "click
 * outside". Three places are not "outside" even though they are not inside the fly-out: an open
 * dialog (a panel's stimulus picker or filter editor is a child of the panel's own host, and its
 * backdrop is a press on the dialog element itself); anything outside the app root, which is where a
 * Teleport puts a popover such as StepperTile's 1-2-5 grid; and the rail, whose own buttons decide
 * what a press on them means.
 */
function onPointerDown(event: PointerEvent) {
  if (open.value === null) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('dialog')) return
  if (!document.getElementById('app')?.contains(target)) return
  if (target.closest('[data-rail-placement="flyout"]')) return
  if (railHost.value?.$el instanceof Element && railHost.value.$el.contains(target)) return
  close()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onPointerDown, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('pointerdown', onPointerDown, true)
})

// ---- dragging pinned panels into a new order, or across to the other column ------------------
// CollapsibleSection's grip arms the drag (it shows wherever the panel sits under a
// `data-panel-rail` marker, which both columns carry); the columns catch the events as they bubble
// and rewrite the pin list, which is also the stored order, and the side. A body that is not pinned
// is never a source or a target. The right column, empty, opens a drop strip for the length of a
// drag, so a first panel can be put there.
const dragging = ref<string | null>(null)
let marked: HTMLElement | null = null

function columnOf(el: Element | null): 'left' | 'right' | null {
  if (!el) return null
  if (rightColumn.value?.contains(el)) return 'right'
  if (column.value?.contains(el)) return 'left'
  return null
}

function pinnedBodyUnder(event: DragEvent): HTMLElement | null {
  const target = event.target
  if (!(target instanceof Element)) return null
  const body = target.closest<HTMLElement>('[data-rail-item-body]')
  const id = body?.dataset.railItemBody
  return body && id && pinned.value.includes(id) && columnOf(body) ? body : null
}

/**
 * Where a drop lands in the column under the pointer: before the first pinned panel whose middle is
 * below it, or after the last (2026-12-21).
 *
 * <p><b>Measured on the item's wrapper, never on the body.</b> A body is `display: contents`, which
 * has no box, so its `getBoundingClientRect()` is all zeros: the midpoint test read `clientY > 0`,
 * always true, and every drop landed <em>after</em> the panel under it — which is why no panel
 * could be put above the top one. And the panels are placed by CSS `order` (the pin list), not by
 * DOM order, so they are sorted by where they are on screen before the pointer is compared.</p>
 *
 * <p>From the pointer's height rather than from the panel under it, so a gap between two cards and
 * the space below the last also take a drop. Null over the dragged panel itself, which is no move,
 * and outside both columns.</p>
 */
function dropPlace(event: DragEvent): { body: HTMLElement; after: boolean } | null {
  const target = event.target instanceof Element ? event.target : null
  if (target?.closest(`[data-rail-item-body="${dragging.value}"]`)) return null
  const side = columnOf(target)
  const host = side === 'right' ? rightColumn.value : side === 'left' ? column.value : null
  if (!host) return null
  const placed = [...host.querySelectorAll<HTMLElement>('[data-rail-item-body]')]
    .filter((body) => {
      const id = body.dataset.railItemBody
      return !!id && id !== dragging.value && pinned.value.includes(id) && columnOf(body) === side
    })
    .map((body) => ({ body, box: boxOf(body) }))
    .filter((entry): entry is { body: HTMLElement; box: DOMRect } => entry.box !== null)
    .sort((a, b) => a.box.top - b.box.top)
  for (const { body, box } of placed) {
    if (event.clientY < box.top + box.height / 2) return { body, after: false }
  }
  const last = placed.at(-1)
  return last ? { body: last.body, after: true } : null
}

/** A body's on-screen box: its item wrapper's, the body itself having none. Null while hidden. */
function boxOf(body: HTMLElement): DOMRect | null {
  const wrapper = body.closest<HTMLElement>('[data-rail-item]') ?? body
  if (wrapper.getClientRects().length === 0) return null
  const box = wrapper.getBoundingClientRect()
  return box.height > 0 ? box : null
}

function markOf(body: HTMLElement): HTMLElement {
  // The section, not the body: the body's inset shadow would be painted under the section's own
  // background and never seen.
  return body.querySelector<HTMLElement>('[data-panel-id]') ?? body
}

function unmark() {
  marked?.classList.remove('panel-drop-before', 'panel-drop-after')
  marked = null
}

function onDragStart(event: DragEvent) {
  const body = pinnedBodyUnder(event)
  dragging.value = body?.dataset.railItemBody ?? null
  if (!dragging.value || !body) return
  event.dataTransfer?.setData('text/plain', dragging.value)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  body.classList.add('panel-dragging')
}

function onDragOver(event: DragEvent) {
  if (!dragging.value) return
  const place = dropPlace(event)
  if (!place) {
    unmark()
    // Over a column but not beside a panel (an empty one, or over the dragged panel itself):
    // still a drop, which puts a panel into an empty column.
    if (columnOf(event.target as Element | null)) event.preventDefault()
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const { body, after } = place
  const mark = markOf(body)
  if (marked !== mark) unmark()
  marked = mark
  mark.classList.toggle('panel-drop-before', !after)
  mark.classList.toggle('panel-drop-after', after)
}

function onDrop(event: DragEvent) {
  const id = dragging.value
  if (!id) return
  const place = dropPlace(event)
  const side = columnOf(place?.body ?? (event.target as Element | null))
  unmark()
  if (!side) return
  event.preventDefault()
  const over = place?.body.dataset.railItemBody
  const fromSide = zoneOfItem(id) === 'right' ? 'right' : 'left'
  if (side !== fromSide) writeItemDock(docked(itemDock.value, itemKey(id), side === 'right' ? 'right' : 'home'))
  if (over && over !== id) {
    void setPins(currentKind.value, panelOrderAfterDrop(pinned.value, id, over, place!.after))
  } else if (!over && side !== fromSide) {
    // Dropped on the column itself: the end of it, which in the one pin list is the end.
    void setPins(currentKind.value, [...pinned.value.filter((p) => p !== id), id])
  }
}

function onDragEnd() {
  for (const el of [column.value, rightColumn.value]) el?.querySelector('.panel-dragging')?.classList.remove('panel-dragging')
  unmark()
  dragging.value = null
}

const flyoutLeft = computed(() => flyoutLeftPx(leftPinned.value.length))
const rightShown = computed(() => rightPinned.value.length > 0 || dragging.value !== null)

/** The zone above the chart (layout/dock.ts) takes room only while a panel is in it. */
const topZoneShown = computed(() => zoneOccupied(liveDock.value, 'center-top'))
</script>

<template>
  <!-- `-ml-2` and the rail's `-mr-1`: 8 px of grey either side of the rail (RAIL_EDGE_GAP_PX). -->
  <div class="relative -ml-2 flex gap-3" style="flex: 1 1 0; min-height: 0">
    <IconRail ref="railHost" class="-mr-1" :items="items" :state="state" :modifier="shortcutModifier" @press="press" />

    <!-- The docked column, and the DOM home of EVERY panel whatever its placement — see
         RailItemHost. Static on purpose: a positioned column would become the fly-out's containing
         block and clip it to its own width, which is zero when nothing is pinned. `-ml-3` cancels
         the flex gap on that side while it is empty, so an empty column costs the chart nothing. -->
    <div
      ref="column"
      data-panel-rail="pinned"
      class="flex shrink-0 flex-col gap-3 overflow-y-auto overflow-x-hidden"
      :class="leftPinned.length > 0 ? '' : '-ml-3'"
      :style="{ width: leftPinned.length > 0 ? `${PANEL_COLUMN_WIDTH_PX}px` : '0px' }"
      @dragstart="onDragStart"
      @dragover="onDragOver"
      @drop="onDrop"
      @dragend="onDragEnd"
    >
      <RailItemHost
        v-for="item in ordered"
        :key="item.id"
        :item="item"
        :placement="placementOf(state, item.id)"
        :order="pinned.indexOf(item.id)"
        :flyout-left-px="flyoutLeft"
        :context="contextFor(item.id)"
        :target="targetOf(item.id)"
      >
        <slot :name="`item-${item.id}`" />
      </RailItemHost>
      <p
        v-if="leftPinned.length > 0"
        class="shrink-0 px-1 pb-1 text-[11px] leading-snug text-neutral-500 dark:text-neutral-400"
        style="order: 9999"
      >
        Pinned · the graph makes room · unpin to float it
      </p>
    </div>

    <!-- The gutter is kept for the scrollbar whether or not it shows: opening the results drawer makes
         the column scroll, and a chart that narrowed by a scrollbar as it did would not be "the chart
         stays the same size" (Joost, 2026-12-09). -->
    <div data-rail-chart-column class="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-gutter:stable] [&>*]:shrink-0">
      <SimulatorHint />
      <!-- A refused window, and panels whose windows a reload closed: one click reopens each. -->
      <div v-if="windowRefused || toReopen.length > 0" class="flex flex-wrap items-center gap-2 text-[12px]">
        <span v-if="windowRefused" class="text-amber-700 dark:text-amber-400">{{ windowRefused }}</span>
        <button
          v-for="item in toReopen"
          :key="item.id"
          type="button"
          class="inline-flex h-7 items-center rounded-lg border border-blue-300 px-2 font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-400/60 dark:text-blue-300 dark:hover:bg-blue-400/10"
          title="This panel was in a window of its own before the page was reloaded. A browser opens one window per click."
          @click="toggleWindow(item.id)"
        >
          Reopen {{ item.title }} window
        </button>
      </div>
      <!-- Above the chart: where a results-drawer tab lands when it is moved up (layout/dock.ts).
           The chart's fit reserves it like anything else above the chart, and watches it. -->
      <div v-show="topZoneShown" data-dock-zone="center-top" class="flex flex-col gap-3" />
      <slot />
    </div>

    <!-- The right-hand pinned column (Joost, 2026-12-11): the same 300 px and the same static
         positioning as the left one; the panels in it are teleported bodies, their hosts staying
         in the left column. Open for the length of a drag so a first panel can be dropped on it. -->
    <div
      v-show="rightShown"
      ref="rightColumn"
      data-panel-rail="pinned-right"
      class="flex shrink-0 flex-col gap-3 overflow-y-auto overflow-x-hidden"
      :style="{ width: `${PANEL_COLUMN_WIDTH_PX}px` }"
      @dragstart="onDragStart"
      @dragover="onDragOver"
      @drop="onDrop"
      @dragend="onDragEnd"
    >
      <p
        v-if="dragging !== null && rightPinned.length === 0"
        class="flex h-24 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-neutral-300 px-3 text-center text-[12.5px] text-neutral-500 dark:border-neutral-600 dark:text-neutral-400"
      >
        Drop here to pin it on the right
      </p>
    </div>
    <!-- Where a dragged results-drawer tab can be dropped (layout/dock.ts), over everything. -->
    <DockGuide />
  </div>
</template>
