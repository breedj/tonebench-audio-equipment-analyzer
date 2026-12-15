import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as kinds from '../measurements/kinds'
import { ineligibleReason } from './plan'

/**
 * App.vue's `runListEntry` is a chain of kind predicates, and a kind that falls through it answers
 * null -- which the list reports as a failure only once it reaches that measurement, in the middle
 * of a run. So every kind a list can hold must be named in it, and the one it cannot is refused up
 * front by `ineligibleReason`.
 */
describe('the run list covers every kind', () => {
  const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
  const start = app.indexOf('function runListEntry(kind: string)')
  const body = app.slice(start, app.indexOf('\nfunction runListPanel', start))
  const panels = app.slice(app.indexOf('function runListPanel(kind: string)'), app.indexOf('\nsetRunListDriver(', start))

  const predicates = Object.entries(kinds).filter(
    ([name, value]) => typeof value === 'function' && /^is\w+Kind$/.test(name) && name !== 'isKnownMeasurementKind',
  ) as [string, (kind: string) => boolean][]

  /** The names App.vue may know a kind by: any predicate true of it (or its `…Name` alias), or its constant. */
  function namesFor(kind: string): string[] {
    const out = predicates.filter(([, p]) => p(kind)).flatMap(([name]) => [`${name}(kind)`, `${name}Name(kind)`])
    if (kind === kinds.FFT_SPECTRUM_KIND) out.push('FFT_SPECTRUM_KIND')
    return out
  }

  for (const { kind } of kinds.MEASUREMENT_KINDS) {
    it(`${kind} has an entry and a panel, or is refused before the list starts`, () => {
      if (ineligibleReason(kind, '{"durationS":60}') !== null) return
      const names = namesFor(kind)
      expect(names.some((n) => body.includes(n)), `${kind}: none of ${names.join(', ')} in runListEntry`).toBe(true)
      expect(names.some((n) => panels.includes(n)), `${kind}: none of ${names.join(', ')} in runListPanel`).toBe(true)
    })
  }

  it('declares the run list above the run-lock watcher, which reads it during setup', () => {
    expect(app.indexOf('const runList = useRunList()')).toBeGreaterThan(0)
    expect(app.indexOf('const runList = useRunList()')).toBeLessThan(app.indexOf('runList.state.active, setRunActive'))
  })

  it('waits for a screen’s arrival status fetches before pressing Run, and counts every one of them', () => {
    // An arrival fetch answered after the start puts the runner's idle state over the new run, which
    // reads as the run having ended at once. Every on-arrival refresh goes through the counter (a
    // bare `void refreshX()` in a selection watcher escapes it), and the readiness check reads it.
    const ready = app.slice(app.indexOf('ready: (row) =>'), app.indexOf('entry: runListEntry'))
    expect(ready).toContain('arrivalRefreshes.value === 0')
    const declared = app.indexOf('const arrivalRefreshes = ref(0)')
    expect(declared).toBeGreaterThan(0)
    expect(declared).toBeLessThan(app.indexOf('arrivalRefresh(refresh'))
    expect(app).not.toMatch(/void refresh(Impedance|OutputImpedance|Response|Sweep|Impulse)\(\)\.catch/)
  })
})
