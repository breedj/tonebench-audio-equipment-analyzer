import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CALCULATORS, calculatorById, matchesQuery } from './catalogue'
import { CALCULATOR_SECTIONS, calculatorSection } from './sections'
import { FIGURE_NAMES } from './figures/figureBox'
import { clampFieldValue, defaultValues, resultLabel, type CalculatorSpec } from './spec'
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
/**
 * Every name a spec's answers can show.
 *
 * <p>A result label may be a function of the values, so "the labels" is not one list. The sweep is
 * one choice field at a time from the defaults — enough to reach the mode a label actually
 * follows, and bounded, where every combination of every choice would be thousands of readings for
 * a question none of them ask.</p>
 */
function settingsSweep(spec: CalculatorSpec): Record<string, number>[] {
  const base = defaultValues(spec)
  const settings: Record<string, number>[] = [base]
  for (const field of spec.fields) {
    for (const option of field.options ?? []) settings.push({ ...base, [field.id]: option.value })
  }
  return settings
}

/** Every name one answer can show. */
function labelsOf(spec: CalculatorSpec, result: CalculatorSpec['results'][number]): string[] {
  return settingsSweep(spec).map((values) => resultLabel(result, values))
}

/** Every name any of a spec's answers can show. */
function resultLabels(spec: CalculatorSpec): string[] {
  return spec.results.flatMap((result) => labelsOf(spec, result))
}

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

  /**
   * A label may be a function of the values, and a function that answers an empty string — or
   * the same string whatever is asked — is a row the reader cannot read or a function that is
   * not earning itself. Neither shows as an error anywhere.
   */
  it('names every answer, in every mode a choice can put it in', () => {
    for (const entry of CALCULATORS) {
      for (const label of resultLabels(entry.spec)) {
        expect(label.trim(), `${entry.id} has an unnamed answer`).not.toBe('')
      }
      for (const result of entry.spec.results) {
        if (typeof result.label === 'string') continue
        const names = new Set(labelsOf(entry.spec, result))
        expect(names.size, `${entry.id}.${result.id} computes a label that never changes`).toBeGreaterThan(1)
      }
    }
  })

  /**
   * Each of these is drawn nowhere rather than drawn wrongly, which is the silent kind: a control
   * over a list that is not there, a step label on a field with no steps, a badge on a list that
   * has no room for one, presets under a dropdown.
   */
  it('asks only for controls its own field can carry', () => {
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        const where = `${entry.id}.${field.id}`
        if (field.control) {
          expect(field.options?.length ?? 0, `${where} has a control but no list`).toBeGreaterThan(1)
        }
        if (field.stepLabels) {
          expect(field.control, `${where} labels steps it does not take`).toBe('stepper')
          expect(field.stepLabels).toHaveLength(2)
          for (const label of field.stepLabels) expect(label.trim(), where).not.toBe('')
        }
        if (field.options?.some((option) => option.badge)) {
          expect(field.control, `${where} badges a list that is not tiles`).toBe('tiles')
        }
        if (field.presets) {
          expect(field.options, `${where} has presets and a list`).toBeUndefined()
          expect(field.presets.length, where).toBeGreaterThan(0)
        }
      }
    }
  })

  /** A tile row with a figure on some tiles and not others reads as a list that failed to load. */
  it('badges all of a tile list or none of it', () => {
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        if (field.control !== 'tiles') continue
        const badged = (field.options ?? []).filter((option) => option.badge).length
        expect([0, field.options?.length], `${entry.id}.${field.id}`).toContain(badged)
      }
    }
  })

  /** A preset that writes a figure the box would clamp away is a press that appears not to work. */
  it('offers presets inside the box’s own bounds', () => {
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        for (const preset of field.presets ?? []) {
          const where = `${entry.id}.${field.id}: ${preset.label}`
          expect(Number.isFinite(preset.value), where).toBe(true)
          expect(clampFieldValue(field, preset.value), where).toBe(preset.value)
          expect(preset.label.trim(), where).not.toBe('')
        }
      }
    }
  })

  /**
   * A field with a unit choice holds its figure in its own unit, which is the first entry, and has
   * no bounds: a floor typed in one unit would be clamped against in another (2026-12-21).
   */
  it('lists a field\'s own unit first among its units, and bounds none of them', () => {
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        if (!field.units) continue
        const where = `${entry.id}.${field.id}`
        expect(field.units[0].label, where).toBe(field.unit)
        expect(field.min, where).toBeUndefined()
        expect(field.max, where).toBeUndefined()
        expect(field.options, where).toBeUndefined()
        for (const unit of field.units) {
          expect(unit.toBase(unit.fromBase(2.5)), `${where} ${unit.label}`).toBeCloseTo(2.5, 12)
        }
      }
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
        ...resultLabels(entry.spec),
        ...entry.spec.results.flatMap((result) => [result.help ?? '', result.unit ?? '']),
        entry.spec.note?.(defaultValues(entry.spec)) ?? '',
        ...entry.spec.explain.formulas,
        entry.spec.explain.text,
        entry.spec.explain.source ?? '',
      ]
      for (const text of strings) {
        expect(text, `${entry.id}: no backticks`).not.toContain('`')
        expect(text, `${entry.id}: em dash, not --`).not.toContain(' -- ')
      }
    }
  })

  /**
   * The panel under every calculator. Required by the type, so this is about its *content* rather
   * than its presence: a formula list with nothing in it, or a sentence that trails off, is the
   * shape a hurried addition takes.
   */
  it('explains itself, with formulas and a sentence about what they assume', () => {
    for (const entry of CALCULATORS) {
      const explain = entry.spec.explain
      expect(explain.formulas.length, `${entry.id} has no formula`).toBeGreaterThan(0)
      for (const formula of explain.formulas) {
        expect(formula.trim(), `${entry.id} has an empty formula`).not.toBe('')
      }
      // Long enough to be an explanation rather than a label.
      expect(explain.text.trim().length, `${entry.id} explanation is too short`).toBeGreaterThan(80)
      expect(explain.text.trim(), `${entry.id} explanation is a sentence`).toMatch(/[.!?]$/)
      if (explain.source !== undefined) {
        expect(explain.source.trim(), `${entry.id} source is a sentence`).toMatch(/[.!?]$/)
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

/**
 * The one thing about the renderer that no arithmetic test can see.
 *
 * <p>Every select on a calculator comes from one `v-for` over its fields, so they share a single
 * `v-once` cache slot — and the standing rule for a frozen option list is that it takes `v-once`,
 * which is exactly what makes this worth guarding. With one there, the first list rendered is handed
 * to every other select on the card: the resistor colour code drew its multiplier and tolerance
 * dropdowns with the ten digit colours while computing its answer from the right ones, so the card
 * said "Green" and "5 %" at once. It is silent, it looks deliberate, and only the DOM shows it.</p>
 */
/**
 * The per-quantity hue, which is the organising idea of the 2026-11-29 designs: one tone per
 * quantity, carried by its symbol badge, the tint of its card while the solver is filling it, and
 * the dot beside its answer. A wrong tone here is silent — `var(--kind-fuchsia-chip-bg)` resolves to
 * nothing, which paints a badge with no ground and reads as a badge that was never styled.
 */
describe('the quantities’ own tones', () => {
  const css = readFileSync(resolve(import.meta.dirname, '..', 'style.css'), 'utf8')
  const dark = css.slice(css.indexOf('.dark {'))

  const tones = new Set<string>()
  for (const entry of CALCULATORS) {
    for (const field of entry.spec.fields) if (field.tone) tones.add(field.tone)
    for (const result of entry.spec.results) if (result.tone) tones.add(result.tone)
  }

  it('uses more than a handful, which is the point of a tone per quantity', () => {
    expect(tones.size).toBeGreaterThan(6)
  })

  it('names only tones style.css defines, in both themes', () => {
    for (const tone of tones) {
      for (const part of ['chip-bg', 'chip-fg']) {
        expect(css, `--kind-${tone}-${part}`).toContain(`--kind-${tone}-${part}:`)
        expect(dark, `--kind-${tone}-${part} under .dark`).toContain(`--kind-${tone}-${part}:`)
      }
    }
  })

  /**
   * A symbol sits in a 22 px square that grows by its padding alone, so `Vmax` and `Ig2` are the
   * longest that still read as a badge rather than as a word in a box.
   */
  it('keeps a symbol short enough to be a badge', () => {
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        if (!field.symbol) continue
        expect(field.symbol.length, `${entry.id}.${field.id}`).toBeLessThanOrEqual(4)
      }
    }
  })

  it('gives a field that carries a symbol a tone to draw it in', () => {
    for (const entry of CALCULATORS) {
      for (const field of entry.spec.fields) {
        if (!field.symbol) continue
        expect(field.tone, `${entry.id}.${field.id}`).toBeTypeOf('string')
      }
    }
  })

  /**
   * The headline formula shares the title's line, so it is a notation rather than a derivation —
   * what the calculator computes, said once. The longer ones belong in "How it works".
   */
  it('keeps a formula pill short enough to sit beside the title', () => {
    for (const entry of CALCULATORS) {
      if (!entry.formula) continue
      expect(entry.formula.length, entry.id).toBeLessThanOrEqual(44)
      expect(entry.formula, entry.id).not.toContain('`')
    }
  })
})

describe('the form that renders them', () => {
  /**
   * The markup alone. A component's own comment explains at length why it must not cache these, and
   * naming the thing it is forbidding is not doing it — the same false positive the figure audit has
   * for the colours it forbids. Comments are stripped for the same reason: the one that matters here
   * is several paragraphs about exactly this hazard, sitting inside the template.
   */
  const templateOf = (...parts: string[]) => {
    const source = readFileSync(resolve(import.meta.dirname, ...parts), 'utf8')
    return source.slice(source.indexOf('<template>')).replace(/<!--[\s\S]*?-->/g, '')
  }

  const form = templateOf('bodies', 'CalculatorForm.vue')
  const card = templateOf('bodies', 'CalcFieldCard.vue')

  /**
   * What removes the hazard rather than merely avoiding it: one component instance per field, so
   * each select has a render slot of its own and caching could not collapse them even if somebody
   * added a `v-once`. Inline the card back into the form and the fault returns, silently.
   */
  it('draws one field card per field, so no two selects share a render slot', () => {
    expect(form).toContain('<CalcFieldCard')
    // The fields a band count or a mode leaves out are filtered first (CalcField.shownWhen), and
    // each one that is left still gets a card of its own.
    expect(form).toContain('v-for="field in shownFields"')
  })

  it('does not cache its option lists, which would give every select the first one', () => {
    expect(card, 'v-once on a shared render slot collapses every option list into one').not.toContain(
      'v-once',
    )
  })

  it('still renders an option per entry of the field’s own list', () => {
    expect(card).toContain('v-for="option in props.field.options"')
  })

  /**
   * `Ctrl K` has to be bound on the dialog element, which is where Vue's fallthrough puts a listener
   * written on `Modal`. On the body inside it the shortcut reached nothing in the commonest state
   * there is: a keypress goes to whatever has focus and bubbles upward, so with focus on the dialog
   * itself or on its close button the event never passes a handler sitting further in.
   */
  it('binds the filter shortcut where a keypress can reach it', () => {
    const dialog = templateOf('CalculatorsDialog.vue')
    expect(dialog).toMatch(/<Modal[^>]*@keydown="onKeydown"/s)
    expect(dialog, 'on the body it misses every focus outside the grid').not.toMatch(
      /<div v-if="props\.open"[^>]*@keydown/,
    )
  })

  /**
   * More than one select on a card is the arrangement that breaks, so it is worth knowing the
   * catalogue actually contains some — a guard against a case nothing exercises.
   */
  it('has calculators with several selects of different lengths, which is the case that broke', () => {
    const multi = CALCULATORS.filter((entry) => {
      const lists = entry.spec.fields.filter((field) => field.options).map((field) => field.options!.length)
      return lists.length > 1 && new Set(lists).size > 1
    })
    expect(multi.length, 'nothing exercises the shared-slot case').toBeGreaterThan(0)
  })
})

/**
 * The formula card, read as text.
 *
 * <p>It lives in a `.vue` against a real DOM, which `environment: 'node'` cannot mount, so these
 * are source reads — the same arrangement as the field-card audits above and for the same
 * reason. Each is a fault that is silent on screen: a card nobody renders, a mark taken from the
 * wrong test, a hue written as a hex and so stuck in one theme.</p>
 */
describe('the formula card', () => {
  const card = readFileSync(resolve(__dirname, 'bodies/CalcFormulaCard.vue'), 'utf8')
  const form = readFileSync(resolve(__dirname, 'bodies/CalculatorForm.vue'), 'utf8')

  it('is rendered by the form, and handed both the spec and what the solver did', () => {
    expect(form).toContain('CalcFormulaCard')
    expect(form).toMatch(/<CalcFormulaCard[^>]*:spec=/)
    expect(form).toMatch(/<CalcFormulaCard[^>]*:solution=/)
  })

  /**
   * The whole honesty of the card. `formulaWasUsed` tests the step *and* the quantity, where a
   * reader of `solvedBy` alone, or of a step list, would mark a line that did not run — Ohm's
   * law given V and R marks `P = V · I` and must leave `R = V / I` alone.
   */
  it('marks a line through the one test that is true of the line that ran', () => {
    expect(card).toContain('formulaWasUsed')
    expect(card).toContain('relationFormulas')
  })

  it('takes its colours from the kind pair, so a mark has both themes', () => {
    expect(card).toMatch(/var\(--kind-\$\{tone\}-chip-(?:bg|fg)\)/)
    expect(card, 'no literal hex').not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(card, 'no dark: background').not.toContain('dark:bg-')
  })

  it('renders nothing for a calculator with no relation to account for', () => {
    expect(card).toMatch(/v-if="rows\.length > 0"/)
  })

  it('has a calculator with a two-line step, which is the case the keying exists for', () => {
    const several = CALCULATORS.filter((entry) =>
      (entry.spec.relation?.solvers ?? []).some((solver) => Object.keys(solver.formulas).length > 1),
    )
    expect(several.length, 'a step that answers two quantities at once').toBeGreaterThan(0)
  })
})

/**
 * Every `calc-*` class these components reach for must exist, because one that does not is
 * <em>silently nothing</em>: the manual's own figures carry a `class="label"` that matches no rule
 * anywhere, which is the fault this audit is written against.
 */
describe('the classes they draw with', () => {
  const css = readFileSync(resolve(__dirname, '../style.css'), 'utf8')

  /** Every component of the feature, found rather than listed, so a sixth cannot be missed. */
  const sources = readdirSync(__dirname, { recursive: true, encoding: 'utf8' }).filter((name) =>
    name.endsWith('.vue'),
  )

  it('reaches every component of the feature', () => {
    expect(sources.length).toBeGreaterThan(5)
  })

  /** The names in use, which both directions of the audit read. */
  const used = new Set<string>()
  for (const source of sources) {
    const text = readFileSync(resolve(__dirname, source), 'utf8')
    for (const match of text.matchAll(/(?<![-\w])calc-[a-z0-9-]+/g)) used.add(match[0])
  }

  /**
   * And the other way: a class defined and drawn with nowhere is dead weight that reads as a
   * convention the next component should follow. `calc-unit-chip` was one, written for a pressable
   * unit the chrome ended up not having.
   */
  it('draws with every calc- class it defines', () => {
    for (const match of css.matchAll(/^ *\.(calc-[a-z0-9-]+) \{/gm)) {
      expect(used, `${match[1]} is defined and used nowhere`).toContain(match[1])
    }
  })

  it('defines every calc- class the calculator components use', () => {
    for (const source of sources) {
      const text = readFileSync(resolve(__dirname, source), 'utf8')
      // Not preceded by a hyphen or a letter, so `data-calc-row` — an attribute selector
      // rather than a class — is not read as one.
      for (const match of text.matchAll(/(?<![-\w])calc-[a-z0-9-]+/g)) {
        const name = match[0]
        expect(css, source + ' uses ' + name).toContain('.' + name + ' {')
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
