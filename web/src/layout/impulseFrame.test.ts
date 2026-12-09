import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { IMPULSE_RAIL_ITEMS, impulseDrawerTabs } from './impulseRailItems'
import { railItemsInOrder } from './iconRail'

/**
 * The impulse response screen in the icon-rail frame (2026-12-09), audited as text the way
 * impedanceFrame.test.ts audits the impedance screen: both of its panels feed several rail items
 * through RailItemPortal.
 */

const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
const app = read('../App.vue')
const config = read('../components/ImpulseResponseConfigPanel.vue')
const display = read('../components/ImpulseResponseDisplayPanel.vue')

function impulseBranch(): string {
  const start = app.indexOf('<IconRailLayout :items="IMPULSE_RAIL_ITEMS">')
  const end = app.indexOf('</IconRailLayout>', start)
  expect(start, 'the impulse screen renders through IconRailLayout').toBeGreaterThan(0)
  return app.slice(start, end)
}

const portalsIn = (text: string) => [...text.matchAll(/<RailItemPortal item="([a-z-]+)">/g)].map((m) => m[1])

describe('the impulse response screen in the icon-rail frame', () => {
  it('reaches every rail item exactly once, by a slot or by a portal', () => {
    const slots = [...impulseBranch().matchAll(/<template #item-([a-z-]+)>/g)].map((m) => m[1])
    expect(slots).toEqual(['stimulus', 'display'])
    const reached = [...slots, ...portalsIn(config), ...portalsIn(display)]
    expect(reached.sort()).toEqual(IMPULSE_RAIL_ITEMS.map((item) => item.id).sort())
  })

  it('carries Gate and Reference to their own items, and keeps Measurement settings in Stimulus', () => {
    for (const [item, title] of [
      ['gate', 'Gate'],
      ['reference', 'Reference'],
    ]) {
      const at = config.indexOf(`<RailItemPortal item="${item}">`)
      expect(config.slice(at, at + 120), item).toContain(`<CollapsibleSection title="${title}"`)
    }
    const settings = config.indexOf('<CollapsibleSection title="Measurement settings">')
    expect(settings).toBeGreaterThan(0)
    expect(settings).toBeLessThan(config.indexOf('<RailItemPortal'))
  })

  it('carries every axis window to Range and the decay analysis to Decay, which says where it applies', () => {
    const range = display.slice(display.indexOf('<RailItemPortal item="range">'), display.indexOf('<RailItemPortal item="decay">'))
    for (const model of ['timeFromMs', 'freqFromHz', 'decayFreqToHz', 'decayRangeDb', 'yTopDb', 'delayTopInUnit']) {
      expect(range, model).toContain(`v-model.number="${model}"`)
    }
    const decay = display.slice(display.indexOf('<RailItemPortal item="decay">'))
    for (const model of ['csdFftLength', 'csdSpanMs', 'csdSlices', 'burstMaxPeriods', 'burstResolution']) {
      expect(decay, model).toContain(`="${model}"`)
    }
    expect(decay).toContain('Choose <strong>Cumulative spectral decay</strong>')
    // The Display section keeps no window of its own.
    const shown = display.slice(display.indexOf('<CollapsibleSection title="Display">'), display.indexOf('<RailItemPortal item="range">'))
    expect(shown).not.toContain('v-model.number="yTopDb"')
    expect(shown).not.toContain('v-model.number="csdSlices"')
  })

  it('fills a slot for every drawer tab, Measurement first', () => {
    const tabs = [...impulseBranch().matchAll(/<template #tab-([a-z-]+)>/g)].map((m) => m[1])
    expect(tabs).toEqual(impulseDrawerTabs().map((tab) => tab.id))
    expect(tabs[0]).toBe('measurement')
  })

  it('renders each panel exactly once, and none of the old rail furniture', () => {
    const branch = impulseBranch()
    for (const tag of [
      '<ImpulseResponseConfigPanel',
      '<ImpulseResponseDisplayPanel',
      '<ImpulseMeasurementSummary',
      '<HistoryTable',
      '<AnnotationsDrawerPanel',
      '<MeasurementNotesPanel',
    ]) {
      expect(branch.split(tag).length - 1, tag).toBe(1)
    }
    expect(branch).not.toContain('<MeasurementLayout')
    expect(branch).not.toContain('<MeasurementChecklist')
    expect(branch).not.toContain('<MeasurementHistoryPanel')
    expect(branch).not.toContain('btn-run-go')
    expect(display).not.toContain('<AnnotationsPanel')
    expect(display).not.toContain('<CollapsibleSection title="Measurement">')
    expect(display).toContain('defineExpose({ autofit, canAutofit, autofitTitle, autofitBlockedNote })')
  })

  it('carries Single / Stop in the measurement bar, and no Run', () => {
    const group = app.indexOf('<div v-else-if="isImpulseResponse" class="ml-2')
    expect(group).toBeGreaterThan(0)
    const bar = app.slice(group, app.indexOf('Stop\n', group))
    expect(bar).toContain('@click="runImpulseResponse(false)"')
    expect(bar).toContain('@click="cancelImpulseResponse"')
    expect(bar).not.toContain('runImpulseResponse(true)')
  })
})

describe('IMPULSE_RAIL_ITEMS', () => {
  it('has unique ids, Setup before View, in the handover order', () => {
    const ids = IMPULSE_RAIL_ITEMS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(railItemsInOrder(IMPULSE_RAIL_ITEMS).map((item) => item.id)).toEqual([
      'stimulus',
      'gate',
      'reference',
      'decay',
      'range',
      'display',
    ])
  })
})
