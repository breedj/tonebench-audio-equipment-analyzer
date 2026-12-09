/**
 * The results drawer under the chart (narrow design step 3, docs/design/Narrow design/HANDOVER.md
 * §2.7): a docked card at the foot of the chart column, one tab open at a time. Nothing here floats
 * over the graph.
 *
 * <p>The rules are here, as plain functions over plain values, because vitest runs in the node
 * environment and nothing in a `.vue` is testable in this project. ResultsDrawer.vue draws them.</p>
 *
 * <p><b>It opens downward and the chart keeps its size</b> (Joost, 2026-12-09, a change to the
 * handover, which had the two share the height). The chart is fitted as if the drawer were always
 * closed — only the strip is reserved — so pressing a tab adds the drawer's body below the fold and
 * the chart column scrolls to reach it. That makes the drawer's height its own business: it is
 * dragged by a grip on its <em>bottom</em> edge, the one that moves, and there is no maximise, there
 * being no shared height left to give it.</p>
 */

/** The 38 px tab strip and the 8 px grip under it: what a closed drawer shows, and all the chart reserves. */
export const DRAWER_GRIP_PX = 8
export const DRAWER_STRIP_PX = 38
export const DRAWER_COLLAPSED_PX = DRAWER_GRIP_PX + DRAWER_STRIP_PX

/** The height a drawer opens at the first time on a page (the handover's figure). */
export const DEFAULT_DRAWER_HEIGHT_PX = 280

/** Below this an open drawer is a strip with a sliver of body; a drag that goes lower closes it. */
export const MIN_OPEN_DRAWER_PX = 120

/** The keyboard step on the grip, the chart grip's own figure. */
export const DRAWER_KEY_STEP_PX = 24

export interface DrawerTabSpec {
  id: string
  label: string
  /** The tab's 14 px line icon: SVG path data on a 24-unit grid, drawn in {@link ink}. */
  paths: readonly string[]
  /** The tab's colour: its icon and, while selected, its 2 px underline. A CSS colour. */
  ink: string
  /**
   * Not offered: no button in the strip and never the open tab, but its body stays mounted — a view
   * the View menu switched off keeps what it collected, the spectrogram's history above all.
   */
  hidden?: boolean
}

export interface DrawerState {
  /** The tab last opened, kept while closed so the next open returns to it. */
  tab: string
  open: boolean
  /** The height last chosen, in CSS pixels. Not clamped here: the clamp depends on the window. */
  heightPx: number
}

export interface StoredDrawer {
  tab?: string | null
  open?: boolean | null
  heightPx?: number | null
}

/**
 * A stored drawer read against the tabs this screen offers now. A tab that is not offered — one a
 * later build added, or a view the View menu has since switched off — falls back to the first tab,
 * and a height that is not a positive number to the default. Nothing stored opens nothing.
 */
export function normaliseDrawer(
  stored: StoredDrawer | null | undefined,
  allTabs: readonly { id: string; hidden?: boolean }[],
): DrawerState {
  const tabs = allTabs.filter((t) => !t.hidden)
  const first = tabs[0]?.id ?? ''
  const tab = stored?.tab && tabs.some((t) => t.id === stored.tab) ? stored.tab : first
  const heightPx =
    typeof stored?.heightPx === 'number' && Number.isFinite(stored.heightPx) && stored.heightPx > 0
      ? Math.round(stored.heightPx)
      : DEFAULT_DRAWER_HEIGHT_PX
  return { tab, open: stored?.open === true && tab !== '', heightPx }
}

/** A tab pressed: the open tab closes the drawer, any other tab opens on itself. */
export function drawerTabPressed(state: DrawerState, id: string): DrawerState {
  if (state.open && state.tab === id) return { ...state, open: false }
  return { ...state, tab: id, open: true }
}

/** The chevron: open on the tab last used, or close. */
export function drawerToggled(state: DrawerState): DrawerState {
  return { ...state, open: !state.open }
}

/**
 * The height a stored or dragged value is drawn at: between the open minimum and one view — the
 * chart column's own height. Taller than that and the drawer's body would scroll inside a column
 * that also scrolls, two scrollbars for one list.
 */
export function clampDrawerHeight(heightPx: number, viewPx: number): number {
  return Math.round(Math.min(Math.max(heightPx, MIN_OPEN_DRAWER_PX), Math.max(viewPx, MIN_OPEN_DRAWER_PX)))
}

/**
 * Where a drag on the bottom grip lands. Down makes the drawer taller. A drag that ends well below
 * the open minimum means "put it away" rather than "make it tiny", which is what the editor panels
 * this is modelled on do — so it reports `collapse` and leaves the remembered height where the drag
 * started.
 */
export function heightFromGripDrag(
  startHeightPx: number,
  deltaYPx: number,
  viewPx: number,
): { heightPx: number; collapse: boolean } {
  const wanted = startHeightPx + deltaYPx
  if (wanted < MIN_OPEN_DRAWER_PX / 2) return { heightPx: startHeightPx, collapse: true }
  return { heightPx: clampDrawerHeight(wanted, viewPx), collapse: false }
}

/** The height the drawer is drawn at. */
export function drawnDrawerHeight(state: DrawerState, viewPx: number): number {
  if (!state.open) return DRAWER_COLLAPSED_PX
  return clampDrawerHeight(state.heightPx, viewPx)
}

/** The icon paths of the standard tabs, the design's own (Lucide outlines, ISC licence). */
export const DRAWER_ICON = {
  annotations: ['M5 4h14v16H5z', 'M8 9h8', 'M8 13h8', 'M8 17h5'],
  notes: ['M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3', 'M13.5 7.5l3 3'],
  history: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M12 7v5l3 2'],
  spectrogram: ['M4 4h16v16H4z', 'M4 9h16', 'M4 14h16', 'M9 4v16', 'M14 4v16'],
  oscilloscope: ['M3 12h3l2-6 4 12 3-9 2 3h4'],
  harmonics: ['M5 20V8', 'M10 20V12', 'M15 20v-5', 'M20 20v-3'],
  peaks: ['M3 20h18', 'M6 20V10', 'M12 20V5', 'M18 20v-7'],
} as const
