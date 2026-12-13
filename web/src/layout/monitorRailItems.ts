import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The monitor screen's icon rail, top to bottom, in pot tracking's shape.
 *
 * <p><b>Monitor</b> is MonitorConfigPanel: the stimulus, the interval, the duration and the record.
 * View is MonitorDisplayPanel cut three ways by its `section` prop: <b>Figures</b> (which figure on
 * each axis, which inputs, and the settle tolerances -- here rather than with the run, because they
 * re-read a run already on screen), <b>Range</b> (the value axis) and <b>Display</b>.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — and must not be renamed.</p>
 */
export const MONITOR_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'monitor', label: 'Monitor', title: 'Monitor', icon: 'sine', tone: 'red', group: 'setup' },
  { id: 'figures', label: 'Figures', title: 'Figures and tolerances', icon: 'rangeY', tone: 'green', group: 'view' },
  { id: 'range', label: 'Range', title: 'Axis range', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** The View items MonitorDisplayPanel draws, one instance each. */
export const MONITOR_DISPLAY_SECTIONS = ['figures', 'range', 'display'] as const

/** A ruler, as the other screens' Measurements tabs draw it. */
const MEASUREMENTS_ICON = ['M3 8h18v8H3z', 'M7 8v3', 'M11 8v4', 'M15 8v3', 'M19 8v4']

/** The results drawer's tabs, left to right. The ids are stored (the open tab, per kind). */
export const MONITOR_DRAWER_TABS: readonly DrawerTabSpec[] = [
  { id: 'measurements', label: 'Measurements', paths: MEASUREMENTS_ICON, ink: '#0d9488' },
  { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
  { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
  { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
]
