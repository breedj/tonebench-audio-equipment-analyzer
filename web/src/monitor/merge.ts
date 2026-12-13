import type { MonitorPoint, MonitorStatus } from '../api/client'

/**
 * The readings the client holds after an answer, or null when it must throw them away and ask again
 * from the start.
 *
 * <p>A poll answers with only the readings from the index the client asked from: an hour at a
 * reading a second is 3600 of them, resent on every answer otherwise. So an answer is appended to
 * what is held — but only when it is a continuation of it: the same generation (a new run, a clear
 * or another measurement's run handed back all start a new one) and starting no later than the end
 * of what is held. Anything else is a gap the client cannot fill, and the answer is a request to
 * start over.</p>
 */
export function mergeMonitorPoints(
  held: readonly MonitorPoint[],
  heldGeneration: number | null,
  answer: MonitorStatus,
): MonitorPoint[] | null {
  if (answer.firstPointIndex === 0) return [...answer.points]
  if (heldGeneration !== answer.generation) return null
  if (answer.firstPointIndex > held.length) return null
  return [...held.slice(0, answer.firstPointIndex), ...answer.points]
}
