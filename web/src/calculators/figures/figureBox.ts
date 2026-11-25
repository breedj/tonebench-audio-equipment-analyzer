/**
 * The box every calculator figure is drawn in, and the names of the figures there are.
 *
 * <p><b>One box for all of them</b>, so the dialog's layout does not move as the reader walks the
 * launcher: a figure that is taller on one calculator than the next pushes the results down and the
 * card's height with them. 520 × 190 is the manual's own schematic proportion
 * (`ImpedancePage.vue`'s fixture figure), which the figure CSS is already sized for.</p>
 *
 * <p><b>The names are a frozen list, not a free string</b>, for the reason the icon tables here are:
 * the thing that breaks silently is a figure a calculator asks for and nothing draws, which renders
 * as a blank well rather than an error. `catalogue.test.ts` checks every name a calculator asks for
 * against this list, and `figureBox.test.ts` checks that `CalculatorFigure.vue` has a branch for
 * every name in it — the two directions, so neither a missing drawing nor an orphan one survives.</p>
 */

export const FIGURE_WIDTH = 520
export const FIGURE_HEIGHT = 190

/** The `viewBox` every figure declares, so the audit has one string to compare against. */
export const FIGURE_VIEWBOX = `0 0 ${FIGURE_WIDTH} ${FIGURE_HEIGHT}`

/**
 * Every figure the calculators draw.
 *
 * <p>Roughly half the thirty-six calculators earn one; the rest are fields and answers, because a
 * figure that merely decorates a number is furniture — there is nothing to draw for a dB ratio.</p>
 *
 * <p><b>This list grows a phase at a time, and must name only figures that exist.</b> Both audits
 * read it: `catalogue.test.ts` checks every name a calculator asks for is in here, and
 * `figureBox.test.ts` checks `CalculatorFigure.vue` has a branch for every name in here. A name
 * added ahead of its drawing fails the second, which is the point — it is the one direction that
 * catches a blank well.</p>
 */
export const FIGURE_NAMES = Object.freeze([
  // Levels & ratios
  'crest',
  // Electrical
  'ohms-law',
  'divider',
  'reactance',
  'q-bell',
  // Acoustics
  'inverse-square',
  'comb',
  // Loudspeaker & power amp
  'array-wiring',
  'l-pad',
  // Tube amplifier
  'opt-load',
  // Analyzer & workshop
  'fft-bin',
  'colour-bands',
] as const)

export type FigureName = (typeof FIGURE_NAMES)[number]

export function isFigureName(name: string): name is FigureName {
  return (FIGURE_NAMES as readonly string[]).includes(name)
}

/** Whether a point is inside the box — what the in-box audits assert of every coordinate. */
export function insideFigureBox(x: number, y: number): boolean {
  return x >= 0 && x <= FIGURE_WIDTH && y >= 0 && y <= FIGURE_HEIGHT
}
