import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CONNECTION_OPTIONS,
  CONNECTION_SECTIONS,
  SECTION_TINTS,
  autoDescription,
  choiceToWiring,
  connectionSection,
  connectionSections,
  wiringToChoice,
} from './connectionPicker'
import { WIRING_SETUPS } from './setups'
import { thumbShapes } from './thumbs'

describe('the connection picker', () => {
  it('offers Automatic and every setup exactly once, each under a section that exists', () => {
    const values = CONNECTION_OPTIONS.map((o) => o.value)
    expect(new Set(values).size).toBe(values.length)
    expect(values).toContain('auto')
    for (const setup of WIRING_SETUPS) expect(values, setup.id).toContain(setup.id)
    expect(values.length).toBe(WIRING_SETUPS.length + 1)

    const ids = new Set(CONNECTION_SECTIONS.map((s) => s.id))
    for (const option of CONNECTION_OPTIONS) expect(ids.has(option.section), option.value).toBe(true)
    // What goes into the sections comes back out exactly once: a card left out of every section
    // is one that has simply vanished from the dialog.
    const drawn = connectionSections().flatMap((entry) => entry.items.map((i) => i.value))
    expect([...drawn].sort()).toEqual([...values].sort())
  })

  it('titles each card with the setup label the run list groups by, and says something on every one', () => {
    for (const setup of WIRING_SETUPS) {
      const option = CONNECTION_OPTIONS.find((o) => o.value === setup.id)!
      expect(option.label).toBe(setup.label)
      expect(option.description.length, setup.id).toBeGreaterThan(20)
    }
  })

  it('gives every card a picture, and a section tint to draw it with', () => {
    for (const option of CONNECTION_OPTIONS) {
      const shapes = thumbShapes(option.value, SECTION_TINTS[option.section])
      // The analyzer block and at least one wire.
      expect(shapes.length, option.value).toBeGreaterThan(4)
      for (const shape of shapes) expect(['path', 'rect', 'circle', 'text']).toContain(shape.tag)
      expect(connectionSection(option.value).id).toBe(option.section)
    }
    for (const section of CONNECTION_SECTIONS) expect(SECTION_TINTS[section.id as keyof typeof SECTION_TINTS], section.id).toBeTruthy()
  })

  it('draws the reference loop dashed on exactly the setups that have one', () => {
    const dashedRed = (id: Parameters<typeof thumbShapes>[0]) =>
      thumbShapes(id, '#fff').some((s) => s.attrs.stroke === '#dc2626' && s.attrs['stroke-dasharray'] !== undefined)
    for (const id of ['line-level-ref', 'power-amp-ref', 'output-impedance'] as const) expect(dashedRed(id), id).toBe(true)
    for (const id of ['line-level', 'power-amp', 'loopback', 'stereo', 'cmrr'] as const) expect(dashedRed(id), id).toBe(false)
  })

  it('converts between the picker’s choice and the run list’s stored string without changing either', () => {
    expect(choiceToWiring('auto')).toBe('')
    expect(wiringToChoice('')).toBe('auto')
    expect(wiringToChoice('a setup that no longer exists')).toBe('auto')
    for (const setup of WIRING_SETUPS) {
      expect(choiceToWiring(wiringToChoice(setup.id))).toBe(setup.id)
    }
  })

  it('names what Automatic resolved to, and says what it does where it has not one', () => {
    expect(autoDescription('Line-level DUT')).toContain('Line-level DUT')
    expect(autoDescription(null)).toMatch(/each measurement/i)
  })
})

describe('the run list’s use of it', () => {
  const text = readFileSync(new URL('../components/RunListDialog.vue', import.meta.url), 'utf8')

  it('picks the wiring through the picker and no longer through a dropdown', () => {
    expect(text).toContain('<ConnectionPicker')
    expect(text).not.toMatch(/<select[^>]*Wiring/)
    expect(text).not.toContain('<option')
  })

  it('hands every row its own Automatic label, and the all-rows picker no current value', () => {
    expect(text).toContain(':auto-label="proposedLabel(type)"')
    expect(text).toContain(':value="null"')
  })
})
