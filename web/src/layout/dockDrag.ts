import { ref } from 'vue'
import { EMPTY_DOCK, type DockState, type DockZone } from './dock'

/**
 * The drag that takes a drawer tab out to another place (layout/dock.ts), and what the frame needs
 * to know of the dock while it is not the component that owns it.
 *
 * <p><b>Pointer events with capture, not HTML drag and drop.</b> A captured pointer keeps
 * reporting while it is outside the browser window, which is the gesture step 3 turns into "open it
 * in a window of its own" — and a pointer-up is a user gesture, the only thing a pop-up blocker
 * accepts. HTML drag and drop reports neither.</p>
 *
 * <p>Module-level, like the frame's other stores: the drawer starts the drag, while the zone above
 * the chart belongs to the frame (IconRailLayout.vue), and both draw a drop target while it runs.</p>
 */

/** The panel being dragged, once the pointer has moved far enough to mean it. */
export const dockDragKey = ref<string | null>(null)
/** The drop target under the pointer, or null. `window` while the pointer is outside the page. */
export const dockHoverZone = ref<DockZone | null>(null)
/**
 * The open screen's dock, as the drawer has normalised it: the frame reads it to decide whether
 * the zone above the chart takes any room.
 */
export const liveDock = ref<DockState>(EMPTY_DOCK)

/** How far the pointer moves before a press on a tab becomes a drag. */
export const DOCK_DRAG_THRESHOLD_PX = 6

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
 * Starts watching a press on a dock source. Nothing happens until the pointer has moved
 * {@link DOCK_DRAG_THRESHOLD_PX}; then the drop targets appear, and releasing over one calls
 * `onDrop` with its zone. `allowWindow` is step 3's: releasing outside the page drops into `window`.
 */
export function beginDockDrag(
  key: string,
  event: PointerEvent,
  onDrop: (zone: DockZone) => void,
  allowWindow = false,
): void {
  if (event.button !== 0) return
  const source = event.currentTarget as HTMLElement | null
  if (!source) return
  const startX = event.clientX
  const startY = event.clientY
  const pointerId = event.pointerId
  try {
    source.setPointerCapture(pointerId)
  } catch {
    // A synthetic event has no pointer to capture; the drag still works while it stays on the page.
  }

  const view = source.ownerDocument.defaultView ?? window
  const hit = (x: number, y: number): DockZone | null => {
    if (allowWindow && outsideViewport(x, y, view.innerWidth, view.innerHeight)) return 'window'
    const target = source.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>('[data-dock-drop]')
    return (target?.dataset.dockDrop as DockZone | undefined) ?? null
  }

  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    if (dockDragKey.value === null) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < DOCK_DRAG_THRESHOLD_PX) return
      dockDragKey.value = key
    }
    dockHoverZone.value = hit(e.clientX, e.clientY)
  }

  const end = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    source.removeEventListener('pointermove', move)
    source.removeEventListener('pointerup', end)
    source.removeEventListener('pointercancel', end)
    const dragged = dockDragKey.value !== null
    const zone = e.type === 'pointerup' && dragged ? hit(e.clientX, e.clientY) : null
    dockDragKey.value = null
    dockHoverZone.value = null
    if (dragged) {
      swallowClick = true
      // The click follows the pointer-up in the same task, if it comes at all (a release outside the
      // source sends none) — so the flag must not outlive it and eat the next real press.
      setTimeout(() => {
        swallowClick = false
      }, 0)
    }
    if (zone) onDrop(zone)
  }

  source.addEventListener('pointermove', move)
  source.addEventListener('pointerup', end)
  source.addEventListener('pointercancel', end)
}
