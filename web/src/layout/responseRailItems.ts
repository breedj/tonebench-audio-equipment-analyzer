import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The frequency-response screen's icon rail — the chirp (`FrequencyResponse`) and the stepped sine
 * (`SteppedResponse`), which share one screen in App.vue (`isFrequencyResponse`) — top to bottom
 * (HANDOVER.md §3.3, ported 2026-12-09).
 *
 * <p><b>Generator</b> is the measurement's own settings panel, the chirp's or the stepped sweep's.
 * <b>Stability</b> is the margins panel, which only the Nyquist and Nichols views can fill; the item is
 * there under every projection all the same, so a pin on it is not dropped by switching to Bode and
 * back, and under the other three it says where the margins are read.</p>
 *
 * <p>View is the old display rail: <b>Range</b> is every axis window the projection has — the level or
 * gain window under Bode, the Nichols gain window, the pole–zero window, the frequency window and the
 * delay window — which come and go with the projection, so the section holding the pin and the close
 * button changes hands (layout/railItemContext.ts). <b>Display</b> is the rest. Autofit moved to the
 * chart, as on the other ported screens.</p>
 *
 * <p><b>The ids are stored</b> — `ui.railPins` keeps them per kind — so they are the same on both
 * kinds and must not be renamed.</p>
 */
export const RESPONSE_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'generator', label: 'Generator', title: 'Measurement settings', icon: 'sine', tone: 'orange', group: 'setup' },
  { id: 'stability', label: 'Stability', title: 'Stability', icon: 'shield', tone: 'red', group: 'setup' },
  { id: 'range', label: 'Range', title: 'Axis ranges', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** Two crosses and a ring, as the pole–zero map draws them. */
const POLES_ICON = ['M3 6l5 5M8 6l-5 5', 'M3 14l5 5M8 14l-5 5', 'M14 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0']
/** A fraction bar with a term over it and a term under it. */
const FORMULA_ICON = ['M5 12h14', 'M12 4v4', 'M10 6h4', 'M10 18h4']
/** A ruler. */
const MEASUREMENTS_ICON = ['M3 8h18v8H3z', 'M7 8v3', 'M11 8v4', 'M15 8v3', 'M19 8v4']
/** A table on the left and two small charts on the right — the sweep screens' own Live sweep icon. */
const LIVE_SWEEP_ICON = ['M3 5h8v14H3z', 'M3 10h8', 'M3 14h8', 'M14 5h7v6h-7z', 'M14 13h7v6h-7z']

/** What decides which of the response drawer's tabs exist. */
export interface ResponseDrawerViews {
  /** The stepped sine, whose points have a spectrum and a waveform to look inside. */
  stepped: boolean
  /** A projection with a fitted model on screen — anything but Bode, on a run with a complex response. */
  fitted: boolean
}

/**
 * The frequency-response screen's results drawer tabs, left to right (HANDOVER.md §3.3).
 *
 * <p><b>Poles & zeros</b> and <b>Transfer function</b> are the fit, which exists under the four complex
 * projections and not under Bode, so there they are hidden — their bodies stay mounted, the charts
 * reading the fit from the Poles & zeros panel. <b>Live sweep</b> is the stepped sine's alone: the
 * spectrum and the waveform behind the point being measured, which used to hang at the foot of the
 * settings rail; a chirp excites the whole band at once and has no such capture. Then Measurements,
 * and the three standard tabs.</p>
 *
 * <p>The ids are stored (the open tab, per kind, on `ui.railPins`).</p>
 */
export function responseDrawerTabs(views: ResponseDrawerViews): DrawerTabSpec[] {
  return [
    { id: 'live', label: 'Live sweep', paths: LIVE_SWEEP_ICON, ink: '#0e7490', hidden: !views.stepped },
    { id: 'poles', label: 'Poles & zeros', paths: POLES_ICON, ink: '#7c3aed', hidden: !views.fitted },
    { id: 'formula', label: 'Transfer function', paths: FORMULA_ICON, ink: '#2563eb', hidden: !views.fitted },
    { id: 'readouts', label: 'Readouts', paths: DRAWER_ICON.readouts, ink: '#059669' },
    { id: 'measurements', label: 'Measurements', paths: MEASUREMENTS_ICON, ink: '#0d9488' },
    { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
    { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
    { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
  ]
}
