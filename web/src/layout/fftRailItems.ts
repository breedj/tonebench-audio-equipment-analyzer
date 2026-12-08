import type { RailItemSpec } from './iconRail'

/**
 * The FFT screen's icon rail, top to bottom (HANDOVER.md §3.1, built 2026-12-08). Setup is the old
 * settings rail in its old order; View is the old display rail, Autofit having moved to the chart's
 * own header.
 *
 * <p><b>The ids are stored</b> — they are what `ui.railPins` keeps per kind — so renaming one drops
 * that pin on every bench. The labels and titles are free to change.</p>
 *
 * <p>Annotations and History are here for now only because the results drawer that the handover
 * gives them is step 3 of the redesign; until then the rail is the only place they can go once the
 * display column is gone.</p>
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
  { id: 'annotations', label: 'Annot.', title: 'Annotations', icon: 'notes', tone: 'violet', group: 'view' },
  { id: 'history', label: 'History', title: 'History', icon: 'clock', tone: 'amber', group: 'view' },
]
