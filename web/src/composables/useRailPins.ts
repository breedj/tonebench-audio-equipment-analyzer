import { ref } from 'vue'
import { api, type DockEntryStored, type RailPinsConfig, type ReadoutWidgetStored, type ResultsDrawerStored } from '../api/client'
import {
  DEFAULT_RAIL_SHORTCUT_MODIFIER,
  toRailShortcutModifier,
  type RailShortcutModifier,
} from '../layout/iconRail'

/**
 * Which icon-rail panels each measurement kind has pinned beside its chart, top first — the docked
 * column of the narrow-design frame (layout/iconRail.ts).
 *
 * <p>Module-level singleton like <code>useUiLayout</code>, and stored beside it in the server's
 * configuration database (<code>ui.railPins</code>) for its reasons: every tab shows the same frame,
 * a browser cache clear does not silently reset it, and a project file copied to another machine
 * does not carry one bench's habits with it. <b>Per kind</b>, so opening another FFT measurement
 * shows the panels the last one had pinned.</p>
 *
 * <p>Empty until the load answers, which reads as "nothing pinned" — the chart paints at full width
 * and then makes room, rather than the reverse.</p>
 *
 * <p>The same document carries the rail's <b>shortcut modifier</b> (Configuration ▸ General ▸ "Panel
 * shortcuts"), so every write sends both: writing the pins alone would put the modifier back to its
 * default the next time anything was pinned.</p>
 *
 * <p>It also carries each kind's <b>results drawer</b> — its tab, open state and height
 * (layout/resultsDrawer.ts) — for the same reason and with the same rule: every write sends the
 * whole document.</p>
 *
 * <p>And each kind's <b>Readouts tiles</b> (readouts/widgets.ts), stored raw: the caller reads them
 * through normaliseWidgets against the readings it knows. A kind with no entry has never been
 * arranged and opens the default tiles.</p>
 *
 * <p>And each kind's <b>dock</b> (layout/dock.ts): which drawer tabs have been taken out to a place
 * of their own in the chart column, or into a window. Stored raw and normalised by the reader.</p>
 */
const kinds = ref<RailPinsConfig['kinds']>({})
const shortcutModifier = ref<RailShortcutModifier>(DEFAULT_RAIL_SHORTCUT_MODIFIER)
const drawers = ref<Record<string, ResultsDrawerStored>>({})
const readouts = ref<Record<string, ReadoutWidgetStored[]>>({})
const docks = ref<Record<string, Record<string, DockEntryStored>>>({})
let loadPromise: Promise<void> | null = null

function storedDocument(): RailPinsConfig {
  return { kinds: kinds.value, shortcutModifier: shortcutModifier.value, drawers: drawers.value, readouts: readouts.value, docks: docks.value }
}

export function useRailPins() {
  async function load() {
    if (loadPromise) return loadPromise
    loadPromise = (async () => {
      try {
        const stored = await api.getRailPins()
        kinds.value = stored.kinds ?? {}
        shortcutModifier.value = toRailShortcutModifier(stored.shortcutModifier)
        drawers.value = stored.drawers ?? {}
        readouts.value = stored.readouts ?? {}
        docks.value = stored.docks ?? {}
      } catch {
        // Pins that could not be read are not worth an error on screen: nothing pinned is the
        // default, and the next pin writes a fresh document.
      }
    })()
    return loadPromise
  }

  /** What is stored for one kind, unfiltered — the caller drops ids its screen does not render. */
  function pinsFor(kind: string | null | undefined): string[] {
    if (!kind) return []
    return kinds.value[kind] ?? []
  }

  /**
   * Remembers a kind's pins. Applied locally before the request so the press is felt at once; a
   * failed write leaves the screen as pressed and only the next session finds out —
   * <code>useUiLayout</code>'s trade, and the right one for a layout.
   */
  async function setPins(kind: string | null | undefined, ids: readonly string[]) {
    if (!kind) return
    // Replaced rather than mutated, so a watcher on the map sees it move.
    kinds.value = { ...kinds.value, [kind]: ids.slice() }
    try {
      await api.setRailPins(storedDocument())
    } catch {
      // See above.
    }
  }

  /** Configuration ▸ General ▸ "Panel shortcuts". Applied at once, like a pin. */
  async function setShortcutModifier(modifier: RailShortcutModifier) {
    shortcutModifier.value = modifier
    try {
      await api.setRailPins(storedDocument())
    } catch {
      // See setPins.
    }
  }

  /** One kind's drawer as stored, unchecked — the caller reads it against its own tabs. */
  function drawerFor(kind: string | null | undefined): ResultsDrawerStored | null {
    if (!kind) return null
    return drawers.value[kind] ?? null
  }

  /** Remembers a kind's drawer. Applied locally first, like a pin. */
  async function setDrawer(kind: string | null | undefined, drawer: ResultsDrawerStored) {
    if (!kind) return
    drawers.value = { ...drawers.value, [kind]: { ...drawer } }
    try {
      await api.setRailPins(storedDocument())
    } catch {
      // See setPins.
    }
  }

  /** One kind's tiles as stored, unchecked; null when the kind has never been arranged. */
  function readoutsFor(kind: string | null | undefined): ReadoutWidgetStored[] | null {
    if (!kind) return null
    return readouts.value[kind] ?? null
  }

  /** Remembers a kind's tiles. Applied locally first, like a pin. */
  async function setReadouts(kind: string | null | undefined, tiles: readonly ReadoutWidgetStored[]) {
    if (!kind) return
    readouts.value = { ...readouts.value, [kind]: tiles.map((tile) => ({ ...tile, bar: tile.bar ? { ...tile.bar } : null })) }
    try {
      await api.setRailPins(storedDocument())
    } catch {
      // See setPins.
    }
  }

  /**
   * One kind's dock as stored — which drawer tabs have been moved out of the drawer and where
   * (layout/dock.ts) — unchecked; the caller reads it through normaliseDock.
   */
  function dockFor(kind: string | null | undefined): Record<string, DockEntryStored> | null {
    if (!kind) return null
    return docks.value[kind] ?? null
  }

  /**
   * Remembers a kind's dock. Applied locally first, like a pin. Two components write this map — the
   * drawer its `tab:` keys and the rail its `item:` keys — and each normalises only its own, so a
   * write replaces the entries under `prefix` and keeps the rest: a whole-map write from either
   * would erase the other's.
   */
  async function setDock(kind: string | null | undefined, dock: Readonly<Record<string, DockEntryStored>>, prefix: string) {
    if (!kind) return
    const kept = Object.fromEntries(Object.entries(docks.value[kind] ?? {}).filter(([key]) => !key.startsWith(prefix)))
    docks.value = { ...docks.value, [kind]: { ...kept, ...dock } }
    try {
      await api.setRailPins(storedDocument())
    } catch {
      // See setPins.
    }
  }

  return {
    kinds,
    shortcutModifier,
    drawers,
    readouts,
    load,
    pinsFor,
    setPins,
    setShortcutModifier,
    drawerFor,
    setDrawer,
    readoutsFor,
    setReadouts,
    docks,
    dockFor,
    setDock,
  }
}
