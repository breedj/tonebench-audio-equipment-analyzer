import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The impedance screen's icon rail, top to bottom (HANDOVER.md §3.6, ported 2026-12-09).
 *
 * <p>Setup is the four sections of ImpedanceConfigPanel as four items — <b>Stimulus</b> (the panel's
 * "Measurement settings"), <b>Fixture</b>, <b>Calibrate</b> and <b>Advanced</b>, the handover's names.
 * The panel is one form, so it is mounted once, in the Stimulus item, and the other three sections
 * are carried into their own items by RailItemPortal (layout/railItemContext.ts).</p>
 *
 * <p>View is <b>Range</b> — the frequency, |Z| and phase windows together, the frequency window first
 * since it is the one both views have — and <b>Display</b>. The handover drew the three windows as
 * three items; they are one here as on the frequency response, whose Range item set the pattern: two
 * of the three exist under the |Z| and phase view only, and an item that opens on nothing under the
 * complex plane would be a button that does nothing.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — and must not be renamed.</p>
 */
export const IMPEDANCE_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'stimulus', label: 'Stimulus', title: 'Measurement settings', icon: 'waveform', tone: 'orange', group: 'setup' },
  { id: 'fixture', label: 'Fixture', title: 'Fixture', icon: 'resistor', tone: 'teal', group: 'setup' },
  { id: 'calibrate', label: 'Calibrate', title: 'Calibration', icon: 'target', tone: 'teal', group: 'setup' },
  { id: 'advanced', label: 'Advanced', title: 'Advanced', icon: 'sliders', tone: 'amber', group: 'setup' },
  { id: 'range', label: 'Range', title: 'Axis ranges', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** A table: the Readings panel's own subject. */
const READINGS_ICON = ['M3 5h18v14H3z', 'M3 10h18', 'M3 14.5h18', 'M9 5v14']

/**
 * The impedance screen's results drawer tabs, left to right: <b>Readings</b> first (the handover's
 * "first tab"), <b>Readouts</b> (its figures as large tiles, impedance/readoutTiles.ts), then the
 * three standard tabs. The ids are stored (the open tab, per kind).
 */
export function impedanceDrawerTabs(): DrawerTabSpec[] {
  return [
    { id: 'readings', label: 'Readings', paths: READINGS_ICON, ink: '#0d9488' },
    { id: 'readouts', label: 'Readouts', paths: DRAWER_ICON.readouts, ink: '#059669' },
    { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
    { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
    { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
  ]
}
