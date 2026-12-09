import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The output-impedance screen's icon rail, top to bottom (ported 2026-12-09). The handover draws no
 * page for this kind; it takes the stepped frequency response's shape, as crosstalk does.
 *
 * <p><b>Sweep</b> is OutputImpedanceConfigPanel, the whole settings form, loads included. View is
 * OutputImpedanceDisplayPanel cut in two by its `section` prop: <b>Range</b> is the ohms axis (with its
 * scale and the damping-factor and phase switches that hang axes on it), the phase window and the
 * frequency window; <b>Display</b> the line style and Autofit when done. Autofit moved onto the chart
 * card, the annotations to the drawer.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — and must not be renamed.</p>
 */
export const OUTPUT_IMPEDANCE_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'sweep', label: 'Sweep', title: 'Sweep', icon: 'sine', tone: 'orange', group: 'setup' },
  { id: 'range', label: 'Range', title: 'Axis ranges', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** A ruler, as the frequency response's Measurements tab draws it. */
const MEASUREMENTS_ICON = ['M3 8h18v8H3z', 'M7 8v3', 'M11 8v4', 'M15 8v3', 'M19 8v4']

/**
 * The output-impedance screen's results drawer tabs, left to right: the readings that used to sit
 * under the settings rail, then the three standard tabs. The ids are stored (the open tab, per kind).
 */
export const OUTPUT_IMPEDANCE_DRAWER_TABS: readonly DrawerTabSpec[] = [
  { id: 'measurements', label: 'Measurements', paths: MEASUREMENTS_ICON, ink: '#0d9488' },
  { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
  { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
  { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
]
