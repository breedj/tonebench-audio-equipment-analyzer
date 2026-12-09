import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The oscilloscope's icon rail, top to bottom (HANDOVER.md §3.4, ported 2026-12-09).
 *
 * <p>Setup: <b>Generator</b>, <b>Acquire</b> (ScopeConfigPanel's Acquisition section, with the Record
 * panel under it until the chart card's status strip carries what it says), <b>Trigger</b> (the same
 * panel's Trigger section, portalled out), <b>Filters</b> and <b>Mask</b>. View: <b>Vertical</b>,
 * <b>Math</b> and <b>Display</b> — ScopeDisplayPanel, mounted once in Display with its Vertical,
 * Math and Mask sections portalled out, as the impedance and impulse screens do with their one-form
 * panels.</p>
 *
 * <p>Mask is under Setup because the handover puts it there: it is set up once against a reference
 * and then judges every record, where the View items are turned while looking.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — and must not be renamed. The
 * hues are each panel's own header hue from panels/panelIcons.ts, so a rail button and the panel it
 * opens agree.</p>
 */
export const SCOPE_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'generator', label: 'Generator', title: 'Generator', icon: 'sine', tone: 'orange', group: 'setup' },
  { id: 'acquire', label: 'Acquire', title: 'Acquisition', icon: 'waveform', tone: 'orange', group: 'setup' },
  { id: 'trigger', label: 'Trigger', title: 'Trigger', icon: 'trigger', tone: 'red', group: 'setup' },
  { id: 'filters', label: 'Filters', title: 'Filter patch', icon: 'sliders', tone: 'violet', group: 'setup' },
  { id: 'mask', label: 'Mask', title: 'Mask', icon: 'shield', tone: 'red', group: 'setup' },
  { id: 'vertical', label: 'Vertical', title: 'Vertical', icon: 'rangeY', tone: 'violet', group: 'view' },
  { id: 'math', label: 'Math', title: 'Math', icon: 'formula', tone: 'violet', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** A ruler: the readings a reader picked. */
const MEASUREMENTS_ICON = ['M3 8h18v8H3z', 'M7 8v3', 'M11 8v4', 'M15 8v3', 'M19 8v4']

/**
 * The oscilloscope's results drawer tabs, left to right: <b>Selected measurements</b> and
 * <b>Reading over time</b> (what used to be under the chart, in that order), then the three standard
 * tabs. The ids are stored (the open tab, per kind).
 */
export function scopeDrawerTabs(): DrawerTabSpec[] {
  return [
    { id: 'measurements', label: 'Selected measurements', paths: MEASUREMENTS_ICON, ink: '#4f46e5' },
    { id: 'trend', label: 'Reading over time', paths: DRAWER_ICON.harmonics, ink: '#4f46e5' },
    { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
    { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
    { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
  ]
}
