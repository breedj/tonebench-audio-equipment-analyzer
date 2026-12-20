import { computed } from 'vue'
import { resolveLineStyle, type LineStyleOverrides } from '../charts/lineStyles'
import { familyRunDash } from '../measurements/sweepOverlayStyles'
import type { OverlayEntry } from './useMeasurements'
import { useLineStyles } from './useLineStyles'

/**
 * A chart's view of the line styles (charts/lineStyles.ts): the open measurement's own choice, then
 * the bench's, then the built-in. `overrides` is the chart's prop, absent on screen -- where the store
 * is read -- and the printed measurement's own in a report, which must never draw the open one's.
 *
 * <p>`key` changes whenever anything a series is built from does, for the chart's rebuild watch:
 * uPlot bakes stroke and dash into a series at construction.</p>
 */
export function useChartLines(overrides: () => LineStyleOverrides | undefined) {
  const store = useLineStyles()
  const own = computed(() => overrides() ?? store.overrides.value)

  return {
    color: (role: string, dark: boolean) => resolveLineStyle(role, dark, store.settings.value, own.value).color,
    dash: (role: string) => resolveLineStyle(role, false, store.settings.value, own.value).dash,
    /** A stored run of `family` (`curve` by default): see familyRunDash. Undefined (solid) where it is not drawn. */
    runDash: (drawn: OverlayEntry[], id: number, liveDrawn: boolean, quantityRole: string, family = 'curve') =>
      familyRunDash(family, drawn, id, liveDrawn, quantityRole, store.settings.value, own.value) ?? undefined,
    key: computed(() => JSON.stringify([store.settings.value, own.value])),
  }
}
