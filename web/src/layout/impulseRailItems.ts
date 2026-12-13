import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The impulse response screen's icon rail, top to bottom (HANDOVER.md §3.2, ported 2026-12-09).
 *
 * <p>Setup is ImpulseResponseConfigPanel's sections: <b>Stimulus</b> (the panel's "Measurement
 * settings", with Harmonics under it when the stimulus extracts them), <b>Gate</b> and
 * <b>Reference</b>. The panel is one form, so it is mounted once, in the Stimulus item, and the other
 * two are carried into their own items by RailItemPortal, as on the impedance screen.</p>
 *
 * <p>View is ImpulseResponseDisplayPanel's: <b>Decay</b> (the decay surfaces' analysis — FFT length,
 * span, slices, start, rise time, or the burst decay's periods and resolution), <b>Range</b> (every
 * axis window of the view on screen) and <b>Display</b> (the view itself, and how it is drawn). One
 * panel, mounted in Display, with Decay and Range portalled out. Decay is offered under every view
 * and says where it applies, an item that came and went with the view being a pin that moved.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — and must not be renamed.</p>
 */
export const IMPULSE_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'stimulus', label: 'Stimulus', title: 'Measurement settings', icon: 'sine', tone: 'orange', group: 'setup' },
  { id: 'gate', label: 'Gate', title: 'Gate', icon: 'gate', tone: 'teal', group: 'setup' },
  { id: 'reference', label: 'Reference', title: 'Reference', icon: 'target', tone: 'indigo', group: 'setup' },
  { id: 'decay', label: 'Decay', title: 'Decay analysis', icon: 'waveform', tone: 'violet', group: 'view' },
  { id: 'range', label: 'Range', title: 'Axis ranges', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** A list of rows: what the run on screen was measured with. */
const MEASUREMENT_ICON = ['M4 6h16', 'M4 12h16', 'M4 18h10']

/** A decay falling away to the right, with its fitted line: the room-acoustics readings. */
const ACOUSTICS_ICON = ['M3 5c4 0 6 3 8 7s4 7 10 7', 'M3 5l18 14']

/**
 * The impulse screen's results drawer tabs, left to right: <b>Measurement</b> (what the impulse on
 * screen was taken with), <b>Acoustics</b> (its step response and energy decay figures),
 * then the three standard tabs. The ids are stored (the open tab, per kind).
 */
export function impulseDrawerTabs(): DrawerTabSpec[] {
  return [
    { id: 'measurement', label: 'Measurement', paths: MEASUREMENT_ICON, ink: '#0d9488' },
    // The step response's and the energy decay's readings, read beside whichever view is on screen.
    { id: 'acoustics', label: 'Acoustics', paths: ACOUSTICS_ICON, ink: '#7c3aed' },
    { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
    { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
    { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
  ]
}
