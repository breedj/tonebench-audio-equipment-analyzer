/**
 * What the connection picker offers, and how it is laid out (Joost's design of 2026-12-17,
 * `docs/design/Connection · picker dialog with wiring pictures`).
 *
 * <p>The run list chose each measurement's wiring from a dropdown of twelve names, which is a list
 * a reader parses. The picker is the Stimulus dialog's shape -- headed sections, a card with a
 * picture and a sentence for each, a tick on the chosen one, Cancel and Apply -- because a wiring
 * is something you recognise rather than something you read, and the sentence is the part that
 * says what the choice is <em>for</em>.</p>
 *
 * <p>The choice is a <b>string</b> that is a {@link WiringSetupId}, or `''` for Automatic, which is
 * exactly what the run list already stores (`MeasurementType.runList.wiring`, null for Automatic),
 * so nothing stored changed shape. `'auto'` is the picker's own word for Automatic, so a card has a
 * value of its own; {@link choiceToWiring} / {@link wiringToChoice} are the only conversion.</p>
 *
 * <p>In a module for this project's usual reason: nothing in a `.vue` is testable here, and what
 * breaks silently is a setup left out of every section, which renders as a card that has simply
 * vanished from the dialog.</p>
 */
import { groupIntoSections, type PickerSection, type PickerSectionOf } from '../panels/pickerSections'
import { WIRING_SETUPS, isWiringSetupId, wiringSetup, type WiringSetupId } from './setups'

export type ConnectionChoice = WiringSetupId | 'auto'
export type ConnectionSectionId = 'auto' | 'line' | 'power' | 'fixtures' | 'sources' | 'custom'

export interface ConnectionOption {
  value: ConnectionChoice
  /** The card's title: the setup's own label, so the picker and the group headings cannot disagree. */
  label: string
  /** One or two sentences on what it wires up, which a dropdown had no room for. */
  description: string
  section: ConnectionSectionId
}

/**
 * The six sections, in the order the dialog draws them. Tones are the design's own: slate for the
 * two that are not a wiring at all, then blue, orange, teal and violet.
 */
export const CONNECTION_SECTIONS: readonly PickerSection[] = Object.freeze([
  { id: 'auto', label: 'Automatic', note: 'chosen from the measurement', tone: 'slate', mark: 'orange' },
  { id: 'line', label: 'Line level', note: 'preamps, DACs, phono stages, mixers', tone: 'blue', mark: 'orange' },
  { id: 'power', label: 'Power amplifiers', note: 'outputs into a dummy load', tone: 'orange', mark: 'blue' },
  { id: 'fixtures', label: 'Fixtures & tests', note: 'a jig or one particular test', tone: 'teal', mark: 'pink' },
  { id: 'sources', label: 'Sources', note: 'the device plays, the analyzer listens', tone: 'violet', mark: 'amber' },
  { id: 'custom', label: 'Custom', note: 'anything else', tone: 'slate', mark: 'orange' },
])

/**
 * The light tint each section's pictures fill their device block with -- the design's own values,
 * literal rather than the theme's `--kind-*` tints, because the picture sits on a white plate in
 * both themes (see `thumbs.ts`).
 */
export const SECTION_TINTS: Record<ConnectionSectionId, string> = {
  auto: '#e2e8f0',
  line: '#dbeafe',
  power: '#ffedd5',
  fixtures: '#ccfbf1',
  sources: '#ede9fe',
  custom: '#ffffff',
}

/** Which section each setup is offered under. */
const SECTION_OF: Record<WiringSetupId, ConnectionSectionId> = {
  'line-level': 'line',
  'line-level-ref': 'line',
  'power-amp': 'power',
  'power-amp-ref': 'power',
  'microphone': 'power',
  'stereo': 'power',
  'output-impedance': 'power',
  'impedance-fixture': 'fixtures',
  'cmrr': 'fixtures',
  'loopback': 'fixtures',
  'turntable': 'sources',
  'tape-deck': 'sources',
  'custom': 'custom',
}

/**
 * What each card says. Written from what the setup's instruction and its full figure actually
 * show (`setups.ts`, `scenes/`), so a card cannot promise a wiring the prompt then does not draw.
 */
const DESCRIPTIONS: Record<WiringSetupId, string> = {
  'line-level':
    'Analyzer out → DUT in, DUT out → left input. Gain, distortion and noise are those of the DUT plus the analyzer.',
  'line-level-ref':
    'As above, with the generator also looped into the right input through a T-piece. Results are divided by what was really sent, so the analyzer’s own response drops out.',
  'power-amp':
    'The amplifier drives a load resistor; the left input reads across it. Power figures use the load value. Fit the load before switching on.',
  'power-amp-ref': 'Into a load, with the generator looped into the right input as the reference.',
  'microphone':
    'The amplifier drives a loudspeaker; a measurement microphone returns to the left input, the generator to the right as the reference. Put the microphone on the left input only.',
  'stereo':
    'Both outputs of a stereo device loaded, each returned to its own input: left to IN L, right to IN R. The crosstalk wiring.',
  'output-impedance':
    'The output is read into two load values in turn, with OUT R looped to IN R as the reference. The gain step between them gives Zout and the damping factor.',
  'impedance-fixture':
    'Generator → reference resistor → DUT to ground. The left input reads before the resistor, the right across the DUT.',
  'cmrr':
    'Hot and cold driven normally, then tied together and driven in common. The difference between the two gains is the CMRR.',
  'loopback': 'Each output straight into the input of the same name. Checks the analyzer and its cables, nothing else.',
  'turntable':
    'A test record plays; the phono stage’s outputs go to the two inputs. The generator is not used.',
  'tape-deck': 'A test tape plays into the inputs, for speed, wow and flutter. The generator is not used.',
  'custom': 'Wired your own way; describe it in the Notes tab so it travels with the result.',
}

/** The Automatic card's sentence: what it resolved to, or what it does where it has not one yet. */
export function autoDescription(resolvedLabel: string | null): string {
  return resolvedLabel === null
    ? 'Each measurement gets the wiring its own type and settings call for, so it follows the measurement when you change either.'
    : `For this measurement: ${resolvedLabel}. Picked from its type and settings, so it follows the measurement when you change either.`
}

export const CONNECTION_OPTIONS: readonly ConnectionOption[] = Object.freeze([
  { value: 'auto' as const, label: 'Automatic', description: autoDescription(null), section: 'auto' as const },
  ...WIRING_SETUPS.map((setup) => ({
    value: setup.id,
    label: setup.label,
    description: DESCRIPTIONS[setup.id],
    section: SECTION_OF[setup.id],
  })),
])

/** The options under their sections, in the order the dialog draws them; empty sections dropped. */
export function connectionSections(): PickerSectionOf<ConnectionOption>[] {
  return groupIntoSections(CONNECTION_SECTIONS, CONNECTION_OPTIONS, (option) => option.section)
}

export function connectionSection(choice: ConnectionChoice): PickerSection {
  const option = CONNECTION_OPTIONS.find((o) => o.value === choice)
  const section = CONNECTION_SECTIONS.find((s) => s.id === option?.section)
  if (!option || !section) throw new Error(`Unknown connection choice '${choice}'.`)
  return section
}

export function connectionLabel(choice: ConnectionChoice): string {
  return choice === 'auto' ? 'Automatic' : wiringSetup(choice).label
}

/** The run list's stored string ('' for Automatic, or a setup id) as a choice. */
export function wiringToChoice(wiring: string): ConnectionChoice {
  return isWiringSetupId(wiring) ? wiring : 'auto'
}

/** The choice as the run list stores it: '' for Automatic. */
export function choiceToWiring(choice: ConnectionChoice): string {
  return choice === 'auto' ? '' : choice
}
