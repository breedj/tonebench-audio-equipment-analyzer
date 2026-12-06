import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fitRunOptions, fitRunValue, LIVE_RUN_LABEL, parseFitRunValue, resolveFitRun } from './fitRun'

describe('resolveFitRun', () => {
  it('automatic fits the live run, and the first checked history item when nothing is live', () => {
    expect(resolveFitRun(null, true, [7, 3])).toBe('live')
    expect(resolveFitRun(null, false, [7, 3])).toBe(7)
    expect(resolveFitRun(null, false, [])).toBeNull()
  })

  it('a pinned run is fitted while it is on the chart', () => {
    expect(resolveFitRun(3, true, [7, 3])).toBe(3)
    expect(resolveFitRun('live', true, [7, 3])).toBe('live')
  })

  it('a pinned run that has left the chart falls back to automatic rather than to nothing', () => {
    expect(resolveFitRun(5, true, [7, 3])).toBe('live')
    expect(resolveFitRun(5, false, [7, 3])).toBe(7)
    expect(resolveFitRun('live', false, [7, 3])).toBe(7)
  })
})

describe('fitRunOptions', () => {
  it('lists the live run first, then the history items in tick order', () => {
    expect(fitRunOptions(true, [{ id: 7, name: 'B' }, { id: 3, name: 'A' }])).toEqual([
      { key: 'live', label: LIVE_RUN_LABEL },
      { key: 7, label: 'B' },
      { key: 3, label: 'A' },
    ])
    expect(fitRunOptions(false, [{ id: 3, name: 'A' }])).toEqual([{ key: 3, label: 'A' }])
  })

  it('numbers a repeated name so two runs of one measurement can be told apart', () => {
    const labels = fitRunOptions(false, [
      { id: 1, name: 'Butterworth' },
      { id: 2, name: 'Other' },
      { id: 3, name: 'Butterworth' },
    ]).map((o) => o.label)
    expect(labels).toEqual(['Butterworth (1)', 'Other', 'Butterworth (2)'])
  })
})

describe('the select value', () => {
  it('round-trips the live run, a result id and automatic', () => {
    for (const key of ['live', 42] as const) expect(parseFitRunValue(fitRunValue(key))).toBe(key)
    expect(fitRunValue(null)).toBe('')
    expect(parseFitRunValue('')).toBeNull()
  })
})

describe('wiring', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('every derived view reads the resolved run, and both complex charts hand it to the panel', () => {
    const curve = read('../composables/useResponseComplexCurve.ts')
    expect(curve).toMatch(/resolveFitRun\(/)
    for (const chart of ['ResponsePolarChart.vue', 'ResponseSPlaneChart.vue']) {
      expect(read(`../components/${chart}`)).toMatch(/defineExpose\(\{[^}]*fitRuns, fitRun/)
    }
    const app = read('../App.vue')
    expect(app).toMatch(/:fit-runs="responseComplexChart\.fitRuns"/)
    expect(app).toMatch(/:fit-run="responseComplexChart\.fitRun"/)
  })

  it('nothing but the selector writes the choice — the report mounts these charts with its own overlays', () => {
    const writers = [
      '../composables/useResponseComplexCurve.ts',
      '../components/ResponsePolarChart.vue',
      '../components/ResponseSPlaneChart.vue',
      '../report/render.ts',
    ]
    for (const path of writers) expect(read(path)).not.toMatch(/choice\.value\s*=/)
  })
})
