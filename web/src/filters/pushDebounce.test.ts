import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keyedDebounce } from './pushDebounce'

describe('keyedDebounce', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('runs the latest push for a key once the delay has passed with no further call', () => {
    const debounce = keyedDebounce<'a'>(250)
    const seen: number[] = []

    debounce.schedule('a', () => seen.push(1))
    vi.advanceTimersByTime(100)
    debounce.schedule('a', () => seen.push(2))
    vi.advanceTimersByTime(249)
    expect(seen).toEqual([])

    vi.advanceTimersByTime(1)
    expect(seen).toEqual([2])
    expect(debounce.pending('a')).toBe(false)
  })

  it('never lets one key cancel another, which is the fault it replaced', () => {
    // App.vue had one timer for the generator and the pass-through, so an edit to one inside the
    // window threw the other's push away -- and the survivor could be the one gated on "something
    // is playing", leaving a pass-through edit that never reached the analyzer.
    const debounce = keyedDebounce<'generator' | 'passthrough'>(250)
    const seen: string[] = []

    debounce.schedule('passthrough', () => seen.push('passthrough'))
    vi.advanceTimersByTime(100)
    debounce.schedule('generator', () => seen.push('generator'))
    vi.advanceTimersByTime(250)

    expect(seen.sort()).toEqual(['generator', 'passthrough'])
  })
})

describe('App.vue’s filter pushes', () => {
  const APP = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')

  it('debounce through one keyed helper, a key per destination', () => {
    expect(APP).toContain('keyedDebounce<')
    expect(APP).not.toMatch(/let filterPushTimer/)
    expect(APP).toMatch(/pushFilteredStimulus\('generator',/)
    expect(APP).toMatch(/pushFilteredStimulus\('passthrough',/)
  })

  it('debounces the analysis push too, which went out on every slider step', () => {
    // Each analysis push re-analyses a stopped capture on the server, so a drag across an analysis
    // block's slider was one ReanalyseRetained per step.
    const at = APP.indexOf('() => filterChains.value.analysisLeft,')
    expect(at).toBeGreaterThan(-1)
    const body = APP.slice(at, APP.indexOf('\n)', at))
    expect(body).toContain("filterPushes.schedule('analysis',")
  })
})
