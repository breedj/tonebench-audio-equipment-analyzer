import { ref } from 'vue'
import { api, type RailPinsConfig } from '../api/client'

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
 */
const kinds = ref<RailPinsConfig['kinds']>({})
let loadPromise: Promise<void> | null = null

export function useRailPins() {
  async function load() {
    if (loadPromise) return loadPromise
    loadPromise = (async () => {
      try {
        const stored = await api.getRailPins()
        kinds.value = stored.kinds ?? {}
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
      await api.setRailPins({ kinds: kinds.value })
    } catch {
      // See above.
    }
  }

  return { kinds, load, pinsFor, setPins }
}
