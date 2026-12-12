import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parsePotAxisDrafts, potAxisDraftsOf } from './setAxis'

describe('pot tracking Set axis', () => {
  it('opens a zoom on the reversed axis with From as the shallower end', () => {
    // uPlot's xMin is the deeper end; the boxes must not come up swapped.
    const drafts = potAxisDraftsOf({ xMin: -62.347, xMax: -10.04, yMin: -1.2345, yMax: 2.5 })
    expect(drafts).toEqual({ from: '-10', to: '-62.3', top: '2.5', bottom: '-1.23' })
  })

  it('accepts its own seed', () => {
    const parsed = parsePotAxisDrafts(potAxisDraftsOf({ xMin: -90, xMax: 0, yMin: -3, yMax: 3 }))
    expect(parsed).toEqual({ ok: true, window: { xFromDb: 0, xToDb: -90, yTopDb: 3, yBottomDb: -3 } })
  })

  it('reads a typographic minus', () => {
    const parsed = parsePotAxisDrafts({ from: '0', to: '−60', top: '1', bottom: '−1' })
    expect(parsed.ok && parsed.window.xToDb).toBe(-60)
    expect(parsed.ok && parsed.window.yBottomDb).toBe(-1)
  })

  it('refuses a window the wrong way round or empty', () => {
    expect(parsePotAxisDrafts({ from: '-60', to: '0', top: '1', bottom: '-1' }).ok).toBe(false)
    expect(parsePotAxisDrafts({ from: '0', to: '0', top: '1', bottom: '-1' }).ok).toBe(false)
    expect(parsePotAxisDrafts({ from: '0', to: '-60', top: '-1', bottom: '1' }).ok).toBe(false)
    expect(parsePotAxisDrafts({ from: '', to: '-60', top: '1', bottom: '-1' }).ok).toBe(false)
  })

  it("refuses what the Range item's boxes could not hold", () => {
    expect(parsePotAxisDrafts({ from: '30', to: '-60', top: '1', bottom: '-1' }).ok).toBe(false)
    expect(parsePotAxisDrafts({ from: '0', to: '-250', top: '1', bottom: '-1' }).ok).toBe(false)
    expect(parsePotAxisDrafts({ from: '0', to: '-60', top: '80', bottom: '-1' }).ok).toBe(false)
  })

  it('is on the chart card and wired to the display in App.vue', () => {
    const chrome = readFileSync(new URL('../components/PotTrackingChartChrome.vue', import.meta.url), 'utf8')
    expect(chrome).toContain('<PotSetAxisPopover')
    const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
    expect(app).toContain('@set-axis="onPotTrackingAxisWindow"')
    expect(app).toContain(':current-window="z.currentWindow"')
  })
})

describe('every chart card seeds Set axis when it opens', () => {
  // currentWindow() reads uPlot's scales, which Vue does not track: a computed seed kept the first
  // window it saw, so a zoom made afterwards never reached the boxes (found 2026-12-12).
  const CARDS = [
    'CrosstalkChartChrome',
    'OutputImpedanceChartChrome',
    'ImpedanceChartChrome',
    'ResponseChartChrome',
    'ImpulseChartChrome',
    'PotTrackingChartChrome',
  ]
  for (const card of CARDS) {
    it(card, () => {
      const text = readFileSync(new URL(`../components/${card}.vue`, import.meta.url), 'utf8')
      expect(text).not.toMatch(/(setAxisSeed|planeSeed)\s*=\s*computed/)
      expect(text).toContain(':seed="setAxisSeed()"')
    })
  }
})
