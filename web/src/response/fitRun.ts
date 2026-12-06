/**
 * Which run the pole-zero fit reads, when more than one is on the chart.
 *
 * Every derived view on the complex projections — the Poles and zeros panel, the Transfer function
 * panel, the pole–zero map's roots, all three |H(s)| views, and the fitted model and margins on
 * Nyquist and Nichols — reads **one** curve, so they can never describe two different runs. Before
 * this there was no say in which: the live run when there was one, otherwise the first checked
 * history item. The choice keeps that as its default (`null`, "Automatic") and lets the reader pin
 * another run.
 *
 * A pinned run that is no longer on the chart — unticked, or the live run cleared — falls back to
 * the automatic answer rather than to nothing, and comes back if the run is ticked again: the choice
 * is never *written* by anything but the selector, because the headless report mounts these charts
 * with its own overlay list and a chart that cleared a stale choice would clear the reader's.
 */

/** `'live'` — the measurement running on screen; a number — a checked history item's result id. */
export type FitRunKey = 'live' | number

/** `null` follows the automatic rule. */
export type FitRunChoice = FitRunKey | null

export interface FitRunOption {
  key: FitRunKey
  label: string
}

export const LIVE_RUN_LABEL = 'Live run'

/**
 * The run the fit reads: the pinned one where it is on the chart, otherwise the live run, otherwise
 * the first checked history item (tick order), otherwise none.
 */
export function resolveFitRun(
  choice: FitRunChoice,
  liveAvailable: boolean,
  overlayIds: readonly number[],
): FitRunKey | null {
  if (choice === 'live' && liveAvailable) return 'live'
  if (typeof choice === 'number' && overlayIds.includes(choice)) return choice
  if (liveAvailable) return 'live'
  return overlayIds[0] ?? null
}

/**
 * The selector's entries, live first and then the history items in tick order — the order their
 * swatches have. Two results of one measurement routinely share a name, so a repeated name is
 * numbered by its place among the runs carrying it; otherwise the list would offer two identical
 * lines and no way to tell which is which.
 */
export function fitRunOptions(
  liveAvailable: boolean,
  overlays: readonly { id: number; name: string }[],
): FitRunOption[] {
  const counts = new Map<string, number>()
  for (const o of overlays) counts.set(o.name, (counts.get(o.name) ?? 0) + 1)
  const seen = new Map<string, number>()
  const out: FitRunOption[] = liveAvailable ? [{ key: 'live', label: LIVE_RUN_LABEL }] : []
  for (const o of overlays) {
    const name = o.name.trim() || 'Unnamed result'
    if ((counts.get(o.name) ?? 0) > 1) {
      const n = (seen.get(o.name) ?? 0) + 1
      seen.set(o.name, n)
      out.push({ key: o.id, label: `${name} (${n})` })
    } else {
      out.push({ key: o.id, label: name })
    }
  }
  return out
}

/** A `<select>` value is a string; the live run is spelled `live` and a result by its id. */
export function fitRunValue(key: FitRunKey | null): string {
  return key === null ? '' : String(key)
}

export function parseFitRunValue(value: string): FitRunKey | null {
  if (value === 'live') return 'live'
  const id = Number(value)
  return value !== '' && Number.isInteger(id) ? id : null
}
