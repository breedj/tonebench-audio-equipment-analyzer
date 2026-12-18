import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The three distortion sweeps' icon rail — THD vs frequency, THD vs amplitude and the IMD sweep, which
 * share one screen in App.vue (`isSweepKind`) — top to bottom (HANDOVER.md §3.5, ported 2026-12-09).
 *
 * <p><b>Setup is one item, where the handover draws three</b> (Generator, Sweep, Analysis). Each sweep
 * panel is one form in one component — one `reactive` holding the range, the level and the analysis
 * together, with the validation and the Run that read all of it — so three rail items would be three
 * instances of the form disagreeing with one another. Splitting it means lifting that state out of the
 * panel first, which is its own change.</p>
 *
 * <p>View is the old display rail, one item per section, with the handover's names: Level is the
 * distortion axis — the FFT screen's Level item answers the same question about its own y — and the
 * x-axis item is "Freq." on the frequency sweep and "Voltage" on the two level sweeps, whose panel
 * also chooses between output voltage, input voltage and output power. Autofit moved to the chart's
 * own header, as it did on the FFT screen. The ids are what `ui.railPins` stores per kind, so
 * they are the same on all three kinds and must not be renamed.</p>
 */
export function sweepRailItems(frequencyAxis: boolean): RailItemSpec[] {
  return [
    { id: 'sweep', label: 'Sweep', title: 'Sweep settings', icon: 'steps', tone: 'orange', group: 'setup' },
    { id: 'level', label: 'Level', title: 'Distortion range', icon: 'rangeY', tone: 'violet', group: 'view' },
    frequencyAxis
      ? { id: 'xaxis', label: 'Freq.', title: 'Frequency range', icon: 'rangeX', tone: 'cyan', group: 'view' }
      : { id: 'xaxis', label: 'Voltage', title: 'Level axis', icon: 'rangeX', tone: 'cyan', group: 'view' },
    { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
  ]
}

/** A noise floor that rises and falls with the tone over it. */
const NOISE_MODULATION_ICON = ['M3 18l2-1 2 1.5 2-2 2 1 2-3 2 1.5 2-1 2 1.5 2-1', 'M4 9c3-6 5-6 8 0s5 6 8 0']

/** A table on the left and two small charts on the right. */
const LIVE_SWEEP_ICON = ['M3 5h8v14H3z', 'M3 10h8', 'M3 14h8', 'M14 5h7v6h-7z', 'M14 13h7v6h-7z']

/**
 * The sweep screens' results drawer tabs, left to right (HANDOVER.md §3.5).
 *
 * <p><b>Live sweep</b> is what used to be spread over two places: the readings table under the chart —
 * every figure at the point being measured, or at the cursor — and the Spectrum and Oscilloscope
 * previews of that point at the foot of the settings rail. It comes first, being what a reader watches
 * while a sweep runs. The three standard tabs follow in the handover's order.</p>
 *
 * <p><b>Noise modulation</b> (sweep/noiseModulation.ts) is the THD-vs-amplitude screen's alone: it
 * compares one tone's noise across levels, which a frequency sweep or an IMD sweep does not have. It
 * is `hidden` elsewhere rather than left out, so the open tab stored per kind keeps one list of ids.</p>
 *
 * <p>The ids are stored (the open tab, per kind, on `ui.railPins`).</p>
 */
export function sweepDrawerTabs(noiseModulation = false): DrawerTabSpec[] {
  return [
    { id: 'live', label: 'Live sweep', paths: LIVE_SWEEP_ICON, ink: '#0e7490' },
    { id: 'noise-modulation', label: 'Noise modulation', paths: NOISE_MODULATION_ICON, ink: '#be185d', hidden: !noiseModulation },
    { id: 'readouts', label: 'Readouts', paths: DRAWER_ICON.readouts, ink: '#059669' },
    { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
    { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
    { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
  ]
}
