/**
 * The bench setups a measurement can need, and which one a measurement is proposed.
 *
 * A setup is a way the analyzer is cabled to the DUT. The run list groups its measurements by
 * setup, so it asks for a re-cable only when the setup changes, and shows the setup's figure each
 * time. One kind can be cabled several ways -- a frequency response can be a line-level DUT, a
 * power amplifier with a load, either with a reference -- so the proposal reads the measurement's
 * own settings, and the user can override it per row (the override is stored with the list).
 *
 * The figures are scene components (`scenes/index.ts`); this module holds only what a test can
 * reach under the node environment: ids, labels, instructions and the proposal rule.
 */
import type { Bench } from './bench'

export type WiringSetupId =
  | 'loopback'
  | 'line-level'
  | 'line-level-ref'
  | 'power-amp'
  | 'power-amp-ref'
  | 'microphone'
  | 'stereo'
  | 'impedance-fixture'
  | 'output-impedance'
  | 'cmrr'
  | 'turntable'
  | 'tape-deck'
  | 'custom'

export interface WiringSetup {
  id: WiringSetupId
  /** What the dropdown and the group heading say. */
  label: string
  /** Has a figure. `custom` alone does not: it shows the measurement's own Notes instead. */
  drawn: boolean
}

/** In the order the dropdown offers them. */
export const WIRING_SETUPS: readonly WiringSetup[] = [
  { id: 'line-level', label: 'Line-level DUT', drawn: true },
  { id: 'line-level-ref', label: 'Line-level DUT, right input as reference', drawn: true },
  { id: 'power-amp', label: 'Power amplifier with load', drawn: true },
  { id: 'power-amp-ref', label: 'Power amplifier, right input as reference', drawn: true },
  { id: 'microphone', label: 'Loudspeaker and microphone, right input as reference', drawn: true },
  { id: 'stereo', label: 'Both channels, both outputs loaded', drawn: true },
  { id: 'impedance-fixture', label: 'Impedance fixture', drawn: true },
  { id: 'output-impedance', label: 'Output impedance: two loads, looped reference', drawn: true },
  { id: 'cmrr', label: 'Balanced input (CMRR)', drawn: true },
  { id: 'loopback', label: 'Loopback', drawn: true },
  { id: 'turntable', label: 'Turntable through a phono stage', drawn: true },
  { id: 'tape-deck', label: 'Tape deck', drawn: true },
  { id: 'custom', label: 'Custom — see the measurement’s notes', drawn: false },
]

const BY_ID = new Map(WIRING_SETUPS.map((s) => [s.id, s]))

export function wiringSetup(id: WiringSetupId): WiringSetup {
  const setup = BY_ID.get(id)
  if (!setup) throw new Error(`Unknown wiring setup '${id}'.`)
  return setup
}

export function isWiringSetupId(value: unknown): value is WiringSetupId {
  return typeof value === 'string' && BY_ID.has(value as WiringSetupId)
}

/**
 * What to do, in one or two sentences, on this bench. The plug sentence is the QA40x's alone: a
 * sound card's inputs are not left floating the way an open QA40x − input is.
 */
export function wiringInstruction(id: WiringSetupId, bench: Bench): string {
  const plugs = bench.input === 'qa40x'
  const plug = (which: string) => (plugs ? ` Shorting plugs on ${which}.` : '')
  switch (id) {
    case 'loopback':
      return `Each output straight into the input of the same name: OUT L to IN L, OUT R to IN R. No DUT.${plug('both − inputs')}`
    case 'line-level':
      return `OUT L drives the DUT's input; the DUT's output returns to IN L.${plug('the three unused inputs')}`
    case 'line-level-ref':
      return `OUT L drives the DUT's input through a T-piece whose other leg goes to IN R as the reference; the DUT's output returns to IN L.${plug('both − inputs')}`
    case 'power-amp':
      return `OUT L drives the amplifier; IN L is taken from its output terminals, with the load fitted beyond the tap. Fit the load before switching on.${plug('the three unused inputs')}`
    case 'power-amp-ref':
      return `OUT L drives the amplifier through a T-piece whose other leg goes to IN R as the reference; IN L is taken from its loaded output terminals.${plug('both − inputs')}`
    case 'microphone':
      return `OUT L drives the amplifier through a T-piece whose other leg goes to IN R as the reference; the amplifier drives the loudspeaker, and the microphone's preamplifier returns to IN L. Assign the microphone to the left input only.${plug('both − inputs')}`
    case 'stereo':
      return `OUT L drives the left input; the left output returns to IN L and the right output to IN R, straight through. Load both outputs; short the idle input.${plug('both − inputs')}`
    case 'impedance-fixture':
      return `OUT L drives the reference resistor; IN L taps the generator side of it and IN R the junction with the DUT, which returns to ground.${plug('both − inputs')}`
    case 'output-impedance':
      return `OUT L drives the amplifier; IN L from its terminals with Load 1 fitted; OUT R looped to IN R as the reference. The run pauses for Load 2.${plug('both − inputs')}`
    case 'cmrr':
      return bench.output === 'qa40x'
        ? `The DUT driven as it is used: hot from OUT L+, cold from OUT L− (or to ground on an unbalanced output); its output to IN L. The run pauses for the re-cable.${plug('IN L−')}`
        : `The DUT driven from OUT L into hot, with cold to ground; its output to IN L. The run pauses for the re-cable.`
    case 'turntable':
      return `The turntable into a phono stage; the phono stage's left and right outputs to IN L and IN R. Put the test record on.${plug('both − inputs')}`
    case 'tape-deck':
      return `The deck's line outputs to IN L and IN R; OUT L to its line input only for a three-head deck that records the tone itself.${plug('both − inputs')}`
    case 'custom':
      return 'Cable it as the measurement’s own notes describe.'
  }
}

/** A measurement's stored settings, as far as the proposal reads them. */
export interface ProposalParams {
  levelMode?: unknown
  rightChannelIsReference?: unknown
  referenceMode?: unknown
  source?: unknown
}

/**
 * The setup a measurement is proposed, from its kind and its stored settings.
 *
 * The kinds with a fixture of their own get it; everything else is a line-level DUT, or a power
 * amplifier when its level is given as DUT output power -- the one setting that says a load is on
 * it -- with the reference variant when the right input is the reference.
 */
export function proposeSetup(kind: string, params: ProposalParams | null | undefined): WiringSetupId {
  const p = params ?? {}
  switch (kind) {
    case 'Impedance':
      return 'impedance-fixture'
    case 'Crosstalk':
      return 'stereo'
    case 'OutputImpedance':
      return 'output-impedance'
    case 'Cmrr':
      return 'cmrr'
    case 'PotTracking':
      return 'custom'
    case 'WowFlutter':
      return p.source === 'PlayTone' ? 'tape-deck' : p.source === 'PlayFile' ? 'loopback' : 'turntable'
  }
  const reference =
    p.rightChannelIsReference === true || (kind === 'ImpulseResponse' && p.referenceMode === 'RightChannel')
  const power = p.levelMode === 'OutputPower'
  if (power) return reference ? 'power-amp-ref' : 'power-amp'
  return reference ? 'line-level-ref' : 'line-level'
}

/** Parses a measurement's `params_json` for the proposal, treating anything unreadable as empty. */
export function proposalParams(paramsJson: string | null | undefined): ProposalParams {
  if (!paramsJson) return {}
  try {
    const parsed: unknown = JSON.parse(paramsJson)
    return parsed && typeof parsed === 'object' ? (parsed as ProposalParams) : {}
  } catch {
    return {}
  }
}
