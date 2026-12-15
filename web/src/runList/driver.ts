/**
 * The run list's driver: how a measurement on screen is started, watched and stopped, for any
 * kind, given one small entry per kind (App.vue's, which is where every screen's handlers live).
 *
 * The waiting is the part worth having here rather than in App.vue, because it is where a list
 * goes wrong quietly:
 *
 * - A start is confirmed by `running` *rising*, watched synchronously from before the start is
 *   asked for. Most screens start through a panel's `run()` emit, whose promise nobody can await,
 *   and a short run (an FFT Single at a small record) can rise and fall between two renders --
 *   a watcher on the next flush would see it never started.
 * - The end is `running` falling, never the tone: a THD level list goes back to Finished between
 *   its passes while its decorated `running` stays true.
 * - A refusal is the app's error line appearing, or the panel's own validation message, which the
 *   Run button would have shown in the panel.
 */
import { shallowRef, watch } from 'vue'
import type { RunTone } from '../measurements/runStatus'
import type { RunListRow } from './plan'
import type { RunEnd, RunListDriver } from './sequencer'

export interface KindRunEntry {
  /** Starts the run as its Run (or Single) button would. */
  start: () => unknown
  /** The panel's validation message, which is what the button would refuse on. */
  invalid?: () => string | null | undefined
  running: () => boolean
  tone: () => RunTone
  /** The runner's own prompt while it waits for the user, null otherwise. */
  waitingFor?: () => string | null
  continueRun?: () => Promise<unknown> | unknown
  cancel: () => Promise<unknown> | unknown
  /** The runner's error line. */
  error: () => string | null | undefined
  /** The run's warning line. */
  warning: () => string | null | undefined
  /**
   * The results the run saved itself, read after it ends; compared with what was there before it
   * started, so a previous run's ids are not taken for this one's.
   */
  savedIds?: () => readonly number[] | null | undefined
  /** The screen's own status line, for the run list's strip. Not read by the driver. */
  label?: () => string | null | undefined
}

export interface DriverDeps {
  /** Opens a measurement as the sidebar would, past the list's own run lock. */
  select: (row: RunListRow) => Promise<void>
  /** True once the screen for `row` is mounted with its own settings in its panels. */
  ready: (row: RunListRow) => boolean
  entry: (kind: string) => KindRunEntry | null
  /** The app-wide error line a refused start lands in (`withErrorReporting`). */
  appError: () => string | null
  clearAppError: () => void
  save: (row: RunListRow, name: string) => Promise<number[]>
  /** Waits for the screen to render what was just changed. */
  settle: () => Promise<void>
  /**
   * Whether the generator clipped during the run just ended: the device's per-acquisition flag,
   * asked for when the run ends. Kept until the next acquisition starts, so it is this run's.
   */
  generatorClipped?: () => Promise<boolean>
  /** How long a start may take to show `running`; a refusal arrives well inside it. */
  startTimeoutMs?: number
  /** How long a selected screen may take to mount. */
  readyTimeoutMs?: number
}

/**
 * Said in the summary of a run the generator clipped in. Six runners put their own sentence on
 * their warning line (`SteppedCaptureSupport.GeneratorClippedNote`); the FFT, the distortion
 * sweeps, the chirp, impedance, impulse and the scope do not, so a sweep driven at +30 dBV, its
 * THD 35 %, was listed as plain "Saved" (2026-12-15).
 */
export const GENERATOR_CLIPPED_WARNING =
  'The generator clipped during this measurement: a level above its output range’s full scale reached the DAC, so it was measured through a clipped stimulus.'

/** The run's own warning with the clipped sentence added, unless the run already says so. */
export function withClippedWarning(warning: string | null, clipped: boolean): string | null {
  if (!clipped || (warning !== null && /generator clipped/i.test(warning))) return warning
  return warning ? `${warning} ${GENERATOR_CLIPPED_WARNING}` : GENERATOR_CLIPPED_WARNING
}

/** Resolves once `predicate` is true, checked on every change it reads; false on timeout. */
export function waitUntil(predicate: () => boolean, timeoutMs = Infinity): Promise<boolean> {
  if (predicate()) return Promise.resolve(true)
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const stop = watch(
      predicate,
      (value) => {
        if (!value) return
        stop()
        if (timer) clearTimeout(timer)
        resolve(true)
      },
      { flush: 'sync' },
    )
    if (Number.isFinite(timeoutMs)) {
      timer = setTimeout(() => {
        stop()
        resolve(false)
      }, timeoutMs)
    }
  })
}

function entryOrThrow(deps: DriverDeps, row: RunListRow): KindRunEntry {
  const entry = deps.entry(row.kind)
  if (!entry) throw new Error(`A run list cannot run a ${row.kind} measurement.`)
  return entry
}

export function createRunListDriver(deps: DriverDeps): RunListDriver {
  const startTimeoutMs = deps.startTimeoutMs ?? 20_000
  const readyTimeoutMs = deps.readyTimeoutMs ?? 10_000

  /**
   * Per started run: whether `running` has been seen true, and the saved ids before it started.
   * A ref and not a plain flag, because the start's own `waitUntil` reads it: a plain variable is
   * invisible to that watcher, which then woke only at its timeout -- every start took 20 s.
   */
  const sawRunning = shallowRef(false)
  let stopWatching: (() => void) | null = null
  let savedBefore = ''

  return {
    async select(row) {
      await deps.select(row)
      if (!(await waitUntil(() => deps.ready(row), readyTimeoutMs)))
        throw new Error(`“${row.name}” did not open.`)
      await deps.settle()
    },

    async start(row) {
      const entry = entryOrThrow(deps, row)
      const invalid = entry.invalid?.()
      if (invalid) throw new Error(invalid)

      deps.clearAppError()
      savedBefore = JSON.stringify(entry.savedIds?.() ?? [])
      sawRunning.value = entry.running()
      stopWatching?.()
      stopWatching = watch(
        () => entry.running(),
        (running) => {
          if (running) sawRunning.value = true
        },
        { flush: 'sync' },
      )

      await entry.start()
      const started = await waitUntil(() => sawRunning.value || deps.appError() !== null, startTimeoutMs)
      if (!sawRunning.value) {
        stopWatching()
        stopWatching = null
        throw new Error(deps.appError() ?? (started ? 'The measurement did not start.' : 'The measurement did not start in time.'))
      }
    },

    async waitForEnd(row, pause): Promise<RunEnd> {
      const entry = entryOrThrow(deps, row)
      const waitingFor = entry.waitingFor ?? (() => null)
      try {
        for (;;) {
          await waitUntil(() => !entry.running() || waitingFor() !== null)
          if (!entry.running()) break
          const prompt = waitingFor()!
          if (!(await pause(prompt))) {
            await waitUntil(() => !entry.running())
            break
          }
          await entry.continueRun?.()
          await waitUntil(() => !entry.running() || waitingFor() !== prompt)
        }
      } finally {
        stopWatching?.()
        stopWatching = null
      }

      const tone = entry.tone()
      const clipped = (await deps.generatorClipped?.().catch(() => false)) ?? false
      const warning = withClippedWarning(entry.warning() ?? null, clipped)
      if (tone === 'error')
        return { status: 'failed', message: entry.error() ?? deps.appError() ?? null, warning }
      if (tone === 'cancelled') return { status: 'cancelled', message: entry.error() ?? null, warning }

      const after = entry.savedIds?.() ?? []
      const savedIds = JSON.stringify(after) !== savedBefore ? [...after] : undefined
      return { status: 'finished', message: null, warning, savedIds }
    },

    async cancel(row) {
      await deps.entry(row.kind)?.cancel()
    },

    save: (row, name) => deps.save(row, name),
  }
}
