import { ref } from 'vue'
import { api, type ChartHeightConfig } from '../api/client'
import { clampChartHeight } from '../charts/chartHeightDrag'

/**
 * The height each screen's chart was dragged to, keyed per measurement kind.
 *
 * <p>Module-level singleton stored in the server's configuration database
 * (<code>ui.chartHeight</code>), beside <code>useUiLayout</code> and <code>usePanelOrder</code> and
 * for their reasons: every tab shows the same screen, a browser cache clear does not silently reset
 * it, and a project file copied to another machine does not carry one window's layout with it. Not
 * in <code>params_json</code>, because how tall somebody likes their chart is a habit of the bench
 * rather than a property of what was measured.</p>
 *
 * <p>Empty until the load answers, which reads as "fit the chart to the view" — so a chart paints
 * at the fitted height and then settles into the dragged one, rather than the reverse. The grip is
 * what writes it; there is no control anywhere else, deliberately, because a height typed into a
 * settings panel is a worse way to say "about this tall" than dragging the thing itself.</p>
 */
const charts = ref<ChartHeightConfig['charts']>({})
let loadPromise: Promise<void> | null = null

export function useChartHeight() {
  async function load() {
    if (loadPromise) return loadPromise
    loadPromise = (async () => {
      try {
        const stored = await api.getChartHeight()
        charts.value = stored.charts ?? {}
      } catch {
        // A height that could not be read is not worth an error on screen: the default is the
        // fitted chart, which is what every screen did before this existed.
      }
    })()
    return loadPromise
  }

  /**
   * The stored height for one key, or null where there is none.
   *
   * <p>Read through the clamp rather than returned as stored: this document is reachable by hand,
   * so a figure outside the bounds comes back as the nearest usable height instead of as a chart
   * nobody can see the whole of. A key of null — the measurement kind is not known yet — is null.</p>
   */
  function heightFor(key: string | null): number | null {
    if (!key) return null
    return clampChartHeight(charts.value[key])
  }

  /**
   * Remembers one chart's dragged height, or forgets it when given null.
   *
   * <p>Applied locally before the request so the drag is felt at once; a failed write leaves the
   * screen as dragged and only the next session finds out, which for a layout is the right trade —
   * <code>useUiLayout</code>'s own rule. Forgetting <b>deletes the entry</b> rather than storing a
   * fitted height, so a chart that is reset goes on following the window as it is resized instead
   * of being pinned to whatever it happened to measure at the moment of the reset.</p>
   */
  async function setHeight(key: string | null, px: number | null) {
    if (!key) return
    const clamped = clampChartHeight(px)
    // Replaced rather than mutated, so a watcher on the map sees it move.
    const next = { ...charts.value }
    if (clamped === null) delete next[key]
    else next[key] = clamped
    charts.value = next
    try {
      await api.setChartHeight({ charts: charts.value })
    } catch {
      // See above.
    }
  }

  return { charts, load, heightFor, setHeight }
}
