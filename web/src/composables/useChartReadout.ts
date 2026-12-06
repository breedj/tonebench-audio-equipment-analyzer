import { ref, watch } from 'vue'
import { readStoredPreference, writeStoredPreference } from '../browserStorage'
import type { ReadoutMode } from '../charts/cursorReadout'

/**
 * How the response charts show their cursor readout, and how Nichols draws its phase — viewer
 * preferences, the same on every measurement and in every chart that has the control.
 *
 * <p>In `localStorage` through `browserStorage` rather than in a measurement's display settings:
 * none of these changes what a measurement <em>is</em> or what a report prints, and a project file
 * sent to someone else should not carry the sender's taste in where a tooltip goes. Module-level
 * refs like the other shared stores, so the Bode and Nyquist charts flip together when either's
 * switch is pressed.</p>
 */

const MODE_KEY = 'tonebench.chartReadout.mode'
const COLLAPSED_KEY = 'tonebench.chartReadout.sidebarCollapsed'
const NICHOLS_PHASE_KEY = 'tonebench.chartReadout.nicholsPhase'

/** Nichols' phase axis: wrapped into one turn, or unwrapped so a curve never jumps at ±180°. */
export type NicholsPhaseMode = 'Wrapped' | 'Unwrapped'

// Floating is the design's recommendation, so a fresh install starts there.
const mode = ref<ReadoutMode>(readStoredPreference(MODE_KEY) === 'Docked' ? 'Docked' : 'Floating')
const sidebarCollapsed = ref(readStoredPreference(COLLAPSED_KEY) === 'true')
// Unwrapped is what the chart has always drawn, so a bench that never touches the switch sees no change.
const nicholsPhase = ref<NicholsPhaseMode>(readStoredPreference(NICHOLS_PHASE_KEY) === 'Wrapped' ? 'Wrapped' : 'Unwrapped')

watch(mode, (value) => writeStoredPreference(MODE_KEY, value))
watch(sidebarCollapsed, (value) => writeStoredPreference(COLLAPSED_KEY, String(value)))
watch(nicholsPhase, (value) => writeStoredPreference(NICHOLS_PHASE_KEY, value))

export function useChartReadout() {
  return { mode, sidebarCollapsed, nicholsPhase }
}
