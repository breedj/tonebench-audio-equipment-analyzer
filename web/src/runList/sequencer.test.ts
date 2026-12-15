import { describe, expect, it } from 'vitest'
import { planSteps, rowFor, type RunListRow } from './plan'
import { runSequence, savedResultIds, type RunEnd, type RunListDriver, type RunListUi } from './sequencer'

const rows = [
  rowFor({ id: 1, kind: 'FFTSpectrum', name: 'Spectrum', paramsJson: '{}' }, null),
  rowFor({ id: 2, kind: 'OutputImpedance', name: 'Zout', paramsJson: '{}' }, null),
  rowFor({ id: 3, kind: 'ThdVsFrequency', name: 'THD', paramsJson: '{}' }, null),
]
const steps = planSteps(rows)

/** A driver whose every run ends as `ends` says, in order, and that logs what it was asked to do. */
function fakeDriver(ends: Record<number, (RunEnd | Error)[]>, log: string[]): RunListDriver {
  let nextId = 100
  return {
    async select(row: RunListRow) {
      log.push(`select ${row.id}`)
    },
    async start(row: RunListRow) {
      const next = ends[row.id]?.[0]
      if (next instanceof Error) {
        ends[row.id]!.shift()
        throw next
      }
      log.push(`start ${row.id}`)
    },
    async waitForEnd(row: RunListRow, pause: (prompt: string) => Promise<boolean>) {
      if (row.kind === 'OutputImpedance') {
        log.push(`pause ${row.id}`)
        if (!(await pause('Swap to Load 2'))) return { status: 'cancelled', message: null, warning: null }
      }
      return (ends[row.id]?.shift() as RunEnd | undefined) ?? { status: 'finished', message: null, warning: null }
    },
    async cancel(row: RunListRow) {
      log.push(`cancel ${row.id}`)
    },
    async save(row: RunListRow, name: string) {
      log.push(`save ${row.id} as ${name}`)
      return [nextId++]
    },
  }
}

function fakeUi(answers: { wiring?: boolean[]; pause?: boolean[]; failed?: ('retry' | 'skip' | 'stop')[] }, log: string[]): RunListUi {
  return {
    async wiring(step) {
      log.push(`wire ${step.row.setup}`)
      return answers.wiring?.shift() ?? true
    },
    async pause(_step, _i, prompt) {
      log.push(`ask "${prompt}"`)
      return answers.pause?.shift() ?? true
    },
    async failed(_step, _i, message) {
      log.push(`failed: ${message}`)
      return answers.failed?.shift() ?? 'skip'
    },
    progress() {},
  }
}

describe('runSequence', () => {
  it('wires, runs and saves each measurement in turn, through the runner’s own pause', async () => {
    const log: string[] = []
    const outcomes = await runSequence(steps, fakeDriver({}, log), fakeUi({}, log), { name: 'Run 1', stopRequested: () => false })
    expect(log).toEqual([
      'wire line-level',
      'select 1', 'start 1', 'save 1 as Run 1',
      'select 3', 'start 3', 'save 3 as Run 1',
      'wire output-impedance',
      'select 2', 'start 2', 'pause 2', 'ask "Swap to Load 2"', 'save 2 as Run 1',
    ])
    expect(savedResultIds(outcomes)).toEqual([100, 101, 102])
  })

  it('asks about a failure, and a retry runs the measurement again', async () => {
    const log: string[] = []
    const ends = { 1: [{ status: 'failed', message: 'DUT not connected', warning: null } as RunEnd] }
    const outcomes = await runSequence(steps, fakeDriver(ends, log), fakeUi({ failed: ['retry'] }, log), {
      name: 'R', stopRequested: () => false,
    })
    expect(log.slice(0, 5)).toEqual(['wire line-level', 'select 1', 'start 1', 'failed: DUT not connected', 'select 1'])
    expect(outcomes[0]).toEqual({ status: 'saved', resultIds: [100], warning: null })
  })

  it('reports a start the screen refused in its own words, and a skip moves on', async () => {
    const log: string[] = []
    const ends = { 1: [new Error('Select at least one channel.')] }
    const outcomes = await runSequence(steps, fakeDriver(ends, log), fakeUi({ failed: ['skip'] }, log), {
      name: 'R', stopRequested: () => false,
    })
    expect(outcomes[0]).toEqual({ status: 'skipped', message: 'Select at least one channel.' })
    expect(outcomes[1]!.status).toBe('saved')
  })

  it('stops the list on Stop, leaving what is left as not run', async () => {
    const log: string[] = []
    const ends = { 1: [{ status: 'failed', message: 'x', warning: null } as RunEnd] }
    const outcomes = await runSequence(steps, fakeDriver(ends, log), fakeUi({ failed: ['stop'] }, log), {
      name: 'R', stopRequested: () => false,
    })
    expect(outcomes.map((o) => o.status)).toEqual(['stopped', 'not-run', 'not-run'])
  })

  it('stops at a wiring prompt answered with Stop, and at a pause answered with Stop', async () => {
    let log: string[] = []
    let outcomes = await runSequence(steps, fakeDriver({}, log), fakeUi({ wiring: [true, false] }, log), {
      name: 'R', stopRequested: () => false,
    })
    expect(outcomes.map((o) => o.status)).toEqual(['saved', 'saved', 'not-run'])

    log = []
    let stop = false
    const ui = fakeUi({ pause: [false] }, log)
    const pause = ui.pause
    ui.pause = async (...args) => {
      const go = await pause(...args)
      stop = !go
      return go
    }
    outcomes = await runSequence(steps, fakeDriver({}, log), ui, { name: 'R', stopRequested: () => stop })
    expect(log).toContain('cancel 2')
    expect(outcomes.map((o) => o.status)).toEqual(['saved', 'saved', 'stopped'])
  })

  it('keeps a warning with a result saved anyway, and saves nothing for a run that saved itself', async () => {
    const log: string[] = []
    const ends = {
      1: [{ status: 'finished', message: null, warning: 'Started 3 dB high' } as RunEnd],
      3: [{ status: 'finished', message: null, warning: null, savedIds: [7, 8] } as RunEnd],
    }
    const outcomes = await runSequence(steps, fakeDriver(ends, log), fakeUi({}, log), { name: 'R', stopRequested: () => false })
    expect(outcomes[0]).toEqual({ status: 'saved', resultIds: [100], warning: 'Started 3 dB high' })
    expect(outcomes[1]).toEqual({ status: 'saved', resultIds: [7, 8], warning: null })
    expect(log).not.toContain('save 3 as R')
  })

  it('counts a save that fails as a failure to ask about', async () => {
    const log: string[] = []
    const driver = fakeDriver({}, log)
    driver.save = async () => {
      throw new Error('409 still acquiring')
    }
    const outcomes = await runSequence(steps.slice(0, 1), driver, fakeUi({ failed: ['skip'] }, log), {
      name: 'R', stopRequested: () => false,
    })
    expect(outcomes[0]).toEqual({ status: 'skipped', message: 'The run finished but could not be saved: 409 still acquiring' })
  })
})
