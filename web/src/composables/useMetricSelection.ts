import { ref } from 'vue'
import { useProjects } from './useProjects'
import { GEN_METRIC_LABEL } from '../metrics'

/**
 * What a brand-new measurement type (or one saved before this feature existed) shows.
 *
 * Freq Hz is in it because it is the tile that carries `fundamentalDisplacementTitle` -- the one
 * warning the app has for "the line every harmonic figure was measured against is not the tone you
 * asked for". Without it the strip showed THD % and Pk dBV only, so that warning was attached to a
 * tile nobody had on screen and reached nobody: a 150 Hz tone read THD 5 % against a fundamental
 * found at 298.8 Hz, and the sole visible clue was the Harmonics table's own "Fundamental" row.
 *
 * Note this reaches new measurements only, per the changed-defaults rule -- a type that has been
 * saved once carries its own list and keeps it.
 */
export const DEFAULT_SELECTED_METRICS = [GEN_METRIC_LABEL, 'Freq Hz', 'THD %', 'Pk dBV']

// Module-level singleton, same pattern as useChartDisplay.ts / useSpectrumConfig.ts — MetricsPanel
// (both channel instances), MetricPickerDialog and App.vue's save/load flow all need to see the
// same selection. Shared across L/R: a metric label picked once shows as "L: <label>" and
// "R: <label>" in each channel's own panel, not chosen independently per channel.
const selectedMetrics = ref<string[]>([...DEFAULT_SELECTED_METRICS])

export function useMetricSelection() {
  /** User edit (via MetricPickerDialog's Apply, or a tile's own remove button) — persisted on the next measurement-type save, like any other staged setting. */
  function setSelectedMetrics(labels: string[]) {
    selectedMetrics.value = labels
    useProjects().markDirty()
  }

  function removeMetric(label: string) {
    setSelectedMetrics(selectedMetrics.value.filter((l) => l !== label))
  }

  /**
   * Syncs from a loaded measurement type's stored selection (see App.vue's watch on loadedParams).
   * Not a user edit, so it never marks dirty. Null/undefined — a type saved before this feature
   * existed, or a freshly created one — falls back to the THD %/Pk dBV default per spec.
   */
  function applyLoaded(labels: string[] | null | undefined) {
    selectedMetrics.value = labels && labels.length > 0 ? [...labels] : [...DEFAULT_SELECTED_METRICS]
  }

  return { selectedMetrics, setSelectedMetrics, removeMetric, applyLoaded }
}
