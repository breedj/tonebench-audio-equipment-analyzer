/**
 * How long a running sweep has left, from how long its points have actually taken.
 *
 * Measured rather than predicted on purpose. The panel's estimate is a prediction made before the
 * run, from record lengths and a guess at the DUT; once points are coming in the run itself is the
 * better clock -- it already includes the device's real latency, the DUT's settling, retakes and the
 * PC's own speed. So the rate is points done over time spent doing them, and what is left is that
 * rate times the points still to go. Nothing is shown until two points have been timed: one point
 * says nothing about a rate, and the first one also carries the level probe and the range search.
 */
import { ref, shallowRef, watch, type Ref } from 'vue'

interface Mark {
  atMs: number
  /** Points done when the mark was taken. */
  done: number
}

/** Points that have to be timed before a rate is believed. */
export const MIN_TIMED_POINTS = 2

export function createRemainingTracker(clock: () => number = () => Date.now()) {
  const first = shallowRef<Mark | null>(null)
  const last = shallowRef<Mark | null>(null)
  const passBeganAtMs = ref(clock())
  const lastPassSeconds = ref<number | null>(null)

  /** A run is starting: nothing timed yet, and no pass before it. */
  function reset() {
    first.value = null
    last.value = null
    passBeganAtMs.value = clock()
    lastPassSeconds.value = null
  }

  /** The run reports `done` points finished. A count that went backwards is a new pass. */
  function point(done: number) {
    const at = clock()
    if (first.value === null || done < (last.value?.done ?? 0)) {
      first.value = { atMs: at, done }
      last.value = first.value
    } else if (done > (last.value?.done ?? 0)) {
      last.value = { atMs: at, done }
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
    const perPointMs = (b.atMs - a.atMs) / (b.done - a.done)
    const thisPassMs = Math.max(0, perPointMs * (total - b.done) - (nowMs - b.atMs))
    const passMs = lastPassSeconds.value !== null
      ? lastPassSeconds.value * 1000
      : nowMs - passBeganAtMs.value + thisPassMs
    return (thisPassMs + Math.max(0, passesLeft) * passMs) / 1000
  }

  return { reset, point, nextPass, estimate }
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
