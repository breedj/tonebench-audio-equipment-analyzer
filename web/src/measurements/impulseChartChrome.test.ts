import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { impulseAxisDraftsOf, parseImpulseAxisDrafts } from './impulseSetAxis'

/**
 * The impulse response chart card (ImpulseChartChrome, 2026-12-09), audited as text the way the
 * impedance card's test audits that one: no switch held in the card, every one bound to the screen's
 * refs on every chart that draws it, and each chart keeping its old header when drawn without it.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const chrome = read('../components/ImpulseChartChrome.vue')
const panel = read('../components/ImpulseResponseDisplayPanel.vue')

function impulseBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="IMPULSE_RAIL_ITEMS">')
  return app.slice(start, app.indexOf('</IconRailLayout>', start))
}

describe('the impulse chart card', () => {
  it('holds no switch of its own: every one is a model', () => {
    const models = [...chrome.matchAll(/const (\w+) = defineModel</g)].map((m) => m[1])
    expect(models.length).toBeGreaterThanOrEqual(18)
    // The one ref is the value a view slider is being dragged to, which is not a setting: it is
    // written to the model on release.
    const refs = [...chrome.matchAll(/const (\w+) = ref</g)].map((m) => m[1])
    expect(refs).toEqual(['sliderDrafts'])
  })

  it('writes a view slider to the chart on release, never while it is dragged (Joost, 2026-12-09)', () => {
    const sliders = [...chrome.matchAll(/<input\s[^>]*type="range"[^>]*>/g)].map((m) => m[0])
    expect(sliders).toHaveLength(6)
    for (const slider of sliders) {
      expect(slider).not.toContain('v-model')
      expect(slider).toMatch(/@input="slideTo\('\w+', \$event\)"/)
      expect(slider).toMatch(/@change="releaseSlider\('\w+', \$event\)"/)
    }
  })

  it('is drawn on all five views, each bound with every model', () => {
    const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
    const models = [...chrome.matchAll(/defineModel<[^>]+>\('(\w+)'/g)].map((m) => m[1])
    const uses = impulseBranch().split('<ImpulseChartChrome').slice(1).map((s) => s.slice(0, s.indexOf('/>')))
    // The impulse, the gated response, the harmonics, and the primary decay surface in 3D and flat.
    expect(uses).toHaveLength(5)
    for (const use of uses) for (const model of models) expect(use).toContain(`v-model:${kebab(model)}="`)
  })

  it('replaces the status bar and the Autofit row on this screen', () => {
    const branch = impulseBranch()
    expect(branch).not.toContain('<MeasurementStatusBar')
    expect(branch).toContain('@autofit="impulseDisplayPanel?.autofit()"')
  })

  it('is drawn by each chart through its chrome slot, which keeps the old header or button without one', () => {
    for (const name of ['ImpulseResponseChart', 'ImpulseHarmonicsChart']) {
      const chart = read(`../components/${name}.vue`)
      expect(chart, name).toContain('chrome?: boolean')
      expect(chart, name).toMatch(/<slot name="chrome" v-bind="\{ zoomed/)
      expect(chart, name).toContain('<ExpandToggle v-if="!props.chrome"')
    }
    for (const name of ['DecaySurface3dChart', 'DecaySurfaceChart']) {
      const chart = read(`../components/${name}.vue`)
      expect(chart, name).toContain('chrome?: boolean')
      expect(chart, name).toContain('<slot name="chrome" v-bind="{ root: card }" />')
      expect(chart, name).toContain('<ExpandToggle v-if="!props.chrome"')
      // The card is what the height fit measures when it is there, or the drawer strip is miscounted.
      expect(chart, name).toContain('useResultChartHeight(fitRoot,')
    }
  })

  it('carries the camera in its 3D view popover, which the Display panel no longer does', () => {
    for (const model of ['rotationDeg', 'depthPercent', 'moveX', 'moveY', 'magnification', 'explodeZ']) {
      expect(chrome, model).toContain(`@change="releaseSlider('${model}', $event)"`)
    }
    expect(chrome).toContain('decayViewDefaults()')
    expect(panel).not.toContain('decayRotationDeg')
    expect(panel).not.toContain('@click="resetView"')
  })

  it('says what 0 dB means on each decay surface, on the card rather than as a caption above it', () => {
    expect(chrome).toContain('0 dB is the loudest point of the whole surface')
    expect(chrome).toContain('0 dB is each frequency’s own maximum')
    expect(impulseBranch()).not.toContain('0 dB is the loudest point')
  })
})

describe('the impulse Set axis', () => {
  it('reads a time window that starts before the impulse', () => {
    const r = parseImpulseAxisDrafts({ from: '-0.5', to: '3', top: '', bottom: '' }, 'time', false)
    expect(r).toEqual({ ok: true, window: { xMin: -0.5, xMax: 3, yMin: Number.NaN, yMax: Number.NaN } })
  })

  it('reads a frequency window as every frequency box does, and refuses zero on the log axis', () => {
    const r = parseImpulseAxisDrafts({ from: '20', to: '2k5', top: '5', bottom: '-15' }, 'frequency', true)
    expect(r).toEqual({ ok: true, window: { xMin: 20, xMax: 2500, yMin: -15, yMax: 5 } })
    expect(parseImpulseAxisDrafts({ from: '0', to: '1k', top: '', bottom: '' }, 'frequency', false).ok).toBe(false)
  })

  it('refuses a crossing on either axis', () => {
    expect(parseImpulseAxisDrafts({ from: '5', to: '1', top: '', bottom: '' }, 'time', false).ok).toBe(false)
    expect(parseImpulseAxisDrafts({ from: '1', to: '5', top: '-10', bottom: '0' }, 'time', true).ok).toBe(false)
  })

  it('opens on a window written to three figures across and a tenth of a decibel up', () => {
    expect(impulseAxisDraftsOf({ xMin: 37.4123, xMax: 2481.7, yMin: -15.04, yMax: 5.26 })).toEqual({
      from: '37.4',
      to: '2480',
      top: '5.3',
      bottom: '-15',
    })
  })

  it('writes the frequency pair back in whole hertz, and leaves the dB window alone when none was sent', () => {
    const handler = app.slice(app.indexOf('function onImpulseFreqAxisWindow'), app.indexOf('function onImpulseFreqAxisWindow') + 500)
    expect(handler).toContain('wholeHzWindow(w.xMin, w.xMax)')
    expect(handler).toContain('if (!Number.isFinite(w.yMin) || !Number.isFinite(w.yMax)) return')
  })
})
