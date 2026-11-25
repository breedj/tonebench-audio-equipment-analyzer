import { describe, expect, it } from 'vitest'
import { displacedNote, knownsFrom, knownValues } from './known'

describe('deciding which boxes are the knowns', () => {
  it('believes the most recently touched, which is the whole rule', () => {
    // Typed V, then I, then R: the reader plainly now wants V from I and R.
    const { known, displaced } = knownsFrom(['v', 'i', 'r'], ['v', 'i', 'r'], 2)
    expect(known).toEqual(['r', 'i'])
    expect(displaced).toEqual(['v'])
  })

  it('counts a box only at its latest touch', () => {
    // V was first, then I, then V again — so V is the newest and I the second newest.
    const { known } = knownsFrom(['v', 'i', 'v'], ['v', 'i'], 2)
    expect(known).toEqual(['v', 'i'])
  })

  it('ranks an untouched box below every touched one, but still uses it', () => {
    // A calculator opens with two defaults and nothing touched: it must answer, not refuse.
    expect(knownsFrom([], ['v', 'r'], 2).known).toEqual(['v', 'r'])
    // Touch R only, and R outranks the untouched V that is still sitting there.
    expect(knownsFrom(['r'], ['v', 'r'], 2).known).toEqual(['r', 'v'])
  })

  it('forgets a box that was touched and then emptied', () => {
    const { known, displaced } = knownsFrom(['v', 'i'], ['r', 'p'], 2)
    expect(known).toEqual(['r', 'p'])
    expect(displaced).toEqual([])
  })

  it('displaces nothing when exactly enough boxes hold a value', () => {
    expect(knownsFrom(['v', 'r'], ['v', 'r'], 2).displaced).toEqual([])
  })

  it('reports the displaced in the order the form draws them, not in touch order', () => {
    // So the note reads down the panel rather than backwards through the reader's own typing.
    const { displaced } = knownsFrom(['p', 'r'], ['v', 'i', 'r', 'p'], 2)
    expect(displaced).toEqual(['v', 'i'])
  })
})

describe('the knowns as values', () => {
  it('takes only the named boxes, and only where they hold a number', () => {
    const values = { v: 10, i: Number.NaN, r: 5 }
    expect(knownValues(['v', 'i'], values)).toEqual({ v: 10 })
    expect(knownValues(['v', 'r'], values)).toEqual({ v: 10, r: 5 })
  })

  it('answers nothing for a box the values do not hold at all', () => {
    expect(knownValues(['nonesuch'], { v: 1 })).toEqual({})
  })
})

describe('the note about displaced boxes', () => {
  const label = (key: string) => ({ v: 'Voltage', i: 'Current', r: 'Resistance', p: 'Power' })[key] ?? key

  it('says nothing in the ordinary case', () => {
    expect(displacedNote([], label, ['v', 'r'])).toBeNull()
  })

  it('names what is being ignored and what it is computed from', () => {
    expect(displacedNote(['v'], label, ['r', 'i'])).toBe(
      'Voltage is computed from Resistance and Current. Clear a box to solve for a different pair.',
    )
  })

  it('agrees in number with however many were displaced', () => {
    expect(displacedNote(['v', 'p'], label, ['r', 'i'])).toContain('Voltage and Power are computed')
  })
})
