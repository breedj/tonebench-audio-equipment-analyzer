import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The input-noise screen's icon rail, top to bottom.
 *
 * <p><b>Gain</b> and <b>Noise</b> are InputNoiseConfigPanel's two sections, one form mounted in Gain
 * with Noise carried to its own item by `RailItemPortal`. View is InputNoiseDisplayPanel cut two
 * ways by its `section` prop: <b>Range</b> (the frequency window and the density axis) and
 * <b>Display</b>.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — and must not be renamed.</p>
 */
export const INPUT_NOISE_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'gain', label: 'Gain', title: 'Gain pass', icon: 'sine', tone: 'violet', group: 'setup' },
  { id: 'noise', label: 'Noise', title: 'Noise pass', icon: 'rangeY', tone: 'green', group: 'setup' },
  { id: 'range', label: 'Range', title: 'Axis range', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** The View items InputNoiseDisplayPanel draws, one instance each. */
export const INPUT_NOISE_DISPLAY_SECTIONS = ['range', 'display'] as const

/** A ruler, as the other screens' Measurements tabs draw it. */
const MEASUREMENTS_ICON = ['M3 8h18v8H3z', 'M7 8v3', 'M11 8v4', 'M15 8v3', 'M19 8v4']

/** The results drawer's tabs, left to right. The ids are stored (the open tab, per kind). */
export const INPUT_NOISE_DRAWER_TABS: readonly DrawerTabSpec[] = [
  { id: 'measurements', label: 'Measurements', paths: MEASUREMENTS_ICON, ink: '#0d9488' },
  { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
  { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
  { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
]
