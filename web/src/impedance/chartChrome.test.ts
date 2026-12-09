import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { responseAxisDraftsOf } from '../response/setAxis'

/**
 * The impedance chart card (ImpedanceChartChrome, 2026-12-09), audited as text the way
 * response/chartChrome.test.ts audits the response card: no switch held in the card, every one bound
 * to the screen's refs, and each chart keeping its old header when it is drawn without the card —
 * the damping-factor screen and a report both draw ImpedanceChart bare.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const chrome = read('../components/ImpedanceChartChrome.vue')
const CHARTS = ['ImpedanceChart', 'ImpedancePlaneChart'] as const

function impedanceBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="IMPEDANCE_RAIL_ITEMS">')
  return app.slice(start, app.indexOf('</IconRailLayout>', start))
}

describe('the impedance chart card', () => {
  it('holds no switch of its own: every one is a model', () => {
    const models = [...chrome.matchAll(/const (\w+) = defineModel</g)].map((m) => m[1])
    expect(models.length).toBeGreaterThanOrEqual(8)
    expect(chrome).not.toMatch(/const \w+ = ref</)
  })

  it('is bound with v-model on both charts, to the refs the rail writes', () => {
    const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
    const models = [...chrome.matchAll(/defineModel<[^>]+>\('(\w+)'/g)].map((m) => m[1])
    const uses = impedanceBranch().split('<ImpedanceChartChrome').slice(1).map((s) => s.slice(0, s.indexOf('/>')))
    expect(uses).toHaveLength(2)
    for (const use of uses) for (const model of models) expect(use).toContain(`v-model:${kebab(model)}="`)
  })

  it('replaces the status bar and the Autofit row on this screen', () => {
    const branch = impedanceBranch()
    expect(branch).not.toContain('<MeasurementStatusBar')
    expect(branch).toContain('@autofit="impedanceDisplayPanel?.autofitAll()"')
  })

  it('is drawn by each chart through its chrome slot, which keeps the old header without one', () => {
    for (const name of CHARTS) {
      const chart = read(`../components/${name}.vue`)
      expect(chart, name).toContain('chrome?: boolean')
      expect(chart, name).toMatch(/<slot name="chrome" v-bind="\{ zoomed/)
      expect(chart, name).toContain('<ExpandToggle v-if="!props.chrome"')
      expect(impedanceBranch(), name).toMatch(new RegExp(`<${name}[\\s\\S]*?\\n\\s+chrome\\n\\s+>`))
    }
  })

  it('reads its chips with the Readings tab’s own arithmetic', () => {
    expect(chrome).toContain("import { impedanceReadings } from '../impedance/readings'")
  })

  it('snaps a typed frequency window onto the Range dropdowns and keeps a log axis off zero', () => {
    const handler = app.slice(app.indexOf('function onImpedanceAxisWindow'), app.indexOf('function onImpedanceAxisWindow') + 700)
    expect(handler).toContain('snapResponseXWindow(w.xMin, w.xMax)')
    expect(handler).toContain("impedanceZScale.value === 'Log' && w.yMin <= 0")
  })
})

describe('Set axis in ohms', () => {
  it('writes the impedance window back to three significant figures, a fixture’s milliohms included', () => {
    const drafts = responseAxisDraftsOf({ xMin: 20, xMax: 20000, yMin: 0.0153, yMax: 61.37 }, 'sig3')
    expect(drafts.top).toBe('61.4')
    expect(drafts.bottom).toBe('0.0153')
  })
})

describe('the complex plane', () => {
  it('parses Set axis in ohms, any sign, and in hertz with a k', async () => {
    const { parsePlaneAxisDrafts } = await import('./planeAxis')
    const ok = parsePlaneAxisDrafts({ rFrom: '-1', rTo: '60', xTop: '25', xBottom: '-25', from: '20', to: '2k5' })
    expect(ok).toEqual({ ok: true, window: { plane: { xMin: -1, xMax: 60, yMin: -25, yMax: 25 }, fromHz: 20, toHz: 2500 } })
    expect(parsePlaneAxisDrafts({ rFrom: '60', rTo: '1', xTop: '25', xBottom: '-25', from: '20', to: '20k' }).ok).toBe(false)
    expect(parsePlaneAxisDrafts({ rFrom: '0', rTo: '60', xTop: '-25', xBottom: '25', from: '20', to: '20k' }).ok).toBe(false)
  })

  it('zooms by drag, keeps the zoom through a new curve, and hands the card Back, Reset and a window', () => {
    const plane = read('../components/ImpedancePlaneChart.vue')
    expect(plane).toContain('dragZoomViewport(origin, pos,')
    expect(plane).toContain('setPlaneWindow: setWindow')
    expect(plane).toMatch(/back: zoomBack, reset: resetZoom/)
    // Only the frequency window drops the zoom: a continuous run publishes a curve every pass.
    expect(plane).toContain('watch([() => props.xFromHz, () => props.xToHz], () => {\n  zoomViewport.value = null')
    const branch = impedanceBranch()
    expect(branch).toContain(':set-plane-window="z.setPlaneWindow"')
  })
})
