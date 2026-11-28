/**
 * The six groups the launcher lays its tiles out in.
 *
 * <p>Thirty-six tiles is well past what a grid is scanned as, which is the argument the oscilloscope
 * pickers' own sections rest on: grouping turns one long list into six short ones, and the heading
 * says what the group has in common — the thing a reader is choosing by, and the thing no tile can
 * say about itself.</p>
 *
 * <p><b>Six and not seven, deliberately.</b> `MeasurementGroupTone` names exactly seven tones and
 * `style.css` defines a badge triple for each in both themes; `pickerSections.test.ts` reads that
 * file as text and fails on a tone it does not define. So six sections cost no new CSS, and a
 * seventh would need a tone and both themes' values before it could be added at all. `slate` is the
 * one left, and it is reserved for "deliberately not one of the named things beside it" rather than
 * being a spare accent.</p>
 *
 * <p>The tone/mark pairings are the contrast-tested ones: a figure's trace takes the section's own
 * accent through `currentColor` and its marks take the second hue, so "blue trace, orange marks" is
 * two names and no new CSS.</p>
 */
import type { PickerSection } from '../panels/pickerSections'

export type CalculatorSectionId =
  | 'levels'
  | 'electrical'
  | 'acoustics'
  | 'speaker'
  | 'tube'
  | 'workshop'

/**
 * The six groups.
 *
 * <p><b>The labels are short because they are read twice.</b> A section's label names its heading in
 * the launcher <em>and</em> the group in an open calculator's breadcrumb — `Calculators › Valves` —
 * where the room is a line above the title. "Tube amplifier", "Loudspeaker & power amp" and
 * "Analyzer & workshop" were the headings' own wording and are too long for the second position, so
 * all three were shortened to the designs' own: Valves, Loudspeakers, Measurement. The `note` beside
 * each heading still carries what the group has in common, which is where that detail belongs.</p>
 */
export const CALCULATOR_SECTIONS: readonly PickerSection[] = Object.freeze([
  Object.freeze({
    id: 'levels',
    label: 'Levels & ratios',
    note: 'one amplitude or ratio, written every way',
    tone: 'blue',
    mark: 'orange',
  }),
  Object.freeze({
    id: 'electrical',
    label: 'Electrical',
    note: 'volts, amps, ohms and what they do together',
    tone: 'violet',
    mark: 'amber',
  }),
  Object.freeze({
    id: 'acoustics',
    label: 'Acoustics',
    note: 'sound in air: level, distance and time',
    tone: 'teal',
    mark: 'pink',
  }),
  Object.freeze({
    id: 'speaker',
    label: 'Loudspeakers',
    note: 'what a driver needs and what an amplifier gives it',
    tone: 'orange',
    mark: 'blue',
  }),
  Object.freeze({
    id: 'tube',
    label: 'Valves',
    note: 'valve operating points, loads and supplies',
    tone: 'red',
    mark: 'cyan',
  }),
  Object.freeze({
    id: 'workshop',
    label: 'Measurement',
    note: 'settings, digital levels and the parts bin',
    tone: 'green',
    mark: 'red',
  }),
]) as readonly PickerSection[]

/** The section a calculator belongs to, for the dialog's own glyph tone while it is open. */
export function calculatorSection(id: CalculatorSectionId): PickerSection | undefined {
  return CALCULATOR_SECTIONS.find((section) => section.id === id)
}
