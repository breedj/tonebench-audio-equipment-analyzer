/**
 * Where a results-drawer tab is drawn when it has been taken out of the drawer (Joost, 2026-12-11):
 * dragged by its tab, or moved from its own ⋯ menu, to a place of its own in the chart column — above
 * the chart, between the chart and the drawer, or below the drawer — or, from step 3 of that plan,
 * into a browser window of its own.
 *
 * <p><b>The panel is never remounted to move.</b> Its body is teleported to the new place (Vue's
 * Teleport moves the DOM and keeps the instance), which is the frame's rule for the same reason
 * (layout/iconRail.ts): a half-typed note, an open dialog and the spectrogram's history are all
 * inside the instance.</p>
 *
 * <p>The arithmetic is here for this project's usual reason: nothing in a <code>.vue</code> is
 * testable under the node environment vitest runs in.</p>
 *
 * <p><b>Stored per measurement kind, on this bench</b>, on the `ui.railPins` document beside the
 * drawer's own state. A key with no entry is at home — in the drawer — which is what every tab was
 * before this existed and what "Back to the tabs" writes.</p>
 */

/**
 * Where a panel is drawn. `home` is its own place: a tab of the drawer, or for a rail panel
 * (`item:` keys) the left-hand pinned column. `right` is a rail panel pinned on the right of the
 * chart instead.
 */
export type DockZone = 'home' | 'center-top' | 'center-mid' | 'center-bottom' | 'right' | 'window'

/** The zones a panel can be moved to inside the chart column, top to bottom. */
export const CENTER_ZONES = ['center-top', 'center-mid', 'center-bottom'] as const
export type CenterZone = (typeof CENTER_ZONES)[number]

export const ZONE_LABELS: Record<DockZone, string> = {
  home: 'Back to the tabs',
  'center-top': 'Above the chart',
  'center-mid': 'Between the chart and the tabs',
  'center-bottom': 'Below the tabs',
  right: 'Pinned on the right',
  window: 'In its own window',
}

const ZONES: readonly DockZone[] = ['home', ...CENTER_ZONES, 'right', 'window']

export interface DockEntry {
  zone: DockZone
  /** Place within its zone, top first. Renumbered 0, 1, 2… on every move. */
  order: number
}

/** Panel key → where it is. A key not listed is at home. */
export type DockState = Readonly<Record<string, DockEntry>>

export const EMPTY_DOCK: DockState = {}

/** The key a drawer tab is stored under: `tab:<id>`. */
export function tabKey(id: string): string {
  return `tab:${id}`
}

/** The key an icon-rail panel is stored under: `item:<id>`. */
export function itemKey(id: string): string {
  return `item:${id}`
}

export function zoneOf(state: DockState, key: string): DockZone {
  return state[key]?.zone ?? 'home'
}

/** The keys in one zone, in drawing order. */
export function inZone(state: DockState, zone: DockZone): string[] {
  return Object.entries(state)
    .filter(([, entry]) => entry.zone === zone)
    .sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0]))
    .map(([key]) => key)
}

/** A state with one zone's keys renumbered in the order given. */
function withZoneOrder(state: Record<string, DockEntry>, zone: DockZone, keys: readonly string[]): Record<string, DockEntry> {
  const next = { ...state }
  keys.forEach((key, order) => {
    next[key] = { zone, order }
  })
  return next
}

/**
 * One panel moved to a zone: at the end of it, or just before `before` when that is in the zone.
 * Moving to `home` takes the entry out altogether. The zone it left is renumbered, so orders stay
 * dense and a stored document never grows gaps.
 */
export function docked(state: DockState, key: string, zone: DockZone, before: string | null = null): DockState {
  const from = zoneOf(state, key)
  const rest: Record<string, DockEntry> = { ...state }
  delete rest[key]
  let next: Record<string, DockEntry> = from === 'home' ? rest : withZoneOrder(rest, from, inZone(rest, from))
  if (zone === 'home') return next
  const keys = inZone(next, zone)
  const at = before !== null && keys.includes(before) ? keys.indexOf(before) : keys.length
  keys.splice(at, 0, key)
  next = withZoneOrder(next, zone, keys)
  return next
}

export function returnedHome(state: DockState, key: string): DockState {
  return docked(state, key, 'home')
}

/**
 * A stored dock read against the panels this screen has. A key the screen does not draw is dropped
 * (a tab removed since the document was written), a zone this build does not know puts its panel
 * back home, and orders are renumbered within each zone. Never throws.
 */
export function normaliseDock(stored: unknown, knownKeys: readonly string[]): DockState {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return EMPTY_DOCK
  const known = new Set(knownKeys)
  const raw: Record<string, DockEntry> = {}
  for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
    if (!known.has(key) || typeof value !== 'object' || value === null) continue
    const { zone, order } = value as Record<string, unknown>
    if (typeof zone !== 'string' || !ZONES.includes(zone as DockZone) || zone === 'home') continue
    raw[key] = { zone: zone as DockZone, order: typeof order === 'number' && Number.isFinite(order) ? order : 0 }
  }
  let out: Record<string, DockEntry> = raw
  for (const zone of ZONES) out = withZoneOrder(out, zone, inZone(raw, zone))
  return out
}

/**
 * The drawer tabs that may be put in a window of their own. The FFT screen's two charts are in it
 * since they listen and observe in the window they are in (composables/usePanelHost.ts, 2026-12-11).
 * A chart elsewhere is not until it does the same: uPlot and the chart-height fit otherwise reach
 * for the main window's events. A tab not listed here keeps "Above the chart" and the rest.
 */
export const WINDOW_TABS: ReadonlySet<string> = new Set([
  'spectrogram',
  'oscilloscope',
  'readouts',
  'harmonics',
  'other-peaks',
  'ripple',
  'dynamic-range',
  'meters',
  'goniometer',
  'noise-modulation',
  'annotations',
  'notes',
  'history',
  'measurements',
  'readings',
  'measurement',
])

/**
 * The icon-rail panels that may be put in a window of their own: the FFT screen's settings forms.
 * Not the filter patch, whose canvas is a library listening on the main document. Not any panel
 * on the other screens yet: several of them are one form drawn across several rail items through
 * RailItemPortal, whose target is found by a selector in the main document — a panel moved into a
 * window would leave its portalled sections with nowhere to go.
 */
export const WINDOW_ITEMS: ReadonlySet<string> = new Set(['generator', 'fft', 'weighting', 'level', 'freq', 'display'])

/** Whether a panel key may go into a window: a drawer tab with no chart, or a listed rail panel. */
export function windowAllowedFor(key: string): boolean {
  if (key.startsWith('tab:')) return WINDOW_TABS.has(key.slice(4))
  if (key.startsWith('item:')) return WINDOW_ITEMS.has(key.slice(5))
  return false
}

/** Whether any panel is drawn in this zone — what decides whether the zone takes room at all. */
export function zoneOccupied(state: DockState, zone: DockZone): boolean {
  return Object.values(state).some((entry) => entry.zone === zone)
}

/** One row of the dock guide (DockGuide.vue), in page order. */
export interface GuideRow {
  /** The place, or null for the chart, which is drawn as a fixed block and is not a target. */
  zone: DockZone | null
  /** The key that drops on this row while dragging: "1", "2"… in page order, "W" for a window; null for none. */
  key: string | null
  /** Where the panel is now: shown as a state ("here now"), not offered as a target. */
  current: boolean
}

/**
 * The guide's rows (Joost's "mini-map" design, 2026-12-11): the page top to bottom — above the
 * chart, the chart, between the chart and the tabs, the tabs, below the tabs — then a window of its
 * own after a divider. The place the panel is in now is a state rather than a target, and the
 * targets are numbered in page order skipping it, so the number a reader presses is the one
 * printed on the row. One function for the drawing and the keyboard, so they cannot disagree.
 */
export function guideTargets(from: DockZone, windowAllowed: boolean): GuideRow[] {
  const page: (DockZone | null)[] = ['center-top', null, 'center-mid', 'home', 'center-bottom']
  let n = 0
  const rows: GuideRow[] = page.map((zone) => {
    if (zone === null) return { zone, key: null, current: false }
    const current = zone === from
    return { zone, key: current ? null : String(++n), current }
  })
  if (windowAllowed) rows.push({ zone: 'window', key: from === 'window' ? null : 'W', current: from === 'window' })
  return rows
}

/** The zone a key drops on, or null: what the keyboard does while a panel is being dragged. */
export function guideZoneForKey(rows: readonly GuideRow[], key: string): DockZone | null {
  const k = key.length === 1 ? key.toUpperCase() : key
  return rows.find((row) => row.key === k)?.zone ?? null
}
