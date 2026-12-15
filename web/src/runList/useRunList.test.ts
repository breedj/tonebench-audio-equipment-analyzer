import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { planSteps, rowFor } from './plan'
import type { RunListDriver } from './sequencer'
import { setRunListDriver, useRunList } from './useRunList'

vi.mock('../api/client', () => ({ api: { holdRunList: vi.fn(async () => ({ active: true })) } }))

/** Lets the sequencer reach its next question. */
async function settle() {
  for (let i = 0; i < 10; i++) await nextTick()
}

describe('a question stepped aside', () => {
  it('closes the dialog for the screen, keeps the strip, and comes back with the next question', async () => {
    // The dialog is modal: while the list waits on a change made in the status bar -- the
    // simulator's Load box at an output-impedance pause -- that bar cannot be reached unless the
    // question can step aside (found driving the list on the simulator, 2026-12-15).
    const driver: RunListDriver = {
      select: async () => {},
      start: async () => {},
      waitForEnd: async () => ({ status: 'finished', message: null, warning: null, savedIds: [1] }),
      cancel: async () => {},
      save: async () => [1],
    }
    setRunListDriver(driver)
    const runList = useRunList()
    const steps = planSteps([
      rowFor({ id: 1, kind: 'FFTSpectrum', name: 'A', paramsJson: '{}' }, null),
      rowFor({ id: 2, kind: 'Impedance', name: 'B', paramsJson: '{}' }, null),
    ])

    // Nothing to step aside from before a question is asked.
    runList.setAside(true)
    expect(runList.state.aside).toBe(false)

    const done = runList.start(steps, 'run')
    await settle()
    expect(runList.state.face).toBe('wiring')

    runList.setAside(true)
    expect(runList.state.aside).toBe(true)
    runList.setAside(false)
    expect(runList.state.aside).toBe(false)

    // Answered from the strip while aside: the next question (the second wiring) is asked openly.
    runList.setAside(true)
    runList.answer(true)
    expect(runList.state.aside).toBe(false)
    await settle()
    expect(runList.state.face).toBe('wiring')
    expect(runList.state.index).toBe(1)
    runList.setAside(true)
    runList.answer(true)
    await done

    expect(runList.state.face).toBe('done')
    expect(runList.state.aside).toBe(false)
  })
})
