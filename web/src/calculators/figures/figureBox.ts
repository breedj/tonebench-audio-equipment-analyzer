/**
 * The box every calculator figure is drawn in, the figures there are, and what one is handed.
 *
 * <p><b>One width, a height per figure.</b> 750 is the designs' own width and is every figure's,
 * so the card scales them all alike and the strokes and type come out the same weight from one
 * calculator to the next — which is the thing a reader actually notices, and the thing a figure
 * drawn in a narrower box would break the moment the CSS stretched it to the card. The height is
 * the design's own, from 150 for a row of aligned scales to 296 for the inverse-square cone,
 * because a figure squashed to a shared height is a figure redrawn rather than implemented. The
 * layout-stability argument for one height does not survive contact with the dialog: the number of
 * field cards and answers already differs from one calculator to the next, so walking the launcher
 * moves the page whatever the figures do.</p>
 *
 * <p><b>Ohm's law is the one departure from the designs' geometry.</b> `CalcOhm.html` draws its
 * loop in a 500 × 230 box where every other figure is 750 wide; stretched to the card that would
 * render its strokes and type half again the size of its neighbours', which reads as one
 * calculator's figure being zoomed. It is laid out across the same 750 instead, with the design's
 * own content.</p>
 *
 * <p><b>The names are a frozen table, not a free string</b>, for the reason the icon tables here
 * are: the thing that breaks silently is a figure a calculator asks for and nothing draws, which
 * renders as a blank well rather than an error. `catalogue.test.ts` checks every name a calculator
 * asks for is in this table, and `figureBox.test.ts` checks that `CalculatorFigure.vue` has a
 * branch for every name in it, that each figure declares the box this table gives it, and that
 * every coordinate in it is inside that box — the two directions, so neither a missing drawing nor
 * an orphan one survives.</p>
 */

/** The width the designs draw every figure at, and the width every redrawn one takes. */
export const FIGURE_WIDTH = 750

/** The box the figures were drawn in before the designs — see the transitional note below. */
export const LEGACY_BOX = Object.freeze({ width: 520, height: 190 })

/**
 * The pre-design box's own `viewBox`.
 *
 * <p>Read by the figures that have not taken their design yet, and by nothing else — so the import
 * is itself the marker for which those are, and the day the last one is redrawn this export and the
 * width column above go together.</p>
 */
export const LEGACY_VIEWBOX = `0 0 ${LEGACY_BOX.width} ${LEGACY_BOX.height}`

/**
 * Every figure the calculators draw, against its own box.
 *
 * <p>Thirty-three of the thirty-seven calculators earn one. The four that do not — level units, the
 * two dB ratios and adding levels — have nothing to draw that their own boxes do not already say,
 * and the designs give them no figure either.</p>
 *
 * <p><b>The width column is transitional and says which figures have taken the designs.</b> Every
 * redrawn figure is 750 wide, which is what the designs draw and what makes the strokes and type
 * come out one weight from calculator to calculator; the ones still at 520 are the pre-design
 * drawings, which take their design a section at a time. When the last one moves, the width is one
 * number again and this column collapses. Nothing but this table needs to know, because the audit
 * reads each figure against its own entry.</p>
 *
 * <p><b>It grows a section at a time, and must name only figures that exist.</b> A name added ahead
 * of its drawing fails `figureBox.test.ts`, which is the point: it is the one direction that
 * catches a blank well.</p>
 */
export const FIGURE_BOXES = Object.freeze({
  // Levels & ratios
  crest: { width: FIGURE_WIDTH, height: 230 },
  'ratio-scales': { width: FIGURE_WIDTH, height: 150 },
  'thd-spectrum': { width: FIGURE_WIDTH, height: 200 },
  // Electrical
  'ohms-law': { width: FIGURE_WIDTH, height: 230 },
  'resistors-together': { width: FIGURE_WIDTH, height: 210 },
  divider: { width: FIGURE_WIDTH, height: 280 },
  reactance: { width: FIGURE_WIDTH, height: 220 },
  'time-constant': { width: FIGURE_WIDTH, height: 240 },
  'q-bell': { width: FIGURE_WIDTH, height: 230 },
  // Acoustics
  'inverse-square': { width: FIGURE_WIDTH, height: 296 },
  wavelength: { width: FIGURE_WIDTH, height: 190 },
  'speed-of-sound': { width: FIGURE_WIDTH, height: 200 },
  'delay-distance': { width: FIGURE_WIDTH, height: 170 },
  comb: { width: FIGURE_WIDTH, height: 226 },
  // Loudspeaker & power amp
  sensitivity: { width: FIGURE_WIDTH, height: 216 },
  'spl-from-power': { width: FIGURE_WIDTH, height: 244 },
  'amplifier-power': { width: FIGURE_WIDTH, height: 160 },
  'array-wiring': { width: FIGURE_WIDTH, height: 200 },
  'damping-factor': { width: FIGURE_WIDTH, height: 214 },
  'l-pad': { width: FIGURE_WIDTH, height: 220 },
  // Tube amplifier
  'opt-load': { width: FIGURE_WIDTH, height: 226 },
  'plate-dissipation': { width: FIGURE_WIDTH, height: 160 },
  'cathode-bias': { width: FIGURE_WIDTH, height: 246 },
  'psu-ripple': { width: FIGURE_WIDTH, height: 196 },
  'filament-dropper': { width: FIGURE_WIDTH, height: 232 },
  // Analyzer & workshop
  'fft-bin': LEGACY_BOX,
  'colour-bands': LEGACY_BOX,
} as const)

export type FigureName = keyof typeof FIGURE_BOXES

export const FIGURE_NAMES: readonly FigureName[] = Object.freeze(
  Object.keys(FIGURE_BOXES) as FigureName[],
)

export function isFigureName(name: string): name is FigureName {
  return Object.prototype.hasOwnProperty.call(FIGURE_BOXES, name)
}

export function figureBox(name: FigureName): { width: number; height: number } {
  return FIGURE_BOXES[name]
}

/** The `viewBox` a figure declares, so the audit has one string to compare each against. */
export function figureViewBox(name: FigureName): string {
  const box = FIGURE_BOXES[name]
  return `0 0 ${box.width} ${box.height}`
}

/** Whether a point is inside a named figure's box — what the in-box audits assert of every one. */
export function insideFigureBox(name: FigureName, x: number, y: number): boolean {
  const box = FIGURE_BOXES[name]
  return x >= 0 && x <= box.width && y >= 0 && y <= box.height
}

/**
 * What every figure is handed.
 *
 * <p><b>The values and the answers, not the entry</b>: a figure draws one calculator's arithmetic
 * and has no business reading its label, its blurb or its section. `values` is the field set with
 * whatever a relation solved folded in — the same `effective` the boxes show — so a figure of
 * Ohm's law marks the current whether the reader typed it or the solver filled it.</p>
 *
 * <p>Every figure declares exactly this, which is what lets `CalculatorFigure` hand the same pair
 * to all of them and `figureBox.test.ts` read one shape when it audits them.</p>
 */
export interface FigureProps {
  values: Readonly<Record<string, number>>
  outputs: Readonly<Record<string, number | string | null>>
}

/** A figure's number, or null where the box it comes from is empty. */
export function figureValue(values: Readonly<Record<string, number>>, id: string): number | null {
  const value = values[id]
  return Number.isFinite(value) ? value : null
}

/**
 * A quantity's number, wherever it lives: a box first, then an answer.
 *
 * <p>Which of the two a quantity is depends on the calculator rather than on the quantity: a
 * relation's corner frequency is a <em>box</em> on the time-constant calculator and an answer on
 * another, and `values` already carries whatever the solver filled in. One lookup rather than two
 * is what keeps a figure from reading an empty answer and printing nothing where the box beside it
 * has the figure — which is exactly what the time-constant figure did until this existed. Ids are
 * unique within a calculator, so there is nothing for the two to disagree about.</p>
 */
export function figureNumber(props: FigureProps, id: string): number | null {
  return figureValue(props.values, id) ?? figureOutput(props.outputs, id)
}

/** An answer's number, or null where it has none — an answer may legitimately be absent or a word. */
export function figureOutput(
  outputs: Readonly<Record<string, number | string | null>>,
  id: string,
): number | null {
  const value = outputs[id]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
