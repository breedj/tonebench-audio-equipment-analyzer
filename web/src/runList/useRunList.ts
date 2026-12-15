/**
 * The run list's state, shared by the dialog, the strip under the header and App.vue.
 *
 * A module singleton like the other cross-component stores here: the dialog answers the questions
 * the sequencer asks (wire it / continue / retry), App.vue supplies the driver that actually opens,
 * starts and saves measurements, and the strip shows where the list is while the dialog steps aside
 * for the chart.
 */
import { computed, reactive } from 'vue'
import { api } from '../api/client'
import type { PlannedStep } from './plan'
import { runSequence, savedResultIds, type RunListDriver, type StepOutcome, type StepPhase } from './sequencer'

/** Which face the dialog shows. `running` is the one with no dialog, only the strip. */
export type RunListFace = 'closed' | 'setup' | 'wiring' | 'running' | 'pause' | 'failed' | 'done'

type Answer = boolean | 'retry' | 'skip' | 'stop'

interface RunListState {
  face: RunListFace
  /** From Start to the summary: what keeps the sidebar locked between two measurements. */
  active: boolean
  steps: PlannedStep[]
  index: number
  phase: StepPhase | null
  /** The pause's or the failure's own text. */
  message: string | null
  outcomes: StepOutcome[]
  name: string
  stopRequested: boolean
  /**
   * A question (wire it, continue, retry) stepped aside for the screen: the dialog is closed and the
   * strip carries the question instead. The dialog is modal, so without this the status bar -- the
   * simulator's Load and DUT boxes above all -- cannot be reached while the list waits on a change
   * made there (found driving the list on the simulator, 2026-12-15). Every new question comes back.
   */
  aside: boolean
}

const state = reactive<RunListState>({
  face: 'closed',
  active: false,
  steps: [],
  index: -1,
  phase: null,
  message: null,
  outcomes: [],
  name: '',
  stopRequested: false,
  aside: false,
})

let driver: RunListDriver | null = null
let pendingAnswer: ((answer: Answer) => void) | null = null

/** How often the server's hold is renewed: a third of its 30 s lease. */
const HOLD_RENEW_MS = 10_000

function ask(face: RunListFace, message: string | null = null): Promise<Answer> {
  state.face = face
  state.message = message
  state.aside = false
  return new Promise<Answer>((resolve) => {
    pendingAnswer = resolve
  })
}

/** App.vue's driver. Set once; the dialog cannot start a list without it. */
export function setRunListDriver(d: RunListDriver | null) {
  driver = d
}

export function useRunList() {
  const current = computed(() => state.steps[state.index] ?? null)

  /** Opens the dialog on its setup face. Refused while a list is already running. */
  function openSetup() {
    if (state.active) return
    state.face = 'setup'
  }

  function close() {
    if (state.active) return
    state.face = 'closed'
  }

  /** Steps a question aside for the screen, or brings it back; only while one is being asked. */
  function setAside(value: boolean) {
    state.aside = value && state.active && pendingAnswer !== null
  }

  /** Answers whatever the sequencer is waiting on. */
  function answer(value: Answer) {
    const resolve = pendingAnswer
    pendingAnswer = null
    state.aside = false
    resolve?.(value)
  }

  /**
   * Stops the list: the measurement running now is stopped and nothing after it runs. What was
   * saved stays saved.
   */
  async function requestStop() {
    if (!state.active) return
    state.stopRequested = true
    if (pendingAnswer) {
      answer(state.face === 'failed' ? 'stop' : false)
      return
    }
    const step = current.value
    if (state.face === 'running' && step && driver) await driver.cancel(step.row).catch(() => undefined)
  }

  /** Runs `steps`, each result named `name`. Resolves when the summary is on screen. */
  async function start(steps: PlannedStep[], name: string) {
    if (state.active || !driver || steps.length === 0) return
    const d = driver
    Object.assign(state, {
      active: true,
      steps,
      index: -1,
      phase: null,
      message: null,
      outcomes: steps.map(() => ({ status: 'not-run' }) as StepOutcome),
      name,
      stopRequested: false,
    })

    await api.holdRunList(true).catch(() => undefined)
    const renew = setInterval(() => void api.holdRunList(true).catch(() => undefined), HOLD_RENEW_MS)
    try {
      state.outcomes = await runSequence(
        steps,
        d,
        {
          wiring: async (_step, index) => {
            state.index = index
            return (await ask('wiring')) === true
          },
          pause: async (_step, index, prompt) => {
            state.index = index
            const go = (await ask('pause', prompt)) === true
            if (go) state.face = 'running'
            else state.stopRequested = true
            return go
          },
          failed: async (_step, index, message) => {
            state.index = index
            const decision = await ask('failed', message)
            return decision === 'retry' || decision === 'skip' ? decision : 'stop'
          },
          progress: (index, phase) => {
            state.index = index
            state.phase = phase
            state.face = 'running'
            state.message = null
          },
        },
        { name, stopRequested: () => state.stopRequested },
      )
    } finally {
      clearInterval(renew)
      await api.holdRunList(false).catch(() => undefined)
      pendingAnswer = null
      state.aside = false
      state.active = false
      state.phase = null
      state.message = null
      state.face = 'done'
    }
  }

  return {
    state,
    current,
    savedIds: computed(() => savedResultIds(state.outcomes)),
    openSetup,
    close,
    answer,
    setAside,
    requestStop,
    start,
  }
}
