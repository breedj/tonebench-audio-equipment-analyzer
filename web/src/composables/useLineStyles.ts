import { ref } from 'vue'
import { api } from '../api/client'
import { useProjects } from './useProjects'
import {
  cleanLineStyleOverrides,
  cleanLineStyleSettings,
  withEntry,
  type LineStyleOverride,
  type LineStyleOverrides,
  type LineStyleSetting,
  type LineStyleSettings,
} from '../charts/lineStyles'

/**
 * The two stores behind the chart line styles — see charts/lineStyles.ts for how they combine.
 *
 * <p><b>The global settings</b> are the bench's, in the configuration database
 * (<code>ui.lineStyles</code>), beside <code>useChartHeight</code> and for its reasons: every tab
 * shows the same colours, and a project file sent to somebody else does not carry this bench's
 * taste with it. Empty until the load answers, which is the built-in colours.</p>
 *
 * <p><b>The overrides</b> are the open measurement's, held here so the chart, its legend and the
 * History swatches read one copy. App.vue restores them with the measurement's other display
 * fields and writes them into its <code>params_json</code> as <code>chartLineStyles</code>; this
 * store never saves them itself, the measurement's own save being what does. A report of another
 * measurement passes that measurement's stored overrides to the chart as a prop instead, so it can
 * never draw the open one's.</p>
 */
const settings = ref<LineStyleSettings>({})
const overrides = ref<LineStyleOverrides>({})
let loadPromise: Promise<void> | null = null

export function useLineStyles() {
  async function load() {
    if (loadPromise) return loadPromise
    loadPromise = (async () => {
      try {
        const stored = await api.getLineStyles()
        settings.value = cleanLineStyleSettings(stored.lines)
      } catch {
        // The built-in colours are what every chart drew before this existed.
      }
    })()
    return loadPromise
  }

  /**
   * Changes one global row, or resets it with null. Applied before the request, so the charts
   * repaint at once; a failed write is reported to the caller, the setting being something a user
   * typed on purpose and would want to know did not stick.
   */
  async function setSetting(role: string, setting: LineStyleSetting | null) {
    settings.value = withEntry(settings.value, role, setting)
    await api.setLineStyles({ lines: settings.value })
  }

  async function resetAll() {
    settings.value = {}
    await api.setLineStyles({ lines: {} })
  }

  /** Changes one line of the open measurement, or resets it with null. Saved with the measurement. */
  function setOverride(key: string, override: LineStyleOverride | null) {
    overrides.value = withEntry(overrides.value, key, override)
    // A user edit, so the measurement has unsaved changes -- marked here rather than by a watcher,
    // which could not tell this from the restore below.
    useProjects().markDirty()
  }

  /** What a measurement stored, put back when it is opened; anything it did not store is none. */
  function restoreOverrides(stored: unknown) {
    overrides.value = cleanLineStyleOverrides(stored)
  }

  return { settings, overrides, load, setSetting, resetAll, setOverride, restoreOverrides }
}
