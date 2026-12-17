import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ThdSweepPoint } from '../api/client'
import { defaultSweepDisplay, sweepDisplayFromParams } from './display'
import { sinadDb, sweepTraceLabel, sweepTraceValue } from './points'

const read = (...path: string[]) => readFileSync(resolve(import.meta.dirname, '..', ...path), 'utf8')

function point(thdNPercent: number): ThdSweepPoint {
  return { thdNPercent, gainDb: 26, snrDb: 90 } as unknown as ThdSweepPoint
}

describe('SINAD', () => {
  it('is THD+N turned over, in dB, with no gain term', () => {
    expect(sinadDb(0.1)).toBeCloseTo(60, 9)
    expect(sinadDb(1)).toBeCloseTo(40, 9)
    expect(sinadDb(100)).toBeCloseTo(0, 9)
    // A 26 dB amplifier changes nothing: SINAD is a ratio of the output to itself.
    expect(sweepTraceValue(point(0.01), 'sinad', 'Conventional')).toBeCloseTo(80, 9)
  })

  it('is absent where there is no THD+N to turn over', () => {
    expect(sinadDb(0)).toBeNaN()
    expect(sinadDb(Number.NaN)).toBeNaN()
    expect(sinadDb(-1)).toBeNaN()
  })

  it('keeps its name on a normalized run, being integrated over the band like THD+N', () => {
    expect(sweepTraceLabel('sinad', 'FrequencyNormalized')).toBe('SINAD')
  })

  it('restores as a unit, with a window of its own that a new measurement starts on', () => {
    expect(defaultSweepDisplay().ySinadTopDb).toBe(120)
    expect(defaultSweepDisplay().ySinadBottomDb).toBe(0)
    const display = sweepDisplayFromParams(JSON.stringify({ chartUnit: 'sinad', chartSinadTopDb: 110, chartSinadBottomDb: 40 }))
    expect(display.unit).toBe('sinad')
    expect([display.ySinadTopDb, display.ySinadBottomDb]).toEqual([110, 40])
    expect(sweepDisplayFromParams(JSON.stringify({ chartUnit: 'volts' })).unit).toBe('percent')
  })
})

describe('the SINAD axis is wired through every place a display field has to reach', () => {
  // A ref the dirty watcher does not name is a setting the Save button never offers to keep -- the
  // trap CLAUDE.md records twice. The window is written by Autofit, Set axis and the two boxes.
  it('marks the measurement dirty, is saved and is restored', () => {
    const app = read('App.vue')
    const watcher = app.slice(app.indexOf('sweepUnit, sweepShowNoiseFloor'), app.indexOf('if (!sweepDisplayRestoring) markDirty()'))
    expect(watcher).toContain('sweepYSinadTopDb')
    expect(watcher).toContain('sweepYSinadBottomDb')
    expect(app).toContain('chartSinadTopDb: sweepYSinadTopDb.value')
    expect(app).toContain('sweepYSinadTopDb.value = display.ySinadTopDb')
    expect(app).toContain('v-model:y-sinad-top-db="sweepYSinadTopDb"')
  })

  // An absent Boolean prop reads as false, which is how a printed sweep came to draw neither
  // THD+N nor SNR whatever the screen showed.
  it('reaches the report, THD+N and SNR with it', () => {
    const render = read('report', 'render.ts')
    expect(render).toContain('showThdN: display.showThdN')
    expect(render).toContain('showSnr: display.showSnr')
    expect(render).toContain('ySinadTopDb: display.ySinadTopDb')
  })

  it('draws SINAD alone on its axis and never on the other two', () => {
    const chart = read('components', 'ThdSweepChart.vue')
    // SINAD and the gain-linearity axis are both drawn alone, through one list of such traces.
    expect(chart).toContain("const SOLE_TRACES: readonly string[] = ['sinad', 'linearity']")
    expect(chart).toContain("? TRACES.filter((t) => t.key === props.unit)")
    expect(chart).toContain('TRACES.filter((t) => !SOLE_TRACES.includes(t.key) &&')
    expect(chart).toContain("'SINAD (dB)'")
    // The heading too, which the PNG export repeats: SINAD is not a distortion figure.
    expect(chart).toContain("props.unit === 'sinad' ? 'SINAD' : props.unit === 'linearity' ? 'Gain linearity' : 'Distortion'")
    expect(chart).toContain('title: chartTitle.value')
  })

  it('is offered on the THD screens only, an IMD point carrying no THD+N', () => {
    const panel = read('components', 'SweepDisplayPanel.vue')
    expect(panel).toContain('<SegmentedToggle v-model="unit" group-label="Units" :options="unitOptions" />')
    const start = panel.indexOf('const unitOptions')
    const options = panel.slice(start, panel.indexOf('])', start))
    expect(options).toMatch(/bandFigures\.value\s*\? \[\s*\{\s*value: 'sinad'/)
  })
})
