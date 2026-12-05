/**
 * How long a running sweep has left, from how long its points have actually taken.
 *
 * Measured rather than predicted on purpose. The panel's estimate is a prediction made before the
 * run, from record lengths and a guess at the DUT; once points are coming in the run itself is the
 * better clock -- it already includes the device's real latency, the DUT's settling, retakes and the
 * PC's own speed. So the rate is points done over time spent doing them, and what is left is that
 * rate times the points still to go. Nothing is shown until two points have been timed: one point
 * says nothing about a rate, and the first one also carries the level probe and the range search.
 *
 * Points are not all alike, though. Under adaptive resolution a 20 Hz point's record is several
 * hundred times a 20 kHz one's, so a rate taken over the slow bottom of a sweep read a 48 s stepped
 * run at "about 60 s left" with twenty seconds to go. `setWeights` gives each point its predicted
 * cost -- the panel estimate's own arithmetic -- and the rate is then measured in predicted seconds
 * rather than in points: the measurement still sets the pace, the prediction only says how the
 * points differ from one another.
 */
import { ref, shallowRef, watch, type Ref } from 'vue'

interface Mark {
  atMs: number
  /** Points done when the mark was taken. */
  done: number
  /** The predicted work those points stand for -- `done` itself when the points are unweighted. */
  work: number
}

/** Points that have to be timed before a rate is believed. */
export const MIN_TIMED_POINTS = 2

export function createRemainingTracker(clock: () => number = () => Date.now()) {
  const first = shallowRef<Mark | null>(null)
  const last = shallowRef<Mark | null>(null)
  const passBeganAtMs = ref(clock())
  const lastPassSeconds = ref<number | null>(null)
  /** Cumulative predicted work after each point: `cumulative[k]` is points 0..k-1. Null = all alike. */
  let cumulative: number[] | null = null

  /** The predicted work of the first `done` points; past the weights, each further point counts as their mean. */
  function workAt(done: number): number {
    if (cumulative === null) return done
    const n = cumulative.length - 1
    if (done <= n) return cumulative[Math.max(0, done)]
    return cumulative[n] + (done - n) * (n > 0 ? cumulative[n] / n : 1)
  }

  /** A run is starting: nothing timed yet, no pass before it, and the points all alike until told otherwise. */
  function reset() {
    first.value = null
    last.value = null
    passBeganAtMs.value = clock()
    lastPassSeconds.value = null
    cumulative = null
  }

  /**
   * Each point's predicted cost, in any unit -- only the ratios between them are used. Null, or a
   * list with anything not positive and finite in it, leaves the points all alike.
   */
  function setWeights(weights: readonly number[] | null) {
    if (weights === null || weights.length === 0 || !weights.every((w) => w > 0 && Number.isFinite(w))) {
      cumulative = null
      return
    }
    cumulative = [0]
    for (const w of weights) cumulative.push(cumulative[cumulative.length - 1] + w)
  }

  /** The run reports `done` points finished. A count that went backwards is a new pass. */
  function point(done: number) {
    const at = clock()
    if (first.value === null || done < (last.value?.done ?? 0)) {
      first.value = { atMs: at, done, work: workAt(done) }
      last.value = first.value
    } else if (done > (last.value?.done ?? 0)) {
      last.value = { atMs: at, done, work: workAt(done) }
    }
  }

  /** A list started its next pass: the one just ended is how long a pass takes. */
  function nextPass() {
    const at = clock()
    lastPassSeconds.value = (at - passBeganAtMs.value) / 1000
    passBeganAtMs.value = at
    first.value = null
    last.value = null
  }

  /**
   * Seconds left, or null until a rate is known. `passesLeft` are whole passes of a list still to
   * come after this one, each taken to last as long as the last pass did -- or, before any pass has
   * ended, as long as this one is on course to.
   */
  function estimate(nowMs: number, total: number, passesLeft = 0): number | null {
    const a = first.value
    const b = last.value
    if (a === null || b === null || b.done - a.done < MIN_TIMED_POINTS || !(total > 0)) return null
    const perWorkMs = (b.atMs - a.atMs) / (b.work - a.work)
    const thisPassMs = Math.max(0, perWorkMs * (workAt(total) - b.work) - (nowMs - b.atMs))
    const passMs = lastPassSeconds.value !== null
      ? lastPassSeconds.value * 1000
      : nowMs - passBeganAtMs.value + thisPassMs
    return (thisPassMs + Math.max(0, passesLeft) * passMs) / 1000
  }

  return { reset, setWeights, point, nextPass, estimate }
}

export type RemainingTracker = ReturnType<typeof createRemainingTracker>

/**
 * A clock that moves once a second while `running` is true and stands still otherwise, so a
 * remaining-time figure counts down between points rather than only when one lands.
 */
export function tickingNow(running: Ref<boolean>): Ref<number> {
  const now = ref(Date.now())
  let timer: ReturnType<typeof setInterval> | null = null
  watch(
    running,
    (on) => {
      if (on && timer === null) {
        now.value = Date.now()
        timer = setInterval(() => (now.value = Date.now()), 1000)
      } else if (!on && timer !== null) {
        clearInterval(timer)
        timer = null
      }
    },
    { immediate: true },
  )
  return now
}

/**
 * "about 2 min left" -- rounded hard, being an estimate: to the minute past two minutes, to ten
 * seconds below that, and no figure at all for the last few seconds, which a count would only
 * contradict.
 */
export function formatRemaining(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return ''
  if (seconds < 10) return 'a few seconds left'
  if (seconds < 120) return `about ${Math.max(10, Math.round(seconds / 10) * 10)} s left`
  return `about ${Math.round(seconds / 60)} min left`
}
