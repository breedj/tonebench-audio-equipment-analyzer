/**
 * A debounce with one timer per key, for the filter editor's pushes to the analyzer.
 *
 * <p><b>Per key, and that is the whole reason this module exists.</b> App.vue had one timer serving
 * both the generator's watcher and the pass-through's, so an edit to one within the debounce window
 * cancelled the other's push outright. The two go to different places with different gates — the
 * generator's is a no-op while nothing is playing, the pass-through's is not — so the survivor could
 * be the one that does nothing, and a pass-through edit then never reached the session at all while
 * the editor showed it applied.</p>
 *
 * <p>A key's push is the <b>latest</b> one asked for, which is what a debounce of a slider means:
 * only the value a drag lands on was ever asked for.</p>
 */
export function keyedDebounce<K extends string>(delayMs: number) {
  const timers = new Map<K, ReturnType<typeof setTimeout>>()

  return {
    /** Runs `push` once `delayMs` has passed with no further call for the same key. */
    schedule(key: K, push: () => void): void {
      const pending = timers.get(key)
      if (pending !== undefined) clearTimeout(pending)
      timers.set(
        key,
        setTimeout(() => {
          timers.delete(key)
          push()
        }, delayMs),
      )
    },

    /** Whether a push for this key is waiting. For tests, and for a caller that must not race one. */
    pending(key: K): boolean {
      return timers.has(key)
    },
  }
}
