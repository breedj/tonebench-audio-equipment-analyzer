/**
 * The icon rail of the narrow-design frame (docs/design/Narrow design/HANDOVER.md, 2026-12): one
 * 64 px column of buttons that replaces a measurement screen's two permanent side columns. Each
 * button names one panel. Pressed, the panel opens as a 300 px **fly-out** over the chart; pinned, it
 * joins a docked **column** beside the chart, which makes room for it. Several can be pinned at once
 * and they stack, top first, in the order of the pin list — model B of the handover, chosen by Joost
 * on 2026-12-08 over the mock-ups' one-pin model A.
 *
 * <p>Everything here is the arithmetic of that, kept out of the components for this project's usual
 * reason: nothing in a <code>.vue</code> is testable under the node environment vitest runs in, and
 * every rule below is the kind that is quietly wrong rather than visibly broken — a panel that is
 * both pinned and the fly-out is two copies of one form on screen, and only one of them is real.</p>
 *
 * <p><b>The panels never move in the DOM.</b> Where a panel is drawn — hidden, floating or pinned —
 * is a class on a host element that stays put (IconRailLayout.vue). Moving a node would remount
 * everything under it: an open dialog closing, a half-typed number box re-stamped, and the
 * Generator and FFT settings panels, which App.vue reaches through template refs, losing the
 * instance it holds. That was the old MeasurementLayout's rule for a collapse, and the same reason.</p>
 */
import type { MeasurementKindTone } from '../measurements/kinds'
import type { PanelIconName } from '../panels/panelIcons'

/** The two halves of the rail: what the next run does, and how the result is drawn. */
export type RailGroup = 'setup' | 'view'

/** One button on the rail, and the panel behind it. */
export interface RailItemSpec {
  /** Stable id: the slot name (`item-<id>`), the stored pin, the DOM marker. Never renamed casually. */
  id: string
  /** The word under the icon. Short — the rail is 64 px wide and the label is 10.5 px. */
  label: string
  /** The panel's full name, for the button's tooltip and accessible name. */
  title: string
  icon: PanelIconName
  tone: MeasurementKindTone
  group: RailGroup
}

/**
 * Where one panel is drawn. `pinned-right` is a pinned panel in the column on the right of the chart
 * rather than the left (Joost, 2026-12-11); `window` is a panel in a browser window of its own
 * (layout/panelWindows.ts).
 */
export type RailPlacement = 'hidden' | 'flyout' | 'pinned' | 'pinned-right' | 'window'

/**
 * The whole of the rail's state. `open` is the fly-out, if any; `pinned` is the docked panels, top
 * first, whichever side; `right` says which of the pinned ones are on the right; `windowed` the
 * panels drawn in a window that is open. The invariant is that a panel is drawn in one place only —
 * see {@link placementOf}.
 */
export interface RailState {
  open: string | null
  pinned: readonly string[]
  right?: readonly string[]
  windowed?: readonly string[]
}

export const EMPTY_RAIL_STATE: RailState = { open: null, pinned: [] }

/** The rail's own width, the handover's 64 px. */
export const RAIL_WIDTH_PX = 64
/** A fly-out's width, and the docked column's — the handover's 300 px. */
export const PANEL_COLUMN_WIDTH_PX = 300
/** The gap between the rail, the docked column and the chart: the gap-3 every screen used before it. */
export const RAIL_GAP_PX = 12
/**
 * The grey either side of the rail itself: 8 px, where `<main>`'s padding left 16 on its left and the
 * flex gap 12 on its right (Joost, 2026-12-09, "both sides the same"). IconRailLayout pulls the rail
 * 8 px into `<main>`'s padding and 4 px into the gap after it; the docked column and the chart keep
 * the full gap between them.
 */
export const RAIL_EDGE_GAP_PX = 8

/**
 * Where a panel is drawn. Pinned wins over open, which is what keeps the invariant even against a
 * state assembled by hand: a panel pinned while it was the fly-out is drawn once, in the column.
 */
export function placementOf(state: RailState, id: string): RailPlacement {
  if (state.windowed?.includes(id)) return 'window'
  if (state.pinned.includes(id)) return state.right?.includes(id) ? 'pinned-right' : 'pinned'
  return state.open === id ? 'flyout' : 'hidden'
}

/** The pinned panels on one side, in pin order — what each column stacks. A windowed panel is on neither. */
export function pinnedOn(state: RailState, side: 'left' | 'right'): string[] {
  return state.pinned.filter((id) => !state.windowed?.includes(id) && (state.right?.includes(id) ?? false) === (side === 'right'))
}

/**
 * A rail button pressed. The open fly-out closes on a second press; another item replaces it, there
 * being one fly-out at a time. A **pinned** item is already on screen, so pressing it changes
 * nothing here — the layout scrolls the column to it instead, which is the one useful thing that
 * press can mean — and it also closes whatever was floating, since the reader's attention has moved
 * to the column.
 */
export function railItemPressed(state: RailState, id: string): RailState {
  if (state.pinned.includes(id) || state.windowed?.includes(id)) return state.open === null ? state : { ...state, open: null }
  return { ...state, open: state.open === id ? null : id }
}

/** Esc, a click outside, or the panel's own ×. */
export function railFlyoutClosed(state: RailState): RailState {
  return state.open === null ? state : { ...state, open: null }
}

/**
 * The pin button pressed on a panel.
 *
 * <p>Pinning puts the panel at the <b>bottom</b> of the column — the newest pin under the ones
 * already there, the stack growing downwards the way a reader's eye follows it — and, if it was the
 * fly-out, stops it being one. Unpinning is the handover's "unpin to float it": the panel does not
 * vanish from under the pointer, it becomes the fly-out, so a reader who unpinned by mistake can pin
 * it straight back from where it is.</p>
 */
export function railPinToggled(state: RailState, id: string): RailState {
  if (state.pinned.includes(id)) {
    return { ...state, open: id, pinned: state.pinned.filter((pinned) => pinned !== id) }
  }
  return { ...state, open: state.open === id ? null : state.open, pinned: [...state.pinned, id] }
}

/**
 * The pin list the stored document gives, made safe for this screen: ids this build does not render
 * are dropped (a panel renamed or removed since the document was written), and a repeated id keeps
 * its first place. Never throws and never invents a pin.
 */
export function normalisePins(stored: readonly string[] | null | undefined, items: readonly RailItemSpec[]): string[] {
  if (!stored) return []
  const known = new Set(items.map((item) => item.id))
  const out: string[] = []
  for (const id of stored) if (known.has(id) && !out.includes(id)) out.push(id)
  return out
}

/**
 * The key held with a digit to open the n-th rail button — Configuration ▸ General ▸ "Panel
 * shortcuts". **Alt is the default** (Joost, 2026-12-09): Ctrl+digit is the browser's own "switch to
 * tab n" in Chrome and Firefox, which a page may or may not be allowed to take, and Alt+digit sits
 * under the hand on more keyboard layouts. Ctrl stays offered for a bench where Alt+digit is taken
 * (Linux Firefox switches tabs on it).
 */
export type RailShortcutModifier = 'Alt' | 'Ctrl'

export const DEFAULT_RAIL_SHORTCUT_MODIFIER: RailShortcutModifier = 'Alt'

export const RAIL_SHORTCUT_MODIFIERS: readonly RailShortcutModifier[] = ['Alt', 'Ctrl']

/** A stored value read back: anything this build does not know is the default, never an error. */
export function toRailShortcutModifier(value: unknown): RailShortcutModifier {
  return value === 'Ctrl' || value === 'Alt' ? value : DEFAULT_RAIL_SHORTCUT_MODIFIER
}

/** How the modifier is spelled on screen ("Alt+3") and in `aria-keyshortcuts` ("Alt+3", "Control+3"). */
export function railShortcutLabel(modifier: RailShortcutModifier): string {
  return modifier
}

export function railShortcutAria(modifier: RailShortcutModifier, digit: number): string {
  return `${modifier === 'Ctrl' ? 'Control' : 'Alt'}+${digit}`
}

/** What a keyboard shortcut handler needs to see of a key event. */
export interface ShortcutKey {
  key: string
  /** The physical key. Optional so a synthetic event without one still works off `key`. */
  code?: string
  ctrlKey: boolean
  altKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

/**
 * The digit a key event is, 1 to 9, or null. Read off the **physical key** (`code`) first, because
 * that is the only thing that is the same on every layout: on AZERTY the unshifted top row types
 * "&é\"'(", on macOS Option+1 types "¡", and in both cases `key` is not a digit while the key pressed
 * plainly is. The number pad is deliberately not a digit here — Alt with a number-pad digit is how
 * Windows types a character by its code.
 */
function shortcutDigit(event: ShortcutKey): number | null {
  const fromCode = event.code ? /^Digit([1-9])$/.exec(event.code) : null
  if (fromCode) return Number(fromCode[1])
  if (event.code) return null
  return /^[1-9]$/.test(event.key) ? Number(event.key) : null
}

/**
 * The item **modifier+n** opens: the n-th button down the rail, counted across both groups, which is
 * the order the rail draws them in, and only 1 to 9, there being no key for a tenth. The modifier
 * must be held **alone** — with anything else it is somebody else's shortcut:
 *
 * - **Alt**: Alt and nothing else. That also rules out **AltGr**, which Windows reports as Ctrl and
 *   Alt together and which types characters on many European layouts.
 * - **Ctrl**: Ctrl or Meta (⌘, for macOS, where Ctrl+digit means nothing to anybody), not both, and
 *   no Shift or Alt.
 */
export function railItemForShortcut(
  items: readonly RailItemSpec[],
  event: ShortcutKey,
  modifier: RailShortcutModifier = DEFAULT_RAIL_SHORTCUT_MODIFIER,
): string | null {
  if (event.shiftKey) return null
  if (modifier === 'Alt') {
    if (!event.altKey || event.ctrlKey || event.metaKey) return null
  } else {
    if (event.altKey) return null
    if (event.ctrlKey === event.metaKey) return null
  }
  const digit = shortcutDigit(event)
  if (digit === null) return null
  return railItemsInOrder(items)[digit - 1]?.id ?? null
}

/** The rail in drawing order: Setup first, then View, each group in the order the screen listed it. */
export function railItemsInOrder(items: readonly RailItemSpec[]): RailItemSpec[] {
  return [...items.filter((item) => item.group === 'setup'), ...items.filter((item) => item.group === 'view')]
}

/**
 * Where a fly-out's left edge sits, measured from the frame's own left edge: past the rail, and past
 * the docked column when one is showing, so a fly-out never covers a pinned panel — the handover's
 * rule that opening a panel never hides another one that was deliberately kept open.
 */
export function flyoutLeftPx(pinnedCount: number): number {
  return RAIL_WIDTH_PX + RAIL_EDGE_GAP_PX + (pinnedCount > 0 ? PANEL_COLUMN_WIDTH_PX + RAIL_GAP_PX : 0)
}
