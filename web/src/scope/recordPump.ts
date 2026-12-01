/**
 * The loop that keeps a running oscilloscope's screen current: ask, draw, ask again.
 *
 * <p><b>What it replaced, and why.</b> The screen used to ask for the run's status on a 120 ms
 * timer and, when the record counter had moved, make a second request for the picture. Three
 * things were wrong with that, and only the first was visible:</p>
 * <ul>
 *   <li><b>Eight updates a second, whatever the analyzer did.</b> The engine commits about 47
 *       records a second on a QA403 at 192 kS/s and a fetch takes under 4 ms; the timer was the
 *       whole of the limit.</li>
 *   <li><b>A slow fetch never landed.</b> The timer did not know a fetch was in flight, so one
 *       that took longer than 120 ms — the eye view on a long record takes 70–90 — was overtaken
 *       by the next and its answer thrown away. With every fetch that slow the trace stopped
 *       updating altogether while the run went on.</li>
 *   <li><b>The status and the record were two requests</b>, so a record could be fetched under
 *       one counter and then counted, and folded into the persistence haze, a second time under
 *       the next.</li>
 * </ul>
 *
 * <p><b>One request at a time, and the next is sent when this one has been dealt with.</b> That
 * single sentence removes all three: there is nothing to overlap, the pace is the screen's own,
 * and the status that comes back is the one read beside the record. The request says what this
 * client already holds and how long it will wait, and the analyzer answers the moment there is
 * something newer — see <code>OscilloscopeRunner.WaitForChangeAsync</code>.</p>
 *
 * <p><b>Here rather than in the composable</b> for this project's usual reason: the composable is
 * module-level Vue state, and nothing about <em>when to ask and what to do with the answer</em>
 * needs Vue at all. With the request, the clock and the sleep handed in, every rule below is a
 * test that runs in a millisecond and does not need a server.</p>
 */

import type { OscilloscopeStatus, ScopePollResponse } from '../api/client'

/**
 * The least time between two answers that carry a record: about thirty a second.
 *
 * <p>A cap and not a target. Past it nothing more is seen — a display repaints sixty times a
 * second and an eye resolves fewer — while everything a record costs is still paid in full: the
 * fetch, the statistics, the trend, the mask tally, a fold into the haze. The engine's own ceiling
 * on a QA403 at 192 kS/s is 47, so without a cap this would be driving the main thread for
 * seventeen records a second that nobody can tell from the thirty beside them.</p>
 */
export const MIN_RECORD_INTERVAL_MS = 33

/**
 * And in Roll, where a record is the newest window and every answer builds one: what it always was.
 *
 * <p>Deliberately not raised with the rest. A Roll window is a copy of the whole record per
 * channel, twice over once the display path has been applied — about 6 MB an answer at one second
 * and 192 kS/s — and this project's one documented cause of dropped sound-card chunks is a garbage
 * collection. Eight windows a second is a smoothly scrolling trace; thirty would be four times the
 * garbage for a picture that scrolls no better.</p>
 */
export const ROLL_INTERVAL_MS = 120

/**
 * How long one request waits for news before the analyzer answers "nothing changed".
 *
 * <p>Short on purpose. An idle answer still carries the status, and two of the facts on it change
 * without a record being published — the pre-trigger filling, which is Armed becoming Ready, and
 * the age of the last trigger. This is how soon the badge follows those, and it is what the old
 * status poll's interval was.</p>
 */
export const POLL_WAIT_MS = 120

/** How long to stand off after a request that failed outright, so a server that is gone is not hammered. */
export const ERROR_BACKOFF_MS = 250

/** And how many in a row before the loop gives the run up as unreachable. */
export const MAX_CONSECUTIVE_ERRORS = 8

/** What a request tells the analyzer about what this client holds. */
export interface PumpRequest {
  /** The stamp last seen, or null to be answered at once. */
  after: number | null
  /** The record counter seen beside it — the only thing that moves in Roll. */
  afterTaken: number | null
  /** Which record is on screen, so it is not sent again when only the status moved. */
  have: number | null
  /** Whether to send the whole record beside the window, for the zoom strip. */
  overview: boolean
  waitMs: number
}

/** What the fetch is for, as the caller holds it at the moment a request is built. */
export interface PumpParams<P> {
  value: P
  /** Bumped whenever anything in <code>value</code> changes. */
  generation: number
  /** A window narrower than the record is on screen. */
  zoomed: boolean
  /** The caller already holds an overview to draw the zoom strip from. */
  hasOverview: boolean
}

/** What <code>apply</code> is told about an answer. */
export interface PumpAnswer {
  response: ScopePollResponse
  /**
   * The record in the answer, or null where there is none to use: nothing new, or one built for
   * a window, a gate or a view the caller has since moved away from.
   */
  record: ScopePollResponse['record']
  overview: ScopePollResponse['overview']
  /** A capture this client has not drawn before — as against the same one cut differently. */
  isNewRecord: boolean
}

export interface PumpDeps<P> {
  /** One request. Rejects when <code>signal</code> aborts; resolves undefined for an empty answer. */
  poll(params: P, request: PumpRequest, signal: AbortSignal): Promise<ScopePollResponse | undefined | null>
  params(): PumpParams<P>
  apply(answer: PumpAnswer): void
  isRunning(status: OscilloscopeStatus): boolean
  now(): number
  sleep(ms: number): Promise<void>
}

export interface RecordPump {
  /** Runs until the run ends, <code>stop</code> is called, or the analyzer stops answering. */
  run(): Promise<void>
  /**
   * The fetch parameters have changed: let go of a request that is parked waiting for a new record,
   * so the next one — for the new window, gate or view — goes out now rather than at its timeout.
   */
  kick(): void
  stop(): void
  readonly active: boolean
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export function createRecordPump<P>(deps: PumpDeps<P>): RecordPump {
  let stopped = false
  let active = false

  /** The analyzer's own count of changes, as last seen. */
  let stamp: number | null = null
  let taken: number | null = null

  /** Which record this client holds, and the parameters it was built for. */
  let heldRecord: number | null = null
  let heldTaken: number | null = null
  let heldGeneration: number | null = null

  let controller: AbortController | null = null
  /** Whether the request in flight was sent to wait, as against to be answered at once. */
  let parked = false

  async function run(): Promise<void> {
    if (active) return
    active = true
    let errors = 0

    try {
      while (!stopped) {
        const started = deps.now()
        const params = deps.params()

        // What this client holds was built for these parameters, so there is something to wait
        // for news *of*. Otherwise the picture on screen is of another window or another gate,
        // and the honest request is "this, now" -- no stamp, so it is answered at once, and no
        // claim to hold a record, so one is sent.
        const fresh = heldGeneration === params.generation

        const request: PumpRequest = {
          after: fresh ? stamp : null,
          afterTaken: fresh ? taken : null,
          have: fresh ? heldRecord : null,
          // The whole record rides with a *new* record only: it is redrawn when a capture is
          // committed and never when the window moves, which is what keeps a zoom drag at one
          // slice per gesture. A request made because the window moved asks for it only where
          // there is none to draw the strip from at all.
          overview: params.zoomed && (fresh || !params.hasOverview),
          waitMs: POLL_WAIT_MS,
        }

        controller = new AbortController()
        parked = request.after !== null

        let response: ScopePollResponse | undefined | null
        try {
          response = await deps.poll(params.value, request, controller.signal)
          errors = 0
        } catch (error) {
          if (stopped) break
          // Let go on purpose, by kick(): go round again with the new parameters.
          if (isAbort(error)) continue
          if (++errors >= MAX_CONSECUTIVE_ERRORS) break
          await deps.sleep(ERROR_BACKOFF_MS)
          continue
        } finally {
          controller = null
          parked = false
        }

        if (stopped) break
        // An empty answer is the analyzer acknowledging a request this client had already let go.
        if (!response) continue

        stamp = response.stamp
        taken = response.status.recordsTaken

        // Whether the parameters are still the ones this answer was built for. A window dragged
        // while the request was out makes its record a picture of somewhere the chart no longer
        // is, and drawing it would be the "settles on a window already dragged past" fault the
        // one-shot fetch carries a token against.
        const current = deps.params().generation === params.generation
        const record = current ? response.record : null

        let isNewRecord = false
        if (record) {
          // In Roll there is no stamp -- every window is a new one -- so the counter is the key.
          isNewRecord =
            response.recordStamp === null ? taken !== heldTaken : response.recordStamp !== heldRecord
          heldRecord = response.recordStamp
          heldTaken = taken
        }

        // Even with no record in the answer: the analyzer has answered *for these parameters*, so
        // the next request may wait. Without this a scope with nothing captured yet is asked
        // "this, now" in a tight loop, each answer arriving at once and carrying nothing.
        if (current) heldGeneration = params.generation

        deps.apply({ response, record, overview: record ? response.overview : null, isNewRecord })

        if (!deps.isRunning(response.status)) break

        // Paced by the records, never by the idle answers: those were already held back by the
        // analyzer for as long as there was nothing to say.
        if (record) {
          const floor = response.status.rolled ? ROLL_INTERVAL_MS : MIN_RECORD_INTERVAL_MS
          const spent = deps.now() - started
          if (spent < floor) await deps.sleep(floor - spent)
        }
      }
    } finally {
      active = false
    }
  }

  return {
    run,
    kick() {
      // Only a request that is waiting. One sent to be answered at once is about to come back
      // anyway, and its answer is discarded by the generation check if it is for the old window.
      if (parked) controller?.abort()
    },
    stop() {
      stopped = true
      controller?.abort()
    },
    get active() {
      return active
    },
  }
}
