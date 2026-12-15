/**
 * Which of a project's measurements a run list can run, in what order, and where it stops to have
 * the bench re-cabled.
 *
 * Pure, for the node test environment. The order is the whole of the user-facing promise: a
 * re-cable is asked for only when the wiring has to change, and every measurement sharing a setup
 * runs together whatever its place in the sidebar.
 */
import { isWiringSetupId, proposalParams, proposeSetup, type WiringSetupId } from '../wiring/setups'

/** What the plan reads off a measurement type -- a subset of `MeasurementType`. */
export interface RunListCandidate {
  id: number
  kind: string
  name: string
  paramsJson: string
  runList?: { wiring: string | null } | null
}

/**
 * The kinds that change the bench in the middle of their own run -- a load swapped, the DUT's
 * input shorted, hot and cold tied together -- and leave it that way when they end. Each runs last
 * in its group, and whatever follows it is preceded by a wiring prompt putting the bench back.
 */
export const RECABLING_KINDS: ReadonlySet<string> = new Set(['OutputImpedance', 'InputNoise', 'Cmrr'])

/**
 * Why a measurement cannot be put in the list, or null when it can.
 *
 * Pot tracking runs until somebody stops it, turning the pot by hand as it goes; a Monitor with no
 * duration likewise. A list that waited on either would wait for ever.
 */
export function ineligibleReason(kind: string, paramsJson: string): string | null {
  if (kind === 'PotTracking') return 'Runs until you stop it, while you turn the pot by hand.'
  if (kind === 'Monitor') {
    const duration = (proposalParams(paramsJson) as { durationS?: unknown }).durationS
    if (!(typeof duration === 'number' && duration > 0)) return 'Set to run until stopped: give it a duration to list it.'
  }
  return null
}

export interface RunListRow {
  id: number
  kind: string
  name: string
  /** The setup it runs in: the chosen one, else the proposed one. */
  setup: WiringSetupId
  /** The setup its own settings propose. */
  proposed: WiringSetupId
  /** The setup the user chose for it, or null for the proposed one. */
  chosen: WiringSetupId | null
  recables: boolean
}

/** A candidate as a row, with a choice of setup (an unknown stored id reads as no choice). */
export function rowFor(candidate: RunListCandidate, chosen: string | null | undefined): RunListRow {
  const proposed = proposeSetup(candidate.kind, proposalParams(candidate.paramsJson))
  const own = isWiringSetupId(chosen) ? chosen : null
  return {
    id: candidate.id,
    kind: candidate.kind,
    name: candidate.name,
    setup: own ?? proposed,
    proposed,
    chosen: own,
    recables: RECABLING_KINDS.has(candidate.kind),
  }
}

/** Why a wiring prompt comes before a step. */
export type WiringReason = 'first' | 'change' | 'restore'

export interface PlannedStep {
  row: RunListRow
  /** Null when the bench is already right for it. */
  wire: WiringReason | null
}

/**
 * The running order: groups by setup in the order each setup first appears in `rows` (sidebar
 * order), and within a group the measurements in that order, those that re-cable mid-run last.
 * A wiring prompt precedes the first step, every change of setup, and every step that follows a
 * re-cabling measurement -- whose own pause left the bench in its second state.
 */
export function planSteps(rows: readonly RunListRow[]): PlannedStep[] {
  const groups = new Map<WiringSetupId, RunListRow[]>()
  for (const row of rows) {
    const group = groups.get(row.setup)
    if (group) group.push(row)
    else groups.set(row.setup, [row])
  }

  const ordered: RunListRow[] = []
  for (const group of groups.values()) {
    ordered.push(...group.filter((r) => !r.recables), ...group.filter((r) => r.recables))
  }

  return ordered.map((row, i) => {
    const previous = ordered[i - 1]
    const wire: WiringReason | null =
      previous === undefined ? 'first' : previous.setup !== row.setup ? 'change' : previous.recables ? 'restore' : null
    return { row, wire }
  })
}

/** How many times the bench will have to be (re-)cabled, the first wiring included. */
export function wiringPromptCount(steps: readonly PlannedStep[]): number {
  return steps.filter((s) => s.wire !== null).length
}
