/**
 * The calculators moved out of the app into a browser tab or a window of their own, the way the
 * manual is (2026-12-21). `?calculators=<id>` is the address -- an empty id is the grid -- and
 * main.ts mounts the calculators alone for it, not the app: they read nothing from the bench, so a
 * second copy of the app there would only open a second stream for a page nobody measures on.
 *
 * <p>What has been typed goes with it. The new page is a separate app with nothing in memory, so
 * the figures are handed over through `localStorage` under one key, written just before the window
 * is opened and <b>removed by the page that reads it</b>, and ignored once it is older than
 * {@link HANDOFF_MAX_AGE_MS}. That keeps the calculators' rule that nothing persists: the key lives
 * for the second it takes a page to load, and a hand-over nobody collected (a blocked pop-up) is
 * never read by a later one.</p>
 */

export const CALCULATORS_QUERY = 'calculators'

/** The window's name: moving the calculators out again navigates the window already open, rather than opening a second. */
export const CALCULATORS_WINDOW = 'tonebench-calculators'
export const CALCULATORS_WINDOW_FEATURES = 'popup,width=900,height=880'

export const HANDOFF_KEY = 'tonebench.calculators.handoff'
export const HANDOFF_MAX_AGE_MS = 30_000

/** What travels with the calculators into their own page. */
export interface CalculatorsHandoff {
  values: Record<string, Record<string, number>>
  touched: Record<string, string[]>
  recent: string[]
}

/** The address of the calculators on a page of their own, at `id` -- or at the grid for null. */
export function calculatorsUrl(href: string, id: string | null): string {
  const url = new URL(href)
  url.search = ''
  url.hash = ''
  url.searchParams.set(CALCULATORS_QUERY, id ?? '')
  return url.toString()
}

/** The calculator an address names, or null for the grid. Whether the id is known is the caller's question. */
export function calculatorIdFrom(search: string): string | null {
  const id = new URLSearchParams(search).get(CALCULATORS_QUERY)
  return id ? id : null
}

export function encodeHandoff(handoff: CalculatorsHandoff, nowMs: number): string {
  return JSON.stringify({ at: nowMs, ...handoff })
}

/** The hand-over, or null where there is none, it is stale, or it is not one. Never throws. */
export function decodeHandoff(stored: string | null, nowMs: number): CalculatorsHandoff | null {
  if (!stored) return null
  try {
    const parsed = JSON.parse(stored) as Partial<CalculatorsHandoff> & { at?: unknown }
    if (typeof parsed.at !== 'number' || nowMs - parsed.at > HANDOFF_MAX_AGE_MS || parsed.at > nowMs + 1000) return null
    if (!isRecord(parsed.values) || !isRecord(parsed.touched) || !Array.isArray(parsed.recent)) return null
    return {
      values: parsed.values as CalculatorsHandoff['values'],
      touched: parsed.touched as CalculatorsHandoff['touched'],
      recent: parsed.recent.filter((id): id is string => typeof id === 'string'),
    }
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Writes the hand-over for the page about to open. Silently nothing where storage is unavailable. */
export function writeHandoff(handoff: CalculatorsHandoff): void {
  try {
    localStorage.setItem(HANDOFF_KEY, encodeHandoff(handoff, Date.now()))
  } catch {
    // The page opens on its defaults, which is what it did before there was a hand-over.
  }
}

/** Reads and removes the hand-over, so it is collected once. */
export function takeHandoff(): CalculatorsHandoff | null {
  try {
    const stored = localStorage.getItem(HANDOFF_KEY)
    localStorage.removeItem(HANDOFF_KEY)
    return decodeHandoff(stored, Date.now())
  } catch {
    return null
  }
}
