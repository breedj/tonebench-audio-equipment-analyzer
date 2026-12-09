/**
 * The results drawer under the chart (narrow design step 3, docs/design/Narrow design/HANDOVER.md
 * §2.7): a docked card that shares the chart column's height with the chart card, one tab open at a
 * time, like the terminal panel of a code editor. Nothing here floats over the graph.
 *
 * <p>The rules are here, as plain functions over plain values, because vitest runs in the node
 * environment and nothing in a `.vue` is testable in this project. ResultsDrawer.vue draws them.</p>
 *
 * <p><b>Four states.</b> Collapsed — only the tab strip. Open — at the height last used on this
 * page, 280 px the first time. Resized — dragged by the grip on its top edge. Maximised — every
 * pixel the chart can spare, which is a session state: a page reopened maximised would hide the
 * chart it is a page of. The chart never goes below {@link MIN_PLOT_BESIDE_DRAWER_PX}.</p>
 *
 * <p><b>How much the drawer may take</b> is worked out from the plot rather than from a list of
 * what else is in the column: the chart is fitted to whatever the drawer leaves it
 * (useResultChartHeight), so a drawer taller by d makes the plot shorter by d, and the most the
 * drawer can grow by is exactly the plot's height above its floor. That one subtraction needs no
 * knowledge of the chart card's furniture, the toolbar's second row of readouts, or the simulator
 * hint above it — all of which change on their own.</p>
 */

/** The grip on the drawer's top edge plus its 38 px tab strip: what a collapsed drawer still shows. */
export const DRAWER_GRIP_PX = 8
export const DRAWER_STRIP_PX = 38
export const DRAWER_COLLAPSED_PX = DRAWER_GRIP_PX + DRAWER_STRIP_PX

/** The height a drawer opens at the first time on a page (the handover's figure). */
export const DEFAULT_DRAWER_HEIGHT_PX = 280

/** Below this an open drawer is a strip with a sliver of body; a drag that goes lower collapses it. */
export const MIN_OPEN_DRAWER_PX = 120

/**
 * The plot's floor while a drawer shares its column — the handover's 240 px, which is lower than
 * the 320 px a chart alone in the view keeps (MIN_RESULT_CHART_HEIGHT_PX): here the reader has
 * chosen to give the height to the results, and can take it back with one press.
 */
export const MIN_PLOT_BESIDE_DRAWER_PX = 240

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
  /** The tab last opened, kept while collapsed so the next open returns to it. */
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
 * and a height that is not a positive number to the default. Nothing stored opens nothing: a page
 * the reader has never opened the drawer on shows the whole chart.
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
 * The tallest the drawer may be: its own height now plus whatever the plot has above its floor. Never
 * below the minimum open height, so a window too short for both still shows a usable drawer and lets
 * the column scroll rather than drawing a drawer of no height.
 */
export function drawerCapPx(drawerHeightPx: number, plotHeightPx: number, minPlotPx = MIN_PLOT_BESIDE_DRAWER_PX): number {
  return Math.max(MIN_OPEN_DRAWER_PX, Math.round(drawerHeightPx + plotHeightPx - minPlotPx))
}

/** The height a stored or dragged value is drawn at: between the open minimum and the cap. */
export function clampDrawerHeight(heightPx: number, capPx: number): number {
  return Math.round(Math.min(Math.max(heightPx, MIN_OPEN_DRAWER_PX), Math.max(capPx, MIN_OPEN_DRAWER_PX)))
}

/**
 * Where a grip drag lands. Dragging up makes the drawer taller, so the pointer's travel is
 * subtracted. A drag that ends well below the open minimum means "put it away" rather than "make it
 * tiny", which is what the editor panels this is modelled on do — so it reports `collapse` and leaves
 * the remembered height where the drag started.
 */
export function heightFromGripDrag(
  startHeightPx: number,
  deltaYPx: number,
  capPx: number,
): { heightPx: number; collapse: boolean } {
  const wanted = startHeightPx - deltaYPx
  if (wanted < MIN_OPEN_DRAWER_PX / 2) return { heightPx: startHeightPx, collapse: true }
  return { heightPx: clampDrawerHeight(wanted, capPx), collapse: false }
}

/** The height the drawer is drawn at in each state. */
export function drawnDrawerHeight(state: DrawerState, maximised: boolean, capPx: number): number {
  if (!state.open) return DRAWER_COLLAPSED_PX
  if (maximised) return Math.max(capPx, MIN_OPEN_DRAWER_PX)
  return clampDrawerHeight(state.heightPx, capPx)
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
