import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The potentiometer-tracking screen's icon rail, top to bottom, in the stepped measurements' shape.
 *
 * <p><b>Tracking</b> is PotTrackingConfigPanel: the tone, its level, the speed and the reference.
 * View is PotTrackingDisplayPanel cut three ways by its `section` prop: <b>Tolerance</b> (what the
 * curve is judged against -- here rather than with the run, because changing it re-judges a run
 * already on screen), <b>Range</b> (the two axes) and <b>Display</b>.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — and must not be renamed.</p>
 */
export const POT_TRACKING_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'tracking', label: 'Tracking', title: 'Potentiometer tracking', icon: 'sine', tone: 'orange', group: 'setup' },
  { id: 'tolerance', label: 'Tolerance', title: 'Tolerance', icon: 'rangeY', tone: 'green', group: 'view' },
  { id: 'range', label: 'Range', title: 'Axis ranges', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** The View items PotTrackingDisplayPanel draws, one instance each. */
export const POT_TRACKING_DISPLAY_SECTIONS = ['tolerance', 'range', 'display'] as const

/** A ruler, as the other screens' Measurements tabs draw it. */
const MEASUREMENTS_ICON = ['M3 8h18v8H3z', 'M7 8v3', 'M11 8v4', 'M15 8v3', 'M19 8v4']

/** The results drawer's tabs, left to right. The ids are stored (the open tab, per kind). */
export const POT_TRACKING_DRAWER_TABS: readonly DrawerTabSpec[] = [
  { id: 'measurements', label: 'Measurements', paths: MEASUREMENTS_ICON, ink: '#0d9488' },
  { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
  { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
]
