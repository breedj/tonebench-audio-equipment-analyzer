/**
 * The six icons at the right of the app header — the calculators, the filter designer, the
 * manual, About, Report an issue and Configuration. Joost’s own drawings, supplied as
 * docs/design/icon-*.svg on 2026-10-12 and docs/design/filter-bandpass.svg on 2026-11-29.
 *
 * <p><b>Each carries its own hue and its own translucent fill, and that is the point of them.</b>
 * The old set was four grey outlines that only differed in shape, so finding the one you wanted
 * meant reading all four; a book, a circle, a bug and a gear in amber, blue, red and violet are
 * told apart at a glance. The fill is the stroke colour at 18 %, so each is a tinted shape rather
 * than a line drawing, and it is the one thing here that does <i>not</i> follow the theme: these
 * hues are the mark’s own, and a dark-theme twin for each would be six more values to keep in
 * step for no gain — all six are already light enough to carry on the near-black header.</p>
 *
 * <p><b>A module rather than a table inside the component</b>, for this project’s usual reason:
 * the geometry is data, nothing in a <code>.vue</code> is testable here, and a glyph that leaves
 * its own box overlaps its neighbour rather than being clipped — which looks deliberate.</p>
 */

export type HeaderIconName = 'manual' | 'about' | 'bug' | 'config' | 'calculators' | 'filters'

export interface HeaderIconDrawing {
  /** The stroke colour; the filled shape repeats it at 18 %. */
  stroke: string
  /** The shape that takes the translucent fill. */
  filled:
    | { kind: 'path'; d: string }
    | { kind: 'circle'; cx: number; cy: number; r: number }
    | { kind: 'rect'; x: number; y: number; width: number; height: number; rx: number }
  /**
   * Whether the filled shape is stroked as well as tinted. Default true.
   *
   * <p>False only where the drawing strokes a <i>different</i> path instead, which is what a
   * chart figure does: its fill is closed along the baseline to make an area, and stroking that
   * closure would draw stubs down to the axis that the drawing does not have.</p>
   */
  strokeFilled?: boolean
  /** Everything drawn as a line on top of it, at the shared 1.8 weight. */
  outline: string
  /**
   * A thinner dashed line over the rest — a dimension rather than part of the shape.
   *
   * <p>Its own field because it needs both its own weight and its own dash, and because what it
   * says is of a different kind: the outline is what the thing <i>is</i>, this is a measurement
   * marked on it.</p>
   */
  dashed?: string
}

export const HEADER_ICON_DRAWINGS: Record<HeaderIconName, HeaderIconDrawing> = {
  manual: {
    stroke: '#d97706',
    filled: { kind: 'path', d: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z' },
    outline: 'M5 17a3 3 0 0 1 3-3h11',
  },
  about: {
    stroke: '#2563eb',
    filled: { kind: 'circle', cx: 12, cy: 12, r: 9 },
    outline: 'M12 11v5M12 8h.01',
  },
  bug: {
    stroke: '#dc2626',
    filled: { kind: 'rect', x: 7, y: 7, width: 10, height: 13, rx: 5 },
    outline: 'M9 7a3 3 0 0 1 6 0M3 13h4M17 13h4M4 7l3 2M20 7l-3 2M4 19l3-2M20 19l-3-2',
  },
  // Teal, because the hue has to miss all four above: amber, blue, red and violet are taken, and
  // this is the furthest free stretch of the wheel from every one of them. It is a tone the app
  // already names (`--kind-teal-*`), and its other uses -- the fixture and calibration panels, the
  // manual's Wiring group -- are surfaces a reader never has in view beside the header.
  //
  // The body takes the translucent fill and the outline is the display bar over two rows of keys,
  // the keys drawn as zero-length strokes the way `about`'s own dot is. That works because the
  // component sets stroke-linecap="round"; square caps would render each as nothing.
  calculators: {
    stroke: '#0d9488',
    filled: { kind: 'rect', x: 5, y: 3, width: 14, height: 18, rx: 2.5 },
    outline: 'M8.5 7.5h7M9 12.5h.01M12 12.5h.01M15 12.5h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01',
  },
  // A bandpass on its axes, with the bandwidth dashed across it -- Joost's own drawing, supplied
  // as docs/design/filter-bandpass.svg on 2026-11-29 and replacing the low-pass skirt that was
  // here. A response curve is the one thing that says "filter" without a label, and a bell says it
  // more plainly than a skirt does at 20 px: a skirt leaving the box at one edge reads as a corner
  // of something, where a bell is closed and unmistakable. It is still the only open outline in a
  // row of six closed ones -- a book, a disc, a bug, a calculator body and a cog.
  //
  // THE ONLY DRAWING HERE WITH A SEPARATE FILL. Its area is closed along the baseline (`v2H4z`) to
  // make the tint, and stroking that closure would draw two stubs down to the x axis which the
  // drawing does not have -- hence `strokeFilled: false` and the axes carried in `outline` with
  // the curve. The dashed bandwidth is thinner because it is a dimension rather than part of the
  // shape, which is also why it is its own field.
  //
  // Pink, which is NOT this feature's own hue and is the one departure worth recording: filters are
  // violet everywhere else in the app -- the chain curve, the dialog's own icon, the rail's accent
  // -- but violet is the cog's in this row, and the row's rule is that a reader finds an icon by
  // its colour. Two violet glyphs side by side would cost more than matching the feature does. Pink
  // is a tone the app already names (`--kind-pink-*`) and the furthest free stretch of the wheel
  // from amber, blue, red, teal and violet. The new drawing keeps it, so nothing in that row moves.
  filters: {
    stroke: '#db2777',
    filled: { kind: 'path', d: 'M4 19c4 0 5-12 8.5-12S17 19 21 19v2H4z' },
    strokeFilled: false,
    outline: 'M3 3v18h18M4 19c4 0 5-12 8.5-12S17 19 21 19',
    dashed: 'M7.6 10.6h9.8',
  },
  // The cog is the app's own, not the supplied drawing's: eight straight spokes around a circle
  // read as a sun at 20 px rather than as a gear (Joost, 2026-10-12). It keeps the new set's violet,
  // which is the half of that drawing that was the point.
  config: {
    stroke: '#7c3aed',
    filled: { kind: 'circle', cx: 12, cy: 12, r: 3 },
    outline:
      'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
  },
}
