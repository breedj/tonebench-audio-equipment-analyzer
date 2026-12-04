/**
 * A THD-vs-frequency run at several levels -- the client's half of `ThdLevelSequence`.
 *
 * The Level box stays the first level, and the "Further levels" box adds the rest, in the same unit.
 * A run with no further levels is an ordinary run, unchanged; with them the server plays one
 * ordinary pass per level and saves each as its own result named after its level, and the screen
 * checks each saved pass on as a history item while the next one is measured live.
 */
import type { ThdLevelSequenceStatus } from '../api/client'

/** The most levels a list holds, the Level box included -- `ThdLevelSequence.MaxLevels`. */
export const MAX_LEVELS = 4

/**
 * Reads the "Further levels" box: numbers separated by commas, semicolons or spaces. Empty is no
 * further level. Anything that is not a number is an error rather than skipped, a level quietly
 * dropped being a pass nobody asked to lose.
 */
export function parseFurtherLevels(text: string): { values: number[] } | { error: string } {
  const parts = text.split(/[\s,;]+/).filter((p) => p !== '')
  const values: number[] = []
  for (const part of parts) {
    const value = Number(part)
    if (!Number.isFinite(value)) return { error: `"${part}" is not a level. Separate the levels with commas.` }
    values.push(value)
  }
  return { values }
}

/**
 * Every level the run will measure, the Level box first, with repeats dropped -- the server drops
 * them too, two passes at one level being two results with one name.
 */
export function levelsToRun(firstLevel: number, furtherLevels: readonly number[]): number[] {
  return [...new Set([firstLevel, ...furtherLevels])]
}

/** Why a list cannot be run, or null. The per-level checks are the Level box's own, asked of each. */
export function levelListInvalid(
  firstLevel: number,
  furtherText: string,
  levelInvalid: (value: number) => string | null,
): string | null {
  const parsed = parseFurtherLevels(furtherText)
  if ('error' in parsed) return parsed.error
  const levels = levelsToRun(firstLevel, parsed.values)
  if (levels.length > MAX_LEVELS)
    return `At most ${MAX_LEVELS} levels in one run, the Level box included: the chart shows three history items beside the live pass.`
  for (const level of levels.slice(1)) {
    const reason = levelInvalid(level)
    if (reason) return `Further level ${level}: ${reason}`
  }
  return null
}

/** "Level 2 of 3 · " ahead of the point readout while a list runs; empty otherwise. */
export function levelListPrefix(sequence: ThdLevelSequenceStatus | null | undefined, unitLabel: string): string {
  if (!sequence?.running) return ''
  const level = sequence.levels[sequence.pass - 1]
  return `Level ${sequence.pass} of ${sequence.levels.length} (${level} ${unitLabel}) · `
}

/**
 * The passes saved since the screen last looked, in the order they were saved: what to check on as
 * history items. Keyed on the ids already handled rather than on a count, so a status read twice,
 * or a reload part way through a list, checks nothing twice.
 */
export function newlySavedPasses(sequence: ThdLevelSequenceStatus | null | undefined, handled: ReadonlySet<number>): number[] {
  return (sequence?.savedResultIds ?? []).filter((id) => !handled.has(id))
}
