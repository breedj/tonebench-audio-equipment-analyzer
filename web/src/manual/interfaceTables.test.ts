import { describe, expect, it } from 'vitest'
import { MEASUREMENT_KINDS } from '../measurements/kinds'
import { INTERFACE_ROWS } from './interfaceTables'

// The user-interface page prints these rows as two tables. They are built from the code that
// builds the screens, so what this checks is the one thing that code cannot say for itself: that a
// measurement kind added to the app has a row, and that no row is empty.

describe('the user-interface page tables', () => {
  it('has one row for every measurement kind, and none for a kind that does not exist', () => {
    const kinds = MEASUREMENT_KINDS.map((k) => k.kind).sort()
    expect(INTERFACE_ROWS.map((r) => r.id).sort()).toEqual(kinds)
  })

  it('gives every kind a Setup group, a View group and a drawer', () => {
    for (const r of INTERFACE_ROWS) {
      expect(r.setup.length, `${r.kind} has no Setup buttons`).toBeGreaterThan(0)
      expect(r.view.length, `${r.kind} has no View buttons`).toBeGreaterThan(0)
      expect(r.tabs.length, `${r.kind} has no drawer tabs`).toBeGreaterThan(0)
    }
  })

  it('ends every drawer on the three standard tabs', () => {
    for (const r of INTERFACE_ROWS) {
      expect(r.tabs.slice(-3), `${r.kind}`).toEqual(['Annotations', 'Notes', 'History'])
    }
  })
})
