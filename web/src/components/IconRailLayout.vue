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
import { zoneOccupied } from '../layout/dock'
import { liveDock } from '../layout/dockDrag'

const props = defineProps<{ items: readonly RailItemSpec[] }>()

const { types, currentTypeId } = useProjects()
const currentKind = computed(() => types.value.find((type) => type.id === currentTypeId.value)?.kind ?? null)

const { load, pinsFor, setPins, shortcutModifier } = useRailPins()
void load()

const ordered = computed(() => railItemsInOrder(props.items))
/** The fly-out. Session state only: a panel left floating is not something to come back to. */
const open = ref<string | null>(null)
const pinned = computed(() => normalisePins(pinsFor(currentKind.value), props.items))
const state = computed<RailState>(() => ({ open: open.value, pinned: pinned.value }))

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

function hostOf(id: string): HTMLElement | null {
  return column.value?.querySelector<HTMLElement>(`[data-rail-item="${CSS.escape(id)}"]`) ?? null
}

/**
 * A pinned panel's button scrolls the column to it and outlines it for a moment: the panel is
 * already on screen, so "show me that panel" is the one thing the press can usefully mean.
 */
function reveal(id: string) {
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
  const wasPinned = pinned.value.includes(id)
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
  if (pinned.value.includes(id)) reveal(id)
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

// ---- dragging pinned panels into a new order -----------------------------------------------
// CollapsibleSection's grip arms the drag (it shows wherever the panel sits under a
// `data-panel-rail` marker, which the column carries); the column catches the events as they bubble
// and reorders the pin list, which is also the stored order. A host that is not pinned is never a
// source or a target.
let dragging: string | null = null
let marked: HTMLElement | null = null

function pinnedHostUnder(event: DragEvent): HTMLElement | null {
  const target = event.target
  if (!(target instanceof Element)) return null
  const host = target.closest<HTMLElement>('[data-rail-item]')
  const id = host?.dataset.railItem
  return host && id && pinned.value.includes(id) && column.value?.contains(host) ? host : null
}

function markOf(host: HTMLElement): HTMLElement {
  // The section, not the host: the host's inset shadow would be painted under the section's own
  // background and never seen.
  return host.querySelector<HTMLElement>('[data-panel-id]') ?? host
}

function unmark() {
  marked?.classList.remove('panel-drop-before', 'panel-drop-after')
  marked = null
}

function onDragStart(event: DragEvent) {
  const host = pinnedHostUnder(event)
  dragging = host?.dataset.railItem ?? null
  if (!dragging || !host) return
  event.dataTransfer?.setData('text/plain', dragging)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  host.classList.add('panel-dragging')
}

function onDragOver(event: DragEvent) {
  if (!dragging) return
  const host = pinnedHostUnder(event)
  if (!host || host.dataset.railItem === dragging) {
    unmark()
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const box = host.getBoundingClientRect()
  const after = event.clientY > box.top + box.height / 2
  const mark = markOf(host)
  if (marked !== mark) unmark()
  marked = mark
  mark.classList.toggle('panel-drop-before', !after)
  mark.classList.toggle('panel-drop-after', after)
}

function onDrop(event: DragEvent) {
  if (!dragging) return
  const host = pinnedHostUnder(event)
  const over = host?.dataset.railItem
  unmark()
  if (!host || !over || over === dragging) return
  event.preventDefault()
  const box = host.getBoundingClientRect()
  const after = event.clientY > box.top + box.height / 2
  void setPins(currentKind.value, panelOrderAfterDrop(pinned.value, dragging, over, after))
}

function onDragEnd() {
  column.value?.querySelector('.panel-dragging')?.classList.remove('panel-dragging')
  unmark()
  dragging = null
}

const flyoutLeft = computed(() => flyoutLeftPx(pinned.value.length))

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
      :class="pinned.length > 0 ? '' : '-ml-3'"
      :style="{ width: pinned.length > 0 ? `${PANEL_COLUMN_WIDTH_PX}px` : '0px' }"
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
      >
        <slot :name="`item-${item.id}`" />
      </RailItemHost>
      <p
        v-if="pinned.length > 0"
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
      <!-- Above the chart: where a results-drawer tab lands when it is moved up (layout/dock.ts).
           The chart's fit reserves it like anything else above the chart, and watches it. -->
      <div v-show="topZoneShown" data-dock-zone="center-top" class="flex flex-col gap-3" />
      <slot />
    </div>
    <!-- Where a dragged results-drawer tab can be dropped (layout/dock.ts), over everything. -->
    <DockGuide />
  </div>
</template>
