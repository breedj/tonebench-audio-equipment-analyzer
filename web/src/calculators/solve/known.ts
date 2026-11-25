/**
 * Which boxes are the knowns, when more of them hold numbers than the relation needs.
 *
 * <p><b>The rule: the most recently touched `arity` boxes win.</b> Type V, type I, then type R —
 * you now plainly want V from I and R, not an error, and not the first two you happened to fill in.
 * That is how every bench calculator behaves and it is the only rule that does not fight the reader:
 * the alternative, refusing until a box is cleared, makes the reader do bookkeeping the calculator
 * could do for them.</p>
 *
 * <p>The boxes the rule displaces are not cleared — they are recomputed, and named in the amber note
 * so the reader can see <em>which</em> of what they typed is being ignored. Silently overwriting a
 * figure somebody typed, with nothing on screen saying so, is the fault this exists to avoid.</p>
 *
 * <p>In a module of its own, rather than in the dialog, for this project's usual reason: nothing in
 * a `.vue` is testable here, and a precedence rule got subtly wrong is invisible — the calculator
 * answers, it simply answers the wrong question.</p>
 */

export interface Knowns<K extends string> {
  /** The `arity` boxes whose values are to be believed, most recently touched first. */
  known: K[]
  /** Boxes that hold a number which is about to be recomputed over, in `present` order. */
  displaced: K[]
}

/**
 * @param touchOrder Every box committed so far, oldest first, most recent last. A box touched twice
 *   may appear twice; only its last position counts.
 * @param present The boxes that currently hold a finite number.
 * @param arity How many the relation needs.
 */
export function knownsFrom<K extends string>(
  touchOrder: readonly K[],
  present: readonly K[],
  arity: number,
): Knowns<K> {
  const held = new Set(present)

  // Most recent first, each box once. A box touched and then emptied is not a candidate.
  const byRecency: K[] = []
  for (let i = touchOrder.length - 1; i >= 0; i -= 1) {
    const key = touchOrder[i]
    if (held.has(key) && !byRecency.includes(key)) byRecency.push(key)
  }

  // A box holding its default was never touched, so it ranks below every box that was — but it is
  // still a candidate, or a calculator opened at its defaults would answer nothing.
  const candidates = [...byRecency, ...present.filter((key) => !byRecency.includes(key))]

  const known = candidates.slice(0, Math.max(0, arity))
  const displaced = present.filter((key) => !known.includes(key))
  return { known, displaced }
}

/** The knowns as a sparse record, which is what `solveRelation` takes. */
export function knownValues<K extends string>(
  known: readonly K[],
  values: Readonly<Record<string, number>>,
): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {}
  for (const key of known) {
    const value = values[key]
    if (value !== undefined && Number.isFinite(value)) out[key] = value
  }
  return out
}

/**
 * The amber line for a calculator given more than it needs.
 *
 * <p>Null when nothing was displaced, which is the ordinary case — a note that is always there is
 * furniture rather than information.</p>
 */
export function displacedNote<K extends string>(
  displaced: readonly K[],
  labelOf: (key: K) => string,
  known: readonly K[],
): string | null {
  if (displaced.length === 0) return null
  const ignored = displaced.map(labelOf).join(' and ')
  const used = [...known].map(labelOf).join(' and ')
  return `${ignored} ${displaced.length === 1 ? 'is' : 'are'} computed from ${used}. Clear a box to solve for a different pair.`
}
