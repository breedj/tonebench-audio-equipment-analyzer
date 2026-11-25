import { describe, expect, it } from 'vitest'
import { CALCULATORS, calculatorById, matchesQuery } from './catalogue'
import { CALCULATOR_SECTIONS, calculatorSection } from './sections'
import { FIGURE_NAMES } from './figures/figureBox'
import { defaultValues } from './spec'
import { groupIntoSections } from '../panels/pickerSections'
import { PANEL_GLYPHS } from '../panels/panelIcons'

/**
 * The audit the declarative spec exists for.
 *
 * <p>Every one of these is a fault that is <em>silent</em> on screen: a section nothing defines drops
 * the tile out of the dialog with no error, a figure nothing draws renders a blank well, a relation
 * quantity with no box is a value the reader cannot supply, and a default outside its own bounds is
 * a calculator that opens refusing itself. Written as thirty-six hand-rolled forms none of it would
 * be reachable, because `environment: 'node'` cannot see inside a `.vue`.</p>
 */
describe('every calculator in the catalogue', () => {
  it('is reached by the audit at all', () => {
    expect(CALCULATORS.length).toBeGreaterThan(0)
  })

  it('has an id that is unique, stable and kebab-case', () => {
    const ids = CALCULATORS.map((entry) => entry.id)
    expect(new Set(ids).size, 'two calculators share an id').toBe(ids.length)
    for (const id of ids) expect(id, id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it('is findable by its own id', () => {
    for (const entry of CALCULATORS) expect(calculatorById(entry.id)).toBe(entry)
    expect(calculatorById('nonesuch')).toBeUndefined()
  })

  it('carries a name and a line of prose, because the dialog titles itself from them', () => {
    for (const entry of CALCULATORS) {
      expect(entry.label.trim(), entry.id).not.toBe('')
      expect(entry.blurb.trim(), entry.id).not.toBe('')
      // A subtitle is a sentence; one without a full stop reads as having been cut off.
      expect(entry.blurb.trim(), `${entry.id} blurb wants a full stop`).toMatch(/[.!?]$/)
    }
  })

  it('belongs to a section that exists, so nothing drops out of the dialog', () => {
    for (const entry of CALCULATORS) {
      expect(calculatorSection(entry.section), `${entry.id} is in '${entry.section}'`).toBeDefined()
    }
  })

  it('appears in the launcher exactly once', () => {
    // `groupIntoSections` drops an item whose section nothing defines, silently — this is the test
    // every catalogue in this app carries against that.
    const grouped = groupIntoSections(CALCULATOR_SECTIONS, CALCULATORS, (entry) => entry.section)
    const laidOut = grouped.flatMap((group) => group.items.map((entry) => entry.id))
    expect(laidOut.sort()).toEqual(CALCULATORS.map((entry) => entry.id).sort())
  })

  it('asks only for a figure something draws', () => {
    for (const entry of CALCULATORS) {
      if (!entry.figure) continue
      expect(FIGURE_NAMES, `${entry.id} wants figure '${entry.figure}'`).toContain(entry.figure)
    }
  })

  it('names a glyph the panel icon table defines', () => {
    for (const entry of CALCULATORS) {
      expect(PANEL_GLYPHS[entry.icon], `${entry.id} wants glyph '${entry.icon}'`).toBeDefined()
    }
  })

  it('has at least one field and one answer', () => {
    for (const entry of CALCULATORS) {
      expect(entry.spec.fields.length, entry.id).toBeGreaterThan(0)
      // A relation's answers are its own boxes, so it may carry no separate results at all.
      const answers = entry.spec.results.length + (entry.spec.relation ? entry.spec.relation.quantities.length : 0)
      expect(answers, entry.id).toBeGreaterThan(0)
    }
  })

  it('keeps its field and result ids unique within itself', () => {
    for (const entry of CALCULATORS) {
      const fields = entry.spec.fields.map((field) => field.id)
      expect(new Set(fields).size, `${entry.id} fields`).toBe(fields.length)
      const results = entry.spec.results.map((result) => result.id)
      expect(new Set(results).size, `${entry.id} results`).toBe(results.length)
    }
  })

  it('marks at most one answer as the one it exists to produce', () => {
    for (const entry of CALCULATORS) {
      const primary = entry.spec.results.filter((result) => result.primary)
      expect(primary.length, `${entry.id} has ${primary.length} primary results`).toBeLessThanOrEqual(1)
    }
  })

  it('opens at defaults that are inside its own bounds', () => {
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        // NaN is a deliberately blank box, not a value out of range.
        if (!Number.isFinite(field.default)) {
          expect(field.blankable, `${entry.id}.${field.id} is blank but not blankable`).toBe(true)
          continue
        }
        if (field.min !== undefined) {
          expect(field.default, `${entry.id}.${field.id} default below its floor`).toBeGreaterThanOrEqual(field.min)
        }
        if (field.max !== undefined) {
          expect(field.default, `${entry.id}.${field.id} default above its ceiling`).toBeLessThanOrEqual(field.max)
        }
      }
    }
  })

  it('answers every result it declares, and declares every result it answers', () => {
    for (const entry of CALCULATORS) {
      const outputs = entry.spec.evaluate(defaultValues(entry.spec))
      const declared = entry.spec.results.map((result) => result.id).sort()
      expect(Object.keys(outputs).sort(), entry.id).toEqual(declared)
    }
  })

  it('evaluates at its defaults without refusing itself', () => {
    for (const entry of CALCULATORS) {
      const values = defaultValues(entry.spec)
      expect(entry.spec.refusal?.(values) ?? null, `${entry.id} opens refused`).toBeNull()
    }
  })

  /**
   * A relation's quantities and its blankable fields are two spellings of one list: a quantity with
   * no box cannot be supplied, and a blankable box with no quantity is one the solver never reads —
   * so the reader types into it and nothing happens.
   */
  it('gives every relation quantity a box of its own, and no box a quantity it has not got', () => {
    for (const entry of CALCULATORS) {
      const relation = entry.spec.relation
      if (!relation) continue

      const quantities = relation.quantities.map((quantity) => quantity.key).sort()
      const blankable = entry.spec.fields.filter((field) => field.blankable).map((field) => field.id).sort()
      expect(blankable, `${entry.id}: relation quantities vs blankable fields`).toEqual(quantities)
      expect(relation.arity, `${entry.id} arity`).toBeGreaterThan(0)
      expect(relation.arity, `${entry.id} arity`).toBeLessThan(relation.quantities.length)
    }
  })

  /**
   * Backticks are rendered as code spans by six import dialogs and nowhere else, so anywhere here
   * they would appear literally on screen. The em dash is this codebase's standing rule for every
   * user-facing string.
   */
  it('writes its prose the way the rest of the app does', () => {
    for (const entry of CALCULATORS) {
      const strings = [
        entry.label,
        entry.blurb,
        ...entry.spec.fields.flatMap((field) => [field.label, field.help ?? '', field.unit ?? '']),
        ...entry.spec.results.flatMap((result) => [result.label, result.help ?? '', result.unit ?? '']),
        entry.spec.note?.(defaultValues(entry.spec)) ?? '',
      ]
      for (const text of strings) {
        expect(text, `${entry.id}: no backticks`).not.toContain('`')
        expect(text, `${entry.id}: em dash, not --`).not.toContain(' -- ')
      }
    }
  })

  it('keeps its floors out of the markup’s reach, by declaring them as bounds', () => {
    // `numberField.test.ts` fails on a literal `min` that is not a multiple of its literal step,
    // and the renderer satisfies it by never emitting one. That only works while every floor lives
    // here, so a field with a floor must say so as a number rather than as an attribute.
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        if (field.min === undefined) continue
        expect(field.min, `${entry.id}.${field.id}`).toBeTypeOf('number')
        expect(Number.isFinite(field.min), `${entry.id}.${field.id}`).toBe(true)
      }
    }
  })
})

describe('the launcher’s sections', () => {
  it('keeps its ids unique', () => {
    const ids = CALCULATOR_SECTIONS.map((section) => section.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  /**
   * Sections still waiting for their calculators, which must be emptied as the phases land.
   *
   * <p>An empty section is harmless on screen — `groupIntoSections` drops it rather than drawing a
   * bare heading — so nothing else would ever report one. Listing them here makes the half-built
   * state deliberate and the finished state enforced: the last phase to land has to take its own
   * entry out, and the day this list is empty the check below becomes the real invariant.</p>
   */
  const PENDING_SECTIONS: readonly string[] = []

  it('has something in every section that is not still pending', () => {
    const grouped = groupIntoSections(CALCULATOR_SECTIONS, CALCULATORS, (entry) => entry.section)
    const filled = grouped.map((group) => group.section.id)
    for (const section of CALCULATOR_SECTIONS) {
      if (PENDING_SECTIONS.includes(section.id)) {
        expect(filled, `'${section.id}' is listed as pending but has calculators in it`).not.toContain(
          section.id,
        )
        continue
      }
      expect(filled, `'${section.id}' is empty and not listed as pending`).toContain(section.id)
    }
  })

  it('carries a note saying what its members have in common', () => {
    for (const section of CALCULATOR_SECTIONS) {
      expect(section.label.trim(), section.id).not.toBe('')
      expect(section.note.trim(), section.id).not.toBe('')
    }
  })
})

describe('the filter box', () => {
  it('matches everything until something is typed', () => {
    for (const entry of CALCULATORS) {
      expect(matchesQuery(entry, '')).toBe(true)
      expect(matchesQuery(entry, '   ')).toBe(true)
    }
  })

  it('finds a calculator by a unit that is in no label', () => {
    // The whole reason keywords exist: a reader knows "dBu", and the calculator is called Level units.
    const found = CALCULATORS.filter((entry) => matchesQuery(entry, 'dbu'))
    expect(found.map((entry) => entry.id)).toEqual(['level-units'])
  })

  it('narrows on a second word rather than widening', () => {
    const one = CALCULATORS.filter((entry) => matchesQuery(entry, 'law')).length
    const two = CALCULATORS.filter((entry) => matchesQuery(entry, 'law square')).length
    expect(two).toBeLessThan(one)
    expect(two).toBeGreaterThan(0)
  })

  it('ignores case, and matches the blurb as well as the label', () => {
    expect(matchesQuery(calculatorById('speed-of-sound')!, 'DRY AIR')).toBe(true)
  })
})
