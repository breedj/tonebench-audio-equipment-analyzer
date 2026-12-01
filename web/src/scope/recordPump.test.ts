import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { OscilloscopeStatus, ScopePollResponse, ScopeRecordResponse } from '../api/client'
import {
  ERROR_BACKOFF_MS,
  MAX_CONSECUTIVE_ERRORS,
  MIN_RECORD_INTERVAL_MS,
  POLL_WAIT_MS,
  ROLL_INTERVAL_MS,
  createRecordPump,
  type PumpAnswer,
  type PumpRequest,
} from './recordPump'

/**
 * The loop that keeps a running scope's screen current, driven here by a scripted analyzer and a
 * clock that only moves when the loop sleeps — so each of these is the rule and not a timing.
 */

type Params = { window: string }

const status = (over: Partial<OscilloscopeStatus> = {}): OscilloscopeStatus =>
  ({ phase: 'WaitingForTrigger', recordsTaken: 0, hasRecord: false, rolled: false, ...over }) as OscilloscopeStatus

const picture = (name: string) => ({ name }) as unknown as ScopeRecordResponse

const answer = (over: Partial<ScopePollResponse> = {}): ScopePollResponse => ({
  stamp: 1,
  recordStamp: null,
  changed: true,
  status: status(),
  record: null,
  overview: null,
  ...over,
})

/** A record answer: stamp n, record n, counter n. */
const recordAnswer = (n: number, over: Partial<ScopePollResponse> = {}): ScopePollResponse =>
  answer({
    stamp: n,
    recordStamp: n,
    status: status({ recordsTaken: n, hasRecord: true }),
    record: picture(`record ${n}`),
    ...over,
  })

const stopped = (n: number) => answer({ stamp: n, status: status({ phase: 'Cancelled', recordsTaken: n, hasRecord: true }) })

interface Call {
  params: Params
  request: PumpRequest
  signal: AbortSignal
}

/**
 * A pump over a script: each entry is the analyzer's next answer, or a function that is handed the
 * call and may do anything a real request can — reject, wait to be aborted, change the parameters.
 */
function harness(
  script: (ScopePollResponse | undefined | ((call: Call) => Promise<ScopePollResponse | undefined> | ScopePollResponse | undefined))[],
) {
  const calls: Call[] = []
  const applied: PumpAnswer[] = []
  const sleeps: number[] = []
  let clock = 0
  let live = 0
  let peak = 0

  const state = { generation: 0, window: 'whole', zoomed: false, hasOverview: false }

  const pump = createRecordPump<Params>({
    poll: async (params, request, signal) => {
      const call = { params, request, signal }
      calls.push(call)
      live++
      peak = Math.max(peak, live)
      try {
        // A script that runs dry is a test that did not end its run; fail rather than spin.
        if (script.length === 0) throw new Error('script ran out')
        const next = script.shift()
        return typeof next === 'function' ? await next(call) : next
      } finally {
        live--
      }
    },
    params: () => ({
      value: { window: state.window },
      generation: state.generation,
      zoomed: state.zoomed,
      hasOverview: state.hasOverview,
    }),
    apply: (a) => {
      applied.push(a)
      if (a.overview) state.hasOverview = true
    },
    isRunning: (s) => s.phase === 'WaitingForTrigger' || s.phase === 'Measuring',
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms)
      clock += ms
    },
  })

  return { pump, calls, applied, sleeps, state, peak: () => peak, tick: (ms: number) => (clock += ms) }
}

/** A request that stays out until the pump lets go of it, as a parked long-poll does. */
const parkUntilAborted = (call: Call) =>
  new Promise<ScopePollResponse | undefined>((_, reject) => {
    call.signal.addEventListener('abort', () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      reject(error)
    })
  })

describe('what it asks', () => {
  it('asks for everything at once the first time, and waits after that', async () => {
    const h = harness([recordAnswer(1), recordAnswer(2), stopped(3)])
    await h.pump.run()

    // Nothing held yet, so nothing to be newer than: no stamp, no claim to hold a record.
    expect(h.calls[0].request).toMatchObject({ after: null, afterTaken: null, have: null })

    // And from then on it says what it holds and how long it will wait.
    expect(h.calls[1].request).toMatchObject({ after: 1, afterTaken: 1, have: 1, waitMs: POLL_WAIT_MS })
    expect(h.calls[2].request).toMatchObject({ after: 2, afterTaken: 2, have: 2 })
  })

  /**
   * The fault this loop exists to end. The timer it replaced did not know a fetch was in flight,
   * so one slower than the interval was overtaken by the next and thrown away — and with every
   * fetch that slow, nothing was ever drawn.
   */
  it('has one request out at a time, however slow the answers are', async () => {
    const slow = (n: number) => async () => {
      // Far longer than any interval the old loop had. Nothing else may be sent meanwhile.
      await new Promise((resolve) => setTimeout(resolve, 5))
      return recordAnswer(n)
    }
    const h = harness([slow(1), slow(2), slow(3), stopped(4)])
    await h.pump.run()

    expect(h.peak()).toBe(1)
    // And every one of them reached the screen.
    expect(h.applied.filter((a) => a.record).map((a) => (a.record as unknown as { name: string }).name)).toEqual([
      'record 1',
      'record 2',
      'record 3',
    ])
  })

  it('keeps waiting through the idle answers, on the stamp it already has', async () => {
    const idle = answer({ stamp: 1, recordStamp: 1, changed: false, status: status({ recordsTaken: 1, hasRecord: true }) })
    const h = harness([recordAnswer(1), idle, idle, recordAnswer(2), stopped(3)])
    await h.pump.run()

    expect(h.calls.map((c) => c.request.after)).toEqual([null, 1, 1, 1, 2])
    // The status still reaches the screen each time -- that is how the badge follows Armed to Ready.
    expect(h.applied).toHaveLength(5)
    expect(h.applied.filter((a) => a.record)).toHaveLength(2)
  })

  /**
   * A scope with nothing captured yet. The first request is answered at once and carries no
   * record; if that did not count as "answered for these parameters" the next would be sent the
   * same way, and the one after, as fast as the analyzer could reply.
   */
  it('does not spin on a scope that has captured nothing', async () => {
    const empty = answer({ stamp: 5, recordStamp: 5, status: status() })
    const h = harness([empty, recordAnswer(6), stopped(7)])
    await h.pump.run()

    expect(h.calls[0].request.after).toBeNull()
    expect(h.calls[1].request.after).toBe(5)
  })
})

describe('what it does with the answer', () => {
  it('counts a capture once, and a re-cut of the same capture not at all', async () => {
    const h = harness([
      recordAnswer(1),
      // The same record again -- as after a window change -- and then a new one.
      (call) => {
        void call
        return recordAnswer(1, { stamp: 2 })
      },
      recordAnswer(3),
      stopped(4),
    ])
    await h.pump.run()

    expect(h.applied.filter((a) => a.record).map((a) => a.isNewRecord)).toEqual([true, false, true])
  })

  it('in Roll, where a window has no stamp, tells them apart by the counter', async () => {
    const roll = (taken: number) =>
      answer({ stamp: 1, recordStamp: null, status: status({ phase: 'Measuring', rolled: true, recordsTaken: taken, hasRecord: true }), record: picture(`window ${taken}`) })
    const h = harness([roll(4), roll(4), roll(5), stopped(6)])
    await h.pump.run()

    expect(h.applied.filter((a) => a.record).map((a) => a.isNewRecord)).toEqual([true, false, true])
    // Never claims to hold a Roll window, so the analyzer always sends the next.
    expect(h.calls[1].request.have).toBeNull()
    expect(h.calls[1].request.afterTaken).toBe(4)
  })

  /**
   * A window dragged while the request was out. Its record is a picture of where the chart no
   * longer is; drawing it is the "settles on a window already dragged past" fault.
   */
  it('does not draw a record built for parameters that have since changed', async () => {
    const h = harness([
      recordAnswer(1),
      (call) => {
        // The chart is zoomed while this one is in flight.
        void call
        h.state.window = 'zoomed'
        h.state.generation++
        return recordAnswer(2)
      },
      recordAnswer(2, { stamp: 3 }),
      stopped(4),
    ])
    await h.pump.run()

    // The status of the stale answer is used; its record is not.
    expect(h.applied[1].record).toBeNull()
    expect(h.applied[1].response.status.recordsTaken).toBe(2)

    // And the next request is for the new window, at once, with no claim to hold anything.
    expect(h.calls[2].params.window).toBe('zoomed')
    expect(h.calls[2].request).toMatchObject({ after: null, have: null })
    expect(h.applied[2].record).not.toBeNull()
  })
})

describe('a control moving while it waits', () => {
  it('lets go of the parked request and asks for the new parameters now', async () => {
    const h = harness([recordAnswer(1), parkUntilAborted, recordAnswer(1, { stamp: 2 }), stopped(3)])
    const done = h.pump.run()

    // Let the first answer land and the second request park.
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(h.calls).toHaveLength(2)
    expect(h.calls[1].request.after).toBe(1)

    h.state.window = 'zoomed'
    h.state.generation++
    h.pump.kick()
    await done

    expect(h.calls[1].signal.aborted).toBe(true)
    expect(h.calls[2].params.window).toBe('zoomed')
    expect(h.calls[2].request.after).toBeNull()
  })

  it('leaves alone a request that is about to be answered anyway', async () => {
    let kicked = false
    const h = harness([
      (call) => {
        // The first request carries no stamp, so it is not waiting on anything.
        h.pump.kick()
        kicked = true
        return call.signal.aborted ? undefined : recordAnswer(1)
      },
      stopped(2),
    ])
    await h.pump.run()

    expect(kicked).toBe(true)
    expect(h.calls[0].signal.aborted).toBe(false)
    expect(h.applied[0].record).not.toBeNull()
  })

  it('stops for good when told to, even mid-wait', async () => {
    const h = harness([recordAnswer(1), parkUntilAborted])
    const done = h.pump.run()
    await new Promise((resolve) => setTimeout(resolve, 5))

    h.pump.stop()
    await done

    expect(h.pump.active).toBe(false)
    expect(h.calls).toHaveLength(2)
  })
})

describe('the zoom strip', () => {
  it('asks for the whole record with each new capture while zoomed, and not otherwise', async () => {
    const h = harness([recordAnswer(1), recordAnswer(2, { overview: picture('whole 2') }), stopped(3)])
    await h.pump.run()
    // Unzoomed: the record is the whole of it already.
    expect(h.calls.every((c) => c.request.overview === false)).toBe(true)

    const z = harness([recordAnswer(1, { overview: picture('whole 1') }), recordAnswer(2, { overview: picture('whole 2') }), stopped(3)])
    z.state.zoomed = true
    await z.pump.run()

    // The first request has nothing to draw the strip from; after that it rides on each wait.
    expect(z.calls.map((c) => c.request.overview)).toEqual([true, true, true])
    expect(z.applied.filter((a) => a.overview)).toHaveLength(2)
  })

  /**
   * "Re-fetched only when a new record is committed, never when the window moves" — which is what
   * keeps a zoom drag at one slice per gesture. A request made because the window moved waits for
   * nothing, and asks for the overview only where there is none at all.
   */
  it('does not ask again just because the window moved', async () => {
    const h = harness([
      recordAnswer(1, { overview: picture('whole 1') }),
      (call) => {
        void call
        h.state.generation++
        return recordAnswer(1, { stamp: 2 })
      },
      recordAnswer(1, { stamp: 3 }),
      stopped(4),
    ])
    h.state.zoomed = true
    await h.pump.run()

    // Request 3 is the one the moved window caused: answered at once, and no overview asked for.
    expect(h.calls[2].request).toMatchObject({ after: null, overview: false })
  })
})

describe('how fast', () => {
  it('holds the records to about thirty a second and no slower than they come', async () => {
    const h = harness([recordAnswer(1), recordAnswer(2), recordAnswer(3), stopped(4)])
    await h.pump.run()

    // Every answer came back at once on this clock, so each record waits out the whole floor.
    expect(h.sleeps).toEqual([MIN_RECORD_INTERVAL_MS, MIN_RECORD_INTERVAL_MS, MIN_RECORD_INTERVAL_MS])
  })

  it('does not wait at all after an answer that already took longer than the floor', async () => {
    const h = harness([
      () => {
        h.tick(MIN_RECORD_INTERVAL_MS + 10)
        return recordAnswer(1)
      },
      () => {
        h.tick(20)
        return recordAnswer(2)
      },
      stopped(3),
    ])
    await h.pump.run()

    expect(h.sleeps).toEqual([MIN_RECORD_INTERVAL_MS - 20])
  })

  it('never paces the idle answers, which the analyzer already held back', async () => {
    const idle = answer({ stamp: 1, recordStamp: 1, changed: false, status: status({ recordsTaken: 1, hasRecord: true }) })
    const h = harness([recordAnswer(1), idle, idle, stopped(2)])
    await h.pump.run()

    expect(h.sleeps).toEqual([MIN_RECORD_INTERVAL_MS])
  })

  /** A Roll window is megabytes of copy per answer, so Roll keeps the rate it always had. */
  it('keeps Roll at the rate it had', async () => {
    const roll = (taken: number) =>
      answer({ stamp: 1, recordStamp: null, status: status({ phase: 'Measuring', rolled: true, recordsTaken: taken, hasRecord: true }), record: picture(`window ${taken}`) })
    const h = harness([roll(1), roll(2), stopped(3)])
    await h.pump.run()

    expect(h.sleeps).toEqual([ROLL_INTERVAL_MS, ROLL_INTERVAL_MS])
    expect(ROLL_INTERVAL_MS).toBeGreaterThan(MIN_RECORD_INTERVAL_MS)
  })
})

describe('when the analyzer does not answer', () => {
  const failure = () => Promise.reject(new Error('connection refused'))

  it('stands off and tries again, and carries on when it comes back', async () => {
    const h = harness([recordAnswer(1), failure, failure, recordAnswer(2), stopped(3)])
    await h.pump.run()

    expect(h.sleeps.filter((ms) => ms === ERROR_BACKOFF_MS)).toHaveLength(2)
    expect(h.applied.filter((a) => a.record)).toHaveLength(2)
  })

  it('gives up after a run of failures rather than hammering a server that has gone', async () => {
    const h = harness(Array.from({ length: MAX_CONSECUTIVE_ERRORS + 5 }, () => failure))
    await h.pump.run()

    expect(h.calls).toHaveLength(MAX_CONSECUTIVE_ERRORS)
    expect(h.pump.active).toBe(false)
  })

  it('treats the empty answer to an abandoned request as nothing at all', async () => {
    const h = harness([recordAnswer(1), undefined, recordAnswer(2), stopped(3)])
    await h.pump.run()

    expect(h.applied).toHaveLength(3)
  })
})

/**
 * The composable that runs the pump is module-level Vue state over the real API, so what it must
 * not do is read as text, the way this project audits every `.vue` and composable it cannot mount.
 */
describe('the composable that runs it', () => {
  const source = readFileSync(resolve(import.meta.dirname, '..', 'composables', 'useOscilloscope.ts'), 'utf8')

  it('has no timer of its own any more', () => {
    // The interval is what did not know a fetch was in flight.
    expect(source).not.toContain('setInterval(')
    expect(source).not.toContain('POLL_INTERVAL_MS')
    expect(source).toContain('createRecordPump<ScopeFetchParams>(')
  })

  it('never fetches beside the loop: every control goes through refetch', () => {
    // A second request beside the loop is the race the loop exists to end. The one-shot fetch is
    // for a stopped scope, and is reached from exactly three places: refetch itself when nothing
    // is running, Stop, and an owner switch.
    const forced = source.split('await fetchRecord(true)').length - 1
    expect(forced).toBe(3)

    for (const setter of ['setGate', 'setResidual', 'setMaths', 'setXy', 'setEye', 'setMargin', 'setWindow']) {
      const body = source.slice(source.indexOf(`async function ${setter}(`))
      const end = body.indexOf('\n  }\n')
      expect(body.slice(0, end), setter).toContain('await refetch()')
    }
  })

  it('puts the status on screen before the record that came with it', () => {
    // Three things act when the record changes and read the status counter to decide whether it
    // is a new one; a record assigned first would be judged against the previous capture's count.
    const apply = source.slice(source.indexOf('function applyAnswer('), source.indexOf('function startPolling()'))
    expect(apply.indexOf('status.value = next')).toBeGreaterThan(-1)
    expect(apply.indexOf('status.value = next')).toBeLessThan(apply.indexOf('record.value = answer.record'))
  })

  it('stops the loop before it asks a stopped scope for its record', () => {
    const cancel = source.slice(source.indexOf('async function cancel()'))
    expect(cancel.indexOf('stopPolling()')).toBeLessThan(cancel.indexOf('api.cancelOscilloscope()'))
  })
})
