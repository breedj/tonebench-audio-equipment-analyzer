/**
 * Works through a planned run list: a wiring prompt where the plan asks for one, then for each
 * measurement open it, start it as its own Run button would, wait for it, and save its result.
 *
 * The measuring is the driver's (App.vue, which holds every screen's handlers and state) and the
 * asking is the UI's (the run list dialog); this is only the order of events, so it can be tested
 * with fakes of both. A failure pauses the list and asks Retry / Skip / Stop -- a wiring mistake
 * should cost one measurement, not every one after it.
 */
import type { PlannedStep, RunListRow } from './plan'

/** How a started run ended, as the driver read it off the screen. */
export interface RunEnd {
  status: 'finished' | 'failed' | 'cancelled'
  /** The runner's own error line, for a failure. */
  message: string | null
  /** The run's warning line, kept with a result that is saved anyway. */
  warning: string | null
  /**
   * Results the run saved itself -- a THD-vs-frequency level list saves each pass as it finishes.
   * The sequencer saves nothing for such a run.
   */
  savedIds?: number[]
}

export interface RunListDriver {
  /** Opens the measurement, and resolves once its own settings are on screen. */
  select(row: RunListRow): Promise<void>
  /** Starts it as its Run (or Single) button would, and resolves once it is running. Throws with the refusal. */
  start(row: RunListRow): Promise<void>
  /**
   * Resolves when the run ends. `pause` is called with the runner's own prompt each time it stops
   * for the user (a load swap, a re-cable); true continues it, false stops it.
   */
  waitForEnd(row: RunListRow, pause: (prompt: string) => Promise<boolean>): Promise<RunEnd>
  /** Stops the running measurement. */
  cancel(row: RunListRow): Promise<void>
  /** Saves its run as a result named `name`, and answers the new result ids. */
  save(row: RunListRow, name: string): Promise<number[]>
}

export type StepPhase = 'selecting' | 'starting' | 'running' | 'saving'

export interface RunListUi {
  /** A wiring prompt. True to go on, false to stop the list. */
  wiring(step: PlannedStep, index: number): Promise<boolean>
  /** A runner's own pause. True to continue the run, false to stop the list. */
  pause(step: PlannedStep, index: number, prompt: string): Promise<boolean>
  /** A measurement failed. */
  failed(step: PlannedStep, index: number, message: string): Promise<'retry' | 'skip' | 'stop'>
  /** Where the list is, for the strip. */
  progress(index: number, phase: StepPhase): void
}

export type StepOutcome =
  | { status: 'saved'; resultIds: number[]; warning: string | null }
  | { status: 'skipped'; message: string }
  | { status: 'stopped' }
  | { status: 'not-run' }

export interface SequenceOptions {
  /** The name every result of this run gets. */
  name: string
  /** True once the user has asked the list to stop; checked between and after every step. */
  stopRequested: () => boolean
}

/** Runs `steps` in order and answers one outcome per step. */
export async function runSequence(
  steps: readonly PlannedStep[],
  driver: RunListDriver,
  ui: RunListUi,
  options: SequenceOptions,
): Promise<StepOutcome[]> {
  const outcomes: StepOutcome[] = steps.map(() => ({ status: 'not-run' }))

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!
    if (options.stopRequested()) break
    if (step.wire !== null && !(await ui.wiring(step, i))) break

    const outcome = await runStep(step, i, driver, ui, options)
    outcomes[i] = outcome
    if (outcome.status === 'stopped') break
  }

  return outcomes
}

async function runStep(
  step: PlannedStep,
  index: number,
  driver: RunListDriver,
  ui: RunListUi,
  options: SequenceOptions,
): Promise<StepOutcome> {
  for (;;) {
    const message = await attempt(step, index, driver, ui, options)
    if (typeof message !== 'string') return message
    if (options.stopRequested()) return { status: 'stopped' }

    const decision = await ui.failed(step, index, message)
    if (decision === 'skip') return { status: 'skipped', message }
    if (decision === 'stop') return { status: 'stopped' }
  }
}

/** One go at a measurement: its outcome, or the message of a failure to ask about. */
async function attempt(
  step: PlannedStep,
  index: number,
  driver: RunListDriver,
  ui: RunListUi,
  options: SequenceOptions,
): Promise<StepOutcome | string> {
  const row = step.row
  try {
    ui.progress(index, 'selecting')
    await driver.select(row)
    ui.progress(index, 'starting')
    await driver.start(row)
  } catch (e) {
    return (e as Error).message || 'The measurement did not start.'
  }

  ui.progress(index, 'running')
  const end = await driver.waitForEnd(row, async (prompt) => {
    const go = await ui.pause(step, index, prompt)
    if (!go) await driver.cancel(row)
    return go
  })

  if (end.status === 'cancelled') {
    if (options.stopRequested()) return { status: 'stopped' }
    return end.message ?? 'The measurement was stopped before it finished.'
  }
  if (end.status === 'failed') return end.message ?? 'The measurement failed.'

  if (end.savedIds && end.savedIds.length > 0) {
    return { status: 'saved', resultIds: end.savedIds, warning: end.warning }
  }

  try {
    ui.progress(index, 'saving')
    const resultIds = await driver.save(row, options.name)
    return { status: 'saved', resultIds, warning: end.warning }
  } catch (e) {
    return `The run finished but could not be saved: ${(e as Error).message}`
  }
}

/** Every result id the run saved, in running order -- what the project report is opened with. */
export function savedResultIds(outcomes: readonly StepOutcome[]): number[] {
  return outcomes.flatMap((o) => (o.status === 'saved' ? o.resultIds : []))
}
