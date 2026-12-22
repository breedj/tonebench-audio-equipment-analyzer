import type { RailItemSpec } from './iconRail'
import { DRAWER_ICON, type DrawerTabSpec } from './resultsDrawer'

/**
 * The FFT screen's icon rail, top to bottom (HANDOVER.md §3.1, built 2026-12-08). Setup is the old
 * settings rail in its old order; View is the old display rail, Autofit having moved to the chart's
 * own header.
 *
 * <p><b>The ids are stored</b> — they are what `ui.railPins` keeps per kind — so renaming one drops
 * that pin on every bench. The labels and titles are free to change.</p>
 *
 * <p>Annotations and History were rail items until the results drawer existed (step 3,
 * 2026-12-09) and are drawer tabs now, as the handover gives them; a stored pin on either id is
 * dropped on read.</p>
 *
 * <p>The hues are the handover's (Generator orange, FFT green, Level violet, Frequency cyan, Display
 * pink, History amber) where it names one, and otherwise the panel's own header hue from
 * panels/panelIcons.ts, so a rail button and the header of the panel it opens agree.</p>
 */
export const FFT_RAIL_ITEMS: readonly RailItemSpec[] = [
  { id: 'generator', label: 'Generator', title: 'Generator', icon: 'sine', tone: 'orange', group: 'setup' },
  { id: 'fft', label: 'FFT', title: 'FFT settings', icon: 'bars', tone: 'green', group: 'setup' },
  { id: 'weighting', label: 'Weighting', title: 'Weighting', icon: 'sliders', tone: 'cyan', group: 'setup' },
  { id: 'filters', label: 'Filters', title: 'Filter patch', icon: 'sliders', tone: 'violet', group: 'setup' },
  { id: 'level', label: 'Level', title: 'Level range', icon: 'rangeY', tone: 'violet', group: 'view' },
  { id: 'freq', label: 'Freq.', title: 'Frequency range', icon: 'rangeX', tone: 'cyan', group: 'view' },
  { id: 'display', label: 'Display', title: 'Display', icon: 'eye', tone: 'pink', group: 'view' },
]

/** Which of the FFT screen's extra views the View menu has switched on. */
export interface FftDrawerViews {
  spectrogram: boolean
  oscilloscope: boolean
  harmonics: boolean
  otherPeaks: boolean
  ripple: boolean
  dynamicRange: boolean
  meters: boolean
  goniometer: boolean
}

/**
 * The FFT screen's results drawer tabs, left to right (step 3, 2026-12-09).
 *
 * <p><b>The four extra views are tabs, and the View menu decides which exist.</b> They used to stack
 * under the chart, the column scrolling to reach them — which the handover's frame does not have:
 * the chart card never scrolls and everything under it is the drawer (§1, §6.4). So a view switched
 * on is a tab, switched off is a hidden one — its body stays mounted, so the spectrogram keeps its
 * history — and switching one on opens the drawer on it. They come first,
 * being what a reader of a spectrum looks at while it runs; Annotations, Notes and History, the
 * handover's three standard tabs, follow in its order.</p>
 *
 * <p><b>Readouts is first and always offered</b> (2026-12-11, forum post #90): the large tiles a
 * reader at the bench watches while turning a trimmer, which is the reason to open the drawer at
 * all on a running spectrum.</p>
 *
 * <p><b>The ids are stored</b> (the open tab, per kind, on `ui.railPins`), like the rail's.</p>
 */
export function fftDrawerTabs(views: FftDrawerViews): DrawerTabSpec[] {
  return [
    { id: 'readouts', label: 'Readouts', paths: DRAWER_ICON.readouts, ink: '#059669' },
    { id: 'meters', label: 'Meters', paths: DRAWER_ICON.meters, ink: '#65a30d', hidden: !views.meters },
    { id: 'goniometer', label: 'Goniometer', paths: DRAWER_ICON.goniometer, ink: '#0d9488', hidden: !views.goniometer },
    { id: 'spectrogram', label: 'Spectrogram', paths: DRAWER_ICON.spectrogram, ink: '#0e7490', hidden: !views.spectrogram },
    { id: 'oscilloscope', label: 'Oscilloscope', paths: DRAWER_ICON.oscilloscope, ink: '#2563eb', hidden: !views.oscilloscope },
    { id: 'harmonics', label: 'Harmonics', paths: DRAWER_ICON.harmonics, ink: '#db2777', hidden: !views.harmonics },
    { id: 'other-peaks', label: 'Other peaks', paths: DRAWER_ICON.peaks, ink: '#ca8a04', hidden: !views.otherPeaks },
    { id: 'ripple', label: 'Ripple', paths: DRAWER_ICON.ripple, ink: '#0891b2', hidden: !views.ripple },
    { id: 'dynamic-range', label: 'Dynamic range', paths: DRAWER_ICON.dynamicRange, ink: '#4f46e5', hidden: !views.dynamicRange },
    { id: 'annotations', label: 'Annotations', paths: DRAWER_ICON.annotations, ink: '#7c3aed' },
    { id: 'notes', label: 'Notes', paths: DRAWER_ICON.notes, ink: '#16a34a' },
    { id: 'history', label: 'History', paths: DRAWER_ICON.history, ink: '#d97706' },
  ]
}
