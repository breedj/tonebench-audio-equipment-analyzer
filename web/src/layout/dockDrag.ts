import { ref } from 'vue'
import { EMPTY_DOCK, guideTargets, guideZoneForKey, windowAllowedFor, zoneOf, type DockState, type DockZone } from './dock'

/**
 * The drag that takes a drawer tab out to another place (layout/dock.ts) or to another place in the
 * tab strip, and what the frame needs to know of the dock while it is not the component that owns it.
 *
 * <p><b>Pointer events with capture, not HTML drag and drop.</b> A captured pointer keeps
 * reporting while it is outside the browser window, which is the gesture "open it in a window of its
 * own" — and a pointer-up is a user gesture, the only thing a pop-up blocker accepts. HTML drag and
 * drop reports neither.</p>
 *
 * <p><b>Two modes, by where the pointer is</b> (Joost, 2026-12-11). Over the tab strip the drag
 * reorders the tabs, with a mark where the tab will land; anywhere else the guide (DockGuide.vue)
 * shows where the panel can go. Leaving the strip is the whole of switching: there is no handle or
 * modifier to learn.</p>
 *
 * <p><b>The keyboard finishes a drag too</b>: the number printed on a guide row drops there, W into
 * a window, Esc cancels. Taken in the capture phase and marked handled, so the Esc that cancels a
 * drag is not also the Esc that closes a rail fly-out.</p>
 *
 * <p>Module-level, like the frame's other stores: the drawer starts the drag, the frame draws the
 * guide and the zone above the chart.</p>
 */

/** The panel being dragged, once the pointer has moved far enough to mean it. */
export const dockDragKey = ref<string | null>(null)
/** The drop target under the pointer, or null. `window` while the pointer is outside the page. */
export const dockHoverZone = ref<DockZone | null>(null)
/** Where the pointer is, for the label that follows it. */
export const dockDragPos = ref<{ x: number; y: number } | null>(null)
/** `reorder` while the pointer is over the tab strip, `dock` anywhere else. */
export const dockDragMode = ref<'reorder' | 'dock'>('dock')
/** Over the strip: where the dragged tab would land, as an index into the tabs the strip shows. */
export const dockReorderIndex = ref<number | null>(null)

/** What the guide and the label following the pointer say about the panel being dragged. */
export interface DockDragMeta {
  label: string
  paths: readonly string[]
  ink: string
  /** The tab strip as it stands, for the guide's picture of it: one entry per tab, the dragged one marked. */
  strip?: readonly { id: string; dragged: boolean }[]
}
export const dockDragMeta = ref<DockDragMeta | null>(null)

/**
 * The open screen's dock, as the drawer has normalised it: the frame reads it to decide whether
 * the zone above the chart takes any room, and the guide where the dragged panel is now.
 */
export const liveDock = ref<DockState>(EMPTY_DOCK)

/** How far the pointer moves before a press on a tab becomes a drag. */
export const DOCK_DRAG_THRESHOLD_PX = 6
/** How far above and below the strip still counts as over it: a hand is never quite level. */
export const STRIP_SLOP_PX = 14

let swallowClick = false

/**
 * True once after a drag: the click the browser delivers on releasing a captured pointer must not
 * also press the tab it started on.
 */
export function consumeDockDragClick(): boolean {
  const was = swallowClick
  swallowClick = false
  return was
}

/** Whether a point is outside the page — what a drop into a window of its own is. */
export function outsideViewport(x: number, y: number, width: number, height: number): boolean {
  return x < 0 || y < 0 || x >= width || y >= height
}

/**
 * The insertion index a pointer at `x` gives among tabs whose left and right edges are listed in
 * order: before the first tab whose middle is right of the pointer, or after the last.
 */
export function insertionIndex(edges: readonly { left: number; right: number }[], x: number): number {
  const i = edges.findIndex((edge) => x < (edge.left + edge.right) / 2)
  return i === -1 ? edges.length : i
}

export interface DockDragOptions {
  /** Whether the panel may go into a window of its own (layout/dock.ts, windowAllowedFor). */
  allowWindow?: boolean
  meta?: DockDragMeta
  /**
   * The tab strip, when the drag can land in it: `el` is the strip and `onReorder` receives the
   * insertion index among the tabs it shows.
   */
  strip?: { el: () => HTMLElement | null; onReorder: (index: number) => void }
}

/**
 * Starts watching a press on a dock source. Nothing happens until the pointer has moved
 * {@link DOCK_DRAG_THRESHOLD_PX}; then the drag runs in one of its two modes until it is released
 * (dropping on the guide row or strip place under the pointer), finished from the keyboard, or
 * cancelled with Esc.
 */
export function beginDockDrag(panelKey: string, event: PointerEvent, onDrop: (zone: DockZone) => void, options: DockDragOptions = {}): void {
  if (event.button !== 0) return
  const source = event.currentTarget as HTMLElement | null
  if (!source) return
  const startX = event.clientX
  const startY = event.clientY
  const pointerId = event.pointerId
  const allowWindow = options.allowWindow ?? windowAllowedFor(panelKey)
  try {
    source.setPointerCapture(pointerId)
  } catch {
    // A synthetic event has no pointer to capture; the drag still works while it stays on the page.
  }

  const doc = source.ownerDocument
  const view = doc.defaultView ?? window

  const overStrip = (x: number, y: number): boolean => {
    const strip = options.strip?.el()
    if (!strip) return false
    const box = strip.getBoundingClientRect()
    return x >= box.left && x <= box.right && y >= box.top - STRIP_SLOP_PX && y <= box.bottom + STRIP_SLOP_PX
  }
  const stripIndex = (x: number): number => {
    const strip = options.strip?.el()
    const tabs = strip ? Array.from(strip.querySelectorAll<HTMLElement>('[role="tab"]')) : []
    return insertionIndex(
      tabs.map((tab) => tab.getBoundingClientRect()),
      x,
    )
  }
  const hit = (x: number, y: number): DockZone | null => {
    if (allowWindow && outsideViewport(x, y, view.innerWidth, view.innerHeight)) return 'window'
    const target = doc.elementFromPoint(x, y)?.closest<HTMLElement>('[data-dock-drop]')
    return (target?.dataset.dockDrop as DockZone | undefined) ?? null
  }

  const track = (x: number, y: number) => {
    dockDragPos.value = { x, y }
    if (overStrip(x, y)) {
      dockDragMode.value = 'reorder'
      dockReorderIndex.value = stripIndex(x)
      dockHoverZone.value = null
    } else {
      dockDragMode.value = 'dock'
      dockReorderIndex.value = null
      dockHoverZone.value = hit(x, y)
    }
  }

  let finished = false
  const finish = (drop: { zone: DockZone } | { index: number } | null) => {
    if (finished) return
    finished = true
    source.removeEventListener('pointermove', move)
    source.removeEventListener('pointerup', up)
    source.removeEventListener('pointercancel', cancel)
    view.removeEventListener('keydown', onKey, true)
    try {
      source.releasePointerCapture(pointerId)
    } catch {
      // Already released, or never captured.
    }
    const dragged = dockDragKey.value !== null
    dockDragKey.value = null
    dockHoverZone.value = null
    dockDragPos.value = null
    dockDragMode.value = 'dock'
    dockReorderIndex.value = null
    dockDragMeta.value = null
    if (dragged) {
      swallowClick = true
      // The click follows the pointer-up in the same task, if it comes at all (a release outside the
      // source sends none) — so the flag must not outlive it and eat the next real press.
      setTimeout(() => {
        swallowClick = false
      }, 0)
    }
    if (!drop) return
    if ('index' in drop) options.strip?.onReorder(drop.index)
    else onDrop(drop.zone)
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    if (dockDragKey.value === null) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < DOCK_DRAG_THRESHOLD_PX) return
      dockDragKey.value = panelKey
      dockDragMeta.value = options.meta ?? null
    }
    track(e.clientX, e.clientY)
  }

  function up(e: PointerEvent) {
    if (e.pointerId !== pointerId) return
    if (dockDragKey.value === null) return finish(null)
    track(e.clientX, e.clientY)
    if (dockDragMode.value === 'reorder' && dockReorderIndex.value !== null) return finish({ index: dockReorderIndex.value })
    const zone = dockHoverZone.value
    finish(zone ? { zone } : null)
  }

  function cancel(e: PointerEvent) {
    if (e.pointerId === pointerId) finish(null)
  }

  function onKey(e: KeyboardEvent) {
    if (dockDragKey.value === null) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      finish(null)
      return
    }
    const zone = guideZoneForKey(guideTargets(zoneOf(liveDock.value, panelKey), allowWindow), e.key)
    if (!zone) return
    e.preventDefault()
    e.stopPropagation()
    finish({ zone })
  }

  source.addEventListener('pointermove', move)
  source.addEventListener('pointerup', up)
  source.addEventListener('pointercancel', cancel)
  view.addEventListener('keydown', onKey, true)
}
