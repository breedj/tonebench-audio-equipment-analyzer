import { describe, expect, it } from 'vitest'
import { createHistory } from './history'

function clock(start = 0) {
  let t = start
  return { now: () => t, advance: (ms: number) => (t += ms) }
}

describe('createHistory', () => {
  it('undoes to the state before each edit and redoes back to it', () => {
    const history = createHistory<string>()
    let state = 'a'

    history.record(state, 'Add low-pass')
    state = 'b'
    history.record(state, 'Add notch')
    state = 'c'

    expect(history.undoLabel()).toBe('Add notch')
    state = history.undo(state)!
    expect(state).toBe('b')
    state = history.undo(state)!
    expect(state).toBe('a')
    expect(history.undo(state)).toBeNull()

    expect(history.redoLabel()).toBe('Add low-pass')
    state = history.redo(state)!
    expect(state).toBe('b')
    state = history.redo(state)!
    expect(state).toBe('c')
    expect(history.canRedo()).toBe(false)
  })

  it('folds a drag into one entry, so one Undo takes the whole drag back', () => {
    const c = clock()
    const history = createHistory<number>({ now: c.now, coalesceMs: 1500 })
    let corner = 1000

    for (const next of [1100, 1200, 1300, 1400]) {
      history.record(corner, 'Change frequency', 'block1:frequencyHz')
      corner = next
      c.advance(16)
    }

    expect(history.undo(corner)).toBe(1000)
    expect(history.canUndo()).toBe(false)
  })

  it('does not fold two drags of the same slider that are seconds apart', () => {
    const c = clock()
    const history = createHistory<number>({ now: c.now, coalesceMs: 1500 })

    history.record(1000, 'Change frequency', 'k')
    c.advance(5000)
    history.record(1200, 'Change frequency', 'k')

    expect(history.undo(1400)).toBe(1200)
    expect(history.undo(1200)).toBe(1000)
  })

  it('does not fold edits to different things, however close together', () => {
    const history = createHistory<string>({ now: () => 0 })
    history.record('a', 'Change frequency', 'block1:frequencyHz')
    history.record('b', 'Change Q', 'block1:q')
    expect(history.undo('c')).toBe('b')
    expect(history.undo('b')).toBe('a')
  })

  it('forgets what could be redone once a new edit is made', () => {
    const history = createHistory<string>()
    history.record('a', 'one')
    expect(history.undo('b')).toBe('a')
    expect(history.canRedo()).toBe(true)

    history.record('a', 'two')
    expect(history.canRedo()).toBe(false)
  })

  it('does not fold an edit made straight after a redo into the entry the redo put back', () => {
    const history = createHistory<number>({ now: () => 0 })
    history.record(1, 'Change frequency', 'k')
    expect(history.undo(2)).toBe(1)
    expect(history.redo(1)).toBe(2)

    history.record(2, 'Change frequency', 'k')
    expect(history.undo(3)).toBe(2)
    expect(history.undo(2)).toBe(1)
  })

  it('keeps at most its limit, dropping the oldest', () => {
    const history = createHistory<number>({ limit: 3 })
    for (let i = 0; i < 5; i++) history.record(i, `edit ${i}`)

    expect(history.undo(5)).toBe(4)
    expect(history.undo(4)).toBe(3)
    expect(history.undo(3)).toBe(2)
    expect(history.undo(2)).toBeNull()
  })

  it('clears both directions', () => {
    const history = createHistory<string>()
    history.record('a', 'one')
    history.undo('b')
    history.record('b', 'two')
    history.clear()
    expect(history.canUndo()).toBe(false)
    expect(history.canRedo()).toBe(false)
  })
})
