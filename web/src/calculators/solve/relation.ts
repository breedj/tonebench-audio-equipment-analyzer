/**
 * "Fill in any k of N and get the rest" — the shape Ohm's law, the dB ratio, a time constant, a
 * Q↔bandwidth and a turns ratio all have.
 *
 * <p><b>Why an engine rather than a closed form per case.</b> Ohm's law over four quantities has six
 * pairs, and written out that is six hand-rolled solvers of which five are a rearrangement of the
 * other. A relation declares the one-step solvers it has — V = IR, P = VI — and this chains them,
 * so V and I give R and then P with no `{V, I} -> {R, P}` case written anywhere. The saving is small
 * on four quantities and the <em>test</em> is not: `relation.test.ts` enumerates every
 * `C(N, k)` subset and checks a solver chain exists for it, which is a completeness audit nobody has
 * to keep in step by hand.</p>
 *
 * <p><b>What a solver may assume.</b> Every value handed to it is finite, and every quantity marked
 * `positive` is greater than zero — `solveRelation` refuses before any solver runs. So a solver
 * divides freely by anything it declared `positive` in its `needs`, and returns `null` only for the
 * cases it cannot reach for reasons of its own (a square root of a negative, say).</p>
 */

export interface RelationQuantity<K extends string> {
  key: K
  label: string
  /** For the refusal messages, which name the control the reader is looking at. */
  unit: string
  /**
   * Greater than zero or there is no answer — a resistance, a frequency, a turns ratio. Refused up
   * front, which is what lets the solvers divide without guarding.
   */
  positive?: boolean
}

export interface RelationSolver<K extends string> {
  /** The quantities this step needs. All of them are finite, and the positive ones are > 0. */
  needs: readonly K[]
  /**
   * What this step <em>is</em>: the line that produces each quantity it answers, keyed by that
   * quantity.
   *
   * <p><b>Keyed rather than a list, and that is what keeps the formula card honest.</b> The card
   * marks the arithmetic that actually ran, and a step can fire while contributing only some of
   * what it could: given V and R, Ohm's law reaches I, and then the V-and-I step runs and adds only
   * P, because R was typed. Marked per step, that step's other line would read "used" over a
   * resistance the reader entered themselves. Keyed, a line is marked when <em>its own</em>
   * quantity was the one this step filled in.</p>
   *
   * <p>Required, so a solver added later cannot ship unnamed and silently drop out of the card, and
   * `relation.test.ts` pins a line per quantity each step produces — a step that solves two and
   * names one would leave the card silent about half of what it did.</p>
   */
  formulas: Readonly<Partial<Record<K, string>>>
  solve(known: Readonly<Partial<Record<K, number>>>): Partial<Record<K, number>> | null
}

export interface Relation<K extends string> {
  id: string
  quantities: readonly RelationQuantity<K>[]
  /** How many the reader has to supply. Two, for every relation here so far. */
  arity: number
  solvers: readonly RelationSolver<K>[]
}

export interface RelationSolution<K extends string> {
  /** The knowns, plus everything derivable from them. */
  values: Partial<Record<K, number>>
  /** Which of those were computed rather than typed, in the order they were reached. */
  derived: K[]
  /**
   * Which step filled each derived quantity in, by index into `relation.solvers` — what the
   * formula card marks.
   *
   * <p>Per quantity rather than a list of steps, because two steps can produce the same quantity
   * (V from I and R, or V from P and R) and only one of them ran. A quantity the reader typed is
   * absent, as is one nothing could reach.</p>
   */
  solvedBy: Partial<Record<K, number>>
  /** Why nothing could be answered. Null when `values` is the whole relation. */
  refusal: string | null
}

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'] as const

function numberWord(n: number): string {
  return NUMBER_WORDS[n] ?? String(n)
}

/**
 * Everything the knowns determine.
 *
 * <p>Runs each solver whose `needs` are all present, merges whatever is new, and repeats until a
 * pass adds nothing. A known is never overwritten: what the reader typed is what the reader typed,
 * and a solver that would contradict it is simply not consulted for that key.</p>
 */
export function solveRelation<K extends string>(
  relation: Relation<K>,
  known: Readonly<Partial<Record<K, number>>>,
): RelationSolution<K> {
  const values: Partial<Record<K, number>> = {}
  for (const quantity of relation.quantities) {
    const value = known[quantity.key]
    if (value !== undefined && Number.isFinite(value)) values[quantity.key] = value
  }

  const givenCount = Object.keys(values).length
  if (givenCount < relation.arity) {
    return {
      values,
      derived: [],
      solvedBy: {},
      refusal: `Enter any ${numberWord(relation.arity)} of these values.`,
    }
  }

  for (const quantity of relation.quantities) {
    const value = values[quantity.key]
    if (quantity.positive && value !== undefined && value <= 0) {
      return {
        values,
        derived: [],
        solvedBy: {},
        refusal: `${quantity.label} must be greater than zero.`,
      }
    }
  }

  const derived: K[] = []
  const solvedBy: Partial<Record<K, number>> = {}
  let progressed = true
  while (progressed) {
    progressed = false
    for (const [index, solver] of relation.solvers.entries()) {
      if (!solver.needs.every((key) => values[key] !== undefined)) continue

      const produced = solver.solve(values)
      if (produced === null) continue

      for (const [key, value] of Object.entries(produced) as [K, number | undefined][]) {
        if (value === undefined || !Number.isFinite(value)) continue
        if (values[key] !== undefined) continue
        values[key] = value
        derived.push(key)
        // Noted against the quantity this step *filled in*, never against the step as a whole: on
        // the pass after a solver has run, its `needs` are still met and it runs again, and a step
        // reached late may add only one of the quantities it could.
        solvedBy[key] = index
        progressed = true
      }
    }
  }

  // Nothing was derivable although enough was given: the values are degenerate in a way the
  // relation's own solvers could not take (a square root of a negative, a ratio of one).
  const refusal =
    derived.length === 0 && givenCount < relation.quantities.length
      ? 'These values have no answer — check them over.'
      : null

  return { values, derived, solvedBy, refusal }
}

/** One line of the formula card: a formula, the quantity it produces, and the step it belongs to. */
export interface RelationFormula<K extends string> {
  formula: string
  /** The quantity this line answers. */
  key: K
  /** Index into `relation.solvers` — what `RelationSolution.solvedBy` names. */
  solver: number
}

/**
 * The relation's arithmetic, as the formula card lists it.
 *
 * <p>Flattened, so a step that produces two quantities is two rows, and each row carries both its
 * own quantity and its own step: a row is marked when `solvedBy[key] === solver`, which is the one
 * test that is true of the line that ran and of no other — two steps can answer one quantity,
 * and one step can answer a quantity it did not have to this time.</p>
 */
export function relationFormulas<K extends string>(relation: Relation<K>): RelationFormula<K>[] {
  return relation.solvers.flatMap((solver, index) =>
    (Object.entries(solver.formulas) as [K, string][]).map(([key, formula]) => ({
      formula,
      key,
      solver: index,
    })),
  )
}

/** True where this line is the arithmetic that answered its quantity. */
export function formulaWasUsed<K extends string>(
  row: RelationFormula<K>,
  solution: Pick<RelationSolution<K>, 'solvedBy'>,
): boolean {
  return solution.solvedBy[row.key] === row.solver
}

/**
 * Every `k`-sized subset of a relation's quantities, which is what the completeness audit walks.
 *
 * <p>Exported so the test and this module cannot disagree about what "every case" means.</p>
 */
export function quantitySubsets<K extends string>(keys: readonly K[], size: number): K[][] {
  if (size === 0) return [[]]
  if (size > keys.length) return []

  const subsets: K[][] = []
  const walk = (start: number, chosen: K[]) => {
    if (chosen.length === size) {
      subsets.push([...chosen])
      return
    }
    for (let i = start; i < keys.length; i += 1) {
      chosen.push(keys[i])
      walk(i + 1, chosen)
      chosen.pop()
    }
  }
  walk(0, [])
  return subsets
}
