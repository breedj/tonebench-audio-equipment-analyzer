/**
 * An undo history: what the state was before each edit, and what it was before each undo.
 *
 * <p><b>Snapshots rather than inverse operations.</b> The filter store never mutates — every edit
 * replaces the arrays it touches — so a snapshot is a handful of references and costs nothing to
 * keep, and restoring one cannot get an inverse wrong. An inverse per mutator is ten small
 * functions each of which has to be exactly right, and the failure is a patch that undoes to
 * something nobody composed.</p>
 *
 * <p><b>Coalescing is what makes a slider undoable.</b> A drag is one edit per step, so without it
 * Undo would walk a corner back one pixel at a time. An edit that names the same key as the one
 * before it, within {@link HistoryOptions.coalesceMs} of it, is folded into that entry: the
 * snapshot kept is the one from before the drag began, so one Undo takes the whole drag back.</p>
 *
 * <p>A module of its own, with no Vue in it, so the rules can be tested — nothing in a `.vue` is
 * testable here.</p>
 */

export interface HistoryOptions {
  /** How many edits are remembered. The oldest goes first. */
  limit?: number
  /** How close together two edits with one key have to be to count as one. */
  coalesceMs?: number
  /** The clock, for tests. */
  now?: () => number
}

interface Entry<T> {
  state: T
  label: string
  key: string | null
  at: number
}

export interface History<T> {
  /**
   * Remembers `before`, the state as it was before an edit about to be made. `label` is what the
   * Undo button calls it; `key` folds consecutive edits of the same thing into one.
   */
  record(before: T, label: string, key?: string | null): void
  /** The state to go back to, given the state as it is now — or null when there is nothing to undo. */
  undo(current: T): T | null
  /** The state to go forward to, given the state as it is now — or null when there is nothing to redo. */
  redo(current: T): T | null
  /** Forgets everything, which is what a restore from a measurement or a library load means. */
  clear(): void
  canUndo(): boolean
  canRedo(): boolean
  /** What Undo would take back, for its tooltip. */
  undoLabel(): string | null
  /** What Redo would put back. */
  redoLabel(): string | null
}

export const DEFAULT_HISTORY_LIMIT = 100
export const DEFAULT_COALESCE_MS = 1500

export function createHistory<T>(options: HistoryOptions = {}): History<T> {
  const limit = options.limit ?? DEFAULT_HISTORY_LIMIT
  const coalesceMs = options.coalesceMs ?? DEFAULT_COALESCE_MS
  const now = options.now ?? (() => Date.now())

  const past: Entry<T>[] = []
  const future: Entry<T>[] = []

  return {
    record(before, label, key = null) {
      const at = now()
      const top = past[past.length - 1]

      // A redo is only meaningful against the state it was undone from, and an edit has just
      // replaced that state -- so any edit forgets what could have been redone.
      future.length = 0

      if (key !== null && top && top.key === key && at - top.at <= coalesceMs) {
        // The same drag, still going: keep the snapshot from before it began.
        top.at = at
        return
      }

      past.push({ state: before, label, key, at })
      if (past.length > limit) past.shift()
    },

    undo(current) {
      const entry = past.pop()
      if (!entry) return null
      future.push({ state: current, label: entry.label, key: null, at: now() })
      return entry.state
    },

    redo(current) {
      const entry = future.pop()
      if (!entry) return null
      // Keyless, so a slider moved straight after a redo starts an entry of its own rather than
      // folding into the one the redo has just put back.
      past.push({ state: current, label: entry.label, key: null, at: now() })
      return entry.state
    },

    clear() {
      past.length = 0
      future.length = 0
    },

    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    undoLabel: () => past[past.length - 1]?.label ?? null,
    redoLabel: () => future[future.length - 1]?.label ?? null,
  }
}
