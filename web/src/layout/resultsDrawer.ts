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
 * the chart column scrolls to reach it.</p>
 *
 * <p><b>It is as tall as what the open tab holds</b> (Joost, 2026-12-09, replacing a grip on its
 * bottom edge that had to be dragged to fit each tab): a list of four annotations is four rows, a
 * pair of point previews is their height, and nothing is left to set. One view is the ceiling, the
 * body scrolling inside past it — a list longer than the screen would otherwise push the strip it
 * was opened from off the top. Every chart a tab holds has a fixed height of its own, which is what
 * lets the content decide.</p>
 */

/** The 38 px tab strip: what a closed drawer shows. */
export const DRAWER_STRIP_PX = 38
/** The closed drawer, its 1 px border above and below included: all the chart reserves. */
export const DRAWER_COLLAPSED_PX = DRAWER_STRIP_PX + 2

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
}

export interface StoredDrawer {
  tab?: string | null
  open?: boolean | null
  /** The order the tabs were dragged into, by id; absent or null is the screen's own order. */
  order?: readonly string[] | null
}

/**
 * A stored drawer read against the tabs this screen offers now. A tab that is not offered — one a
 * later build added, or a view the View menu has since switched off — falls back to the first tab.
 * Nothing stored opens nothing. A height an older build stored is not read: the content decides.
 */
export function normaliseDrawer(
  stored: StoredDrawer | null | undefined,
  allTabs: readonly { id: string; hidden?: boolean }[],
): DrawerState {
  const tabs = allTabs.filter((t) => !t.hidden)
  const first = tabs[0]?.id ?? ''
  const tab = stored?.tab && tabs.some((t) => t.id === stored.tab) ? stored.tab : first
  return { tab, open: stored?.open === true && tab !== '' }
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

/** The icon paths of the standard tabs, the design's own (Lucide outlines, ISC licence). */
export const DRAWER_ICON = {
  annotations: ['M5 4h14v16H5z', 'M8 9h8', 'M8 13h8', 'M8 17h5'],
  notes: ['M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3', 'M13.5 7.5l3 3'],
  history: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M12 7v5l3 2'],
  spectrogram: ['M4 4h16v16H4z', 'M4 9h16', 'M4 14h16', 'M9 4v16', 'M14 4v16'],
  oscilloscope: ['M3 12h3l2-6 4 12 3-9 2 3h4'],
  harmonics: ['M5 20V8', 'M10 20V12', 'M15 20v-5', 'M20 20v-3'],
  peaks: ['M3 20h18', 'M6 20V10', 'M12 20V5', 'M18 20v-7'],
  readouts: ['M12 14l4-4', 'M3.34 19a10 10 0 1 1 17.32 0'],
  // A needle on its scale: the VU meter's face.
  // The circle, its axes and a lobe leaning to the right.
  goniometer: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M12 3v18', 'M3 12h18', 'M12 12l4-6'],
  meters: ['M3 17a9.5 9.5 0 0 1 18 0', 'M12 19l4-9', 'M3 21h18'],
  // A rectified supply's ripple: a reservoir charged at each peak and sagging between them.
  ripple: ['M3 8l3 8V8l5 8V8l5 8V8l5 8'],
  // Full scale at the top, the noise floor at the bottom, and the span between them.
  dynamicRange: ['M3 4h18', 'M3 20l2-1 2 1 2-1.5 2 1 2-1 2 1.5 2-1 2 1', 'M12 6v11', 'M9.5 8.5L12 6l2.5 2.5', 'M9.5 14.5L12 17l2.5-2.5'],
} as const

/**
 * The tabs in the order the reader dragged them into (Joost, 2026-12-11): the stored ids first, as
 * far as this screen still has them, then every tab the stored order does not name, in the screen's
 * own order — a tab a later build added, or one never moved, rather than being dropped.
 */
export function orderedTabs<T extends { id: string }>(tabs: readonly T[], order: readonly string[] | null | undefined): T[] {
  if (!order || order.length === 0) return tabs.slice()
  const byId = new Map(tabs.map((tab) => [tab.id, tab]))
  const out: T[] = []
  for (const id of order) {
    const tab = byId.get(id)
    if (tab && !out.includes(tab)) out.push(tab)
  }
  for (const tab of tabs) if (!out.includes(tab)) out.push(tab)
  return out
}

/**
 * The whole order after one tab is dropped at `index` of the strip as drawn (`shown`, the tabs the
 * strip shows, in order). `all` is every tab in its current order, hidden ones included, so a view
 * switched off keeps its place among the rest; the dropped tab goes just before the tab that was at
 * `index`, or after the last shown one.
 */
export function tabOrderAfterDrop(all: readonly string[], shown: readonly string[], dragged: string, index: number): string[] {
  const rest = all.filter((id) => id !== dragged)
  const shownRest = shown.filter((id) => id !== dragged)
  const clamped = Math.max(0, Math.min(index, shown.length))
  // The tab the drop lands before, among the shown ones, the dragged one not counting.
  const beforeShown = shown.slice(clamped).find((id) => id !== dragged) ?? null
  if (beforeShown !== null) {
    rest.splice(rest.indexOf(beforeShown), 0, dragged)
    return rest
  }
  const lastShown = shownRest[shownRest.length - 1]
  if (lastShown === undefined) return [...rest, dragged]
  rest.splice(rest.indexOf(lastShown) + 1, 0, dragged)
  return rest
}
