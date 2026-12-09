import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  SCOPE_MAX_RECORD_SECONDS,
  SCOPE_MIN_RECORD_SECONDS,
  steppedCentre,
  steppedRecordSeconds,
  steppedTriggerLevel,
  steppedVoltsPerDivision,
  timePerDivisionRungs,
} from './chartToolbar'
import { DEFAULT_SCOPE_CURSORS, withLevelCursors, withTimeCursors } from './cursors'

/**
 * The oscilloscope's chart card (ScopeChartChrome, 2026-12-09): the steppers' arithmetic, the cursor
 * toggles it shares with the Cursors section, and a text audit of how it is wired — the one the
 * impulse and impedance cards have.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')

describe('the toolbar steppers', () => {
  it('step the timebase one rung, as the record it asks for', () => {
    expect(steppedRecordSeconds(0.02, 1)).toBeCloseTo(0.05, 12)
    expect(steppedRecordSeconds(0.02, -1)).toBeCloseTo(0.01, 12)
  })

  it('keep an odd stored record as a rung of its own, and stop at the server’s bounds', () => {
    expect(timePerDivisionRungs(0.03)).toContain(0.003)
    expect(steppedRecordSeconds(0.03, 1)).toBeCloseTo(0.05, 12)
    expect(steppedRecordSeconds(SCOPE_MAX_RECORD_SECONDS, 1)).toBe(SCOPE_MAX_RECORD_SECONDS)
    expect(steppedRecordSeconds(SCOPE_MIN_RECORD_SECONDS, -1)).toBeCloseTo(SCOPE_MIN_RECORD_SECONDS, 15)
  })

  it('step V/div on the 1-2-5 ladder', () => {
    expect(steppedVoltsPerDivision(0.5, 1)).toBe(1)
    expect(steppedVoltsPerDivision(0.5, -1)).toBe(0.2)
  })

  it('move the centre one division', () => {
    expect(steppedCentre(0, 0.5, 1)).toBe(0.5)
    expect(steppedCentre(0.5, 0.2, -1)).toBe(0.3)
  })

  it('move the trigger level a tenth of a division, landing on that grid first', () => {
    expect(steppedTriggerLevel(0, 0.5, 1)).toBe(0.05)
    expect(steppedTriggerLevel(0.05, 0.5, -1)).toBe(0)
    // A dragged level walks onto the grid rather than carrying its fraction.
    expect(steppedTriggerLevel(0.1372, 0.5, 1)).toBe(0.15)
    expect(steppedTriggerLevel(0.1372, 0.5, -1)).toBe(0.1)
    // The arithmetic's own digits never reach the box.
    expect(steppedTriggerLevel(0.3, 1, 1)).toBe(0.4)
  })
})

describe('the cursor toggles', () => {
  it('place a pair that has no span on the way on, inside the window', () => {
    const on = withTimeCursors(DEFAULT_SCOPE_CURSORS, true, -0.005, 0.015)
    expect(on.timeOn).toBe(true)
    expect(on.timeAS).toBeCloseTo(0, 12)
    expect(on.timeBS).toBeCloseTo(0.01, 12)
    const level = withLevelCursors(DEFAULT_SCOPE_CURSORS, true, -2, 2)
    expect([level.voltAV, level.voltBV]).toEqual([-1, 1])
  })

  it('keep a pair already on screen where it is, and switch off without moving it', () => {
    const placed = { ...DEFAULT_SCOPE_CURSORS, timeAS: 0.001, timeBS: 0.002 }
    expect(withTimeCursors(placed, true, 0, 0.02)).toMatchObject({ timeOn: true, timeAS: 0.001, timeBS: 0.002 })
    expect(withTimeCursors({ ...placed, timeOn: true }, false, 0, 0.02)).toMatchObject({ timeOn: false, timeAS: 0.001 })
  })

  it('are the Cursors section’s own toggles too', () => {
    const display = read('../components/ScopeDisplayPanel.vue')
    expect(display).toContain('withTimeCursors(cursors.value, on,')
    expect(display).toContain('withLevelCursors(cursors.value, on,')
  })
})

describe('the oscilloscope chart card', () => {
  const app = read('../App.vue')
  const chrome = read('../components/ScopeChartChrome.vue')
  const branch = (() => {
    const start = app.indexOf('<IconRailLayout ref="scopeRail" :items="SCOPE_RAIL_ITEMS">')
    return app.slice(start, app.indexOf('</IconRailLayout>', start))
  })()

  it('holds no switch of its own: every one is a model', () => {
    const models = [...chrome.matchAll(/const (\w+) = defineModel</g)].map((m) => m[1])
    expect(models.length).toBeGreaterThanOrEqual(17)
    expect(chrome).not.toMatch(/const \w+ = ref</)
  })

  it('is drawn on both views, each bound with every model', () => {
    const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
    const models = [...chrome.matchAll(/defineModel<[^>]+>\('(\w+)'/g)].map((m) => m[1])
    const uses = branch.split('<ScopeChartChrome').slice(1).map((s) => s.slice(0, s.indexOf('/>')))
    expect(uses).toHaveLength(2)
    for (const use of uses) for (const model of models) expect(use).toContain(`v-model:${kebab(model)}="`)
  })

  it('replaces the status bar, and carries Autofit and the zoom bar', () => {
    expect(branch).not.toContain('<MeasurementStatusBar')
    expect(branch).toContain('@autofit="scopeDisplayPanel?.autofitAll()"')
    // The zoom bar is the card's last row above the plot, on the Y–T view only.
    const yt = branch.slice(branch.indexOf('<OscilloscopeScreenChart'))
    expect(yt.indexOf('<ScopeOverviewStrip')).toBeGreaterThan(yt.indexOf('<template #chrome='))
    expect(yt.indexOf('<ScopeOverviewStrip')).toBeLessThan(yt.indexOf('</OscilloscopeScreenChart>'))
  })

  it('opens the Math panel from a Math chip', () => {
    expect(branch).toContain(`@open-math="scopeRail?.openItem('math')"`)
    expect(read('../components/IconRailLayout.vue')).toContain('defineExpose({ openItem })')
  })

  it('shows the trigger state where a track would be, never a progress bar', () => {
    expect(chrome).toContain('props.triggerState.state')
    expect(chrome).not.toContain('role="progressbar"')
  })

  it('is drawn by each chart through its chrome slot, which keeps the old header without one', () => {
    for (const name of ['OscilloscopeScreenChart', 'ScopeXyChart']) {
      const chart = read(`../components/${name}.vue`)
      expect(chart, name).toContain('chrome?: boolean')
      expect(chart, name).toMatch(/name="chrome"/)
      expect(chart, name).toContain('v-if="!props.chrome"')
    }
  })
})
