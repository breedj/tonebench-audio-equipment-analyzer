import { describe, expect, it } from 'vitest'
import { POLL_WAIT_MS } from './recordPump'
import { TRIGGERED_HOLD_MS, scopeTriggerBadge, type ScopeTriggerInput } from './triggerState'

const RUNNING: ScopeTriggerInput = { mode: 'Normal', running: true, engineState: 'Waiting' }

const stateOf = (input: Partial<ScopeTriggerInput>) =>
  scopeTriggerBadge({ ...RUNNING, ...input }).state

describe('the six states', () => {
  it('is Armed while the pre-trigger is still filling', () => {
    expect(stateOf({ engineState: 'Waiting', preTriggerReady: false })).toBe('Armed')
  })

  it('is Ready once it is filled', () => {
    expect(stateOf({ engineState: 'Waiting', preTriggerReady: true })).toBe('Ready')
  })

  it("is Trig'd while the post-trigger samples arrive", () => {
    expect(stateOf({ engineState: 'Filling' })).toBe("Trig'd")
  })

  it('is Scan in Roll, where there is no trigger at all', () => {
    expect(stateOf({ engineState: 'Rolling', mode: 'Roll' })).toBe('Scan')
  })

  /** A Single with its record is finished, which is what a bench scope says after one. */
  it('is Stop on a held record and on an idle engine', () => {
    expect(stateOf({ engineState: 'Held', mode: 'Single' })).toBe('Stop')
    expect(stateOf({ engineState: 'Idle' })).toBe('Stop')
  })

  it('is Stop once the run has stopped, whatever the engine still says', () => {
    expect(stateOf({ engineState: 'Filling', running: false })).toBe('Stop')
    expect(stateOf({ engineState: 'Rolling', mode: 'Roll', running: false })).toBe('Stop')
  })

  it('reads a state this build does not know as stopped', () => {
    expect(stateOf({ engineState: 'Something' })).toBe('Stop')
    expect(stateOf({ engineState: null })).toBe('Stop')
  })
})

/**
 * Trig'd used to be read off the engine's state alone — Filling, the stretch between a trigger and
 * the end of its record — which worked while the status was sampled on a timer. The status now
 * arrives with each record, when the engine has already re-armed, so on a scope triggering forty
 * times a second every status would say Waiting and the badge would read Ready without a break.
 */
describe('a trigger that has just fired', () => {
  const waiting = { engineState: 'Waiting', preTriggerReady: true, mode: 'Normal' as const, running: true }

  it("still reads Trig'd for a moment after the engine has re-armed", () => {
    expect(scopeTriggerBadge({ ...waiting, msSinceTrigger: 0 }).state).toBe("Trig'd")
    expect(scopeTriggerBadge({ ...waiting, msSinceTrigger: TRIGGERED_HOLD_MS - 1 }).state).toBe("Trig'd")
  })

  it('and goes back to Ready once it has been quiet for the hold', () => {
    expect(scopeTriggerBadge({ ...waiting, msSinceTrigger: TRIGGERED_HOLD_MS }).state).toBe('Ready')
    expect(scopeTriggerBadge({ ...waiting, msSinceTrigger: 5000 }).state).toBe('Ready')
  })

  it('is Ready or Armed as before with no trigger yet in this run', () => {
    expect(scopeTriggerBadge({ ...waiting, msSinceTrigger: null }).state).toBe('Ready')
    expect(scopeTriggerBadge({ ...waiting }).state).toBe('Ready')
    expect(scopeTriggerBadge({ ...waiting, preTriggerReady: false, msSinceTrigger: null }).state).toBe('Armed')
  })

  /** The hold spans two of the idle answers a waiting scope gets, so a steady signal reads steady. */
  it('outlasts the gap between two idle answers', () => {
    expect(TRIGGERED_HOLD_MS).toBeGreaterThan(2 * POLL_WAIT_MS)
  })

  it('does not override Auto drawing on its timeout, which is the newer fact', () => {
    expect(scopeTriggerBadge({ ...waiting, mode: 'Auto', forced: true, msSinceTrigger: 10 }).state).toBe('Auto')
  })

  it('does not outlive the run', () => {
    expect(scopeTriggerBadge({ ...waiting, running: false, msSinceTrigger: 10 }).state).toBe('Stop')
  })
})

describe('Auto', () => {
  /**
   * The decision the mapping turns on: Auto is what the badge says while the analyzer is drawing
   * on its timeout, not while it merely *could*. An Auto run with a good trigger goes round Ready
   * and Trig'd like any other, and saying Auto there would hide the one thing this is read for.
   */
  it('is shown only while an Auto run is actually forcing', () => {
    expect(stateOf({ mode: 'Auto', forced: true, preTriggerReady: true })).toBe('Auto')
    expect(stateOf({ mode: 'Auto', forced: false, preTriggerReady: true })).toBe('Ready')
    expect(stateOf({ mode: 'Auto', forced: false, preTriggerReady: false })).toBe('Armed')
  })

  it('is never shown in a mode that does not force', () => {
    expect(stateOf({ mode: 'Normal', forced: true, preTriggerReady: true })).toBe('Ready')
    expect(stateOf({ mode: 'Single', forced: true, preTriggerReady: true })).toBe('Ready')
  })

  /** A forced record is still on screen after the run stops; the badge is about now, not then. */
  it('is not shown once the run has stopped', () => {
    expect(stateOf({ mode: 'Auto', forced: true, running: false })).toBe('Stop')
  })
})

describe('the badge', () => {
  it('is quiet when stopped, busy while it waits, and green once triggered', () => {
    expect(scopeTriggerBadge({ ...RUNNING, running: false }).tone).toBe('idle')
    expect(scopeTriggerBadge({ ...RUNNING, preTriggerReady: true }).tone).toBe('busy')
    expect(scopeTriggerBadge({ ...RUNNING, engineState: 'Filling' }).tone).toBe('ok')
  })

  /** The one tone worth pinning: a scope drawing on its timeout is the "it needs you" case. */
  it('shows Auto in the amber every other screen uses for that', () => {
    expect(scopeTriggerBadge({ ...RUNNING, mode: 'Auto', forced: true }).tone).toBe('waiting')
  })

  it('says what each state means, in its own words', () => {
    const seen = new Set<string>()
    for (const engineState of ['Waiting', 'Filling', 'Rolling', 'Idle']) {
      const badge = scopeTriggerBadge({ ...RUNNING, engineState, mode: 'Roll' })
      expect(badge.detail.length).toBeGreaterThan(20)
      seen.add(badge.detail)
    }
    expect(seen.size).toBe(4)
  })
})
