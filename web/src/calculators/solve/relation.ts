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
      refusal: `Enter any ${numberWord(relation.arity)} of these values.`,
    }
  }

  for (const quantity of relation.quantities) {
    const value = values[quantity.key]
    if (quantity.positive && value !== undefined && value <= 0) {
      return {
        values,
        derived: [],
        refusal: `${quantity.label} must be greater than zero.`,
      }
    }
  }

  const derived: K[] = []
  let progressed = true
  while (progressed) {
    progressed = false
    for (const solver of relation.solvers) {
      if (!solver.needs.every((key) => values[key] !== undefined)) continue

      const produced = solver.solve(values)
      if (produced === null) continue

      for (const [key, value] of Object.entries(produced) as [K, number | undefined][]) {
        if (value === undefined || !Number.isFinite(value)) continue
        if (values[key] !== undefined) continue
        values[key] = value
        derived.push(key)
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

  return { values, derived, refusal }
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
