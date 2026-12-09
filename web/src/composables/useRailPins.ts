import { ref } from 'vue'
import { api, type RailPinsConfig } from '../api/client'
import {
  DEFAULT_RAIL_SHORTCUT_MODIFIER,
  toRailShortcutModifier,
  type RailShortcutModifier,
} from '../layout/iconRail'

/**
 * Which icon-rail panels each measurement kind has pinned beside its chart, top first — the docked
 * column of the narrow-design frame (layout/iconRail.ts).
 *
 * <p>Module-level singleton like <code>usePanelOrder</code>, and stored beside it in the server's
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
 */
const kinds = ref<RailPinsConfig['kinds']>({})
const shortcutModifier = ref<RailShortcutModifier>(DEFAULT_RAIL_SHORTCUT_MODIFIER)
let loadPromise: Promise<void> | null = null

function storedDocument(): RailPinsConfig {
  return { kinds: kinds.value, shortcutModifier: shortcutModifier.value }
}

export function useRailPins() {
  async function load() {
    if (loadPromise) return loadPromise
    loadPromise = (async () => {
      try {
        const stored = await api.getRailPins()
        kinds.value = stored.kinds ?? {}
        shortcutModifier.value = toRailShortcutModifier(stored.shortcutModifier)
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

  return { kinds, shortcutModifier, load, pinsFor, setPins, setShortcutModifier }
}
