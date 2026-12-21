import { describe, expect, it } from 'vitest'
import {
  formulaWasUsed,
  quantitySubsets,
  relationFormulas,
  solveRelation,
  type Relation,
} from './relation'
import { CALCULATORS } from '../catalogue'

/**
 * One known-good tuple per relation — every quantity's value for one consistent case.
 *
 * <p>This is the whole input to the completeness audit below, and a relation with no entry here
 * fails rather than being skipped: a relation nobody supplied a tuple for is a relation nobody
 * checked.</p>
 */
const REFERENCE_TUPLES: Record<string, Record<string, number>> = {
  // 10 V across 5 Ω draws 2 A and dissipates 20 W.
  'ohms-law': { voltageV: 10, currentA: 2, resistanceOhms: 5, powerW: 20 },
  // 100 Hz at 343.2 m/s is 3.432 m.
  wavelength: { freqHz: 100, wavelengthM: 3.432, speedMs: 343.2 },
  // A factor of ten in voltage is 20 dB, and in power 10 dB.
  'db-voltage-ratio': { inValue: 1, outValue: 10, db: 20 },
  'db-power-ratio': { inValue: 1, outValue: 10, db: 10 },
  // 100 k with 0.1 uF corners at 15.9155 Hz, which is the classic coupling network.
  'time-constant': { resistanceOhms: 100000, capacitanceUf: 0.1, cornerHz: 15.915494309189535 },
  // Three metres at 343.2 m/s takes 8.7413 ms.
  'delay-distance': { delayMs: 3000 / 343.2, distanceM: 3, speedMs: 343.2 },
  // A 25:1 transformer shows 5 k to the valves with an 8 ohm speaker on it.
  'opt-load': { turnsRatio: 25, primaryOhms: 5000, secondaryOhms: 8 },
  // A Q of two at a kilohertz occupies 500 Hz.
  'q-bandwidth': { centreHz: 1000, q: 2, bandwidthHz: 500 },
  // 1 mH with 25.33 uF resonates at a kilohertz: (2pi * 1000)^2 * 1e-3 * 25.33e-6 = 1.
  'lc-resonance': { inductanceMh: 1, capacitanceUf: 1e6 / (4 * Math.PI ** 2 * 1e6 * 1e-3), cornerHz: 1000 },
}

const RELATIONS: Relation<string>[] = CALCULATORS.flatMap((entry) =>
  entry.spec.relation ? [entry.spec.relation] : [],
)

describe('every relation in the catalogue', () => {
  it('is reached by the audit at all', () => {
    expect(RELATIONS.length).toBeGreaterThan(0)
  })

  it('has a reference tuple, so none of them is silently unchecked', () => {
    for (const relation of RELATIONS) {
      expect(REFERENCE_TUPLES[relation.id], `${relation.id} needs a reference tuple`).toBeDefined()
    }
  })

  it('names a value for every quantity in its own tuple', () => {
    for (const relation of RELATIONS) {
      const tuple = REFERENCE_TUPLES[relation.id] ?? {}
      for (const quantity of relation.quantities) {
        expect(tuple[quantity.key], `${relation.id}.${quantity.key}`).toBeTypeOf('number')
      }
    }
  })

  /**
   * The formula card lists these and marks the ones that fired, so a step with nothing to show
   * drops silently out of the card while still doing the arithmetic. Required by the type, so this
   * is about content: an empty string, or a line that is not an equation, is what a hurried
   * addition leaves.
   */
  it('names the arithmetic each of its steps is', () => {
    for (const relation of RELATIONS) {
      for (const [index, solver] of relation.solvers.entries()) {
        const where = relation.id + ' solver ' + index
        const lines = Object.entries(solver.formulas)
        expect(lines.length, where + ' has no formula').toBeGreaterThan(0)
        for (const [key, formula] of lines) {
          expect(formula?.trim(), where + ' has an empty formula').not.toBe('')
          expect(formula, where + ' is an equation').toContain('=')
          expect(formula, where + ': no backticks').not.toContain('`')
          // A line keyed by a quantity the relation has not got is a row the card can never mark.
          expect(
            relation.quantities.map((quantity) => quantity.key),
            where + ' names ' + key,
          ).toContain(key)
        }
      }
    }
  })

  /**
   * One line per quantity a step produces, which is what lets both of a two-quantity step's lines
   * be marked together. A step that solves two and names one would leave the card silent about
   * half of what it did.
   */
  it('names one formula for every quantity each step produces, and none it does not', () => {
    for (const relation of RELATIONS) {
      const tuple = REFERENCE_TUPLES[relation.id]
      if (!tuple) continue
      for (const [index, solver] of relation.solvers.entries()) {
        const known: Record<string, number> = {}
        for (const key of solver.needs) known[key] = tuple[key]
        const produced = Object.keys(solver.solve(known) ?? {})
        expect([...produced].sort(), relation.id + ' solver ' + index).toEqual(
          Object.keys(solver.formulas).sort(),
        )
      }
    }
  })

  it('flattens its steps into one row per formula, each knowing its own step and quantity', () => {
    for (const relation of RELATIONS) {
      const rows = relationFormulas(relation)
      expect(rows.length, relation.id).toBe(
        relation.solvers.reduce((total, solver) => total + Object.keys(solver.formulas).length, 0),
      )
      for (const row of rows) {
        const solver = relation.solvers[row.solver]
        expect(solver, relation.id + ': ' + row.formula).toBeDefined()
        expect(solver.formulas[row.key], row.formula).toBe(row.formula)
      }
    }
  })

  /**
   * Every step must be reachable, or the card lists a line it can never mark. A step no pair of
   * knowns reaches is a rearrangement the engine would have chained to anyway.
   */
  it('can reach every step it declares, from some way of filling the boxes in', () => {
    for (const relation of RELATIONS) {
      const tuple = REFERENCE_TUPLES[relation.id]
      if (!tuple) continue
      const keys = relation.quantities.map((q) => q.key)
      const reached = new Set<number>()
      for (const subset of quantitySubsets(keys, relation.arity)) {
        const known: Record<string, number> = {}
        for (const key of subset) known[key] = tuple[key]
        for (const index of Object.values(solveRelation(relation, known).solvedBy)) {
          if (index !== undefined) reached.add(index)
        }
      }
      for (const index of relation.solvers.keys()) {
        expect(reached.has(index), relation.id + ' solver ' + index + ' is unreachable').toBe(true)
      }
    }
  })

  /**
   * The audit this engine exists for: every way the reader could fill the boxes in must answer, and
   * must answer the same thing. Enumerating `C(N, arity)` is what makes it complete — a relation
   * that forgot one pair fails on the day it is added, rather than on the day somebody happens to
   * use that pair.
   */
  it('solves every way the boxes could be filled in, and agrees with itself', () => {
    for (const relation of RELATIONS) {
      const tuple = REFERENCE_TUPLES[relation.id]
      if (!tuple) continue
      const keys = relation.quantities.map((q) => q.key)
      const subsets = quantitySubsets(keys, relation.arity)
      expect(subsets.length, `${relation.id} has pairs to check`).toBeGreaterThan(0)

      for (const subset of subsets) {
        const known: Record<string, number> = {}
        for (const key of subset) known[key] = tuple[key]

        const solution = solveRelation(relation, known)
        const where = `${relation.id} from ${subset.join(' + ')}`

        expect(solution.refusal, where).toBeNull()
        for (const key of keys) {
          expect(solution.values[key], `${where} -> ${key}`).toBeCloseTo(tuple[key], 6)
        }
        // The ones not typed in are the ones reported as computed — which is what the form marks
        // as solved, so a wrong answer here is a box that looks typed when it was not.
        expect([...solution.derived].sort(), where).toEqual(keys.filter((k) => !subset.includes(k)).sort())
      }
    }
  })
})

const OHMS = REFERENCE_TUPLES['ohms-law']
const ohmsLaw = RELATIONS.find((r) => r.id === 'ohms-law')!

describe('solving a relation', () => {
  it('refuses with fewer values than it needs, and says how many in words', () => {
    const solution = solveRelation(ohmsLaw, { voltageV: 10 })
    expect(solution.refusal).toBe('Enter any two of these values.')
    expect(solution.derived).toEqual([])
  })

  it('refuses a non-positive value on a quantity that has no answer there, naming the control', () => {
    const solution = solveRelation(ohmsLaw, { voltageV: 10, resistanceOhms: 0 })
    expect(solution.refusal).toBe('Resistance must be greater than zero.')
  })

  it('never overwrites a value that was typed in', () => {
    // Four given, all consistent: nothing is derived and nothing moves.
    const solution = solveRelation(ohmsLaw, OHMS)
    expect(solution.derived).toEqual([])
    expect(solution.values).toEqual(OHMS)
  })

  it('keeps an inconsistent set exactly as it was given, rather than quietly correcting one', () => {
    // The form's job is to stop this reaching here (it passes only the knowns it believes), and if
    // one does, answering the reader's own figures back is the honest failure.
    const solution = solveRelation(ohmsLaw, { ...OHMS, powerW: 999 })
    expect(solution.values.powerW).toBe(999)
    expect(solution.derived).toEqual([])
  })

  it('ignores a blank box, which is NaN rather than absent', () => {
    const solution = solveRelation(ohmsLaw, { voltageV: 10, currentA: Number.NaN, resistanceOhms: 5 })
    expect(solution.refusal).toBeNull()
    expect(solution.values.currentA).toBeCloseTo(2, 9)
    expect(solution.derived).toContain('currentA')
  })

  /**
   * What the formula card marks, and the case the keying exists for. Given V and R the chain is
   * I = V / R and then P = V · I — the second of those is the V-and-I step, reached a pass
   * later, and the resistance line it <em>could</em> have answered must stay unmarked, because R is
   * what the reader typed.
   */
  it('marks the line that answered each quantity, and no other line of the same step', () => {
    const solution = solveRelation(ohmsLaw, { voltageV: 10, resistanceOhms: 5 })
    const marked = relationFormulas(ohmsLaw)
      .filter((row) => formulaWasUsed(row, solution))
      .map((row) => row.formula)
    expect(marked).toEqual(['P = V · I', 'I = V / R'])
    expect(marked).not.toContain('R = V / I')
  })

  it('marks both lines of a step that really did answer both', () => {
    const solution = solveRelation(ohmsLaw, { voltageV: 10, currentA: 2 })
    const marked = relationFormulas(ohmsLaw)
      .filter((row) => formulaWasUsed(row, solution))
      .map((row) => row.formula)
    expect(marked).toEqual(['R = V / I', 'P = V · I'])
  })

  it('marks one line where two steps could have answered the same quantity', () => {
    // V is reachable from I and R and from P and R; only the one that ran is marked.
    const solution = solveRelation(ohmsLaw, { powerW: 20, resistanceOhms: 5 })
    const marked = relationFormulas(ohmsLaw)
      .filter((row) => formulaWasUsed(row, solution))
      .map((row) => row.formula)
    expect(marked).toContain('V = √(P · R)')
    expect(marked).not.toContain('V = I · R')
    expect(marked.filter((formula) => formula.startsWith('V =')), 'one line per quantity').toHaveLength(1)
  })

  it('marks nothing where nothing was derived', () => {
    for (const known of [OHMS, { voltageV: 10 }, { voltageV: 10, resistanceOhms: 0 }]) {
      const solution = solveRelation(ohmsLaw, known)
      expect(solution.solvedBy).toEqual({})
      expect(relationFormulas(ohmsLaw).filter((row) => formulaWasUsed(row, solution))).toEqual([])
    }
  })

  it('chains, so a pair that no single solver covers is still answered', () => {
    // {P, R} has one solver giving V; I and then nothing else needs a second pass to be reached.
    const solution = solveRelation(ohmsLaw, { powerW: 20, resistanceOhms: 5 })
    expect(solution.values.voltageV).toBeCloseTo(10, 9)
    expect(solution.values.currentA).toBeCloseTo(2, 9)
  })
})

describe('enumerating subsets', () => {
  it('gives every combination once, in a stable order', () => {
    expect(quantitySubsets(['a', 'b', 'c'], 2)).toEqual([
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'c'],
    ])
  })

  it('answers nothing for a size larger than the list, and one empty set for zero', () => {
    expect(quantitySubsets(['a'], 2)).toEqual([])
    expect(quantitySubsets(['a', 'b'], 0)).toEqual([[]])
  })
})
