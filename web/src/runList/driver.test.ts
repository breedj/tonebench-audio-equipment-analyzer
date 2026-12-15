import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import type { RunTone } from '../measurements/runStatus'
import { GENERATOR_CLIPPED_WARNING, createRunListDriver, waitUntil, type DriverDeps, type KindRunEntry } from './driver'
import { rowFor } from './plan'

const row = rowFor({ id: 4, kind: 'OutputImpedance', name: 'Zout', paramsJson: '{}' }, null)

/** A screen: a runner's flags as refs, and an entry reading them. */
function screen() {
  const running = ref(false)
  const tone = ref<RunTone>('idle')
  const waitingFor = ref<string | null>(null)
  const error = ref<string | null>(null)
  const warning = ref<string | null>(null)
  const saved = ref<number[]>([])
  const appError = ref<string | null>(null)
  const calls: string[] = []
  const entry: KindRunEntry = {
    start: () => calls.push('start'),
    running: () => running.value,
    tone: () => tone.value,
    waitingFor: () => waitingFor.value,
    continueRun: () => calls.push('continue'),
    cancel: () => calls.push('cancel'),
    error: () => error.value,
    warning: () => warning.value,
    savedIds: () => saved.value,
  }
  const deps: DriverDeps = {
    select: async () => void calls.push('select'),
    ready: () => true,
    entry: () => entry,
    appError: () => appError.value,
    clearAppError: () => void (appError.value = null),
    save: async () => [1],
    settle: async () => {},
    startTimeoutMs: 200,
  }
  return { running, tone, waitingFor, error, warning, saved, appError, calls, entry, deps }
}

describe('waitUntil', () => {
  it('resolves at once, on the change, or false at its timeout', async () => {
    const flag = ref(false)
    expect(await waitUntil(() => true)).toBe(true)
    const pending = waitUntil(() => flag.value)
    flag.value = true
    expect(await pending).toBe(true)
    expect(await waitUntil(() => false, 10)).toBe(false)
  })
})

describe('the driver', () => {
  it('sees a run that rose and fell before anything rendered, and reads its outcome off the tone', async () => {
    const s = screen()
    s.entry.start = () => {
      s.running.value = true
      s.tone.value = 'ok'
      s.running.value = false
    }
    const driver = createRunListDriver(s.deps)
    await driver.start(row)
    expect(await driver.waitForEnd(row, async () => true)).toEqual({
      status: 'finished', message: null, warning: null, savedIds: undefined,
    })
  })

  it('says the generator clipped where the device says so, once, after the run’s own warning', async () => {
    // A THD sweep at +30 dBV, its THD 35 %, was listed as plain "Saved": the sweep runners put no
    // clipping note on their warning line, so the device's own per-acquisition flag is asked.
    async function end(clipped: boolean, own: string | null) {
      const s = screen()
      s.warning.value = own
      s.deps.generatorClipped = async () => clipped
      s.entry.start = () => {
        s.running.value = true
        s.tone.value = 'ok'
        s.running.value = false
      }
      const driver = createRunListDriver(s.deps)
      await driver.start(row)
      return (await driver.waitForEnd(row, async () => true)).warning
    }
    expect(await end(true, null)).toBe(GENERATOR_CLIPPED_WARNING)
    expect(await end(true, 'Stopped early.')).toBe(`Stopped early. ${GENERATOR_CLIPPED_WARNING}`)
    expect(await end(false, null)).toBeNull()
    // A runner that already says so (SteppedCaptureSupport.GeneratorClippedNote) is not said twice.
    const own = 'The generator clipped at some point during the run: a level above its output range’s full scale reached the DAC.'
    expect(await end(true, own)).toBe(own)
  })

  it('confirms a start the moment the run shows, not at the start timeout', async () => {
    // A runner rises a request later, and nothing else on the screen changes meanwhile. The flag
    // the wait reads has to be reactive: as a plain variable the wait woke only at its timeout,
    // so on the bench every measurement sat 20 s at "Starting" (found driving the list 2026-12-15).
    const s = screen()
    s.deps.startTimeoutMs = 5_000
    s.entry.start = () => void setTimeout(() => (s.running.value = true), 10)
    const t0 = Date.now()
    await createRunListDriver(s.deps).start(row)
    expect(Date.now() - t0).toBeLessThan(1_000)
  })

  it('reports the app’s error line for a start that was refused', async () => {
    const s = screen()
    s.entry.start = () => void (s.appError.value = 'Another measurement is running.')
    await expect(createRunListDriver(s.deps).start(row)).rejects.toThrow('Another measurement is running.')
  })

  it('refuses in the panel’s own words without asking it to start', async () => {
    const s = screen()
    s.entry.invalid = () => 'Select at least one channel.'
    await expect(createRunListDriver(s.deps).start(row)).rejects.toThrow('Select at least one channel.')
    expect(s.calls).not.toContain('start')
  })

  it('times out a start that never shows', async () => {
    const s = screen()
    await expect(createRunListDriver(s.deps).start(row)).rejects.toThrow('did not start in time')
  })

  it('hands each of the runner’s own pauses to the user, and continues the run on their answer', async () => {
    const s = screen()
    s.entry.start = () => void (s.running.value = true)
    s.entry.continueRun = () => {
      s.calls.push('continue')
      s.waitingFor.value = null
      if (s.calls.filter((c) => c === 'continue').length === 2) {
        s.tone.value = 'ok'
        s.warning.value = 'Point 3 is a bound'
        s.running.value = false
      }
    }
    const driver = createRunListDriver(s.deps)
    await driver.start(row)
    const prompts: string[] = []
    const ending = driver.waitForEnd(row, async (prompt) => {
      prompts.push(prompt)
      if (prompts.length === 1) setTimeout(() => void (s.waitingFor.value = 'Short the analyzer input'), 0)
      return true
    })
    s.waitingFor.value = 'Short the DUT input'
    const end = await ending
    expect(prompts).toEqual(['Short the DUT input', 'Short the analyzer input'])
    expect(end).toMatchObject({ status: 'finished', warning: 'Point 3 is a bound' })
  })

  it('reads a failure’s message, and a stop as cancelled', async () => {
    const s = screen()
    s.entry.start = () => void (s.running.value = true)
    const driver = createRunListDriver(s.deps)
    await driver.start(row)
    const ending = driver.waitForEnd(row, async () => true)
    s.error.value = 'The DUT came back 12 dB short.'
    s.tone.value = 'error'
    s.running.value = false
    expect(await ending).toMatchObject({ status: 'failed', message: 'The DUT came back 12 dB short.' })

    await driver.start(row)
    const stopped = driver.waitForEnd(row, async () => false)
    s.waitingFor.value = 'Swap the load'
    await Promise.resolve()
    s.tone.value = 'cancelled'
    s.running.value = false
    expect((await stopped).status).toBe('cancelled')
  })

  it('takes the ids a run saved itself, and not ids left over from a run before it', async () => {
    const s = screen()
    s.saved.value = [3]
    s.entry.start = () => void (s.running.value = true)
    const driver = createRunListDriver(s.deps)
    await driver.start(row)
    const ending = driver.waitForEnd(row, async () => true)
    s.saved.value = [3, 4]
    s.tone.value = 'ok'
    s.running.value = false
    expect((await ending).savedIds).toEqual([3, 4])

    await driver.start(row)
    const again = driver.waitForEnd(row, async () => true)
    s.running.value = false
    expect((await again).savedIds).toBeUndefined()
  })
})
