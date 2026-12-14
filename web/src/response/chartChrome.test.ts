import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseResponseAxisDrafts, responseAxisDraftsOf } from './setAxis'

/**
 * The frequency-response chart card (ResponseChartChrome, 2026-12-09), audited as text the way
 * readoutChips.test.ts audits the sweep card: a switch held in the card is a second copy of a setting
 * the rail's Display panel also writes, and a chart that draws the card must still draw its old
 * header when there is none — the report renders these charts without one.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const chrome = read('../components/ResponseChartChrome.vue')
const CHARTS = ['FrequencyResponseChart', 'ResponsePolarChart', 'ResponseSPlaneChart'] as const

describe('the response chart card', () => {
  it('holds no switch of its own: every one is a model', () => {
    const models = [...chrome.matchAll(/const (\w+) = defineModel</g)].map((m) => m[1])
    expect(models.length).toBeGreaterThanOrEqual(10)
    expect(chrome).not.toMatch(/const \w+ = ref</)
  })

  it('is bound with v-model on all three charts, to the refs the rail writes', () => {
    const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
    const models = [...chrome.matchAll(/defineModel<[^>]+>\('(\w+)'/g)].map((m) => m[1])
    const uses = app.split('<ResponseChartChrome').slice(1).map((s) => s.slice(0, s.indexOf('/>')))
    expect(uses).toHaveLength(3)
    for (const use of uses) for (const model of models) expect(use).toContain(`v-model:${kebab(model)}="`)
  })

  it('replaces the status bar and the Autofit row on this screen', () => {
    const start = app.indexOf('<IconRailLayout :items="RESPONSE_RAIL_ITEMS">')
    const branch = app.slice(start, app.indexOf('</IconRailLayout>', start))
    expect(branch).not.toContain('<MeasurementStatusBar')
    expect(branch).not.toMatch(/@click="autofitResponseChart"/)
  })

  it('drops a drag zoom before it fits, so a fit onto the windows already set still shows', () => {
    // Autofit writes the panel's windows; where they come out unchanged nothing rebuilds, and a drag
    // zoom sat on screen as if the button had done nothing (Joost, 2026-12-14).
    expect(chrome).toMatch(/function autofit\(\) \{\n\s+emit\('reset'\)\n\s+emit\('autofit'\)/)
    expect(chrome).not.toContain(`@click="emit('autofit')"`)
    expect(chrome).not.toContain(`@autofit="emit('autofit')"`)
    const uses = app.split('<ResponseChartChrome').slice(1).map((s) => s.slice(0, s.indexOf('/>')))
    for (const use of uses) expect(use).toContain('@reset="z.reset()"')
  })

  it('is drawn by each chart through its chrome slot, which keeps the old header without one', () => {
    for (const name of CHARTS) {
      const chart = read(`../components/${name}.vue`)
      expect(chart, name).toContain('chrome?: boolean')
      expect(chart, name).toMatch(/<slot name="chrome" v-bind="\{ zoomed, canGoBack/)
      expect(chart, name).toContain('<ExpandToggle v-if="!props.chrome"')
      expect(app, name).toMatch(new RegExp(`<${name}[\\s\\S]*?\\n\\s+chrome\\n\\s+>`))
    }
  })
})

describe('the response Set axis', () => {
  it('needs a level window only under Bode', () => {
    const drafts = { top: '', bottom: '', from: '100', to: '10k' }
    expect(parseResponseAxisDrafts(drafts, true).ok).toBe(false)
    const r = parseResponseAxisDrafts(drafts, false)
    expect(r.ok && r.window.xMin === 100 && r.window.xMax === 10000 && Number.isNaN(r.window.yMin)).toBe(true)
  })

  it('refuses a window that is upside down or reaches 0 Hz', () => {
    expect(parseResponseAxisDrafts({ top: '-3', bottom: '3', from: '10', to: '20k' }, true)).toMatchObject({ ok: false })
    expect(parseResponseAxisDrafts({ top: '3', bottom: '-3', from: '0', to: '20k' }, true)).toMatchObject({ ok: false })
    expect(parseResponseAxisDrafts({ top: '3', bottom: '-3', from: '20k', to: '10' }, true)).toMatchObject({ ok: false })
  })

  it('writes a window back as figures that read back unchanged', () => {
    const drafts = responseAxisDraftsOf({ xMin: 137.24, xMax: 19876, yMin: -12.34, yMax: 6.06 })
    expect(drafts).toEqual({ top: '6.1', bottom: '-12.3', from: '137', to: '19900' })
    const back = parseResponseAxisDrafts(drafts, true)
    expect(back.ok && back.window).toEqual({ xMin: 137, xMax: 19900, yMin: -12.3, yMax: 6.1 })
  })
})
